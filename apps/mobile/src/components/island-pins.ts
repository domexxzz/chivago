/**
 * What the drawn island names: one pin per place, or one per quest spot.
 *
 * THE TWO NEVER SHARE A SCREEN. Places, shops, bins and quests used to land on
 * one map at one size - 38 pins on Ko Sichang, 25 of them under another pin.
 * The island shows places, or it shows quests, and the traveller says which.
 */

import { areaByKey, isShoreStretch, type Bilingual } from '@chivago/core';
import { t } from '../i18n/locale.ts';
import { toIsland } from './island-metres.ts';

export interface IslandPin {
  id: string;
  name: string;
  /** Where the name's dot stands, in the model's metres. */
  x: number;
  z: number;
  /** The concierge named it in an answer; it wears gold, as it does on the road map. */
  marked?: boolean;
}

export interface IslandQuestPin extends IslandPin {
  questIds: string[];
  /** Every spot under this one name, so a grouped shoreline still shows where. */
  spots: [number, number][];
}

type Spot = { id: string; name: Bilingual; lat: number; lng: number };

/**
 * Names short enough for a map, in the order the island should spend its room
 * on them. The first eight are the ones a visitor comes for and are all that
 * is named while the whole island is showing. A place that is not here keeps
 * its full name and comes after these.
 */
const SHORT: [string, { en: string; th: string; zh: string }][] = [
  ['sc-pier', { en: 'Tha Lang pier', th: 'ท่าเรือท่าล่าง', zh: '塔朗码头' }],
  ['sc-palace', { en: 'Palace', th: 'พระจุฑาธุชราชฐาน', zh: '朱他突王宫' }],
  ['sc-thamphang', { en: 'Tham Phang', th: 'หาดถ้ำพัง', zh: '探蓬海滩' }],
  ['sc-chao-pho-khao-yai', { en: 'Khao Yai Shrine', th: 'ศาลเจ้าพ่อเขาใหญ่', zh: '考艾神庙' }],
  ['sc-chong-khao-khat', { en: 'Khao Khat', th: 'ช่องเขาขาด', zh: '考卡山口' }],
  ['sc-atsadang-bridge', { en: 'Atsadang Bridge', th: 'สะพานอัษฎางค์', zh: '阿萨当桥' }],
  ['sc-wat-tham-yai-prik', { en: 'Tham Yai Prik', th: 'วัดถ้ำยายปริก', zh: '探艾皮寺' }],
  ['sc-marinestation', { en: 'Museum', th: 'พิพิธภัณฑ์', zh: '博物馆' }],
  ['sc-buddha-footprint', { en: 'Buddha Footprint', th: 'รอยพระพุทธบาท', zh: '佛足印' }],
  ['sc-kuan-yin-shrine', { en: 'Kuan Yin', th: 'เจ้าแม่กวนอิม', zh: '观音庙' }],
  ['sc-wat-chuthathit', { en: 'Wat Chuthathit', th: 'วัดจุฑาทิศ', zh: '朱塔提寺' }],
  ['sc-wat-atsadang', { en: 'Atsadang Nimit', th: 'วัดอัษฎางคนิมิตร', zh: '阿萨当寺' }],
  ['sc-shops', { en: 'Shop row', th: 'ย่านร้านค้า', zh: '商店街' }],
  ['sc-laem-chakraphong', { en: 'Laem Chakraphong', th: 'แหลมจักรพงษ์', zh: '差卡蓬角' }],
  ['sc-phra-lueang-chakraphong', { en: 'Phra Lueang', th: 'พระเหลือง', zh: '黄佛' }],
  ['sc-hospital', { en: 'Hospital', th: 'โรงพยาบาล', zh: '医院' }],
  ['sc-koniix-garden-cottage', { en: 'Koniix', th: 'Koniix', zh: 'Koniix' }],
  ['sc-ko-kham-yai', { en: 'Ko Kham Yai', th: 'เกาะขามใหญ่', zh: '大康岛' }],
];
const SHORT_NAMES = new Map(SHORT);
const ORDER = new Map(SHORT.map(([id], index) => [id, index]));

/** Every landmark's short name in the reader's language, most wanted first. The model knows where each one stands. */
export const landmarkNames = (): { id: string; name: string }[] => SHORT.map(([id, name]) => ({ id, name: t(name) }));

/** Quests this close together are one place to stand, so one pin. */
const SAME_SPOT_M = 60;

const NONE: ReadonlySet<string> = new Set();

export function islandPlacePins(places: readonly Spot[], island: string, marked: ReadonlySet<string> = NONE): IslandPin[] {
  if (!areaByKey(island as Parameters<typeof areaByKey>[0])) return [];
  const last = SHORT.length;
  return places
    .flatMap((place) => {
      const at = toIsland(island, place.lng, place.lat);
      if (!at) return [];
      const pin: IslandPin = { id: place.id, name: t(SHORT_NAMES.get(place.id) ?? place.name), x: at[0], z: at[1] };
      return [marked.has(place.id) ? { ...pin, marked: true } : pin];
    })
    .sort((a, b) => Number(b.marked ?? false) - Number(a.marked ?? false)
      || (ORDER.get(a.id) ?? last) - (ORDER.get(b.id) ?? last));
}

/**
 * The one shop somebody picked, in the search or the list. The island names
 * places and leaves shops to the list under it, so without this a picked shop
 * opened its card and the map had nothing to show for it.
 */
export function islandShopPin(
  shop: { id: string; name: string; lat: number | null; lng: number | null } | null, island: string,
): IslandPin | null {
  if (!shop || shop.lat === null || shop.lng === null) return null;
  const at = toIsland(island, shop.lng, shop.lat);
  return at ? { id: shop.id, name: shop.name, x: at[0], z: at[1] } : null;
}

export function islandQuestPins(quests: readonly Spot[], island: string): IslandQuestPin[] {
  const placed = quests.flatMap((quest) => {
    const at = toIsland(island, quest.lng, quest.lat);
    return at ? [{ quest, at }] : [];
  });

  const groups = placed.reduce<(typeof placed)[]>((all, item) => {
    const shore = isShoreStretch(item.quest.id);
    const index = all.findIndex(([first]) => shore
      ? isShoreStretch(first!.quest.id)
      : !isShoreStretch(first!.quest.id)
        && Math.hypot(first!.at[0] - item.at[0], first!.at[1] - item.at[1]) < SAME_SPOT_M);
    return index < 0 ? [...all, [item]] : all.map((group, i) => (i === index ? [...group, item] : group));
  }, []);

  return groups.map((group) => {
    const middle = group[Math.floor(group.length / 2)]!;
    const n = group.length;
    const name = n === 1
      ? t(middle.quest.name)
      : isShoreStretch(middle.quest.id)
        ? t({ en: `Shoreline cleanup · ${n} stretches`, th: `เก็บขยะชายฝั่ง · ${n} ช่วง`, zh: `海岸清洁 · ${n} 段` })
        : t({ en: `${n} quests here`, th: `${n} เควสต์ตรงนี้`, zh: `此处 ${n} 个任务` });
    return {
      id: group[0]!.quest.id,
      name,
      x: middle.at[0],
      z: middle.at[1],
      questIds: group.map((item) => item.quest.id),
      spots: group.map((item) => item.at),
    };
  });
}
