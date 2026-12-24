/**
 * `scripts/practice-crowd.mjs` opens the app on many new phones at once and
 * says how many got in. Its answer decides a setting for the stage, so it must
 * not count a phone that was turned away, or one that saw an empty page.
 */
import { strict as assert } from 'node:assert';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';

import {
  closePractice, count, KEY, no, openPractice, practice, reset, routes, runCommand,
} from './practice-server-stand-in.ts';

before(openPractice);
after(closePractice);

const crowd = (phones: number, env: Record<string, string> = {}) =>
  runCommand('practice-crowd.mjs', [String(phones), '0'], env);

/** Who has signed in since the reset. The practice server itself seeds none with a key. */
const phonesLeft = () => count('SELECT COUNT(*) AS n FROM device_keys');

beforeEach(() => { practice.resets = 0; });
afterEach(() => {
  practice.fault = () => null;
  process.env.CHIVAGO_REGISTRATIONS_PER_HOUR = '0';
  routes.__resetRegistrationsForTests();
});

describe('a hall on one connection', () => {
  test('every phone opens all three pages, and none of them is left behind', async () => {
    let letIn = 0;
    practice.fault = (request, path) => { if (request.method === 'POST' && path === '/devices') letIn += 1; return null; };
    const { code, out } = await crowd(30);
    assert.equal(code, 0, out);
    assert.equal(letIn, 30);
    for (const page of ['หน้าแรก', 'ภารกิจ', 'แผนที่']) assert.match(out, new RegExp(`${page}\\s+30/30`), out);
    assert.match(out, /ทั้ง 30 เครื่อง/);
    assert.equal(practice.resets, 2, 'before and after');
    assert.equal(phonesLeft(), 0);
    assert.equal(out.includes(KEY), false, 'the key is in the output');
  });

  test('says which phone the ceiling turned away first, and with what', async () => {
    process.env.CHIVAGO_REGISTRATIONS_PER_HOUR = '5';
    const { code, out } = await crowd(8);
    assert.equal(code, 1);
    for (const page of ['หน้าแรก', 'ภารกิจ', 'แผนที่']) assert.match(out, new RegExp(`${page}\\s+5/8`), out);
    assert.match(out, /ติดก่อน.*\/devices.*429.*TOO_MANY_REGISTRATIONS/);
    assert.match(out, /3 ครั้ง.*\/devices/);
    // The words around it, because the address above has a random port: 40177 once read as a 401.
    assert.doesNotMatch(out, /ตอบ 401/, 'a phone that was turned away is counted once, not once for each page');
    assert.equal(practice.resets, 2, 'a hall that did not fit is emptied too');
    assert.equal(phonesLeft(), 0);
  });
});

describe('a page that did not open is not counted', () => {
  test('one refused answer costs that page and no other', async () => {
    let asked = 0;
    practice.fault = (_request, path) => {
      // Asked by the quests page and by no other: Home asks for /quests as well now.
      if (path !== '/standing') return null;
      asked += 1;
      return asked === 1 ? no(500) : null;
    };
    const { code, out } = await crowd(4);
    assert.equal(code, 1);
    assert.match(out, /หน้าแรก\s+4\/4/);
    assert.match(out, /ภารกิจ\s+3\/4/);
    assert.match(out, /แผนที่\s+4\/4/);
    assert.match(out, /ติดก่อน.*\/standing.*500.*BROKEN/);
  });

  test('a quest list with nothing in it is not the quest page', async () => {
    practice.fault = (request, path) => (path === '/quests' && !new URL(request.url).search
      ? Response.json({ ok: true, data: { quests: [] } }) : null);
    const { code, out } = await crowd(2);
    assert.equal(code, 1);
    assert.match(out, /ภารกิจ\s+0\/2/);
  });

  test('nor is one the app would have given up waiting for', async () => {
    practice.fault = async (_request, path) => {
      if (path === '/explored') await new Promise((done) => { setTimeout(done, 8_200); });
      return null;
    };
    const { code, out } = await crowd(1);
    assert.equal(code, 1);
    assert.match(out, /แผนที่\s+0\/1\s+.*8\.\d/, 'it still says how long it took');
    assert.match(out, /\/explored.*ช้ากว่า 8 วิ/);
  });

  test('an account that came after the app stopped waiting is no account, on any page', async () => {
    practice.fault = async (_request, path) => {
      if (path === '/devices') await new Promise((done) => { setTimeout(done, 8_200); });
      return null;
    };
    const { code, out } = await crowd(1);
    assert.equal(code, 1);
    for (const page of ['หน้าแรก', 'ภารกิจ', 'แผนที่']) assert.match(out, new RegExp(`${page}\\s+0/1`), out);
  });

  test('the first refusal is the one that came first, not the one whose page finished first', async () => {
    let accounts = 0;
    practice.fault = async (_request, path) => {
      // Whichever is let in first is refused at once and then kept waiting. The other is turned away in between.
      if (path === '/devices') accounts += 1;
      if (path === '/devices' && accounts === 2) { await new Promise((done) => { setTimeout(done, 700); }); return no(429); }
      if (path === '/sos') return no(500);
      if (path === '/notifications') await new Promise((done) => { setTimeout(done, 1_500); });
      return null;
    };
    const { out } = await crowd(2);
    // Both set off together, so either of them can be the one that is let in.
    assert.match(out, /ติดก่อน: เครื่องที่ [12] \/sos.*500/, out);
  });

  test('a connection that drops is a phone that did not get in, not a crash', async () => {
    practice.fault = (_request, path) => (path === '/profile'
      ? new Response(new ReadableStream({ start: (c) => c.error(new Error('cut')) }), { headers: { 'content-type': 'application/json' } }) : null);
    const { code, out } = await crowd(2);
    assert.equal(code, 1);
    assert.match(out, /หน้าแรก\s+0\/2/);
    assert.match(out, /ภารกิจ\s+2\/2/);
    assert.doesNotMatch(out, /\n\s+at /, 'a stack is not a reason');
    assert.equal(practice.resets, 2);
  });
});

describe('a server that will not be emptied again', () => {
  test('the numbers are still told, and so is what was left behind', async () => {
    practice.fault = (_request, path) => (path === '/practice/reset' && practice.resets === 1 ? no(500, 'bucket gone') : null);
    const { code, out } = await crowd(3);
    assert.equal(code, 1);
    assert.match(out, /ภารกิจ\s+3\/3/);
    assert.match(out, /ล้างไม่สำเร็จ.*practice-reset\.mjs.*bucket gone/);
    assert.doesNotMatch(out, /ล้างข้อมูลซ้อมให้แล้ว/);
    assert.equal(phonesLeft(), 3);
    await reset();
  });
});

describe('before any phone is let loose', () => {
  test('a key the server does not know stops it, so no phone is left that cannot be cleared', async () => {
    const { code, out } = await crowd(3, { CHIVAGO_PRACTICE_KEY: 'x'.repeat(24) });
    assert.equal(code, 1);
    assert.match(out, /practice\/reset/);
    assert.equal(phonesLeft(), 0);
  });

  test('a page that does not load the app stops it', async () => {
    practice.fault = (_request, path) => (path.startsWith('/_expo/') ? new Response('nothing', { status: 404 }) : null);
    const { code, out } = await crowd(3);
    assert.equal(code, 1);
    assert.match(out, /โหลดไฟล์แอปไม่ได้/);
    assert.equal(phonesLeft(), 0);
  });
});
