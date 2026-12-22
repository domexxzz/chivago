/**
 * The sea the app opens with, and the edge it leaves on the login page.
 *
 * Three swells in a 400 x 64 box, furthest first. The opening curtain hangs
 * them upside down from its bottom edge, so they sweep up the screen as it
 * lifts; the login card stands them the right way up, behind its white curve,
 * so the sea the curtain carried away is still lapping at the top of the page.
 * One set of shapes for both, so the two can never drift apart.
 */

import { color } from '../../theme/index.ts';

export const WAVE_BOX = { width: 400, height: 64 } as const;

export interface Swell {
  d: string;
  fill: string;
  opacity: number;
}

/** Furthest first: the palest swell reaches highest on the page. */
export const SWELLS: readonly Swell[] = [
  { d: 'M0 22 C90 2 220 50 400 8 L400 64 L0 64 Z', fill: '#8FD3F0', opacity: 0.55 },
  { d: 'M0 32 C110 54 250 10 400 26 L400 64 L0 64 Z', fill: '#3FA7D6', opacity: 0.7 },
];

/** The nearest swell: the white of the login card, or the curtain's own blue. */
export const NEAR_SWELL = 'M0 43 C72 67 252 5 400 17 L400 64 L0 64 Z';

export const CURTAIN_BLUE = color.brand;
