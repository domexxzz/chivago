import type { ImageSourcePropType } from 'react-native';

import secretRecipeLogo from '../../assets/game-secret-recipe-logo.png';
import trashHeroLogo from '../../assets/trash-hero-logo.webp';
import trueFrameLogo from '../../assets/game-true-frame-logo.png';
import type { MiniGameKey } from '../games/index.ts';

/**
 * Each mini-game's own picture, wherever the game is named.
 *
 * Every card once showed the waste game's badge because one `source` was
 * hardcoded, and after the cards were fixed the frame around an open game
 * still did. A complete `Record`, so a new game without a picture does not
 * compile rather than quietly wearing somebody else's.
 */
export const GAME_ICON: Record<MiniGameKey, ImageSourcePropType> = {
  'waste-sort': trashHeroLogo,
  'chef-shop': secretRecipeLogo,
  'true-frame': trueFrameLogo,
};
