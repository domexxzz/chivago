/** This page's own address: the site its links lead to, and taking out of it what has been read. */

const SITE = 'https://chivargo.com';

/** The site this page is on, and the live one for an installed app, whose own page is not a web address. */
export function siteOrigin(origin?: string): string {
  const here = origin ?? (typeof window !== 'undefined' ? window.location?.origin : undefined);
  return here && /^https?:\/\//.test(here) ? here : SITE;
}

/** Take one thing out of the address, and the hash with it when asked, so a reload does not do it again. The rest stays. */
export function dropFromAddress(key: string, { hash = false }: { hash?: boolean } = {}): void {
  if (typeof window === 'undefined' || !window.location) return;
  const params = new URLSearchParams(window.location.search);
  if (!params.has(key) && !hash) return;
  params.delete(key);
  const rest = params.toString();
  try {
    window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${hash ? '' : window.location.hash}`);
  } catch { /* a browser that refuses is not a reason to drop what was read */ }
}
