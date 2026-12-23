/**
 * PINS THAT ARE ON TOP OF EACH OTHER, DRAWN AS ONE.
 *
 * Ko Sichang is four kilometres long and most of what is on it is on one
 * street. Zoomed out to the whole island, the pins for a dozen businesses on
 * Atsadang Road are a single illegible clot: every one of them is drawn, one
 * of them can be tapped, and nothing on screen says the other eleven are
 * underneath. `crowdOffsets` in `terrain-style.ts` already nudges pins that
 * share a point apart by half a pin, which answers TWO at a jetty and cannot
 * answer twelve on a street.
 *
 * So at low zoom they become one disc with a number on it, and pressing it
 * zooms to where they come apart. Nothing is hidden - the count is the
 * promise that they are all still there, which is exactly what the silent
 * overlap failed to make.
 *
 * WHY THE WORK IS SPLIT THE WAY IT IS. MapLibre clusters inside a GeoJSON
 * source and can draw the result as circles, but this project's pins are
 * HTML markers with the app's own shapes and category colours
 * (`place-map-marker.tsx`, `shop-map-marker.tsx`) and those cannot be drawn
 * by a circle layer. So the source does the GROUPING - it is a real
 * supercluster index, not arithmetic written here - and the map asks it,
 * every time it settles, which points are still on their own. Those get
 * their usual markers; the rest are represented by the discs.
 *
 * This file holds the parts of that with no MapLibre instance in them, so
 * they can be tested without a WebGL context, which node has none of.
 */

export const CLUSTER = {
  source: 'cg-pin-cluster',
  /**
   * A layer that draws nothing, so that MapLibre tiles the source.
   *
   * Without a layer on it the index is built and never queried into
   * existence: `querySourceFeatures` answers empty forever and nothing is
   * ever grouped. See `addClusterLayers`.
   */
  probe: 'cg-pin-cluster-probe',
} as const;

/**
 * How near two pins must be, in screen pixels, to be drawn as one.
 *
 * 44, which is the smallest thing a finger can reliably hit and the size
 * this app draws a pin at. Below that, two pins cannot both be pressed
 * anyway, so grouping them loses nothing and says so.
 */
export const CLUSTER_RADIUS_PX = 44;

/**
 * The zoom past which nothing is grouped, however close together it is.
 *
 * 16 is where the island's own street layout is legible and the flat map's
 * own `FOCUS_ZOOM` lands a search result. Past it, a traveller is looking at
 * one street and expects to see what is on it, discs included.
 */
export const CLUSTER_MAX_ZOOM = 16;

/**
 * The smallest group worth drawing as a group.
 *
 * Three. Two pins that overlap are already handled by the half-pin nudge,
 * and replacing a recognisable pair of category markers with an anonymous
 * disc reading "2" takes information away rather than adding it.
 */
export const CLUSTER_MIN_POINTS = 3;

/** One pin's position, with enough to find the record again afterwards. */
export interface ClusterPoint {
  id: string;
  kind: 'place' | 'shop';
  lat: number;
  lng: number;
}

/**
 * A GeoJSON FeatureCollection of everything that could be clustered.
 *
 * Points with a latitude or longitude that is not a finite number are
 * dropped rather than passed on: MapLibre answers a NaN coordinate with a
 * blank map and no error, which is the most expensive kind of bad data
 * there is.
 */
export function clusterSourceData(points: readonly ClusterPoint[]) {
  return {
    type: 'FeatureCollection' as const,
    features: points
      .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
      .map((p) => ({
        type: 'Feature' as const,
        /*
          The id travels in `properties`, not only as the feature's own id:
          `querySourceFeatures` returns tile features whose numeric ids are
          assigned by the tiler, and the app's own string id is the only
          thing that can be matched back to a place or a shop.
        */
        properties: { cgId: p.id, cgKind: p.kind },
        geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] },
      })),
  };
}

/**
 * HOW BIG THE DISC IS, by how many pins are under it.
 *
 * Three steps rather than a continuous scale. A disc whose radius is a
 * function of the count looks like a measurement - as though a group of 40
 * were twice as important as a group of 20 - and it is not: it is a
 * READ-THIS-TO-FIND-OUT marker, and all it has to do is stay legible as the
 * number inside it gets wider.
 */
export const clusterRadius = (count: number): number =>
  count >= 25 ? 26 : count >= 10 ? 22 : 18;

/**
 * What a group of pins says out loud.
 *
 * Not "cluster of 12". A screen reader user needs to know the same two
 * things a sighted one reads off the disc: how many are here, and that
 * pressing it opens them.
 */
export const clusterLabel = (count: number, say: (value: { en: string; th: string; zh: string }) => string): string =>
  say({
    en: `${count} places together — open to see them`,
    th: `${count} จุดรวมกันอยู่ · กดเพื่อแยกดู`,
    zh: `${count} 个地点聚在一起 · 点击展开`,
  });

/** What each source was last given. Keyed by the source, so a new style's empty one is filled again. */
const given = new WeakMap<object, string>();

/**
 * Hands the source its points ONLY WHEN THEY CHANGED.
 *
 * The map redraws its pins when the source says it has settled, and drawing
 * pins is what fills the source. Filled every time, each redraw asked for the
 * next one: with nobody touching the map, every marker on it was torn down
 * and rebuilt about 200 times a second.
 */
export function fillClusterSource(
  source: { setData: (data: never) => unknown }, points: readonly ClusterPoint[],
): void {
  const key = points.map((p) => `${p.kind}:${p.id}:${p.lat}:${p.lng}`).join('|');
  if (given.get(source) === key) return;
  given.set(source, key);
  source.setData(clusterSourceData(points) as never);
}
