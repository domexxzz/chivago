import { strict as assert } from 'node:assert';
import { test } from 'node:test';

import { EpidemicRefused, collectionOf, epidemicApi, partnerUserOf, trackOf } from './epidemic.ts';

const raw = (over: Record<string, unknown> = {}) => ({
  id: 'trk-1', title: 'Island Hop', mainArtists: ['Ana Sol', 'Bo'], length: 142.5,
  images: { default: 'https://img.example/d.jpg', S: 'https://img.example/s.jpg' },
  isPreviewOnly: false, isExplicit: false, ...over,
});

/** Answers every request with `body`, and keeps what was asked. */
function recorder(status = 200, body: unknown = {}) {
  const asked: { url: string; init: RequestInit }[] = [];
  const send = async (url: string, init: RequestInit) => {
    asked.push({ url, init });
    return new Response(body === null ? null : JSON.stringify(body), { status });
  };
  return { asked, send };
}

test('a track is read for its name, who made it, how long it is and a small cover', () => {
  assert.deepEqual(trackOf(raw()), { id: 'trk-1', title: 'Island Hop', artist: 'Ana Sol, Bo', cover: 'https://img.example/s.jpg', seconds: 142.5 });
  assert.equal(trackOf(raw({ images: { default: 'http://img.example/d.jpg' } }))?.cover, null, 'a cover not over https is not shown');
});

test('a track that cannot be downloaded, is explicit, or is not a track is left out', () => {
  for (const bad of [
    raw({ isPreviewOnly: true }), raw({ isExplicit: true }), raw({ id: 'has space' }), raw({ id: 7 }),
    raw({ title: '  ' }), raw({ length: 0 }), raw({ length: 'long' }), null, 'trk-1',
  ]) assert.equal(trackOf(bad), null, JSON.stringify(bad));
  assert.equal(trackOf(raw({ mainArtists: [] }))?.artist, 'Epidemic Sound');
});

test('a collection keeps the tracks it can, and none without a name', () => {
  const read = collectionOf({ id: 'c1', name: 'Beach Days', tracks: [raw(), raw({ id: 'trk-2', isPreviewOnly: true }), 'junk'] });
  assert.deepEqual(read?.tracks.map(({ id }) => id), ['trk-1']);
  assert.equal(collectionOf({ id: 'c1', tracks: [] }), null);
});

test('every request carries the key as a bearer token, to Epidemic Sound and nowhere else', async () => {
  const { asked, send } = recorder(200, { collections: [{ id: 'c1', name: 'Beach Days', tracks: [raw()] }, { nope: 1 }] });
  const found = await epidemicApi('epidemic_live_test', send).collections(3);
  assert.deepEqual(found.map(({ name }) => name), ['Beach Days']);
  assert.equal(asked[0]!.url, 'https://api.epidemicsound.com/v0/collections?limit=3');
  assert.equal((asked[0]!.init.headers as Record<string, string>).authorization, 'Bearer epidemic_live_test');
});

test('a track is looked up by its id, and one that is not in the catalogue is none', async () => {
  const found = recorder(200, [raw()]);
  assert.equal((await epidemicApi('k', found.send).track('trk/1'))?.title, 'Island Hop');
  assert.equal(found.asked[0]!.url, 'https://api.epidemicsound.com/v0/tracks/metadata?trackId=trk%2F1');
  assert.equal(await epidemicApi('k', recorder(200, []).send).track('gone'), null);
});

test('a download is asked for as an ordinary mp3, and answers with its address and when that ends', async () => {
  const { asked, send } = recorder(200, { url: 'https://cdn.example/a.mp3?sig=1', expires: '2026-12-20T09:00:00Z' });
  assert.deepEqual(await epidemicApi('k', send).download('trk-1'), { url: 'https://cdn.example/a.mp3?sig=1', expiresAt: '2026-12-20T09:00:00.000Z' });
  assert.equal(asked[0]!.url, 'https://api.epidemicsound.com/v0/tracks/trk-1/download?format=mp3&quality=normal');
  await assert.rejects(epidemicApi('k', recorder(200, { url: 'http://x', expires: 'soon' }).send).download('trk-1'), { name: 'EpidemicUnreadable' });
});

test('a refusal comes back with its status, and never with the key in it', async () => {
  for (const status of [401, 402, 404, 429, 503]) {
    const err = await epidemicApi('epidemic_live_secret', recorder(status, { message: 'no' }).send).collections(1).catch((e: unknown) => e);
    assert.ok(err instanceof EpidemicRefused);
    assert.equal(err.status, status);
    assert.doesNotMatch(err.message, /epidemic_live_secret/);
  }
});

test('an export is reported for the person, under a name Epidemic Sound cannot trace back to them', async () => {
  const { asked, send } = recorder(204, null);
  await epidemicApi('k', send).reportExport(['trk-1'], 'INSTAGRAM', partnerUserOf('user-123'));
  const sent = asked[0]!;
  assert.equal(sent.url, 'https://api.epidemicsound.com/v0/usage');
  assert.equal(sent.init.method, 'POST');
  assert.deepEqual(JSON.parse(String(sent.init.body)), { eventType: 'EXPORTED', platform: 'INSTAGRAM', trackIds: ['trk-1'] });
  const partner = (sent.init.headers as Record<string, string>)['x-partner-user-id']!;
  assert.match(partner, /^[0-9a-f]{32}$/);
  assert.doesNotMatch(partner, /user-123/);
  assert.equal(partnerUserOf('user-123'), partner, 'the same person is always the same name');
  assert.notEqual(partnerUserOf('user-124'), partner);
});
