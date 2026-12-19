/** Longitude and latitude into the drawn island's own metres. */

import { areaByKey } from '@chivago/core';

/**
 * Metres per degree, the same formula `scripts/lib/geo.mjs` uses to place
 * everything in the model. The two have to agree or the dot stands in the
 * wrong bay, so the copy is deliberate and the comment is the contract.
 */
export function metresPerDegree(lat: number): { lat: number; lng: number } {
  const rad = (lat * Math.PI) / 180;
  return {
    lat: 111_132.92 - 559.82 * Math.cos(2 * rad) + 1.175 * Math.cos(4 * rad),
    lng: 111_412.84 * Math.cos(rad) - 93.5 * Math.cos(3 * rad),
  };
}

/** Longitude and latitude into the model's own metres. Y is left to the page. */
export function toIsland(island: string, lng: number, lat: number): [number, number] | null {
  const area = areaByKey(island as Parameters<typeof areaByKey>[0]);
  if (!area?.bbox) return null;
  const { bbox } = area;
  const perDeg = metresPerDegree((bbox.minLat + bbox.maxLat) / 2);
  return [
    (lng - (bbox.minLng + bbox.maxLng) / 2) * perDeg.lng,
    -(lat - (bbox.minLat + bbox.maxLat) / 2) * perDeg.lat,
  ];
}
