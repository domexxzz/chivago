import { strict as assert } from 'node:assert';
import { test, describe, before } from 'node:test';

/**
 * The address a person can write down for an area.
 *
 * `https://chivargo.com/areas/koh-sichang` is what somebody types into a
 * promotional post, a slide or a chat - and until this route existed it
 * answered 404, because every path under `/areas/` was a piece of JSON for
 * the app rather than a door for a reader. The web build is ONE page served
 * at `/`, and it picks its area from `?area=` (apps/mobile/src/state/area.ts),
 * so what a reader needs is a redirect to that page, not a page of its own.
 *
 * It is tested through the real app, with the middleware chain in place,
 * because the thing most likely to go wrong is not the redirect: it is the
 * 401. The moment one phone registers, anything not covered by
 * PUBLIC_PREFIXES answers with authentication instead - which is the one
 * failure a link in a public post must never have.
 */

delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_DB = ':memory:';

const { app } = await import('./server-node.ts');

const post = (path: string, body?: unknown, headers: Record<string, string> = {}) =>
  app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

before(async () => {
  // One registered device, so the authentication middleware is live: this is
  // the state the site is actually in when somebody follows the link.
  const res = (await (await post('/devices', { label: 'a phone' })).json()) as { ok: boolean };
  assert.ok(res.ok, 'a device could not register');
});

describe('an area has an address of its own', () => {
  test('the island redirects to the app, framed to the island', async () => {
    const res = await app.request('/areas/koh-sichang');
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/?area=koh-sichang');
  });

  test('every area we have answers, not only the island', async () => {
    const res = await app.request('/areas/rmutt');
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/?area=rmutt');
  });

  test('a trailing slash is the same address', async () => {
    const res = await app.request('/areas/koh-sichang/');
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/?area=koh-sichang');
  });

  test('what the link already carried is carried on', async () => {
    const res = await app.request('/areas/koh-sichang?screen=map');
    assert.equal(res.status, 302);
    const to = new URL(res.headers.get('location') ?? '', 'https://chivargo.com');
    assert.equal(to.pathname, '/');
    assert.equal(to.searchParams.get('area'), 'koh-sichang');
    assert.equal(to.searchParams.get('screen'), 'map', 'a QR code and a promo link both carry extras');
  });

  test('an area named in the link wins over one already in it', async () => {
    const res = await app.request('/areas/rmutt?area=samui');
    assert.equal(res.headers.get('location'), '/?area=rmutt');
  });

  test('a place we do not have is a 404, not a guess', async () => {
    const res = await app.request('/areas/atlantis');
    assert.equal(res.status, 404);
  });

  test('the redirect goes nowhere but here', async () => {
    const res = await app.request('/areas/koh-sichang?next=https://example.com');
    const location = res.headers.get('location') ?? '';
    assert.ok(location.startsWith('/?'), `an absolute location would be an open redirect: ${location}`);
  });
});
