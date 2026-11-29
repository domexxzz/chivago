/**
 * POST /internal/identity - who a device key belongs to, for the market.
 *
 * MarketVerse has no users table and no buyer sign-in: it takes the ChivaGo
 * device key the browser already holds, asks this route who it is, and keeps
 * the id and nothing else. The tests that matter most here are the ones about
 * what is NOT in the answer - a name or an email leaking into this body would
 * break the privacy claim the whole split rests on, and nothing in the market
 * would look wrong.
 *
 * The caller is fixed and already deployed (`server/identity.ts` over there):
 * it reads `userId` at the top level, and treats anything that is not a
 * non-empty string - and every non-2xx - as "nobody". So the shape asserted
 * below is a contract with another repository, not a style choice.
 */
import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

process.env.CHIVAGO_DB = ':memory:';
const SECRET = 'market-shared-secret-long-enough';
process.env.CHIVAGO_MARKET_SECRET = SECRET;
delete process.env.CHIVAGO_OPEN_IDENTITY;

const { app, db } = await import('./server-node.ts');
const { registerDevice, revokeDevice } = await import('./account-service.ts');
const { MIN_MARKET_SECRET_LENGTH } = await import('./market-identity.ts');

/** The call the market makes, down to the header name. */
const ask = (body: unknown, secret: string | null = SECRET) =>
  app.request('/internal/identity', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(secret === null ? {} : { 'x-market-secret': secret }),
    },
    body: JSON.stringify(body),
  });

let known: { userId: string; deviceKey: string };

beforeEach(() => {
  process.env.CHIVAGO_MARKET_SECRET = SECRET;
  known = registerDevice(db, { displayName: 'Nok', label: 'phone' });
});

describe('who may ask', () => {
  test('the right secret is let in', async () => {
    assert.equal((await ask({ deviceKey: known.deviceKey })).status, 200);
  });

  test('a wrong secret and no secret at all are refused alike', async () => {
    const wrong = await ask({ deviceKey: known.deviceKey }, 'not-the-secret-but-long-enough');
    const none = await ask({ deviceKey: known.deviceKey }, null);
    assert.equal(wrong.status, 403);
    assert.equal(none.status, 403);
    // Same wording, so the answer never says WHICH it was.
    assert.deepEqual(await wrong.json(), await none.json());
  });

  test('an empty secret header is refused, not treated as a match', async () => {
    assert.equal((await ask({ deviceKey: known.deviceKey }, '')).status, 403);
  });

  test('a deployment with no secret configured refuses everybody', async () => {
    delete process.env.CHIVAGO_MARKET_SECRET;
    // Including a caller offering the empty string, which is what an unset
    // secret would have compared equal to without the placeholder.
    assert.equal((await ask({ deviceKey: known.deviceKey }, '')).status, 403);
    assert.equal((await ask({ deviceKey: known.deviceKey }, SECRET)).status, 403);
    assert.equal((await ask({ deviceKey: known.deviceKey }, null)).status, 403);
  });

  test('a secret too short to be one is treated as no secret', async () => {
    const short = 'a'.repeat(MIN_MARKET_SECRET_LENGTH - 1);
    process.env.CHIVAGO_MARKET_SECRET = short;
    assert.equal((await ask({ deviceKey: known.deviceKey }, short)).status, 403);
  });

  test('a refusal never reveals whether the key exists', async () => {
    const real = await ask({ deviceKey: known.deviceKey }, 'wrong-secret-of-the-right-size');
    const fake = await ask({ deviceKey: 'chv_not-a-key-at-all' }, 'wrong-secret-of-the-right-size');
    assert.equal(real.status, fake.status);
    assert.deepEqual(await real.json(), await fake.json());
  });
});

describe('what comes back', () => {
  test('a known key answers its user id, at the top level', async () => {
    const res = await ask({ deviceKey: known.deviceKey });
    assert.equal(res.status, 200);
    const body = await res.json() as { userId?: unknown };
    assert.equal(body.userId, known.userId);
  });

  test('the body contains the user id and NOTHING else', async () => {
    const body = await (await ask({ deviceKey: known.deviceKey })).json() as Record<string, unknown>;
    assert.deepEqual(Object.keys(body), ['userId']);
    // The market is never told a name, an email, a phone or a role. Spelled
    // out rather than left to the key count above, because this is the
    // assertion that fails first if somebody ever answers through `ok()` or
    // reaches for the user row to be helpful.
    const text = JSON.stringify(body);
    for (const leak of ['Nok', 'displayName', 'display_name', 'email', 'phone', 'role', 'locale']) {
      assert.equal(text.includes(leak), false, `${leak} must not be in the answer`);
    }
  });

  test('an identity answer is not cached', async () => {
    const res = await ask({ deviceKey: known.deviceKey });
    assert.match(res.headers.get('cache-control') ?? '', /no-store/);
  });
});

describe('a key this side does not know', () => {
  test('an unknown key is a negative answer, not an error', async () => {
    const res = await ask({ deviceKey: 'chv_NOTAK-EYNOT-AKEYN-OTAKEY' });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { userId: null });
  });

  test('a revoked key stops being an identity', async () => {
    assert.equal(revokeDevice(db, known.userId, 'phone'), 1);
    assert.deepEqual(await (await ask({ deviceKey: known.deviceKey })).json(), { userId: null });
  });

  test('a malformed key reads exactly like an unknown one', async () => {
    const bodies: unknown[] = [{}, { deviceKey: '' }, { deviceKey: '   ' }, { deviceKey: 42 },
      { deviceKey: null }, { deviceKey: { id: 'x' } }, { deviceKey: ['x'] }, [], null, 'nonsense'];
    for (const body of bodies) {
      const res = await ask(body);
      assert.equal(res.status, 200, `${JSON.stringify(body)} should not be an error`);
      assert.deepEqual(await res.json(), { userId: null }, JSON.stringify(body));
    }
  });

  test('a body that is not JSON at all is a negative answer', async () => {
    const res = await app.request('/internal/identity', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-market-secret': SECRET },
      body: '{ not json',
    });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { userId: null });
  });
});

describe('the device gate does not stand in front of this', () => {
  test('no device key of its own is needed: the caller is a machine', async () => {
    // `/internal/` is a public prefix in the traveller middleware precisely so
    // that a machine with an operator credential is not asked to register a
    // phone first. Without this, the market would have been handed a 401 by
    // the gate before the route ever ran.
    const res = await ask({ deviceKey: known.deviceKey });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('www-authenticate'), null);
  });
});
