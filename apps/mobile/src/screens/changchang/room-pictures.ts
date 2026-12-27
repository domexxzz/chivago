/**
 * Every picture the room is made of. `scripts/changchang-room/` makes them, and the version is in the name
 * because a phone keeps a picture for an hour: a new room under an old name would be half of each.
 */

import type { KeepsakeKind } from '@chivago/core';

export const ROOM_PICTURES = {
  sea: '/media/room/sea-v1.webp',
  shell: '/media/room/shell-v1.webp',
  cushion: '/media/room/cushion-v1.webp',
  near: '/media/room/near-v1.webp',
  front: '/media/room/front-v1.webp',
  nest: '/media/room/nest-v1.webp',
  egg: '/media/room/egg-v1.webp',
  rim: '/media/room/rim-v1.webp',
  /** Not looked at: how much of the wall's light is sun, the sun through the leaves, and the room as ChangChang sees it. */
  sunlit: '/media/room/sunlit-v1.webp',
  dapple: '/media/room/dapple-v1.webp',
  around: '/media/room/around-v1.webp',
} as const;

export const KEEPSAKE_PICTURES: Readonly<Record<KeepsakeKind, string>> = Object.freeze({
  postcard: '/media/room/keepsake-postcard-v1.webp',
  stamp: '/media/room/keepsake-stamp-v1.webp',
  shoes: '/media/room/keepsake-shoes-v1.webp',
  plant: '/media/room/keepsake-plant-v1.webp',
  palace: '/media/room/keepsake-palace-v1.webp',
  plate: '/media/room/keepsake-plate-v1.webp',
  ticket: '/media/room/keepsake-ticket-v1.webp',
  bottle: '/media/room/keepsake-bottle-v1.webp',
});
