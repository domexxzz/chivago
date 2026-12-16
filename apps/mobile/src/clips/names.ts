/**
 * What the thing people post here is called.
 *
 * A SPARK is what stands on the page once it is posted. It may be a clip, a
 * photo or a written card. A CLIP is the film inside one, while it is being
 * filmed, cut, played or sent. So "Post a Spark", and "Use this clip".
 *
 * The name is Latin in all three languages, as Gashapon is: translating it
 * would make two names for one thing, and the Thai or Chinese reader would not
 * recognise what anybody else calls it. The verb around it stays in the
 * reader's language, because that part is a description.
 *
 * Somebody who opens a shared link has never met the name, so the link's
 * preview and the story card still say "clip".
 */
import type { Bilingual } from '@chivago/core';

export const POST_A_SPARK: Bilingual = { en: 'Post a Spark', th: 'ลง Spark', zh: '发布 Spark' };
export const WATCH_SPARKS: Bilingual = { en: 'Watch Sparks', th: 'ดู Sparks', zh: '观看 Sparks' };
/** On a clip, and in the panel about its song: film one of your own to the same one. */
export const USE_SOUND: Bilingual = { en: 'Use this sound', th: 'ใช้เสียงนี้', zh: '使用此声音' };
