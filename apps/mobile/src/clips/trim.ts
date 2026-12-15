/**
 * The arithmetic of a clip: what part of it is kept, and how big it comes out.
 *
 * Nothing here touches a file or a screen, so all of it is tested with
 * numbers. Seconds throughout.
 */

export const MAX_CLIP_S = 60;
/** Shorter than this is a slip of the thumb, not a clip. */
export const MIN_CLIP_S = 1;
/** What the server refuses above, said here so nobody uploads 80 MB to be told no. */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export interface Trim { start: number; end: number }

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
const tenth = (value: number): number => Math.round(value * 10) / 10;

/** What is kept before anybody has touched the handles: the beginning, up to a minute. */
export const firstTrim = (duration: number): Trim => ({ start: 0, end: Math.min(duration, MAX_CLIP_S) });

/** Move the left handle. It stops a second short of the right one, and a minute away from it. */
export function moveStart(trim: Trim, to: number, duration: number): Trim {
  const least = Math.min(MIN_CLIP_S, duration);
  const start = clamp(tenth(to), 0, Math.max(0, trim.end - least));
  return { start, end: Math.min(trim.end, start + MAX_CLIP_S) };
}

/** Move the right handle, under the same two limits. */
export function moveEnd(trim: Trim, to: number, duration: number): Trim {
  const least = Math.min(MIN_CLIP_S, duration);
  const end = clamp(to >= duration ? duration : tenth(to), Math.min(duration, trim.start + least), duration);
  return { start: Math.max(trim.start, end - MAX_CLIP_S), end };
}

/** Is the whole file kept? Then there is nothing to cut. */
export const isWhole = (trim: Trim, duration: number): boolean => trim.start <= 0 && trim.end >= duration;

/** Moments spread evenly through the clip, each from the middle of its share: the film strip. */
export const stripTimes = (duration: number, count: number): number[] =>
  Array.from({ length: count }, (_, i) => ((i + 0.5) / count) * duration);

/**
 * The size a clip is sent at: nothing over 1280 by 720, whichever way up.
 *
 * Never enlarged, and always even, because H.264 stores colour for pixels in
 * pairs and refuses an odd side.
 */
export function outputSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, 1280 / Math.max(width, height), 720 / Math.min(width, height));
  const even = (side: number) => Math.max(2, Math.round((side * scale) / 2) * 2);
  return { width: even(width), height: even(height) };
}

/**
 * Bits per second for the picture.
 *
 * Two million is clean at 720p on a phone's screen, and a minute of it is
 * fifteen megabytes: inside the server's limit with room for the sound. It is
 * also what every person who scrolls past pays in data, on an island.
 */
export const VIDEO_BITRATE = 2_000_000;
export const AUDIO_BITRATE = 128_000;

/** `1:05`, for a counter. Rounds down, so a 59.9 second clip never reads as a minute. */
export function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds + 0.05));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** Slide the kept part along without changing its length. */
export function slideTrim(trim: Trim, to: number, duration: number): Trim {
  const length = trim.end - trim.start;
  const start = clamp(tenth(to), 0, Math.max(0, duration - length));
  return { start, end: start + length };
}
