/**
 * The looks that can be put on the camera's picture, as numbers for the
 * painter (`painter.ts`). No faces are found and nothing leaves the phone:
 * every one of these is arithmetic on colours and positions.
 */

import type { Bilingual } from '@chivago/core';

export type Warp = 'none' | 'mirror' | 'ripple' | 'four' | 'lens';
/** The painter's own number for each. */
export const WARP_NUMBER: Record<Warp, number> = { none: 0, mirror: 1, ripple: 2, four: 3, lens: 4 };

export interface Look {
  /** What each colour is multiplied by: red, green, blue. */
  gain: readonly [number, number, number];
  /** 1 leaves colour alone, 0 is black and white. */
  saturation: number;
  contrast: number;
  /** Added to everything: how far black is from black. */
  lift: number;
  /** How dark the corners go, from 0 to 1. */
  vignette: number;
  grain: number;
  warp: Warp;
}

export const PLAIN: Look = { gain: [1, 1, 1], saturation: 1, contrast: 1, lift: 0, vignette: 0, grain: 0, warp: 'none' };

export interface Effect { key: string; label: Bilingual; look: Look }

const effect = (key: string, en: string, th: string, zh: string, look: Partial<Look>): Effect =>
  ({ key, label: { en, th, zh }, look: { ...PLAIN, ...look } });

/** The first is none at all. The wheel goes round, so the last stands next to it. */
export const EFFECTS: readonly Effect[] = [
  effect('none', 'No effect', 'ไม่ใส่เอฟเฟกต์', '无特效', {}),
  effect('bright', 'Bright day', 'ฟ้าใส', '晴天', { saturation: 1.3, contrast: 1.08, lift: 0.02 }),
  effect('sea', 'Clear sea', 'น้ำใส', '清澈海水', { gain: [0.9, 1.04, 1.12], saturation: 1.22, contrast: 1.05 }),
  effect('sunset', 'Evening sun', 'แดดเย็น', '夕阳', { gain: [1.14, 1.0, 0.82], saturation: 1.12, lift: 0.02, vignette: 0.2 }),
  effect('film', 'Old film', 'ฟิล์มเก่า', '旧胶片', { gain: [1.06, 1.0, 0.9], saturation: 0.72, contrast: 0.9, lift: 0.05, vignette: 0.45, grain: 0.1 }),
  effect('mono', 'Black and white', 'ขาวดำ', '黑白', { saturation: 0, contrast: 1.18, vignette: 0.25 }),
  effect('mirror', 'Mirror', 'กระจก', '镜像', { warp: 'mirror' }),
  effect('ripple', 'Under water', 'ใต้น้ำ', '水下', { gain: [0.8, 1.02, 1.14], saturation: 1.1, warp: 'ripple' }),
  effect('four', 'Four at once', 'สี่จอ', '四屏', { warp: 'four' }),
  effect('lens', 'Fisheye', 'ตาปลา', '鱼眼', { contrast: 1.05, vignette: 0.4, warp: 'lens' }),
];

/** The effect this many places along the wheel, whichever way and however far. */
export const effectAt = (index: number): Effect => EFFECTS[((index % EFFECTS.length) + EFFECTS.length) % EFFECTS.length]!;

/** How much the skin is softened. The last is still a face, not a mask. */
export const SOFTNESS = [0, 0.5, 0.9] as const;
export type Softness = (typeof SOFTNESS)[number];
