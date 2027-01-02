import { strict as assert } from 'node:assert';
import { test, describe, before } from 'node:test';

/**
 * Edges a deep read found, over HTTP.
 *
 * Every test here answers a request that used to get the wrong status: a
 * 500 for a client mistake, a 200 for a claim the server could not stand
 * behind, a 403 that could be walked around by leaving a field out. They
 * drive the real app through the real middleware, like account-routes.test.
 */

delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_DB = ':memory:';
process.env.CHIVAGO_HOST_SECRET = 'test-host-secret-at-least-32-characters';

const { app, db } = await import('./server-node.ts');
const { readCookie } = await import('./host-auth.ts');
const { getAir, CROSS_CHECK_TOLERANCE } = await import('./air.ts');
type AirSources = import('./air.ts').AirSources;
const { openTestDb } = await import('./db-node.ts');
const { issueStatement } = await import('./statement-service.ts');
const { setStoriesOpen, STORY_FORM_MAX_BYTES } = await import('./story-service.ts');
const { MAX_BYTES, MAX_PHOTOS_PER_PROOF } = await import('./uploads.ts');
const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
const { tmpdir } = await import('node:os');
const { join } = await import('node:path');

const json = async (res: Response) => (await res.json()) as { ok: boolean; data?: any; code?: string; error?: string };

let key: string;
const auth = () => ({ 'x-chivago-device-key': key });

const post = (path: string, body?: unknown, headers: Record<string, string> = {}) =>
  app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...auth(), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const put = (path: string, body: unknown) =>
  app.request(path, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...auth() },
    body: JSON.stringify(body),
  });

before(async () => {
  const res = await json(await app.request('/devices', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.9' },
    body: JSON.stringify({ label: 'hardening phone' }),
  }));
  assert.equal(res.ok, true);
  key = res.data.deviceKey;
  // Content for the routes that need a place or a quest to exist.
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO hosts (id,name,type,created_at) VALUES ('h-a','Host A','ngo',?), ('h-b','Host B','hotel',?)`,
  ).run(now, now);
  db.prepare(
    `INSERT OR IGNORE INTO quests (id,code,name_en,name_th,where_label,duration,reward_points,
       host_id,kind,lat,lng,geofence_radius_m) VALUES ('q-a','QA','Quest A','x','Chaweng','45 min',150,'h-a','today',9.5357,100.0617,250)`,
  ).run();
});

describe('an SOS with no fix is recorded as no fix', () => {
  test('no coordinates means null coordinates and a label that says so - not Bophut', async () => {
    const res = await json(await post('/sos', { note: 'no gps' }));
    assert.equal(res.ok, true);
    assert.equal(res.data.lat, null);
    assert.equal(res.data.lng, null);
    assert.match(res.data.locationLabel, /Position unknown/);
    assert.equal(res.data.lastPositionAt, null, 'no fix, so no time a fix was taken');
  });

  test('the public page says the phone could not say where they are', async () => {
    const alert = (await json(await app.request('/sos', { headers: auth() }))).data;
    const token = String(alert.shareUrl).split('/').pop();
    const page = await (await app.request(`/sos/live/${token}`)).text();
    assert.match(page, /has not been able to say/);
    assert.doesNotMatch(page, /Open in Maps/);
    // And a later fix still updates it: the alert was not stuck without one.
    const upd = await json(await post('/sos/position', { lat: 9.5, lng: 100.0 }));
    assert.equal(upd.ok, true);
    assert.equal(upd.data.alert.lat, 9.5);
    await app.request('/sos', { method: 'DELETE', headers: auth() });
  });

  test('a fix that is not a number is not a fix either', async () => {
    const res = await json(await post('/sos', { lat: 'nine', lng: {} }));
    assert.equal(res.ok, true);
    assert.equal(res.data.lat, null);
    await app.request('/sos', { method: 'DELETE', headers: auth() });
  });

  test('a queue with a broken fix in it keeps the good ones and never moves the pin by half', async () => {
    await post('/sos', { lat: 13.161443, lng: 100.810441 });
    const later = (s: number) => new Date(Date.now() + s * 1000).toISOString();
    const good = { lat: 13.14909, lng: 100.818436, recordedAt: later(1) };
    const broken = [
      { lat: null, lng: 100.9, recordedAt: later(2) }, { lat: 'abc', lng: 100.9, recordedAt: later(3) },
      { lat: 1e308, lng: 100.9, recordedAt: later(4) }, null, { ...good, recordedAt: 'yesterday' },
    ];
    const res = await json(await post('/sos/position', { fixes: [...broken, good] }));
    assert.equal(res.ok, true);
    assert.deepEqual([res.data.alert.lat, res.data.alert.lng], [good.lat, good.lng]);
    assert.match(res.data.alert.where.en, /Phra Chudadhuj Palace/);

    const none = await json(await post('/sos/position', { fixes: broken }));
    assert.equal(none.code, 'LOCATION_REQUIRED');
    const still = await json(await app.request('/sos', { headers: auth() }));
    assert.deepEqual([still.data.lat, still.data.lng], [good.lat, good.lng]);
    await app.request('/sos', { method: 'DELETE', headers: auth() });
  });

  test('a fix on Koh Sichang is Koh Sichang, not the campus across the water', async () => {
    const res = await json(await post('/sos', { lat: 13.161443, lng: 100.810441 }));
    assert.equal(res.data.locationLabel, 'Koh Sichang, 0 m from Tha Lang pier');
    assert.match(res.data.where.th, /เกาะสีชัง/);
    await app.request('/sos', { method: 'DELETE', headers: auth() });
  });
});

describe('the machine verification path must name its host', () => {
  const secret = { 'x-host-secret': 'test-host-secret-at-least-32-characters' };

  test('leaving hostId out is refused, not treated as "any host"', async () => {
    const raw = await post('/internal/verify', { userId: 'x', questId: 'q-a', proofId: 'p', approved: true }, secret);
    assert.equal(raw.status, 400);
    assert.equal((await json(raw)).code, 'HOST_REQUIRED');
  });

  test('naming a host that does not own the quest is still refused', async () => {
    const raw = await post('/internal/verify', { userId: 'x', questId: 'q-a', proofId: 'p', approved: true, hostId: 'h-b' }, secret);
    assert.equal(raw.status, 403);
  });

  test('a machine decision records no AI status: nobody was shown one (docs/64)', async () => {
    // assist_at_decision is what a PAGE showed a person. This path has no
    // page, so NULL - and the agreement measure leaves it out rather than
    // counting a caller that never saw the card as agreeing with it.
    const now = new Date().toISOString();
    db.prepare('INSERT OR IGNORE INTO users (id,display_name,created_at) VALUES (?,?,?)').run('u-machine', 'm', now);
    db.prepare(`INSERT INTO quest_progress (user_id,quest_id,stage) VALUES ('u-machine','q-a','host_verification')`).run();
    db.prepare(`INSERT INTO proofs (id,user_id,quest_id,photos,submitted_at) VALUES ('p-machine','u-machine','q-a','[]',?)`).run(now);
    db.prepare(
      `INSERT INTO proof_assists (proof_id,status,result_json,created_at) VALUES ('p-machine','done',?,?)`,
    ).run(JSON.stringify({ work: 'shown', weight: null, concerns: [], suggestedReason: null, photos: [], summary: { en: 'x', th: 'ก' } }), now);
    const raw = await post('/internal/verify', {
      userId: 'u-machine', questId: 'q-a', proofId: 'p-machine', approved: true, hostId: 'h-a', reviewedByHost: 'h-a',
    }, { 'x-host-secret': 'test-host-secret-at-least-32-characters' });
    assert.equal(raw.status, 200);
    const p = db.prepare("SELECT approved, assist_at_decision, reviewed_by_host FROM proofs WHERE id='p-machine'").get() as Record<string, unknown>;
    assert.equal(p.approved, 1);
    assert.equal(p.assist_at_decision, null);
    // Nor does it credit the organisation named: only our own secret was shown.
    assert.equal(p.reviewed_by_host, null);
    const told = db.prepare("SELECT stage, verified_by_host FROM quest_progress WHERE user_id='u-machine'").get() as Record<string, unknown>;
    assert.deepEqual({ ...told }, { stage: 'complete', verified_by_host: null });
  });

  test('an unknown rejection reason is a 400, not a stored key nobody can render', async () => {
    const raw = await post('/internal/verify', {
      userId: 'x', questId: 'q-a', proofId: 'p', approved: false, hostId: 'h-a', reason: '__proto__',
    }, secret);
    assert.equal(raw.status, 400);
    assert.equal((await json(raw)).code, 'INVALID_REASON');
  });
});

describe('a client mistake is a 400 with a name, never a 500', () => {
  test('a review body that is not text', async () => {
    const raw = await post('/places/chaweng/reviews', { rating: 4, body: { text: 'hi' } });
    assert.equal(raw.status, 400);
    assert.equal((await json(raw)).code, 'INVALID_BODY');
  });

  test('a report note that is not text', async () => {
    const raw = await post('/reviews/nope/report', { reason: 'abusive', note: ['x'] });
    assert.equal(raw.status, 400);
    assert.equal((await json(raw)).code, 'INVALID_NOTE');
  });

  test('an appeal whose message is not text is "too short", not a crash', async () => {
    const raw = await post('/reviews/nope/appeal', { message: 12345678901 });
    assert.equal(raw.status, 400);
    assert.equal((await json(raw)).code, 'APPEAL_TOO_SHORT');
  });

  test('photo metadata that is not JSON', async () => {
    const form = new FormData();
    form.append('photo', new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' }), 'a.jpg');
    form.append('meta', '{not json');
    const raw = await app.request('/quests/q-a/proof', { method: 'POST', headers: auth(), body: form });
    assert.equal(raw.status, 400);
    assert.equal((await json(raw)).code, 'INVALID_META');
  });

  test('a profile whose purposes are not a list', async () => {
    const raw = await put('/profile', { purposes: 'wellness' });
    assert.equal(raw.status, 400);
    assert.equal((await json(raw)).code, 'INVALID_PROFILE');
  });

  test('a profile that is not an object', async () => {
    const raw = await put('/profile', 'nope');
    assert.equal(raw.status, 400);
  });

  test('a malformed cookie is a signed-out request, not an exception', () => {
    assert.equal(readCookie('chivago_host=%E0%A4%A; other=1', 'chivago_host'), '%E0%A4%A');
    assert.equal(readCookie('chivago_host=abc%20def', 'chivago_host'), 'abc def');
  });
});

describe('the air cross-check is finally applied', () => {
  const live = { aqi: 38, pm25: 5.2, provenance: 'live' as const, source: 'model', observedAt: '2026-09-01T00:00:00.000Z' };

  test('a ground station that disagrees by a category downgrades the reading to estimated', async () => {
    const tdb = openTestDb();
    const sources: AirSources = {
      fetchLive: async () => live,
      fetchGround: async () => live.aqi + CROSS_CHECK_TOLERANCE + 1,
    };
    const out = await getAir(tdb, 9.5357, 100.0617, 42, sources);
    assert.equal(out.provenance, 'estimated');
    assert.match(out.source, /diverges/);
  });

  test('a station that agrees leaves it live, and a station that is down changes nothing', async () => {
    const tdb = openTestDb();
    const agree = await getAir(tdb, 9.5357, 100.0617, 42, { fetchLive: async () => live, fetchGround: async () => 40 });
    assert.equal(agree.provenance, 'live');
    const tdb2 = openTestDb();
    const down = await getAir(tdb2, 9.5357, 100.0617, 42, { fetchLive: async () => live, fetchGround: async () => null });
    assert.equal(down.provenance, 'live');
  });

  test('the station is asked once per window, however many places are scored', async () => {
    const tdb = openTestDb();
    let asked = 0;
    const sources: AirSources = { fetchLive: async () => live, fetchGround: async () => { asked += 1; return 40; } };
    for (const [lat, lng] of [[9.5357, 100.0617], [9.4693, 100.0446], [9.4179, 99.9433]]) {
      await getAir(tdb, lat!, lng!, 42, sources);
    }
    assert.equal(asked, 1);
  });

  test('a cross-check that throws degrades nothing', async () => {
    const tdb = openTestDb();
    const out = await getAir(tdb, 9.5357, 100.0617, 42, {
      fetchLive: async () => live,
      fetchGround: async () => { throw new Error('air4thai down'); },
    });
    assert.equal(out.provenance, 'live');
  });
});

describe('the second signal reaches the service through the route', () => {
  // Caught live, not by the unit tests: the route parsed lat and lng, dropped
  // accuracy and the mock flag on the floor, and the service checked nothing.
  before(() => {
    db.prepare(
      `INSERT OR IGNORE INTO places (id, name_en, name_th, short, layer, lat, lng, meta,
         blurb_en, blurb_th, tags, safety_label_en, safety_label_th,
         crowd_density, aqi, safety_index, walkability)
       VALUES ('p-signal','Signal Beach','x','Sig','Green',9.5357,100.0617,'Beach','x','x','[]',
               'Patrolled','x',2,40,7,8)`,
    ).run();
  });

  test('a check-in that says it is mocked is refused at the route', async () => {
    const raw = await post('/places/p-signal/checkin', { lat: 9.5357, lng: 100.0617, accuracyM: 8, mocked: true });
    assert.equal(raw.status, 403);
    assert.equal((await json(raw)).code, 'MOCK_LOCATION');
  });

  test('a check-in whose fix is wider than the fence is refused at the route', async () => {
    const raw = await post('/places/p-signal/checkin', { lat: 9.5357, lng: 100.0617, accuracyM: 900 });
    assert.equal(raw.status, 403);
    assert.equal((await json(raw)).code, 'FIX_TOO_COARSE');
  });
});

describe('a statement is checkable by anyone', () => {
  // The evidence layer's public half (docs/31): the record a hotel prints an
  // id from has to open for a stranger with no account, no key and no reason
  // to trust the hotel.
  let issued: { id: string; digest: string };

  before(() => {
    const at = '2026-08-14T04:00:00.000Z';
    db.prepare("INSERT OR IGNORE INTO users (id, display_name, created_at) VALUES ('u-stmt','u-stmt',?)").run(at);
    db.prepare(
      `INSERT OR IGNORE INTO quests (id,code,name_en,name_th,where_label,duration,reward_points,
         host_id,kind,lat,lng,geofence_radius_m)
       VALUES ('q-b','QB','Quest B','x','Chaweng','45 min',150,'h-b','today',9.5357,100.0617,120)`,
    ).run();
    db.prepare(
      `INSERT OR IGNORE INTO quest_progress (user_id, quest_id, stage, joined_at, arrived_at,
         proof_submitted_at, verified_at) VALUES ('u-stmt','q-b','complete',?,?,?,?)`,
    ).run(at, at, at, at);
    issued = issueStatement(
      db, 'h-b', { from: '2026-07-01', to: '2026-09-30' }, 'Nok', new Date('2026-10-01T02:00:00.000Z'),
    );
  });

  test('the JSON needs no key, carries the digest, and names nobody', async () => {
    const res = await app.request(`/statements/${issued.id}`);
    assert.equal(res.status, 200);
    const body = await json(res);
    assert.equal(body.data.digest, issued.digest);
    assert.equal(body.data.host.name, 'Host B');
    assert.equal(body.data.verified, 1);
    assert.doesNotMatch(JSON.stringify(body), /u-stmt/, 'a traveller id reached a public record');
  });

  test('the CSV and the PDF are the same record as files: public, with the id, the digest and the way home in them', async () => {
    const csv = await app.request(`/statements/${issued.id}/csv`, { headers: { origin: 'https://auditor.example' } });
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-type') ?? '', /text\/csv/);
    assert.equal(csv.headers.get('access-control-allow-origin'), '*');
    const sheet = await csv.text();
    assert.ok(sheet.includes(issued.id) && sheet.includes(issued.digest) && sheet.includes(`/verify/${issued.id}`));
    assert.doesNotMatch(sheet, /u-stmt/, 'a traveller id reached a file');

    const pdf = await app.request(`/statements/${issued.id}/pdf`);
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    const bytes = Buffer.from(await pdf.arrayBuffer()).toString('latin1');
    assert.ok(bytes.startsWith('%PDF-1.4') && bytes.includes(issued.id) && bytes.includes(issued.digest));

    const missing = await app.request('/statements/CG-2026-000000/pdf');
    assert.equal(missing.status, 404);
  });

  test('the page is the same record for a person, with the digest in full', async () => {
    const res = await app.request(`/verify/${issued.id}`);
    assert.equal(res.status, 200);
    const page = await res.text();
    assert.match(page, new RegExp(issued.digest));
    assert.match(page, /Host B/);
    assert.match(page, /does not replace HCMI, CHSB or CF-Hotels/, 'the hotel refusal, on the public page');
  });

  test('an id nobody issued is a 404 that says how to re-read the id', async () => {
    const page = await app.request('/verify/CG-2026-000000');
    assert.equal(page.status, 404);
    assert.match(await page.text(), /no I, L, O or U/);
    const api = await app.request('/statements/CG-2026-000000');
    assert.equal(api.status, 404);
    assert.equal((await json(api)).code, 'NO_STATEMENT');
  });

  test('the traveller route is not public', async () => {
    const anon = await app.request('/me/statements');
    assert.equal(anon.status, 401, 'whose statements, without a device?');
    const mine = await json(await app.request('/me/statements', { headers: auth() }));
    assert.equal(mine.ok, true);
    assert.deepEqual(mine.data.statements, [], 'this device has verified nothing');
  });
});

describe('the public statement record', () => {
  test('is readable from any origin, as the verify page promises', async () => {
    const raw = await app.request('/statements/CG-2026-000000', { headers: { origin: 'https://auditor.example' } });
    assert.equal(raw.status, 404);
    assert.equal(raw.headers.get('access-control-allow-origin'), '*',
      'a browser-side verifier on another origin could not fetch the record it was told to recompute');
  });
});

describe('the board in the room', () => {
  test('is public, names the area, and polls the feed', async () => {
    const res = await app.request('/board/ku-sriracha');
    assert.equal(res.status, 200);
    const page = await res.text();
    assert.match(page, /KU Sriracha/);
    assert.match(page, /\/areas\/ku-sriracha\/stories/);
    assert.match(page, /setInterval\(tick, 3000\)/);
  });

  test('an area we do not have is not a board', async () => {
    assert.equal((await app.request('/board/bangkok')).status, 404);
  });

  test('the feed is public, readable from any origin, and says the door is shut', async () => {
    const raw = await app.request('/areas/ku-sriracha/stories');
    // The map on the Expo dev origin and the board on a laptop both read
    // this from another origin; without the header the map's rings never lit.
    assert.equal(raw.headers.get('access-control-allow-origin'), '*');
    const res = await json(raw);
    assert.equal(res.ok, true);
    assert.equal(res.data.open, false);
    assert.deepEqual(res.data.stories, []);
  });
});

describe('the door on the feed follows the setting', () => {
  // docs/46: a moderator's switch in the console, read on every request.
  test('the pin and the area say open when the setting says so, and shut when it does not', async () => {
    delete process.env.CHIVAGO_STORIES_OPEN;
    setStoriesOpen(db, false, 'test');
    let pin = await json(await app.request('/places/q-a-place/stories', { headers: auth() }));
    let area = await json(await app.request('/areas/ku-sriracha/stories'));
    assert.equal(pin.data.open, false);
    assert.equal(area.data.open, false);
    setStoriesOpen(db, true, 'test');
    pin = await json(await app.request('/places/q-a-place/stories', { headers: auth() }));
    area = await json(await app.request('/areas/ku-sriracha/stories'));
    assert.equal(pin.data.open, true);
    assert.equal(area.data.open, true);
    setStoriesOpen(db, false, 'test');
  });
});

describe('before the room fills', () => {
  // The day of the pitch: one QR code, one room, one API. What one phone in
  // the room can do to it with a single request.
  const multipart = { 'content-type': 'multipart/form-data; boundary=x' };
  const MB = 1024 * 1024;

  test('a story upload over the ceiling is refused from its content-length, before the body is read', async () => {
    const raw = await app.request('/places/q-a-place/stories', {
      method: 'POST',
      headers: { ...auth(), ...multipart, 'content-length': String(STORY_FORM_MAX_BYTES + 1) },
      body: '--x--',
    });
    assert.equal(raw.status, 413);
    assert.equal((await json(raw)).code, 'STORY_TOO_LARGE');
  });

  test('a body that says nothing about its size is cut where the ceiling is', async () => {
    // Chunked, no content-length, and it would go on for 200 MB. The
    // server may read up to the ceiling and one chunk past it, and no more.
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(ctl) {
        pulled += 1;
        if (pulled > 200) { ctl.close(); return; }
        ctl.enqueue(new Uint8Array(MB));
      },
    });
    const raw = await app.request('/places/q-a-place/stories', {
      method: 'POST',
      headers: { ...auth(), ...multipart },
      body: stream,
      // Node needs to be told a streaming request body is one-way.
      duplex: 'half',
    } as RequestInit);
    assert.equal(raw.status, 413);
    assert.equal((await json(raw)).code, 'STORY_TOO_LARGE');
    assert.ok(pulled <= Math.ceil(STORY_FORM_MAX_BYTES / MB) + 2, `read ${pulled} MB of a body it should have cut at ${STORY_FORM_MAX_BYTES / MB | 0}`);
  });

  test('a proof upload has the same ceiling: three photos at the photo limit', async () => {
    const raw = await app.request('/quests/q-a/proof', {
      method: 'POST',
      headers: { ...auth(), ...multipart, 'content-length': String(MAX_PHOTOS_PER_PROOF * MAX_BYTES + 128 * 1024) },
      body: '--x--',
    });
    assert.equal(raw.status, 413);
    assert.equal((await json(raw)).code, 'BODY_TOO_LARGE');
  });

  test('a proof under the ceiling is still parsed as a form', async () => {
    const form = new FormData();
    form.append('photo', new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' }), 'a.jpg');
    form.append('meta', '{not json');
    const raw = await app.request('/quests/q-a/proof', { method: 'POST', headers: auth(), body: form });
    assert.equal(raw.status, 400);
    assert.equal((await json(raw)).code, 'INVALID_META', 'the bounded reader hands the route the same form parseBody did');
  });
});

describe('Hide is immediate on the board', () => {
  // The public media route used to carry five minutes of public cache; a
  // clip a host had just hidden could go on playing for that long on stage.
  const dir = mkdtempSync(join(tmpdir(), 'chivago-board-'));
  const file = join(dir, 'clip.mp4');
  writeFileSync(file, 'MP4-BYTES');

  before(async () => {
    const me = (await json(await app.request('/account', { headers: auth() }))).data.userId as string;
    db.prepare(
      `INSERT OR IGNORE INTO places (id, name_en, name_th, short, layer, province, lat, lng, meta, blurb_en, blurb_th, tags,
         safety_label_en, safety_label_th, crowd_density, aqi, safety_index, walkability)
       VALUES ('q-a-place','A place','A place','A place','Green','TH-20',13.12154,100.91812,'','','','[]','x','x',1,20,6,7)`,
    ).run();
    const now = new Date();
    db.prepare(
      `INSERT INTO stories (id, place_id, user_id, kind, caption, media_path, media_mime, poster_path, duration_s, status, created_at, expires_at)
       VALUES ('s-board', 'q-a-place', ?, 'video', 'the board', ?, 'video/mp4', ?, 3, 'approved', ?, ?)`,
    ).run(me, file, file, now.toISOString(), new Date(now.getTime() + 86_400_000).toISOString());
  });

  test('a live clip is served with a tag and told to revalidate on every play', async () => {
    const raw = await app.request('/stories/s-board/media');
    assert.equal(raw.status, 200);
    assert.equal(raw.headers.get('cache-control'), 'no-cache');
    assert.equal(raw.headers.get('access-control-allow-origin'), '*');
    const tag = raw.headers.get('etag');
    assert.ok(tag, 'no validator means every play downloads the clip again');
    assert.equal(await raw.text(), 'MP4-BYTES');

    const again = await app.request('/stories/s-board/media', { headers: { 'if-none-match': tag! } });
    assert.equal(again.status, 304, 'a browser holding the bytes should be told to keep them, without the bytes');
    assert.equal(again.headers.get('etag'), tag);
  });

  test('the moment it is hidden, the revalidation is a 404 and the board stops', async () => {
    const tag = (await app.request('/stories/s-board/media')).headers.get('etag')!;
    db.prepare(`UPDATE stories SET status = 'hidden' WHERE id = 's-board'`).run();
    try {
      const gone = await app.request('/stories/s-board/media', { headers: { 'if-none-match': tag } });
      assert.equal(gone.status, 404);
      assert.equal((await app.request('/stories/s-board/poster')).status, 404);
    } finally {
      db.prepare(`UPDATE stories SET status = 'approved' WHERE id = 's-board'`).run();
    }
  });

  test('the poster carries its own tag', async () => {
    const poster = await app.request('/stories/s-board/poster');
    assert.equal(poster.status, 200);
    assert.notEqual(poster.headers.get('etag'), (await app.request('/stories/s-board/media')).headers.get('etag'));
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('a summon receipt is checkable by a stranger', () => {
  /*
    The commit-reveal's whole point is that somebody who does not trust us,
    and has no account here, can recompute a roll from a receipt (docs/68).
    The route was commented "Public, deliberately" and was not in
    `PUBLIC_PREFIXES` - `/verify/` was there and `/summon/verify/` was not -
    so from the first registered device onwards a stranger got a 401 and the
    promise held only on an empty database. A device key exists by now in
    this file, which is exactly the condition that used to break it.
  */
  test('the verify route answers with no key at all', async () => {
    const res = await app.request('/summon/verify/not-a-real-summon');
    assert.equal(res.status, 200, 'a stranger holding a receipt is being asked to sign in');
    const body = await json(res);
    assert.equal(body.ok, true);
    assert.equal(body.data.found, false);
    assert.equal(body.data.checkable, false);
  });

  test('opening it did not open the rest of the summoning', async () => {
    // Only the receipt check is public. The state, the collection, the
    // history and the two writes are a traveller's own.
    for (const path of ['/summon', '/summon/collection', '/summon/history']) {
      assert.equal((await app.request(path)).status, 401, `${path} stopped needing a key`);
    }
    assert.equal((await app.request('/summon', { method: 'POST' })).status, 401);
  });

  test('the published rates are the exact base table and pity is separate', async () => {
    const body = await json(await app.request('/summon', { headers: auth() }));
    assert.equal(body.ok, true);
    const { rates, rollBand, pity } = body.data.rules;
    assert.deepEqual(rates, { common: 56.26, uncommon: 25.32, rare: 13.41, mythic: 5.01 });
    assert.deepEqual(rollBand, rates, 'receipt verification and the displayed base table must agree');
    assert.deepEqual(pity, { mythic: 27, rare: 7 });
  });
});
