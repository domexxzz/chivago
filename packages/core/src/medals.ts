/**
 * Medals, for going to places.
 *
 * A medal is earned by CHECK-INS - the geofenced kind, inside a place's
 * 250 m fence with the second signal under it (docs/30). Self-issued stamps
 * (docs/29) are recorded, not scored, and they score nothing here either: a
 * medal a traveller could award themselves is a sticker.
 *
 * The rules are data. Every medal names the places it wants, or how many, or
 * which area it wants walked in full, and `medalsFor` is the only arithmetic
 * in the system - so a medal can be added by adding a row, and no screen
 * ever computes progress for itself. Progress is honest: "2 of 3" is two of
 * the three named places, and a medal's date is the check-in that finished
 * it. Nothing here is invented.
 */

import { areaOfPlace, type AreaKey } from './areas.ts';
import type { Bilingual } from './types.ts';
import type { ExploredPlace } from './visits.ts';

/** Which drawing the phone puts on the medal. Named for the thing, not the icon library. */
export type MedalMark = 'footprints' | 'compass' | 'waves' | 'trees' | 'palm' | 'campus' | 'route';

export type MedalRule =
  /** Every place named. */
  | { kind: 'places'; placeIds: readonly string[] }
  /** Any this-many different places. */
  | { kind: 'count'; places: number }
  /** Every place in the area, whatever the seed says that is. */
  | { kind: 'area'; area: AreaKey }
  /** A check-in in this many different areas. */
  | { kind: 'areas'; count: number };

export interface Medal {
  key: string;
  name: Bilingual;
  /** What to do, in one line - the condition, said to the traveller. */
  how: Bilingual;
  mark: MedalMark;
  rule: MedalRule;
}

/**
 * The catalogue. Real places by their seed ids; a typo here is caught by the
 * test that checks every named place exists.
 */
export const MEDALS: readonly Medal[] = [
  {
    key: 'first-steps',
    name: { en: 'First steps', th: 'ก้าวแรก', zh: '第一步' },
    how: { en: 'Check in at any one place.', th: 'เช็กอินที่ไหนก็ได้ 1 แห่ง', zh: '在任意一个地点签到。' },
    mark: 'footprints',
    rule: { kind: 'count', places: 1 },
  },
  {
    key: 'explorer',
    name: { en: 'Explorer', th: 'นักสำรวจ', zh: '探索者' },
    how: { en: 'Check in at three different places.', th: 'เช็กอิน 3 แห่งที่ต่างกัน', zh: '在三个不同的地点签到。' },
    mark: 'compass',
    rule: { kind: 'count', places: 3 },
  },
  {
    key: 'samui-coast',
    name: { en: 'Samui coast', th: 'ชายฝั่งสมุย', zh: '苏梅海岸' },
    how: { en: 'Chaweng Beach, Lamai Beach and Fisherman’s Village.', th: 'หาดเฉวง หาดละไม และหมู่บ้านชาวประมง', zh: '查汶海滩、拉迈海滩和渔人村。' },
    mark: 'waves',
    rule: { kind: 'places', placeIds: ['chaweng', 'lamai', 'fisherman'] },
  },
  {
    key: 'forest-and-water',
    name: { en: 'Forest and water', th: 'ป่าและสายน้ำ', zh: '森林与流水' },
    how: { en: 'Na Muang Waterfall and Thong Krut Mangrove.', th: 'น้ำตกหน้าเมืองและป่าชายเลนท้องกรูด', zh: '那蒙瀑布和通卡鲁红树林。' },
    mark: 'trees',
    rule: { kind: 'places', placeIds: ['namuang', 'mangrove'] },
  },
  {
    key: 'all-of-samui',
    // 'ทั่วเกาะ' was unambiguous while Samui was the only island. Ko Sichang is an
    // island too, and the two medals sit in the same list.
    name: { en: 'All of Samui', th: 'ทั่วเกาะสมุย', zh: '走遍苏梅岛' },
    how: { en: 'Every place on Koh Samui.', th: 'ทุกสถานที่บนเกาะสมุย', zh: '苏梅岛上的每一个地点。' },
    mark: 'palm',
    rule: { kind: 'area', area: 'samui' },
  },
  /*
    Ko Sichang had no medal of its own until 14 December, while Samui had three
    and KU Sriracha one. Every medal here names places already in the seed; the
    test that checks named places exist is what keeps that honest.

    The three are not one bay. Tham Phang is on the west coast (13.1454,
    100.8068); the palace (13.1491, 100.8184) and the museum (13.1522, 100.8147)
    are on the east, about 1.3 km away. So the medal is named for what the three
    are - the island's landmarks - and not for a shoreline they do not share.

    The profile grid draws these from `mark`, so both have their icon already.
    The big PNG on the Medals screen does not exist for either yet, and both
    fall through `MEDAL_ART[key] ?? FALLBACK_MEDAL` until somebody draws them.
    They are deliberately not pointed at Samui's medal art, which is a palm, a
    hibiscus and a conical green island - a different award, not this one.
  */
  {
    key: 'sichang-landmarks',
    name: { en: 'Sichang landmarks', th: 'หมุดหมายสีชัง', zh: '锡昌地标' },
    how: {
      en: 'Phra Chudadhuj Palace, Cholatassathan Museum and Tham Phang Beach.',
      th: 'พระจุฑาธุชราชฐาน พิพิธภัณฑ์ชลทัศนสถาน และหาดถ้ำพัง',
      zh: '朱他突王宫、乔拉塔沙坦博物馆和探蓬海滩。',
    },
    mark: 'compass',
    rule: { kind: 'places', placeIds: ['sc-palace', 'sc-marinestation', 'sc-thamphang'] },
  },
  {
    key: 'all-of-sichang',
    name: { en: 'All of Sichang', th: 'ทั่วเกาะสีชัง', zh: '走遍锡昌岛' },
    how: { en: 'Every place on Ko Sichang.', th: 'ทุกสถานที่บนเกาะสีชัง', zh: '锡昌岛上的每一个地点。' },
    mark: 'palm',
    rule: { kind: 'area', area: 'koh-sichang' },
  },
  {
    key: 'all-of-campus',
    name: { en: 'All of the campus', th: 'ทั่วแคมปัส', zh: '走遍校园' },
    how: { en: 'Every place at KU Sriracha.', th: 'ทุกสถานที่ใน มก. ศรีราชา', zh: 'KU 是拉差校区的每一个地点。' },
    mark: 'campus',
    rule: { kind: 'area', area: 'ku-sriracha' },
  },
  {
    key: 'hopper',
    name: { en: 'Hopper', th: 'ข้ามพื้นที่', zh: '跨区行者' },
    // Said 'on the island and at the campus' while there was one of each. There
    // are five areas now - two islands and three campuses - and the rule below
    // never cared which two they were. The line now says what the rule does.
    how: {
      en: 'Check in in two different areas.',
      th: 'เช็กอินในสองพื้นที่ที่ต่างกัน',
      zh: '在两个不同的区域签到。',
    },
    mark: 'route',
    rule: { kind: 'areas', count: 2 },
  },
];

/** What progress counts in - places for most medals, areas for the hopper. */
export type MedalUnit = 'places' | 'areas';

export interface MedalState {
  key: string;
  name: Bilingual;
  how: Bilingual;
  mark: MedalMark;
  earned: boolean;
  /** The check-in that finished it. Null until then. */
  earnedAt: string | null;
  progress: { done: number; total: number; unit: MedalUnit };
}

/** The basis, stated on the screen rather than assumed. */
export const MEDALS_BASIS: Bilingual = {
  en: 'Earned by checking in inside a place’s 250 m fence. Self-issued stamps do not count.',
  th: 'ได้จากการเช็กอินในรั้ว 250 ม. ของสถานที่ แสตมป์ที่บันทึกเองไม่นับ',
  zh: '在地点 250 米围栏范围内签到即可获得。自行记录的印章不计。',
};

/** As much of a place as a rule needs: which one, and where. */
export interface MedalPlace {
  id: string;
  province: string;
  /**
   * Where it is. The province alone stopped being enough when Koh Sichang
   * opened in Chon Buri beside the Si Racha campus, so an area is decided by
   * the frame a place stands in - see `areaOfPlace`.
   */
  lat: number;
  lng: number;
}

interface Outcome {
  done: number;
  total: number;
  earnedAt: string | null;
}

/**
 * Every medal, with where the traveller stands on each.
 *
 * `explored` is what `/explored` says - each place once, with how it was
 * reached. Only `checkin` counts; a stamp is not a visit anyone checked.
 */
export function medalsFor(
  explored: readonly ExploredPlace[],
  places: readonly MedalPlace[],
): MedalState[] {
  const known = new Map(places.map((p) => [p.id, p]));
  const visits = explored
    .filter((e) => e.how === 'checkin' && known.has(e.placeId))
    .sort((a, b) => a.firstAt.localeCompare(b.firstAt));
  const at = new Map(visits.map((v) => [v.placeId, v.firstAt]));

  return MEDALS.map((m) => {
    const o = resolve(m.rule, visits, at, known);
    return {
      key: m.key,
      name: m.name,
      how: m.how,
      mark: m.mark,
      earned: o.earnedAt !== null,
      earnedAt: o.earnedAt,
      progress: { done: o.done, total: o.total, unit: m.rule.kind === 'areas' ? 'areas' : 'places' },
    };
  });
}

function resolve(
  rule: MedalRule,
  visits: readonly ExploredPlace[],
  at: ReadonlyMap<string, string>,
  known: ReadonlyMap<string, MedalPlace>,
): Outcome {
  switch (rule.kind) {
    case 'count': {
      const done = Math.min(visits.length, rule.places);
      // Earliest first, so the date is the visit that made the number.
      return { done, total: rule.places, earnedAt: visits.length >= rule.places ? visits[rule.places - 1]!.firstAt : null };
    }
    case 'places':
      return ofPlaces(rule.placeIds, at);
    case 'area':
      return ofPlaces([...known.values()].filter((p) => areaOfPlace(p) === rule.area).map((p) => p.id), at);
    case 'areas': {
      const firstIn = new Map<AreaKey, string>();
      for (const v of visits) {
        const area = areaOfPlace(known.get(v.placeId)!);
        if (!firstIn.has(area)) firstIn.set(area, v.firstAt);
      }
      const dates = [...firstIn.values()].sort();
      const done = Math.min(dates.length, rule.count);
      return { done, total: rule.count, earnedAt: dates.length >= rule.count ? dates[rule.count - 1]! : null };
    }
  }
}

/** Named places: how many have a check-in, and the last of those check-ins. */
function ofPlaces(ids: readonly string[], at: ReadonlyMap<string, string>): Outcome {
  const dates = ids.flatMap((id) => (at.has(id) ? [at.get(id)!] : [])).sort();
  const total = ids.length;
  const done = dates.length;
  return { done, total, earnedAt: total > 0 && done === total ? dates[total - 1]! : null };
}

export function medalSummary(medals: readonly MedalState[]): { earned: number; total: number } {
  return { earned: medals.filter((m) => m.earned).length, total: medals.length };
}

/** What `/medals` answers with: every medal, the count, and the basis. */
export interface MedalsView {
  medals: MedalState[];
  earned: number;
  total: number;
  basis: Bilingual;
}

export function medalsView(explored: readonly ExploredPlace[], places: readonly MedalPlace[]): MedalsView {
  const medals = medalsFor(explored, places);
  return { medals, ...medalSummary(medals), basis: MEDALS_BASIS };
}

/**
 * What a check-in just finished: earned now, not earned before. The phone
 * compares two of the server's answers; it never computes a medal itself.
 */
export function newlyEarned(before: readonly MedalState[], after: readonly MedalState[]): MedalState[] {
  const had = new Set(before.filter((m) => m.earned).map((m) => m.key));
  return after.filter((m) => m.earned && !had.has(m.key));
}
