/**
 * Music from Epidemic Sound's library, which ChivarGo is licensed to offer to
 * people filming a clip (docs/106). A clip filmed to a track keeps it as
 * `es:<track id>`, beside our own songs (songs.ts) and clip sounds
 * (clip-sounds.ts). The music itself only ever comes through our server: the
 * key that opens the library is ChivarGo's and never reaches a phone.
 */

const MUSIC_SOUND = /^es:([0-9A-Za-z_-]{1,64})$/;

export const musicSoundKey = (trackId: string): string => `es:${trackId}`;

/** The Epidemic Sound track a sound is. Null for anything else. */
export const musicOfSound = (key: unknown): string | null =>
  typeof key === 'string' ? MUSIC_SOUND.exec(key)?.[1] ?? null : null;

/** Said wherever a track is named, as Epidemic Sound's own apps say it. */
export const MUSIC_CREDIT = 'Music from Epidemic Sound';
