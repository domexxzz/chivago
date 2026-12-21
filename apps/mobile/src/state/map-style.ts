/**
 * Which road map somebody chose last time, 2D or 3D, kept on this device.
 *
 * The Map tab used to forget the style the moment it closed: whoever picked
 * the satellite map was put back on the island the next time they opened it,
 * and had to find the menu again. So the road map they chose is kept, per
 * area - a choice about Ko Sichang says nothing about Samui - and the map
 * opens on it.
 *
 * ONLY THE ROAD MAPS. Places, quests and the current are ways to look at the
 * island for a while, not where somebody wants the map to start; choosing
 * Places again is how to go back to opening on the island, and it forgets the
 * choice.
 */

import { readSlot, writeSlot } from './slot.ts';

export type RoadStyle = 'map' | 'map2d';

/** One slot per area. Letters, digits, dot and dash: what the keychain allows. */
const slotFor = (area: string): string => `chivago.map-style.${area}`;

/** Only the two values this file writes. Anything else in the slot is not a style. */
const parse = (value: string | null | undefined): RoadStyle | null =>
  (value === 'map' || value === 'map2d' ? value : null);

/** Read once per area, then answered from here. */
const known = new Map<string, RoadStyle | null>();

/**
 * The remembered style, AT ONCE where the device allows it.
 *
 * A browser's storage answers synchronously, so the map can open on the
 * satellite photograph straight away instead of starting the 3D island and
 * throwing it away a moment later. A phone's keychain cannot answer now; it
 * says null here and `loadRoadStyle` brings the answer.
 */
export function rememberedRoadStyle(area: string): RoadStyle | null {
  if (known.has(area)) return known.get(area) ?? null;
  try {
    if (typeof localStorage === 'undefined') return null;
    const style = parse(localStorage.getItem(slotFor(area)));
    known.set(area, style);
    return style;
  } catch {
    return null;
  }
}

/** The remembered style, wherever it is kept. */
export async function loadRoadStyle(area: string): Promise<RoadStyle | null> {
  if (known.has(area)) return known.get(area) ?? null;
  const style = parse(await readSlot(slotFor(area)));
  known.set(area, style);
  return style;
}

/** Keep this road map for next time, or forget it with null. */
export function rememberRoadStyle(area: string, style: RoadStyle | null): void {
  known.set(area, style);
  // An empty slot reads back as no style; the keychain has no "remove" here.
  void writeSlot(slotFor(area), style ?? '');
}

export function __forgetMapStylesForTests(): void {
  known.clear();
}
