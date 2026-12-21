/**
 * The short profile a business fills in so travellers can find it - and
 * nothing else.
 *
 * WHY THIS EXISTS. Signing up as a place to stay used to drop an operator in
 * front of a booking system: room types, rate plans, a nightly calendar,
 * cancellation policies. Eleven things had to be true before anybody could see
 * the hotel at all, and a property that had done none of them was invisible
 * rather than merely unbookable. A restaurant got the other extreme - a shop
 * form with a map pin and no sense of what was still missing.
 *
 * Neither is what a business asks for first. What they ask for first is to be
 * SEEN: a picture, a sentence about the place, and a way to be reached. So
 * that is what this module names, and it names it once for every kind of
 * business, because a guesthouse and a noodle shop want the same four things
 * and should not be asked for them by two different screens in two different
 * orders.
 *
 * WHAT THIS IS NOT.
 *
 *   NOT A GATE. `promoteReady` does not decide who travellers can see - the
 *   business's own `active` switch does, exactly as before. Nothing here
 *   hides a profile that is already live, because a shop listed last year
 *   with no description would vanish the day this shipped. It is a checklist
 *   the owner reads, not a rule the server enforces.
 *
 *   NOT BOOKING. A complete promotion profile sells nothing and reserves
 *   nothing. A hotel that finishes this is findable and callable; taking
 *   money for a room is a different build with different promises, and the
 *   copy here never implies otherwise.
 *
 *   NOT VERIFIED. Every field is typed by the owner. A phone number that
 *   reaches nobody is still a phone number as far as this file knows.
 */

import type { Bilingual } from './types.ts';

/* ------------------------------------------------------------------ LINE -- */

/**
 * How much typing the LINE field accepts before it stops reading.
 *
 * Generous, and deliberately not the length of a LINE ID. Operators paste the
 * whole add-friend link as often as they type the ID, and those links carry a
 * tracking tail; a cap set at the ID's own 20 characters would refuse the
 * commonest correct answer. `readLineId` pulls the ID back out, and
 * `LINE_ID_SHAPE` is what actually limits what gets stored - never more than
 * 21 characters, '@' included.
 */
export const LINE_INPUT_MAX = 200;

/** What LINE permits in a personal ID, and all this file will store. */
const LINE_ID_SHAPE = /^[a-z0-9._-]{2,20}$/;

/** Anything on LINE's own hosts, whether or not there is an ID in it. */
const LINE_LINK = /(?:^|[/.])(?:line\.me|lin\.ee)\//i;

/** The ID in an add-friend link, '@' kept and '~' dropped, or null when it holds none. */
function idInLink(link: string): string | null {
  const segment = /line\.me\/(?:R\/)?ti\/p\/([^/?#\s]+)/i.exec(link)?.[1];
  if (!segment) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    // A stray '%' is not an ID, and must not become a server error either.
    return null;
  }
  if (decoded.startsWith('~')) return decoded.slice(1);
  return decoded.startsWith('@') ? decoded : null;
}

/** True for a LINE link that names nobody we could store. */
const linkWithoutId = (value: string): boolean => LINE_LINK.test(value) && idInLink(value) === null;

/**
 * The ID inside whatever the owner pasted, lower-cased, or ''.
 *
 * ACCEPTS A LINK, because that is what the share sheet in LINE puts on the
 * clipboard - `https://line.me/ti/p/~somchai` - and an owner who pastes it
 * has given us the right answer in the wrong wrapper. Refusing it would be
 * refusing the easiest way to get this field right.
 *
 * An official account keeps its leading '@': the two kinds of ID open
 * different URLs, and dropping the '@' would quietly turn a shop's official
 * account into a personal ID that does not exist.
 *
 * A LINK WITH NO ID IN IT COMES BACK AS IT WAS. LINE's "share my QR" link is
 * `line.me/ti/p/` and then a case-sensitive code, not an ID, and `lin.ee` short
 * links are the same. Lower-casing that code and calling it an ID would draw a
 * Chat button that opens nobody. `lineIdProblem` asks for the ID instead.
 */
export function readLineId(raw: string): string {
  const value = (raw ?? '').trim();
  if (!value) return '';
  const body = LINE_LINK.test(value) ? idInLink(value) : value;
  if (body === null) return value;
  const bare = body.startsWith('@') ? body.slice(1) : body;
  const official = body.startsWith('@');
  const id = bare.trim().toLowerCase();
  return id ? `${official ? '@' : ''}${id}` : '';
}

/**
 * Why this LINE ID cannot be stored, or null when it can.
 *
 * Blank is not a problem: LINE is one of two ways to be reached and a
 * business that only takes phone calls is a business, not a mistake.
 */
export function lineIdProblem(raw: string): Bilingual | null {
  const value = (raw ?? '').trim();
  if (!value) return null;
  if (value.length > LINE_INPUT_MAX) {
    return {
      en: `Keep the LINE ID to ${LINE_INPUT_MAX} characters or fewer.`,
      th: `LINE ID ต้องไม่เกิน ${LINE_INPUT_MAX} ตัวอักษร`,
      zh: `LINE ID 请控制在 ${LINE_INPUT_MAX} 个字符以内。`,
    };
  }
  if (linkWithoutId(value)) {
    return {
      en: 'This link does not contain your LINE ID. Type the ID itself; an official account starts with @.',
      th: 'ลิงก์นี้ไม่มี LINE ID อยู่ข้างใน กรุณาพิมพ์ LINE ID โดยตรง บัญชีทางการขึ้นต้นด้วย @',
      zh: '此链接不包含 LINE ID。请直接输入 ID，官方账号以 @ 开头。',
    };
  }
  const id = readLineId(value);
  const bare = id.startsWith('@') ? id.slice(1) : id;
  if (!LINE_ID_SHAPE.test(bare)) {
    return {
      en: 'A LINE ID is 2-20 characters: letters, numbers, dot, dash or underscore. An official account starts with @.',
      th: 'LINE ID ใช้ตัวอักษร ตัวเลข จุด ขีด หรือขีดล่าง ยาว 2–20 ตัว บัญชีทางการขึ้นต้นด้วย @',
      zh: 'LINE ID 为 2–20 个字符：字母、数字、点、短横或下划线。官方账号以 @ 开头。',
    };
  }
  return null;
}

/**
 * The add-friend link for a stored ID, or null when there is nothing to open.
 *
 * Nothing to open includes a row written before `lineIdProblem` existed: a
 * guide could type "Line: Somchai" there, and a button made from that opens
 * nobody. The ID is percent-encoded as well, which costs nothing.
 */
export function lineUrl(lineId: string): string | null {
  const id = readLineId(lineId);
  // Free text kept from before this check names nobody, so it gets no button.
  if (!id || lineIdProblem(id)) return null;
  return id.startsWith('@')
    ? `https://line.me/R/ti/p/@${encodeURIComponent(id.slice(1))}`
    : `https://line.me/R/ti/p/~${encodeURIComponent(id)}`;
}

/* -------------------------------------------------------------- the four -- */

/**
 * The four things, in the order a business thinks of them.
 *
 * `photo` first because it is the one that decides whether anybody stops
 * scrolling, and `contact` last because it is the one they already know by
 * heart.
 */
export type PromoteStepKey = 'photo' | 'about' | 'where' | 'contact';

export const PROMOTE_STEPS: readonly PromoteStepKey[] = ['photo', 'about', 'where', 'contact'];

/**
 * How much description counts as a description.
 *
 * Short on purpose. This is a suggestion printed beside a tick, not a
 * validator, and a bar high enough to be a real test of writing would mostly
 * teach people to paste their own name twice.
 */
export const PROMOTE_MIN_DESCRIPTION = 20;

/** What a business has told us so far. Any kind of business. */
export interface PromoteProfile {
  name: string;
  /** The kind of business, in whatever vocabulary the caller already uses. */
  category: string;
  description: string;
  /**
   * Where a traveller would go, in words. A business with no premises - a
   * guide, a boat that meets you at a pier - says its service area instead,
   * and `needsAddress` is false for it.
   */
  whereLabel: string;
  /** True when an address is part of being findable at all for this kind. */
  needsAddress: boolean;
  /**
   * A map pin inside the chosen area.
   *
   * SEPARATE FROM THE ADDRESS, and learned the hard way. `saveShop` refuses a
   * listing whose point is missing or outside its area (`INVALID_LOCATION`),
   * so a checklist that ticked "where" off a typed address was telling people
   * they were ready to save and then watching the save be refused for a field
   * it never mentioned. An address is what a traveller reads; the pin is what
   * navigation uses, and both have to be there.
   */
  hasPin: boolean;
  /** One main photograph of the business's own. Never a stock picture. */
  hasPhoto: boolean;
  phone: string;
  lineId: string;
}

const filled = (value: string | null | undefined): boolean => (value ?? '').trim().length > 0;

/** True when this step is done. Exported so a screen can ask about one. */
export function promoteStepDone(profile: PromoteProfile, step: PromoteStepKey): boolean {
  switch (step) {
    case 'photo':
      return profile.hasPhoto;
    case 'about':
      return filled(profile.name) && filled(profile.category)
        && (profile.description ?? '').trim().length >= PROMOTE_MIN_DESCRIPTION;
    case 'where':
      // A business with no premises has nothing to add here, so it is done.
      return !profile.needsAddress || (filled(profile.whereLabel) && profile.hasPin);
    case 'contact':
      // EITHER, not both. Plenty of shops here answer LINE and never the phone.
      return filled(profile.phone) || filled(profile.lineId);
  }
}

export interface PromoteStep {
  key: PromoteStepKey;
  done: boolean;
}

/** Every step with its state, always in the same order. */
export function promoteSteps(profile: PromoteProfile): PromoteStep[] {
  return PROMOTE_STEPS.map((key) => ({ key, done: promoteStepDone(profile, key) }));
}

/** How many of the four are done. */
export function promoteDoneCount(profile: PromoteProfile): number {
  return promoteSteps(profile).filter((step) => step.done).length;
}

/**
 * True when the profile is worth putting in front of a traveller.
 *
 * Advisory. See the header: this answers "is it finished", never "may it be
 * shown", and no server code branches on it.
 */
export function promoteReady(profile: PromoteProfile): boolean {
  return promoteDoneCount(profile) === PROMOTE_STEPS.length;
}

/* ------------------------------------------------------------------ copy -- */

export const PROMOTE_STEP_LABEL: Record<PromoteStepKey, Bilingual> = {
  photo: { en: 'One main photo', th: 'รูปหลัก 1 รูป', zh: '一张主图' },
  about: { en: 'Name and what you offer', th: 'ชื่อและรายละเอียด', zh: '名称与介绍' },
  where: { en: 'Where you are', th: 'ที่อยู่และพื้นที่ให้บริการ', zh: '所在位置' },
  contact: { en: 'Phone or LINE', th: 'เบอร์โทรหรือ LINE', zh: '电话或 LINE' },
};

export const PROMOTE_STEP_HINT: Record<PromoteStepKey, Bilingual> = {
  photo: {
    en: 'A picture of your own place. Travellers scroll past a listing with no photo.',
    th: 'ใช้รูปถ่ายของที่ของคุณเอง นักท่องเที่ยวมักเลื่อนผ่านร้านที่ไม่มีรูป',
    zh: '请使用自己场所的照片。没有照片的商家容易被划过。',
  },
  about: {
    en: 'A sentence or two in your own words: what you offer and who it suits.',
    th: 'เขียนสั้นๆ ด้วยคำของคุณเอง ว่ามีอะไรให้บริการและเหมาะกับใคร',
    zh: '用你自己的话写一两句：提供什么，适合谁。',
  },
  where: {
    en: 'The address, and the pin on the map that navigation will follow.',
    th: 'ที่อยู่ และหมุดบนแผนที่ที่จะใช้นำทางนักท่องเที่ยวมาหาคุณ',
    zh: '地址，以及导航将使用的地图图钉。',
  },
  contact: {
    en: 'At least one way to reach you. Either is enough.',
    th: 'อย่างน้อยหนึ่งช่องทาง จะใส่แค่อย่างใดอย่างหนึ่งก็ได้',
    zh: '至少留一种联系方式，填一个即可。',
  },
};

/**
 * Said at the top of the form, before anything is asked for.
 *
 * It promises exactly what this build does and stops there. An operator who
 * reads "start taking bookings" and finds a contact form has been told
 * something untrue by us, not by the app.
 */
export const PROMOTE_PURPOSE: Bilingual = {
  en: 'Fill these in and travellers can find you, see your photo and contact you. Taking bookings in the app comes later.',
  th: 'กรอกข้อมูลเหล่านี้แล้วนักท่องเที่ยวจะเห็นร้านของคุณ ดูรูป และติดต่อคุณได้ ส่วนระบบจองในแอปจะตามมาทีหลัง',
  zh: '填写这些资料后，旅客就能找到你、看到照片并与你联系。应用内预订功能稍后推出。',
};

/**
 * Where this profile stands with travellers.
 *
 * THREE STATES, NOT A BOOLEAN. An unsaved draft and a saved-but-hidden profile
 * are both invisible and are not the same thing to say: one has never been
 * sent anywhere, the other was switched off on purpose. Telling somebody
 * filling in a brand-new form that their listing is "hidden" sends them
 * looking for a switch to flip, and telling them travellers "can already find
 * you" is simply false.
 */
export type PromoteVisibility = 'unsaved' | 'hidden' | 'live';

/** The one line that says whether anybody can see this business right now. */
export function promoteVisibility(profile: PromoteProfile, state: PromoteVisibility): Bilingual {
  if (state === 'unsaved') {
    return {
      en: 'Nothing is saved yet. Fill this in and save, and travellers can find you straight away.',
      th: 'ยังไม่ได้บันทึกข้อมูล กรอกแล้วกดบันทึก นักท่องเที่ยวจะเห็นร้านของคุณทันที',
      zh: '还没有保存任何内容。填好并保存后，旅客马上就能找到你。',
    };
  }
  if (state === 'hidden') {
    return {
      en: 'Hidden. Nobody can find this business until you show it.',
      th: 'ซ่อนอยู่ นักท่องเที่ยวยังค้นหาร้านของคุณไม่เจอจนกว่าจะกดแสดงโปรไฟล์',
      zh: '已隐藏。在你公开之前，旅客无法找到这家商家。',
    };
  }
  if (!promoteReady(profile)) {
    return {
      en: 'Travellers can already find you. Finish the list below and your listing works much harder.',
      th: 'นักท่องเที่ยวเห็นร้านของคุณแล้ว กรอกรายการด้านล่างให้ครบ โปรไฟล์จะดึงลูกค้าได้ดีขึ้นมาก',
      zh: '旅客已经可以找到你。补齐下面的清单，你的展示效果会好得多。',
    };
  }
  return {
    en: 'Your profile is complete and travellers can find you.',
    th: 'โปรไฟล์ครบถ้วนแล้ว นักท่องเที่ยวค้นหาและติดต่อคุณได้',
    zh: '资料已完整，旅客可以找到并联系你。',
  };
}
