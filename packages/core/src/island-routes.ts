/**
 * Which island roads, if any, a trip can be routed on by the phone itself.
 *
 * Today one island has its graph bundled: Ko Sichang. A trip with both ends
 * on it is routed here, offline and with its safety notes; anything else
 * goes to the remote router as before (`routing.ts`).
 */

import { isOnKohSichang } from './areas.ts';
import { islandHour } from './greeting.ts';
import type { RoadGraph } from './island-roads.ts';
import { islandRoutes, isNightHour, type IslandRoute } from './island-router.ts';
import { KOH_SICHANG_ROADS } from './koh-sichang-roads.ts';
import type { RouteMode } from './routing.ts';
import type { LatLng } from './wayfinding.ts';


/** The bundled road graph both ends of a trip lie on, or null. */
export function islandRoadsFor(from: LatLng, to: LatLng): RoadGraph | null {
  return isOnKohSichang(from) && isOnKohSichang(to) ? KOH_SICHANG_ROADS : null;
}

export interface IslandPlan {
  graph: RoadGraph;
  routes: IslandRoute[];
  night: boolean;
}

/**
 * Routes across the island for this trip, or null when it is not an island
 * trip or an end is too far from any road - the caller then asks the remote
 * router, which can still answer.
 */
export function planIslandTrip(from: LatLng, to: LatLng, mode: RouteMode, now: Date = new Date()): IslandPlan | null {
  const graph = islandRoadsFor(from, to);
  if (!graph) return null;
  const night = isNightHour(islandHour(now));
  const routes = islandRoutes(graph, from, to, mode, { night });
  return routes ? { graph, routes, night } : null;
}
