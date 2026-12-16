/** Which part of the camera's picture is shown, and where the pieces of a collage go. */

export interface Box { x: number; y: number; w: number; h: number }

/**
 * The middle of the source that fills the output, as fractions of the source.
 * `zoom` goes in further from there: 2 shows half as much.
 */
export function coverCrop(source: { w: number; h: number }, out: { w: number; h: number }, zoom = 1): Box {
  const scale = Math.max(out.w / source.w, out.h / source.h) * Math.max(1, zoom);
  const w = out.w / scale / source.w;
  const h = out.h / scale / source.h;
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

/** Upright, as a phone is held. The clip is sent at this size; a photo has more to show. */
export const CLIP_SIZE = { w: 720, h: 1280 };
export const PHOTO_SIZE = { w: 1080, h: 1920 };

export type LayoutKey = 'one' | 'rows' | 'columns' | 'three' | 'four';

const grid = (columns: number, rows: number): Box[] => Array.from({ length: columns * rows }, (_, i) => ({
  x: (i % columns) / columns, y: Math.floor(i / columns) / rows, w: 1 / columns, h: 1 / rows,
}));

/** Where each shot of a collage goes, as fractions of the picture, in the order they are taken. */
export const LAYOUTS: Record<LayoutKey, readonly Box[]> = {
  one: grid(1, 1),
  rows: grid(1, 2),
  columns: grid(2, 1),
  three: grid(1, 3),
  four: grid(2, 2),
};
export const LAYOUT_KEYS = Object.keys(LAYOUTS) as LayoutKey[];

/** A cell in whole pixels, with no seam between it and the next. */
export function cellPixels(cell: Box, size: { w: number; h: number }): Box {
  const x = Math.round(cell.x * size.w);
  const y = Math.round(cell.y * size.h);
  return { x, y, w: Math.round((cell.x + cell.w) * size.w) - x, h: Math.round((cell.y + cell.h) * size.h) - y };
}

/** Points of height for the rows above and below the picture. */
export const ROWS = { top: 56, wheel: 104, foot: 56 } as const;
/** No more of the picture than this is cut off to fill the screen: past it, somebody's head is in the clip and not on the screen. */
const SHOWN = 0.8;
const UPRIGHT = CLIP_SIZE.w / CLIP_SIZE.h;
/** Wider than this is not a phone held upright, and the picture is shown whole. */
const PHONE_W = 600;

export interface PagePlan {
  /** Where the picture's window is on the page. */
  stage: Box;
  /** Where the whole picture is, measured from that window. It may stick out of it. */
  picture: Box;
  /** A short page: the rows lie over the picture and not above and below it. */
  over: boolean;
}

export function planPage(page: { w: number; h: number }): PagePlan {
  const left = page.h - ROWS.top - ROWS.wheel - ROWS.foot;
  // Room for rows of their own only if what is left still fills the width.
  const over = left * UPRIGHT < Math.min(page.w, PHONE_W) * SHOWN;
  const h = Math.max(1, over ? page.h - ROWS.foot : left);
  const w = page.w < PHONE_W ? Math.min(page.w, (h * UPRIGHT) / SHOWN) : Math.min(page.w, h * UPRIGHT);
  const whole = { w: Math.max(w, h * UPRIGHT), h: Math.max(h, w / UPRIGHT) };
  return {
    stage: { x: (page.w - w) / 2, y: over ? 0 : ROWS.top, w, h },
    picture: { x: (w - whole.w) / 2, y: (h - whole.h) / 2, ...whole },
    over,
  };
}
