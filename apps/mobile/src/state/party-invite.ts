/**
 * From a tapped invitation to the party page.
 *
 * KEPT ON THE PHONE, NOT ONLY IN MEMORY, and until they are in a party.
 * Whoever is invited is usually new, and signing in with LINE or Google leaves
 * this page and comes back to a bare address: without this they would arrive
 * signed in, on Home, with no sign of the party they were asked to.
 */

import React from 'react';
import { Linking } from 'react-native';

import { forgetInviteInAddress, inviteCodeFrom } from '../navigation/party-link.ts';
import { readSlot, writeSlot } from './slot.ts';

const SLOT = 'chivago.party-invite';
/** Long enough to register. After that, a party page would open out of nowhere. */
export const HELD_FOR_MS = 30 * 60_000;

export interface Invitation {
  code: string;
  /** When it was tapped. */
  at: number;
  /** Where they have been taken for it. Once each: whoever leaves again is left to. */
  sentTo?: 'login' | 'party';
}

const stillGood = ({ at }: Invitation): boolean => Date.now() - at < HELD_FOR_MS;

export const holdInvite = (invite: Invitation): Promise<void> => writeSlot(SLOT, JSON.stringify(invite));

export const dropInvite = (): Promise<void> => writeSlot(SLOT, '');

export async function heldInvite(): Promise<Invitation | null> {
  try {
    const held = JSON.parse((await readSlot(SLOT)) || 'null') as { [K in keyof Invitation]?: unknown } | null;
    if (typeof held?.code !== 'string' || !/^[A-Z0-9]{4,8}$/.test(held.code) || typeof held.at !== 'number') return null;
    const { code, at, sentTo } = held as Invitation;
    const invite = { code, at, ...(sentTo === 'login' || sentTo === 'party' ? { sentTo } : {}) };
    return stillGood(invite) ? invite : null;
  } catch {
    return null;
  }
}

/** Where the app is, as far as an invitation is concerned. */
export interface InviteStop {
  /** The account, the language and the profile are all known. */
  ready: boolean;
  /** Signed in as a traveller. */
  member: boolean;
  guest: boolean;
  /** Signed in as a business, which has no party page to open. */
  business: boolean;
  screen: string;
}

const ON_THE_WAY_IN = ['login', 'register', 'onboarding'];

export function usePartyInvite(
  { ready, member, guest, business, screen }: InviteStop,
  { openParty, openLogin, refuseBusiness }: { openParty: () => void; openLogin: () => void; refuseBusiness: () => void },
  address: () => Promise<string | null | undefined> = () => Linking.getInitialURL(),
): { code: string | null; used: () => void } {
  const [invite, setInvite] = React.useState<Invitation | null>(null);
  // Ahead of the state: the party page can finish with an invitation just before the effect below acts on it.
  const latest = React.useRef<Invitation | null>(null);
  const keep = React.useCallback((next: Invitation | null) => {
    latest.current = next;
    setInvite(next);
    void (next ? holdInvite(next) : dropInvite());
  }, []);
  const used = React.useCallback(() => { keep(null); forgetInviteInAddress(); }, [keep]);

  React.useEffect(() => {
    let live = true;
    const take = (url: string | null | undefined): boolean => {
      const code = inviteCodeFrom(url);
      if (code) keep({ code, at: Date.now() });
      return code !== null;
    };
    void (async () => {
      const url = await address().catch(() => null);
      if (!live || take(url)) return;
      const kept = await heldInvite();
      if (live && kept && !latest.current) keep(kept);
    })();
    const subscription = Linking.addEventListener('url', ({ url }) => { take(url); });
    return () => { live = false; subscription.remove(); };
    // Once, when the app opens: that is when the address is read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    if (!invite || invite !== latest.current || !ready) return;
    if (!member && !guest && !business) {
      // The sign-in page is already in front of them. Looking round first instead is an answer too.
      if (!invite.sentTo) keep({ ...invite, sentTo: 'login' });
      return;
    }
    // Before the jump to Home, which would wipe a page opened now, and never over the three questions.
    if (ON_THE_WAY_IN.includes(screen)) return;
    if (!stillGood(invite)) { used(); return; }
    if (business) { used(); refuseBusiness(); return; }
    if (guest && !invite.sentTo) { keep({ ...invite, sentTo: 'login' }); openLogin(); return; }
    // Not before: "open in Safari", which some sign-ins need, takes the address with it and nothing else.
    forgetInviteInAddress();
    if (guest || invite.sentTo === 'party') return;
    keep({ ...invite, sentTo: 'party' });
    if (screen !== 'party') openParty();
  }, [invite, ready, member, guest, business, screen, openParty, openLogin, refuseBusiness, keep, used]);

  return { code: invite?.code ?? null, used };
}
