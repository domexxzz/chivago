/** The address of one clip, and reading it back: `https://chivargo.com/?clip=<id>`. */

import { siteOrigin } from '../navigation/address.ts';

export const clipLink = (id: string, origin?: string): string =>
  `${siteOrigin(origin)}/?clip=${encodeURIComponent(id)}`;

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
