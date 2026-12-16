/** Words that go up the screen while somebody talks to the camera. They are never in the clip. */

export type Pace = 'slow' | 'plain' | 'fast';
export const PACES: readonly Pace[] = ['slow', 'plain', 'fast'];

/** Points of height a second. A line is forty of them, and is read aloud in about two seconds. */
const SPEED: Record<Pace, number> = { slow: 13, plain: 20, fast: 30 };

export const SCRIPT_MAX = 1200;

/** How far up the words have gone. They stop with the last line still to be read. */
export const scrolled = (ms: number, pace: Pace, height: number, window: number): number =>
  Math.min(Math.max(0, height - window), (ms / 1000) * SPEED[pace]);
