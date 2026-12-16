import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

/**
 * Choosing the name other people see, over HTTP.
 *
 * Somebody who came in with LINE, with Google, or with nothing at all has no
 * email and no phone here, so `PUT /account/profile` refuses them and they
 * stayed "Traveller" for good.
 */

process.env.CHIVAGO_DB = ':memory:';

const { app } = await import('./server-node.ts');

const call = async (method: string, path: string, key?: string, body?: unknown) => {
  const res = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', ...(key ? { 'x-chivago-device-key': key } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, ...(await res.json()) as { ok: boolean; data?: any; code?: string } };
};

const newPhone = async (): Promise<{ key: string; id: string }> => {
  const { data } = await call('POST', '/devices', undefined, { label: 'A phone' });
  return { key: data.deviceKey, id: data.userId };
};

const postWords = async (key: string, words: string) => {
  const form = new FormData();
  form.append('body', words);
  const res = await app.request('/community/posts', { method: 'POST', headers: { 'x-chivago-device-key': key }, body: form });
  return (await res.json() as { data: any }).data;
};

describe('the name other people see', () => {
  test('an account nobody named says so, and does not pass the stand-in off as a choice', async () => {
    const { key } = await newPhone();
    const { data } = await call('GET', '/account', key);
    assert.equal(data.displayName, null);
    assert.equal(data.fullName, null);
  });

  test('a phone with no email or phone number can choose one, and everything it posted carries it', async () => {
    const { key, id } = await newPhone();
    const before = await postWords(key, 'Morning at the pier');
    assert.equal(before.author.displayName, 'Traveller');

    const saved = await call('PUT', '/account/name', key, { name: '  โดม   สีชัง ' });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.data, { displayName: 'โดม สีชัง' });
    assert.equal((await call('GET', '/account', key)).data.displayName, 'โดม สีชัง');

    const feed = await call('GET', '/community/feed', key);
    const mine = feed.data.posts.find((p: any) => p.author.id === id);
    assert.equal(mine.author.displayName, 'โดม สีชัง');
  });

  test('a name with nothing to read in it is refused, and the old one stays', async () => {
    const { key } = await newPhone();
    await call('PUT', '/account/name', key, { name: 'Ana' });
    for (const name of ['', ' ', 'x', '\u200b\u200b', 'a'.repeat(41), 7, null]) {
      const res = await call('PUT', '/account/name', key, { name });
      assert.equal(res.status, 400, JSON.stringify(name));
      assert.equal(res.code, 'NAME_INVALID');
    }
    assert.equal((await call('PUT', '/account/name', key)).code, 'NAME_INVALID');
    assert.equal((await call('GET', '/account', key)).data.displayName, 'Ana');
  });

  test('it changes the caller and nobody else', async () => {
    const [one, two] = [await newPhone(), await newPhone()];
    await call('PUT', '/account/name', one.key, { name: 'Ana', userId: two.id });
    assert.equal((await call('GET', '/account', two.key)).data.displayName, null);
  });

  test('without a key there is nobody to name', async () => {
    await newPhone();
    const res = await call('PUT', '/account/name', undefined, { name: 'Ana' });
    assert.equal(res.status, 401);
  });

  test('a registered account already has the name it signed up with', async () => {
    const made = await call('POST', '/auth/register', undefined, {
      fullName: 'Somchai Jaidee', email: 'somchai@example.com', phone: '0811112222', password: 'a-long-enough-pass-1',
    });
    const { data } = await call('GET', '/account', made.data.deviceKey);
    assert.equal(data.displayName, 'Somchai Jaidee');
    assert.equal(data.fullName, 'Somchai Jaidee');
  });

  test('a photo kept by an account with no email comes back with the account', async () => {
    const { key } = await newPhone();
    const form = new FormData();
    form.append('photo', new File([new Uint8Array([1, 2, 3])], 'me.jpg', { type: 'image/jpeg' }));
    await app.request('/account/profile/photo', { method: 'POST', headers: { 'x-chivago-device-key': key }, body: form });
    assert.match((await call('GET', '/account', key)).data.profilePhotoUrl ?? '', /^data:image\/jpeg/);
  });
});
