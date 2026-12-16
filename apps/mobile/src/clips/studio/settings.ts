/** Everything somebody has set on the camera. Kept by the page above it, so going on to the next page and back loses none of it. */

import type { Facing } from './camera.ts';
import type { Softness } from './effects.ts';
import type { LayoutKey } from './frame.ts';
import { modeOf, type Delay, type ModeKey } from './modes.ts';
import type { Pace } from './prompter.ts';
import type { Sound } from './sounds.ts';

export interface Settings {
  mode: ModeKey;
  facing: Facing;
  /** Along the wheel, which goes round: `effectAt` takes any whole number. */
  effect: number;
  softness: Softness;
  zoom: 1 | 2;
  flash: boolean;
  delay: Delay;
  layout: LayoutKey;
  grid: boolean;
  sound: Sound | null;
  /** With a sound chosen, is the microphone kept as well? */
  withMic: boolean;
  script: string;
  pace: Pace;
  words: string;
  paper: number;
}

/** The camera on the back, because it is the place that is worth filming. */
export const FIRST_SETTINGS: Settings = {
  mode: 'long', facing: 'environment', effect: 0, softness: 0, zoom: 1, flash: false, delay: 0, layout: 'one', grid: false,
  sound: null, withMic: false, script: '', pace: 'plain', words: '', paper: 0,
};

/** The microphone is open only when it will be in the clip. A photo has no sound, and a song on its own needs none. */
export const needsMic = ({ mode, sound, withMic }: Settings): boolean =>
  modeOf(mode).seconds !== null && (sound === null || withMic);
