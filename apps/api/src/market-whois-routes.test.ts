/**
 * `POST /internal/market/whois`, over HTTP.
 *
 * The market borrows identity from here, so this route is the whole contract
 * between the two products: it must refuse anybody without the market's own
 * secret, must not accept the HOST secret in its place, and must answer with
 * a user id and nothing else.
 *
 * The app is imported, not spawned, so `app.request()` drives the real
 * middleware chain - including the device-key middleware this route sits in
 * front of.
 */

import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

process.env.CHIVAGO_DB = ':memory:';
process.env.CHIVAGO_HOST_SECRET = 'host-secret-that-approves-quest-proofs-only';
process.env.CHIVAGO_MARKET_SECRET = 'market-secret-that-only-asks-who-somebody-is';

const { app } = await import('./server-node.ts');

const MARKET = { 'x-market-secret': 'market-secret-that-only-asks-who-somebody-is' };

const whois = (body: unknown, headers: Record<string, string> = {}) =>
  app.request('/internal/market/whois', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

/** A real device key, made the way the app makes one. */
async function newDevice(): Promise<{ userId: string; deviceKey: string }> {
  const res = await app.request('/devices', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ displayName: 'Walker', label: 'market-test-phone' }),
  });
  assert.equal(res.status, 200, 'could not register a device to test with');
  return (await res.json()).data;
}

describe('POST /internal/market/whois', () => {
  test('answers a real key with its user id, and nothing more', async () => {
    const { userId, deviceKey } = await newDevice();
    const res = await whois({ deviceKey }, MARKET);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.deepEqual(body.data, { userId }, 'the market was handed more than an id');
  });

  test('refuses a caller with no secret', async () => {
    const { deviceKey } = await newDevice();
    const res = await whois({ deviceKey });
    assert.equal(res.status, 403);
    assert.equal((await res.json()).code, 'FORBIDDEN');
  });

  test('refuses a wrong secret exactly as it refuses none', async () => {
    const { deviceKey } = await newDevice();
    const res = await whois({ deviceKey }, { 'x-market-secret': 'guess' });
    assert.equal(res.status, 403);
  });

  test('the host secret does not open the market door', async () => {
    // Two credentials for two jobs. The one that approves quest proofs must
    // not double as a way to look people up, in either header.
    const { deviceKey } = await newDevice();
    const asMarket = await whois({ deviceKey }, { 'x-market-secret': process.env.CHIVAGO_HOST_SECRET! });
    const asHost = await whois({ deviceKey }, { 'x-host-secret': process.env.CHIVAGO_HOST_SECRET! });
    assert.equal(asMarket.status, 403);
    assert.equal(asHost.status, 403);
  });

  test('a key nobody issued is a negative answer, not an error', async () => {
    const res = await whois({ deviceKey: 'cg_dk_made-up-key' }, MARKET);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.deepEqual(body.data, { userId: null });
  });

  test('every way of asking about nobody reads exactly alike', async () => {
    // The whole point: a status code or a body that tells "no such key" apart
    // from "nothing was asked" answers "does this key exist?" for anybody who
    // ever gets hold of the secret, and keeps answering after the leak is shut.
    const asked: unknown[] = [
      { deviceKey: 'cg_dk_made-up-key' }, {}, { deviceKey: 42 }, { deviceKey: '' },
      { deviceKey: '   ' }, { deviceKey: null }, { deviceKey: ['x'] }, [], null, 'nonsense',
    ];
    for (const body of asked) {
      const res = await whois(body, MARKET);
      assert.equal(res.status, 200, `${JSON.stringify(body)} should not be an error`);
      assert.deepEqual(await res.json(), { ok: true, data: { userId: null } }, JSON.stringify(body));
    }
  });

  test('a body that is not JSON at all is a negative answer, not a 500', async () => {
    const res = await app.request('/internal/market/whois', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...MARKET },
      body: '{ not json',
    });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, data: { userId: null } });
  });

  test('somebody’s identity is not cached by anything in between', async () => {
    const { deviceKey } = await newDevice();
    const res = await whois({ deviceKey }, MARKET);
    assert.match(res.headers.get('cache-control') ?? '', /no-store/);
  });

  test('a revoked device stops answering', async () => {
    const { deviceKey } = await newDevice();
    assert.equal((await whois({ deviceKey }, MARKET)).status, 200);

    const revoked = await app.request('/account/devices/revoke', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-chivago-device-key': deviceKey },
      body: JSON.stringify({ label: 'market-test-phone' }),
    });
    // Asserted, not skipped: a revoke that silently failed would let this
    // test pass without ever checking the thing it is named for.
    assert.equal(revoked.status, 200, 'the device was never revoked, so nothing was tested');
    const res = await whois({ deviceKey }, MARKET);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, data: { userId: null } });
  });
});

describe('POST /internal/market/whois when the secret is not usable', () => {
  /** The same question, asked while the deployment's secret is `value`. */
  const asked = async (value: string | null, offered: string) => {
    const saved = process.env.CHIVAGO_MARKET_SECRET;
    if (value === null) delete process.env.CHIVAGO_MARKET_SECRET;
    else process.env.CHIVAGO_MARKET_SECRET = value;
    try {
      const res = await whois({ deviceKey: 'x' }, { 'x-market-secret': offered });
      return { status: res.status, body: await res.json() };
    } finally {
      process.env.CHIVAGO_MARKET_SECRET = saved;
    }
  };

  test('unset, too short, and simply wrong are one refusal', async () => {
    // A 503 saying "this secret is too short" told an unauthenticated caller
    // that the deployment's market credential is weak. A weak value still has
    // to be noticed - it is logged by its length, which an operator reads and
    // a stranger does not.
    const unset = await asked(null, 'market-secret-that-only-asks-who-somebody-is');
    const short = await asked('short', 'short');
    const wrong = await asked('market-secret-that-only-asks-who-somebody-is', 'not-it-but-long-enough-to-try');
    for (const [name, got] of [['unset', unset], ['short', short], ['wrong', wrong]] as const) {
      assert.equal(got.status, 403, name);
      assert.equal(got.body.code, 'FORBIDDEN', name);
    }
    assert.deepEqual(unset.body, short.body, 'unset and short must not be told apart');
    assert.deepEqual(unset.body, wrong.body, 'unset and wrong must not be told apart');
  });

  test('an unset secret does not match a caller offering nothing', async () => {
    // The empty string is what an unset secret would have compared equal to
    // without the random placeholder standing in for it.
    assert.equal((await asked(null, '')).status, 403);
  });
});

describe('POST /internal/market/whois is throttled', () => {
  /*
    Its own address, so this test has its own bucket and does not spend the
    allowance every other test in this file shares. `clientAddress` reads
    `x-forwarded-for` first, which is what a proxy in front of the Worker sets.
  */
  const FROM = { ...MARKET, 'x-forwarded-for': '203.0.113.9' };

  test('a guesser works against a ceiling, not against the clock', async () => {
    let refusedAt = 0;
    for (let i = 1; i <= 245; i += 1) {
      const res = await whois({ deviceKey: 'cg_dk_guess' }, FROM);
      if (res.status === 429) { refusedAt = i; break; }
      assert.equal(res.status, 200, `call ${i} should have been answered`);
    }
    assert.ok(refusedAt > 0, 'the limiter never refused anybody');
    assert.equal(refusedAt, 241, 'the ceiling is 240 a minute per address');
  });

  test('the throttle comes before the secret check', async () => {
    // Same exhausted address, now with no secret at all: still 429, because a
    // caller who cannot get past the ceiling never reaches the comparison.
    const res = await whois({ deviceKey: 'cg_dk_guess' }, { 'x-forwarded-for': '203.0.113.9' });
    assert.equal(res.status, 429);
    assert.equal((await res.json()).code, 'RATE_LIMITED');
  });
});
