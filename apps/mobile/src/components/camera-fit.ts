/**
 * Fitting the first view of an area to every place on it.
 *
 * The island view (`heroPose`) is zoomed so the island crosses the frame.
 * That is the right picture of Samui, and on a 390px phone it also put one
 * of its five places off the left edge and two under the zoom and locate
 * buttons. A place you cannot see on the map is a place the map does not
 * tell you about, so the view gives way - by as little as it can.
 *
 * KEPT WHEN IT WORKS. If every pin already lands in the clear part of the
 * frame the island view is returned untouched. Otherwise it slides, and
 * zooms out only when sliding is not enough. It never zooms in past the
 * island view and never changes the tilt or the turn, which are the island's.
 *
 * MEASURED, NOT MODELLED. At this pitch the projection is a perspective one
 * and a closed form would be wrong at the edges, so this asks the camera
 * where each place lands, corrects, and asks again. A few rounds settle it.
 */

import type { Pose } from './terrain-style.ts';

/** A rectangle in the map's own pixels, or margins in from each edge. */
export interface ScreenBox { left: number; top: number; right: number; bottom: number }

/** What the fit needs from a map. MapLibre's `Map` has all of it. */
export interface FitCamera {
  jumpTo(pose: Pose): void;
  project(lngLat: [number, number]): { x: number; y: number };
  unproject(point: [number, number]): { lng: number; lat: number };
  size(): { width: number; height: number };
}

/**
 * How far a place pin reaches from its point, which is the tip of its tail:
 * 51px up, 23px either side, and the score badge 9px past the right edge
 * and 5px over the top.
 */
export const PIN_BOX = { above: 56, left: 23, right: 32 } as const;

/** How many rounds of measure-and-correct; it settles in two or three. */
const ROUNDS = 6;
/** Close enough: under a pixel off, or a hundredth of a zoom level. */
const SETTLED_PX = 1;
const SETTLED_ZOOM = 0.01;

/** Where each place's pin lands at the camera's current pose. */
export function pinBoxes(cam: FitCamera, places: readonly { lng: number; lat: number }[]): ScreenBox[] {
  return places.map(({ lng, lat }) => {
    const { x, y } = cam.project([lng, lat]);
    return { left: x - PIN_BOX.left, right: x + PIN_BOX.right, top: y - PIN_BOX.above, bottom: y };
  });
}

/** How far a span must move to sit inside [lo, hi]; zero if it already does. */
const nudge = (from: number, to: number, lo: number, hi: number) => {
  if (from < lo) return lo - from;
  if (to > hi) return hi - to;
  return 0;
};

/**
 * The island view, moved the least it takes for every place to be in the
 * clear area. `clear` is margins in from each edge of the map. The camera is
 * left at the returned pose; put it back if that is not where it belongs.
 */
export function fitPoseToPlaces(
  cam: FitCamera,
  hero: Pose,
  places: readonly { lng: number; lat: number }[],
  clear: ScreenBox,
  {
    maxZoomOut = 1.5,
    turns = [],
  }: {
    /** The furthest out it may go from the island view, in zoom levels. */
    maxZoomOut?: number;
    /**
     * Turns the camera will make on its own from this pose, in degrees - the
     * idle drift. Every pin has to stay in view at each of them as well.
     */
    turns?: readonly number[];
  } = {},
): Pose {
  if (places.length === 0) return hero;
  const { width, height } = cam.size();
  const area = { left: clear.left, top: clear.top, right: width - clear.right, bottom: height - clear.bottom };
  if (area.right <= area.left || area.bottom <= area.top) return hero;
  const floor = hero.zoom - maxZoomOut;

  let pose = hero;
  for (let round = 0; round < ROUNDS; round += 1) {
    const boxes = [0, ...turns].flatMap((turn) => {
      cam.jumpTo({ ...pose, bearing: pose.bearing + turn });
      return pinBoxes(cam, places);
    });
    cam.jumpTo(pose);
    const span = {
      left: Math.min(...boxes.map((b) => b.left)), right: Math.max(...boxes.map((b) => b.right)),
      top: Math.min(...boxes.map((b) => b.top)), bottom: Math.max(...boxes.map((b) => b.bottom)),
    };
    const tooBig = Math.max(
      (span.right - span.left) / (area.right - area.left),
      (span.bottom - span.top) / (area.bottom - area.top),
    );
    const zoom = tooBig > 1 ? Math.max(floor, pose.zoom - Math.log2(tooBig)) : pose.zoom;
    if (zoom < pose.zoom - SETTLED_ZOOM) {
      pose = { ...pose, zoom };
      continue;
    }
    // Fits at this zoom (or as near as the floor allows): slide it in. When
    // it is still too big, centre it rather than pin one edge to the frame.
    const dx = tooBig > 1
      ? (area.left + area.right) / 2 - (span.left + span.right) / 2
      : nudge(span.left, span.right, area.left, area.right);
    const dy = tooBig > 1
      ? (area.top + area.bottom) / 2 - (span.top + span.bottom) / 2
      : nudge(span.top, span.bottom, area.top, area.bottom);
    if (Math.abs(dx) < SETTLED_PX && Math.abs(dy) < SETTLED_PX) break;
    // The pins move by (dx, dy) when the point at the middle of the frame
    // moves by the opposite: look at the point that far the other way.
    const middle = cam.project(pose.center);
    const look = cam.unproject([middle.x - dx, middle.y - dy]);
    pose = { ...pose, center: [look.lng, look.lat] };
  }
  return pose;
}
