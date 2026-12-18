/** What somebody chose to film to before the camera opened: a song of ours, the sound of a clip they were watching, or a track of Epidemic Sound's. */

import { clipSoundKey, isSoundKey, musicSoundKey, type Localised, type Song } from '@chivago/core';

/** A clip whose own sound anybody may film to, as the server offers it. `media` is its file, which is played to film to. */
export interface ClipSound {
  clipId: string;
  by: string;
  media: string;
}

/** A track of Epidemic Sound's, as the server offers it. Its file only ever comes through our server: `api.musicAudio`. */
export interface MusicTrack {
  id: string;
  title: string;
  /** Everyone named as making it, together. */
  artist: string;
  cover: string | null;
  seconds: number;
}

export type SoundPick = { song: Song } | { clip: ClipSound } | { music: MusicTrack };

export const soundPickKey = (pick: SoundPick): string => {
  if ('song' in pick) return pick.song.key;
  return 'clip' in pick ? clipSoundKey(pick.clip.clipId) : musicSoundKey(pick.music.id);
};

/** A track is called what it is called, by whoever made it, in every language. */
export const musicSoundName = ({ title, artist }: MusicTrack): Localised => {
  const name = `${title} · ${artist}`;
  return { en: name, th: name, zh: name };
};

/** What a clip's own sound is called, as TikTok calls it, with whose it is. */
export const clipSoundName = (by: string): Localised => ({
  en: `Original sound · ${by}`, th: `เสียงต้นฉบับ · ${by}`, zh: `原声 · ${by}`,
});

/** What goes up with a clip for the sound it was filmed to. A tune of ours or a file off the phone is its own sound, and goes up as none. */
export const keptSoundKey = (key: string | null | undefined): string | null => (isSoundKey(key) ? key : null);
