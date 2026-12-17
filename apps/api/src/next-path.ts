/**
 * Where a round trip to LINE, Google or Instagram may come back to: a page of
 * this app, or the front page.
 *
 * The answer to a sign-in is written into the fragment of this address, so an
 * address that leaves this site would carry it along. The question is asked
 * the way a BROWSER would read it and not by looking at the first characters:
 * a backslash counts as a slash, a tab or a line break inside is dropped, and
 * `/.//host` becomes `//host` once the dot is taken out.
 */
const HERE = 'https://app.invalid';

export function nextFrom(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.startsWith('/')) return '/';
  try {
    const url = new URL(raw, HERE);
    return url.origin === HERE && !url.pathname.startsWith('//') ? `${url.pathname}${url.search}` : '/';
  } catch {
    return '/';
  }
}
