import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { runInNewContext } from 'node:vm';

import { cancelTravellerBooking } from '../accommodation-booking.ts';
import { FIXTURE_NOW, hotelFixture, type HotelFixture } from '../accommodation-fixture.ts';
import { hashApiKey, resolveSession, SESSION_COOKIE } from '../host-auth.ts';
import { consoleRoutes, __csrfFor } from './routes.ts';

/**
 * The property hears about a booking in the console: a number on the menu, a
 * list on the accommodation page, and one button that says it has been seen.
 */

const KEY = 'chv_NEWSA-NEWSB-NEWSC-NEWSD';
let hotel: HotelFixture;
let app: ReturnType<typeof consoleRoutes>;
let cookie = '';
let csrf = '';
const switchBefore = process.env.CHIVAGO_STAY_BOOKING;

const get = async (path: string) => {
  const res = await app.request(path, { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } });
  return { status: res.status, text: await res.text() };
};
const waiting = async (path = '/inquiries/waiting') =>
  JSON.parse((await get(path)).text) as { pending: number; stays: number; staysAt: string };
const post = (path: string, body: Record<string, string>) => app.request(path, {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: `${SESSION_COOKIE}=${cookie}` },
  body: new URLSearchParams(body),
  redirect: 'manual',
});
const later = (minutes: number) => new Date(FIXTURE_NOW.getTime() + minutes * 60_000);

const signIn = async (type: string) => {
  hotel.db.prepare('UPDATE hosts SET type=?,api_key_hash=?,created_at=? WHERE id=?')
    .run(type, hashApiKey(KEY), FIXTURE_NOW.toISOString(), hotel.operatorId);
  const login = await app.request('/login', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ key: KEY, reviewer: 'Desk' }),
  });
  cookie = /chivago_host=([^;]+)/.exec(login.headers.get('set-cookie') ?? '')?.[1] ?? '';
  const session = resolveSession(hotel.db, cookie);
  assert.ok(session, `login failed: ${login.status}`);
  csrf = __csrfFor(session);
};

beforeEach(async () => {
  hotel = hotelFixture();
  app = consoleRoutes(hotel.db);
  await signIn('operator');
});
afterEach(() => {
  if (switchBefore === undefined) delete process.env.CHIVAGO_STAY_BOOKING;
  else process.env.CHIVAGO_STAY_BOOKING = switchBefore;
});

describe('the number the open page asks for', () => {
  test('counts bookings beside questions, and says nothing about who', async () => {
    assert.deepEqual(await waiting(), { pending: 0, stays: 0, staysAt: '' });
    hotel.book('ana');
    assert.deepEqual(await waiting(), { pending: 0, stays: 1, staysAt: FIXTURE_NOW.toISOString() });
  });

  test('is there for a hotel that also reviews volunteer work', async () => {
    await signIn('hotel');
    hotel.book('ana');
    assert.equal((await waiting('/pending')).stays, 1);
  });
});

describe('the list', () => {
  test('says who is coming and when, and opens the desk on that day', async () => {
    const made = hotel.book('ana');
    const { text } = await get('/accommodations');
    assert.match(text, /จองใหม่/);
    assert.match(text, new RegExp(made.reference));
    assert.match(text, /Pim Srisai/);
    const link = /href="([^"]*view=desk[^"]*opsDate=2026-12-10[^"]*)"/.exec(text)?.[1] ?? '';
    assert.ok(link, 'no way to the desk');
    assert.doesNotMatch(link, /Pim|0899/);
  });

  test('is on the property itself too, whatever screen is open', async () => {
    hotel.book('ana');
    for (const query of ['&step=4', '&view=desk']) {
      assert.match((await get(`/accommodations?id=${hotel.propertyId}${query}`)).text, /class="stay-news/);
    }
  });

  test('shows a reason as words, never as markup', async () => {
    const made = hotel.book('ana');
    cancelTravellerBooking(hotel.db, 'ana', made.reservationId, '<script>x</script>', later(5));
    const { text } = await get('/accommodations');
    assert.match(text, /&lt;script&gt;x/);
    assert.doesNotMatch(text, /<script>x/);
  });

  test('stays out of the way while booking in the app is closed and nothing has happened', async () => {
    process.env.CHIVAGO_STAY_BOOKING = '0';
    assert.doesNotMatch((await get('/accommodations')).text, /class="stay-news/);
    process.env.CHIVAGO_STAY_BOOKING = '1';
    const { text } = await get('/accommodations');
    assert.match(text, /class="stay-news/);
    assert.match(text, /id="notify-me"/);
  });
});

describe('the seen button', () => {
  const upTo = async (path = '/accommodations') =>
    /name="upTo" value="([^"]+)"/.exec((await get(path)).text)?.[1] ?? '';
  const seenPath = () => `/accommodations/${hotel.propertyId}/news/seen`;

  test('clears the number and comes back to the page it was on', async () => {
    hotel.book('ana');
    const fromList = await post(seenPath(), { csrf, upTo: await upTo() });
    assert.equal(fromList.status, 303);
    assert.equal(fromList.headers.get('location'), '/console/accommodations');
    assert.equal((await waiting()).stays, 0);

    hotel.book('bo', {}, 'promptpay', later(5));
    const fromProperty = await post(seenPath(), {
      csrf, upTo: await upTo(`/accommodations?id=${hotel.propertyId}&view=desk&opsDate=2026-12-10`),
      onProperty: '1', view: 'desk', opsDate: '2026-12-10',
    });
    assert.equal(
      fromProperty.headers.get('location'),
      `/console/accommodations?id=${hotel.propertyId}&view=desk&opsDate=2026-12-10`,
    );
    assert.equal((await waiting()).stays, 0);
  });

  test('needs the page it came from, and a time off that page', async () => {
    hotel.book('ana');
    assert.equal((await post(seenPath(), { csrf: 'wrong', upTo: await upTo() })).status, 403);
    const bad = await post(seenPath(), { csrf, upTo: 'soon' });
    assert.match(bad.headers.get('location') ?? '', /error=/);
    assert.equal((await waiting()).stays, 1);
  });

  test('cannot be pressed for somebody else’s property', async () => {
    hotel.book('ana');
    const time = await upTo();
    hotel.db.prepare("INSERT INTO hosts (id,name,type) VALUES ('other','Other','operator')").run();
    hotel.db.prepare("UPDATE accommodation_properties SET operator_id='other'").run();
    const res = await post(seenPath(), { csrf, upTo: time });
    assert.match(res.headers.get('location') ?? '', /error=/);
    const { booking_news_seen_at: seenAt } = hotel.db
      .prepare('SELECT booking_news_seen_at FROM accommodation_properties').get() as { booking_news_seen_at: string | null };
    assert.equal(seenAt, null);
  });
});

describe('the script on every page', () => {
  interface Answer { pending: number; stays: number; staysAt: string }
  const COMPUTER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0';
  const open = async (answers: Answer[], { userAgent = COMPUTER, refuses = false } = {}) => {
    const { text } = await get('/inquiries');
    const script = [...text.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!)
      .find((body) => body.includes('stay-badge'));
    assert.ok(script, 'the page has no poll');
    const told: string[] = [];
    const element = () => ({ textContent: '', style: { display: '' }, addEventListener: () => undefined });
    const badges: Record<string, ReturnType<typeof element>> = {
      'pending-badge': element(), 'stay-badge': element(), 'notify-me': element(),
    };
    const document = {
      title: 'Desk', hidden: false, addEventListener: () => undefined,
      getElementById: (id: string) => badges[id] ?? null,
    };
    class Notification {
      static permission = 'granted';
      constructor(_title: string, options: { tag: string }) {
        if (refuses) throw new TypeError('Illegal constructor');
        told.push(options.tag);
      }
    }
    let tick = () => undefined as void;
    const queue = [...answers];
    const settle = () => new Promise((resolve) => { setTimeout(resolve, 0); });
    runInNewContext(script, {
      document, Notification, window: { Notification }, navigator: { userAgent },
      setInterval: (run: () => void) => { tick = run; },
      fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve(queue.shift() ?? null) }),
    });
    await settle();
    return { told, badges, document, next: async () => { tick(); await settle(); } };
  };
  const at = (minutes: number) => later(minutes).toISOString();

  test('puts the number on the menu at once, without announcing what was already there', async () => {
    const page = await open([{ pending: 1, stays: 2, staysAt: at(0) }]);
    assert.equal(page.badges['stay-badge']!.textContent, ' · 2');
    assert.equal(page.badges['pending-badge']!.textContent, ' · 1');
    assert.equal(page.document.title, '(3) Desk');
    assert.deepEqual(page.told, []);
  });

  test('announces a new one, and a cancellation that leaves the number the same', async () => {
    const page = await open([
      { pending: 0, stays: 0, staysAt: '' },
      { pending: 0, stays: 1, staysAt: at(1) },
      { pending: 0, stays: 1, staysAt: at(1) },
      { pending: 0, stays: 1, staysAt: at(2) },
      { pending: 0, stays: 0, staysAt: '' },
      { pending: 0, stays: 1, staysAt: at(1) },
    ]);
    for (let i = 0; i < 5; i += 1) await page.next();
    assert.deepEqual(page.told, ['chivago-stays', 'chivago-stays']);
  });

  test('keeps the number moving on a phone that cannot show a pop-up', async () => {
    const answers = () => [{ pending: 0, stays: 0, staysAt: '' }, { pending: 0, stays: 1, staysAt: at(1) }];
    const android = await open(answers(), { userAgent: 'Mozilla/5.0 (Linux; Android 16) Chrome/143 Mobile', refuses: true });
    assert.equal(android.badges['notify-me']!.style.display, 'none', 'a button that cannot work is not offered');
    const other = await open(answers(), { refuses: true });
    for (const page of [android, other]) {
      await page.next();
      assert.equal(page.badges['stay-badge']!.textContent, ' · 1');
    }
  });

  test('still announces a question', async () => {
    const page = await open([{ pending: 0, stays: 0, staysAt: '' }, { pending: 1, stays: 0, staysAt: '' }]);
    await page.next();
    assert.deepEqual(page.told, ['chivago-pending']);
  });
});
