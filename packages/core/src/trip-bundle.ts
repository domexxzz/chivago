/**
 * A boat and a bed, tied together, and what that tie is NOT. CHV-31.
 *
 * The ticket asks for a package of the two. The honest version of it is
 * smaller than the word "package" sounds, and the three rules below are why.
 *
 * A PACKAGE OF TWO REQUESTS IS STILL TWO REQUESTS. Neither half is a
 * reservation this app can make. The boat half is a seat hold, which only a
 * registered boat's own seller can confirm. The stay half is an inquiry, and
 * `docs/61` decided that an inquiry reserves nothing and moves no money; the
 * property records it when the two of them agree. Where each one stands is
 * said per half (`trip-ask.ts`), never as one answer for the pair.
 *
 * NEITHER HALF IS CONDITIONAL ON THE OTHER, which is the ticket's own
 * question - can half be cancelled? - and the answer is YES, necessarily.
 * Each half is cancelled through its own door: the hold through
 * `cancelHold`, the question through `withdrawInquiry`. This module never
 * stands between a traveller and either one, and nothing here cancels a half
 * on another half's behalf. A hotel that declines must not silently drop a
 * seat on a crossing that may be the only one that day, and a traveller who
 * gives up a seat has not thereby told a hotel anything.
 *
 * SO WHAT THE TIE IS FOR IS BEING TOLD. The failure mode of arranging two
 * things separately is arriving on an island with a boat and no bed, or
 * cancelling the room and forgetting the seat. The package's whole job is
 * that when one half ends - cancelled, declined, or simply never answered -
 * the other half is NAMED, and named as still standing. That is a sentence,
 * not a transaction, and it is composed here so no screen writes a
 * friendlier one.
 */

import { isCalendarDate } from './accommodation.ts';
import type { SeatHold } from './boat.ts';
import type { InquiryState, InquiryView } from './inquiry.ts';
import { boatAgreed, sayAgreed, sayBoatHalf, sayStayHalf, stayAgreed } from './trip-ask.ts';
import type { Localised } from './types.ts';

/** The two halves a package is ever made of. */
export type BundleHalf = 'boat' | 'stay';

export const HALF_LABEL: Record<BundleHalf, Localised> = {
  boat: { en: 'The crossing', th: 'เรือข้ามฝาก', zh: '渡船' },
  stay: { en: 'The place to stay', th: 'ที่พัก', zh: '住宿' },
};

/**
 * Whether a half is still something the traveller has.
 *
 * Two values and no third. "Standing" does not mean confirmed - most of
 * these halves are requests nobody has answered - it means nothing has ended
 * it yet.
 */
export type HalfStanding = 'standing' | 'ended';

/** What is left of a package. Derived on every read; never stored. */
export type BundleState = 'both' | 'boat-only' | 'stay-only' | 'neither';

/**
 * The tie itself.
 *
 * It holds two ids and a time and nothing else: no price, no status, no
 * state of its own. Everything a reader wants to know about a package is
 * read from the halves, for the same reason `inquiryState` derives `expired`
 * rather than storing it - a half can end with nobody touching the package,
 * and a stored state would be stale the moment it did.
 *
 * `untiedAt` is a state change rather than a deleted row, the rule the
 * cancellation columns of `seat_holds` and `bookings` share. Untying is not
 * cancelling anything, though: see `BUNDLE_CANCELS_NEITHER_HALF`.
 */
export interface TripBundle {
  id: string;
  userId: string;
  /** The `seat_holds` row. CHV-30. */
  holdId: string;
  /** The `inquiries` row - a question about a place to stay, not a reservation. */
  inquiryId: string;
  createdAt: string;
  untiedAt: string | null;
}

/** A cancelled hold has ended. Nothing else about a hold ends it. */
export const boatStanding = (hold: { status: 'open' | 'cancelled' }): HalfStanding =>
  hold.status === 'cancelled' ? 'ended' : 'standing';

/**
 * Whether the question about a bed is still alive.
 *
 * `booked` is STANDING, not ended: the two of them agreed and the stay
 * happened, so the traveller has somewhere to sleep. `expired` is ended
 * though nobody did anything - an operator who never answers ends this half
 * by silence, and the traveller needs telling while they still have a boat.
 */
export function stayStanding(state: InquiryState): HalfStanding {
  switch (state) {
    case 'sent':
    case 'answered':
    case 'booked':
      return 'standing';
    default:
      return 'ended';
  }
}

export function bundleState(boat: HalfStanding, stay: HalfStanding): BundleState {
  if (boat === 'standing') return stay === 'standing' ? 'both' : 'boat-only';
  return stay === 'standing' ? 'stay-only' : 'neither';
}

/**
 * What to tell the traveller about a package as it stands.
 *
 * The two half-gone cases are the ones this module exists for, and both say
 * the same two things: which half ended, and that the other one is STILL
 * THEIRS AND STILL THEIRS TO CANCEL. Never that the other half went too -
 * nothing here cancelled it, and a sentence saying otherwise would send
 * somebody to a pier they had been told they were not going to.
 *
 * `stayName` is the operator being asked, in their own name, so "the room"
 * is a business the traveller can ring rather than an abstraction.
 */
export function sayBundle(state: BundleState, about: { stayName: string }): Localised {
  const who = about.stayName;
  switch (state) {
    case 'both':
      return {
        en: `A crossing and a place to stay, asked for together. Neither is reserved: the seats are `
          + `a request to the boat operator, and ${who} answers about the room in their own words.`,
        th: `ขอไว้ทั้งเรือและที่พักพร้อมกัน ทั้งสองอย่างยังไม่ใช่การจอง — ที่นั่งเป็นคำขอถึงผู้ประกอบการเรือ `
          + `และ ${who} จะตอบเรื่องห้องด้วยคำของเขาเอง`,
        zh: `渡船与住宿一起提出。两者都不是预订：座位是向船家提出的请求，`
          + `${who} 会用自己的话回复房间的事。`,
      };
    case 'boat-only':
      return {
        en: `${who} is no longer being asked about a room. Your seats on the crossing are still `
          + `yours - nothing here gave them back, and giving them back is still up to you.`,
        th: `คำถามเรื่องห้องกับ ${who} จบลงแล้ว แต่ที่นั่งบนเรือยังเป็นของคุณ — `
          + 'ไม่มีอะไรที่นี่คืนที่นั่งให้ และการคืนที่นั่งยังเป็นเรื่องที่คุณต้องทำเอง',
        zh: `关于 ${who} 房间的咨询已经结束，但渡船的座位仍然是你的 — `
          + '这里没有把座位退回去，要不要退仍由你决定。',
      };
    case 'stay-only':
      return {
        en: `You no longer hold seats on the crossing. ${who} is still being asked about the room - `
          + 'nothing here withdrew the question, and withdrawing it is still up to you.',
        th: `คุณไม่ได้ถือที่นั่งบนเรือแล้ว แต่คำถามเรื่องห้องกับ ${who} ยังอยู่ — `
          + 'ไม่มีอะไรที่นี่ถอนคำถามให้ และการถอนคำถามยังเป็นเรื่องที่คุณต้องทำเอง',
        zh: `你已不再持有渡船座位，但关于 ${who} 房间的咨询仍然在等回复 — `
          + '这里没有替你撤回，要不要撤回仍由你决定。',
      };
    default:
      return {
        en: 'Neither half of this trip is still standing: no seats on the crossing, and no question '
          + `open with ${who}.`,
        th: `การเดินทางนี้ไม่เหลือทั้งสองส่วน — ไม่มีที่นั่งบนเรือ และไม่มีคำถามที่ยังค้างกับ ${who}`,
        zh: `这趟行程两边都已结束 — 没有渡船座位，也没有仍在等 ${who} 回复的咨询。`,
      };
  }
}

/**
 * Said wherever a package can be untied.
 *
 * Untying is the smallest action in this module: it stops the two halves
 * being read together and touches neither of them. A reader who expected
 * "cancel my package" to empty both would otherwise walk away believing a
 * seat was free and a question withdrawn.
 */
export const BUNDLE_CANCELS_NEITHER_HALF: Localised = {
  en: 'Untying these two cancels neither of them. The seats stay held and the question stays open '
    + 'until you cancel each one yourself.',
  th: 'การแยกสองส่วนนี้ออกจากกันไม่ได้ยกเลิกอะไรเลย ที่นั่งยังถูกถือไว้และคำถามยังค้างอยู่ '
    + 'จนกว่าคุณจะยกเลิกแต่ละส่วนด้วยตัวเอง',
  zh: '解除这两者的关联不会取消其中任何一项。座位仍被保留，咨询仍在等待回复，'
    + '直到你分别自行取消。',
};

/**
 * Shown wherever a package is. The most important sentence here, and like
 * `INQUIRY_IS_NOT_A_BOOKING` it is a refusal.
 */
export const BUNDLE_IS_NOT_A_BOOKING: Localised = {
  en: 'Asking for a crossing and a room together is not a booking. Nothing is reserved until each '
    + 'operator says yes, no money moves through ChivarGo, and the two operators are not bound to '
    + 'each other.',
  th: 'การขอเรือและห้องพักพร้อมกันไม่ใช่การจอง จะยังไม่มีการจองจนกว่าแต่ละฝ่ายจะยืนยัน '
    + 'ไม่มีเงินผ่าน ChivarGo และผู้ประกอบการทั้งสองรายไม่ได้ผูกพันกัน',
  zh: '同时提出渡船与房间的请求不是预订。在双方各自同意之前没有任何预留，'
    + '没有款项经过 ChivarGo，两位经营者互不相干。',
};

/**
 * A package as the API sends it and the app reads it.
 *
 * Defined here beside the rules, for the reason `inquiry.ts` gives for its
 * own wire shapes: a shape declared in the API service is one the app cannot
 * import, which is how a server and a client drift. Both halves travel
 * WHOLE rather than as a summary, so a screen can show the sailing and the
 * question themselves without a second round trip - and `says` travels with
 * them so no screen writes its own, friendlier sentence.
 */
export interface TripBundleView extends TripBundle {
  boat: SeatHold;
  stay: InquiryView;
  /** The operator being asked about a bed, in their own name. */
  stayName: string;
  standing: { boat: HalfStanding; stay: HalfStanding };
  /** DERIVED from the two halves, never stored. */
  state: BundleState;
  says: Localised;
  /** Where each half stands with its own operator. Optional: an older server does not send it. */
  halves?: { boat: Localised; stay: Localised };
}

/**
 * Assemble the view, so the state and the sentence are derived in exactly one
 * place however many screens and routes ask for them.
 */
export function bundleView(parts: {
  bundle: TripBundle;
  boat: SeatHold;
  stay: InquiryView;
  stayName: string;
}): TripBundleView {
  const standing = { boat: boatStanding(parts.boat), stay: stayStanding(parts.stay.now) };
  const state = bundleState(standing.boat, standing.stay);
  return {
    ...parts.bundle,
    boat: parts.boat,
    stay: parts.stay,
    stayName: parts.stayName,
    standing,
    state,
    says: sayAgreed(state, { boat: boatAgreed(parts.boat), stay: stayAgreed(parts.stay) }, parts.stayName)
      ?? sayBundle(state, { stayName: parts.stayName }),
    halves: { boat: sayBoatHalf(parts.boat), stay: sayStayHalf(parts.stay, parts.stayName) },
  };
}

export type BundleProblem =
  /** The day asked about is not a day. */
  | 'stay-date-format'
  /** A bed on the island the night before the boat that takes you there. */
  | 'stay-before-sailing'
  /** The hold was already cancelled, so there is no crossing to tie. */
  | 'boat-ended'
  /** The question was already closed, so there is no room being asked about. */
  | 'stay-ended';

/**
 * What is wrong with tying these two halves, or an empty list when nothing is.
 *
 * Every problem rather than the first, the same as `inquiryProblems`: a form
 * that reveals one mistake per submission makes somebody submit four times.
 *
 * THE ONE RULE ABOUT DATES is that a room cannot be asked about for a day
 * BEFORE the boat sails. Not "the same day" - a traveller may sail on the
 * 19th and sleep there from the 20th, and a trip is not malformed for that -
 * only that a bed on the island before the crossing that reaches it is two
 * trips, not one package. Nothing here checks how far after, because an
 * operator answering about next week is their business and not this model's.
 */
export function bundleProblems(input: {
  departDate: string;
  forDate: string;
  boat: HalfStanding;
  stay: HalfStanding;
}): BundleProblem[] {
  const problems: BundleProblem[] = [];
  if (input.boat === 'ended') problems.push('boat-ended');
  if (input.stay === 'ended') problems.push('stay-ended');
  if (!isCalendarDate(input.forDate)) {
    problems.push('stay-date-format');
    return problems;
  }
  // Both are island date keys in the same format, so a string compare IS the
  // date compare - and it cannot be wrong about a timezone the way parsing
  // two instants could.
  if (input.forDate < input.departDate) problems.push('stay-before-sailing');
  return problems;
}

export const BUNDLE_PROBLEM_LABEL: Record<BundleProblem, Localised> = {
  'stay-date-format': {
    en: 'Choose the day you are asking the accommodation about.',
    th: 'เลือกวันที่ต้องการสอบถามที่พัก',
    zh: '请选择你要向住宿方咨询的日期。',
  },
  'stay-before-sailing': {
    en: 'The room is for a day before the boat gets you there. Tie the room to a day on or after '
      + 'the crossing.',
    th: 'ห้องที่ขอเป็นวันก่อนที่เรือจะพาคุณไปถึง ให้ผูกห้องกับวันเดียวกับเรือหรือหลังจากนั้น',
    zh: '房间的日期早于渡船抵达的日子。请把房间与开船当天或之后的日期绑定。',
  },
  'boat-ended': {
    en: 'Those seats were given back, so there is no crossing left to tie.',
    th: 'ที่นั่งนั้นถูกคืนไปแล้ว จึงไม่มีเรือให้ผูก',
    zh: '那些座位已经退回，没有可以绑定的渡船了。',
  },
  'stay-ended': {
    en: 'That question is closed, so there is no room left to tie.',
    th: 'คำถามนั้นปิดแล้ว จึงไม่มีที่พักให้ผูก',
    zh: '那条咨询已经结束，没有可以绑定的住宿了。',
  },
};
