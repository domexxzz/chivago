/** The address of one clip, and reading it back: `https://chivargo.com/?clip=<id>`. */

const SITE = 'https://chivargo.com';

export function clipLink(id: string, origin?: string): string {
  const here = origin ?? (typeof window !== 'undefined' ? window.location?.origin : undefined);
  const base = here && /^https?:\/\//.test(here) ? here : SITE;
  return `${base}/?clip=${encodeURIComponent(id)}`;
}

/** The clip named in the page's address, shaped like one of ours or ignored. */
export function clipFromUrl(search?: string): string | null {
  try {
    const query = search ?? (typeof window !== 'undefined' ? window.location?.search : undefined);
    const id = query ? new URLSearchParams(query).get('clip') : null;
    return id && /^[a-z0-9-]{1,64}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
