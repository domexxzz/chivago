/**
 * Neighbourhoods for the zoomed-out map.
 *
 * Seen whole, an island with every shop and place pinned on it is a pile of
 * pins nobody can read. Below `ZONE_VIEW_BELOW_ZOOM` the map shows one
 * bubble per neighbourhood instead - "ท่าล่าง · 12" - and a tap on a bubble
 * flies in to `ZONE_FOCUS_ZOOM`, where the pins come back.
 *
 * A zone is a name and a point. A pin belongs to the nearest zone point, so
 * there are no borders to draw or keep up to date, and a new shop lands in a
 * zone without anybody placing it. The bubble stands at the middle of the
 * pins it holds rather than at the zone point, so it is always somewhere the
 * pins are, never in the sea.
 *
 * An area without zones keeps every pin at every zoom, as before.
 */

import type { AreaKey } from './areas.ts';
import type { Bilingual } from './types.ts';

export interface MapZone {
  id: string;
  name: Bilingual;
  /** The zone's anchor: a pin belongs to the zone whose anchor is nearest. */
  center: { lat: number; lng: number };
}

export interface ZoneSummary {
  zone: MapZone;
  count: number;
  /** The mean position of the pins in the zone: where the bubble stands. */
  lat: number;
  lng: number;
}

/** Below this zoom, an area with zones shows bubbles instead of pins. */
export const ZONE_VIEW_BELOW_ZOOM = 14.5;

/** Where a tap on a bubble lands: past the line, so the pins are back. */
export const ZONE_FOCUS_ZOOM = 15.3;

/*
  Ko Sichang, by the names people on the island use, short enough that a
  bubble at the edge of a phone still fits on the screen.

  Anchors: Tha Lang pier is the town node in OpenStreetMap (node 487180518,
  the same point as the area's centre); the Chao Pho Khao Yai shrine is from
  OpenStreetMap's search; the palace is `sc-palace` in the seed; Tham Phang
  sits between the seed's beach point and OpenStreetMap's, so the south-west
  coast goes there and not to the town.
*/
const KOH_SICHANG_ZONES: readonly MapZone[] = [
  {
    id: 'tha-lang',
    name: { en: 'Tha Lang · town', th: 'ท่าล่าง · ตัวเมือง', zh: '塔朗码头 · 镇上' },
    center: { lat: 13.1600, lng: 100.8095 },
  },
  {
    id: 'khao-yai',
    name: { en: 'Tha Bon · Khao Yai', th: 'ท่าบน · เขาใหญ่', zh: '塔邦 · 考艾' },
    center: { lat: 13.1682, lng: 100.8067 },
  },
  {
    id: 'tha-wang',
    name: { en: 'Tha Wang · palace', th: 'ท่าวัง · พระราชวัง', zh: '塔旺 · 王宫' },
    center: { lat: 13.1491, lng: 100.8184 },
  },
  {
    id: 'tham-phang',
    name: { en: 'Tham Phang beach', th: 'หาดถ้ำพัง', zh: '探蓬海滩' },
    center: { lat: 13.1468, lng: 100.8035 },
  },
];

const ZONES: Partial<Record<AreaKey, readonly MapZone[]>> = {
  'koh-sichang': KOH_SICHANG_ZONES,
};

export function zonesFor(area: AreaKey): readonly MapZone[] {
  return ZONES[area] ?? [];
}

/*
  Squared distance on a local flat projection. The zones are a few
  kilometres apart, so scaling longitude by cos(latitude) is all the earth's
  curve needs here, and only the order of the distances matters.
*/
function nearness(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = a.lat - b.lat;
  const dLng = (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180);
  return dLat * dLat + dLng * dLng;
}

export function zoneOf(point: { lat: number; lng: number }, zones: readonly MapZone[]): MapZone | null {
  let best: MapZone | null = null;
  let bestD = Infinity;
  for (const zone of zones) {
    const d = nearness(point, zone.center);
    if (d < bestD) { best = zone; bestD = d; }
  }
  return best;
}

/** One summary per zone that holds at least one point, in the zones' order. */
export function zoneSummaries(
  points: readonly { lat: number; lng: number }[],
  zones: readonly MapZone[],
): ZoneSummary[] {
  const sums = new Map<string, { count: number; lat: number; lng: number }>();
  for (const point of points) {
    const zone = zoneOf(point, zones);
    if (!zone) continue;
    const s = sums.get(zone.id) ?? { count: 0, lat: 0, lng: 0 };
    sums.set(zone.id, { count: s.count + 1, lat: s.lat + point.lat, lng: s.lng + point.lng });
  }
  return zones.flatMap((zone) => {
    const s = sums.get(zone.id);
    return s ? [{ zone, count: s.count, lat: s.lat / s.count, lng: s.lng / s.count }] : [];
  });
}
