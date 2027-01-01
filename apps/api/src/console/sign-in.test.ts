/**
 * Getting in. A reviewer who typed the console's address met the app's own
 * sign-in, which asks for an e-mail address they never gave, and the field for
 * the key they do have was behind a line of grey text.
 */
import { strict as assert } from 'node:assert';
import { before, describe, test } from 'node:test';

import { openTestDb } from '../db-node.ts';
import { hashApiKey, SESSION_COOKIE } from '../host-auth.ts';
import { consoleRoutes } from './routes.ts';

const KEY = 'chv_REVIA-REVIB-REVIC-REVID';
let app: ReturnType<typeof consoleRoutes>;

before(() => {
  const db = openTestDb();
  db.prepare('INSERT INTO hosts (id,name,type,role,api_key_hash,created_at) VALUES (?,?,?,?,?,?)')
    .run('h-r', 'A reviewer', 'community', 'host', hashApiKey(KEY), new Date().toISOString());
  app = consoleRoutes(db);
});

const post = (fields: Record<string, string>) => app.request('/login', {
  method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields),
});
const where = async (path: string, init?: RequestInit) => (await app.request(path, init)).headers.get('location');

describe('where somebody without a session is sent', () => {
  test('staff go to the page that takes their key, and come back to what they opened', async () => {
    assert.equal(await where('/'), '/console/login');
    assert.equal(await where('/proof/p1?x=1'), '/console/login?next=%2Fproof%2Fp1%3Fx%3D1');
    assert.equal(await where('/a-page-that-is-not-here'), '/console/login?next=%2Fa-page-that-is-not-here');
  });

  test('an operator goes to the app, where its account is', async () => {
    for (const path of ['/inquiries', '/accommodations', '/listings']) {
      assert.equal(await where(path), `/?signin=${encodeURIComponent(path)}`);
    }
  });

  test('a form post has nothing to come back to', async () => {
    assert.equal(await where('/decide', { method: 'POST' }), '/console/login');
  });
});

describe('the page', () => {
  test('the access key comes first, and both ways in are on it', async () => {
    const page = await (await app.request('/login')).text();
    assert.match(page, /id="way-key" checked/);
    assert.doesNotMatch(page, /id="way-name" checked/);
    assert.match(page, /name="key"[\s\S]*name="reviewer"[^>]*required/);
    assert.match(page, /name="username"/);
    assert.match(page, /href="\/\?signin=%2Fconsole%2Finquiries"/, 'a shop owner is shown their own way in');
  });

  test('a refused username comes back with that half open', async () => {
    const page = await (await post({ username: 'nobody', key: 'wrong' })).text();
    assert.match(page, /id="way-name" checked/);
    assert.match(page, /role="alert"/);
  });

  test('somebody already signed in is taken inside', async () => {
    const res = await post({ key: KEY, reviewer: 'Nok' });
    const token = /chivago_host=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
    assert.equal(await where('/login', { headers: { cookie: `${SESSION_COOKIE}=${token}` } }), '/console');
  });
});

describe('coming back to the page somebody opened', () => {
  test('it is carried through the form', async () => {
    const page = await (await app.request('/login?next=%2Fconsole%2Fproof%2Fp1')).text();
    assert.equal(page.match(/name="next" value="\/console\/proof\/p1"/g)?.length, 2);
    const res = await post({ key: KEY, reviewer: 'Nok', next: '/console/proof/p1' });
    assert.equal(res.headers.get('location'), '/console/proof/p1');
  });

  test('anywhere outside the console is refused', async () => {
    for (const next of ['https://evil.example', '//evil.example', '/consolex', '/\\evil.example', '/shop', 'javascript:1']) {
      const page = await (await app.request(`/login?next=${encodeURIComponent(next)}`)).text();
      assert.match(page, /name="next" value="\/console"/, next);
      assert.equal((await post({ key: KEY, reviewer: 'Nok', next })).headers.get('location'), '/console', next);
    }
  });
});
