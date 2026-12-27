/**
 * What the navigator says to the drawn island, and what it may say back.
 *
 * `NavigateScreen` speaks one language to whichever map is under it: the
 * commands of `navigation-bridge.ts`, in degrees and web-map zooms. The island
 * is drawn in metres and seen by a camera at a distance, so this is the one
 * place where the first becomes the second. Pure data both ways, which is what
 * lets a test check it without a browser.
 */

import { KOH_SICHANG_ROADS, areaByKey, type RoadKind } from '@chivago/core';

import { ACCURACY_RING_FROM_M } from './navigation-layers.ts';
import type { MapCommand } from './navigation-bridge.ts';
import { fromIsland, toIsland } from './island-metres.ts';

type Metres = [number, number];
type Padding = { top: number; bottom: number; left: number; right: number };

export interface IslandMark { kind: string; x: number; z: number }

export type IslandCommand =
  | { type: 'route'; ahead: Metres[]; behind: Metres[]; marks: IslandMark[] }
  /** `ring` is how unsure the phone is, in metres; 0 when it is sure enough not to say. */
  | { type: 'me'; x: number; z: number; bearing: number; ring: number }
  /** `perPx` is metres of ground to one pixel; `tilt` is the camera's height above the horizon, in degrees. */
  | { type: 'camera'; x: number; z: number; bearing: number; perPx: number; tilt: number; ms: number; padding: Padding }
  | { type: 'fit'; corners: Metres[]; padding: Padding }
  | { type: 'zoom'; by: number }
  | { type: 'clear' };

export type IslandEvent =
  | { type: 'ready' }
  | { type: 'moved' }
  | { type: 'press'; lng: number; lat: number }
  | { type: 'error'; why: string };

/** The size of the earth at the equator over one web-map tile of 512 pixels. */
const METRES_PER_PIXEL_AT_ZOOM_0 = 40_075_016.686 / 512;

/** How much ground one pixel covers on a web map at this zoom: the scale the screen thinks in. */
export const metresPerPixel = (zoom: number, lat: number): number =>
  (METRES_PER_PIXEL_AT_ZOOM_0 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;

/**
 * On the island the following camera stands a third further back. There are
 * hills and roofs to see over there, and the ground is a photograph: this near
 * it is still a place, and any nearer it starts to be dots.
 */
const STEP_BACK = 1.35;

const lineOnIsland = (island: string, line: readonly (readonly [number, number])[]): Metres[] =>
  line.flatMap(([lng, lat]) => {
    const at = toIsland(island, lng, lat);
    return at ? [at] : [];
  });

type Box = { west: number; south: number; east: number; north: number };

/** The rectangle the island is drawn in, or null for an island nobody has framed. */
function frameOf(island: string): Box | null {
  const box = areaByKey(island as Parameters<typeof areaByKey>[0])?.bbox;
  return box ? { west: box.minLng, south: box.minLat, east: box.maxLng, north: box.maxLat } : null;
}
const isInside = (frame: Box, lng: number, lat: number): boolean =>
  lng >= frame.west && lng <= frame.east && lat >= frame.south && lat <= frame.north;
const cornersOfBox = (island: string, b: Box): Metres[] =>
  lineOnIsland(island, [[b.west, b.south], [b.east, b.south], [b.east, b.north], [b.west, b.north]]);

/**
 * What to show when the whole way is asked for.
 *
 * Somebody planning from the mainland, or from Bangkok, has one end of their
 * way where there is no island to draw. Framing both ends would show a dot in
 * an empty sea, so then it is the island that is framed, with where they are
 * going on it and the line coming in from the side they will arrive by.
 */
function cornersOf(island: string, bounds: [[number, number], [number, number]]): Metres[] {
  const [[west, south], [east, north]] = bounds;
  const frame = frameOf(island);
  const fits = !frame || (isInside(frame, west, south) && isInside(frame, east, north));
  return cornersOfBox(island, fits ? { west, south, east, north } : frame);
}

interface LooseFeature { properties?: { kind?: unknown } | null; geometry?: { coordinates?: unknown } | null }

/** The junctions and the two ends, out of the collection the screen draws them from. */
function marksOf(island: string, points: unknown): IslandMark[] {
  const features = (points as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) return [];
  return (features as (LooseFeature | null)[]).flatMap((feature) => {
    const at = feature?.geometry?.coordinates;
    const kind = feature?.properties?.kind;
    if (!Array.isArray(at) || typeof kind !== 'string') return [];
    const [lng, lat] = at as unknown[];
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return [];
    const spot = toIsland(island, lng as number, lat as number);
    return spot ? [{ kind, x: spot[0], z: spot[1] }] : [];
  });
}

/** One instruction from the screen, in the island's own terms. Null for one that has no place on it. */
export function islandCommand(island: string, command: MapCommand): IslandCommand | null {
  switch (command.type) {
    case 'SET_ROUTE':
      return {
        type: 'route',
        ahead: lineOnIsland(island, command.remaining),
        behind: lineOnIsland(island, command.travelled),
        marks: marksOf(island, command.points),
      };
    case 'UPDATE_POSITION': {
      const at = toIsland(island, command.lng, command.lat);
      if (!at) return null;
      const unsure = command.accuracyM !== null && command.accuracyM >= ACCURACY_RING_FROM_M;
      return { type: 'me', x: at[0], z: at[1], bearing: command.bearing, ring: unsure ? command.accuracyM! : 0 };
    }
    case 'CAMERA': {
      /*
        On the ferry, or still on the mainland. There is nothing drawn under
        them to be followed over, so they are shown where they are going, and
        followed from the pier on.
      */
      const frame = frameOf(island);
      if (frame && !isInside(frame, command.centre[0], command.centre[1])) {
        return { type: 'fit', corners: cornersOfBox(island, frame), padding: command.padding };
      }
      const at = toIsland(island, command.centre[0], command.centre[1]);
      if (!at) return null;
      return {
        type: 'camera', x: at[0], z: at[1], bearing: command.bearing,
        perPx: metresPerPixel(command.zoom, command.centre[1]) * STEP_BACK,
        tilt: 90 - command.pitch, ms: command.duration, padding: command.padding,
      };
    }
    case 'FIT':
      return { type: 'fit', corners: cornersOf(island, command.bounds), padding: command.padding };
    case 'ZOOM':
      return { type: 'zoom', by: command.delta };
    case 'CLEAR_ROUTE':
      return { type: 'clear' };
  }
}

/** What the page said, or null for anything it would not say. */
export function readIslandEvent(island: string, raw: string): IslandEvent | null {
  let body: { type?: unknown; x?: unknown; z?: unknown; why?: unknown } | null;
  try { body = JSON.parse(raw) as typeof body; } catch { return null; }
  switch (body?.type) {
    case 'ready': return { type: 'ready' };
    case 'moved': return { type: 'moved' };
    case 'error': return { type: 'error', why: typeof body.why === 'string' ? body.why.slice(0, 200) : 'unknown' };
    case 'press': {
      if (!Number.isFinite(body.x) || !Number.isFinite(body.z)) return null;
      const at = fromIsland(island, body.x as number, body.z as number);
      return at && { type: 'press', ...at };
    }
    default: return null;
  }
}

/** Half a road's drawn width, in metres. */
const HALF_WIDTH_M: Record<RoadKind, number> = { road: 2.6, lane: 1.9, track: 1.5, path: 1.1, steps: 1.1 };

const toDecimetre = (n: number) => Math.round(n * 10) / 10;

/**
 * Every road on the island, for drawing at walking distance.
 *
 * The ground is a photograph with 1.7 m to a dot. From above that is a road;
 * from where a walker's map looks it is a smear, and the road is the one thing
 * they are looking at. So up close the roads are drawn as lines, from the same
 * graph the route was worked out on.
 */
export const islandRoads = (island: string): { half: number; line: Metres[] }[] => (island !== KOH_SICHANG_ROADS.area ? []
  : KOH_SICHANG_ROADS.edges.map((edge) => ({
    half: HALF_WIDTH_M[edge.kind],
    line: lineOnIsland(island, edge.line).map(([x, z]): Metres => [toDecimetre(x), toDecimetre(z)]),
  })));
