/**
 * Songs to film to, every one of them licensed for exactly that.
 *
 * All are CC BY 4.0: free to use, to cut and to pass on, in an app that earns
 * money too, for as long as whoever made it is named where a person who wants
 * to know can find it. So the name cannot stay on the page where the song was
 * chosen. It goes up with the clip, and everybody who watches can open it.
 *
 * A SONG LEAVES THE SHEET, AND NEVER THIS LIST. Clips already posted keep the
 * key alone. Delete the entry and they go on playing the song without saying
 * whose it is, which is the one thing the licence does not allow.
 *
 * CHOSEN FOR HOW MANY PEOPLE HAVE FILMED TO THEM, most first. The counts and
 * where they were read are in apps/mobile/public/media/songs/README.md.
 */

import type { Localised } from './types.ts';

export interface Song {
  key: string;
  /** A name, so it is the same in every language. */
  title: string;
  artist: string;
  /** The composer's own site, which the licence line has to carry. */
  site: string;
  /** The composer's page for this song. */
  page: string;
  /** What people do to it. */
  idea: Localised;
}

export const SONG_LICENCE = {
  name: 'Creative Commons: By Attribution 4.0',
  short: 'CC BY 4.0',
  url: 'https://creativecommons.org/licenses/by/4.0/',
} as const;

const byKevinMacLeod = (key: string, title: string, isrc: string, idea: Localised): Song => ({
  key, title, idea, artist: 'Kevin MacLeod', site: 'incompetech.com',
  page: `https://incompetech.com/music/royalty-free/index.html?isrc=${isrc}`,
});

export const SONGS: readonly Song[] = [
  byKevinMacLeod('monkeys-spinning-monkeys', 'Monkeys Spinning Monkeys', 'USUAN1400011', {
    en: 'Animals, and things going wrong', th: 'สัตว์น่ารัก หรือเรื่องเปิ่น ๆ', zh: '萌宠和搞笑瞬间',
  }),
  byKevinMacLeod('sneaky-snitch', 'Sneaky Snitch', 'USUAN1100772', {
    en: 'Tiptoe, hide, be up to something', th: 'ย่องเบา แอบทำอะไรสักอย่าง', zh: '蹑手蹑脚，偷偷行动',
  }),
  byKevinMacLeod('fluffing-a-duck', 'Fluffing a Duck', 'USUAN1100768', {
    en: 'A dance challenge', th: 'ชาเลนจ์เต้น', zh: '舞蹈挑战',
  }),
  byKevinMacLeod('pixel-peeker-polka', 'Pixel Peeker Polka - faster', 'USUAN1100833', {
    en: 'In a rush, with everything sped up', th: 'วิ่งวุ่น หรือภาพเร่งความเร็ว', zh: '手忙脚乱，画面加速',
  }),
  byKevinMacLeod('local-forecast-elevator', 'Local Forecast - Elevator', 'USUAN1300012', {
    en: 'Waiting, for a ferry say', th: 'ยืนรอ เช่นรอเรือ', zh: '等待，比如等船',
  }),
];

const byKey = new Map(SONGS.map((song) => [song.key, song]));

/** The song a key stands for. Null for a tune of ours, somebody's own file, or anything that is not a key. */
export const songOf = (key: unknown): Song | null => (typeof key === 'string' ? byKey.get(key) ?? null : null);

/** The credit in the composer's own wording, to be pasted under a video somewhere else. */
export const songCredit = ({ title, artist, site }: Song): string =>
  `"${title}" ${artist} (${site})\nLicensed under ${SONG_LICENCE.name}\n${SONG_LICENCE.url}`;
