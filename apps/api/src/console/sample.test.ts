import { strict as assert } from 'node:assert';
import { existsSync } from 'node:fs';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from '../db-node.ts';
import { hashApiKey, SESSION_COOKIE } from '../host-auth.ts';
import { LOCALES } from './i18n.ts';
import { consoleRoutes } from './routes.ts';
import { SAMPLE_COUNT, sampleCoupons, sampleDecisions, sampleJobs } from './sample-data.ts';
import { SAMPLE_WORDS } from './sample-words.ts';

/*
  Somebody who opens the console before the first job arrives sees an empty
  page and cannot tell what it is for. The sample shows it full - and has to
  say on every page that it is made up, reach no real address, and write
  nothing, because these figures are the ones the island's results are read from.
*/

const KEYS = { host: 'chv_SAMPL-EHOST-SAMPL-EHOST', team: 'chv_SAMPL-ETEAM-SAMPL-ETEAM', shop: 'chv_SAMPL-ESHOP-SAMPL-ESHOP' };
type Who = keyof typeof KEYS;
const KIND = { host: ['community', 'host'], team: ['platform', 'moderator'], shop: ['operator', 'host'] } as const;
const PAGES = ['/sample', ...Array.from({ length: SAMPLE_COUNT }, (_, i) => `/sample/job/${i + 1}`), '/sample/history', '/sample/coupons'];

let db: DB;
let app: ReturnType<typeof consoleRoutes>;
let cookies: Record<Who, string>;

const form = (fields: Record<string, string>, headers: Record<string, string> = {}) => ({
  method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(fields),
});
const open = (who: Who, path: string, lang = 'th') => app.request(path, { headers: { cookie: `${cookies[who]}; chivago_lang=${lang}` } });
const page = async (who: Who, path: string, lang = 'th'): Promise<string> => {
  const res = await open(who, path, lang);
  assert.equal(res.status, 200, `${who} ${path}`);
  return res.text();
};
const main = (text: string): string => /<main class="page">[\s\S]*<\/main>/.exec(text)?.[0] ?? '';
const local = (location: string | null): string => (location ?? '').replace(/^\/console/, '') || '/';
const press = async (n: number, fields: Record<string, string>): Promise<string> => {
  const res = await app.request(`/sample/job/${n}`, form(fields, { cookie: cookies.host }));
  assert.equal(res.status, 303);
  return local(res.headers.get('location'));
};
/** Every row of every table, so nothing can be written anywhere without this noticing. */
const everything = (): string => JSON.stringify(
  (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[])
    .map(({ name }) => [name, db.prepare(`SELECT * FROM "${name}"`).all()]),
);

beforeEach(async () => {
  db = openTestDb();
  app = consoleRoutes(db);
  cookies = {} as Record<Who, string>;
  for (const who of Object.keys(KEYS) as Who[]) {
    db.prepare('INSERT INTO hosts (id,name,type,role,api_key_hash,created_at) VALUES (?,?,?,?,?,?)')
      .run(`h-${who}`, `The ${who}`, KIND[who][0], KIND[who][1], hashApiKey(KEYS[who]), new Date().toISOString());
    const res = await app.request('/login', form({ key: KEYS[who], reviewer: 'Nok' }));
    cookies[who] = `${SESSION_COOKIE}=${/chivago_host=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1]}`;
  }
});

describe('finding the sample', () => {
  test('an empty queue offers it, and a queue with work in it does not', async () => {
    assert.match(main(await page('host', '/')), /href="\/console\/sample"/);
    const now = new Date().toISOString();
    db.prepare("INSERT INTO users (id,display_name,created_at) VALUES ('u-1','u-1',?)").run(now);
    db.prepare(`INSERT INTO quests (id,code,name_en,name_th,where_label,duration,reward_points,host_id,kind,lat,lng,geofence_radius_m)
      VALUES ('q-1','QQ-1','A quest','x','Here','45 min',150,'h-host','today',13.16,100.81,120)`).run();
    db.prepare("INSERT INTO proofs (id,user_id,quest_id,photos,submitted_at) VALUES ('p-1','u-1','q-1','[]',?)").run(now);
    const busy = main(await page('host', '/'));
    assert.match(busy, /href="\/console\/proof\/p-1"/);
    assert.doesNotMatch(busy, /href="\/console\/sample"/);
  });

  test('a stranger is sent to sign in, and a tour operator is refused', async () => {
    assert.equal((await app.request('/sample')).status, 303);
    assert.equal((await open('shop', '/sample')).status, 403);
  });
});

describe('nobody can take it for real', () => {
  test('every page says it is made up, in every language, in a band that stays on the screen', async () => {
    for (const lang of LOCALES) {
      for (const path of PAGES) {
        const text = main(await page('team', path, lang));
        assert.match(text, /<div class="sample-band" role="note">/, path);
        assert.ok(text.includes(SAMPLE_WORDS.band[lang]), `${path} ${lang}`);
      }
    }
    assert.match(await page('host', '/sample'), /\.sample-band \{[^}]*position:sticky/);
  });

  test('a shop or a person in it is called a sample', () => {
    for (const lang of LOCALES) {
      const report = sampleCoupons(new Date(), lang);
      const names = [...report.settings, ...report.months].map((line) => line.shopName);
      for (const name of [...names, ...sampleDecisions(new Date(), lang).map((d) => d.reviewedBy ?? '')]) {
        assert.match(name, /ตัวอย่าง|sample|示例/i, name);
      }
    }
    for (const item of sampleJobs(new Date())) assert.match(item.userId, /^sample-/);
  });

  test('its links and its forms lead nowhere that changes or reads somebody’s work', async () => {
    for (const path of PAGES) {
      const text = main(await page('team', path));
      for (const [, , address] of text.matchAll(/(href|action)="([^"]+)"/g)) {
        assert.match(address!, /^\/console(\/sample(\/.*|\?.*)?|\/practice)?$/, `${path} leads to ${address}`);
      }
      assert.doesNotMatch(text, /name="csrf"/, path);
    }
  });
});

describe('what it shows', () => {
  test('the first page is full: the count, each job, the oldest first and one of them late', async () => {
    const jobs = sampleJobs(new Date());
    assert.equal(jobs.length, SAMPLE_COUNT);
    assert.ok(jobs[0]!.overdue);
    jobs.slice(1).forEach((job, i) => assert.ok(job.waitingHours < jobs[i]!.waitingHours, job.proofId));
    const text = main(await page('host', '/sample'));
    assert.ok(text.includes(`มี ${SAMPLE_COUNT} งานรอตรวจ`));
    for (let n = 1; n <= SAMPLE_COUNT; n += 1) assert.ok(text.includes(`href="/console/sample/job/${n}"`), String(n));
  });

  test('every picture is one the app already has', () => {
    for (const item of sampleJobs(new Date())) {
      assert.ok(item.photos.length > 0);
      for (const photo of item.photos) {
        assert.ok(existsSync(new URL(`../../../mobile/public${photo.url}`, import.meta.url)), photo.url);
      }
    }
  });

  test('a job opens on the page a real one opens on', async () => {
    const text = main(await page('host', '/sample/job/1'));
    assert.match(text, /เดินแทนนั่งรถ/);
    assert.match(text, /name="decision" value="approve"/);
    assert.match(text, /<select id="reason"/);
  });

  test('the coupons add up: what each shop used is what its months say', () => {
    const { settings, months } = sampleCoupons(new Date(), 'th');
    for (const line of settings) {
      const mine = months.filter((m) => m.shopName === line.shopName);
      assert.equal(mine.reduce((sum, m) => sum + m.used, 0), line.used, line.shopName);
      for (const m of mine) assert.equal(m.valueTHB, m.used * line.valueTHB!, line.shopName);
      assert.ok(line.used <= line.issued && line.issued <= line.given && line.given <= line.limit!, line.shopName);
    }
  });

  test('a table that becomes cards on a phone is still a table to a screen reader', async () => {
    for (const path of ['/sample/history', '/sample/coupons']) {
      const table = /<table class="table stack"[\s\S]*?<\/table>/.exec(await page('team', path))?.[0] ?? '';
      assert.match(table, /^<table class="table stack" role="table">/, path);
      assert.doesNotMatch(table, /<(tr|th|td|thead|tbody)(?! role=)[ >]/, path);
    }
  });

  test('coupons are the team’s page, so a host is shown no way to them', async () => {
    assert.doesNotMatch(main(await page('host', '/sample')), /sample\/coupons/);
    assert.equal(local((await open('host', '/sample/coupons')).headers.get('location')), '/sample');
    assert.match(main(await page('team', '/sample')), /sample\/coupons/);
  });
});

describe('pressing a button in it', () => {
  test('says what would have happened, takes the job off the list, and writes nothing', async () => {
    const before = everything();
    for (const [fields, words] of [
      [{ decision: 'approve', reason: '' }, SAMPLE_WORDS.approved.th.split('{reward}')[0]!],
      [{ decision: 'reject', reason: 'wrong_day' }, SAMPLE_WORDS.rejected.th],
      [{ decision: 'reject', reason: '', note: 'ถ่ายให้เห็นแก้วด้วย' }, SAMPLE_WORDS.rejected.th],
    ] as const) {
      const text = main(await page('host', await press(2, fields)));
      assert.ok(text.includes(words), words);
      assert.ok(text.includes(`มี ${SAMPLE_COUNT - 1} งานรอตรวจ`));
      assert.doesNotMatch(text, /sample\/job\/2"/);
    }
    for (const path of PAGES) await open('team', path);
    assert.equal(everything(), before);
  });

  test('turning a job down asks why, as the real page does', async () => {
    const back = await press(3, { decision: 'reject', reason: '', note: '  ' });
    assert.equal(back, '/sample/job/3?need=reason#decide');
    assert.match(main(await page('host', back.replace('#decide', ''))), /role="alert"/);
  });

  test('the words that ask why are not left under the bar and the band', async () => {
    assert.match(await page('host', '/sample/job/3?need=reason'), /\.sample-band ~ \[id\][^}]*scroll-margin-top:136px/);
  });

  test('an address that means nothing goes back to the start', async () => {
    for (const path of ['/sample/job/0', `/sample/job/${SAMPLE_COUNT + 1}`, '/sample/job/x']) {
      assert.equal(local((await open('host', path)).headers.get('location')), '/sample', path);
    }
    const text = main(await page('host', '/sample?pressed=constructor&job=99'));
    assert.ok(text.includes(`มี ${SAMPLE_COUNT} งานรอตรวจ`));
    assert.doesNotMatch(text, /class="done"/);
  });
});
