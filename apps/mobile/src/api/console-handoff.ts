/**
 * Going to the console without signing in twice.
 *
 * An operator who opens a console page while signed out is sent here by the
 * API (`console/routes.ts`), with where they were going carried in `?signin=`.
 * The app signs them in the way it always does, swaps that for a console
 * session, and puts them back where they asked to be.
 *
 * The whole thing is web-only, and it is not a limitation so much as a
 * definition: the parameter arrives in a page's address bar, and the console is
 * a page. On a phone there is nothing to come back from.
 */

import { api } from './client.ts';
import { translatedApiErrorCodes } from '../i18n/api-errors.ts';

/** What the API puts the path in when it bounces somebody here. */
export const SIGN_IN_PARAM = 'signin';

/**
 * WHAT COUNTS AS A PLACE WE WILL SEND SOMEBODY.
 *
 * This value is read off the address bar, so it is a stranger's to set: a link
 * in an e-mail reaches this function with whatever its author typed. Sending a
 * browser to it is exactly the open redirect that makes a sign-in page worth
 * attacking - the page is genuine, the sign-in is genuine, and the thing it
 * hands the account to afterwards is not.
 *
 * So it is an allowlist of one shape, and the refusals matter more than the
 * acceptance:
 *
 *  - `//evil.example` is a protocol-relative URL. It starts with a slash and
 *    looks local; a browser reads it as another host.
 *  - `/\evil.example` is the same trick. Browsers treat a backslash here as a
 *    slash, so this is `//evil.example` wearing a hat.
 *  - `http://…`, `javascript:…`, anything with a scheme: not a path at all.
 *  - `/profile`, `/settings`: local, real, and still refused. This parameter
 *    exists to reach the console and nothing else, and a narrow rule is one
 *    that cannot be widened by accident.
 */
export function consoleTarget(raw: string | null | undefined): string | null {
  if (!raw) return null;
  // A browser reads a backslash in a URL as a slash, so the checks below have
  // to see what the browser will see, not what was typed.
  const path = raw.replace(/\\/g, '/');

  // Checked in this order so that each one refuses something the next would
  // have let through.
  if (!path.startsWith('/')) return null;           // a scheme, or relative
  if (path.startsWith('//')) return null;           // '//host' - another site
  if (path.includes('/../') || path.endsWith('/..')) return null;  // climbing out
  if (
    path !== '/console'
    && !path.startsWith('/console/')
    && !path.startsWith('/console?')
    && !path.startsWith('/console#')
  ) return null;                                    // '/consoleer', '/profile'

  return path;
}

/** The console page this page was opened to reach, if it was opened to reach one. */
export function pendingConsoleTarget(search?: string): string | null {
  const query = search ?? (typeof window === 'undefined' ? '' : window.location?.search ?? '');
  if (!query) return null;
  try {
    return consoleTarget(new URLSearchParams(query).get(SIGN_IN_PARAM));
  } catch {
    return null;
  }
}

/**
 * Take the parameter back out of the address bar.
 *
 * Without this, a reload after the handoff fails tries it again, and the
 * address somebody copies out of the bar carries a redirect nobody meant to
 * share. `replaceState` rather than a navigation: there is nothing to go back
 * to, and adding an entry would make the back button repeat the attempt.
 */
export function forgetConsoleTarget(): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  const here = new URL(window.location.href);
  if (!here.searchParams.has(SIGN_IN_PARAM)) return;
  here.searchParams.delete(SIGN_IN_PARAM);
  window.history.replaceState(null, '', `${here.pathname}${here.search}${here.hash}`);
}

/**
 * The words for a refused handoff, in the reader's language when we have them.
 *
 * `error` is ours, translated from the code. `serverMessage` is the server's own
 * sentence, which is Thai whatever the reader reads. A code the app translates
 * exactly - CONSOLE_NEEDS_KEY, a staff account sent to its key - says the same
 * thing in their language, so it wins. Only an untranslated code falls back to
 * the server's words: the stay desk's refusal to a traveller is one, and its
 * Thai sentence says more than the generic line would.
 */
export function handoffRefusal(res: { code: string; error: string; serverMessage?: string }): string {
  if (translatedApiErrorCodes.includes(res.code)) return res.error;
  return res.serverMessage ?? res.error;
}

/**
 * WHERE STAFF SIGN IN. A moderator or an admin is refused the app's handoff on
 * purpose - their powers cost an access key - so a console link that bounced
 * them to the app has to show them the way back to the key form.
 */
export const STAFF_SIGN_IN_PATH = '/console/login';

/** Leave the app for the console's own key sign-in. Web only, like the rest. */
export function openStaffSignIn(): void {
  forgetConsoleTarget();
  if (typeof window !== 'undefined') window.location.assign(STAFF_SIGN_IN_PATH);
}

export type HandoffResult =
  | { ok: true }
  | { ok: false; code: string; message: string };

/**
 * Swap this sign-in for a console session and go.
 *
 * The cookie arrives on the reply and is the point of the call; the navigation
 * is what the operator asked for in the first place. A failure returns rather
 * than throws, because every one of them has something to say to the person
 * waiting - a traveller account, a staff account that still needs its key, or
 * a server that is not there.
 */
export async function openConsole(target: string): Promise<HandoffResult> {
  const safe = consoleTarget(target);
  if (!safe) return { ok: false, code: 'NOT_A_CONSOLE_PATH', message: 'That is not a console page.' };

  const res = await api.consoleSession();
  if (!res.ok) return { ok: false, code: res.code, message: handoffRefusal(res) };

  forgetConsoleTarget();
  // `assign`, not `replace`: the app is a real page in the history and somebody
  // who meant to stay here should be able to come back to it.
  if (typeof window !== 'undefined') window.location.assign(safe);
  return { ok: true };
}
