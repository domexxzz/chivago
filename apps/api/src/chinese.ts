/**
 * Where the Chinese name of a place or a quest comes from.
 *
 * The tables hold English and Thai only, so every row reached the phone
 * without its Chinese even though the seed has it, and somebody reading the
 * app in Chinese met thirteen quests and eighteen places in English.
 *
 * The answer is looked up by the WORDS, not by the row's id. Rows on live are
 * edited by hand (see `repo.ts`), and a place renamed there must not carry the
 * Chinese of its old name: the pair stops matching, and the reader gets the
 * English, which is what they had before.
 *
 * NOT FOR ANYTHING SIGNED OR HASHED. Statements and evidence packs keep the two
 * languages they were issued with.
 */

import { SEED_PLACES, SEED_QUESTS, type Localised } from '@chivago/core';
import { KOH_SICHANG_ATTRACTIONS } from './bootstrap-koh-sichang.ts';

const pair = (en: string, th: string): string => `${en}\n${th}`;

const written = (): Localised[] => [
  ...SEED_PLACES.flatMap((p) => [p.name, p.blurb]),
  ...SEED_QUESTS.flatMap((q) => [q.name, q.where, q.duration]),
  ...KOH_SICHANG_ATTRACTIONS.flatMap((a) => [
    { en: a.nameEn, th: a.nameTh, zh: a.nameZh },
    { en: a.descriptionEn, th: a.descriptionTh, zh: a.descriptionZh },
  ]),
];

/** Made on first use: `bootstrap-koh-sichang.ts` may still be loading when this file is. */
let book: ReadonlyMap<string, string> | null = null;
const chinese = (): ReadonlyMap<string, string> => {
  book ??= new Map(written().flatMap(({ en, th, zh }) => (zh ? [[pair(en, th), zh] as const] : [])));
  return book;
};

/** The two languages a row holds, and the Chinese for exactly those words when somebody has written it. */
export function inThree(en: string, th: string): Localised {
  const zh = chinese().get(pair(en, th));
  return zh === undefined ? { en, th } : { en, th, zh };
}
