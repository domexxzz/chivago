import { strict as assert } from 'node:assert';
import { existsSync, statSync } from 'node:fs';
import { beforeEach, describe, test } from 'node:test';

import { REJECTION_REASONS, REJECTION_REASON_KEYS } from '@chivago/core';
import { openTestDb, type DB } from '../db-node.ts';
import { hashApiKey, SESSION_COOKIE } from '../host-auth.ts';
import { formatDateTime, LOCALES } from './i18n.ts';
import { marksFor, practiceJobs, readGiven } from './review-practice-jobs.ts';
import { PRACTICE_WORDS } from './review-practice-words.ts';
import { consoleRoutes } from './routes.ts';

/*
  A reviewer on the island meets the real queue the moment they sign in. The
  practice is five made-up jobs on the same page as a real one, each with its
  answer straight after - and it must never become a row anybody counts.
*/

/** The paper pack's answers, in its order. */
const RIGHT = ['no_work_shown', 'approve', 'not_at_site', 'approve', 'wrong_day'];
const KEY = 'chv_SICHA-NGHOS-TKEYS-AMPLE';

let db: DB;
let app: ReturnType<typeof consoleRoutes>;
let cookie: string;

const form = (fields: Record<string, string>, headers: Record<string, string> = {}) => ({
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
  body: new URLSearchParams(fields),
});

async function signIn(key: string): Promise<string> {
  const res = await app.request('/login', form({ key, reviewer: 'Nok' }));
  const token = /chivago_host=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
  assert.ok(token, 'signed in');
  return `${SESSION_COOKIE}=${token}`;
}

function addHost(id: string, type: string, key: string): void {
  db.prepare('INSERT INTO hosts (id,name,type,api_key_hash,created_at) VALUES (?,?,?,?,?)')
    .run(id, id, type, hashApiKey(key), new Date().toISOString());
}

const get = (path: string, lang = 'th') => app.request(path, { headers: { cookie: `${cookie}; chivago_lang=${lang}` } });
const page = async (path: string, lang = 'th') => {
  const res = await get(path, lang);
  assert.equal(res.status, 200, path);
  return res.text();
};
/** The console is mounted under /console; the test app is not. */
const local = (location: string | null) => (location ?? '').replace(/^\/console/, '') || '/';

/** Presses a button on job `n` and returns where the page goes next. */
async function decide(n: number, given: string, answer: string): Promise<string> {
  const fields = answer === 'approve' ? { decision: 'approve', reason: '' } : { decision: 'reject', reason: answer };
  const res = await app.request(`/practice/${n}`, form({ ...fields, given }, { cookie }));
  assert.equal(res.status, 303);
  return local(res.headers.get('location'));
}

beforeEach(async () => {
  db = openTestDb();
  app = consoleRoutes(db);
  addHost('h-sc', 'community', KEY);
  cookie = await signIn(KEY);
});

describe('finding the practice', () => {
  test('the queue offers it, with nothing waiting', async () => {
    assert.match(await page('/'), /href="\/console\/practice"/);
  });

  test('a stranger is sent to sign in, and a tour operator is refused', async () => {
    assert.equal((await app.request('/practice')).status, 303);
    const posted = await app.request('/practice/1', form({ decision: 'approve', given: '' }));
    assert.equal(posted.headers.get('location'), '/console/login');
    addHost('h-op', 'operator', 'chv_OPERA-TORSK-EYSAM-PLEXX');
    cookie = await signIn('chv_OPERA-TORSK-EYSAM-PLEXX');
    assert.equal((await get('/practice')).status, 403);
  });

  test('the first page says the jobs are made up and that nothing is kept', async () => {
    const body = await page('/practice');
    assert.match(body, /งานสมมติ 5 งาน/);
    assert.match(body, /ไม่เก็บคะแนน/);
    assert.match(body, /href="\/console\/practice\/1"/);
  });
});

describe('a practice job', () => {
  test('is drawn as a real one: picture, checks, every reason, both buttons', async () => {
    const body = await page('/practice/3?given=approve.approve');
    assert.match(body, /src="\/media\/practice\/job-3\.webp"/);
    assert.match(body, /ภาพที่ไกลสุดอยู่ห่าง 1536 ม\./);
    assert.match(body, /class="dot fail"/);
    for (const key of REJECTION_REASON_KEYS) assert.ok(body.includes(`value="${key}"`), key);
    assert.match(body, /name="decision" value="approve"/);
    assert.match(body, /name="decision" value="reject"/);
  });

  test('says on the page that it is practice, and cannot be sent to the real desk', async () => {
    const body = await page('/practice/1');
    assert.match(body, /งานฝึก 1 จาก 5/);
    assert.match(body, /action="\/console\/practice\/1"/);
    assert.doesNotMatch(body, /\/console\/decide|name="proofId"|name="csrf"/);
    // The real page warns that points go out at once. Here they do not.
    assert.doesNotMatch(body, /ปล่อยแต้มทันที/);
  });

  test('does not give its answer away', async () => {
    const jobs = practiceJobs(new Date());
    for (const [i, job] of jobs.entries()) {
      const body = await page(`/practice/${i + 1}${i ? `?given=${RIGHT.slice(0, i).join('.')}` : ''}`);
      assert.ok(!body.includes(job.because.th), `job ${i + 1}`);
      assert.ok(!body.includes(job.lesson.th), `job ${i + 1}`);
    }
  });

  test('turning one down needs a reason, and nothing already answered is lost', async () => {
    const res = await app.request('/practice/2', form({ decision: 'reject', reason: '', given: 'no_work_shown' }, { cookie }));
    const back = local(res.headers.get('location'));
    assert.equal(back, '/practice/2?given=no_work_shown&need=reason#decide');
    const body = await page(back.replace('#decide', ''));
    // The words are inside the form the address jumps to, not at the top of a long page.
    assert.ok(body.indexOf('role="alert"') > body.indexOf('id="decide"'));
    assert.match(body, /role="alert"/);
    assert.match(body, /name="given" value="no_work_shown"/);
  });
});

describe('the answer', () => {
  test('the paper pack\'s answers are all right, and the last page says five of five', async () => {
    let given = '';
    for (const [i, answer] of RIGHT.entries()) {
      const to = await decide(i + 1, given, answer);
      const body = await page(to);
      assert.match(body, /data-mark="right"/, `job ${i + 1}`);
      given = [given, answer].filter(Boolean).join('.');
      assert.ok(body.includes(i < 4 ? `/console/practice/${i + 2}?given=${given}` : `/console/practice/done?given=${given}`));
    }
    const done = await page(`/practice/done?given=${given}`);
    assert.match(done, /ตรงกับเฉลย 5 จาก 5 งาน/);
  });

  test('passing a throwaway cup is wrong, and the page says why', async () => {
    const body = await page(await decide(1, '', 'approve'));
    assert.match(body, /data-mark="wrong"/);
    assert.ok(body.includes(`ไม่อนุมัติ (${REJECTION_REASONS.no_work_shown.th})`));
    assert.match(body, /แก้วพลาสติกใช้ครั้งเดียว/);
  });

  test('turning it down for another reason is told apart from getting it wrong', async () => {
    const body = await page(await decide(1, '', 'too_few_photos'));
    assert.match(body, /data-mark="reason"/);
    const done = await page(`/practice/done?given=too_few_photos.approve.not_at_site.approve.wrong_day`);
    assert.match(done, /ตรงกับเฉลย 4 จาก 5 งาน/);
  });

  test('shows the distance and the time under the picture again, where the reason points', async () => {
    const body = await page('/practice/3/answer?given=approve.approve.approve');
    assert.match(body, /1,536 m จากพื้นที่ภารกิจ/);
    // The fifth lesson compares the picture's date with the day it was sent.
    assert.match(await page(`/practice/5/answer?given=${RIGHT.join('.')}`), /ส่งเมื่อ/);
  });

  test('grey dots are no reason to turn a job down', async () => {
    const body = await page(await decide(4, RIGHT.slice(0, 3).join('.'), 'not_at_site'));
    assert.match(body, /data-mark="wrong"/);
    assert.match(body, /จุดเทา/);
  });
});

describe('an address somebody changed by hand', () => {
  for (const path of [
    '/practice/2', '/practice/2?given=nonsense', '/practice/2?given=approve.approve', '/practice/0', '/practice/6',
    '/practice/x', '/practice/1/answer', '/practice/done', '/practice/done?given=approve', '/practice/2?given=__proto__',
  ]) {
    test(`${path} goes back to the start`, async () => {
      const res = await get(path);
      assert.equal(res.status, 303);
      assert.equal(res.headers.get('location'), '/console/practice');
    });
  }

  test('only real answers are read, five at most', () => {
    assert.deepEqual(readGiven('approve.wrong_day'), ['approve', 'wrong_day']);
    assert.deepEqual(readGiven(undefined), []);
    assert.equal(readGiven('approve.<script>'), null);
    assert.equal(readGiven(Array(6).fill('approve').join('.')), null);
  });
});

describe('nothing is kept', () => {
  const everyTable = () => Object.fromEntries(
    (db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[])
      .map(({ name }) => [name, JSON.stringify(db.prepare(`SELECT * FROM "${name}"`).all())]),
  );

  test('the whole practice, mistakes included, leaves every table as it was', async () => {
    const before = everyTable();
    assert.ok(Object.keys(before).length > 50, 'read the real schema');
    await page('/practice');
    let given = '';
    for (const [i, answer] of ['approve', 'duplicate', 'approve', 'approve', 'wrong_day'].entries()) {
      await page(`/practice/${i + 1}${given ? `?given=${given}` : ''}`);
      await page(await decide(i + 1, given, answer));
      given = [given, answer].filter(Boolean).join('.');
    }
    await page(`/practice/done?given=${given}`);
    assert.deepEqual(everyTable(), before);
  });
});

describe('the sample jobs', () => {
  test('have a right answer each, both kinds, and their pictures are light', () => {
    const jobs = practiceJobs(new Date());
    assert.deepEqual(jobs.map((j) => j.right), RIGHT);
    for (const job of jobs) {
      const file = new URL(`../../../mobile/public${job.item.photos[0]!.url}`, import.meta.url);
      assert.ok(existsSync(file), job.item.photos[0]!.url);
      assert.ok(statSync(file).size < 100 * 1024, job.item.photos[0]!.url);
    }
  });

  test('the fifth was photographed on another day, whatever the hour', () => {
    const day = (iso: string) => formatDateTime(iso, 'en').split(',')[0];
    for (let hour = 0; hour < 24; hour += 1) {
      const { item } = practiceJobs(new Date(Date.UTC(2027, 0, 9, hour, 50)))[4]!;
      assert.notEqual(day(item.photos[0]!.takenAt!), day(item.submittedAt), `${hour}:50 UTC`);
      assert.equal(item.checks.find((c) => c.key === 'timing')?.status, 'fail');
    }
  });

  test('the other four are of one day, soon after midnight too, and none is from the future', () => {
    const day = (iso: string) => formatDateTime(iso, 'en').split(',')[0];
    // 17:00 UTC is midnight in Bangkok, where the console prints its times.
    for (let minute = -5; minute < 120; minute += 1) {
      const now = new Date(Date.UTC(2027, 0, 9, 17, minute));
      for (const [i, { item }] of practiceJobs(now).slice(0, 4).entries()) {
        const at = `job ${i + 1}, ${minute} min after midnight`;
        assert.equal(day(item.arrivedAt!), day(item.submittedAt), at);
        const { takenAt } = item.photos[0]!;
        if (takenAt) assert.equal(day(takenAt), day(item.submittedAt), at);
        assert.ok(item.waitingHours > 0 && item.waitingHours < 3, at);
      }
    }
  });

  test('marks: right, the right button for another reason, and wrong', () => {
    assert.deepEqual(
      marksFor(['duplicate', 'approve', 'approve', 'duplicate', 'wrong_day'], practiceJobs(new Date())),
      ['reason', 'right', 'wrong', 'wrong', 'right'],
    );
  });
});

describe('words', () => {
  test('every line is there in all three languages', () => {
    const lines = [...Object.values(PRACTICE_WORDS), ...practiceJobs(new Date()).flatMap((j) => [j.because, j.lesson])];
    for (const line of lines.flat()) {
      for (const locale of LOCALES) assert.ok(line[locale]?.trim(), JSON.stringify(line));
      assert.match(line.th, /[ก-๛]/);
      assert.doesNotMatch(`${line.en}${line.zh}`, /[ก-๛]/);
    }
  });

  test('English and Chinese pages carry no Thai in the practice itself', async () => {
    for (const lang of ['en', 'zh']) {
      const body = await page('/practice/1/answer?given=approve', lang);
      const main = body.slice(body.indexOf('</header>'));
      assert.doesNotMatch(main, /[ก-๛]/, lang);
    }
  });

  test('changing the language keeps the place', async () => {
    const body = await page('/practice/2?given=approve');
    assert.ok(body.includes(`/console/lang/en?to=${encodeURIComponent('/console/practice/2?given=approve')}`));
  });
});
