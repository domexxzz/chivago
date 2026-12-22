/**
 * THE LAST FEW THINGS SOMEBODY SEARCHED FOR, KEPT ON THEIR OWN DEVICE.
 *
 * Nothing here is sent anywhere. The list lives in the same per-device slot
 * the app already uses for small choices (`state/slot.ts`: the keychain on a
 * phone, localStorage in a browser), and the server is never told what was
 * typed into the search box. That is not a performance decision - a search
 * history is a record of where a person was thinking of going, and this app
 * has no business holding one centrally.
 *
 * TEXT, NOT RESULTS. The entry is the QUERY, not the place it found. A place
 * can be renamed, closed, or dropped from the area between one visit and the
 * next, so a remembered result can go stale in a way that is invisible until
 * it is tapped. A remembered query is simply run again, against whatever the
 * app knows today.
 *
 * Per area, because "pier" means a different pier on a different island and a
 * history that mixes them is a history nobody reads twice.
 */

import { readSlot, writeSlot } from '../../state/slot.ts';
import { normalise } from './search.ts';

/**
 * How many are kept.
 *
 * Six. The list is offered under an open search box, above the map, and the
 * point of it is to save typing on the two or three places somebody keeps
 * coming back to - not to be an archive. Anything past the sixth is faster to
 * retype than to find.
 */
export const MAX_REMEMBERED = 6;

/** One slot per area, so two islands' histories never mix. */
const slotFor = (areaKey: string) => `chivago.map.search.${areaKey}`;

/**
 * Parsed defensively: this is device storage, and a value that got corrupted,
 * truncated, or written by an older version must leave the search box working
 * rather than throw on the first keystroke.
 */
const parse = (raw: string | null): string[] => {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).slice(0, MAX_REMEMBERED);
  } catch {
    return [];
  }
};

export async function readSearchHistory(areaKey: string): Promise<string[]> {
  return parse(await readSlot(slotFor(areaKey)));
}

/**
 * Put a query at the top, and return the new list.
 *
 * The de-duplication compares NORMALISED text while storing what was actually
 * typed, so searching "Tham Phang" after "tham phang" moves the one entry up
 * instead of making a second one - and the entry keeps the capitals the
 * person used most recently.
 *
 * Returns the list rather than only writing it, so a caller can show the
 * change at once without waiting for the device to confirm the write.
 */
export async function rememberSearch(areaKey: string, query: string): Promise<string[]> {
  const text = query.trim();
  if (!text) return readSearchHistory(areaKey);
  const key = normalise(text);
  const kept = (await readSearchHistory(areaKey)).filter((old) => normalise(old) !== key);
  const next = [text, ...kept].slice(0, MAX_REMEMBERED);
  await writeSlot(slotFor(areaKey), JSON.stringify(next));
  return next;
}

/** Forget everything searched for in one area. Offered in the UI, not only here. */
export async function clearSearchHistory(areaKey: string): Promise<string[]> {
  await writeSlot(slotFor(areaKey), '[]');
  return [];
}
