/**
 * The property's own booking switch, as the sale-status panel shows it.
 *
 * Kept beside the panel rather than in it: the panel says whether rooms can be
 * sold, and this says whether the property wants them sold to strangers.
 */

import { islandDateKey, type AccommodationProperty } from '@chivago/core';
import { BOOKING_PROMISES, type BookingPromise } from '../accommodation-opening.ts';
import { html, type Raw } from './html.ts';
import { type Locale } from './i18n.ts';

type Words = readonly [th: string, en: string, zh: string];

const say = (locale: Locale, [th, en, zh]: Words): string =>
  locale === 'th' ? th : locale === 'zh' ? zh : en;

const PROMISE_TEXT: Record<BookingPromise, Words> = {
  checksDaily: ['มีคนเปิดดูหน้านี้ทุกวัน ระบบยังไม่ส่งอีเมลหรือ LINE เมื่อมีจองใหม่หรือยกเลิก',
    'Somebody opens this page every day. New bookings and cancellations are not sent by email or LINE yet.',
    '每天都有人查看此页面。新预订和取消目前不会通过邮件或 LINE 通知。'],
  paidAtDesk: ['เก็บเงินเต็มจำนวนที่เคาน์เตอร์ การจ่ายในแอปยังเป็นแบบจำลอง ไม่มีเงินเข้า',
    'We collect the full amount at the desk. Paying in the app is still pretend, and no money arrives from it.',
    '我们在前台收取全款。App 内付款仍为模拟，不会有款项到账。'],
  roomsAreReal: ['จำนวนห้อง ราคา และเงื่อนไขยกเลิกตรงกับที่ใช้จริง และห้องที่เปิดขายไม่ได้ขายซ้ำที่อื่น',
    'The room counts, prices and cancellation terms are the real ones, and the rooms on sale are not also sold elsewhere.',
    '房间数量、价格和取消条款均属实，且在售房间未在其他渠道重复销售。'],
};

/*
  WHAT IS SHOWN AFTER A STOP, which is the only time this form appears now.

  It used to be the gate: a published hotel saw it before it had ever sold
  anything, and had to tick three boxes to get past. The three sentences are
  still here, because they are the truest description of what taking an app
  booking means at this stage - no email when one arrives, money collected at
  the desk, rooms that are really free - but they are told to the operator,
  not demanded back from them. Publishing was the decision.
*/
const startForm = (propertyId: string, csrf: string, locale: Locale): Raw => html`<div class="sale-opening">
    <h3>${say(locale, ['เปิดรับจองอีกครั้ง', 'Take bookings again', '重新接受预订'])}</h3>
    <p>${say(locale, ['ลูกค้าที่จองจะมาที่เคาน์เตอร์ตามวันที่จองจริง ตอนนี้หมายความว่า',
      'A guest who books will be at your desk on that date. Right now that means:',
      '预订的客人会在当天到达前台。目前这意味着：'])}</p>
    <ul>
      ${BOOKING_PROMISES.map((promise) => html`<li>${say(locale, PROMISE_TEXT[promise])}</li>`)}
    </ul>
    <form method="post" action="/console/accommodations/${propertyId}/take-bookings">
      <input type="hidden" name="csrf" value="${csrf}">
      <button class="btn btn-primary" type="submit">${say(locale, ['เปิดรับจอง', 'Start taking bookings', '开始接受预订'])}</button>
    </form>
  </div>`;

const stopForm = (propertyId: string, since: string, csrf: string, locale: Locale): Raw => html`<div class="sale-opening on">
    <p>${say(locale, ['ที่พักนี้เปิดรับจองในแอปตั้งแต่', 'This property has taken app bookings since', '本住宿开始接受 App 预订的日期：'])}
      <b>${islandDateKey(new Date(since))}</b></p>
    <form method="post" action="/console/accommodations/${propertyId}/stop-bookings">
      <input type="hidden" name="csrf" value="${csrf}">
      <button class="sale-fix" type="submit">${say(locale, ['หยุดรับจองใหม่', 'Stop new bookings', '停止接受新预订'])}</button>
      <small>${say(locale, ['การจองที่มีอยู่แล้วไม่ถูกยกเลิก ลูกค้ายังมาตามวันเดิม',
        'Bookings already made are not cancelled. Those guests are still coming.',
        '已有预订不会取消，客人仍会按原日期入住。'])}</small>
    </form>
  </div>`;

/** Nothing for a draft: it has to be published before it can promise anything. */
export function bookingSwitch(p: AccommodationProperty, csrf: string, locale: Locale): Raw | '' {
  if (p.takesBookings) return stopForm(p.id, p.takesBookingsSince ?? p.publishedAt ?? '', csrf, locale);
  return p.status === 'published' ? startForm(p.id, csrf, locale) : '';
}

/** The panel's headline, from the furthest thing in the way to nothing at all. */
export function saleHeadline(
  state: { ready: boolean; takesBookings: boolean; bookingOpen: boolean }, locale: Locale,
): string {
  if (!state.ready) return say(locale, ['ยังจองไม่ได้', 'Nobody can book yet', '尚不可预订']);
  if (!state.takesBookings) {
    return say(locale, ['พร้อมขายแล้ว แต่คุณยังไม่ได้เปิดรับจอง',
      'Ready to sell, but you are not taking bookings yet', '已可销售，但您尚未开始接受预订']);
  }
  if (!state.bookingOpen) {
    return say(locale, ['พร้อมขายแล้ว รอเปิดระบบจองในแอป',
      'Ready to sell, waiting for in-app booking', '已可销售，等待开放应用内预订']);
  }
  return say(locale, ['จองได้แล้ว', 'Bookable now', '可以预订']);
}

export const OPENING_CSS = `.sale-opening{margin-top:16px;padding-top:14px;border-top:1px solid rgba(15,76,126,.14)}
.sale-opening h3{margin:0 0 4px;font-size:17px}
.sale-opening p{margin:0 0 10px;color:#5c7a92;font-size:14px}
.sale-opening p b{color:#0a3d70}
.sale-opening form{display:grid;gap:8px;justify-items:start}
.sale-opening label{display:flex;align-items:flex-start;gap:10px;min-height:44px;padding:6px 0;font-size:15px;line-height:1.5;cursor:pointer}
.sale-opening label input{flex:none;width:20px;height:20px;margin:2px 0 0}
.sale-opening .btn,.sale-opening .sale-fix{min-height:44px;cursor:pointer}
.sale-opening.on form{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}
.sale-opening.on small{color:#5c7a92;font-size:13px}
`;
