/**
 * Asking for a boat and a bed in one go, and where each of them then stands.
 *
 * ONE FORM, STILL TWO SELLERS. The traveller fills one page; what leaves it is
 * a request to a boat and a question to a property. Each says yes in its own
 * time, each is paid directly, and nothing here adds the two prices together:
 * a single price for transport and a room is a tour package in law, which
 * ChivarGo is not licensed to sell (docs/83 §9).
 */

import { BOAT_PIERS, sailsOn, statedSailings, type BoatCrossing, type BoatPier, type BoatSailing, type SeatHold } from './boat.ts';
import { isCalendarDate } from './accommodation.ts';
import { islandDateKey } from './wallet.ts';
import type { InquiryView } from './inquiry.ts';
import type { BundleState } from './trip-bundle.ts';
import type { Localised } from './types.ts';

/** Past this, a stay is a conversation and not a line in a form. */
export const TRIP_NIGHTS_MAX = 14;

/** Only a boat that ends on the island can be the first half of a stay there. */
export const goesToIsland = (crossing: Pick<BoatCrossing, 'toPierId'>, piers: readonly BoatPier[] = BOAT_PIERS): boolean =>
  piers.find((p) => p.id === crossing.toPierId)?.side === 'island';

const islandTime = (now: Date): string =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);

/** Whether a sailing is behind us on the island's clock, not the phone's. */
export function hasLeft(date: string, time: string, now: Date = new Date()): boolean {
  const today = islandDateKey(now);
  return date < today || (date === today && time < islandTime(now));
}

/** The stated sailings still to leave on one island day, earliest first. */
export function sailingsOn(crossing: BoatCrossing, date: string, now: Date = new Date()): BoatSailing[] {
  if (!isCalendarDate(date)) return [];
  const noon = new Date(`${date}T12:00:00+07:00`);
  return statedSailings(crossing)
    .filter((s) => sailsOn(s, noon) && !hasLeft(date, s.at, now))
    .sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * The question to the property, ready to send and open to edit.
 *
 * An inquiry carries one day and a party. The nights and the boat are in the
 * words, because that is where the property will read them.
 */
export function draftStayMessage(about: { partySize: number; nights: number; sailsAt: string }): Required<Localised> {
  const { partySize, nights, sailsAt } = about;
  return {
    en: `Do you have a room for ${partySize} ${partySize === 1 ? 'person' : 'people'}, ${nights} ${nights === 1 ? 'night' : 'nights'}? `
      + `We plan to take the ${sailsAt} boat that day. How much is it, and how do we pay you?`,
    th: `มีห้องสำหรับ ${partySize} คน ${nights} คืนไหม ตั้งใจจะไปเรือรอบ ${sailsAt} ในวันนั้น ราคาเท่าไร และจ่ายเงินอย่างไร`,
    zh: `请问有适合 ${partySize} 人、住 ${nights} 晚的房间吗？我们打算乘当天 ${sailsAt} 的船。价格是多少，怎么付款？`,
  };
}

/** Said beside the send button: who gets the money. */
export const TRIP_PAYS_TWO_SELLERS: Required<Localised> = {
  en: 'You pay the boat and the property separately, each one directly. ChivarGo takes no payment and adds no package price.',
  th: 'จ่ายค่าเรือให้เรือ และจ่ายค่าห้องให้ที่พัก แยกกันโดยตรง ChivarGo ไม่รับเงินและไม่มีราคาแพ็กเกจ',
  zh: '船费付给船家，房费付给住宿方，分别直接支付。ChivarGo 不收款，也没有套餐价。',
};

/** Nothing links a listing to an island yet, so the reader has to look. */
export const CHECK_WHERE_THE_STAY_IS: Required<Localised> = {
  en: 'Check where the place is before you send. ChivarGo has not checked that it is on the island this boat goes to.',
  th: 'ดูที่ตั้งของที่พักก่อนส่ง ChivarGo ยังไม่ได้ตรวจว่าที่พักอยู่บนเกาะเดียวกับที่เรือไป',
  zh: '发送前请确认住宿的位置。ChivarGo 尚未核实它是否在这班船前往的岛上。',
};

/** Whether the boat's own seller, and the property, have each said yes. */
export const boatAgreed = (hold: Pick<SeatHold, 'status' | 'confirmedAt'>): boolean =>
  hold.status === 'open' && Boolean(hold.confirmedAt);
export const stayAgreed = (stay: Pick<InquiryView, 'now'>): boolean => stay.now === 'booked';

const baht = (n: number): string => n.toLocaleString('en-US');

/** Where the boat half stands, in one sentence. */
export function sayBoatHalf(hold: SeatHold): Required<Localised> {
  if (hold.status === 'cancelled') {
    return hold.cancelledBy === 'operator'
      ? { en: 'The boat cancelled these seats.', th: 'เรือยกเลิกที่นั่งนี้แล้ว', zh: '船家已取消这些座位。' }
      : { en: 'You gave these seats back.', th: 'คุณคืนที่นั่งนี้แล้ว', zh: '你已退回这些座位。' };
  }
  if (!hold.boat) {
    return {
      en: 'Nobody from this boat answers in the app, so this is a note of your plan. Buy the ticket at the pier.',
      th: 'เรือลำนี้ยังไม่มีคนตอบในแอป รายการนี้จึงเป็นแค่แผนของคุณ ซื้อตั๋วที่ท่าเรือ',
      zh: '这艘船没有人在应用中回复，因此这只是你的计划。请到码头买票。',
    };
  }
  const name = hold.boat.name;
  if (hold.confirmedAt) {
    return {
      en: `${name} confirmed your ticket and your payment.`,
      th: `${name} ยืนยันตั๋วและการจ่ายเงินของคุณแล้ว`,
      zh: `${name} 已确认你的船票和付款。`,
    };
  }
  const fare = hold.amountThb == null ? null : baht(hold.amountThb);
  return {
    en: `Waiting for ${name} to say yes.${fare ? ` The fare is ${fare} THB, paid to the boat.` : ''}`,
    th: `รอ ${name} ยืนยัน${fare ? ` ค่าเรือ ${fare} บาท จ่ายให้เรือโดยตรง` : ''}`,
    zh: `正在等待 ${name} 确认。${fare ? `船费 ${fare} 泰铢，直接付给船家。` : ''}`,
  };
}

/** Where the stay half stands, in one sentence. A price here is the property's. */
export function sayStayHalf(stay: InquiryView, who: string): Required<Localised> {
  switch (stay.now) {
    case 'sent':
      return { en: `Waiting for ${who} to answer.`, th: `รอ ${who} ตอบ`, zh: `正在等待 ${who} 回复。` };
    case 'answered': {
      const quote = stay.quoteTHB === null ? null : baht(stay.quoteTHB);
      return {
        en: `${who} answered${quote ? ` and quotes ${quote} THB` : ''}. The room is not yours until you agree it with them directly.`,
        th: `${who} ตอบแล้ว${quote ? ` เสนอราคา ${quote} บาท` : ''} ยังไม่ได้ห้องจนกว่าคุณจะตกลงกับที่พักโดยตรง`,
        zh: `${who} 已回复${quote ? `，报价 ${quote} 泰铢` : ''}。在你与对方直接约定之前，房间还不是你的。`,
      };
    }
    case 'booked': {
      const agreed = stay.booking ? baht(stay.booking.agreedTHB) : null;
      return {
        en: `${who} recorded your room${agreed ? ` at ${agreed} THB, paid to the property` : ''}.`,
        th: `${who} บันทึกการจองห้องให้คุณแล้ว${agreed ? ` ราคา ${agreed} บาท จ่ายให้ที่พักโดยตรง` : ''}`,
        zh: `${who} 已为你登记房间${agreed ? `，价格 ${agreed} 泰铢，直接付给住宿方` : ''}。`,
      };
    }
    case 'declined': return { en: `${who} has no room for you that day.`, th: `${who} รับไม่ได้ในวันนั้น`, zh: `${who} 当天无法接待。` };
    case 'withdrawn': return { en: 'You withdrew this question.', th: 'คุณถอนคำถามนี้แล้ว', zh: '你已撤回这条咨询。' };
    case 'expired': return { en: `${who} did not answer in time.`, th: `${who} ไม่ได้ตอบภายในเวลา`, zh: `${who} 未在期限内回复。` };
    default: return { en: `The room with ${who} was cancelled.`, th: `การจองห้องกับ ${who} ถูกยกเลิกแล้ว`, zh: `${who} 的房间已取消。` };
  }
}

/**
 * The one sentence over both halves once somebody has said yes. Null when
 * nobody has: `sayBundle` already has the words for that.
 */
export function sayAgreed(
  state: BundleState, agreed: { boat: boolean; stay: boolean }, who: string,
): Required<Localised> | null {
  if (state === 'both' && agreed.boat && agreed.stay) {
    return {
      en: `The boat and ${who} have both said yes. They are still two separate bookings: if one changes, tell the other yourself.`,
      th: `เรือและ ${who} ยืนยันแล้วทั้งคู่ แต่ยังเป็นการจองสองรายการแยกกัน ถ้าฝั่งหนึ่งเปลี่ยน ต้องบอกอีกฝั่งเอง`,
      zh: `船家和 ${who} 都已同意。它们仍是两笔独立的预订：一边有变动时，请自行告知另一边。`,
    };
  }
  if (state === 'both' && agreed.boat) {
    return {
      en: `The boat has said yes. ${who} has not yet, so do not count on the room.`,
      th: `เรือยืนยันแล้ว แต่ ${who} ยังไม่ยืนยัน ห้องจึงยังไม่แน่นอน`,
      zh: `船家已同意，但 ${who} 尚未同意，房间还不能确定。`,
    };
  }
  if (state === 'both' && agreed.stay) {
    return {
      en: `${who} has said yes to the room. The boat has not confirmed your seats.`,
      th: `${who} ยืนยันห้องแล้ว แต่เรือยังไม่ได้ยืนยันที่นั่ง`,
      zh: `${who} 已同意房间，但船家尚未确认座位。`,
    };
  }
  if (state === 'boat-only' && agreed.boat) {
    return {
      en: `There is no room with ${who} any more. Your boat ticket still stands. To change it, talk to the seller.`,
      th: `ไม่มีห้องกับ ${who} แล้ว แต่ตั๋วเรือของคุณยังอยู่ ถ้าจะเปลี่ยนให้คุยกับคนขายตั๋ว`,
      zh: `${who} 的房间已经没有了，但你的船票仍然有效。如需更改，请联系售票员。`,
    };
  }
  if (state === 'stay-only' && agreed.stay) {
    return {
      en: `You no longer hold seats on the crossing. Your room with ${who} still stands, and cancelling it is still up to you.`,
      th: `คุณไม่มีที่นั่งบนเรือแล้ว แต่ห้องกับ ${who} ยังอยู่ ถ้าจะยกเลิกห้องต้องทำเอง`,
      zh: `你已没有渡船座位，但 ${who} 的房间仍然保留。要不要取消由你决定。`,
    };
  }
  return null;
}
