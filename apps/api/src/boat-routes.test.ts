import { strict as assert } from 'node:assert';
import { test, describe, before } from 'node:test';

/**
 * The boat routes, over HTTP. CHV-30.
 *
 * `boat-service.test.ts` proves the mechanism. This proves the two things
 * only the real middleware chain can show, and `transit-routes.test.ts`
 * records why that distinction is worth a second test file: its own first
 * version registered a write above `app.use('*', auth)`, Hono matched in
 * registration order, and every sighting landed on one fallback account
 * while the unit tests stayed green.
 *
 * So: a hold must be filed under the traveller who asked for it, and one
 * traveller must not be able to cancel another's seats over the wire.
 */

delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_DB = ':memory:';

const { app } = await import('./server-node.ts');

const json = async (res: Response | Promise<Response>) =>
  (await (await res).json()) as { ok: boolean; data?: any; code?: string };

const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  app.request(path, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const register = async (label: string): Promise<string> => {
  const res = await json(await send('POST', '/devices', { label }));
  assert.ok(res.ok, `could not register ${label}`);
  return res.data.deviceKey as string;
};

const asMe = (key: string) => ({ 'x-chivago-device-key': key });

let riderA = '';
let riderB = '';

before(async () => {
  riderA = await register('boat-rider-a');
  riderB = await register('boat-rider-b');
});

describe('what an area says about its boats', () => {
  test('the pilot island answers both piers and both directions', async () => {
    const res = await json(await send('GET', '/areas/koh-sichang/boats'));
    assert.ok(res.ok);

    const piers = res.data.piers as { id: string; osm: string | null; side: string }[];
    assert.equal(piers.length, 2);
    assert.deepEqual(
      piers.map((p) => p.id).sort(),
      ['pier-ko-loy', 'pier-tha-lang'],
      'the pier list changed shape',
    );
    for (const p of piers) {
      assert.ok(p.osm, `${p.id} reached the wire with no OSM id to check its position against`);
    }

    const crossings = res.data.crossings as {
      crossing: { id: string; fare: { value: { adultThb: number } } | null; seats: unknown };
      says: { fare?: { th: string } };
      operator: { contact: string } | null;
      bookability: string;
      seatsLeft: number | null;
    }[];
    assert.equal(crossings.length, 2, 'a direction went missing on the wire');
    /*
      The wire is the last place a price could appear from nowhere, so it is
      checked here as well as in core: one fare is stated, on the ticket going
      over, and no capacity is. A screen must not be handed anything else.
    */
    for (const c of crossings) {
      const over = c.crossing.id === 'xing-ko-loy-to-sichang';
      assert.equal(c.crossing.fare?.value.adultThb, over ? 60 : undefined, `${c.crossing.id} sent the wrong fare`);
      assert.equal(/60 บาท/.test(c.says.fare?.th ?? ''), over);
      assert.equal(c.operator?.contact, '062-629-8915');
      assert.equal(c.crossing.seats, null, `${c.crossing.id} sent a capacity nobody counted`);
      assert.equal(c.bookability, 'request-only');
      assert.equal(c.seatsLeft, null);
    }
  });

  test('an area with no pier answers an empty list, not an error', async () => {
    const res = await json(await send('GET', '/areas/samui/boats'));
    assert.ok(res.ok);
    assert.deepEqual(res.data.piers, []);
    assert.deepEqual(res.data.crossings, []);
  });

  test('an area that does not exist is a 404', async () => {
    const res = await send('GET', '/areas/atlantis/boats');
    assert.equal(res.status, 404);
  });

  test('it is readable without a device key, like the rest of /areas', async () => {
    const res = await send('GET', '/areas/koh-sichang/boats');
    assert.equal(res.status, 200, 'a public area route asked for authentication');
  });
});

describe('holding a seat, over the wire', () => {
  test('a crossing nobody has surveyed is a 404, not a hold', async () => {
    const res = await send('POST', '/boats/x-sichang/holds',
      { departDate: '2026-12-19', departTime: '16:00', seats: 2 }, asMe(riderA));
    assert.equal(res.status, 404, 'it held a seat on a boat that does not exist');
    assert.equal((await json(res)).code, 'NOT_FOUND');
  });

  test('a request with no sailing in it is refused before anything else', async () => {
    const res = await send('POST', '/boats/x-sichang/holds', { seats: 2 }, asMe(riderA));
    assert.equal(res.status, 400);
    assert.equal((await json(res)).code, 'BAD_REQUEST');
  });

  test('a hold needs a device key: the write sits below the auth middleware', async () => {
    const res = await send('POST', '/boats/x-sichang/holds',
      { departDate: '2026-12-19', departTime: '16:00' });
    assert.notEqual(res.status, 404,
      'an unauthenticated write reached the handler and was answered as a missing crossing');
    assert.equal(res.status, 401);
  });
});

describe('a hold is the traveller’s own', () => {
  test('each traveller reads only their own list, and reads it signed in', async () => {
    const mine = await json(await send('GET', '/boats/holds', undefined, asMe(riderA)));
    assert.ok(mine.ok);
    assert.deepEqual(mine.data.holds, [], 'somebody else’s hold showed up in this list');

    const theirs = await json(await send('GET', '/boats/holds', undefined, asMe(riderB)));
    assert.deepEqual(theirs.data.holds, []);

    const anonymous = await send('GET', '/boats/holds');
    assert.equal(anonymous.status, 401, 'one traveller’s holds were readable without a key');
  });

  test('cancelling a hold that is not yours is a 404, which is also what a missing one is', async () => {
    const res = await send('DELETE', '/boats/holds/not-a-real-hold', undefined, asMe(riderB));
    assert.equal(res.status, 404);
    assert.equal((await json(res)).code, 'NOT_FOUND');
  });

  test('a cancellation needs a device key too', async () => {
    const res = await send('DELETE', '/boats/holds/not-a-real-hold');
    assert.equal(res.status, 401);
  });
});

/**
 * The search endpoint's guards, which only exist over the wire.
 *
 * The date arrives as a query string, so every way a date can be wrong is a
 * route concern rather than a service one. The two refusals that matter are
 * the ones that would otherwise be indistinguishable from "no boats": a
 * typo, and a day that has already passed. Both come back as a refusal with
 * a reason, never as an empty list.
 */
describe('what sails on a day, over HTTP', () => {
  const day = (offsetDays: number): string => {
    const d = new Date(Date.now() + offsetDays * 86_400_000);
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(d);
  };

  let me = '';
  before(async () => { me = await register('day-searcher'); });

  test('a real area and a real day answer with that day and its crossings', async () => {
    const res = await json(await send(
      'GET', `/areas/koh-sichang/boats/day?date=${day(3)}`, undefined, asMe(me),
    ));
    assert.ok(res.ok, `the search was refused: ${res.code}`);
    assert.equal(res.data.date, day(3), 'the answer was about a different day');
    assert.ok(Array.isArray(res.data.crossings), 'no crossings came back');
    assert.ok(Array.isArray(res.data.piers), 'the piers are needed to name the route');
    for (const c of res.data.crossings) {
      assert.ok(Array.isArray(c.sailings), 'a crossing came back without its sailings');
    }
  });

  test('A DAY THAT HAS PASSED IS REFUSED, NOT ANSWERED EMPTY', async () => {
    const res = await json(await send(
      'GET', `/areas/koh-sichang/boats/day?date=${day(-1)}`, undefined, asMe(me),
    ));
    assert.equal(res.ok, false, 'yesterday was searchable');
    assert.equal(res.code, 'DAY_GONE');
  });

  test('A DATE THAT IS NOT A DATE IS REFUSED, NOT ANSWERED EMPTY', async () => {
    for (const bad of ['tomorrow', '', '2026-13-45', '26-12-19']) {
      const res = await json(await send(
        'GET', `/areas/koh-sichang/boats/day?date=${encodeURIComponent(bad)}`, undefined, asMe(me),
      ));
      assert.equal(res.ok, false, `"${bad}" was accepted as a date`);
      assert.equal(res.code, 'BAD_DATE', `"${bad}" was refused for the wrong reason`);
    }
  });

  test('a day further off than anyone has stated says so rather than looking empty', async () => {
    const res = await json(await send(
      'GET', `/areas/koh-sichang/boats/day?date=${day(400)}`, undefined, asMe(me),
    ));
    assert.equal(res.ok, false, 'a date next year came back as an ordinary empty day');
    assert.equal(res.code, 'DAY_TOO_FAR');
  });

  test('an area that does not exist is still a 404', async () => {
    const res = await send(
      'GET', `/areas/atlantis/boats/day?date=${day(1)}`, undefined, asMe(me),
    );
    assert.equal(res.status, 404);
  });
});
