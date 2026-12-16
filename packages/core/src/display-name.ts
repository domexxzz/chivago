/** The name other people see beside what somebody posts. One rule, so the app and the server agree on it. */

/** What an account is called until somebody names it. Never a choice, so it is asked about once. */
export const UNNAMED = 'Traveller';

export const DISPLAY_NAME_MIN = 2;
export const DISPLAY_NAME_MAX = 40;

/**
 * Characters with no shape of their own. Some of them turn the words after
 * them around, and a name sits in the middle of other people's sentences.
 * The two joiners stay: emoji and some scripts are written with them. The
 * four at the end are Hangul fillers, which count as letters and draw nothing.
 */
const UNSEEN = /(?![\u200c\u200d])[\p{Cc}\p{Cf}\u115f\u1160\u3164\uffa0]/gu;

/** The name as it will be shown, or null when it is not one. */
export function cleanDisplayName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.normalize('NFC').replace(/\s+/gu, ' ').replace(UNSEEN, '').trim();
  const { length } = [...name];
  if (length < DISPLAY_NAME_MIN || length > DISPLAY_NAME_MAX) return null;
  // The stand-in is not a name: choosing it would read back as never having chosen.
  if (name === UNNAMED) return null;
  return /[\p{L}\p{N}]/u.test(name) ? name : null;
}
