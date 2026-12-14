/**
 * The debris desk in the console, as an officer and as everybody who is not
 * one: who can open it, what it shows, and the two decisions with their CSRF.
 */
import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { setBlobStore, type BlobStore } from '../blob-store.ts';
import { openTestDb, type DB } from '../db-node.ts';
import { submitDebrisReport } from '../debris-report-service.ts';
import { approveScrapBuyer, submitScrapBuyer } from '../scrap-buyer-service.ts';
import { hashApiKey, resolveSession, SESSION_COOKIE } from '../host-auth.ts';
import { consoleRoutes, __csrfFor } from './routes.ts';

let db: DB;
let app: ReturnType<typeof consoleRoutes>;
const KEY = {
  sichang: 'chv_SICHA-SICHB-SICHC-SICHD',
  unset: 'chv_UNSEA-UNSEB-UNSEC-UNSED',
  shop: 'chv_SHOPA-SHOPB-SHOPC-SHOPD',
  mod: 'chv_MODEA-MODEB-MODEC-MODED',
};
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const THAM_PHANG = { lat: 13.1454, lng: 100.806835 };

const blobs = new Map<string, Uint8Array>();
const store: BlobStore = {
  async put(key, bytes) { blobs.set(key, bytes); },
  async get(key) { return blobs.get(key) ?? null; },
  async delete(key) { blobs.delete(key); },
};

let reportId: string;
let caseId: string;

beforeEach(async () => {
  blobs.clear();
  setBlobStore(store);
  db = openTestDb();
  app = consoleRoutes(db);
  const add = (id: string, name: string, type: string, role: string, key: string, campus: string | null) =>
    db.prepare('INSERT INTO hosts (id,name,type,role,campus,api_key_hash,created_at) VALUES (?,?,?,?,?,?,?)')
      .run(id, name, type, role, campus, hashApiKey(key), new Date().toISOString());
  add('h-sichang', 'Ko Sichang Municipality', 'municipality', 'host', KEY.sichang, 'koh-sichang');
  add('h-unset', 'A municipality with no island', 'municipality', 'host', KEY.unset, null);
  // A community host, like the seeded traders: an `operator` login is stopped
  // earlier by the console's own marketplace rule and would not test this one.
  add('h-shop', 'A shop', 'community', 'host', KEY.shop, 'koh-sichang');
  add('h-mod', 'Platform', 'platform', 'moderator', KEY.mod, null);
  db.prepare("INSERT INTO users (id, display_name, created_at) VALUES ('ana','ana',?)").run(new Date().toISOString());
  const view = await submitDebrisReport(db, {
    userId: 'ana',
    raw: { position: { ...THAM_PHANG, accuracyM: 8 }, takenAt: new Date(Date.now() - 60_000).toISOString(), kinds: ['net_rope'], amount: 'strand', access: 'climb' },
    photo: JPEG,
  });
  reportId = view.id;
  caseId = (db.prepare('SELECT case_id FROM debris_reports WHERE id = ?').get(reportId) as { case_id: string }).case_id;
});

async function signIn(key: string): Promise<string> {
  const res = await app.request('/login', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ key, reviewer: 'Prasert' }),
  });
  const token = /chivago_host=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
  assert.ok(token, `login failed: ${res.status}`);
  return token;
}
const get = (token: string, path: string) =>
  app.request(path, { headers: { cookie: `${SESSION_COOKIE}=${token}; chivago_lang=en` } });
const post = (token: string, path: string, fields: Record<string, string> = {}, csrf?: string) =>
  app.request(path, {
    method: 'POST',
    headers: { cookie: `${SESSION_COOKIE}=${token}; chivago_lang=en`, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrf: csrf ?? __csrfFor(resolveSession(db, token)!), ...fields }),
  });
const status = () => (db.prepare('SELECT status FROM debris_cases WHERE id = ?').get(caseId) as { status: string }).status;

describe('who can open it', () => {
  test('the island’s municipality: the tab is there and the desk opens', async () => {
    const token = await signIn(KEY.sichang);
    assert.match(await (await get(token, '/')).text(), /href="\/console\/debris"/);
    const res = await get(token, '/debris');
    assert.equal(res.status, 200);
    assert.match(await res.text(), /KS-\d{4}-0001/);
  });

  test('a shop on the same island: no tab, and the desk is refused', async () => {
    const token = await signIn(KEY.shop);
    assert.doesNotMatch(await (await get(token, '/')).text(), /href="\/console\/debris"/);
    assert.equal((await get(token, '/debris')).status, 403);
    assert.equal((await get(token, `/debris/${caseId}`)).status, 404);
  });

  test('a municipality not tied to an island is told so, not shown every island', async () => {
    const token = await signIn(KEY.unset);
    const res = await get(token, '/debris');
    assert.equal(res.status, 403);
    assert.match(await res.text(), /not tied to an island/i);
  });

  test('a platform moderator sees it', async () => {
    const token = await signIn(KEY.mod);
    assert.equal((await get(token, '/debris')).status, 200);
  });
});

describe('the desk', () => {
  test('says how it ranks, that it only suggests, and what it cannot catch', async () => {
    const text = await (await get(await signIn(KEY.sichang), '/debris')).text();
    assert.match(text, /severity × people × access/i);
    assert.match(text, /you decide/i);
    assert.match(text, /same spot for days/i);
  });

  test('the case page shows the photograph from its own route, the hardest way in, and both decisions', async () => {
    const text = await (await get(await signIn(KEY.sichang), `/debris/${caseId}`)).text();
    assert.match(text, new RegExp(`/console/debris/photo/${reportId}`));
    assert.match(text, /park and walk/i);
    assert.match(text, /action="\/console\/debris\/[^"]+\/assign"/);
    assert.match(text, /action="\/console\/debris\/[^"]+\/dismiss"/);
    assert.doesNotMatch(text, /\bana\b/, 'a reporter is a count, not a name');
  });

  test('the photograph is served private and uncached, and only to the desk', async () => {
    const res = await get(await signIn(KEY.sichang), `/debris/photo/${reportId}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/jpeg');
    assert.match(res.headers.get('cache-control') ?? '', /private/);
    assert.match(res.headers.get('cache-control') ?? '', /no-store/);
    assert.equal((await get(await signIn(KEY.shop), `/debris/photo/${reportId}`)).status, 404);
  });
});

describe('closing the job', () => {
  const close = (token: string, fields: Record<string, string>, photo: Uint8Array<ArrayBuffer> | null, csrf?: string) => {
    const form = new FormData();
    form.set('csrf', csrf ?? __csrfFor(resolveSession(db, token)!));
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    if (photo) form.set('afterPhoto', new Blob([photo], { type: 'image/jpeg' }), 'after.jpg');
    return app.request(`/debris/${caseId}/close`, {
      method: 'POST', headers: { cookie: `${SESSION_COOKIE}=${token}; chivago_lang=en` }, body: form,
    });
  };
  const AFTER = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08]);

  test('the case page carries a close form that takes a photo, a weight and what was really there', async () => {
    const text = await (await get(await signIn(KEY.sichang), `/debris/${caseId}`)).text();
    assert.match(text, /action="\/console\/debris\/[^"]+\/close"[^>]*enctype="multipart\/form-data"/);
    assert.match(text, /name="weightKg"/);
    assert.match(text, /name="afterPhoto"/);
  });

  test('closing with the token, a weight and a photo: closed, and the after photo is the desk’s own', async () => {
    const token = await signIn(KEY.sichang);
    const res = await close(token, { weightKg: '6.4', foundKinds: 'foam', left: 'none' }, AFTER);
    assert.equal(res.status, 303);
    assert.equal(status(), 'closed');
    const photo = await get(token, `/debris/after/${caseId}`);
    assert.equal(photo.status, 200);
    assert.match(photo.headers.get('cache-control') ?? '', /no-store/);
    assert.match(await (await get(token, `/debris/${caseId}`)).text(), /6\.4 kg/);
  });

  test('no weight is refused on the page and nothing closes', async () => {
    const token = await signIn(KEY.sichang);
    const res = await close(token, { left: 'none' }, null);
    assert.equal(res.status, 400);
    assert.match(await res.text(), /scale/i);
    assert.equal(status(), 'open');
  });

  test('"what is left" is one answer with no default: a heap left opens a case for it, and no answer closes nothing', async () => {
    const token = await signIn(KEY.sichang);
    const page = await (await get(token, `/debris/${caseId}`)).text();
    assert.match(page, /<select name="left" required>/);
    assert.doesNotMatch(page, /name="outcome"/, 'no second control that can disagree with the first');

    const unanswered = await close(token, { weightKg: '2.1' }, null);
    assert.equal(unanswered.status, 400);
    assert.equal(status(), 'open');

    assert.equal((await close(token, { weightKg: '2.1', left: 'pile' }, null)).status, 303);
    assert.equal(status(), 'closed');
    const rest = db.prepare('SELECT number, carried_amount FROM debris_cases WHERE follow_up_of = ?').get(caseId) as { number: string; carried_amount: string };
    assert.equal(rest.carried_amount, 'pile');
  });

  test('a forged close changes nothing', async () => {
    const token = await signIn(KEY.sichang);
    assert.equal((await close(token, { weightKg: '1', left: 'none' }, null, 'forged')).status, 403);
    assert.equal(status(), 'open');
  });
});

describe('the decisions', () => {
  test('assign, with the form’s token, sends somebody and goes back to the case', async () => {
    const token = await signIn(KEY.sichang);
    const res = await post(token, `/debris/${caseId}/assign`, { note: 'Two of us after 13:00' });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), `/console/debris/${caseId}`);
    assert.equal(status(), 'assigned');
    const event = db.prepare('SELECT actor, note FROM debris_case_events WHERE case_id = ?').get(caseId) as { actor: string; note: string };
    assert.deepEqual({ ...event }, { actor: 'Prasert', note: 'Two of us after 13:00' });
  });

  test('a forged assign without the token changes nothing', async () => {
    const token = await signIn(KEY.sichang);
    assert.equal((await post(token, `/debris/${caseId}/assign`, {}, 'forged')).status, 403);
    assert.equal(status(), 'open');
  });

  test('dismissing without a reason is refused on the page, with the reason why', async () => {
    const token = await signIn(KEY.sichang);
    const res = await post(token, `/debris/${caseId}/dismiss`, { reason: '  ' });
    assert.equal(res.status, 400);
    assert.match(await res.text(), /reporter is shown/i);
    assert.equal(status(), 'open');
    assert.equal((await post(token, `/debris/${caseId}/dismiss`, { reason: 'A net in use, not rubbish' })).status, 303);
    assert.equal(status(), 'dismissed');
  });

  test('a shop cannot decide the island’s case', async () => {
    const token = await signIn(KEY.shop);
    assert.equal((await post(token, `/debris/${caseId}/assign`, { note: 'x' })).status, 404);
    assert.equal(status(), 'open');
  });
});

describe('THE BOAT HALF OF THE DESK, AND THE PROMISES IT MUST NOT MAKE (CHV-36)', () => {
  const TOMORROW = new Date(Date.now() + 36 * 3_600_000).toISOString().slice(0, 10);

  /** A boat_only case on the same island, so there is something to carry. */
  const boatOnly = async (): Promise<string> => {
    const view = await submitDebrisReport(db, {
      userId: 'ana',
      raw: {
        position: { lat: 13.177361, lng: 100.808091, accuracyM: 8 },
        takenAt: new Date(Date.now() - 60_000).toISOString(),
        kinds: ['foam'], amount: 'pile', access: 'boat_only',
      },
      photo: JPEG,
    });
    return (db.prepare('SELECT case_id FROM debris_reports WHERE id = ?').get(view.id) as { case_id: string }).case_id;
  };

  const arrange = (token: string) =>
    post(token, '/debris/boats', {
      plannedFor: TOMORROW, boatName: 'Pi Chat’s boat', arrangedBy: 'Suchart', landingName: 'Ko Loi pier',
    });

  test('with no boat arranged, it says so — and never that there are no boats', async () => {
    const token = await signIn(KEY.sichang);
    const page = await (await get(token, '/debris')).text();
    assert.match(page, /No boat arranged yet/i);
    assert.doesNotMatch(page, /\bno boats\b/i, 'the page states something about the sea it cannot know');
  });

  test('NOTHING ON THIS PAGE CLAIMS THE APP SENDS OR BOOKS A BOAT', async () => {
    const token = await signIn(KEY.sichang);
    await arrange(token);
    const page = await (await get(token, '/debris')).text();
    assert.match(page, /Pi Chat’s boat/);
    assert.match(page, /does not book boats/i);
    for (const lie of [/we will send/i, /dispatch/i, /book a boat for you/i]) {
      assert.doesNotMatch(page, lie, 'the desk sounds as though this app commands a boat');
    }
  });

  test('a run names who arranged it and where it lands', async () => {
    const token = await signIn(KEY.sichang);
    await arrange(token);
    const page = await (await get(token, '/debris')).text();
    assert.match(page, /Suchart/);
    assert.match(page, /Ko Loi pier/);
  });

  test('an arrangement with nobody behind it is refused, with words', async () => {
    const token = await signIn(KEY.sichang);
    const res = await post(token, '/debris/boats', {
      plannedFor: TOMORROW, boatName: 'Some boat', arrangedBy: '  ',
    });
    assert.equal(res.status, 400);
    assert.match(await res.text(), /who arranged it/i);
  });

  test('a forged arrangement is refused: no CSRF, no boat', async () => {
    const token = await signIn(KEY.sichang);
    const res = await post(token, '/debris/boats', {
      plannedFor: TOMORROW, boatName: 'Forged', arrangedBy: 'Nobody',
    }, 'not-the-token');
    assert.equal(res.status, 403);
    assert.doesNotMatch(await (await get(token, '/debris')).text(), /Forged/);
  });

  test('a case only a boat reaches can be put on one, and the page then names it', async () => {
    const token = await signIn(KEY.sichang);
    await arrange(token);
    const runId = (db.prepare('SELECT id FROM debris_boat_runs').get() as { id: string }).id;
    const boatCase = await boatOnly();

    assert.equal((await post(token, `/debris/boats/carry/${boatCase}`, { runId })).status, 303);
    const page = await (await get(token, `/debris/${boatCase}`)).text();
    assert.match(page, /Pi Chat’s boat/);
    assert.match(page, /not booked through this app/i);
  });

  test('A CASE SOMEBODY CAN WALK TO IS NOT OFFERED A BOAT AT ALL', async () => {
    const token = await signIn(KEY.sichang);
    await arrange(token);
    // The case from beforeEach is `climb`: reachable, so the truck list is its place.
    const page = await (await get(token, `/debris/${caseId}`)).text();
    assert.doesNotMatch(page, /Put it on a boat/i, 'a walkable case is offered a boat it has no business on');
  });

  test('and the server refuses it even if the form is sent anyway', async () => {
    const token = await signIn(KEY.sichang);
    await arrange(token);
    const runId = (db.prepare('SELECT id FROM debris_boat_runs').get() as { id: string }).id;
    const res = await post(token, `/debris/boats/carry/${caseId}`, { runId });
    assert.equal(res.status, 400);
    assert.match(await res.text(), /reached on foot/i);
    assert.equal(status(), 'open');
  });

  test('landing it records the weight; the case closes because the rubbish is gone', async () => {
    const token = await signIn(KEY.sichang);
    await arrange(token);
    const runId = (db.prepare('SELECT id FROM debris_boat_runs').get() as { id: string }).id;
    const boatCase = await boatOnly();
    await post(token, `/debris/boats/carry/${boatCase}`, { runId });
    assert.equal((await post(token, `/debris/boats/${runId}/land`, { weightKg: '240', landingName: 'Ko Loi' })).status, 303);

    assert.match(await (await get(token, '/debris')).text(), /240 kg came off/i);
    const closed = db.prepare('SELECT status FROM debris_cases WHERE id = ?').get(boatCase) as { status: string };
    assert.equal(closed.status, 'closed');
  });

  test('CALLING IT OFF SAYS THE RUBBISH IS STILL THERE, and puts the case back on the list', async () => {
    const token = await signIn(KEY.sichang);
    await arrange(token);
    const runId = (db.prepare('SELECT id FROM debris_boat_runs').get() as { id: string }).id;
    const boatCase = await boatOnly();
    await post(token, `/debris/boats/carry/${boatCase}`, { runId });
    assert.equal((await post(token, `/debris/boats/${runId}/cancel`, { reason: 'engine trouble' })).status, 303);

    const page = await (await get(token, '/debris')).text();
    assert.match(page, /engine trouble/);
    assert.match(page, /still on those beaches/i);
    const back = db.prepare('SELECT status FROM debris_cases WHERE id = ?').get(boatCase) as { status: string };
    assert.equal(back.status, 'open', 'a cancelled boat left the case marked as though somebody were going');
  });

  test('calling it off without words is refused', async () => {
    const token = await signIn(KEY.sichang);
    await arrange(token);
    const runId = (db.prepare('SELECT id FROM debris_boat_runs').get() as { id: string }).id;
    const res = await post(token, `/debris/boats/${runId}/cancel`, { reason: '   ' });
    assert.equal(res.status, 400);
    assert.match(await res.text(), /why no boat came/i);
  });

  test('another island’s desk cannot arrange, land or read a boat here', async () => {
    const sichang = await signIn(KEY.sichang);
    await arrange(sichang);
    const runId = (db.prepare('SELECT id FROM debris_boat_runs').get() as { id: string }).id;

    const shop = await signIn(KEY.shop);
    assert.equal((await post(shop, '/debris/boats', { plannedFor: TOMORROW, boatName: 'x', arrangedBy: 'y' })).status, 400);
    assert.equal((await post(shop, `/debris/boats/${runId}/land`, { weightKg: '10' })).status, 400);
    assert.equal((await get(shop, '/debris')).status, 403);
  });
});

/**
 * The cost page (CHV-35). The desk half of "what did the money do", and the
 * claims this page must not make while making them.
 */
describe('WHAT THE MONEY DID, AND WHAT THAT DOES NOT PROVE (CHV-35)', () => {
  const org = (id: string, en: string, th: string, kind = 'municipality') =>
    db.prepare('INSERT INTO organisations (id, name_en, name_th, kind, created_at) VALUES (?,?,?,?,?)')
      .run(id, en, th, kind, new Date().toISOString());

  test('with no budget recorded it says so, rather than drawing a page of zeroes', async () => {
    const token = await signIn(KEY.sichang);
    const page = await (await get(token, '/debris/value')).text();
    assert.match(page, /No body has recorded a reward budget/i);
    // A zero budget beside a zero spend reads as a programme that achieved
    // nothing, which is not what "nobody has funded one" means.
    assert.doesNotMatch(page, /0 THB\/kg/);
  });

  test('an officer records a budget and the page reports against it', async () => {
    const token = await signIn(KEY.sichang);
    org('org-sichang', 'Ko Sichang Municipality', 'เทศบาลเมืองเกาะสีชัง');

    const res = await post(token, '/debris/value/fund', { orgId: 'org-sichang', fundedTHB: '20000', basis: 'declared' });
    assert.equal(res.status, 303);

    const page = await (await get(token, '/debris/value')).text();
    assert.match(page, /20,000 THB/);
    assert.match(page, /Declared, not signed/);
    assert.match(page, /Budget left/);
  });

  test('THE PERIOD IS PRINTED, because a figure quoted without one is how this goes wrong', async () => {
    const token = await signIn(KEY.sichang);
    org('org-sichang', 'Ko Sichang Municipality', 'เทศบาลเมืองเกาะสีชัง');
    await post(token, '/debris/value/fund', { orgId: 'org-sichang', fundedTHB: '5000', basis: 'signed' });

    const page = await (await get(token, '/debris/value')).text();
    assert.match(page, /\d{4}-\d{2}-01 → \d{4}-\d{2}-\d{2}/, 'the page states figures with no period on them');
    assert.match(page, /Signed/);
  });

  test('THE PAGE SAYS THE REWARDS DID NOT CAUSE THE KILOGRAMS', async () => {
    const token = await signIn(KEY.sichang);
    org('org-sichang', 'Ko Sichang Municipality', 'เทศบาลเมืองเกาะสีชัง');
    await post(token, '/debris/value/fund', { orgId: 'org-sichang', fundedTHB: '5000', basis: 'declared' });

    const page = await (await get(token, '/debris/value')).text();
    assert.match(page, /caused the kilograms/i);
    assert.match(page, /no reward involved/i);
    // And the page must not deliver the verdict the ticket's title invites.
    for (const verdict of [/good value/i, /value for money/i, /worth it/i, /return on investment/i, /\bROI\b/]) {
      assert.doesNotMatch(page, verdict, 'the page delivered a verdict instead of the figures');
    }
  });

  test('and that reporting earns nothing — the claim the whole funnel rests on', async () => {
    const token = await signIn(KEY.sichang);
    org('org-sichang', 'Ko Sichang Municipality', 'เทศบาลเมืองเกาะสีชัง');
    await post(token, '/debris/value/fund', { orgId: 'org-sichang', fundedTHB: '5000', basis: 'declared' });

    assert.match(await (await get(token, '/debris/value')).text(), /report earns anything/i);
  });

  test('a body that is not on the books is refused, with a reason', async () => {
    const token = await signIn(KEY.sichang);
    const res = await post(token, '/debris/value/fund', { orgId: 'org-nope', fundedTHB: '100', basis: 'declared' });
    assert.equal(res.status, 400);
    assert.match(await res.text(), /No such body/i);
  });

  test('a negative budget is refused, with a reason', async () => {
    const token = await signIn(KEY.sichang);
    org('org-sichang', 'Ko Sichang Municipality', 'เทศบาลเมืองเกาะสีชัง');
    const res = await post(token, '/debris/value/fund', { orgId: 'org-sichang', fundedTHB: '-5', basis: 'declared' });
    assert.equal(res.status, 400);
    assert.match(await res.text(), /zero or more/i);
  });

  test('THE ISLAND COMES FROM THE LOGIN, never from the form', async () => {
    const token = await signIn(KEY.sichang);
    org('org-sichang', 'Ko Sichang Municipality', 'เทศบาลเมืองเกาะสีชัง');
    // A posted `area` for somebody else's island must change nothing.
    await post(token, '/debris/value/fund', {
      orgId: 'org-sichang', fundedTHB: '7000', basis: 'declared', area: 'samui',
    });
    const where = db.prepare('SELECT area FROM debris_reward_funds WHERE org_id = ?').get('org-sichang') as { area: string };
    assert.equal(where.area, 'koh-sichang');
  });

  test('ANOTHER ISLAND’S BUDGET IS NOT READABLE from this desk by query string', async () => {
    const token = await signIn(KEY.sichang);
    org('org-elsewhere', 'Somebody else', 'ที่อื่น');
    db.prepare(`INSERT INTO debris_reward_funds (org_id, area, funded_thb, basis, started_at, created_by)
                VALUES ('org-elsewhere','samui',999999,'signed',?,'x')`).run(new Date().toISOString());

    const page = await (await get(token, '/debris/value?org=org-elsewhere')).text();
    assert.doesNotMatch(page, /999,999/, 'a query string read another island’s budget');
    assert.match(page, /No body has recorded a reward budget/i);
  });

  test('a shop cannot open it or post to it, and gets no figures', async () => {
    const shop = await signIn(KEY.shop);
    assert.equal((await get(shop, '/debris/value')).status, 403);
    assert.equal((await post(shop, '/debris/value/fund', { orgId: 'org-x', fundedTHB: '1', basis: 'declared' })).status, 403);
  });

  test('a forged post is refused', async () => {
    const token = await signIn(KEY.sichang);
    org('org-sichang', 'Ko Sichang Municipality', 'เทศบาลเมืองเกาะสีชัง');
    const res = await post(token, '/debris/value/fund',
      { orgId: 'org-sichang', fundedTHB: '100', basis: 'declared' }, 'not-the-token');
    assert.equal(res.status, 403);
    const kept = db.prepare('SELECT COUNT(*) AS n FROM debris_reward_funds').get() as { n: number };
    assert.equal(kept.n, 0, 'a forged post recorded a budget');
  });

  test('the desk links to it, so an officer can find it', async () => {
    const token = await signIn(KEY.sichang);
    assert.match(await (await get(token, '/debris')).text(), /href="\/console\/debris\/value"/);
  });

  test('“value” is read as the page and not as a case id', async () => {
    const token = await signIn(KEY.sichang);
    const res = await get(token, '/debris/value');
    assert.equal(res.status, 200);
    assert.doesNotMatch(await res.text(), /notInYourQueue|not in your queue/i);
  });
});

/*
  WHO TAKES THE GLASS (CHV-33 -> the desk).

  The last link in the story. `buyersBuying` existed with nothing calling it;
  this is the screen that does. The rules below are what the desk may and may
  not say about a merchant who once named a price.

  THE REFUSAL THAT DECIDES THE WHOLE CARD. `debris-value.ts` already promises,
  in `NOT_CLAIMED`, that nothing prices rubbish. A card that puts "40 kg" next
  to "2.5 baht a kilo" prices the pile whether or not anybody writes the
  multiplication, so the card carries no weight and no total, and says why.
*/
describe('who buys what came off the beach', () => {
  const buyer = (over: Partial<Parameters<typeof submitScrapBuyer>[1]> = {}) => ({
    businessName: 'บุญรอด รับแก้ว',
    whereLabel: 'ศรีราชา',
    contactName: 'คุณรอด',
    contactPhone: '0812345678',
    contactEmail: null,
    note: null,
    quotes: [{ kind: 'net_rope' as const, bahtPerKg: 2.5, statedOn: '2026-12-01' }],
    ...over,
  });
  /*
    The copy a person actually reads. The console's own stylesheet carries a
    comment about "gold worth checking", and the page ships it: a rule about
    what the card SAYS has no business reading CSS.
  */
  const prose = (page: string) => page
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  const approved = (over: Parameters<typeof buyer>[0] = {}) => {
    const b = submitScrapBuyer(db, buyer(over));
    return approveScrapBuyer(db, { id: b.id, by: 'moderator' });
  };

  test('an approved buyer of what was reported is on the case, with a phone to ring', async () => {
    approved();
    const text = await (await get(await signIn(KEY.sichang), `/debris/${caseId}`)).text();
    assert.match(text, /บุญรอด รับแก้ว/, 'the buyer is not on the case page');
    assert.match(text, /0812345678/, 'there is no number to ring');
    assert.match(text, /ศรีราชา/, 'the page does not say where they take it');
  });

  test('a buyer still waiting for a decision is not shown to the desk', async () => {
    submitScrapBuyer(db, buyer());
    const text = await (await get(await signIn(KEY.sichang), `/debris/${caseId}`)).text();
    assert.doesNotMatch(text, /บุญรอด/, 'an undecided application reached the desk');
  });

  test('a buyer of something else is not on this case', async () => {
    approved({ quotes: [{ kind: 'glass', bahtPerKg: 2.5, statedOn: '2026-12-01' }] });
    const text = await (await get(await signIn(KEY.sichang), `/debris/${caseId}`)).text();
    assert.doesNotMatch(text, /บุญรอด/, 'a glass buyer was offered for a case of rope');
  });

  /*
    The pile in this fixture is what people standing on a beach said it was.
    Nobody has been yet. A card that says "buyers for this pile" would be
    offering certainty the case does not have.
  */
  test('before anybody goes, the card says these are the kinds that were reported', async () => {
    approved();
    const text = await (await get(await signIn(KEY.sichang), `/debris/${caseId}`)).text();
    assert.match(text, /reported|ผู้รายงานบอก|รายงานไว้/i,
      'the card does not say the kinds are only what was reported');
  });

  test('the price is said with the day it was said on, never as a rate', async () => {
    approved();
    const text = await (await get(await signIn(KEY.sichang), `/debris/${caseId}`)).text();
    assert.match(text, /2026-12-01/, 'the date the price was given is missing');
  });

  test('a price nobody has confirmed in months is said as old', async () => {
    approved({ quotes: [{ kind: 'net_rope', bahtPerKg: 2.5, statedOn: '2026-01-05' }] });
    const text = await (await get(await signIn(KEY.sichang), `/debris/${caseId}`)).text();
    assert.match(text, /ผ่านมานานแล้ว|a while ago/i, 'an old price is presented as current');
  });

  test('a buyer who would not name a price is still shown, with no number invented', async () => {
    approved({ quotes: [{ kind: 'net_rope', bahtPerKg: null, statedOn: '2026-12-01' }] });
    const text = await (await get(await signIn(KEY.sichang), `/debris/${caseId}`)).text();
    assert.match(text, /บุญรอด/, 'a buyer with no price was dropped');
    assert.match(text, /ไม่ได้บอกราคา|did not say/i, 'the page does not say they gave no price');
  });

  /*
    THE ONE THIS CARD EXISTS TO GET RIGHT. 6.4 kg at 2.5 baht is 16, and
    nothing on this page may be 16 - not as a total, not as a sum, not as a
    "worth". The weight is a fact and stays on the collection card above; the
    price is a fact and stays here; the product is a claim nobody made.
  */
  test('a collected case never multiplies the weight by the price', async () => {
    approved();
    const token = await signIn(KEY.sichang);
    const form = new FormData();
    form.set('csrf', __csrfFor(resolveSession(db, token)!));
    form.append('weightKg', '6.4');
    form.append('foundKinds', 'net_rope');
    form.append('left', 'none');
    await app.request(`/debris/${caseId}/close`, {
      method: 'POST', headers: { cookie: `${SESSION_COOKIE}=${token}; chivago_lang=th` }, body: form,
    });
    const text = await (await get(token, `/debris/${caseId}`)).text();
    assert.match(text, /6\.4/, 'the collected weight is not even on the page');
    assert.match(text, /2\.5/, 'the price the buyer named is not on the page');
    assert.doesNotMatch(prose(text), /\b16(?:\.0+)?\s*(?:บาท|baht|THB)/i,
      'the desk multiplied a weight by a price and called it money');
    assert.doesNotMatch(prose(text), /รวมเป็นเงิน|มูลค่ากอง|total value/i,
      'the desk put a value on a pile of rubbish');
    /*
      "Worth" is allowed to appear, but only inside a refusal - the card says
      what a pile is worth on the day is between the officer and the merchant.
      A flat ban on the word failed this test on the honest sentence, which is
      the same trap the trip-package screen's "reserved" rule fell into: read
      the mention with the words around it instead of banning the word. The
      window reaches BOTH ways, because the denial in that sentence trails the
      word rather than leading it.
    */
    const mentions = [...prose(text)
      .matchAll(/(?:\S+\s+){0,6}worth(?:\s+\S+){0,14}/gi)].map((m) => m[0]);
    for (const mention of mentions) {
      assert.match(mention, /between|not|nothing|neither|does not/i,
        `"worth" is used as a claim, not a refusal: ${mention}`);
    }
  });

  /*
    After somebody has been, the kinds are no longer a guess. The card has to
    stop saying "reported" and start saying what was found, because the phone
    call is now about a pile that exists.
  */
  test('once collected, the card is about what was found', async () => {
    approved({ quotes: [{ kind: 'glass', bahtPerKg: 1.5, statedOn: '2026-12-01' }] });
    const token = await signIn(KEY.sichang);
    const form = new FormData();
    form.set('csrf', __csrfFor(resolveSession(db, token)!));
    form.append('weightKg', '6.4');
    form.append('foundKinds', 'glass');
    form.append('left', 'none');
    await app.request(`/debris/${caseId}/close`, {
      method: 'POST', headers: { cookie: `${SESSION_COOKIE}=${token}; chivago_lang=th` }, body: form,
    });
    const text = await (await get(token, `/debris/${caseId}`)).text();
    assert.match(text, /บุญรอด/, 'the buyer of what was actually found is missing');
    assert.match(text, /เจอจริง|was found|found/i, 'the card still talks about what was reported');
  });

  test('the desk never says ChivarGo buys, sells or pays for any of it', async () => {
    approved();
    const text = await (await get(await signIn(KEY.sichang), `/debris/${caseId}`)).text();
    assert.doesNotMatch(text, /เรารับซื้อ|แอปรับซื้อ|ChivarGo (?:buys|sells|pays)/i);
  });

  test('a case with no approved buyer for its kinds says so, rather than showing nothing', async () => {
    const text = await (await get(await signIn(KEY.sichang), `/debris/${caseId}`)).text();
    assert.match(text, /ยังไม่มีผู้รับซื้อ|No buyer|nobody has/i,
      'an empty list is silent instead of saying why it is empty');
  });
});
