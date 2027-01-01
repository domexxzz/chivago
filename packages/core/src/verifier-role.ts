/**
 * Who checked somebody's work, said as a role and never as a name.
 *
 * The team's own hosts on the island and the campuses are filed as
 * `community`, so the type alone would credit the community with work our own
 * team checked. They are named here instead, and come first.
 *
 * The other seeded hosts are stand-ins: no municipality, foundation or hotel
 * has agreed to be one of them, so nobody is credited through them. A real
 * organisation comes in by invitation, with a host of its own.
 *
 * Anything this does not know is null, and null is shown as nothing: an
 * organisation is not credited on a guess.
 */

import { SEED_HOSTS } from './seed.ts';

export const VERIFIER_ROLES = ['team', 'municipality', 'community', 'ngo', 'hotel'] as const;
export type VerifierRole = (typeof VERIFIER_ROLES)[number];

/** Hosts run by the ChivarGo team itself. A new one of ours has to be added here. */
export const TEAM_HOST_IDS: ReadonlySet<string> = new Set([
  SEED_HOSTS.platform!, SEED_HOSTS.kuTeam!, SEED_HOSTS.rmuttTeam!, SEED_HOSTS.kuBangkhen!, SEED_HOSTS.sichangTeam!,
].map((host) => host.id));

const SEEDED_HOST_IDS: ReadonlySet<string> = new Set(Object.values(SEED_HOSTS).map((host) => host.id));

/** `operator` is left out on purpose: a tour business answers questions and checks nobody's work. */
const ROLE_OF_TYPE: ReadonlyMap<string, VerifierRole> = new Map([
  ['platform', 'team'], ['municipality', 'municipality'], ['community', 'community'], ['ngo', 'ngo'], ['hotel', 'hotel'],
]);

export function verifierRole(host: { id: string; type: string } | null): VerifierRole | null {
  if (!host) return null;
  if (TEAM_HOST_IDS.has(host.id)) return 'team';
  if (SEEDED_HOST_IDS.has(host.id)) return null;
  return ROLE_OF_TYPE.get(host.type) ?? null;
}
