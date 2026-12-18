/** Music from Epidemic Sound over HTTP: off by default, then the shelf, the file, a clip filmed to it, and a report. */

import { strict as assert } from 'node:assert';
import { after, test } from 'node:test';

delete process.env.CHIVAGO_OPEN_IDENTITY;
delete process.env.CHIVAGO_EPIDEMIC;
delete process.env.CHIVAGO_EPIDEMIC_KEY;
process.env.CHIVAGO_DB = ':memory:';

const { app } = await import('./server-node.ts');

const json = async (response: Response) => (await response.json()) as { ok: boolean; data?: any; code?: string };

/** Epidemic Sound and the place its files are kept, pretended. Everything else still goes out as it would. */
const asked: string[] = [];
/** How many of the next file fetches answer that the address is no good any more. */
let deadFiles = 0;
const network = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith('https://cdn.example/')) {
    asked.push('file');
    if (deadFiles > 0) { deadFiles -= 1; return new Response('expired', { status: 403 }); }
    return new Response('ID3 the music', { headers: { 'content-type': 'audio/mpeg' } });
  }
  if (!url.startsWith('https://api.epidemicsound.com/')) return network(input, init);
  const path = url.slice('https://api.epidemicsound.com'.length).split('?')[0]!;
  asked.push(`${init?.method ?? 'GET'} ${path}`);
  if (path === '/v0/collections') {
    return Response.json({ collections: [{ id: 'c1', name: 'Beach Days', tracks: [{ id: 'trk-1', title: 'Island Hop', mainArtists: ['Ana Sol'], length: 95 }] }] });
  }
  if (path === '/v0/tracks/trk-1/download') return Response.json({ url: 'https://cdn.example/trk-1.mp3?sig=x', expires: new Date(Date.now() + 86_400_000).toISOString() });
  if (path === '/v0/usage') return new Response(null, { status: 204 });
  return new Response('{}', { status: 404 });
}) as typeof fetch;
after(() => { globalThis.fetch = network; delete process.env.CHIVAGO_EPIDEMIC; delete process.env.CHIVAGO_EPIDEMIC_KEY; });

const register = async (name: string) => (await json(await app.request('/devices', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ displayName: name }),
}))).data.deviceKey as string;
const call = (key: string, path: string, init: RequestInit = {}) =>
  app.request(path, { ...init, headers: { 'x-chivago-device-key': key, ...(init.headers ?? {}) } });
const film = async (key: string, sound: string) => {
  const form = new FormData();
  form.append('body', 'Dancing on the pier');
  form.append('sound', sound);
  form.append('file', new File([Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 4, 5, 6, 7])], 'clip.webm', { type: 'video/webm' }));
  return json(await call(key, '/community/posts', { method: 'POST', body: form }));
};
const exported = (key: string, id: string, platform: unknown) => call(key, `/community/posts/${id}/music-export`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ platform }),
});

test('music is off until the owner switches it on: no shelf, no file, no clip with a track, and nothing sent', async () => {
  const ana = await register('Ana');
  assert.deepEqual((await json(await call(ana, '/community/music'))).data, { on: false, collections: [] });
  const file = await json(await call(ana, '/community/music/trk-1/audio'));
  assert.equal(file.code, 'MUSIC_UNAVAILABLE');
  assert.equal((await film(ana, 'es:trk-1')).code, 'SOUND_UNAVAILABLE');
  assert.deepEqual(asked, []);
});

test('switched on, the shelf is listed, a track plays through the server, a clip keeps it, and leaving the app is reported', async () => {
  process.env.CHIVAGO_EPIDEMIC = '1';
  process.env.CHIVAGO_EPIDEMIC_KEY = 'epidemic_live_test';
  const ana = await register('Ana');
  const bo = await register('Bo');

  const shelf = (await json(await call(ana, '/community/music'))).data;
  assert.equal(shelf.on, true);
  assert.deepEqual(shelf.collections[0].tracks[0], { id: 'trk-1', title: 'Island Hop', artist: 'Ana Sol', cover: null, seconds: 95 });

  assert.equal((await app.request('/community/music/trk-1/audio')).status, 401, 'only somebody signed in gets the music');
  const file = await call(ana, '/community/music/trk-1/audio');
  assert.equal(file.headers.get('content-type'), 'audio/mpeg');
  assert.equal(await file.text(), 'ID3 the music');
  assert.equal((await json(await call(ana, '/community/music/not-ours/audio'))).code, 'NOT_FOUND');
  assert.equal((await json(await call(ana, '/community/music/bad%20id/audio'))).code, 'NOT_FOUND');

  const clip = await film(ana, 'es:trk-1');
  assert.equal(clip.data.sound, 'es:trk-1');
  assert.deepEqual(clip.data.music, { id: 'trk-1', title: 'Island Hop', artist: 'Ana Sol', cover: null, seconds: 95 });

  assert.equal((await json(await exported(ana, clip.data.id, 'nowhere'))).code, 'BAD_REQUEST');
  assert.deepEqual((await json(await exported(bo, clip.data.id, 'INSTAGRAM'))).data, { reported: false });
  assert.deepEqual((await json(await exported(ana, clip.data.id, 'INSTAGRAM'))).data, { reported: true });
  assert.deepEqual(asked, ['GET /v0/collections', 'GET /v0/tracks/trk-1/download', 'file', 'POST /v0/usage']);
});

test('an address that stops working before it said it would is paid for again, once, and the music still plays', async () => {
  process.env.CHIVAGO_EPIDEMIC = '1';
  process.env.CHIVAGO_EPIDEMIC_KEY = 'epidemic_live_test';
  const cy = await register('Cy');
  asked.length = 0;
  deadFiles = 1;
  const file = await call(cy, '/community/music/trk-1/audio');
  assert.equal(file.status, 200);
  assert.equal(await file.text(), 'ID3 the music');
  assert.deepEqual(asked, ['file', 'GET /v0/tracks/trk-1/download', 'file']);
  asked.length = 0;
  deadFiles = 2;
  assert.equal((await json(await call(cy, '/community/music/trk-1/audio'))).code, 'MUSIC_UNAVAILABLE', 'twice dead is not tried a third time');
  assert.deepEqual(asked, ['file', 'GET /v0/tracks/trk-1/download', 'file']);
});
