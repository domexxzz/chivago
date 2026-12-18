/**
 * Clip sounds: filming to the sound of somebody else's clip, as TikTok's
 * original sounds, and the ones most filmed to.
 *
 * A clip keeps `clip:<id>` for the clip the sound was first heard in (see
 * clip-sounds.ts in core). Nothing is cut out of a file: the phone plays the
 * first clip's own file while the next is filmed, so a sound is as safe to
 * pass on as the clip it is in. When that clip is hidden or deleted its sound
 * goes with it, and that is the whole of taking a sound down.
 *
 * WHAT IS HEARD IS NOT CHECKED. A sound off the phone can be somebody's song.
 * A clip can be reported for that (`copyright`), and an admin hides it, which
 * stops anybody filming to it again. Clips already filmed to it stay up until
 * they are reported in their turn: each has the song in its own file.
 */

import { clipOfSound, clipSoundKey, musicOfSound, songOf } from '@chivago/core';

import { musicConfig, musicWasChosen } from './community-music.ts';
import { row, rows, type DB } from './db.ts';

/** How far back the clips filmed to a sound are counted. */
export const POPULAR_SOUND_DAYS = 30;
const POPULAR_SOUND_MAX = 20;

const GONE = 'The sound in this clip has been taken down, so the clip cannot be posted.';
const NOT_ONE = 'The sound in this clip is not one that can be posted.';
const NO_MUSIC = 'Music from Epidemic Sound is not offered right now, so this clip cannot be posted with it.';

export type KeptSound = { key: string | null } | { refused: string };

/** A clip that is up and has sound in it. */
const heardIn = (db: DB, clipId: string) => row<{ sound_key: string | null }>(db.prepare(
  "SELECT sound_key FROM community_posts WHERE id=? AND hidden_at IS NULL AND media_mime LIKE 'video/%'",
).get(clipId));

/**
 * What a new clip keeps for the sound it says it was filmed to. A clip that
 * was itself filmed to a sound hands on that sound, a song of ours with its
 * name or the first clip, so every clip filmed to a sound counts towards it.
 * A track of Epidemic Sound's is kept while music is switched on, and only
 * one somebody chose through ChivarGo (community-music.ts).
 */
export function soundToKeep(db: DB, key: string | null | undefined, musicOn = musicConfig() !== null): KeptSound {
  if (!key) return { key: null };
  if (songOf(key)) return { key };
  const trackId = musicOfSound(key);
  if (trackId) {
    if (!musicOn) return { refused: NO_MUSIC };
    return musicWasChosen(db, trackId) ? { key } : { refused: NOT_ONE };
  }
  const clipId = clipOfSound(key);
  if (!clipId) return { refused: NOT_ONE };
  const heard = heardIn(db, clipId);
  if (!heard) return { refused: GONE };
  if (!heard.sound_key) return { key: clipSoundKey(clipId) };
  if (songOf(heard.sound_key)) return { key: heard.sound_key };
  const first = clipOfSound(heard.sound_key);
  return first && heardIn(db, first) ? { key: heard.sound_key } : { refused: GONE };
}

export interface PopularSound {
  /** The clip the sound was first heard in, whose file is played to film to it. */
  clipId: string;
  /** Whoever filmed that clip. */
  by: string;
  media: string;
  cover: string | null;
  /** Clips filmed to it in the last `POPULAR_SOUND_DAYS` days, not counting the first. */
  uses: number;
}

/** The sounds most filmed to lately. One nobody else has filmed to is not on it: it is a clip, not yet a sound. */
export function popularSounds(db: DB, viewerId: string, now = new Date(), limit = POPULAR_SOUND_MAX): PopularSound[] {
  const since = new Date(now.getTime() - POPULAR_SOUND_DAYS * 86_400_000).toISOString();
  const found = rows<{ id: string; display_name: string; has_cover: number; uses: number }>(db.prepare(`
    SELECT o.id,u.display_name,o.cover_storage_key IS NOT NULL AS has_cover,COUNT(*) AS uses
    FROM community_posts p
    JOIN community_posts o ON o.id=substr(p.sound_key,6)
    JOIN users u ON u.id=o.author_id
    WHERE p.sound_key LIKE 'clip:%' AND p.hidden_at IS NULL AND p.created_at>=?
      AND o.hidden_at IS NULL AND o.media_mime LIKE 'video/%'
      AND NOT EXISTS(SELECT 1 FROM community_reports r WHERE r.post_id=o.id AND r.user_id=?)
    GROUP BY o.id
    ORDER BY uses DESC,MAX(p.created_at) DESC,o.id
    LIMIT ?`).all(since, viewerId, limit));
  return found.map((sound) => ({
    clipId: sound.id,
    by: sound.display_name,
    media: `/community/media/${sound.id}`,
    cover: sound.has_cover ? `/community/media/${sound.id}/cover` : null,
    uses: Number(sound.uses),
  }));
}
