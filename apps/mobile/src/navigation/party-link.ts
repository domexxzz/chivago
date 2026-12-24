/** The address of an invitation to a party, and reading it back: `https://chivargo.com/?party=<code>`. */

import { dropFromAddress, siteOrigin } from './address.ts';

/**
 * A web address, because it is sent in a chat. The app's own scheme is shown
 * there as plain words, and opens nothing on a phone without the app installed.
 */
export const inviteLink = (code: string, origin?: string): string =>
  `${siteOrigin(origin)}/?party=${encodeURIComponent(code)}`;

const CODE = '([a-z0-9]{4,8})(?=[&#]|$)';
const ON_THE_WEB = new RegExp(`^https?://[^?#]*\\?(?:[^#]*&)?party=${CODE}`, 'i');
/** How invitations were sent until 24 December 2026. An installed app still opens these. */
const IN_THE_APP = new RegExp(`^chivago://party/join\\?(?:[^#]*&)?code=${CODE}`, 'i');

/** The code in an invitation's address, or null when it is not one. */
export function inviteCodeFrom(url: string | null | undefined): string | null {
  const found = ON_THE_WEB.exec(url ?? '') ?? IN_THE_APP.exec(url ?? '');
  return found?.[1]?.toUpperCase() ?? null;
}

/** Take the code out of the page's address, so a reload does not open the party page again. */
export const forgetInviteInAddress = (): void => dropFromAddress('party');
