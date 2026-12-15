/**
 * Filming briefs for content creators, and the quests they can become.
 *
 * CHV-34 asks for content that turns into a quest, in three categories the
 * ticket fixes: picking up rubbish, looking after nature, looking after
 * wildlife. CHV-32a asks for how-to-travel content. One brief each, so the
 * creator space (docs/85) opens with something to film rather than a form.
 *
 * A BRIEF IS NOT A QUEST. Anybody can film one today and post it. It becomes a
 * quest - arrival checked, EXP released - only when a host has agreed to look
 * at the work, because an EXP nobody can approve is a promise that never
 * arrives. `OPEN_CREATOR_CODES` is that agreement written down, and it is
 * empty because nobody has been asked yet. The drop-off points ship the same
 * way and for the same reason.
 *
 * TO OPEN ONE: a host says yes, its code goes in the list, and an operator
 * runs `POST /internal/open-area`. Nothing else changes; the creator screen
 * asks the API which codes are live and draws the rest as still waiting.
 *
 * NO MONEY, ANYWHERE. The app takes none, so it cannot pass any on, and a
 * brief must not hint that it will. That half of the ticket is CHV-32b.
 */

import type { Bilingual, Quest } from './types.ts';

export const CREATOR_THEMES = ['clean-up', 'nature', 'wildlife', 'how-to'] as const;
export type CreatorTheme = (typeof CREATOR_THEMES)[number];

export interface CreatorBrief {
  code: string;
  theme: CreatorTheme;
  name: Bilingual;
  where: Bilingual;
  /** A seeded place's own coordinate. Never typed in by hand. */
  lat: number;
  lng: number;
  minutes: number;
  rewardExp: number;
  /** What to film, in order. */
  shots: readonly Bilingual[];
  /** What the words under it have to say. */
  caption: Bilingual;
  /** The thing not to do while filming. */
  care: Bilingual;
}

const CREATOR_RADIUS_M = 120;
const CREATOR_EXP = 100;

export const CREATOR_BRIEFS: readonly CreatorBrief[] = [
  {
    code: 'CC-01',
    theme: 'clean-up',
    name: { en: 'One bag, told straight', th: 'หนึ่งถุง เล่าตามจริง', zh: '一袋垃圾，如实讲述' },
    where: { en: 'Tham Phang Beach', th: 'หาดถ้ำพัง', zh: '探蓬海滩' },
    lat: 13.1454, lng: 100.806835,
    minutes: 45, rewardExp: CREATOR_EXP,
    shots: [
      { en: 'The spot before you start', th: 'มุมเดิมก่อนเริ่มเก็บ', zh: '开始前的同一角度' },
      { en: 'The same spot afterwards', th: 'มุมเดิมหลังเก็บเสร็จ', zh: '清理后的同一角度' },
      { en: 'What you collected, with the bag closed', th: 'ของที่เก็บได้ มัดปากถุงแล้ว', zh: '收集到的垃圾，袋口已扎好' },
    ],
    caption: {
      en: 'Say how much you picked up and where. One bag is one bag, not a clean beach.',
      th: 'บอกว่าเก็บได้เท่าไร ตรงไหน หนึ่งถุงคือหนึ่งถุง ยังไม่ใช่ทั้งหาด',
      zh: '写明捡了多少、在哪里捡。一袋就是一袋，不代表整片海滩都干净了。',
    },
    care: {
      en: 'Wear gloves. Leave needles, chemicals and anything heavy for the municipality.',
      th: 'ใส่ถุงมือ เข็ม สารเคมี และของหนัก ปล่อยให้เทศบาลจัดการ',
      zh: '请戴手套。针头、化学品和重物请交给市政处理。',
    },
  },
  {
    code: 'CC-02',
    theme: 'nature',
    name: { en: 'Something worth keeping', th: 'สิ่งที่อยากให้อยู่ต่อ', zh: '值得留下的风景' },
    where: { en: 'Phra Chudadhuj Palace', th: 'พระจุฑาธุชราชฐาน', zh: '朱他突王宫' },
    lat: 13.14909, lng: 100.818436,
    minutes: 45, rewardExp: CREATOR_EXP,
    shots: [
      { en: 'One wide shot: where this is', th: 'ภาพกว้างหนึ่งภาพ ให้รู้ว่าที่ไหน', zh: '一张全景，交代地点' },
      { en: 'One close shot: a tree, a stone, the light', th: 'ภาพใกล้หนึ่งภาพ ต้นไม้ ก้อนหิน หรือแสง', zh: '一张特写：树、石头或光线' },
    ],
    caption: {
      en: 'Say one thing a visitor can do to leave it as it is.',
      th: 'บอกหนึ่งอย่างที่คนมาเที่ยวทำได้ เพื่อให้ที่นี่ยังเป็นแบบนี้',
      zh: '写一件游客能做到的事，让这里保持原样。',
    },
    care: {
      en: 'Stay on the path. Pick nothing, carve nothing, move nothing for the shot.',
      th: 'อยู่บนทางเดิน ไม่เด็ด ไม่ขีดเขียน ไม่ย้ายอะไรเพื่อให้ได้ภาพ',
      zh: '走在步道上。不采摘、不刻画，也不要为了拍照移动任何东西。',
    },
  },
  {
    code: 'CC-03',
    theme: 'wildlife',
    name: { en: 'Wild neighbours, from a distance', th: 'เพื่อนบ้านสัตว์ป่า จากระยะห่าง', zh: '野生邻居，远远相望' },
    where: { en: 'Cholatassana Museum', th: 'พิพิธภัณฑ์ชลทัศนสถาน', zh: '乔拉塔沙坦博物馆' },
    lat: 13.1521963, lng: 100.8147057,
    minutes: 45, rewardExp: CREATOR_EXP,
    shots: [
      { en: 'The animal, zoomed in from where you stand', th: 'ตัวสัตว์ ซูมจากจุดที่ยืน ไม่เดินเข้าไป', zh: '站在原地，用变焦拍动物' },
      { en: 'The place it lives in, without the animal', th: 'ที่อยู่ของมัน โดยไม่ต้องมีตัวสัตว์', zh: '它的栖息环境，不必拍到动物' },
    ],
    caption: {
      en: 'Say you kept your distance and did not feed it. Leave out where a nest is.',
      th: 'บอกว่าถ่ายจากระยะห่างและไม่ได้ให้อาหาร ไม่บอกตำแหน่งรัง',
      zh: '写明保持了距离、没有投喂。不要透露巢穴位置。',
    },
    care: {
      en: 'If it looks at you or moves off, you are too close. No flash, no drone, no food.',
      th: 'ถ้ามันหันมามองหรือขยับหนี แปลว่าใกล้ไป ไม่ใช้แฟลช ไม่บินโดรน ไม่ให้อาหาร',
      zh: '如果它看向你或走开，说明你太近了。不用闪光灯、无人机，也不投喂。',
    },
  },
  {
    code: 'CC-04',
    theme: 'how-to',
    name: { en: 'Your first hour on the island', th: 'ชั่วโมงแรกบนเกาะ', zh: '上岛第一小时' },
    where: { en: 'Tha Lang pier', th: 'ท่าล่าง', zh: '塔朗码头' },
    lat: 13.161443, lng: 100.810441,
    minutes: 30, rewardExp: CREATOR_EXP,
    shots: [
      { en: 'What you see stepping off the boat', th: 'ภาพแรกตอนก้าวลงจากเรือ', zh: '下船后看到的第一眼' },
      { en: 'The way from the pier to where you are going', th: 'ทางจากท่าเรือไปที่ที่คุณจะไป', zh: '从码头到目的地的路' },
      { en: 'One thing you wish somebody had told you', th: 'หนึ่งอย่างที่อยากให้มีคนบอกก่อนมา', zh: '一件你希望早点知道的事' },
    ],
    caption: {
      en: 'Put the date you filmed. Prices and boat times change, so say "that day".',
      th: 'ใส่วันที่ถ่าย ราคาและเวลาเรือเปลี่ยนได้ ให้เขียนว่า “วันนั้น”',
      zh: '注明拍摄日期。价格和船班会变，请写“当天”。',
    },
    care: {
      en: 'Ask before filming a face, and keep number plates out of the frame.',
      th: 'ขอก่อนถ่ายหน้าใคร และอย่าให้ติดป้ายทะเบียนรถ',
      zh: '拍人脸前先征得同意，避免拍到车牌。',
    },
  },
];

/** Briefs a named host has agreed to review. Empty until somebody says yes. */
export const OPEN_CREATOR_CODES: readonly string[] = [];

const CREATOR_CODE = /^CC-\d{2}$/i;

export const isCreatorCode = (code: string): boolean => CREATOR_CODE.test(code);

export const creatorBrief = (code: string): CreatorBrief | null =>
  CREATOR_BRIEFS.find((b) => b.code === code.toUpperCase()) ?? null;

export const creatorQuest = (brief: CreatorBrief, host: Quest['host']): Quest => ({
  id: `q-${brief.code.toLowerCase()}`,
  code: brief.code,
  name: brief.name,
  where: brief.where,
  duration: {
    en: `${brief.minutes} min`, th: `${brief.minutes} นาที`, zh: `${brief.minutes} 分钟`,
  },
  rewardPoints: 0,
  rewardExp: brief.rewardExp,
  rewardCurrency: 'trip',
  host,
  kind: 'today',
  lat: brief.lat,
  lng: brief.lng,
  geofenceRadiusM: CREATOR_RADIUS_M,
});

/** The quests to publish: the opened briefs, and today there are none. */
export const creatorQuests = (
  host: Quest['host'],
  open: readonly string[] = OPEN_CREATOR_CODES,
): Quest[] => CREATOR_BRIEFS.filter((b) => open.includes(b.code)).map((b) => creatorQuest(b, host));

/**
 * The hashtag that ties a post to a brief: `#CC01`.
 *
 * In the words of the post rather than in a column. The creator can see it,
 * remove it, or type it themselves, and the feed needed no migration. It is a
 * label the author chose and never evidence of anything - a quest is completed
 * by a host, not by a hashtag.
 */
export const creatorTag = (code: string): string => `#${code.toUpperCase().replace('-', '')}`;

export function creatorCodeIn(body: string): string | null {
  const found = /#CC(\d{2})(?!\d)/i.exec(body);
  return found ? creatorBrief(`CC-${found[1]}`)?.code ?? null : null;
}
