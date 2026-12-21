/**
 * ROUTING ON THE PHONE, OVER THE ISLAND'S OWN ROAD GRAPH.
 *
 * `island-roads.ts` builds the graph; this finds ways across it. The result
 * is a `NavRoute` like the one `parseNavRoute` reads out of Valhalla, so the
 * navigator, the banner and the map draw it without knowing where it came
 * from - plus `facts`: what is known, and what is not, about the roads on it.
 *
 * WHY NOT JUST THE SHORTEST WAY. The cost of a road is its travel time, made
 * dearer by what a traveller would want to avoid:
 *
 *   - AT NIGHT, a quiet stretch (no house or shop near the road) costs
 *     several times its length. By day it costs almost nothing extra: an
 *     empty road in daylight is a nice walk.
 *   - On a bike or samlor, each sharp bend costs a few seconds, so between
 *     two similar ways the one with fewer hairpins wins.
 *   - On foot, a steep climb is slower than its length says.
 *
 * Up to three routes come back. The first is the cheapest; the others are
 * found by making the roads of the routes already found dearer and asking
 * again, in the order found, and kept only when they really are another way
 * and not absurdly longer.
 *
 * ONE-WAY: a rider is kept to a one-way road's direction; a walker is not.
 * No road on Ko Sichang is marked one-way yet, so today this changes nothing
 * - and `facts.onewayKnown` says so, so the screen can tell the rider to
 * watch the signs.
 */

import type { LatLng } from './wayfinding.ts';
import { bearingDegrees } from './wayfinding.ts';
import { metresBetween } from './presence.ts';
import { angleDelta, nearestOnSegment } from './navigation-progress.ts';
import type { Maneuver, ManeuverType, NavRoute } from './navigation.ts';
import type { RouteMode } from './routing.ts';
import { alongOf, QUIET_MIN_M, RIDE_KINDS, type RoadEdge, type RoadGraph, type RoadKind } from './island-roads.ts';

/** Dark enough that a lonely road is a different road: 18:00 to 06:00. */
export const isNightHour = (hour: number): boolean => hour >= 18 || hour < 6;

/** Further than this from any usable road, the phone does not guess: the remote router is asked instead. */
export const SNAP_MAX_M = 200;
/** A gap this short between a point and its road is GPS noise, not a leg to walk. */
const CONNECT_MIN_M = 5;

/** Metres per second. Walking matches `routing.ts`'s 4.6 km/h. */
const SPEED: Record<RouteMode, Record<RoadKind, number>> = {
  walk: { road: 1.28, lane: 1.28, track: 1.15, path: 1.2, steps: 0.5 },
  ride: { road: 6.9, lane: 5, track: 3, path: 0, steps: 0 },
};

const NIGHT_QUIET_FACTOR = 4;
const DAY_QUIET_FACTOR = 0.1;
const RIDE_SHARP_BEND_S = 8;
const STEEP_PCT = 12;
const WALK_STEEP_FACTOR = 0.35;
const ALTERNATIVE_PENALTY = 1.8;
const MAX_ROUTES = 3;
/** An alternative may share at most this much of its length with a route already offered. */
const MAX_SHARED = 0.7;
/** ...and may be at most this much longer than the first. */
const MAX_DETOUR = 1.6;

export interface RouteFacts {
  /** Sharp bends on the route, in metres from its start. */
  sharpBends: { along: number; at: [number, number]; turnDeg: number }[];
  /** The steepest grade of any road the route uses: an ESTIMATE, in percent. */
  steepestPct: number;
  /** False when some road on the route has no elevation to judge it by. */
  steepKnown: boolean;
  /** Quiet stretches (few houses) of at least `QUIET_MIN_M`, along the route. */
  quiet: { from: number; to: number }[];
  quietM: number;
  /** How much of the route somebody has surveyed for lights and signs. */
  surveyedM: number;
  /** Of the surveyed part: with no street light, or only some. */
  unlitM: number;
  /** Of the surveyed part: with no signpost, or one that is hard to read. */
  poorSignsM: number;
  /** Whether one-way streets are known on the roads this route uses. */
  onewayKnown: boolean;
}

export interface IslandRoute extends NavRoute {
  facts: RouteFacts;
  /** Indices into the graph's edges, in order: for comparing routes. */
  edgeIds: number[];
}

export interface RouteOptions {
  night: boolean;
}

/* ----------------------------------------------------------- geometry -- */

/** The part of a line between two distances along it; reversed when `to` < `from`. */
export function sliceLine(line: readonly (readonly [number, number])[], from: number, to: number): [number, number][] {
  if (to < from) return sliceLine(line, to, from).reverse();
  const along = alongOf(line);
  const point = (s: number): [number, number] => {
    let i = 0;
    while (i < line.length - 2 && along[i + 1]! < s) i += 1;
    const len = along[i + 1]! - along[i]!;
    const t = len > 0 ? Math.max(0, Math.min(1, (s - along[i]!) / len)) : 0;
    return [line[i]![0] + (line[i + 1]![0] - line[i]![0]) * t, line[i]![1] + (line[i + 1]![1] - line[i]![1]) * t];
  };
  const out: [number, number][] = [point(from)];
  for (let i = 0; i < line.length; i += 1) {
    if (along[i]! > from + 0.5 && along[i]! < to - 0.5) out.push([line[i]![0], line[i]![1]]);
  }
  out.push(point(to));
  return out;
}

const pt = ([lng, lat]: readonly [number, number]): LatLng => ({ lat, lng });

/* -------------------------------------------------------------- costs -- */

const usable = (e: RoadEdge, mode: RouteMode) => mode === 'walk' || RIDE_KINDS.includes(e.kind);
/** May this edge be travelled from a to b (forward) or b to a? */
const canGo = (e: RoadEdge, mode: RouteMode, forward: boolean) => {
  const oneway = e.survey?.oneway ?? e.oneway;
  return mode === 'walk' || oneway === 0 || (forward ? oneway === 1 : oneway === -1);
};

function edgeCost(e: RoadEdge, mode: RouteMode, night: boolean): number {
  const speed = SPEED[mode][e.kind];
  const base = e.metres / speed;
  const quietM = e.quiet.reduce((n, q) => n + q.to - q.from, 0);
  let cost = base + (quietM / speed) * (night ? NIGHT_QUIET_FACTOR : DAY_QUIET_FACTOR);
  if (mode === 'ride') cost += e.bends.filter((b) => b.sharp).length * RIDE_SHARP_BEND_S;
  if (mode === 'walk' && (e.steepestPct ?? 0) >= STEEP_PCT) cost += base * WALK_STEEP_FACTOR;
  return cost;
}

/* ---------------------------------------------------------- snapping -- */

interface Snap { edge: number; along: number; metres: number }

function snap(graph: RoadGraph, at: LatLng, mode: RouteMode): Snap | null {
  let best: Snap | null = null;
  graph.edges.forEach((e, i) => {
    if (!usable(e, mode)) return;
    const along = alongOf(e.line);
    for (let k = 0; k < e.line.length - 1; k += 1) {
      const hit = nearestOnSegment(at, e.line[k]!, e.line[k + 1]!);
      if (!best || hit.metres < best.metres) {
        best = { edge: i, along: along[k]! + (along[k + 1]! - along[k]!) * hit.t, metres: hit.metres };
      }
    }
  });
  return best && (best as Snap).metres <= SNAP_MAX_M ? best : null;
}

/* ----------------------------------------------------------- search --- */

interface Step { edge: number; from: number; to: number }

/**
 * The cheapest way from one snapped point to another, as steps along edges.
 * Dijkstra with a plain array as the queue: the island has a few hundred
 * junctions, and a heap would be more code than the time it saves.
 */
function cheapest(
  graph: RoadGraph, mode: RouteMode, start: Snap, end: Snap, cost: (i: number) => number,
): Step[] | null {
  const n = graph.nodes.length;
  const dist = new Array<number>(n).fill(Infinity);
  const prev = new Array<{ node: number; edge: number } | null>(n).fill(null);
  const done = new Array<boolean>(n).fill(false);
  const s = graph.edges[start.edge]!;
  const frac = (e: RoadEdge, metres: number) => (e.metres > 0 ? metres / e.metres : 0);

  // Which way along the start edge each first node was reached. For an edge
  // that loops back to its own junction, a === b, and only this can tell.
  const leftForward = new Map<number, boolean>();
  const backward = cost(start.edge) * frac(s, start.along);
  const forward = cost(start.edge) * frac(s, s.metres - start.along);
  if (canGo(s, mode, false)) { dist[s.a] = backward; leftForward.set(s.a, false); }
  if (canGo(s, mode, true) && forward < dist[s.b]!) { dist[s.b] = forward; leftForward.set(s.b, true); }

  const adjacent: { to: number; edge: number }[][] = Array.from({ length: n }, () => []);
  graph.edges.forEach((e, i) => {
    if (!usable(e, mode)) return;
    if (canGo(e, mode, true)) adjacent[e.a]!.push({ to: e.b, edge: i });
    if (canGo(e, mode, false)) adjacent[e.b]!.push({ to: e.a, edge: i });
  });

  for (;;) {
    let u = -1;
    for (let i = 0; i < n; i += 1) if (!done[i] && dist[i]! < Infinity && (u < 0 || dist[i]! < dist[u]!)) u = i;
    if (u < 0) break;
    done[u] = true;
    for (const { to, edge } of adjacent[u]!) {
      const d = dist[u]! + cost(edge);
      if (d < dist[to]!) { dist[to] = d; prev[to] = { node: u, edge }; }
    }
  }

  const t = graph.edges[end.edge]!;
  const options: { total: number; node: number; last: Step }[] = [];
  if (canGo(t, mode, true) && dist[t.a]! < Infinity) {
    options.push({ total: dist[t.a]! + cost(end.edge) * frac(t, end.along), node: t.a, last: { edge: end.edge, from: 0, to: end.along } });
  }
  if (canGo(t, mode, false) && dist[t.b]! < Infinity) {
    options.push({ total: dist[t.b]! + cost(end.edge) * frac(t, t.metres - end.along), node: t.b, last: { edge: end.edge, from: t.metres, to: end.along } });
  }
  // Both ends on one edge, and the edge allows going straight there.
  let direct: Step[] | null = null;
  if (start.edge === end.edge && canGo(s, mode, end.along >= start.along)) {
    direct = [{ edge: start.edge, from: start.along, to: end.along }];
    options.push({ total: cost(start.edge) * frac(s, Math.abs(end.along - start.along)), node: -1, last: direct[0]! });
  }
  if (options.length === 0) return null;
  const best = options.sort((a, b) => a.total - b.total)[0]!;
  if (best.node === -1) return direct;

  const steps: Step[] = [best.last];
  let node = best.node;
  while (prev[node]) {
    const { node: from, edge } = prev[node]!;
    const e = graph.edges[edge]!;
    steps.unshift(e.a === from ? { edge, from: 0, to: e.metres } : { edge, from: e.metres, to: 0 });
    node = from;
  }
  // The first piece: from the start point to the node the search began at.
  steps.unshift(leftForward.get(node)
    ? { edge: start.edge, from: start.along, to: s.metres }
    : { edge: start.edge, from: start.along, to: 0 });
  return steps.filter((st) => Math.abs(st.to - st.from) >= 1);
}

/* ------------------------------------------------------------ turning -- */

function turnType(delta: number): ManeuverType {
  const a = Math.abs(delta);
  const right = delta > 0;
  if (a < 25) return 'continue';
  if (a < 50) return right ? 'slight-right' : 'slight-left';
  if (a < 120) return right ? 'turn-right' : 'turn-left';
  if (a < 165) return right ? 'sharp-right' : 'sharp-left';
  return 'u-turn';
}

/**
 * The route's line, its turns and its facts, from the steps found.
 *
 * The line runs from the traveller's own point and to the place's own pin,
 * not just between the two road points nearest them: a route that started on
 * a road 120 m away would put the traveller "off route" from the first fix,
 * and one that ended on the road would say "arrived" short of the pin. The
 * legs to and from the road are straight, because nothing is known of them.
 */
function assemble(graph: RoadGraph, mode: RouteMode, steps: Step[], from: LatLng, to: LatLng): IslandRoute {
  const line: [number, number][] = [];
  const starts: number[] = [];
  const offsets: number[] = [];
  let metres = 0;
  let seconds = 0;
  for (const st of steps) {
    const e = graph.edges[st.edge]!;
    const piece = sliceLine(e.line, st.from, st.to);
    starts.push(Math.max(0, line.length - 1));
    offsets.push(metres);
    line.push(...(line.length ? piece.slice(1) : piece));
    const len = Math.abs(st.to - st.from);
    metres += len;
    seconds += len / SPEED[mode][e.kind];
  }

  const offRoad = mode === 'walk' ? SPEED.walk.path : SPEED.ride.track;
  const leadM = metresBetween(from, pt(line[0]!));
  if (leadM >= CONNECT_MIN_M) {
    line.unshift([from.lng, from.lat]);
    for (let k = 0; k < starts.length; k += 1) { starts[k] = starts[k]! + 1; offsets[k] = offsets[k]! + leadM; }
    starts[0] = 0;
    metres += leadM;
    seconds += leadM / offRoad;
  }
  const tailM = metresBetween(pt(line[line.length - 1]!), to);
  if (tailM >= CONNECT_MIN_M) {
    line.push([to.lng, to.lat]);
    metres += tailM;
    seconds += tailM / offRoad;
  }

  const bearingAt = (i: number) => bearingDegrees(pt(line[i]!), pt(line[Math.min(line.length - 1, i + 1)]!));
  const lineAlong = alongOf(line);
  const name = (k: number) => graph.edges[steps[k]!.edge]!.name;

  const turns: { type: ManeuverType; index: number; streets: string[] }[] = [
    { type: 'start', index: 0, streets: name(0) ? [name(0)!] : [] },
  ];
  let current = name(0);
  for (let k = 1; k < steps.length; k += 1) {
    const at = starts[k]!;
    const into = bearingDegrees(pt(line[Math.max(0, at - 1)]!), pt(line[at]!));
    const type = turnType(angleDelta(into, bearingAt(at)));
    const street = name(k);
    if (type === 'continue' && (street === current || !street)) continue;
    turns.push({ type, index: at, streets: street ? [street] : [] });
    current = street;
  }
  turns.push({ type: 'arrive', index: line.length - 1, streets: [] });

  const pace = metres > 0 ? seconds / metres : 0;
  const maneuvers: Maneuver[] = turns.map((t, i) => {
    const end = turns[i + 1]?.index ?? t.index;
    const legM = lineAlong[end]! - lineAlong[t.index]!;
    return {
      type: t.type,
      streets: t.streets,
      metres: Math.round(legM),
      seconds: Math.round(legM * pace),
      beginIndex: t.index,
      endIndex: end,
      bearingAfter: t.type === 'arrive' ? null : Math.round(bearingAt(t.index)),
      roundaboutExit: null,
    };
  });

  return {
    mode,
    metres: Math.round(metres),
    seconds: Math.round(seconds),
    line,
    maneuvers,
    edgeIds: steps.map((s) => s.edge),
    facts: factsOf(graph, steps, offsets),
  };
}

/** What is known along the route, placed in metres from its start. */
function factsOf(graph: RoadGraph, steps: Step[], offsets: number[]): RouteFacts {
  const sharpBends: RouteFacts['sharpBends'] = [];
  const quietRaw: { from: number; to: number }[] = [];
  let steepestPct = 0;
  let steepKnown = true;
  let surveyedM = 0;
  let unlitM = 0;
  let poorSignsM = 0;
  let onewayKnown = true;
  steps.forEach((st, k) => {
    const e = graph.edges[st.edge]!;
    const lo = Math.min(st.from, st.to);
    const hi = Math.max(st.from, st.to);
    // Edge metres -> route metres, whichever way the step runs.
    const toRoute = (m: number) => offsets[k]! + Math.abs(m - st.from);
    for (const b of e.bends) {
      if (b.sharp && b.along >= lo && b.along <= hi) sharpBends.push({ along: Math.round(toRoute(b.along)), at: b.at, turnDeg: b.turnDeg });
    }
    for (const q of e.quiet) {
      const a = Math.max(lo, q.from);
      const z = Math.min(hi, q.to);
      if (z > a) quietRaw.push({ from: Math.min(toRoute(a), toRoute(z)), to: Math.max(toRoute(a), toRoute(z)) });
    }
    if (e.steepestPct === null) steepKnown = false;
    else steepestPct = Math.max(steepestPct, e.steepestPct);
    if (e.survey) {
      surveyedM += hi - lo;
      if (e.survey.lit !== 'yes') unlitM += hi - lo;
      if (e.survey.signs !== 'clear') poorSignsM += hi - lo;
    }
    // OSM marks no one-way street on this island, so a road is only known to be two-way once walked.
    else if (e.oneway === 0) onewayKnown = false;
  });

  // Neighbouring quiet pieces are one stretch; a gap under 40 m does not break it.
  quietRaw.sort((a, b) => a.from - b.from);
  const joined: { from: number; to: number }[] = [];
  for (const q of quietRaw) {
    const last = joined[joined.length - 1];
    if (last && q.from - last.to < 40) last.to = Math.max(last.to, q.to);
    else joined.push({ ...q });
  }
  const quiet = joined
    .filter((q) => q.to - q.from >= QUIET_MIN_M)
    .map((q) => ({ from: Math.round(q.from), to: Math.round(q.to) }));

  return {
    sharpBends: sharpBends.sort((a, b) => a.along - b.along),
    steepestPct,
    steepKnown,
    quiet,
    quietM: quiet.reduce((n, q) => n + q.to - q.from, 0),
    surveyedM: Math.round(surveyedM),
    unlitM: Math.round(unlitM),
    poorSignsM: Math.round(poorSignsM),
    onewayKnown,
  };
}

/* -------------------------------------------------------------- entry -- */

/**
 * Up to three ways from `from` to `to`, best first for the time of day, or
 * null when either end is too far from any road this mode may use, or no
 * way joins them.
 */
export function islandRoutes(
  graph: RoadGraph, from: LatLng, to: LatLng, mode: RouteMode, options: RouteOptions,
): IslandRoute[] | null {
  const start = snap(graph, from, mode);
  const end = snap(graph, to, mode);
  if (!start || !end) return null;

  const base = graph.edges.map((e) => (usable(e, mode) ? edgeCost(e, mode, options.night) : Infinity));
  const penalty = new Array<number>(graph.edges.length).fill(1);
  const routes: IslandRoute[] = [];

  for (let attempt = 0; attempt < MAX_ROUTES + 3 && routes.length < MAX_ROUTES; attempt += 1) {
    const steps = cheapest(graph, mode, start, end, (i) => base[i]! * penalty[i]!);
    if (!steps || steps.length === 0) break;
    const route = assemble(graph, mode, steps, from, to);
    for (const id of route.edgeIds) penalty[id] = penalty[id]! * ALTERNATIVE_PENALTY;
    if (routes.length === 0) { routes.push(route); continue; }
    if (route.metres > routes[0]!.metres * MAX_DETOUR) continue;
    const distinct = routes.every((r) => sharedShare(graph, route, r) <= MAX_SHARED);
    if (distinct) routes.push(route);
  }
  return routes.length ? routes : null;
}

/** The share of `a`'s length that runs on edges `b` also uses. */
function sharedShare(graph: RoadGraph, a: IslandRoute, b: IslandRoute): number {
  const other = new Set(b.edgeIds);
  const shared = a.edgeIds.filter((id) => other.has(id)).reduce((n, id) => n + graph.edges[id]!.metres, 0);
  const total = a.edgeIds.reduce((n, id) => n + graph.edges[id]!.metres, 0);
  return total > 0 ? shared / total : 1;
}

