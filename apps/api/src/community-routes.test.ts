import { strict as assert } from 'node:assert';
import { test } from 'node:test';

delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_DB = ':memory:';

const { app } = await import('./server-node.ts');

const json = async (response: Response) => (await response.json()) as { ok: boolean; data?: any; code?: string };

test('the HTTP community flow publishes media, likes, comments and shares', async () => {
  const register = async (name: string) => {
    const response = await json(await app.request('/devices', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ displayName: name }),
    }));
    return { key: response.data.deviceKey as string, userId: response.data.userId as string };
  };
  const ana = await register('Ana');
  const bo = await register('Bo');
  const auth = (key: string) => ({ 'x-chivago-device-key': key });

  const form = new FormData();
  form.append('body', 'Ferry sunset');
  form.append('file', new File([
    // A whole JPEG, as small as one gets: the route refuses one it cannot read.
    Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0, 0x12, 0x34, 0xff, 0xd9]),
  ], 'sunset.jpg', { type: 'image/jpeg' }));
  const created = await json(await app.request('/community/posts', { method: 'POST', headers: auth(ana.key), body: form }));
  assert.equal(created.ok, true);
  const postId = created.data.id as string;

  assert.equal((await json(await app.request(`/community/posts/${postId}/like`, { method: 'POST', headers: auth(bo.key) }))).data.liked, true);
  const comment = await json(await app.request(`/community/posts/${postId}/comments`, {
    method: 'POST', headers: { ...auth(bo.key), 'content-type': 'application/json' }, body: JSON.stringify({ body: 'Beautiful light' }),
  }));
  assert.equal(comment.data.author.displayName, 'Bo');
  assert.equal((await json(await app.request(`/community/posts/${postId}/share`, { method: 'POST', headers: auth(ana.key) }))).data.shareCount, 1);

  const feed = await json(await app.request('/community/feed', { headers: auth(bo.key) }));
  assert.equal(feed.data.posts[0].body, 'Ferry sunset');
  assert.equal(feed.data.posts[0].likedByMe, true);
  assert.equal(feed.data.posts[0].commentCount, 1);
  assert.equal(feed.data.posts[0].shareCount, 1);

  // Media is intentionally public so <Image> and the native video player can
  // fetch it without exposing a device credential in a URL.
  const media = await app.request(`/community/media/${postId}`);
  assert.equal(media.status, 200);
  assert.equal(media.headers.get('content-type'), 'image/jpeg');
  assert.equal((await media.arrayBuffer()).byteLength, 16);
});

test('a clip is posted with a cover, plays by the piece, and is gone when its author deletes it', async () => {
  const register = async (name: string) => (await json(await app.request('/devices', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ displayName: name }),
  }))).data.deviceKey as string;
  const ana = await register('Ana');
  const bo = await register('Bo');
  const call = (key: string, path: string, init: RequestInit = {}) =>
    app.request(path, { ...init, headers: { 'x-chivago-device-key': key, ...(init.headers ?? {}) } });

  const form = new FormData();
  form.append('body', 'Boat coming in #sichang');
  form.append('sound', 'sneaky-snitch');
  form.append('file', new File([Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 4, 5, 6, 7, 8, 9])], 'clip.webm', { type: 'video/webm' }));
  form.append('cover', new File([
    Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0, 0x12, 0x34, 0xff, 0xd9]),
  ], 'cover.jpg', { type: 'image/jpeg' }));
  const id = (await json(await call(ana, '/community/posts', { method: 'POST', body: form }))).data.id as string;

  const [clip] = (await json(await call(bo, '/community/clips'))).data.clips;
  assert.equal(clip.id, id);
  assert.equal(clip.mine, false);
  assert.equal(clip.sound, 'sneaky-snitch');
  assert.equal((await app.request(clip.media.cover)).headers.get('content-type'), 'image/jpeg');

  // What an iPhone's player sends first. A 200 here is a clip that never starts.
  const piece = await app.request(clip.media.url, { headers: { range: 'bytes=0-3' } });
  assert.equal(piece.status, 206);
  assert.equal(piece.headers.get('content-range'), 'bytes 0-3/10');
  assert.deepEqual([...new Uint8Array(await piece.arrayBuffer())], [0x1a, 0x45, 0xdf, 0xa3]);
  const again = await app.request(clip.media.url, { headers: { 'if-none-match': piece.headers.get('etag')! } });
  assert.equal(again.status, 304);

  assert.equal((await json(await call(bo, `/community/posts/${id}/save`, { method: 'POST' }))).data.saved, true);
  assert.equal((await json(await call(bo, `/community/authors/${clip.author.id}/follow`, { method: 'POST' }))).data.following, true);
  assert.equal((await json(await call(bo, '/community/clips?tab=following'))).data.clips.length, 1);
  assert.equal((await json(await call(bo, `/community/authors/${clip.author.id}`))).data.followerCount, 1);

  assert.equal((await call(bo, `/community/posts/${id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await call(ana, `/community/posts/${id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await app.request(clip.media.url, { headers: { 'if-none-match': piece.headers.get('etag')! } })).status, 404);
  assert.equal((await call(bo, `/community/clips/${id}`)).status, 404);
});

test('a clip filmed to another clip sound goes up with it, and the sounds most filmed to are listed', async () => {
  const register = async (name: string) => (await json(await app.request('/devices', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ displayName: name }),
  }))).data.deviceKey as string;
  const call = (key: string, path: string, init: RequestInit = {}) =>
    app.request(path, { ...init, headers: { 'x-chivago-device-key': key, ...(init.headers ?? {}) } });
  const film = async (key: string, sound: string | null) => {
    const form = new FormData();
    form.append('body', 'On the pier');
    if (sound) form.append('sound', sound);
    form.append('file', new File([Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 4, 5, 6, 7])], 'clip.webm', { type: 'video/webm' }));
    return json(await call(key, '/community/posts', { method: 'POST', body: form }));
  };
  const dao = await register('Dao');
  const ek = await register('Ek');

  const first = (await film(dao, null)).data;
  assert.deepEqual(first.originalSound, { clipId: first.id, by: 'Dao', media: `/community/media/${first.id}` });
  const second = (await film(ek, `clip:${first.id}`)).data;
  assert.equal(second.sound, `clip:${first.id}`);
  assert.deepEqual(second.originalSound, { clipId: first.id, by: 'Dao', media: `/community/media/${first.id}` });

  const listed = await json(await call(ek, '/community/sounds'));
  const mine = listed.data.sounds.find((sound: { clipId: string }) => sound.clipId === first.id);
  assert.deepEqual({ by: mine.by, uses: mine.uses, media: mine.media }, { by: 'Dao', uses: 1, media: `/community/media/${first.id}` });

  const refused = await film(ek, 'clip:no-such-clip');
  assert.equal(refused.ok, false);
  assert.equal(refused.code, 'SOUND_UNAVAILABLE');
});
