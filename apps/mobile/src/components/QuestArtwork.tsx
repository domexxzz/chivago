import type { ImageSourcePropType } from 'react-native';
import type { Quest } from '@chivago/core';

import beachCleanup from '../../assets/mission-beach-cleanup-v1.webp';
import community from '../../assets/mission-community-v1.webp';
import coral from '../../assets/mission-coral-v1.webp';
import sichangExplorer from '../../assets/quest-sichang-explorer.webp';
import sichangSecretRecipe from '../../assets/quest-sichang-secret-recipe.webp';
import sichangTrashHero from '../../assets/quest-sichang-trash-hero.webp';
import sichangLocalTreasure from '../../assets/quest-sichang-local-treasure.webp';
import sichangGreenJourney from '../../assets/quest-sichang-green-journey.webp';
import sichangOwnCup from '../../assets/quest-sichang-own-cup.webp';
import sichangWalkPalace from '../../assets/quest-sichang-walk-palace.webp';

/**
 * The island's five activities, under both codes they have been issued.
 *
 * SC and SG are the same five briefs renumbered - explorer, recipe, trash
 * hero, treasure, green journey - and the pilot database is still serving the
 * SC set while the SG set waits for an operator to open the area. Keying only
 * the new codes put all five of the live quests on the generic community
 * image, so the demo island showed one picture five times. Both map to the
 * same artwork, which is the truth: it is the same activity either way.
 *
 * SC-06 AND SC-07 ARE DELIBERATELY NOT HERE. They are the island's two glass
 * hand-over samples (`seed.ts`), not a sixth and seventh numbering of these
 * five, and no photograph in this bundle shows sorted glass being weighed at
 * a gate. They fall through to the community image, which claims nothing
 * about a place or a measured result, and that stays the right answer until
 * there is a picture of the thing itself.
 */
const SICHANG_ARTWORK: Record<string, ImageSourcePropType> = {
  'SG-01': sichangExplorer,
  'SG-02': sichangSecretRecipe,
  'SG-03': sichangTrashHero,
  'SG-04': sichangLocalTreasure,
  'SG-05': sichangGreenJourney,
  'SC-01': sichangExplorer,
  'SC-02': sichangSecretRecipe,
  'SC-03': sichangTrashHero,
  'SC-04': sichangLocalTreasure,
  'SC-05': sichangGreenJourney,
};

/** The two everyday ones: rendered scenes in an ordinary picture shape, not banners. */
const SICHANG_SCENES: Record<string, ImageSourcePropType> = {
  'SG-12': sichangOwnCup,
  'SG-13': sichangWalkPalace,
};

/** Whether this quest's picture is one of the island's wide drawn banners rather than an ordinary picture. */
export const isIslandBanner = (quest: Pick<Quest, 'code'>): boolean => quest.code.toUpperCase() in SICHANG_ARTWORK;

/**
 * Stable artwork assignment for a quest.
 *
 * It keys off the server-owned quest code rather than array order, so a new
 * filter, area, or API sort cannot silently put the coral photograph on a
 * beach-cleanup record. Unknown families fall back to the community image;
 * it makes no claim about a measured result, reward, place, or participant.
 */
export function questArtworkSource(quest: Pick<Quest, 'code'>): ImageSourcePropType {
  const sichang = SICHANG_ARTWORK[quest.code.toUpperCase()];
  if (sichang) return sichang;
  const scene = SICHANG_SCENES[quest.code.toUpperCase()];
  if (scene) return scene;
  const family = quest.code.split('-')[0]?.toUpperCase();
  if (family === 'CR') return coral;
  if (family === 'BC' || family === 'KU' || family === 'RM') return beachCleanup;
  return community;
}

