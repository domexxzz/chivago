/**
 * Where somebody is, in words, for the people who have to go and find them.
 *
 * From the spots the product already knows, so an area that opens brings its
 * own names. The list this replaces was typed into server.ts and had no Koh
 * Sichang in it: every alert from the island said "KU Sriracha, 13.0 km".
 *
 * THE REGION IS SAID FIRST, AND ONLY WHEN THEY ARE IN IT OR WITHIN ABOUT TWO
 * KILOMETRES (the margin `inArea` allows: a boat just off the pier is still a
 * Koh Sichang rescue). The nearest known spot to somebody halfway across on the
 * ferry is over open water, so outside every region the sentence opens with
 * that and gives the spot as a distance, not a place they are at. The
 * coordinates beside it are always the real answer.
 */

import { AREAS, SEED_PLACES, inArea, type Localised } from '@chivago/core';
import { KOH_SICHANG_ATTRACTIONS } from './bootstrap-koh-sichang.ts';
import { distanceMetres } from './quest-service.ts';

interface Point { lat: number; lng: number }
interface Spot extends Point { name: Localised }
interface Region { name: Localised; has: (at: Point) => boolean; spots: Spot[] }

/** The town around the Si Racha campus and the island ferry. Not an area of the app, and somebody can still fall there. */
const SI_RACHA: Spot = { lat: 13.1737, lng: 100.9312, name: { en: 'the town centre', th: 'ใจกลางเมือง', zh: '市中心' } };
const TOWN_RADIUS_M = 3_000;

/** On Samui's north coast, seven kilometres from the nearest place in the seed. */
const MAENAM: Spot = { lat: 9.5701, lng: 99.9964, name: { en: 'Maenam Beach', th: 'หาดแม่น้ำ', zh: '湄南海滩' } };

const POSITION_UNKNOWN: Localised = { en: 'Position unknown', th: 'ไม่ทราบตำแหน่ง', zh: '位置未知' };

/** Read when asked, not when loaded: `bootstrap-koh-sichang.ts` may still be loading when this file is. */
function regions(): Region[] {
  const known: Spot[] = [
    ...SEED_PLACES,
    ...KOH_SICHANG_ATTRACTIONS.map((a) => ({ lat: a.lat, lng: a.lng, name: { en: a.nameEn, th: a.nameTh, zh: a.nameZh } })),
    MAENAM,
  ];
  return [
    ...AREAS.map((area) => ({
      name: area.name,
      has: (at: Point) => inArea(area, at),
      spots: known.filter((spot) => inArea(area, spot)),
    })),
    {
      name: { en: 'Si Racha', th: 'ศรีราชา', zh: '是拉差' },
      has: (at: Point) => distanceMetres(at, SI_RACHA) <= TOWN_RADIUS_M,
      spots: [SI_RACHA],
    },
  ];
}

/** "120 m", "ม." and "米"; kilometres to one place from a thousand metres up. */
function far(metres: number): Localised {
  const whole = Math.round(metres);
  if (whole < 1000) return { en: `${whole} m`, th: `${whole} ม.`, zh: `${whole} 米` };
  const km = (whole / 1000).toFixed(1);
  return { en: `${km} km`, th: `${km} กม.`, zh: `${km} 公里` };
}

/** Two numbers that are somewhere on the globe. Anything else is a phone with no fix to give. */
export function isOnEarth<T extends { lat?: unknown; lng?: unknown }>(at: T | null | undefined): at is T & Point {
  return typeof at?.lat === 'number' && Math.abs(at.lat) <= 90
    && typeof at.lng === 'number' && Math.abs(at.lng) <= 180;
}

export function whereIs(lat: number | null, lng: number | null): Localised {
  const at = { lat, lng };
  if (!isOnEarth(at)) return POSITION_UNKNOWN;
  const all = regions();
  const inside = all.find((region) => region.has(at));
  const [nearest] = (inside ? [inside] : all)
    .flatMap(({ name, spots }) => spots.map((spot) => ({ region: name, spot: spot.name, metres: distanceMetres(at, spot) })))
    .sort((a, b) => a.metres - b.metres);
  if (!nearest) return inside?.name ?? POSITION_UNKNOWN;

  const { region, spot } = nearest;
  const d = far(nearest.metres);
  return inside
    ? {
      en: `${region.en}, ${d.en} from ${spot.en}`,
      th: `${region.th} ห่างจาก ${spot.th} ${d.th}`,
      zh: `${region.zh}，距${spot.zh} ${d.zh}`,
    }
    : {
      en: `Outside the mapped area, ${d.en} from ${spot.en}, ${region.en}`,
      th: `นอกพื้นที่ในแผนที่ ห่างจาก ${spot.th} ${region.th} ${d.th}`,
      zh: `地图范围外，距${region.zh}${spot.zh} ${d.zh}`,
    };
}
