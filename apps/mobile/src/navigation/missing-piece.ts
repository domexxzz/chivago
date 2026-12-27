/**
 * A piece of the app that did not arrive, and how the page gets it.
 *
 * The maps are loaded when they are first opened. Two things go wrong. The
 * signal drops at that second, and the piece is still there to be asked for
 * again: nothing on the page needs to be thrown away. Or the page was open
 * across a deploy and asks for a version the server no longer has, and then
 * only loading the page again will do - with the server answering, because this
 * app keeps no copy of itself and a reload without a signal leaves nothing.
 */

import { dropFromAddress } from './address.ts';

/** Once in this long by itself. After that the traveller is asked, so a fault on our side cannot go round for ever. */
export const ONCE_PER_MS = 10 * 60 * 1_000;

const TURN_TAKEN = 'chivago.page-opened-again-at';
const ANSWER_WITHIN_MS = 8_000;
/** The scripts the app's own page starts from. A Wi-Fi sign-in page names none. */
const OUR_SCRIPTS = /\/_expo\/static\/js\/web\/[^"'\s>]+\.js/g;
/** Marks an address this file wrote, so it can be taken out once it has been read. */
const CAME_BACK = 'again';

type Notes = Pick<Storage, 'getItem' | 'setItem'>;

/** Expo's loader names its error, and says where the piece was asked for. */
export function isMissingPiece(error: unknown): error is Error & { request?: string } {
  return error instanceof Error
    && (error.name === 'AsyncRequireError' || error.message.startsWith('Loading module '));
}

/** Ask the server, never the browser's own copy. No signal is an ordinary answer here, and is null. */
const ask = (url: string, method: 'GET' | 'HEAD', signal: AbortSignal): Promise<Response | null> =>
  fetch(url, { method, cache: 'no-store', signal }).then((answer) => (answer.ok ? answer : null), () => null);

const isThere = async (script: string, signal: AbortSignal): Promise<boolean> =>
  /javascript/.test((await ask(script, 'HEAD', signal))?.headers.get('content-type') ?? '');

/** Whether loading the page now would bring the app back: its page, and every script that page starts from. */
export async function siteAnswers(signal: AbortSignal): Promise<boolean> {
  const page = await (await ask('/', 'GET', signal))?.text().catch(() => '');
  const scripts = [...new Set(page?.match(OUR_SCRIPTS) ?? [])];
  return scripts.length > 0 && (await Promise.all(scripts.map((script) => isThere(script, signal)))).every(Boolean);
}

/** `here`: ask for it again. `moved`: the app has a newer version. One limit covers every question and every body. */
export async function lookFor(piece: string | undefined, withinMs = ANSWER_WITHIN_MS): Promise<'here' | 'moved' | 'noSignal'> {
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), withinMs);
  try {
    if (piece && await isThere(piece, giveUp.signal)) return 'here';
    return (await siteAnswers(giveUp.signal)) ? 'moved' : 'noSignal';
  } finally {
    clearTimeout(timer);
  }
}

/** Take the one turn at opening the page again unasked. A browser that cannot remember it gets none. */
export function takeTurn(now: number, notes: Notes | undefined): boolean {
  try {
    if (!notes) return false;
    const last = Number(notes.getItem(TURN_TAKEN) ?? Number.NaN);
    if (now - last < ONCE_PER_MS) return false;
    notes.setItem(TURN_TAKEN, String(now));
    return notes.getItem(TURN_TAKEN) === String(now);
  } catch {
    return false;
  }
}

/** The browser's notes for this tab, which a private window may refuse to hand over. */
export function tabNotes(): Notes | undefined {
  try { return window.sessionStorage; } catch { return undefined; }
}

/** The same address, opening on this screen. The hash goes: what it pointed at was read already. */
export function addressOn(href: string, screen: string): string {
  const at = new URL(href);
  at.searchParams.set('screen', screen);
  at.searchParams.set(CAME_BACK, '1');
  return `${at.pathname}${at.search}`;
}

export function openAgainOn(screen: string): void {
  window.history.replaceState(null, '', addressOn(window.location.href, screen));
  window.location.reload();
}

/** Once the screen is open, so the next refresh starts Home as it always did. A marketing link's `?screen=` stays. */
export function forgetWayBack(): void {
  if (!new URLSearchParams(window.location.search).has(CAME_BACK)) return;
  dropFromAddress(CAME_BACK);
  dropFromAddress('screen');
}
