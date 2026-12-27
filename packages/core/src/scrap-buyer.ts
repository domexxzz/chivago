/**
 * Somebody who buys what the island clears off its beaches. CHV-33.
 *
 * THE LAST LINK IN THE STORY, AND THE ONE THE APP TOUCHES LEAST. A pile of
 * glass gets photographed (`debris-report.ts`), a boat fetches it
 * (`debris-boat.ts`), a council pays a reward for it (`debris-value.ts`) -
 * and then somebody has to actually take the glass. This file is that
 * somebody, and almost everything in it is about what it REFUSES to be.
 *
 * A BUYER IS NOT A LISTING. `ListingKind` is deliberately untouched here.
 * A glass merchant in Si Racha is not a thing a traveller books, and the day
 * one appears in the marketplace is the day somebody sends them a question
 * about a room. So a buyer has its own shape, its own table and its own
 * form, and no path from any of them reaches the traveller app.
 *
 * A PRICE IS A QUOTE ON A DATE, NOT A RATE. Scrap prices move - a merchant
 * who says 2.5 baht a kilo in December is not promising 2.5 in March, and
 * nobody asked them to. A number held without its date reads as what the
 * island WILL be paid, and somebody carries a hundred kilos down to a pier
 * on the strength of it. So every price is stored with the day it was said,
 * and goes quiet by itself (`buyerQuoteStanding`) rather than sitting there
 * looking current forever.
 *
 * CHIVARGO DOES NOT BUY, SELL, WEIGH OR PAY. The same rule `boat.ts` keeps
 * about fares: this app introduces two people and gets out of the way. There
 * is no function here that records a sale, no column for an amount paid, and
 * no sentence that puts the app on either side of it.
 *
 * WHAT IT LOOKS LIKE TODAY: nothing. Nobody has asked บุญรอด where he takes
 * glass or what he pays for it - that is a question for the field trip on
 * 18-20 December (docs/87). The shape exists before the answer on purpose,
 * so that what comes back off that trip is typed into a form rather than a
 * form being written in a hurry around whatever came back.
 */

import { isCalendarDate } from './accommodation.ts';
import { islandDateKey } from './wallet.ts';
import { DEBRIS_KINDS, DEBRIS_KIND_LABEL, type DebrisKind } from './debris-report.ts';
import type { Localised } from './types.ts';

/**
 * How long a quoted price still reads as a price.
 *
 * THIRTY DAYS IS A JUDGEMENT, NOT A MEASUREMENT. Nobody has tracked what
 * glass does on this coast month to month, and this file will not pretend
 * otherwise. It is chosen to be short enough that a stale number stops
 * looking live before anybody plans a boat run around it, and long enough
 * that a merchant is not asked to re-quote every fortnight. When somebody
 * has watched real prices for a season, this changes in one place.
 */
export const QUOTE_FRESH_DAYS = 30;

/** What a buyer said they pay for one material, on one day. */
export interface BuyerQuote {
  kind: DebrisKind;
  /**
   * Baht a kilogram, or null when they would not say.
   *
   * NULLABLE ON PURPOSE, and never defaulted to zero. "I will not quote over
   * the phone" and "I will take it for nothing" are different answers, and a
   * zero standing in for the first is the app inventing a free collection
   * that nobody offered. Zero IS allowed, because taking glass away for
   * nothing is a real offer here and a useful one.
   */
  bahtPerKg: number | null;
  /** The island date they said it on. A price without one is not a price. */
  statedOn: string;
}

/** Current, or old enough that repeating it would be a claim about today. */
export type QuoteStanding = 'current' | 'old';

/**
 * Whether a quote still reads as a price.
 *
 * DERIVED, NEVER STORED, for the same reason `inquiryState` derives expiry:
 * a quote goes old by the passage of time and by nothing else, so a column
 * would be wrong from the moment it was written and would stay wrong until
 * something happened to touch the row - which, for a merchant nobody has
 * rung in two months, is never.
 */
export function buyerQuoteStanding(quote: { statedOn: string }, today: string): QuoteStanding {
  // An unreadable date is old, not current. The other way round would make a
  // typo the way to get a price that never expires.
  if (!isCalendarDate(quote.statedOn) || !isCalendarDate(today)) return 'old';
  const days = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${quote.statedOn}T00:00:00Z`))
    / 86_400_000;
  return days >= 0 && days <= QUOTE_FRESH_DAYS ? 'current' : 'old';
}

/** What a buyer typed, or what somebody typed in for them after a phone call. */
export interface ScrapBuyerInput {
  /** Their own name for themselves, one field, in whatever script they use. */
  businessName: string;
  /** Where they take it: "ศรีราชา", "ท่าเรือเกาะลอย". In their words. */
  whereLabel: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string | null;
  note: string | null;
  /** One per material. At least one, and never the same material twice. */
  quotes: BuyerQuote[];
}

export const SCRAP_BUYER_LIMITS = {
  businessName: 120,
  whereLabel: 120,
  contactName: 120,
  contactPhone: 40,
  contactEmail: 160,
  note: 600,
} as const;

/*
  WHAT EACH FIELD IS CALLED, when somebody has to be told they wrote too much.

  Here rather than beside the form, because the refusal has to name the field
  in whatever language the person is reading, and `businessName` is not a name
  in any of them. The form's own labels stay in the form and are deliberately
  not these: a label over a box reads "Business name", while a sentence reads
  "Keep the business name to 120 characters" - one string cannot be both
  without one of them coming out wrong.

  `Required<Localised>` rather than `Localised`: the Chinese is not optional
  here, because a refusal that silently falls back to English is a refusal
  somebody cannot act on.
*/
export const SCRAP_BUYER_FIELD_LABEL:
  Record<keyof typeof SCRAP_BUYER_LIMITS, Required<Localised>> = {
  businessName: { en: 'the business name', th: 'ชื่อร้าน', zh: '商号名称' },
  whereLabel: { en: 'where you take it', th: 'สถานที่รับของ', zh: '收货地点' },
  contactName: { en: 'the contact name', th: 'ชื่อผู้ติดต่อ', zh: '联系人姓名' },
  contactPhone: { en: 'the phone number', th: 'เบอร์โทร', zh: '电话号码' },
  contactEmail: { en: 'the email address', th: 'อีเมล', zh: '电子邮箱' },
  note: { en: 'the note', th: 'หมายเหตุ', zh: '备注' },
};

const blank = (v: string | null | undefined): boolean => (v ?? '').trim().length === 0;

/** Nine digits is the shortest a Thai mobile or landline gets, +66 form included. */
const digitCount = (v: string): number => (v.match(/\d/g) ?? []).length;

/**
 * Everything wrong with an application, in three languages, or an empty list.
 *
 * A LIST, not the first problem — the same rule `applicationProblems` keeps,
 * and for the same person: somebody filling this in on a phone between two
 * other things should not have to submit five times to learn five facts.
 */
export function scrapBuyerProblems(
  input: ScrapBuyerInput,
  /** The island day the form is being filled in on. Defaults to now. */
  today: string = islandDateKey(new Date()),
): Localised[] {
  const problems: Localised[] = [];

  if (blank(input.businessName)) {
    problems.push({ en: 'The business needs a name.', th: 'ต้องระบุชื่อธุรกิจ', zh: '商家需要填写名称。' });
  }
  if (blank(input.whereLabel)) {
    problems.push({
      en: 'Say where you take it.',
      th: 'ต้องระบุว่ารับของที่ไหน',
      zh: '请说明你在哪里收货。',
    });
  }
  if (blank(input.contactName)) {
    problems.push({ en: 'Give a name we can ask for.', th: 'ต้องระบุชื่อผู้ติดต่อ', zh: '请留一个我们可以找的人的姓名。' });
  }
  if (digitCount(input.contactPhone ?? '') < 9) {
    problems.push({
      en: 'Give a phone number we can call.',
      th: 'ต้องระบุเบอร์โทรที่ติดต่อได้',
      zh: '请留一个我们可以拨打的电话号码。',
    });
  }
  if (!blank(input.contactEmail) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.contactEmail!.trim())) {
    problems.push({ en: 'That email address is not readable.', th: 'อีเมลไม่ถูกต้อง', zh: '这个邮箱地址无法识别。' });
  }

  if (input.quotes.length === 0) {
    problems.push({
      en: 'Choose which materials you buy. An application that names none is not about anything.',
      th: 'ต้องเลือกว่ารับซื้อวัสดุอะไร ถ้าไม่เลือกเลย ใบสมัครนี้ไม่ได้พูดถึงอะไรเลย',
      zh: '请选择你收购哪些材料。一份没有选任何材料的申请没有内容。',
    });
  }

  const seen = new Set<DebrisKind>();
  for (const quote of input.quotes) {
    if (!DEBRIS_KINDS.includes(quote.kind)) {
      problems.push({
        en: 'That is not a material this island sorts.',
        th: 'ไม่ใช่วัสดุที่เกาะนี้แยกไว้',
        zh: '这不是本岛分类的材料。',
      });
      continue;
    }
    if (seen.has(quote.kind)) {
      // Two prices for one material is no price: whichever is read first
      // wins silently, and the merchant never finds out which one we quoted.
      problems.push({
        en: `${DEBRIS_KIND_LABEL[quote.kind].en} is listed more than once. One price a material.`,
        th: `${DEBRIS_KIND_LABEL[quote.kind].th} ถูกใส่ซ้ำ ให้ราคาเดียวต่อหนึ่งวัสดุ`,
        zh: `${DEBRIS_KIND_LABEL[quote.kind].zh ?? DEBRIS_KIND_LABEL[quote.kind].en} 被填写了不止一次。每种材料只填一个价格。`,
      });
    }
    seen.add(quote.kind);

    if (quote.bahtPerKg !== null && (!Number.isFinite(quote.bahtPerKg) || quote.bahtPerKg < 0)) {
      problems.push({
        en: 'A price cannot be below zero. Leave it blank if you would rather not say.',
        th: 'ราคาติดลบไม่ได้ ถ้าไม่อยากบอกราคา ให้เว้นว่างไว้',
        zh: '价格不能低于零。如果不想说，请留空。',
      });
    }
    if (!isCalendarDate(quote.statedOn)) {
      problems.push({
        en: 'Say which day that price is from. A price with no date on it is not a price.',
        th: 'ต้องระบุว่าราคานั้นเป็นของวันไหน ราคาที่ไม่มีวันที่กำกับไม่ใช่ราคา',
        zh: '请注明价格是哪一天的。没有日期的价格不算价格。',
      });
    } else if (quote.statedOn > today) {
      /*
        A DAY THAT HAS NOT HAPPENED. Refused here rather than handled in
        `sayQuote`, because there is no honest sentence for it: every branch
        down there is in the past tense, and a future date read as old would
        tell somebody a price given tomorrow was given "a while ago". The
        date box makes this one keystroke away, so it is worth a line.
      */
      problems.push({
        en: 'That price is dated in the future. Give the day it was actually said.',
        th: 'วันที่ของราคานั้นอยู่ในอนาคต ให้ใส่วันที่ที่บอกราคากันจริง ๆ',
        zh: '该价格的日期在未来。请填写实际说出价格的那一天。',
      });
    }
  }

  for (const [field, limit] of Object.entries(SCRAP_BUYER_LIMITS)) {
    const value = input[field as keyof typeof SCRAP_BUYER_LIMITS];
    if ((value ?? '').length > limit) {
      const label = SCRAP_BUYER_FIELD_LABEL[field as keyof typeof SCRAP_BUYER_LIMITS];
      problems.push({
        en: `Keep ${label.en} to ${limit} characters or fewer.`,
        th: `${label.th}ยาวเกิน ${limit} ตัวอักษร`,
        zh: `${label.zh}请控制在 ${limit} 个字符以内。`,
      });
    }
  }

  return problems;
}

/**
 * One quote, said the way it has to be said wherever it is shown.
 *
 * Three branches and no fourth, because there are three true states: they
 * said a number recently, they said one a while ago, or they did not say.
 *
 * NO SUBJECT AND NO MATERIAL, AND THAT IS DELIBERATE. The first version took
 * the business name and named the material, and both screens that show a
 * quote already give those: the name is bold on the line above and the
 * material is the row header, so the name came out twice two lines apart -
 * seen on the debris desk card and, before that, on the moderator's queue.
 * What only the quote itself can say is the number, the day, and whether it
 * still stands. A caller that needs the rest has it already and composes it.
 */
export function sayQuote(quote: BuyerQuote, today: string): Localised {
  if (quote.bahtPerKg === null) {
    return {
      en: 'Did not say what they pay for it. Ask them.',
      th: 'ไม่ได้บอกราคา ให้ถามเอง',
      zh: '没有说价格。请自行询问。',
    };
  }

  if (buyerQuoteStanding(quote, today) === 'old') {
    /*
      THE BRANCH THIS FUNCTION EXISTS FOR. The number is still shown, because
      hiding it loses the only figure anybody has - but it is said in the past
      tense, with its date, and nothing here suggests it holds today.
    */
    return {
      en: `${quote.bahtPerKg} baht a kilo, said on ${quote.statedOn} — a while ago now, so ask before you count on it.`,
      th: `${quote.bahtPerKg} บาทต่อกิโล บอกไว้เมื่อ ${quote.statedOn} ซึ่งผ่านมานานแล้ว ให้ถามก่อนจะยึดตามนี้`,
      zh: `每公斤 ${quote.bahtPerKg} 泰铢，于 ${quote.statedOn} 告知——已有一段时间，请先询问再作打算。`,
    };
  }

  return {
    en: `${quote.bahtPerKg} baht a kilo, stated on ${quote.statedOn}.`,
    th: `${quote.bahtPerKg} บาทต่อกิโล แจ้งไว้เมื่อ ${quote.statedOn}`,
    zh: `每公斤 ${quote.bahtPerKg} 泰铢，于 ${quote.statedOn} 告知。`,
  };
}

/**
 * Printed wherever a buyer's price is, not in a footnote.
 *
 * A reader who takes these numbers for an offer from the app has been failed
 * by the page, not by their own carelessness - the same reasoning as
 * `NOT_CLAIMED` in `debris-value.ts`.
 */
export const BUYER_IS_NOT_A_SALE: Localised = {
  en: 'This is not a sale. ChivarGo does not weigh anything, handle the material or pass any money: what is here is a contact and what they said their price was. The weighing, the price on the day and the payment are between you and them.',
  th: 'นี่ไม่ใช่การซื้อขาย ChivarGo ไม่ได้ชั่ง ไม่ได้รับของ และไม่มีเงินผ่านแอปนี้ ที่อยู่ตรงนี้คือช่องทางติดต่อกับราคาที่เขาบอกไว้ การชั่ง ราคาวันนั้น และการจ่ายเงิน เป็นเรื่องระหว่างคุณกับเขา',
  zh: '这不是交易。ChivarGo 不称重、不经手这些材料、也不经手任何款项；这里只有联系方式和对方说过的价格。称重、当天的价格与付款，都是你与对方之间的事。',
};

/** Printed beside any quoted figure, for the same reason. */
export const BUYER_QUOTE_IS_DATED: Localised = {
  en: `A price here is what somebody said on a day, not a rate. Scrap prices move, and anything older than ${QUOTE_FRESH_DAYS} days is shown as old rather than repeated as today's.`,
  th: `ราคาที่นี่คือสิ่งที่มีคนบอกไว้ในวันหนึ่ง ไม่ใช่เรตราคา ราคาของเก่าขึ้นลงตลอด และอะไรที่เก่ากว่า ${QUOTE_FRESH_DAYS} วันจะถูกแสดงว่าเก่า ไม่ใช่เอามาบอกซ้ำว่าเป็นราคาวันนี้`,
  zh: `这里的价格是某人在某一天说的，不是费率。废品价格会变动，超过 ${QUOTE_FRESH_DAYS} 天的价格会标示为过时，而不会当作今天的价格重复显示。`,
};
