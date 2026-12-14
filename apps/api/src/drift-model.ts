/**
 * The Koh Sichang drift model, run here instead of in somebody's browser.
 *
 * A PORT, NOT A NEW MODEL. The source is `forecast-worker.js` in
 * `electiction/chivargo-sichang`: particles seeded on a uniform offshore grid,
 * pushed by Copernicus SMOC currents plus a share of the wind, stopped at the
 * first coastline they cross. That repository runs it only when a person
 * opens its page and presses the button, so the island's copy went stale on
 * 17 November and stayed that way. This file is the same arithmetic, so the
 * Worker can run it on a clock.
 *
 * IT IS PINNED TO A PUBLISHED RUN. `drift-model.test.ts` feeds the currents
 * and wind saved inside the 17 November issue back through this code and
 * requires the island file it produces to equal the one committed from that
 * issue, number for number. Any change below that moves a single arrival
 * breaks that test, which is the point: the order of every floating-point
 * operation here is the order upstream used.
 *
 * ONLY THE SIX HOUR WINDOW. Upstream also runs 12 and 24 hours, and a week;
 * the island draws six, for the reason recorded in `scripts/island-drift.mjs`
 * (past six hours most particles have left the frame). An event's time does
 * not depend on how long the run continues afterwards, so a six-hour run
 * gives exactly the six-hour window of a longer one, and costs a quarter.
 *
 * What it leaves out from upstream: approach headings and sample tracks.
 * Nothing on the island draws them.
 */

export const MODEL_VERSION = 'sichang-rk2-sensitivity-v2';
export const STEP_SECONDS = 300;
export const WINDAGE = [0, 0.01, 0.03] as const;

/** Deliberate sensitivity probes, not calibrated probabilities or an ensemble. */
export const CURRENT_CASES = [
  { name: 'base', speed: 1, angle: 0 },
  { name: 'slow', speed: 0.8, angle: 0 },
  { name: 'fast', speed: 1.2, angle: 0 },
  { name: 'rotate_minus15', speed: 1, angle: -15 },
  { name: 'rotate_plus15', speed: 1, angle: 15 },
] as const;

/** The SMOC cells the currents are read from, south to north and west to east. */
export const LATITUDES = [13.0416667, 13.125, 13.2083333, 13.2916667] as const;
export const LONGITUDES = [100.625, 100.7083333, 100.7916667, 100.875] as const;

const EAST_METERS = 108398;
const NORTH_METERS = 110634;
const ORIGIN = [100.8, 13.15] as const;
const GRID_SIZE = 250;
const RAD = Math.PI / 180;

export type LonLat = [number, number];
/** East and north, metres per second. */
export type Vector = [number, number];

export interface GeometrySegment {
  id: number;
  nearBeach: string | null;
  reference?: { name: string; distanceM: number; direction: number } | null;
  path: LonLat[];
}

export interface DriftGeometry {
  seeds: LonLat[];
  segments: GeometrySegment[];
  /** The first polygon is the main island; the rest are its neighbours. */
  polygons: LonLat[][];
  bounds: [number, number, number, number];
}

interface Edge {
  x: number;
  y: number;
  dx: number;
  dy: number;
  island: number;
  offset: number;
  length: number;
}

export interface Coast {
  geometry: DriftGeometry;
  buckets: Map<number, Edge[]>;
  mainLength: number;
  seeds: Vector[];
  domain: [number, number, number, number];
}

/** One step's forcing: at its middle, and at its start for the predictor. */
export interface Frame {
  sea: Vector[];
  wind: Vector;
  initial: { sea: Vector[]; wind: Vector };
}

export interface SegmentHits {
  id: number;
  count: number;
  firstHours: number;
  arrivalHoursP10: number;
  arrivalHoursP90: number;
  /** Contacts on this segment under each current case; the spread is the caveat. */
  sensitivity: { min: number; max: number };
}

export interface DriftWindow {
  hours: number;
  contacts: number;
  otherIslands: number;
  outOfArea: number;
  afloat: number;
  /** Only segments the base case reached, busiest first. */
  segments: SegmentHits[];
}

const toMetres = ([lon, lat]: LonLat): Vector => [(lon - ORIGIN[0]) * EAST_METERS, (lat - ORIGIN[1]) * NORTH_METERS];

function visitCells(x: number, y: number, qx: number, qy: number, visit: (key: number) => void): void {
  const left = Math.floor(Math.min(x, qx) / GRID_SIZE);
  const right = Math.floor(Math.max(x, qx) / GRID_SIZE);
  const bottom = Math.floor(Math.min(y, qy) / GRID_SIZE);
  const top = Math.floor(Math.max(y, qy) / GRID_SIZE);
  for (let bx = left; bx <= right; bx++) {
    for (let by = bottom; by <= top; by++) visit((bx + 1000) * 2000 + by + 1000);
  }
}

/** Index every coastline edge by the 250 m cells it passes through. */
export function buildCoast(geometry: DriftGeometry): Coast {
  const buckets = new Map<number, Edge[]>();
  let mainLength = 0;
  geometry.polygons.forEach((polygon, island) => {
    let offset = 0;
    const coords = polygon.map(toMetres);
    for (let i = 1; i < coords.length; i++) {
      const [x, y] = coords[i - 1];
      const [qx, qy] = coords[i];
      const dx = qx - x;
      const dy = qy - y;
      const length = Math.hypot(dx, dy);
      const edge: Edge = { x, y, dx, dy, island, offset, length };
      visitCells(x, y, qx, qy, (key) => {
        const bucket = buckets.get(key);
        if (bucket) bucket.push(edge);
        else buckets.set(key, [edge]);
      });
      offset += length;
    }
    if (island === 0) mainLength = offset;
  });
  if (!mainLength || geometry.seeds.length < 100) throw new Error('Coastline or starting positions are incomplete');
  const [w, s, e, n] = geometry.bounds;
  return {
    geometry,
    buckets,
    mainLength,
    seeds: geometry.seeds.map(toMetres),
    domain: [...toMetres([w, s]), ...toMetres([e, n])],
  };
}

interface Hit {
  time: number;
  island: number;
  distanceAlong: number;
}

/**
 * The first coastline edge the step from (x, y) to (qx, qy) crosses.
 * `<=` rather than `<` on purpose: on a tie the later edge wins, as upstream.
 */
function firstIntersection(buckets: Map<number, Edge[]>, x: number, y: number, qx: number, qy: number): Hit | null {
  let hit: Hit | null = null;
  let nearest = 1;
  const dx = qx - x;
  const dy = qy - y;
  visitCells(x, y, qx, qy, (key) => {
    const edges = buckets.get(key);
    if (!edges) return;
    for (const edge of edges) {
      const determinant = dx * edge.dy - dy * edge.dx;
      if (Math.abs(determinant) < 1e-9) continue;
      const ex = edge.x - x;
      const ey = edge.y - y;
      const time = (ex * edge.dy - ey * edge.dx) / determinant;
      const across = (ex * dy - ey * dx) / determinant;
      if (time >= 0 && time <= nearest && across >= 0 && across <= 1) {
        nearest = time;
        hit = { time, island: edge.island, distanceAlong: edge.offset + edge.length * across };
      }
    }
  });
  return hit;
}

/**
 * Forcing for every step of a run.
 *
 * `sea` is one row of hourly vectors per SMOC cell and `wind` one row for the
 * island, both starting on the hour at or before the run; `elapsedHours` is
 * how far into that first hour the run begins.
 */
export function framesFor(sea: Vector[][], wind: Vector[], elapsedHours: number, hours: number): Frame[] {
  const atTime = (t: number): { sea: Vector[]; wind: Vector } => {
    const slot = Math.floor(t);
    const frac = t - slot;
    const blend = (rows: Vector[]): Vector => {
      const [a, b] = rows[slot];
      const next = rows[slot + 1];
      if (!next) throw new Error(`Forcing ends before hour ${t.toFixed(2)} of the run`);
      return [a + frac * (next[0] - a), b + frac * (next[1] - b)];
    };
    return { sea: sea.map(blend), wind: blend(wind) };
  };
  const steps = (hours * 3600) / STEP_SECONDS;
  return Array.from({ length: steps }, (_, i) => ({
    ...atTime(elapsedHours + ((i + 0.5) * STEP_SECONDS) / 3600),
    initial: atTime(elapsedHours + (i * STEP_SECONDS) / 3600),
  }));
}

/** Bilinear current between the four SMOC cells around a point. */
function seaAt(velocities: Vector[], x: number, y: number, k: 0 | 1): number {
  const sx = (ORIGIN[0] + x / EAST_METERS - LONGITUDES[0]) * 12;
  const sy = (ORIGIN[1] + y / NORTH_METERS - LATITUDES[0]) * 12;
  const col = Math.min(2, Math.max(0, Math.floor(sx)));
  const row = Math.min(2, Math.max(0, Math.floor(sy)));
  const dx = Math.min(1, Math.max(0, sx - col));
  const dy = Math.min(1, Math.max(0, sy - row));
  const i = row * LONGITUDES.length + col;
  const a = velocities[i];
  const b = velocities[i + 1];
  const c = velocities[i + 4];
  const d = velocities[i + 5];
  return (1 - dy) * (a[k] * (1 - dx) + b[k] * dx) + dy * (c[k] * (1 - dx) + d[k] * dx);
}

interface Case {
  speed: number;
  cos: number;
  sin: number;
}

function velocity(forcing: { sea: Vector[]; wind: Vector }, x: number, y: number, rate: number, kase: Case): Vector {
  const u = seaAt(forcing.sea, x, y, 0);
  const v = seaAt(forcing.sea, x, y, 1);
  const c = kase.cos;
  const s = kase.sin;
  return [
    (u * c - v * s) * kase.speed + forcing.wind[0] * rate,
    (u * s + v * c) * kase.speed + forcing.wind[1] * rate,
  ];
}

/** Explicit midpoint RK2: predictor at the step's start, velocity at its middle. */
function advance(frame: Frame, x: number, y: number, rate: number, kase: Case): Vector {
  const dt = STEP_SECONDS;
  const a = velocity(frame.initial, x, y, rate, kase);
  const b = velocity(frame, x + (a[0] * dt) / 2, y + (a[1] * dt) / 2, rate, kase);
  return [x + b[0] * dt, y + b[1] * dt];
}

type Outcome =
  | { kind: 'main'; hours: number; id: number; caseIndex: number }
  | { kind: 'other' | 'outside'; hours: number; caseIndex: number };

function track(coast: Coast, frames: Frame[], seed: Vector, rate: number, kase: Case, caseIndex: number): Outcome | null {
  const segmentCount = coast.geometry.segments.length;
  const [minX, minY, maxX, maxY] = coast.domain;
  let [x, y] = seed;
  for (let i = 0; i < frames.length; i++) {
    const [nx, ny] = advance(frames[i], x, y, rate, kase);
    const hit = firstIntersection(coast.buckets, x, y, nx, ny);
    if (hit) {
      const hours = ((i + hit.time) * STEP_SECONDS) / 3600;
      if (hit.island !== 0) return { kind: 'other', hours, caseIndex };
      const id = Math.min(segmentCount, Math.floor((hit.distanceAlong / coast.mainLength) * segmentCount) + 1);
      return { kind: 'main', hours, id, caseIndex };
    }
    if (nx <= minX || ny <= minY || nx >= maxX || ny >= maxY) {
      return { kind: 'outside', hours: ((i + 1) * STEP_SECONDS) / 3600, caseIndex };
    }
    x = nx;
    y = ny;
  }
  return null;
}

/** Every seed under every current case and windage, then the window they make. */
export function simulate(coast: Coast, frames: Frame[], hours: number): DriftWindow {
  const outcomes: Outcome[] = [];
  CURRENT_CASES.forEach((spec, caseIndex) => {
    const kase: Case = { speed: spec.speed, cos: Math.cos(spec.angle * RAD), sin: Math.sin(spec.angle * RAD) };
    for (const rate of WINDAGE) {
      for (const seed of coast.seeds) {
        const outcome = track(coast, frames, seed, rate, kase, caseIndex);
        if (outcome) outcomes.push(outcome);
      }
    }
  });
  return summarise(coast, outcomes, hours);
}

/** The total a window's counts are out of: every seed, under the base case, at each windage. */
export const simulationsFor = (coast: Coast): number => coast.seeds.length * WINDAGE.length;

function summarise(coast: Coast, outcomes: Outcome[], hours: number): DriftWindow {
  const segments = coast.geometry.segments;
  const bySegment = new Map<number, number[]>();
  const perCase = segments.map(() => CURRENT_CASES.map(() => 0));
  let contacts = 0;
  let otherIslands = 0;
  let outOfArea = 0;
  for (const event of outcomes) {
    if (event.hours > hours) continue;
    if (event.kind === 'main') perCase[event.id - 1][event.caseIndex]++;
    if (event.caseIndex !== 0) continue;
    if (event.kind === 'main') {
      contacts++;
      const arrivals = bySegment.get(event.id);
      if (arrivals) arrivals.push(event.hours);
      else bySegment.set(event.id, [event.hours]);
    } else if (event.kind === 'other') otherIslands++;
    else outOfArea++;
  }
  const tenth = (n: number): number => Number(n.toFixed(1));
  const hit = Array.from(bySegment, ([id, arrivals]): SegmentHits => {
    arrivals.sort((a, b) => a - b);
    const counts = perCase[id - 1];
    return {
      id,
      count: arrivals.length,
      firstHours: tenth(arrivals[0]),
      arrivalHoursP10: tenth(arrivals[Math.floor((arrivals.length - 1) * 0.1)]),
      arrivalHoursP90: tenth(arrivals[Math.floor((arrivals.length - 1) * 0.9)]),
      sensitivity: { min: Math.min(...counts), max: Math.max(...counts) },
    };
  }).sort((a, b) => b.count - a.count || a.id - b.id);
  return {
    hours,
    contacts,
    otherIslands,
    outOfArea,
    afloat: simulationsFor(coast) - contacts - otherIslands - outOfArea,
    segments: hit,
  };
}
