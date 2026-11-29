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

  test('a key nobody issued is unknown, not somebody', async () => {
    const res = await whois({ deviceKey: 'cg_dk_made-up-key' }, MARKET);
    assert.equal(res.status, 404);
    assert.equal((await res.json()).code, 'UNKNOWN_DEVICE');
  });

  test('no key, or a key that is not text, is unknown', async () => {
    assert.equal((await whois({}, MARKET)).status, 404);
    assert.equal((await whois({ deviceKey: 42 }, MARKET)).status, 404);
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
    assert.equal((await whois({ deviceKey }, MARKET)).status, 404);
  });
});

describe('POST /internal/market/whois with a weak secret', () => {
  test('is refused as unsafe rather than trusted', async () => {
    const saved = process.env.CHIVAGO_MARKET_SECRET;
    process.env.CHIVAGO_MARKET_SECRET = 'short';
    try {
      const res = await whois({ deviceKey: 'x' }, { 'x-market-secret': 'short' });
      assert.equal(res.status, 503);
      assert.equal((await res.json()).code, 'MARKET_SECRET_UNSAFE');
    } finally {
      process.env.CHIVAGO_MARKET_SECRET = saved;
    }
  });

  test('with no secret configured, nobody gets in', async () => {
    const saved = process.env.CHIVAGO_MARKET_SECRET;
    delete process.env.CHIVAGO_MARKET_SECRET;
    try {
      const res = await whois({ deviceKey: 'x' }, MARKET);
      assert.equal(res.status, 403);
    } finally {
      process.env.CHIVAGO_MARKET_SECRET = saved;
    }
  });
});
