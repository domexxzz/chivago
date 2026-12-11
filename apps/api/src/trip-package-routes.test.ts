import { strict as assert } from 'node:assert';
import { test, describe, before } from 'node:test';

/**
 * The trip-package routes, over HTTP. CHV-31.
 *
 * `trip-bundle-service.test.ts` proves the mechanism. This proves the parts
 * only the real middleware chain can show, which `boat-routes.test.ts` and
 * `transit-routes.test.ts` both exist for: a package must be filed under the
 * traveller who asked for it, and one traveller must not reach another's
 * over the wire.
 *
 * It also pins the thing this ticket is about. There is NO route that
 * cancels both halves, and the sentence a traveller gets back when a package
 * comes apart says both halves survived - because the expensive version of
 * this mistake is somebody walking away from "cancel my trip" believing a
 * seat was freed.
 */

delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_DB = ':memory:';

const { app, db } = await import('./server-node.ts');
const { addListing, sendInquiry, withdrawInquiry } = await import('./inquiry-service.ts');

const json = async (res: Response | Promise<Response>) =>
  (await (await res).json()) as { ok: boolean; data?: any; code?: string };

const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  app.request(path, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** A new account, and the two things a test needs from it: its key and its id. */
const register = async (label: string): Promise<{ key: string; id: string }> => {
  const res = await json(await send('POST', '/devices', { label }));
  assert.ok(res.ok, `could not register ${label}`);
  const key = res.data.deviceKey as string;
  const id = res.data.userId as string;
  assert.ok(key && id, 'registration answered without a key or a user id');
  return { key, id };
};

const asMe = (key: string) => ({ 'x-chivago-device-key': key });

const SAILS = '2027-01-19';
const NOW = new Date('2027-01-10T03:00:00.000Z');

/**
 * A held seat, written straight into the table.
 *
 * `BOAT_CROSSINGS` is empty until somebody stands at the Si Racha pier
 * (docs/87), so `POST /boats/:crossingId/holds` correctly refuses every
 * crossing and there is no way over HTTP to come by a seat yet. The row is
 * the same shape `holdSeats` writes, `was_counted = 0` included, which is
 * what every hold on this island is today: a request nobody counted.
 */
const seats = (userId: string, id: string): string => {
  db.prepare(`INSERT INTO seat_holds
    (id, resource_kind, resource_id, user_id, depart_date, depart_time, seats, was_counted, status, created_at)
    VALUES (?, 'boat', 'x-sichang', ?, ?, '07:30', 2, 0, 'open', ?)`)
    .run(id, userId, SAILS, NOW.toISOString());
  return id;
};

const room = (userId: string, forDate = SAILS): string => {
  const listing = addListing(db, {
    operatorId: 'op-stay-routes', kind: 'stay', titleEn: 'Sichang View rooms',
    titleTh: 'ห้องพักสีชังวิว', whereLabel: 'Tha Lang', fromTHB: null, licenceNo: null,
  }, NOW).id;
  return sendInquiry(db, {
    listingId: listing, userId, forDate, partySize: 2, message: 'A room for the night?',
  } as Parameters<typeof sendInquiry>[1], NOW).id;
};

let keyA = '';
let keyB = '';
let anaId = '';
let boId = '';

before(async () => {
  ({ key: keyA, id: anaId } = await register('package-rider-a'));
  ({ key: keyB, id: boId } = await register('package-rider-b'));
  db.prepare("INSERT INTO hosts (id,name,type) VALUES ('op-stay-routes','Sichang View','company')").run();
});

describe('a package is the traveller’s own', () => {
  test('a signed-out caller is refused, so the routes sit below the auth middleware', async () => {
    const list = await send('GET', '/trip-packages');
    assert.equal(list.status, 401, 'anybody could read somebody’s trips');
    const tie = await send('POST', '/trip-packages', { holdId: 'x', inquiryId: 'y' });
    assert.equal(tie.status, 401, 'anybody could tie a package onto a fallback account');
  });

  test('a traveller with nothing has an empty list, not an error', async () => {
    const res = await json(await send('GET', '/trip-packages', undefined, asMe(keyA)));
    assert.ok(res.ok);
    assert.deepEqual(res.data.packages, []);
  });

  test('ties over the wire and files it under the caller, not a fallback account', async () => {
    const res = await json(await send('POST', '/trip-packages', {
      holdId: seats(anaId, 'hold-a1'), inquiryId: room(anaId),
    }, asMe(keyA)));
    assert.ok(res.ok, `tying was refused: ${res.code}`);
    assert.equal(res.data.tied.userId, anaId);
    assert.match(res.data.says.en, /not a booking/i);

    const mine = await json(await send('GET', '/trip-packages', undefined, asMe(keyA)));
    assert.equal(mine.data.packages.length, 1);
    const theirs = await json(await send('GET', '/trip-packages', undefined, asMe(keyB)));
    assert.deepEqual(theirs.data.packages, [], 'one traveller’s package showed up in another’s list');
  });

  test('ANOTHER TRAVELLER’S HOLD IS 404, NOT 403', async () => {
    const res = await send('POST', '/trip-packages', {
      holdId: seats(boId, 'hold-b1'), inquiryId: room(anaId),
    }, asMe(keyA));
    assert.equal(res.status, 404);
    const body = await json(res);
    assert.equal(body.code, 'NOT_FOUND');
  });

  test('one traveller cannot untie another’s package', async () => {
    const theirs = await json(await send('POST', '/trip-packages', {
      holdId: seats(boId, 'hold-b2'), inquiryId: room(boId),
    }, asMe(keyB)));
    assert.ok(theirs.ok, `tying was refused: ${theirs.code}`);

    const stolen = await send('POST', `/trip-packages/${theirs.data.tied.id}/untie`, undefined, asMe(keyA));
    assert.equal(stolen.status, 404);

    const still = await json(await send('GET', '/trip-packages', undefined, asMe(keyB)));
    assert.equal(still.data.packages.length, 1, 'somebody else’s untie went through');
  });
});

describe('what the wire refuses, and in what words', () => {
  test('a body with no ids is a bad request, not a 500', async () => {
    const res = await send('POST', '/trip-packages', { holdId: 42 }, asMe(keyA));
    assert.equal(res.status, 400);
    assert.equal((await json(res)).code, 'BAD_REQUEST');
  });

  test('a question that is over answers HALF_ENDED', async () => {
    const inquiry = room(anaId);
    withdrawInquiry(db, anaId, inquiry, NOW);
    const res = await send('POST', '/trip-packages', {
      holdId: seats(anaId, 'hold-a2'), inquiryId: inquiry,
    }, asMe(keyA));
    assert.equal(res.status, 409);
    assert.equal((await json(res)).code, 'HALF_ENDED');
  });

  test('a room for the night before the boat answers STAY_BEFORE_SAILING', async () => {
    const res = await send('POST', '/trip-packages', {
      holdId: seats(anaId, 'hold-a3'), inquiryId: room(anaId, '2027-01-18'),
    }, asMe(keyA));
    assert.equal(res.status, 400);
    assert.equal((await json(res)).code, 'STAY_BEFORE_SAILING');
  });

  test('a seat already in a trip answers ALREADY_TIED', async () => {
    const hold = seats(anaId, 'hold-a4');
    const first = await json(await send('POST', '/trip-packages', {
      holdId: hold, inquiryId: room(anaId),
    }, asMe(keyA)));
    assert.ok(first.ok, `tying was refused: ${first.code}`);
    const again = await send('POST', '/trip-packages', { holdId: hold, inquiryId: room(anaId) }, asMe(keyA));
    assert.equal(again.status, 409);
    assert.equal((await json(again)).code, 'ALREADY_TIED');
  });
});

describe('UNTYING CANCELS NEITHER HALF, AND THE WIRE SAYS SO', () => {
  test('both halves are still there afterwards, and the words promise nothing else', async () => {
    const hold = seats(anaId, 'hold-a5');
    const inquiry = room(anaId);
    const tied = await json(await send('POST', '/trip-packages', {
      holdId: hold, inquiryId: inquiry,
    }, asMe(keyA)));
    assert.ok(tied.ok, `tying was refused: ${tied.code}`);

    const res = await json(await send('POST', `/trip-packages/${tied.data.tied.id}/untie`, undefined, asMe(keyA)));
    assert.ok(res.ok);
    assert.equal(res.data.untied, true);
    for (const lang of ['en', 'th', 'zh'] as const) {
      const said = res.data.says[lang] as string;
      assert.match(said, /\S/, `${lang} is empty`);
      assert.doesNotMatch(
        said,
        /cancelled both|both cancelled|ยกเลิกทั้งคู่|ยกเลิกทั้งสอง/i,
        `${lang} claims untying cancelled both halves`,
      );
    }

    const holds = await json(await send('GET', '/boats/holds', undefined, asMe(keyA)));
    const kept = (holds.data.holds as { id: string; status: string }[]).find((h) => h.id === hold);
    assert.equal(kept?.status, 'open', 'untying a package gave the seats back');

    const asked = await json(await send('GET', '/inquiries', undefined, asMe(keyA)));
    const open = (asked.data as { id: string; now: string }[]).find((i) => i.id === inquiry);
    assert.equal(open?.now, 'sent', 'untying a package withdrew the question');
  });
});
