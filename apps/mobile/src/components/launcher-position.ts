export interface LauncherPoint { x: number; y: number }

/** From the bottom of the window up to the top of the launcher at the lowest it may sit. A wide screen rests it there. */
export const LAUNCHER_FLOOR = 142;

/** Keep the AssistiveTouch-style launcher inside the visible safe frame. */
export function constrainLauncherPoint(point: LauncherPoint, width: number, height: number): LauncherPoint {
  return {
    x: Math.max(8, Math.min(Math.max(8, width - 78), point.x)),
    y: Math.max(48, Math.min(Math.max(48, height - LAUNCHER_FLOOR), point.y)),
  };
}

/** Snap to the nearest screen edge while preserving the user's vertical choice. */
export function snapLauncherPoint(point: LauncherPoint, width: number, height: number): LauncherPoint {
  const safe = constrainLauncherPoint(point, width, height);
  return { x: safe.x + 35 < width / 2 ? 8 : Math.max(8, width - 78), y: safe.y };
}

/** How wide the launcher is drawn. */
export const LAUNCHER_WIDTH = 70;

/**
 * How much of the launcher shows while it rests against the edge of a phone.
 *
 * Enough of the mascot to be found and tapped, under half of it, so that what
 * it covers is the outer edge of a card rather than the card's text.
 */
export const DOCK_PEEK = 34;

/**
 * Where the launcher is drawn while it rests against the edge: the same
 * height, pushed out past the side it was snapped to until DOCK_PEEK shows.
 * `point` is where it sits when it is out, so the side is the one it was
 * snapped or dragged to, not a guess from where it happens to be drawn.
 */
export function dockedLauncherPoint(point: LauncherPoint, width: number): LauncherPoint {
  const onLeft = point.x + LAUNCHER_WIDTH / 2 < width / 2;
  return { x: onLeft ? DOCK_PEEK - LAUNCHER_WIDTH : width - DOCK_PEEK, y: point.y };
}

/** A band of the window, top to bottom, that a screen asks the launcher not to rest on. */
export interface KeepClear { top: number; bottom: number }

const LAUNCHER_HEIGHT = 78;
const CLEARANCE = 8;

/**
 * Where the launcher rests: where the traveller left it, else its usual spot,
 * else the nearest spot above or below a band it was asked to keep clear.
 *
 * The usual spot is a fixed distance up from the bottom of the window, where
 * a thumb is. Content is laid out from the TOP, so on a taller screen the
 * same spot lands lower on the page, and Home's door row is what it lands on.
 * Moving the number again would only move the problem to another screen
 * height, which is what happened the last two times. So a screen names the
 * band it needs left alone, and the launcher works around it.
 *
 * It never overrides a place the traveller dragged it to, and when no clear
 * spot fits on screen it stays where it always rests rather than going
 * somewhere stranger.
 */
export function restingLauncherPoint(
  width: number,
  height: number,
  { wide = false, keepClear = [], saved = null }: {
    wide?: boolean;
    keepClear?: readonly KeepClear[];
    saved?: LauncherPoint | null;
  } = {},
): LauncherPoint {
  if (saved) return constrainLauncherPoint(saved, width, height);
  const usual = constrainLauncherPoint({ x: width - 86, y: height - (wide ? 110 : 206) }, width, height);
  const lands = (y: number) => keepClear.some((band) => y < band.bottom + CLEARANCE && y + LAUNCHER_HEIGHT > band.top - CLEARANCE);
  if (!lands(usual.y)) return usual;
  const { y: lowest } = constrainLauncherPoint({ x: 0, y: Number.POSITIVE_INFINITY }, width, height);
  const { y: highest } = constrainLauncherPoint({ x: 0, y: Number.NEGATIVE_INFINITY }, width, height);
  const clear = keepClear
    .flatMap((band) => [band.top - CLEARANCE - LAUNCHER_HEIGHT, band.bottom + CLEARANCE])
    .filter((y) => y >= highest && y <= lowest && !lands(y))
    .sort((a, b) => Math.abs(a - usual.y) - Math.abs(b - usual.y) || b - a);
  return clear.length > 0 ? { x: usual.x, y: clear[0]! } : usual;
}
