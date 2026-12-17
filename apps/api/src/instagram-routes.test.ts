import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, test } from 'node:test';

/*
  The Instagram routes end to end through the app: connect, come back, send a
  Spark, disconnect. Instagram is a stub on globalThis.fetch; the settings are
  read from the environment on every request, so a test can take them away.
*/
delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_DB = ':memory:';
// More people than one address may register in an hour, and that limit is not what is tested here.
process.env.CHIVAGO_REGISTRATIONS_PER_HOUR = '0';
const { app, db } = await import('./server-node.ts');
const { fakeInstagram, metaError } = await import('./fake-instagram.ts');

const SECRET = 'secret-under-test';
const realFetch = globalThis.fetch;
let meta = fakeInstagram();
const use = (fake: typeof meta) => { meta = fake; globalThis.fetch = fake.fetch; };
beforeEach(() => {
  Object.assign(process.env, {
    CHIVAGO_META_APP_ID: '990602627938098', CHIVAGO_META_APP_SECRET: SECRET, CHIVAGO_META_CONFIG_ID: '1122334455667788',
    CHIVAGO_PUBLIC_URL: 'https://chivargo.com',
  });
  use(fakeInstagram());
});
afterEach(() => {
  for (const name of ['CHIVAGO_META_APP_ID', 'CHIVAGO_META_APP_SECRET', 'CHIVAGO_META_CONFIG_ID']) delete process.env[name];
  globalThis.fetch = realFetch;
});

type Body = { ok: boolean; code?: string; data?: any };
const bodyOf = async (res: Response | Promise<Response>) => (await (await res).json()) as Body;
const JSON_TYPE = { 'content-type': 'application/json' };
async function person(name: string) {
  const { data } = await bodyOf(app.request('/devices', { method: 'POST', headers: JSON_TYPE, body: JSON.stringify({ displayName: name }) }));
  const headers = { 'x-chivago-device-key': data.deviceKey as string };
  return {
    userId: data.userId as string,
    get: (path: string) => app.request(path, { headers }),
    send: (method: string, path: string, body?: unknown) => app.request(path, {
      method, headers: { ...headers, ...(body instanceof FormData ? {} : JSON_TYPE) },
      body: body instanceof FormData ? body : JSON.stringify(body ?? {}),
    }),
  };
}
type Person = Awaited<ReturnType<typeof person>>;

/** What the app does: ask for the address, keep the cookie, and come back with a code. */
async function leave(who: Person, next = '/?connect=instagram') {
  const res = await who.send('POST', '/instagram/connect', { next });
  const { data } = await bodyOf(res.clone());
  const set = res.headers.get('set-cookie') ?? '';
  return { res, set, cookie: set.split(';')[0]!, url: new URL(data.url as string) };
}
const comeBack = (cookie: string | null, query: string) =>
  app.request(`/auth/instagram/callback?${query}`, { headers: cookie ? { cookie } : {} });
async function connect(who: Person) {
  const { cookie, url } = await leave(who);
  return comeBack(cookie, `code=the-code&state=${encodeURIComponent(url.searchParams.get('state')!)}`);
}
async function photoBy(who: Person): Promise<string> {
  const form = new FormData();
  form.append('body', 'sea');
  form.append('file', new File([Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0, 0x12, 0x34, 0xff, 0xd9])], 'a.jpg', { type: 'image/jpeg' }));
  return (await bodyOf(who.send('POST', '/community/posts', form))).data.id as string;
}

test('not set up: the app is told so, and nothing else is there', async () => {
  delete process.env.CHIVAGO_META_CONFIG_ID;
  const ana = await person('Ana');
  assert.deepEqual((await bodyOf(ana.get('/instagram'))).data, { available: false, account: null });
  assert.equal((await ana.send('POST', '/instagram/connect')).status, 404);
  const path = `/community/posts/${await photoBy(ana)}/instagram-story`;
  assert.deepEqual((await bodyOf(ana.get(path))).data, { account: null, story: null });
  assert.equal((await ana.send('POST', path)).status, 404);
  assert.equal((await comeBack(null, 'code=c&state=s')).status, 404);
});

test('a visitor with no account cannot start', async () => {
  await person('Ana');
  assert.equal((await app.request('/instagram/connect', { method: 'POST', headers: JSON_TYPE, body: '{}' })).status, 401);
  assert.equal((await app.request('/instagram')).status, 401);
});

test('connecting: out to Meta, back to the same page, and the name is there', async () => {
  const ana = await person('Ana');
  const { set, url } = await leave(ana);
  assert.equal(url.host, 'www.facebook.com');
  for (const a of ['Path=/auth/instagram', 'HttpOnly', 'Secure', 'SameSite=Lax']) assert.ok(set.includes(a), a);
  const back = await connect(ana);
  assert.equal(back.status, 302);
  assert.equal(back.headers.get('location'), '/?connect=instagram#instagram=ok');
  assert.match(back.headers.get('set-cookie') ?? '', /Max-Age=0/);
  assert.deepEqual((await bodyOf(ana.get('/instagram'))).data, { available: true, account: { username: 'chivargo' } });
});

test('only ever back to this app', async () => {
  const ana = await person('Ana');
  for (const next of ['//evil.example', 'https://evil.example', '/\\evil.example', 42]) {
    const { cookie } = await leave(ana, next as string);
    assert.equal((await comeBack(cookie, 'error=access_denied')).headers.get('location'), '/#instagram=cancelled', String(next));
  }
});

test('a return that is not the one that left is refused, and nothing is connected', async () => {
  const [ana, bo] = [await person('Ana'), await person('Bo')];
  const left = await leave(ana);
  assert.equal((await comeBack(null, `code=c&state=${left.url.searchParams.get('state')}`)).headers.get('location'), '/#instagram=expired');
  assert.match((await comeBack(left.cookie, 'code=c&state=guess')).headers.get('location')!, /#instagram=expired$/);
  // Bo's browser, sent to the address Ana's round was given.
  const bos = await leave(bo);
  assert.match((await comeBack(bos.cookie, `code=c&state=${left.url.searchParams.get('state')}`)).headers.get('location')!, /#instagram=expired$/);
  assert.equal(meta.calls.length, 0);
  for (const who of [ana, bo]) assert.equal((await bodyOf(who.get('/instagram'))).data.account, null);
});

test('pressing Cancel is told apart from Meta refusing the set-up', async () => {
  const ana = await person('Ana');
  const said = async (query: string) => (await comeBack((await leave(ana)).cookie, query)).headers.get('location');
  assert.equal(await said('error=access_denied&error_reason=user_denied'), '/?connect=instagram#instagram=cancelled');
  assert.equal(await said('error_code=191&error_message=Can%27t+load+URL'), '/?connect=instagram#instagram=failed');
  assert.equal(await said('error=invalid_scope'), '/?connect=instagram#instagram=failed');
  assert.equal(meta.calls.length, 0);
});

test('when it could not be connected, the app hears which way it went wrong', async () => {
  const ana = await person('Ana');
  meta.failNext('/oauth/access_token', { body: metaError(100, 36009, 'This authorization code has been used.') });
  assert.match((await connect(ana)).headers.get('location')!, /#instagram=failed$/);
  const two = [{ id: '17841400000000001', username: 'chivargo' }, { id: '17841400000000002', username: 'chivargo.team' }];
  for (const [accounts, said] of [[[], 'none'], [two, 'several']] as const) {
    use(fakeInstagram({ accounts: [...accounts] }));
    assert.equal((await connect(ana)).headers.get('location'), `/?connect=instagram#instagram=${said}`);
    assert.equal((await bodyOf(ana.get('/instagram'))).data.account, null, said);
  }
});

test('a Spark goes up, its progress can be read, and only by its author', async () => {
  const [ana, bo] = [await person('Ana'), await person('Bo')];
  const id = await photoBy(ana);
  const path = `/community/posts/${id}/instagram-story`;
  assert.equal((await bodyOf(ana.get(path))).data.story, null);
  assert.equal((await bodyOf(ana.send('POST', path))).code, 'INSTAGRAM_NOT_CONNECTED');
  await connect(ana);
  assert.deepEqual((await bodyOf(ana.send('POST', path))).data.story, { state: 'posted', problem: null });
  assert.deepEqual((await bodyOf(ana.get(path))).data, {
    account: { username: 'chivargo' }, story: { state: 'posted', problem: null },
  });
  assert.equal((await bo.get(path)).status, 404);
  await connect(bo);
  assert.equal((await bo.send('POST', path)).status, 404);
  assert.equal(meta.published.length, 1);
});

test('Instagram saying no is an answer the app can read, not an error page', async () => {
  const ana = await person('Ana');
  await connect(ana);
  meta.failNext('/media', { body: metaError(9, 2207042) });
  const said = await bodyOf(ana.send('POST', `/community/posts/${await photoBy(ana)}/instagram-story`));
  assert.deepEqual([said.ok, said.data.story], [true, { state: 'failed', problem: 'limit' }]);
});

test('disconnecting takes the account and its token away', async () => {
  const ana = await person('Ana');
  await connect(ana);
  assert.deepEqual((await bodyOf(ana.send('DELETE', '/instagram'))).data, { available: true, account: null });
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM instagram_accounts WHERE user_id=?').get(ana.userId) as { n: number }).n, 0);
});

test('no token and no secret in what the log is given', async () => {
  const lines: string[] = [];
  const [warn, error] = [console.warn, console.error];
  console.warn = console.error = (...parts: unknown[]) => { lines.push(parts.map(String).join(' ')); };
  try {
    const ana = await person('Ana');
    for (const at of ['/oauth/access_token', '/me/assigned_instagram_accounts']) {
      meta.failNext(at, { status: 500, body: '' });
      await connect(ana);
    }
    meta.failNext('/oauth/access_token', { throws: true });
    await connect(ana);
  } finally { [console.warn, console.error] = [warn, error]; }
  assert.equal(lines.length, 3, lines.join('\n'));
  for (const line of lines) assert.doesNotMatch(line, /secret-under-test|system-token|the-code/);
});
