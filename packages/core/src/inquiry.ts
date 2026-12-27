/**
 * A traveller asking an operator a question, and what that is not.
 *
 * `docs/61` is the decision. The short version: the proposal's Travel
 * Marketplace named hotels, tours and INQUIRY FLOWS, and nothing on the
 * platform lets a traveller reach one. Booking is the obvious build and the
 * wrong first one - it takes the traveller's money and sells tours, which are
 * two questions on the lawyer's list that code would otherwise answer
 * silently. An inquiry reserves nothing and moves no money, so it is built,
 * and booking is not.
 *
 * WHAT THIS REFUSES.
 *
 *   AN INQUIRY RESERVES NOTHING. There is no `confirmed` state and there never
 *   will be one here. "Answered" means the operator replied, and the reply is
 *   theirs.
 *
 *   CHIVARGO IS NOT THE SELLER. Price, availability and terms belong to the
 *   operator, and any figure in an answer is the operator's quote with the
 *   operator as the subject of the sentence.
 *
 *   A TOUR IS NOT LISTED WITHOUT A LICENCE NUMBER ITS OPERATOR STATES. Shown as
 *   stated, never as verified, because nobody here can check it.
 *
 *   NOTHING ON A LISTING IS INVENTED. A "from" price is the operator's own
 *   figure or absent - never a plausible number typed in on their behalf.
 */

import type { Bilingual } from './types.ts';

/* ------------------------------------------------------------- listings -- */

/**
 * What an operator offers.
 *
 * `tour` is its own kind rather than folded into `experience` because it
 * carries an obligation the others do not - see `listingRefusal`. Which
 * activities count as a tour is a question for the lawyer, and keeping the
 * category explicit means the answer changes one rule instead of every listing.
 */
export type ListingKind = 'stay' | 'tour' | 'experience' | 'transfer';

export const LISTING_KINDS: readonly ListingKind[] = ['stay', 'tour', 'experience', 'transfer'];

export const isListingKind = (v: string): v is ListingKind =>
  (LISTING_KINDS as readonly string[]).includes(v);

export const LISTING_KIND_LABEL: Record<ListingKind, Bilingual> = {
  stay: { en: 'Stay', th: 'ที่พัก', zh: '住宿' },
  tour: { en: 'Tour', th: 'ทัวร์', zh: '旅游团' },
  experience: { en: 'Experience', th: 'กิจกรรม', zh: '体验活动' },
  transfer: { en: 'Transfer', th: 'การเดินทาง', zh: '接送' },
};

export interface Listing {
  id: string;
  /** The operator: a host with a console login, who answers the inquiries. */
  operatorId: string;
  operatorName: string;
  kind: ListingKind;
  title: Bilingual;
  /** Where, in words the traveller will recognise: "Thong Krut pier". */
  whereLabel: string;
  /**
   * The operator's own "from" price in baht, or null when they have not said.
   * Null and 0 are different answers, exactly as for `Offer.valueTHB`.
   */
  fromTHB: number | null;
  /**
   * The Department of Tourism licence number the operator STATES. Required
   * for a tour; shown as stated, never as verified.
   */
  licenceNo: string | null;
  /** False when the operator has paused it. A paused listing takes no inquiries. */
  active: boolean;
  /**
   * One photograph the operator put up, or null. Never a stock picture: a
   * listing with no photograph of its own shows its kind, not somebody
   * else's view. A stay may show its property's first photograph instead.
   */
  photoUrl: string | null;
  /** How long it takes, in minutes, as the operator states it. */
  durationMinutes: number | null;
  /** When it leaves, "08:00", as the operator states it. */
  departsAt: string | null;
  /**
   * What comes with it, in the operator's own words. Chinese only where the
   * app writes the copy itself (its demo); an operator is asked for none.
   */
  includes: { en: string; th: string; zh?: string } | null;
  /** The largest group the operator takes. */
  maxParty: number | null;
}

/**
 * Why a listing cannot be shown to travellers, or null when nothing here
 * refuses it.
 *
 * Only one rule today, and it is the one that matters: a tour with no stated
 * licence number. A platform that knowingly lists tours from operators who
 * will not even state a licence is a platform the tourism-licence question is
 * already being answered against.
 */
export function listingRefusal(listing: Pick<Listing, 'kind' | 'licenceNo'>): Bilingual | null {
  if (listing.kind === 'tour' && (listing.licenceNo ?? '').trim() === '') {
    return {
      en: 'A tour is not listed until its operator states a Department of Tourism licence number.',
      th: 'ทัวร์จะไม่ถูกแสดงจนกว่าผู้ประกอบการจะระบุเลขใบอนุญาตประกอบธุรกิจนำเที่ยว',
      zh: '在经营者提供旅游局执照编号之前，旅游团不会被列出。',
    };
  }
  return null;
}

/** Said beside every licence number, because nobody here checked it. */
export const LICENCE_STATED: Bilingual = {
  en: 'Licence number as stated by the operator. ChivarGo has not verified it.',
  th: 'เลขใบอนุญาตตามที่ผู้ประกอบการระบุ ChivarGo ยังไม่ได้ตรวจสอบ',
  zh: '执照编号由经营者自行提供，ChivarGo 未对其进行验证。',
};

/* ------------------------------------------------------------ inquiries -- */

/**
 * The states an inquiry is ever WRITTEN in.
 *
 * `expired` is not among them. It is derived on every read - see
 * `inquiryState` - so the window can change without a sweep rewriting rows.
 */
export type StoredInquiryState = 'sent' | 'answered' | 'declined' | 'withdrawn';

/**
 * What the traveller and the operator are shown.
 *
 * `expired`, `booked` and `cancelled` are all DERIVED and none of them is
 * stored on the inquiry. The inquiry still leaves `sent` exactly once and
 * never changes again - see the trigger in migrations.ts - so an operator
 * cannot rewrite an answer the traveller has already read.
 *
 * STILL NOT A RESERVATION, which is the part of docs/61 that has not changed.
 * A `bookings` row says the two of them agreed and the stay happened; it does
 * not hold a date, reserve a room, or set a price. The platform never stands
 * between them. What is new is only that an outcome both sides confirm can
 * now be written down, because a commission has to be billed on something
 * that happened rather than on something that was offered.
 */
export type InquiryState = StoredInquiryState | 'expired' | 'booked' | 'cancelled';

export interface Inquiry {
  id: string;
  listingId: string;
  userId: string;
  /** The day the traveller is asking about. YYYY-MM-DD. */
  forDate: string;
  partySize: number;
  message: string;
  state: StoredInquiryState;
  sentAt: string;
  /** Set once, by the operator's answer or decline. */
  answeredAt: string | null;
  answer: string | null;
  /** The operator's quote in baht, when they gave one. Theirs, not ours. */
  quoteTHB: number | null;
}

/**
 * What the two of them agreed, after the fact.
 *
 * NOT A RESERVATION AND NOT A PRICE THIS PLATFORM SET. The operator records
 * what was agreed once an answered inquiry turned into a stay, and the
 * traveller confirms that it happened. Neither is a promise about the future:
 * both are statements about the past, which is the only kind of thing a
 * commission may be billed on.
 *
 * `agreedTHB` IS A DIFFERENT FACT FROM `quoteTHB`. The quote is what the
 * operator offered; the agreed amount is what they settled on, and they
 * differ often enough that overwriting one with the other would lose the
 * answer to "did they negotiate". Both are kept.
 */
export interface Booking {
  inquiryId: string;
  /** What was agreed, in baht. Required: a booking with no figure bills nothing. */
  agreedTHB: number;
  /** The operator host that recorded it. Checked against the listing, never taken from a form. */
  recordedBy: string;
  recordedAt: string;
  /**
   * When the traveller confirmed the stay happened. Set once.
   *
   * THIS IS THE FIELD A COMMISSION HANGS ON. We do not hold the money, so
   * without the traveller's side an operator could simply say nobody came -
   * and at a ten per cent fee the incentive to say so is real. Two sides
   * agreeing is the only version of this we can bill honestly.
   */
  guestConfirmedAt: string | null;
  cancelledAt: string | null;
  cancelledBy: 'operator' | 'traveller' | null;
}

/**
 * Whether this booking may be billed: both sides agreed, nobody cancelled.
 *
 * One function so the invoice, the console and any report all answer the
 * question the same way. A booking the traveller never confirmed is not
 * billable and never becomes billable by waiting.
 */
export const billable = (booking: Pick<Booking, 'guestConfirmedAt' | 'cancelledAt'>): boolean =>
  booking.guestConfirmedAt !== null && booking.cancelledAt === null;

/* ------------------------------------------------ what crosses the wire -- */

/**
 * Shapes the API sends and the app reads, defined here so the two cannot
 * disagree about them. They were first written in the API service, where the
 * app could not import them - which is how a server and a client drift.
 */

/** An inquiry with the state every screen should actually show. */
export interface InquiryView extends Inquiry {
  /** The DERIVED state. `state` is what is stored; this is what is true now. */
  now: InquiryState;
  /**
   * What came of it, or null while nothing has.
   *
   * Carried beside the inquiry rather than folded into it, because the two are
   * separate facts written at separate times by separate people - and the
   * inquiry's own row is never rewritten.
   */
  booking: Booking | null;
}

/** A listing as the app lists it. */
export interface ListingCard extends Listing {
  /**
   * The operator's median hours to answer, or null until they have answered
   * enough for it to be more than an anecdote.
   */
  responseHours: number | null;
  /**
   * A made-up operator, not a business. Every screen that shows such a
   * listing says "Example · not a real business", in both languages.
   *
   * Set from one fact and never inferred: `hosts.example` on the server, put
   * there by `add-host.ts --example`; the demo build sets it on its own
   * made-up operator. A real operator's listing does not carry the key at
   * all, and `inquiry-routes.test.ts` holds the server to that - the label
   * is worth nothing if it can appear on a business by accident, and worth
   * less if it can be missing from an example.
   *
   * An example is also shown no `responseHours`: a median over answers
   * nobody wrote is a promise about a business that does not exist.
   */
  example?: true;
}

/** One of a traveller's own questions, with what it was about. */
export interface TravellerInquiry extends InquiryView {
  listing: Pick<ListingCard, 'title' | 'operatorName' | 'kind' | 'whereLabel' | 'example'>;
}

/**
 * How long an operator has to answer before the inquiry reads as expired.
 *
 * Three days because a traveller on a week's holiday who hears nothing for
 * three days has made other plans, and an answer after that is an answer to
 * a question nobody is still asking.
 */
export const ANSWER_WINDOW_DAYS = 3;

const DAY_MS = 86_400_000;

/**
 * What an inquiry is, right now.
 *
 * Unanswered inquiries expire two ways, and either is enough: the operator
 * ran out of the answer window, or the day asked about has already ended. An
 * inquiry about Saturday that is still "sent" on Sunday is not waiting for
 * anything.
 *
 * Only a `sent` inquiry can expire. An answered one was answered; a declined
 * or withdrawn one already ended, and relabelling it expired would lose why.
 */
export function inquiryState(
  inquiry: Pick<Inquiry, 'state' | 'sentAt' | 'forDate'>,
  now: Date = new Date(),
  booking: Pick<Booking, 'cancelledAt'> | null = null,
): InquiryState {
  /*
    A booking outranks the stored state, because it is the later fact. The
    inquiry itself still reads `answered` in the database - nothing rewrote
    it - and that is the point: the answer the traveller read is still there,
    with what happened next recorded beside it rather than over it.
  */
  if (booking) return booking.cancelledAt ? 'cancelled' : 'booked';
  if (inquiry.state !== 'sent') return inquiry.state;
  // One deadline, computed once, so the page that shows it and the rule that
  // enforces it cannot drift apart. The day asked about ends at the end of
  // that day, island time (UTC+7).
  return now.getTime() > answerBy(inquiry).getTime() ? 'expired' : 'sent';
}

/**
 * The moment an unanswered inquiry stops being answerable.
 *
 * The earlier of the two ways it expires - the window closing, or the day
 * asked about ending on the island - as one instant, so an operator can be
 * told how long they have. Kept beside `inquiryState` so the page can never
 * compute a deadline that disagrees with the rule that enforces it.
 */
export function answerBy(inquiry: Pick<Inquiry, 'sentAt' | 'forDate'>): Date {
  const windowEnds = Date.parse(inquiry.sentAt) + ANSWER_WINDOW_DAYS * DAY_MS;
  const dayEnds = Date.parse(`${inquiry.forDate}T23:59:59.999+07:00`);
  return new Date(Math.min(windowEnds, dayEnds));
}

export const STATE_LABEL: Record<InquiryState, Bilingual> = {
  sent: { en: 'Sent — nothing is reserved', th: 'ส่งแล้ว — ยังไม่มีการจองใดๆ', zh: '已发送 — 尚未预订任何内容' },
  answered: { en: 'Answered', th: 'ตอบแล้ว', zh: '已回复' },
  declined: { en: 'Declined by the operator', th: 'ผู้ประกอบการปฏิเสธ', zh: '经营者已婉拒' },
  withdrawn: { en: 'Withdrawn', th: 'ถอนคำถามแล้ว', zh: '已撤回' },
  expired: { en: 'No answer in time', th: 'ไม่ได้รับคำตอบทันเวลา', zh: '未在期限内收到回复' },
  booked: { en: 'Agreed and stayed', th: 'ตกลงและเข้าพักแล้ว', zh: '已达成并入住' },
  cancelled: { en: 'Cancelled', th: 'ยกเลิกแล้ว', zh: '已取消' },
};

/* -------------------------------------------------------------- limits -- */

/** Party sizes a single inquiry can ask about. Past this it is a group booking and a phone call. */
export const MAX_PARTY = 20;

/** Long enough to explain a need, short enough to stay a question. */
export const MAX_MESSAGE = 1000;

/** How far ahead a traveller can ask. Past a year, an operator has no answer to give. */
export const MAX_DAYS_AHEAD = 365;

export type InquiryProblem = 'party_size' | 'message' | 'date_format' | 'date_past' | 'date_far';

/**
 * What is wrong with a new inquiry, or an empty list when nothing is.
 *
 * Returns every problem rather than the first, so a form can show them all
 * at once instead of making somebody submit four times to find four mistakes.
 */
export function inquiryProblems(
  input: { forDate: string; partySize: number; message: string },
  now: Date = new Date(),
): InquiryProblem[] {
  const problems: InquiryProblem[] = [];
  if (!Number.isInteger(input.partySize) || input.partySize < 1 || input.partySize > MAX_PARTY) {
    problems.push('party_size');
  }
  const message = input.message.trim();
  if (message === '' || message.length > MAX_MESSAGE) problems.push('message');

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.forDate) || Number.isNaN(Date.parse(input.forDate))) {
    problems.push('date_format');
    return problems;
  }
  const endOfDay = Date.parse(`${input.forDate}T23:59:59.999+07:00`);
  if (endOfDay < now.getTime()) problems.push('date_past');
  else if (endOfDay - now.getTime() > MAX_DAYS_AHEAD * DAY_MS) problems.push('date_far');
  return problems;
}

export const PROBLEM_LABEL: Record<InquiryProblem, Bilingual> = {
  party_size: {
    en: `Say how many people, from 1 to ${MAX_PARTY}. A bigger group is a phone call.`,
    th: `ระบุจำนวนคน ตั้งแต่ 1 ถึง ${MAX_PARTY} คน หากมากกว่านั้นควรโทรคุยโดยตรง`,
    zh: `请说明人数，1 至 ${MAX_PARTY} 人。人数更多时请直接致电。`,
  },
  message: {
    en: `Write a question for the operator, up to ${MAX_MESSAGE} characters.`,
    th: `เขียนคำถามถึงผู้ประกอบการ ไม่เกิน ${MAX_MESSAGE} ตัวอักษร`,
    zh: `写下要问经营者的问题，不超过 ${MAX_MESSAGE} 个字符。`,
  },
  date_format: { en: 'Choose the day you are asking about.', th: 'เลือกวันที่ต้องการสอบถาม', zh: '请选择你要咨询的日期。' },
  date_past: { en: 'That day has already passed.', th: 'วันนั้นผ่านไปแล้ว', zh: '那一天已经过去了。' },
  date_far: {
    en: `Operators can only answer for the next ${MAX_DAYS_AHEAD} days.`,
    th: `ผู้ประกอบการตอบได้เฉพาะภายใน ${MAX_DAYS_AHEAD} วันข้างหน้า`,
    zh: `经营者只能回复未来 ${MAX_DAYS_AHEAD} 天以内的咨询。`,
  },
};

/**
 * The refusal of an incomplete inquiry, naming every problem.
 *
 * One sentence in one place, because two things say it: the API, and the
 * demo build that stands in for it. A demo that refused in words the server
 * would not use would be demonstrating a different product.
 */
export function incompleteInquiry(problems: readonly InquiryProblem[]): string {
  return `The inquiry is not complete. ${problems.map((p) => PROBLEM_LABEL[p].en).join(' ')}`;
}

/* ------------------------------------------------------ what is said -- */

/**
 * Shown when an inquiry is sent and on every inquiry after. The most
 * important sentence in the module, and it is a refusal.
 */
export const INQUIRY_IS_NOT_A_BOOKING: Bilingual = {
  en: 'This is a question, not a booking. Nothing is reserved and no money moves through '
    + 'ChivarGo. The operator will answer here, and anything you agree is between you and them.',
  th: 'นี่คือการสอบถาม ไม่ใช่การจอง ยังไม่มีการจองใดๆ และไม่มีเงินผ่าน ChivarGo '
    + 'ผู้ประกอบการจะตอบกลับที่นี่ และสิ่งที่ตกลงกันเป็นเรื่องระหว่างคุณกับผู้ประกอบการ',
  zh: '这是一次咨询，不是预订。没有任何预留，也没有款项经过 ChivarGo。'
    + '经营者会在这里回复，你们达成的任何约定都是你与对方之间的事。',
};

/**
 * The sentence under an operator's answer, with the operator as its subject.
 *
 * A quote is the operator's. Never "the price is", always "X quotes".
 */
export function answerNote(operatorName: string, quoteTHB: number | null): Bilingual {
  const baht = quoteTHB === null ? '' : quoteTHB.toLocaleString('en-US');
  return {
    en: quoteTHB === null
      ? `${operatorName} answered. Nothing is booked until you agree it with them directly, `
        + 'and ChivarGo takes no payment for it.'
      : `${operatorName} answered and quotes ${baht} THB. Nothing is booked until you agree it `
        + 'with them directly, and ChivarGo takes no payment for it.',
    th: quoteTHB === null
      ? `${operatorName} ตอบกลับแล้ว ยังไม่มีการจองจนกว่าคุณจะตกลงกับผู้ประกอบการโดยตรง `
        + 'และ ChivarGo ไม่ได้รับชำระเงินในส่วนนี้'
      : `${operatorName} ตอบกลับแล้ว และเสนอราคา ${baht} บาท ยังไม่มีการจองจนกว่าคุณจะตกลงกับ`
        + 'ผู้ประกอบการโดยตรง และ ChivarGo ไม่ได้รับชำระเงินในส่วนนี้',
    zh: quoteTHB === null
      ? `${operatorName} 已回复。在你与对方直接约定之前都不算预订，`
        + 'ChivarGo 也不会为此收取任何款项。'
      : `${operatorName} 已回复，报价 ${baht} 泰铢。在你与对方直接约定之前都不算预订，`
        + 'ChivarGo 也不会为此收取任何款项。',
  };
}

/**
 * What the operator is told about the traveller, and what they are not.
 *
 * No phone number or email is handed over by the platform. A traveller who
 * wants to share one types it into their own message; that is their choice,
 * made by them.
 */
export const OPERATOR_PRIVACY: Bilingual = {
  en: 'You see the traveller’s question, date and party size. ChivarGo does not give you their '
    + 'phone or email; if they want you to have one, it is in their message.',
  th: 'คุณเห็นคำถาม วันที่ และจำนวนคนของนักท่องเที่ยว ChivarGo ไม่ได้ให้เบอร์โทรหรืออีเมลของเขา '
    + 'หากเขาต้องการให้คุณติดต่อ เขาจะระบุไว้ในข้อความเอง',
  zh: '你能看到旅行者的问题、日期和人数。ChivarGo 不会把他们的电话或电子邮件给你；'
    + '如果他们希望你知道，会写在自己的留言里。',
};
