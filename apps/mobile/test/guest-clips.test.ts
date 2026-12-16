/**
 * Clips in the presentation sandbox.
 *
 * In a file of its own because the sandbox copies the live feed once per
 * launch, and another test's copy would be the one this one reads.
 */

import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { installDemoServer } from '../src/demo/server.ts';

const restores: Array<() => void> = [];
afterEach(() => { while (restores.length > 0) restores.pop()!(); });

describe('clips in the guest sandbox', () => {
  test('a guest posts a clip, saves and deletes it, and follows somebody, without a write leaving the phone', async () => {
    const writes: string[] = [];
    const ana = { id: 'ana', displayName: 'Ana', accountType: 'traveller', profilePhotoUrl: null };
    const live = {
      id: 'live-1', body: 'Pier', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', author: ana,
      media: { kind: 'video', url: '/community/media/live-1', cover: null }, place: null, likeCount: 0, commentCount: 0,
      shareCount: 0, likedByMe: false, savedByMe: false, followingAuthor: false, mine: false, comments: [],
    };
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if ((init?.method ?? 'GET') !== 'GET') writes.push(String(input));
      const data = String(input).endsWith('/community/clips/old-1') ? { ...live, id: 'old-1' } : { posts: [live] };
      return new Response(JSON.stringify({ ok: true, data }), { headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    restores.push(() => { globalThis.fetch = original; });
    restores.push(installDemoServer('https://api.example', { active: () => true, fallThroughUnknownReads: true }));
    const call = async (method: string, path: string, body?: BodyInit) =>
      (await (await fetch(`https://api.example${path}`, { method, body })).json()) as { ok: boolean; data: any };

    const form = new FormData();
    form.append('body', 'Mine #sichang');
    form.append('sound', 'sneaky-snitch');
    form.append('file', new File([new Uint8Array([1])], 'clip.mp4', { type: 'video/mp4' }));
    form.append('cover', new File([new Uint8Array([2])], 'cover.jpg', { type: 'image/jpeg' }));
    const first = await call('GET', '/community/clips');
    assert.deepEqual(first.data.clips.map((c: { id: string }) => c.id), ['live-1']);
    const mine = (await call('POST', '/community/posts', form)).data;
    assert.equal(mine.media.kind, 'video');
    assert.equal(mine.sound, 'sneaky-snitch');
    assert.match(mine.media.cover, /^blob:/);
    assert.deepEqual((await call('GET', '/community/clips?tab=mine')).data.clips.length, 1);

    assert.equal((await call('POST', '/community/posts/live-1/save')).data.saved, true);
    assert.deepEqual((await call('GET', '/community/clips?tab=saved')).data.clips[0].id, 'live-1');
    assert.equal((await call('POST', '/community/authors/ana/follow')).data.following, true);
    assert.equal((await call('GET', '/community/authors/ana')).data.following, true);
    assert.equal((await call('GET', '/community/clips?tab=following')).data.clips.length, 1);

    assert.equal((await call('GET', '/community/clips/old-1')).data.id, 'old-1', 'a shared link to an older clip still opens');
    assert.equal((await call('DELETE', '/community/posts/live-1')).ok, false, 'not theirs to delete');
    assert.equal((await call('DELETE', `/community/posts/${mine.id}`)).ok, true);
    await call('POST', '/community/posts/live-1/report', '{"reason":"danger"}');
    assert.deepEqual((await call('GET', '/community/clips')).data.clips.map((c: { id: string }) => c.id), ['old-1']);
    assert.deepEqual(writes, []);
  });
});
