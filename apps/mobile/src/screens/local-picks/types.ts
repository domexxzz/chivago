/** The shape of one generated Local Picks entry (`sichang-picks.ts`). */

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
