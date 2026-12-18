/** What somebody chose to film to before the camera opened: a song of ours, or the sound of a clip they were watching. */

import { clipSoundKey, isSoundKey, type Localised, type Song } from '@chivago/core';

/** A clip whose own sound anybody may film to, as the server offers it. `media` is its file, which is played to film to. */
export interface ClipSound {
  clipId: string;
  by: string;
  media: string;
}

export type SoundPick = { song: Song } | { clip: ClipSound };

export const soundPickKey = (pick: SoundPick): string => ('song' in pick ? pick.song.key : clipSoundKey(pick.clip.clipId));

/** What a clip's own sound is called, as TikTok calls it, with whose it is. */
export const clipSoundName = (by: string): Localised => ({
  en: `Original sound · ${by}`, th: `เสียงต้นฉบับ · ${by}`, zh: `原声 · ${by}`,
});

/** What goes up with a clip for the sound it was filmed to. A tune of ours or a file off the phone is its own sound, and goes up as none. */
export const keptSoundKey = (key: string | null | undefined): string | null => (isSoundKey(key) ? key : null);
