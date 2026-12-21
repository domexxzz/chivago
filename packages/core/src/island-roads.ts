/**
 * THE ISLAND'S ROADS, AS A GRAPH THE PHONE CAN ROUTE ON BY ITSELF.
 *
 * Ko Sichang has about 170 roads and paths in OpenStreetMap. That is small
 * enough to ship inside the app and route on the phone, which buys three
 * things the remote router (`routing.ts`, a free community Valhalla server)
 * cannot give:
 *
 *   - it works with no signal, which on the far side of the island is often;
 *   - it does not depend on a server nobody here runs or pays for;
 *   - the route can be CHOSEN FOR SAFETY - around a lonely stretch at night,
 *     away from a hairpin on a samlor - because the facts below are ours.
 *
 * This file is the BUILD side: pure functions that turn OSM ways, building
 * outlines and places into edges carrying those facts. `scripts/island-roads.mjs`
 * runs them once and writes `koh-sichang-roads.ts`; `island-router.ts` reads
 * the result on the phone.
 *
 * WHAT IS MEASURED AND WHAT IS ONLY ESTIMATED, kept apart on purpose:
 *
 *   - bends come from the road's own shape, which is as good as OSM's;
 *   - the steepest grade comes from SRTM elevation at ~19 m a sample, which
 *     is a surface model (trees and roofs included) - an ESTIMATE, and said
 *     to be one wherever it is shown;
 *   - a quiet stretch is one with no building or place nearby - an ESTIMATE
 *     of "lonely", not a survey of who is there at night;
 *   - street lights, signposts and one-way streets are NOT in OSM for this
 *     island (checked 22 Dec 2026: no `lit`, no signs, no `oneway` on any of
 *     its ways). They stay absent here until someone walks the island and
 *     records them, and absent is shown as "not surveyed", never as "no".
 */

import { metresBetween } from './presence.ts';
import { bearingDegrees } from './wayfinding.ts';
import { angleDelta } from './navigation-progress.ts';

export type RoadKind = 'road' | 'lane' | 'track' | 'path' | 'steps';

/** What a rider may use. Paths and steps are for feet. */
export const RIDE_KINDS: readonly RoadKind[] = ['road', 'lane', 'track'];

const KINDS: Record<string, RoadKind> = {
  primary: 'road', secondary: 'road', tertiary: 'road', unclassified: 'road', residential: 'road',
  primary_link: 'road', secondary_link: 'road', tertiary_link: 'road', road: 'road',
  living_street: 'lane', service: 'lane',
  track: 'track',
  path: 'path', footway: 'path', pedestrian: 'path', cycleway: 'path', bridleway: 'path', corridor: 'path',
  steps: 'steps',
};

/** The kind of way an OSM `highway` value is, or null for one nobody travels on (proposed, construction...). */
export const kindOf = (highway: string | undefined): RoadKind | null =>
  (highway ? KINDS[highway] ?? null : null);

export interface Bend {
  /** Metres from the edge's first point to the middle of the bend. */
  along: number;
  /** How far the road turns through the bend, in degrees. */
  turnDeg: number;
  /** A rough radius: the bend's length over its angle. */
  radiusM: number;
  /** Tight enough to slow right down for: a hairpin or a blind right angle. */
  sharp: boolean;
  at: [number, number];
}

export interface QuietStretch {
  /** Metres along the edge, first point = 0. */
  from: number;
  to: number;
}

export interface RoadEdge {
  /** Indices into `RoadGraph.nodes`; the line runs from `a` to `b`. */
  a: number;
  b: number;
  line: [number, number][];
  metres: number;
  kind: RoadKind;
  /** OSM `name` (Thai on this island), or null. Never invented. */
  name: string | null;
  nameEn: string | null;
  /** 1: only a→b. -1: only b→a. 0: both ways, OR NOT KNOWN - this island has no one-way data yet. */
  oneway: 0 | 1 | -1;
  bends: Bend[];
  /** The steepest stretch, in percent, either direction. An ESTIMATE from SRTM; null where there was no elevation. */
  steepestPct: number | null;
  quiet: QuietStretch[];
  /** What somebody recorded walking this road. ABSENT UNTIL SOMEBODY HAS: never guessed. */
  survey?: RoadSurvey;
}

/** One road, as seen on the ground. */
export interface RoadSurvey {
  lit: 'yes' | 'partly' | 'no';
  signs: 'clear' | 'poor' | 'none';
  /** As found on the ground; replaces `oneway` from OSM for routing. */
  oneway: 0 | 1 | -1;
}

export interface RoadGraph {
  area: string;
  /** Where the facts came from, shown in the app's credits. */
  source: string;
  nodes: [number, number][];
  edges: RoadEdge[];
}

export interface OsmWay {
  id: number;
  nodes: number[];
  geometry: { lat: number; lon: number }[];
  tags: Record<string, string>;
}

type Point = { lat: number; lng: number };
const pt = ([lng, lat]: readonly [number, number]): Point => ({ lat, lng });
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Cumulative metres at each point of a line. */
export function alongOf(line: readonly (readonly [number, number])[]): number[] {
  const out = [0];
  for (let i = 1; i < line.length; i += 1) out.push(out[i - 1]! + metresBetween(pt(line[i - 1]!), pt(line[i]!)));
  return out;
}

/* ------------------------------------------------------------- bends -- */

/** A turn this much or more, inside the window below, is a bend worth a word. */
export const BEND_MIN_DEG = 60;
/** How much road one bend may take. Wider than this is a sweep, not a bend. */
export const BEND_WINDOW_M = 45;
/** A hairpin, or a corner tight enough to be blind. */
export const SHARP_DEG = 100;
export const SHARP_RADIUS_M = 20;

/**
 * The bends along a line.
 *
 * Every inside corner of the line turns the road by some angle. A bend is a
 * run of corners turning THE SAME WAY that adds up to `BEND_MIN_DEG` inside
 * `BEND_WINDOW_M` of road - so a hairpin drawn as four short segments is one
 * bend, and a long sweep that turns ninety degrees over three hundred metres
 * is none, because no 45 m of it turns enough to need slowing for.
 *
 * The ends of the line are junctions, and a turn AT a junction is a turn the
 * route makes, announced as a maneuver - not a bend in the road.
 */
export function bendsOf(line: readonly (readonly [number, number])[]): Bend[] {
  if (line.length < 3) return [];
  const along = alongOf(line);
  const turns: { i: number; deg: number }[] = [];
  for (let i = 1; i < line.length - 1; i += 1) {
    const before = bearingDegrees(pt(line[i - 1]!), pt(line[i]!));
    const after = bearingDegrees(pt(line[i]!), pt(line[i + 1]!));
    turns.push({ i, deg: angleDelta(before, after) });
  }
  const bends: Bend[] = [];
  let k = 0;
  while (k < turns.length) {
    const sign = Math.sign(turns[k]!.deg);
    if (sign === 0) { k += 1; continue; }
    // Grow a run of same-signed corners inside the window.
    let end = k;
    let sum = turns[k]!.deg;
    while (end + 1 < turns.length
      && Math.sign(turns[end + 1]!.deg) === sign
      && along[turns[end + 1]!.i]! - along[turns[k]!.i]! <= BEND_WINDOW_M) {
      end += 1;
      sum += turns[end]!.deg;
    }
    const turnDeg = Math.abs(sum);
    if (turnDeg >= BEND_MIN_DEG) {
      const first = turns[k]!.i;
      const last = turns[end]!.i;
      // The arc: from halfway into the segment before to halfway out of the one after.
      const arc = Math.max(1, (along[last]! - along[first]!) + Math.min(BEND_WINDOW_M,
        ((along[first]! - along[first - 1]!) + (along[last + 1]! - along[last]!)) / 4));
      const radiusM = Math.round(arc / ((turnDeg * Math.PI) / 180));
      const mid = Math.round((along[first]! + along[last]!) / 2);
      const middle = turns[Math.floor((k + end) / 2)]!.i;
      bends.push({
        along: mid,
        turnDeg: Math.round(turnDeg),
        radiusM,
        sharp: turnDeg >= SHARP_DEG || radiusM < SHARP_RADIUS_M,
        at: [line[middle]![0], line[middle]![1]],
      });
    }
    k = end + 1;
  }
  return bends;
}

/* ------------------------------------------------------------- slope -- */

const SAMPLE_M = 20;
/** Grade is read over this much road: about three DEM cells, so one cell's error is diluted. */
const GRADE_SPAN_M = 60;
/** The shortest run a grade is ever measured over. */
const SHORT_RUN_M = 30;

/** Points every `step` metres along a line, ends included. */
export function samplesAlong(line: readonly (readonly [number, number])[], step: number): { along: number; p: Point }[] {
  const along = alongOf(line);
  const total = along[along.length - 1] ?? 0;
  const out: { along: number; p: Point }[] = [];
  let seg = 0;
  for (let s = 0; s <= total + 1e-6; s = Math.min(total, s + step)) {
    while (seg < line.length - 2 && along[seg + 1]! < s) seg += 1;
    const len = along[seg + 1]! - along[seg]!;
    const t = len > 0 ? (s - along[seg]!) / len : 0;
    const [lng0, lat0] = line[seg]!; const [lng1, lat1] = line[seg + 1] ?? line[seg]!;
    out.push({ along: s, p: { lng: lng0 + (lng1 - lng0) * t, lat: lat0 + (lat1 - lat0) * t } });
    if (s >= total) break;
  }
  return out;
}

const median3 = (a: number, b: number, c: number) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));

/**
 * The steepest grade anywhere on the line, in percent, rounded.
 *
 * Elevation is sampled every 20 m and passed through a three-point median
 * first: SRTM has single cells that read tens of metres wrong, and a median
 * removes a lone needle where an average would only spread it into a slope.
 * The grade is then the rise over 60 m spans. A road shorter than that -
 * and junctions cut many island roads into short pieces - is judged end to
 * end, over at least `SHORT_RUN_M` so one DEM cell's error cannot read as a
 * cliff. Null when any point has no elevation: unknown, never "flat".
 */
export function steepestGrade(
  line: readonly (readonly [number, number])[],
  elevationAt: (p: Point) => number | null,
): number | null {
  const samples = samplesAlong(line, SAMPLE_M);
  const raw = samples.map((s) => elevationAt(s.p));
  if (raw.some((h) => h === null || !Number.isFinite(h))) return null;
  const h = raw as number[];
  const smooth = h.map((v, i) => (i === 0 || i === h.length - 1 ? v : median3(h[i - 1]!, v, h[i + 1]!)));
  const total = samples[samples.length - 1]?.along ?? 0;
  if (total < GRADE_SPAN_M - 1) {
    const rise = Math.abs(smooth[smooth.length - 1]! - smooth[0]!);
    return Math.round((rise / Math.max(total, SHORT_RUN_M)) * 100);
  }
  let worst = 0;
  for (let i = 0; i < samples.length; i += 1) {
    for (let j = i + 1; j < samples.length; j += 1) {
      const run = samples[j]!.along - samples[i]!.along;
      if (run < GRADE_SPAN_M - 1) continue;
      worst = Math.max(worst, Math.abs(smooth[j]! - smooth[i]!) / run);
      break;
    }
  }
  return Math.round(worst * 100);
}

/* ------------------------------------------------------------- quiet -- */

/** Nobody's house within this distance of the road. */
export const HOUSE_NEAR_M = 60;
/** No shop, temple or other place within this distance. */
export const PLACE_NEAR_M = 100;
/** Shorter than this, a gap between houses is just a gap. */
export const QUIET_MIN_M = 150;
/** What an edge records: every quiet run, however short. A route joins neighbours before applying `QUIET_MIN_M`. */
export const EDGE_QUIET_MIN_M = 0;

/**
 * The stretches of a line with nobody near it: no building within
 * `HOUSE_NEAR_M` and no place within `PLACE_NEAR_M`, for at least
 * `QUIET_MIN_M` of road.
 *
 * An ESTIMATE of a lonely road. It knows where buildings are, not whether
 * anyone is home, and it says nothing about light. It is a reason to say
 * "this stretch has few houses", never a reason to say "this road is safe".
 */
export function quietStretches(
  line: readonly (readonly [number, number])[],
  buildings: readonly Point[],
  places: readonly Point[],
  minM = QUIET_MIN_M,
): QuietStretch[] {
  const samples = samplesAlong(line, SAMPLE_M);
  const near = (p: Point, set: readonly Point[], within: number) => set.some((q) => metresBetween(p, q) <= within);
  const empty = samples.map((s) => !near(s.p, buildings, HOUSE_NEAR_M) && !near(s.p, places, PLACE_NEAR_M));
  const out: QuietStretch[] = [];
  let start = -1;
  for (let i = 0; i <= samples.length; i += 1) {
    const isEmpty = i < samples.length && empty[i];
    if (isEmpty && start < 0) start = i;
    if (!isEmpty && start >= 0) {
      const from = samples[start]!.along;
      const to = samples[i - 1]!.along;
      if (to - from >= minM) out.push({ from: Math.round(from), to: Math.round(to) });
      start = -1;
    }
  }
  return out;
}

/* ------------------------------------------------------------- graph -- */

export interface BuildInput {
  area: string;
  ways: readonly OsmWay[];
  buildings: readonly Point[];
  places: readonly Point[];
  elevationAt: (p: Point) => number | null;
  source?: string;
}

/**
 * The graph: OSM ways cut where they meet, with their facts.
 *
 * A way is cut at every node another way also uses, and at its own ends.
 * Only the largest connected piece is kept: a fragment no route reaches is
 * worse than no road at all, because the phone would snap a traveller onto
 * it and then fail to find a way off it.
 */
export function buildRoadGraph(input: BuildInput): RoadGraph {
  const ways = input.ways.filter((w) => kindOf(w.tags.highway) && w.nodes.length >= 2
    && w.nodes.length === w.geometry.length);
  const uses = new Map<number, number>();
  for (const w of ways) w.nodes.forEach((id, i) => {
    const end = i === 0 || i === w.nodes.length - 1;
    uses.set(id, (uses.get(id) ?? 0) + (end ? 2 : 1));
  });

  type Piece = { from: number; to: number; line: [number, number][]; way: OsmWay };
  const pieces: Piece[] = [];
  for (const w of ways) {
    let start = 0;
    for (let i = 1; i < w.nodes.length; i += 1) {
      if (i === w.nodes.length - 1 || (uses.get(w.nodes[i]!) ?? 0) >= 2) {
        const line = w.geometry.slice(start, i + 1).map((g) => [round6(g.lon), round6(g.lat)] as [number, number]);
        pieces.push({ from: w.nodes[start]!, to: w.nodes[i]!, line, way: w });
        start = i;
      }
    }
  }

  // Largest connected piece, by union-find on OSM node ids.
  const parent = new Map<number, number>();
  const find = (x: number): number => {
    let r = x;
    while ((parent.get(r) ?? r) !== r) r = parent.get(r)!;
    parent.set(x, r);
    return r;
  };
  for (const p of pieces) parent.set(find(p.from), find(p.to));
  const size = new Map<number, number>();
  for (const p of pieces) size.set(find(p.from), (size.get(find(p.from)) ?? 0) + 1);
  const biggest = [...size.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const kept = pieces.filter((p) => find(p.from) === biggest);

  const index = new Map<number, number>();
  const nodes: [number, number][] = [];
  const nodeOf = (id: number, coord: [number, number]) => {
    if (!index.has(id)) { index.set(id, nodes.length); nodes.push(coord); }
    return index.get(id)!;
  };

  const edges: RoadEdge[] = kept.map((p) => {
    const tags = p.way.tags;
    const along = alongOf(p.line);
    const oneway = tags.oneway === 'yes' || tags.oneway === '1' ? 1 : tags.oneway === '-1' ? -1 : 0;
    return {
      a: nodeOf(p.from, p.line[0]!),
      b: nodeOf(p.to, p.line[p.line.length - 1]!),
      line: p.line,
      metres: Math.round(along[along.length - 1]!),
      kind: kindOf(tags.highway)!,
      name: tags.name?.trim() || null,
      nameEn: tags['name:en']?.trim() || null,
      oneway,
      bends: bendsOf(p.line),
      steepestPct: steepestGrade(p.line, input.elevationAt),
      // Short pieces are kept here: a lonely road cut into three edges is one
      // long stretch on a route, and the route joins them before judging.
      quiet: quietStretches(p.line, input.buildings, input.places, EDGE_QUIET_MIN_M),
    };
  });

  return {
    area: input.area,
    source: input.source ?? '© OpenStreetMap contributors (ODbL); elevation: Mapzen Terrain Tiles (SRTM)',
    nodes,
    edges,
  };
}
