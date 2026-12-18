/**
 * A clip's own sound, which anybody may film one of theirs to: what TikTok
 * calls an original sound. Whatever was heard as the clip was filmed, the
 * voices, the sea, a tune of ours or a file off the phone, goes with it.
 *
 * A clip keeps it as `clip:<id>`, beside the keys of our songs (songs.ts),
 * which are words and never begin with "clip:". The id is always the clip the
 * sound was first heard in, however many clips were filmed to it after that,
 * so that every one of them counts towards the same sound and names whoever
 * made it.
 */

import { musicOfSound } from './music.ts';
import { songOf } from './songs.ts';

const CLIP_SOUND = /^clip:([0-9a-z-]{1,64})$/;

export const clipSoundKey = (clipId: string): string => `clip:${clipId}`;

/** The clip a sound was first heard in. Null for a song of ours, anything off the phone, or anything that is not a key. */
export const clipOfSound = (key: unknown): string | null =>
  typeof key === 'string' ? CLIP_SOUND.exec(key)?.[1] ?? null : null;

/** What a clip may say it was filmed to: one of our songs, another clip's sound, or a track of Epidemic Sound's. */
export const isSoundKey = (key: unknown): key is string =>
  songOf(key) !== null || clipOfSound(key) !== null || musicOfSound(key) !== null;
