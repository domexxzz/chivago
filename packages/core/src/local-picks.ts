/**
 * Local Picks: the shape of one entry, and what is counted about it.
 *
 * The entries (`sichang-picks.ts`) are generated from the team's survey. They
 * are here, not in the app, because the server has to know them too: it counts
 * taps for a pick, and an open counter must refuse an id nobody wrote down.
 */
import type { Localised } from './types.ts';
import { SICHANG_PICKS } from './sichang-picks.ts';

export type PickCategory = 'food' | 'stay' | 'activity' | 'community' | 'transport';

export interface SichangPick {
  id: string;
  category: PickCategory;
  /** Thai, English, or both: four stays have no Thai name anywhere, and none is invented. */
  // Proper nouns, not translated copy, so two fields rather than a Localised object.
  nameTh?: string;
  nameEn?: string;
  area?: string;
  /** Opening hours, or check-in and check-out for a stay, as the business gives them. */
  hours?: string;
  price?: string;
  about?: string;
  /** The number the business published itself. */
  phone?: string;
  lat?: number;
  lng?: number;
  maps?: string;
  /** The business's own page or site. */
  link?: string;
  /** Only a picture with a known right to publish: the team's own, or a free licence. */
  photo?: PickPhoto;
}

export interface PickPhoto {
  /** Under `/media/`, served from the app's own origin (`photoUri`). */
  url: string;
  /** Shown under the picture: who took it, and the licence when it is not ours. */
  credit: string;
  source?: string;
  alt?: string;
}

/** Both languages filled, the missing one from the other: a brand or a Thai name is not translated here. */
export const pickName = (pick: SichangPick): Localised => ({
  en: pick.nameEn ?? pick.nameTh ?? '',
  th: pick.nameTh ?? pick.nameEn ?? '',
  // A business keeps its own name in Chinese too: the one on its sign, in Latin letters where it has one.
  zh: pick.nameEn ?? pick.nameTh ?? '',
});

/**
 * The three things a list entry can be told about. There is no "view": all the
 * entries are on one scrolling list, and drawing a card is not somebody
 * opening it.
 *
 * `page` is the business's own page or booking site, which a shop profile does
 * not have a button for - so it is its own kind and not folded into `line`.
 */
export const LOCAL_PICK_TAP_KINDS = ['phone', 'route', 'page'] as const;
export type LocalPickTapKind = (typeof LOCAL_PICK_TAP_KINDS)[number];
export type LocalPickTaps = Record<LocalPickTapKind, number>;

/** The two cards the screen draws itself, above the surveyed list. */
export const KONIIX_PICK_ID = 'koniix-garden-cottage';
export const SINRANI_PICK_ID = 'sinrani-badminton';

const PICK_NAMES: ReadonlyMap<string, string> = new Map([
  [KONIIX_PICK_ID, 'Koniix Garden Cottage'],
  [SINRANI_PICK_ID, 'Sinrani Badminton'],
  ...SICHANG_PICKS.map((pick) => [pick.id, pick.nameTh ?? pick.nameEn ?? pick.id] as const),
]);

/** The name on the business's sign, or null for an id that is not a Local Pick. */
export const localPickName = (id: string): string | null => PICK_NAMES.get(id) ?? null;

export const localPickIds = (): string[] => [...PICK_NAMES.keys()];
