/** The island's results as a stranger reads them: the page, the file, and the addresses. */
import { strict as assert } from 'node:assert';
import { afterEach, describe, mock, test } from 'node:test';

delete process.env.CHIVAGO_OPEN_IDENTITY;
delete process.env.CHIVAGO_FENCE_OFF;
process.env.CHIVAGO_DB = ':memory:';
process.env.CHIVAGO_REGISTRATIONS_PER_HOUR = '0';
const { app, db } = await import('./server-node.ts');
const { cell, resultsCsv, shopMonthsCsv } = await import('./island-results-csv.ts');
const { resultsPage } = await import('./island-results-page.ts');
const { HELD_MS } = await import('./island-results-routes.ts');
type Results = import('./island-results-service.ts').IslandResults;
type Counts = import('./island-results-service.ts').ResultCounts;

const counts = (over: Partial<Counts> = {}): Counts => ({
  sent: 0, passed: 0, refused: 0, waiting: 0, people: 0, deeds: { cup: 0, walk: 0, cleanup: 0, other: 0 },
  weightKg: null, weighed: 0, couponsGiven: 0, couponsUsed: 0, ...over,
});
const results = (total: Partial<Counts> = {}, unchecked = 0): Results => ({
  asOf: '2027-01-16T05:00:00.000Z', total: counts(total), months: [{ month: '2027-01', ...counts(total) }], unchecked,
});
const marksIn = (html: string): number => (html.match(/<svg /g) ?? []).length;
const ORIGIN = 'https://example.test';

describe('the page', () => {
  test('one mark is one job', () => {
    const html = resultsPage(ORIGIN, 'th', results({ sent: 7, passed: 7, people: 5, deeds: { cup: 7, walk: 0, cleanup: 0, other: 0 } }), false);
    assert.match(html, /<b>7<\/b> แก้ว/);
    // Seven cups, and one faint mark for each of the four kinds nobody has done.
    assert.equal(marksIn(html), 7 + 4);
  });

  test('past sixty the marks stop and the rest is a number', () => {
    const html = resultsPage(ORIGIN, 'en', results({ sent: 75, passed: 75, people: 40, deeds: { cup: 75, walk: 0, cleanup: 0, other: 0 } }), false);
    assert.equal(marksIn(html), 60 + 4);
    assert.match(html, />\+15</);
  });

  test('before the first job it says what it will count, and no nought is made large', () => {
    const html = resultsPage(ORIGIN, 'th', results(), false);
    assert.match(html, /ยังไม่มีงานที่ผ่านการตรวจ/);
    assert.match(html, /หน้านี้จะนับ/);
    assert.doesNotMatch(html, /<b>0<\/b>/);
  });

  test('a clean-up nobody weighed says so, and never nought kilograms', () => {
    const some = { sent: 2, passed: 2, people: 2, deeds: { cup: 0, walk: 0, cleanup: 2, other: 0 } };
    assert.match(resultsPage(ORIGIN, 'th', results(some), false), /ยังไม่มีใครชั่งน้ำหนัก/);
    assert.doesNotMatch(resultsPage(ORIGIN, 'th', results(some), false), /0 กก\./);
    assert.match(resultsPage(ORIGIN, 'th', results({ ...some, weightKg: 3.2, weighed: 1 }), false), /3\.2 กก\. จาก 1 ครั้งที่ชั่ง/);
  });

  test('every row of the month table says which month it is', () => {
    const html = resultsPage(ORIGIN, 'en', results({ sent: 1, passed: 1, people: 1 }), false);
    assert.match(html, /<th scope="row">Jan 2027<\/th>/);
    assert.match(html, /<table aria-labelledby="by-month">/);
  });

  test('jobs set apart are said, and only when there are some', () => {
    assert.match(resultsPage(ORIGIN, 'en', results({}, 3), false), /Another 3 with no record of a location check are not/);
    assert.doesNotMatch(resultsPage(ORIGIN, 'en', results(), false), /no record of a location check/);
  });

  test('a practice server says its figures are not the island\'s', () => {
    assert.match(resultsPage(ORIGIN, 'th', results(), true), /ไม่ใช่ผลจริงของเกาะ/);
    assert.doesNotMatch(resultsPage(ORIGIN, 'th', results(), false), /สนามซ้อม/);
  });
});

describe('the file', () => {
  const lines = (csv: string): string[] => csv.split('\r\n');

  test('opens in Excel as Thai, with the table first', () => {
    const csv = resultsCsv(results({ sent: 3, passed: 2, refused: 1, people: 2, deeds: { cup: 2, walk: 0, cleanup: 0, other: 0 } }), 'th', false);
    assert.equal(csv.charCodeAt(0), 0xfeff);
    assert.match(lines(csv)[0]!, /^\ufeffเดือน,งานที่ส่ง,ผ่าน,ไม่ผ่าน/);
    assert.equal(lines(csv)[1], '2027-01,3,2,1,0,2,2,0,0,,0,0,0', 'never weighed is an empty cell');
    assert.match(lines(csv)[2]!, /^รวม,3,2,1/);
  });

  test('a shop cannot name itself a formula', () => {
    assert.equal(cell('=1+1'), "'=1+1");
    assert.equal(cell('@here'), "'@here");
    assert.equal(cell('Tea, "the" shop'), '"Tea, ""the"" shop"');
    assert.match(shopMonthsCsv([{ month: '2027-01', shopName: '=cmd()', given: 2, used: 1 }], 'en'), /\r\n2027-01,'=cmd\(\),2,1\r\n/);
  });
});

describe('the addresses', () => {
  const get = (path: string) => app.request(path);
  afterEach(() => { delete process.env.CHIVAGO_FENCE_OFF; mock.restoreAll(); });
  /** Past the seconds one count is held for. */
  const later = (times: number): void => { const at = Date.now() + times * (HELD_MS + 1); mock.method(Date, 'now', () => at); };

  test('anybody may read it, and reading it makes nobody an account', async () => {
    const before = (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
    const res = await get('/results/th');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/html/);
    assert.match(res.headers.get('cache-control') ?? '', /max-age=10/);
    assert.match(await res.text(), /<h1>ผลของเกาะสีชัง<\/h1>/);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n, before);
  });

  test('the short address goes to Thai, and a language we do not have is not a page', async () => {
    const short = await get('/results');
    assert.deepEqual([short.status, short.headers.get('location')], [302, '/results/th']);
    assert.equal((await get('/results/zh')).status, 404);
    assert.equal((await get('/results/zh/monthly.csv')).status, 404);
  });

  test('the file comes down with a name that says what it is', async () => {
    const res = await get('/results/en/monthly.csv');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/csv; charset=utf-8/);
    assert.match(res.headers.get('content-disposition') ?? '', /filename="koh-sichang-results-\d{4}-\d{2}-en\.csv"/);
    assert.deepEqual([...new Uint8Array(await res.arrayBuffer()).slice(0, 3)], [0xef, 0xbb, 0xbf]);
  });

  test('neither names a person who did a job or a shop that gave a coupon', async () => {
    const at = new Date().toISOString();
    const q = db.prepare("SELECT id FROM quests WHERE code = 'SG-12'").get() as { id: string } | undefined;
    const questId = q?.id ?? 'q-cup';
    db.prepare("INSERT OR IGNORE INTO hosts (id, name, type) VALUES ('h-results','Team','community')").run();
    if (!q) {
      db.prepare(
        `INSERT INTO quests (id, code, name_en, name_th, where_label, duration, reward_points, host_id, kind, lat, lng, geofence_radius_m)
         VALUES (?,'SG-12','Cup','แก้ว','Pier','5 min',0,'h-results','today',13.15,100.81,100)`,
      ).run(questId);
    }
    db.prepare("INSERT INTO users (id, display_name, locale, created_at) VALUES ('u_secret_name','Somebody Real','th',?)").run(at);
    db.prepare("INSERT INTO quest_progress (user_id, quest_id, stage, joined_at, fence_enforced) VALUES ('u_secret_name',?,'complete',?,1)").run(questId, at);
    db.prepare(
      `INSERT INTO proofs (id, user_id, quest_id, photos, submitted_at, reviewed_at, approved) VALUES ('p-results','u_secret_name',?,'[]',?,?,1)`,
    ).run(questId, at, at);
    db.prepare("INSERT INTO users (id, display_name, locale, created_at) VALUES ('u_shopkeeper','Owner Real','th',?)").run(at);
    db.prepare(
      `INSERT INTO local_shops (id, owner_id, name, category, area_key, lat, lng, created_at, updated_at)
       VALUES ('s-results','u_shopkeeper','Secret Cafe','food','koh-sichang',13.16,100.81,?,?)`,
    ).run(at, at);
    db.prepare(
      `INSERT INTO offers (id, category, name, merchant, merchant_short, cost_points, shop_id)
       VALUES ('o-results','food','Iced tea','Secret Cafe','Cafe',50,'s-results')`,
    ).run();
    db.prepare(
      `INSERT INTO vouchers (id, offer_id, user_id, merchant, code, cost_points, issued_at, expires_at, redeemed_at, status, source_kind, source_ref)
       VALUES ('v-results','o-results','u_secret_name','Secret Cafe','CG-SECRET',0,?,?,?,'redeemed','quest',?)`,
    ).run(at, at, at, `quest:${questId}`);
    later(1);
    for (const path of ['/results/en', '/results/en/monthly.csv']) {
      const text = await (await get(path)).text();
      assert.doesNotMatch(text, /Somebody Real|u_secret_name|p-results|Owner Real|u_shopkeeper|Secret Cafe|Iced tea|CG-SECRET/);
    }
    const shown = await (await get('/results/en')).text();
    assert.match(shown, /<b>1<\/b> cup</);
    assert.match(shown, /<b>1<\/b> coupon</);
  });

  test('a practice server counts what it could not check, and says so', async () => {
    later(2);
    await get('/results/en');
    db.prepare("UPDATE quest_progress SET fence_enforced = 0 WHERE user_id = 'u_secret_name'").run();
    assert.doesNotMatch(await (await get('/results/en')).text(), /Another 1 with/, 'one count serves everybody for a few seconds');
    later(1);
    assert.match(await (await get('/results/en')).text(), /Another 1 with no record/);
    process.env.CHIVAGO_FENCE_OFF = '1';
    const practice = await (await get('/results/en')).text();
    assert.match(practice, /<b>1<\/b> cup</);
    assert.match(practice, /role="note"/);
  });
});
