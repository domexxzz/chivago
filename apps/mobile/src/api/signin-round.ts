/**
 * A sign-in that leaves this page and comes back to it.
 *
 * LINE and Google both answer in the address, `#line=` or `#google=`. Each
 * leaving makes a mark of its own, kept here and sent along, and an answer
 * signs somebody in only when it brings that mark back. The server keeps its
 * half of the round in a cookie, for the same reason.
 */

import { dropFromAddress } from '../navigation/address.ts';

type Way = 'line' | 'google';

/** One each, like the server's cookies: there can be a round of both, in two tabs. */
const slotOf = (way: Way): string => `chivago.signing-in.${way}`;
/** What the mark is called in the address the browser is sent back to. */
const MARK = 'round';

/** The browser's storage, or null in one that keeps nothing, which only writing to it shows. */
function storage(): Storage | null {
  try {
    const kept = globalThis.localStorage;
    kept.setItem('chivago.try', '');
    kept.removeItem('chivago.try');
    return kept;
  } catch {
    return null;
  }
}

/** Called as the browser leaves. Answers with the address it is to be sent back to. */
export function leaveFor(way: Way): string {
  const mark = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
  storage()?.setItem(slotOf(way), mark);
  return `${window.location.pathname || '/'}?${MARK}=${mark}`;
}

/** The answer in the address, if there is one, and whether it is to a round that began here. */
function answerHere(): { way: Way; value: string; ours: boolean } | null {
  if (typeof window === 'undefined' || !window.location) return null;
  const found = /^#(line|google)=(.+)$/.exec(window.location.hash ?? '');
  if (!found) return null;
  const way = found[1] as Way;
  const kept = storage();
  const mark = new URLSearchParams(window.location.search).get(MARK);
  // With nowhere to keep a mark there is none to compare, and refusing would close both ways in to such a browser.
  return { way, value: found[2]!, ours: !kept || (Boolean(mark) && mark === kept.getItem(slotOf(way))) };
}

/** Is this page the way back from a sign-in that began here? */
export const comingBack = (): boolean => answerHere()?.ours ?? false;

/** The answer for this one, taken out of the address so a reload cannot replay it. Null when there is none. */
export function takeAnswer(way: Way): string | null {
  const answer = answerHere();
  if (answer?.way !== way) return null;
  if (answer.ours) storage()?.removeItem(slotOf(way));
  dropFromAddress(MARK, { hash: true });
  try {
    const value = decodeURIComponent(answer.value);
    return value.startsWith('ok.') && !answer.ours ? 'not-asked-here' : value;
  } catch {
    return 'unreadable';
  }
}
