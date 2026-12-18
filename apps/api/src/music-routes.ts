/**
 * Music from Epidemic Sound, over HTTP (community-music.ts, docs/106).
 *
 *   GET  /community/music                   the shelf, or `on: false` and nothing when switched off
 *   GET  /community/music/:id/audio         the track's file, passed on by this server to somebody signed in
 *   POST /community/posts/:id/music-export  { platform }: the clip left the app, so its track is reported
 *
 * None of these is public: the file is licensed to ChivarGo's members, and
 * handing it to anybody who asks would hand Epidemic Sound's library out.
 */

import type { Hono } from 'hono';
import { musicOfSound, musicSoundKey } from '@chivago/core';

import { musicConfig, musicLibrary, type MusicRefusal } from './community-music.ts';
import type { DB } from './db.ts';
import { EXPORT_PLATFORMS, type Send } from './epidemic.ts';
import { fail, ok, userId, type AppEnv } from './http.ts';

/** A track is three or four megabytes; this is a slow line, not a stuck one. */
const FILE_MS = 30_000;
const UNAVAILABLE = 'This music is not available right now. Choose another sound.';
const STATUS: Record<Exclude<MusicRefusal, 'unknown'>, 429 | 503> = { busy: 429, upstream: 503 };
/** The file's own server saying the address is no good any more, before it said it would be. */
const DEAD = new Set([401, 403, 404, 410]);

export function musicRoutes(app: Hono<AppEnv>, database: () => DB, send?: Send): void {
  const music = musicLibrary(send);
  const fetchFile = send ?? ((url: string, init: RequestInit) => fetch(url, init));

  app.get('/community/music', async (c) => {
    const cfg = musicConfig();
    if (!cfg) return ok(c, { on: false, collections: [] });
    try {
      return ok(c, { on: true, collections: await music.shelf(cfg) });
    } catch (err) {
      // The panel still has our own songs. A shelf that did not come is an empty one, not an error.
      console.error('[chivago] music: the shelf did not come', (err as Error).message);
      return ok(c, { on: true, collections: [] });
    }
  });

  app.get('/community/music/:id/audio', async (c) => {
    const cfg = musicConfig();
    if (!cfg) return fail(c, 'MUSIC_UNAVAILABLE', UNAVAILABLE, 404);
    const id = musicOfSound(musicSoundKey(c.req.param('id')));
    if (!id) return fail(c, 'NOT_FOUND', 'There is no such track.', 404);
    const db = database();
    const person = userId(c);
    const fetchTrack = async () => {
      const found = await music.audio(db, cfg, id, person);
      if ('refused' in found) return found;
      return (await fetchFile(found.url, { signal: AbortSignal.timeout(FILE_MS) }).catch(() => null)) ?? { refused: 'upstream' as const };
    };
    let file = await fetchTrack();
    if (file instanceof Response && DEAD.has(file.status)) {
      // Once: dropped, then paid for again, which the day's count still limits.
      console.error('[chivago] music: an address stopped working early', id, file.status);
      music.forget(db, id);
      file = await fetchTrack();
    }
    if ('refused' in file) {
      return file.refused === 'unknown'
        ? fail(c, 'NOT_FOUND', 'There is no such track.', 404)
        : fail(c, 'MUSIC_UNAVAILABLE', UNAVAILABLE, STATUS[file.refused]);
    }
    if (!file.ok || !file.body) {
      // The track id only: the address is signed, and anybody reading the log could download it.
      console.error('[chivago] music: the file did not come', id, file.status);
      return fail(c, 'MUSIC_UNAVAILABLE', UNAVAILABLE, 503);
    }
    const length = file.headers.get('content-length');
    return new Response(file.body, {
      headers: { 'content-type': 'audio/mpeg', 'cache-control': 'private, no-store', ...(length ? { 'content-length': length } : {}) },
    });
  });

  app.post('/community/posts/:id/music-export', async (c) => {
    const body: { platform?: unknown } = await c.req.json<{ platform?: unknown }>().catch(() => ({}));
    const platform = EXPORT_PLATFORMS.find((known) => known === body.platform);
    if (!platform) return fail(c, 'BAD_REQUEST', `platform must be one of ${EXPORT_PLATFORMS.join(', ')}.`);
    const cfg = musicConfig();
    if (!cfg) return ok(c, { reported: false });
    try {
      return ok(c, { reported: await music.reportExport(database(), cfg, userId(c), c.req.param('id'), platform) });
    } catch (err) {
      // Lost, not retried: docs/106 says so. The person sharing is not the one to tell.
      console.error('[chivago] music: an export was not reported', c.req.param('id'), platform, (err as Error).message);
      return ok(c, { reported: false });
    }
  });
}
