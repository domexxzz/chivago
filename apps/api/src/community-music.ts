/**
 * Music from Epidemic Sound for people filming a clip (docs/106).
 *
 * OFF UNLESS SWITCHED ON. `CHIVAGO_EPIDEMIC=1` and the `CHIVAGO_EPIDEMIC_KEY`
 * secret together turn it on. Either missing, and the app shows no music, no
 * clip can go up with a track in it, and nothing is ever sent to Epidemic
 * Sound. The key is a contract with Epidemic Sound in the owner's name, so
 * the switch is the owner's: it is never on by default.
 *
 * THE SHELF is a few of Epidemic Sound's own collections, asked for at most
 * once an hour, which is as long as its terms allow them to be kept.
 *
 * PAYING FOR MUSIC. A track is downloaded only when somebody chooses it, and
 * every download costs credits. Its address lasts a day and is shared by
 * everybody who chooses the same track while it lasts, so a track is paid for
 * at most about once a day. Every download is written to `music_downloads`
 * before it is asked for, and no more than `downloadsPerDay` are asked for in
 * any 24 hours, nor more than NEW_TRACKS_PER_PERSON_PER_DAY by one person.
 * Past that, music already paid for still plays and new music waits. A
 * download Epidemic Sound refused frees its place; one it may have charged for
 * (no answer, or an answer with no usable address) keeps it. A track somebody
 * chose is kept in `music_tracks` with its name, which is what lets a clip
 * filmed to it say what it is.
 *
 * THE FILE NEVER REACHES THE PHONE BY ITS OWN ADDRESS. The server passes the
 * bytes on to a signed-in person, so the address that would let anybody
 * download the track is never handed out.
 *
 * REPORTING. Epidemic Sound counts a track as used when a clip with it in it
 * leaves the app: shared to another app, posted to Instagram, or saved to the
 * phone. Only the clip's maker has that file, so only theirs are reported, and
 * a clip is reported once a day for each place it went, however often it goes.
 *
 * What this keeps in memory (the shelf, the downloads on their way, each
 * person's count, the reports made) is this Durable Object's, and starts
 * again empty when it does. The day's total is in the database, so a restart
 * never spends more than the switch allows.
 */

import { musicOfSound } from '@chivago/core';

import { row, type DB } from './db.ts';
import {
  EpidemicRefused, epidemicApi, partnerUserOf,
  type EpidemicCollection, type EpidemicTrack, type ExportPlatform, type Send,
} from './epidemic.ts';

export interface MusicConfig {
  key: string;
  /** How many tracks may be paid for in any 24 hours. */
  downloadsPerDay: number;
}

/** About what the free plan allows in a month; the owner raises it with a paid plan. */
export const DEFAULT_DOWNLOADS_PER_DAY = 20;
export const SHELF_MS = 60 * 60_000;
const SHELF_COLLECTIONS = 4;
const SHELF_TRACKS = 10;
const DAY_MS = 24 * 60 * 60_000;
/** An address with less than this left is not handed on: the clip would be filmed past its end. */
const SPARE_MS = 15 * 60_000;
/** Tracks nobody has paid for yet that one person may start a download of in 24 hours. */
export const NEW_TRACKS_PER_PERSON_PER_DAY = 5;
/** Past this many reports remembered, the ones older than a day are let go. */
const REPORTS_KEPT = 1_000;

export function musicConfig(env: Record<string, string | undefined> = process.env): MusicConfig | null {
  if (env.CHIVAGO_EPIDEMIC !== '1') return null;
  const key = env.CHIVAGO_EPIDEMIC_KEY?.trim();
  if (!key) return null;
  const cap = Number(env.CHIVAGO_EPIDEMIC_DOWNLOADS_PER_DAY);
  return { key, downloadsPerDay: env.CHIVAGO_EPIDEMIC_DOWNLOADS_PER_DAY && Number.isInteger(cap) && cap >= 0 ? cap : DEFAULT_DOWNLOADS_PER_DAY };
}

export type MusicTrack = EpidemicTrack;

/** `unknown`: not on the shelf and never chosen. `busy`: the day's downloads are spent. `upstream`: Epidemic Sound did not answer. */
export type MusicRefusal = 'unknown' | 'busy' | 'upstream';

interface TrackRow {
  id: string; title: string; artist: string; cover: string | null; seconds: number;
  audio_url: string | null; audio_expires_at: string | null;
}

const trackOfRow = (r: TrackRow): MusicTrack => ({ id: r.id, title: r.title, artist: r.artist, cover: r.cover, seconds: r.seconds });

export interface MusicLibrary {
  shelf: (cfg: MusicConfig) => Promise<EpidemicCollection[]>;
  /** The address to play a track from, paying for it if it has to be. `person` is who asked. */
  audio: (db: DB, cfg: MusicConfig, trackId: string, person: string) => Promise<{ url: string } | { refused: MusicRefusal }>;
  /** The address stopped working before it said it would: the next press pays for a new one. */
  forget: (db: DB, trackId: string) => void;
  /** Whether the clip was one of theirs with a track in it, not reported there today, and so was reported. */
  reportExport: (db: DB, cfg: MusicConfig, userId: string, postId: string, platform: ExportPlatform) => Promise<boolean>;
}

/** One for the server. The shelf it keeps is this server's, for an hour. */
export function musicLibrary(send?: Send, clock: () => number = Date.now): MusicLibrary {
  let kept: { at: number; collections: EpidemicCollection[] } | null = null;
  const buying = new Map<string, Promise<{ url: string } | { refused: MusicRefusal }>>();
  const started = new Map<string, number[]>();
  const reported = new Map<string, number>();

  const shelf = async (cfg: MusicConfig) => {
    const now = clock();
    if (kept && now - kept.at < SHELF_MS) return kept.collections;
    try {
      const collections = (await epidemicApi(cfg.key, send).collections(SHELF_COLLECTIONS))
        .map((found) => ({ ...found, tracks: found.tracks.slice(0, SHELF_TRACKS) }))
        .filter((found) => found.tracks.length > 0);
      kept = { at: now, collections };
      return collections;
    } catch (err) {
      if (!kept) throw err;
      console.error('[chivago] music: the shelf did not come, so the last one is shown', describe(err));
      return kept.collections;
    }
  };

  const onShelf = (id: string) => kept?.collections.flatMap(({ tracks }) => tracks).find((found) => found.id === id) ?? null;

  /**
   * Takes one of the day's downloads for `person`, or says there is none left.
   * Nothing in here waits, so two presses at once cannot both take the last.
   */
  const reserve = (db: DB, cfg: MusicConfig, id: string, person: string, now: number): string | null => {
    const since = now - DAY_MS;
    const theirs = (started.get(person) ?? []).filter((at) => at > since);
    const spent = row<{ n: number }>(db.prepare('SELECT COUNT(*) AS n FROM music_downloads WHERE at>?').get(new Date(since).toISOString()))!.n;
    if (spent >= cfg.downloadsPerDay || theirs.length >= NEW_TRACKS_PER_PERSON_PER_DAY) return null;
    const at = new Date(now).toISOString();
    db.prepare('INSERT INTO music_downloads(track_id,at) VALUES(?,?)').run(id, at);
    started.set(person, [...theirs, now]);
    return at;
  };

  /** Epidemic Sound said no, so nothing was paid for: the place goes back. */
  const release = (db: DB, id: string, person: string, at: string) => {
    db.prepare('DELETE FROM music_downloads WHERE track_id=? AND at=?').run(id, at);
    started.set(person, (started.get(person) ?? []).filter((when) => when !== Date.parse(at)));
  };

  const keep = (db: DB, track: MusicTrack, url: string, expiresAt: string, at: string) => {
    db.prepare(`INSERT INTO music_tracks(id,title,artist,cover,seconds,audio_url,audio_expires_at,downloaded_at) VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title,artist=excluded.artist,cover=excluded.cover,seconds=excluded.seconds,
        audio_url=excluded.audio_url,audio_expires_at=excluded.audio_expires_at,downloaded_at=excluded.downloaded_at`)
      .run(track.id, track.title, track.artist, track.cover, track.seconds, url, expiresAt, at);
  };

  const buy = async (db: DB, cfg: MusicConfig, id: string, person: string): Promise<{ url: string } | { refused: MusicRefusal }> => {
    const now = clock();
    const known = row<TrackRow>(db.prepare('SELECT * FROM music_tracks WHERE id=?').get(id));
    if (known?.audio_url && lasts(known.audio_expires_at, now)) return { url: known.audio_url };
    if (!known && !onShelf(id)) await shelf(cfg).catch((err: unknown) => console.error('[chivago] music: the shelf did not come', describe(err)));
    const listed = onShelf(id) ?? (known ? trackOfRow(known) : null);
    if (!listed) return { refused: 'unknown' };
    const at = reserve(db, cfg, id, person, clock());
    if (!at) return { refused: 'busy' };
    try {
      const { url, expiresAt } = await epidemicApi(cfg.key, send).download(id);
      if (!lasts(expiresAt, clock())) {
        console.error('[chivago] music: a download came back about to end', id);
        return { refused: 'upstream' };
      }
      keep(db, listed, url, expiresAt, at);
      return { url };
    } catch (err) {
      if (err instanceof EpidemicRefused) release(db, id, person, at);
      console.error('[chivago] music: a download did not come', id, describe(err));
      return { refused: 'upstream' };
    }
  };

  /** Reports remembered, so the same clip going to the same place is counted once a day. */
  const firstToday = (key: string, now: number): boolean => {
    const last = reported.get(key);
    if (last !== undefined && now - last < DAY_MS) return false;
    if (reported.size >= REPORTS_KEPT) {
      for (const [old, at] of reported) if (now - at >= DAY_MS) reported.delete(old);
    }
    reported.set(key, now);
    return true;
  };

  return {
    shelf,
    // Two people choosing the same new track at once wait for the one download.
    audio: (db, cfg, id, person) => {
      const already = buying.get(id);
      if (already) return already;
      const bought = buy(db, cfg, id, person).finally(() => buying.delete(id));
      buying.set(id, bought);
      return bought;
    },
    forget: (db, id) => {
      db.prepare('UPDATE music_tracks SET audio_url=NULL,audio_expires_at=NULL WHERE id=?').run(id);
    },
    reportExport: async (db, cfg, userId, postId, platform) => {
      const post = row<{ author_id: string; sound_key: string | null; media_mime: string | null }>(db.prepare(
        'SELECT author_id,sound_key,media_mime FROM community_posts WHERE id=? AND hidden_at IS NULL',
      ).get(postId));
      const trackId = musicOfSound(post?.sound_key);
      if (!post || !trackId || post.author_id !== userId || !post.media_mime?.startsWith('video/')) return false;
      const key = `${postId}:${platform}`;
      if (!firstToday(key, clock())) return false;
      try {
        await epidemicApi(cfg.key, send).reportExport([trackId], platform, partnerUserOf(userId));
      } catch (err) {
        reported.delete(key); // not made, so the next time it goes there may make it
        throw err;
      }
      return true;
    },
  };
}

/** Whether a track somebody chose through ChivarGo, so that a clip filmed to it may keep it. */
export const musicWasChosen = (db: DB, trackId: string): boolean =>
  row(db.prepare('SELECT 1 AS yes FROM music_tracks WHERE id=?').get(trackId)) !== undefined;

/** Whether an address still has long enough left to film to. */
const lasts = (expiresAt: string | null, now: number): boolean => expiresAt !== null && Date.parse(expiresAt) - now > SPARE_MS;

const describe = (err: unknown) => (err instanceof EpidemicRefused ? err.message : (err as Error)?.name ?? 'unknown');
