/**
 * Running the hotel, as opposed to listing it.
 *
 * The six steps next door build a property: its photos, its rooms, its rates.
 * These screens are the other half - the morning queue, the board of rooms,
 * who is in which one, who still owes money, and what the month came to.
 *
 * SERVER-RENDERED, NO JAVASCRIPT, like the rest of this console. Every button
 * below is a form post that lands back on the same page. A desk on the
 * island's connection should be able to check a guest in with a page that
 * failed to load half its assets; see console/html.ts for the whole argument.
 */

import { html, type Raw } from './html.ts';
import type { Locale } from './i18n.ts';
import { hospitalityIcon } from './hospitality-ui.ts';
import type { AccommodationProperty } from '@chivago/core';
import type { DeskDay, DeskEntry } from '../accommodation-desk.ts';
import type {
  HousekeepingTask, RoomBoardEntry, RoomCalendar, RoomState, RoomUnitView,
} from '../accommodation-rooms.ts';
import type { GuestRecord } from '../accommodation-guests.ts';
import type { Dashboard, PeriodReport } from '../accommodation-reports.ts';
import { BLOCKER_STEP, type PublishBlocker } from '../accommodation-service.ts';

export type OpsView = 'dashboard' | 'desk' | 'rooms' | 'grid' | 'housekeeping' | 'guests' | 'reports';

export const OPS_VIEWS: readonly OpsView[] = [
  'dashboard', 'desk', 'rooms', 'grid', 'housekeeping', 'guests', 'reports',
];

export const isOpsView = (value: unknown): value is OpsView =>
  typeof value === 'string' && (OPS_VIEWS as readonly string[]).includes(value);

/** Everything the chosen view needs. Only the chosen one is ever filled in. */
export interface OpsData {
  date: string;
  search: string;
  desk: DeskDay | null;
  board: RoomBoardEntry[] | null;
  grid: RoomCalendar | null;
  housekeeping: HousekeepingTask[] | null;
  guests: GuestRecord[] | null;
  report: PeriodReport | null;
  dashboard: Dashboard | null;
  /** Rooms a desk could put each booking in, keyed by reservation. */
  freeRooms: Record<string, RoomUnitView[]>;
}

export interface OpsArgs {
  csrf: string;
  view: OpsView;
  ops: OpsData;
}

const c = (locale: Locale, th: string, en: string, zh: string): string =>
  locale === 'th' ? th : locale === 'zh' ? zh : en;

const baht = (value: number): string => `฿${value.toLocaleString('en-US')}`;

const VIEW_LABEL: Record<OpsView, [string, string, string]> = {
  dashboard: ['ภาพรวม', 'Dashboard', '总览'],
  desk: ['หน้าเคาน์เตอร์', 'Front desk', '前台'],
  rooms: ['สถานะห้อง', 'Rooms', '房态'],
  grid: ['ปฏิทินรายห้อง', 'Room calendar', '房间日历'],
  housekeeping: ['แม่บ้าน', 'Housekeeping', '客房清洁'],
  guests: ['ลูกค้า', 'Guests', '客户'],
  reports: ['รายงาน', 'Reports', '报表'],
};

const VIEW_ICON: Record<OpsView, Parameters<typeof hospitalityIcon>[0]> = {
  dashboard: 'building', desk: 'users', rooms: 'bed', grid: 'calendar',
  housekeeping: 'check', guests: 'users', reports: 'wallet',
};

const STATE_LABEL: Record<RoomState, [string, string, string]> = {
  available: ['ว่าง', 'Available', '空房'],
  reserved: ['มีการจอง', 'Reserved', '已预订'],
  occupied: ['มีผู้เข้าพัก', 'Occupied', '在住'],
  cleaning: ['รอทำความสะอาด', 'Cleaning', '待清洁'],
  maintenance: ['ปิดซ่อม', 'Maintenance', '维修中'],
};

const STATUS_LABEL: Record<string, [string, string, string]> = {
  pending: ['รอยืนยัน', 'Pending', '待确认'],
  confirmed: ['ยืนยันแล้ว', 'Confirmed', '已确认'],
  checked_in: ['เข้าพักแล้ว', 'Checked in', '已入住'],
  checked_out: ['เช็กเอาต์แล้ว', 'Checked out', '已退房'],
  cancelled: ['ยกเลิก', 'Cancelled', '已取消'],
  no_show: ['ไม่มาเข้าพัก', 'No-show', '未到店'],
};

const PAY_LABEL: Record<string, [string, string, string]> = {
  unpaid: ['ยังไม่ชำระ', 'Unpaid', '未付款'],
  partially_paid: ['ชำระบางส่วน', 'Part paid', '部分付款'],
  paid: ['ชำระครบ', 'Paid', '已付清'],
  refunded: ['คืนเงินแล้ว', 'Refunded', '已退款'],
};

const label = (
  table: Record<string, [string, string, string]>, key: string, locale: Locale,
): string => {
  const found = table[key];
  return found ? c(locale, found[0], found[1], found[2]) : key;
};

const localeTag = (locale: Locale): string =>
  locale === 'th' ? 'th-TH' : locale === 'zh' ? 'zh-CN' : 'en-GB';

const shortDay = (date: string, locale: Locale): string => {
  const at = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(at.getTime())) return date;
  const day = at.toLocaleDateString(localeTag(locale), { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const weekday = at.toLocaleDateString(localeTag(locale), { weekday: 'short', timeZone: 'UTC' });
  return `${weekday} ${day}`;
};

const shift = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The hidden fields every action form needs to come back to this screen. */
const hidden = (args: OpsArgs, propertyId: string): Raw => html`<input type="hidden" name="csrf" value="${args.csrf}"><input type="hidden" name="propertyId" value="${propertyId}"><input type="hidden" name="view" value="${args.view}"><input type="hidden" name="opsDate" value="${args.ops.date}">`;

/** The row of screens across the top. */
function opsNav(p: AccommodationProperty, args: OpsArgs, locale: Locale): Raw {
  return html`<nav class="ops-nav">${OPS_VIEWS.map((view) => html`<a class="${view === args.view ? 'on' : ''}" href="/console/accommodations?id=${p.id}&view=${view}&opsDate=${args.ops.date}">${hospitalityIcon(VIEW_ICON[view])}<span>${c(locale, ...VIEW_LABEL[view])}</span></a>`)}</nav>`;
}

/** A date picker that keeps the operator on the screen they are looking at. */
function datePicker(p: AccommodationProperty, args: OpsArgs, locale: Locale): Raw {
  return html`<form class="ops-date" method="get" action="/console/accommodations">
    <input type="hidden" name="id" value="${p.id}">
    <input type="hidden" name="view" value="${args.view}">
    <label>${c(locale, 'วันที่', 'Date', '日期')}
      <input type="date" name="opsDate" value="${args.ops.date}"></label>
    <button class="btn" type="submit">${c(locale, 'ดู', 'Show', '查看')}</button>
  </form>`;
}


/* ------------------------------------------------------- is it on sale? -- */

/**
 * THE ONE PANEL THAT ANSWERS "CAN ANYBODY BOOK THIS YET?"
 *
 * Every fact here already existed - roomSaleReadiness and publishProblems
 * have been returning it all along - but it was spread across six steps, so
 * an operator could set up one room type, see it look finished, and never
 * learn that three others had no price and were holding the whole property
 * in draft. The booking screen then said only "ยังจองไม่ได้", which is true
 * and useless.
 *
 * So: one panel, on every screen, that says whether a traveller can book,
 * which rooms are open, what each stuck room is stuck on, and a button that
 * goes straight to the thing that fixes it.
 */

export interface SaleRoom {
  id: string;
  name: string;
  minRateTHB: number | null;
  sellable: boolean;
  needsRatePlan: boolean;
  needsOpenNights: boolean;
  needsPublish: boolean;
  openNights: number;
  openUntil: string | null;
  /** The lowest price on the nights that are open: what a guest would pay. */
  fromTHB: number | null;
  stoppedNights: number;
  allOutOfService: boolean;
}

export interface SaleStatus {
  published: boolean;
  /** Whether the app takes bookings at all yet. Not the operator's to fix. */
  bookingOpen: boolean;
  rooms: SaleRoom[];
  blockers: PublishBlocker[];
}

const BLOCKER_TEXT: Record<PublishBlocker, [string, string, string]> = {
  description: ['ใส่คำอธิบายที่พักทั้งภาษาไทยและอังกฤษ',
    'Add the property description in Thai and English.', '填写中英文住宿介绍'],
  location: ['กรอกที่อยู่ พิกัดแผนที่ และช่องทางติดต่อให้ครบ',
    'Complete the address, map coordinates and contact details.', '填写地址、地图坐标和联系方式'],
  property_photo: ['เพิ่มรูปที่พักอย่างน้อย 1 รูป',
    'Add at least one property photo.', '至少添加一张住宿照片'],
  no_room_type: ['เพิ่มประเภทห้องอย่างน้อย 1 ประเภท',
    'Add at least one room type.', '至少添加一种房型'],
  room_count: ['ยืนยันจำนวนห้องจริงให้ครบทุกประเภท',
    'Confirm the physical room count for every room type.', '确认每种房型的实际房间数'],
  room_photo: ['ทุกประเภทห้องต้องมีรูปอย่างน้อย 1 รูป',
    'Every room type needs at least one photo.', '每种房型至少需要一张照片'],
  rate_plan: ['ทุกประเภทห้องต้องมีแพ็กเกจราคา',
    'Every room type needs a rate plan.', '每种房型都需要价格方案'],
  no_availability: ['ยังไม่ได้เปิดขายสักวันเดียว',
    'Open availability for at least one date.', '尚未开放任何日期'],
  room_availability: ['ทุกประเภทห้องต้องมีวันที่เปิดขาย',
    'Every room type needs dated availability.', '每种房型都需要开放日期'],
  rate_price: ['ทุกแพ็กเกจราคาต้องมีราคาตามวันที่',
    'Every rate plan needs a dated price.', '每个价格方案都需要按日期设价'],
  policies: ['กรอกนโยบายที่พักให้ครบ',
    'Complete the property policies.', '填写完整的住宿政策'],
};

/** One blocker in the operator's own language. Shared with the step-6 list. */
export const blockerText = (code: PublishBlocker, locale: Locale): string =>
  c(locale, ...BLOCKER_TEXT[code]);

/** What one room is waiting for, in the order a person would fix it. */
const roomBlock = (room: SaleRoom, locale: Locale): [string, string] | null => {
  if (room.needsRatePlan) {
    return [c(locale, 'ยังไม่มีแพ็กเกจราคาและวันเปิดขาย', 'No rate plan or open nights yet', '尚无价格方案和开放日期'),
      room.minRateTHB === null
        ? c(locale, 'ต้องใส่ราคาในการ์ดห้องก่อน', 'Put a price on the room card first', '请先在房型卡片中填写价格')
        : c(locale, 'กด "เปิดขาย" ได้เลย', 'Press "Put it on sale"', '点击"开放销售"即可')];
  }
  if (room.allOutOfService) {
    return [c(locale, 'ปิดซ่อมอยู่ทุกห้อง', 'Every room is out of service', '所有房间均已停用'),
      c(locale, 'เปิดห้องกลับมาอย่างน้อย 1 ห้องในขั้นตอนที่ 4', 'Put at least one room back in service in step 4', '请在步骤 4 恢复至少一间房')];
  }
  if (room.needsOpenNights && room.stoppedNights > 0) {
    return [c(locale, `ปิดขายไว้ทุกคืน (${room.stoppedNights} คืน)`, `Every night is closed (${room.stoppedNights})`, `所有日期均已停售（${room.stoppedNights} 晚）`),
      c(locale, 'เปิดกลับได้ในขั้นตอนที่ 5', 'Reopen them in step 5', '可在步骤 5 重新开放')];
  }
  if (room.needsOpenNights) {
    return [c(locale, 'มีแพ็กเกจราคาแล้ว แต่ยังไม่ได้เปิดวันขาย', 'Has a rate plan, but no nights open', '有价格方案，但未开放日期'),
      c(locale, 'กด "เปิดขาย" เพื่อเปิดวัน', 'Press "Put it on sale" to open dates', '点击"开放销售"开放日期')];
  }
  if (room.needsPublish) {
    return [c(locale, 'ห้องพร้อมแล้ว แต่ที่พักยังไม่ได้เผยแพร่', 'Room is ready, but the property is still a draft', '房型已就绪，但住宿尚未发布'),
      c(locale, 'เคลียร์รายการข้างล่างแล้วกดเผยแพร่', 'Clear the list below, then publish', '清除下方问题后发布')];
  }
  return null;
};

/** The panel. Rendered above every screen, both here and in the step editor. */
export function saleStatusPanel(
  p: AccommodationProperty, status: SaleStatus, csrf: string, locale: Locale,
): Raw {
  const open = status.rooms.filter((room) => room.sellable);
  const ready = status.published && open.length > 0;
  const bookable = ready && status.bookingOpen;
  return html`<section class="sale-status ${bookable ? 'on' : 'off'}">
    <header>
      <div>
        <p class="kicker">${c(locale, 'สถานะการขาย', 'SALE STATUS', '销售状态')}</p>
        <h2>${bookable
          ? c(locale, 'จองได้แล้ว', 'Bookable now', '可以预订')
          : ready
            ? c(locale, 'พร้อมขายแล้ว รอเปิดระบบจองในแอป', 'Ready to sell, waiting for in-app booking', '已可销售，等待开放应用内预订')
            : c(locale, 'ยังจองไม่ได้', 'Nobody can book yet', '尚不可预订')}</h2>
        ${status.bookingOpen ? '' : html`<p>${c(locale,
          'ChivarGo ยังไม่เปิดให้จองห้องในแอป ลูกค้าเห็นห้องและราคา และส่งคำถามถึงที่พักได้ คุณเตรียมข้อมูลไว้ก่อนได้เลย',
          'ChivarGo does not take room bookings in the app yet. Guests can see your rooms and prices and ask you a question. You can prepare everything now.',
          'ChivarGo 尚未开放应用内订房。客人可查看房型与价格并向您咨询，您可以提前准备资料。')}</p>`}
        <p>${status.published
          ? c(locale, 'เผยแพร่แล้ว', 'Published', '已发布')
          : c(locale, 'ยังเป็นฉบับร่าง', 'Still a draft', '仍是草稿')}
          \u00b7 ${c(locale, 'ขายได้', 'on sale', '可售')}
          <b>${open.length}/${status.rooms.length}</b> ${c(locale, 'ประเภทห้อง', 'room types', '种房型')}</p>
      </div>
      <span class="sale-dot">${status.rooms.length ? Math.round((open.length / status.rooms.length) * 100) : 0}%</span>
    </header>

    ${status.rooms.length ? html`<ul class="sale-rooms">${status.rooms.map((room) => {
      const stuck = roomBlock(room, locale);
      return html`<li class="${stuck ? 'stuck' : 'ok'}">
        <div class="sale-room-name"><strong>${room.name}</strong>
          ${room.fromTHB !== null
            ? html`<small>${c(locale, 'ขายเริ่มต้น', 'sells from', '起售价')} \u0e3f${room.fromTHB.toLocaleString('en-US')} / ${c(locale, 'คืน', 'night', '晚')}</small>`
            : room.minRateTHB !== null
            ? html`<small>\u0e3f${room.minRateTHB.toLocaleString('en-US')} / ${c(locale, 'คืน', 'night', '晚')}</small>`
            : html`<small class="sale-warn">${c(locale, 'ยังไม่ได้ใส่ราคา', 'no price yet', '尚未设置价格')}</small>`}</div>
        <div class="sale-room-state">
          ${stuck
            ? html`<b>${stuck[0]}</b><small>${stuck[1]}</small>`
            : html`<b class="sale-ok-text">${c(locale, 'เปิดขายอยู่', 'On sale', '销售中')}</b>`}
          ${/*
              The nights show whether or not the room is stuck. A room whose
              only remaining problem is that the property is unpublished has
              a full calendar already, and hiding it would make the operator
              think the work was lost rather than merely waiting.
            */''}
          ${room.openNights > 0
            ? html`<small>${c(locale, 'เปิดไว้', 'open for', '已开放')} ${room.openNights} ${c(locale, 'คืน', 'nights', '晚')}${
                room.openUntil ? ` \u00b7 ${c(locale, 'ถึง', 'until', '至')} ${room.openUntil}` : ''}${
                room.stoppedNights > 0 ? ` \u00b7 ${c(locale, `ปิดไว้ ${room.stoppedNights} คืน`, `${room.stoppedNights} closed`, `停售 ${room.stoppedNights} 晚`)}` : ''}</small>`
            : ''}
        </div>
        ${room.needsOpenNights && room.stoppedNights > 0
          ? html`<a class="sale-fix" href="/console/accommodations?id=${p.id}&step=5">${c(locale, 'ไปเปิดกลับ', 'Reopen nights', '去重新开放')}</a>`
          : room.needsRatePlan || room.needsOpenNights
          ? (room.minRateTHB === null
            ? html`<a class="sale-fix" href="/console/accommodations?id=${p.id}&step=4">${c(locale, 'ไปใส่ราคา', 'Add a price', '去设置价格')}</a>`
            : html`<form method="post" action="/console/accommodations/${p.id}/open-for-sale">
                <input type="hidden" name="csrf" value="${csrf}">
                <input type="hidden" name="roomTypeId" value="${room.id}">
                <input type="hidden" name="days" value="90">
                <button class="sale-fix go" type="submit"
                  >${c(locale, 'เปิดขาย 90 วัน', 'Open 90 days', '开放90天')}</button>
              </form>`)
          : html`<span class="sale-fix-none"></span>`}
      </li>`;
    })}</ul>` : ''}

    ${status.blockers.length
      ? html`<div class="sale-blockers">
        <h3>${c(locale, 'ติดอยู่', 'Still blocking publication', '发布受阻')} ${status.blockers.length} ${c(locale, 'เรื่องก่อนเผยแพร่', 'item(s)', '项')}</h3>
        <ul>${status.blockers.map((code) => html`<li>
          <span>${c(locale, ...BLOCKER_TEXT[code])}</span>
          <a href="/console/accommodations?id=${p.id}&step=${BLOCKER_STEP[code]}"
            >${c(locale, 'ไปขั้นตอนที่', 'Go to step', '前往步骤')} ${BLOCKER_STEP[code]}</a>
        </li>`)}</ul>
      </div>`
      : status.published
        ? ''
        : html`<div class="sale-blockers ready">
          <h3>${c(locale, 'ข้อมูลครบแล้ว เหลือกดเผยแพร่', 'Everything is complete - only publishing is left', '信息已完整，只差发布')}</h3>
          <form method="post" action="/console/accommodations/${p.id}/publish">
            <input type="hidden" name="csrf" value="${csrf}">
            <button class="btn btn-primary" type="submit">${c(locale, 'เผยแพร่ที่พักเลย', 'Publish the property', '立即发布住宿')}</button>
          </form>
        </div>`}
  </section>`;
}

/* ------------------------------------------------------------- dashboard -- */

function dashboardView(p: AccommodationProperty, args: OpsArgs, locale: Locale): Raw {
  const d = args.ops.dashboard;
  if (!d) return html``;
  const tile = (value: string, text: string, tone = ''): Raw =>
    html`<div class="ops-tile ${tone}"><b>${value}</b><span>${text}</span></div>`;
  return html`<div class="ops-body">
    <div class="ops-tiles">
      ${tile(String(d.arrivals), c(locale, 'เช็กอินวันนี้', 'Arrivals today', '今日入住'), d.awaitingCheckIn ? 'warn' : '')}
      ${tile(String(d.departures), c(locale, 'เช็กเอาต์วันนี้', 'Departures today', '今日退房'), '')}
      ${tile(String(d.inHouse), c(locale, 'กำลังเข้าพัก', 'In house', '在住'), '')}
      ${tile(`${d.occupancyPct}%`, c(locale, 'อัตราเข้าพักวันนี้', 'Occupancy today', '今日入住率'), '')}
      ${tile(String(d.roomsDirty), c(locale, 'ห้องรอทำความสะอาด', 'Rooms to clean', '待清洁房间'), d.roomsDirty ? 'warn' : '')}
      ${tile(String(d.roomsOutOfService), c(locale, 'ห้องปิดซ่อม', 'Out of service', '维修中'), '')}
      ${tile(String(d.pending), c(locale, 'รอยืนยัน', 'Awaiting confirmation', '待确认'), d.pending ? 'warn' : '')}
    </div>
    <h3>${c(locale, 'เดือนนี้', 'This month so far', '本月至今')}</h3>
    <div class="ops-tiles">
      ${tile(baht(d.monthRevenueTHB), c(locale, 'รายได้', 'Revenue earned', '营业收入'), '')}
      ${tile(baht(d.monthCollectedTHB), c(locale, 'เก็บเงินได้แล้ว', 'Collected', '已收款'), 'ok')}
      ${tile(baht(d.monthOutstandingTHB), c(locale, 'ค้างชำระ', 'Outstanding', '未收款'), d.monthOutstandingTHB ? 'warn' : '')}
      ${tile(`${d.monthOccupancyPct}%`, c(locale, 'อัตราเข้าพัก', 'Occupancy', '入住率'), '')}
    </div>
    <p class="ops-note">${c(locale,
      'รายได้คือมูลค่าของการเข้าพักในเดือนนี้ ส่วนเก็บเงินได้แล้วคือเงินที่รับมาจริง ผลต่างคือรายการที่ต้องตามเก็บ',
      'Revenue is what this month’s stays are worth. Collected is money actually received. The gap is who to telephone.',
      '营业收入是本月住宿的价值，已收款是实际收到的钱，差额就是需要催收的部分。')}</p>
    <p class="ops-note">${c(locale, 'ดูวันอื่น', 'Looking at', '查看日期')}: ${shortDay(d.date, locale)} ·
      <a href="/console/accommodations?id=${p.id}&view=desk&opsDate=${d.date}"
        >${c(locale, 'ไปหน้าเคาน์เตอร์', 'Go to the front desk', '前往前台')}</a></p>
  </div>`;
}

/* ------------------------------------------------------------ front desk -- */

function payTag(entry: DeskEntry, locale: Locale): Raw {
  const tone = entry.paymentState === 'paid' ? 'ok'
    : entry.paymentState === 'partially_paid' ? 'part' : 'due';
  const owed = entry.totalTHB !== null && entry.paymentState !== 'paid'
    ? ` · ${baht(Math.max(0, entry.totalTHB - entry.paidTHB))}` : '';
  return html`<span class="ops-pay ${tone}">${label(PAY_LABEL, entry.paymentState, locale)}${owed}</span>${demoTag(entry, locale)}`;
}

/**
 * Said beside the real state, never instead of it.
 *
 * The guest's phone told them a payment went through, so the desk has to know
 * there was one and that it was pretend, before asking for the money.
 */
function demoTag(entry: DeskEntry, locale: Locale): Raw | null {
  if (entry.demoTHB <= 0) return null;
  return html`<span class="ops-pay demo">${c(locale,
    `แอปจำลองการจ่าย ${baht(entry.demoTHB)} ยังไม่ได้รับเงินจริง`,
    `${baht(entry.demoTHB)} was a demo in the app, not received`,
    `App 内演示付款 ${baht(entry.demoTHB)}，未实际收款`)}</span>`;
}

function deskRow(p: AccommodationProperty, entry: DeskEntry, args: OpsArgs, locale: Locale): Raw {
  const free = args.ops.freeRooms[entry.reservationId] ?? [];
  const held = entry.assignedRooms;
  const canArrive = entry.status === 'pending' || entry.status === 'confirmed';
  const due = entry.totalTHB === null ? 0 : Math.max(0, entry.totalTHB - entry.paidTHB);
  return html`<article class="ops-row">
    <div class="ops-who">
      <strong>${entry.guestName}</strong>
      <span>${entry.guestPhone || c(locale, 'ไม่มีเบอร์ติดต่อ', 'No phone', '无联系电话')}</span>
      <small class="ops-ref">${entry.reference}</small>
    </div>
    <div class="ops-when">
      <strong>${entry.roomTypeName}</strong>
      <span>${entry.checkInDate} → ${entry.checkOutDate}</span>
    </div>
    <div class="ops-rooms">
      ${held.length
        ? held.map((unit) => html`<form method="post" action="/console/accommodations/reservations/${entry.reservationId}/unassign">${hidden(args, p.id)}<input type="hidden" name="unitId" value="${unit.id}"><button class="ops-chip" type="submit" title="${c(locale, 'เอาออกจากห้องนี้', 'Take out of this room', '移出此房间')}">${unit.roomNumber} ×</button></form>`)
        : html`<small class="ops-muted">${c(locale, 'ยังไม่ได้จัดห้อง', 'No room yet', '未分配房间')}</small>`}
      ${held.length < entry.rooms && free.length
        ? html`<form method="post" action="/console/accommodations/reservations/${entry.reservationId}/assign" class="ops-pick">${hidden(args, p.id)}<select name="unitId">${free.map((unit) => html`<option value="${unit.id}">${unit.roomNumber}</option>`)}</select><button class="btn" type="submit">${c(locale, 'จัดห้อง', 'Assign', '分配')}</button></form>`
        : ''}
    </div>
    <div class="ops-state">
      <span class="tag ${entry.status === 'pending' ? 'tag-warn' : 'tag-ok'}">${label(STATUS_LABEL, entry.status, locale)}</span>
      ${payTag(entry, locale)}
    </div>
    <div class="ops-actions">
      ${entry.status === 'pending'
        ? html`<form method="post" action="/console/accommodations/reservations/${entry.reservationId}/confirm">${hidden(args, p.id)}<button class="btn" type="submit">${c(locale, 'ยืนยันการจอง', 'Confirm', '确认预订')}</button></form>`
        : ''}
      ${canArrive
        ? html`<form method="post" action="/console/accommodations/reservations/${entry.reservationId}/check-in">${hidden(args, p.id)}<button class="btn btn-primary" type="submit">${c(locale, 'เช็กอิน', 'Check in', '入住')}</button></form><form method="post" action="/console/accommodations/reservations/${entry.reservationId}/no-show">${hidden(args, p.id)}<button class="link-btn" type="submit">${c(locale, 'ไม่มาเข้าพัก', 'No-show', '未到店')}</button></form>`
        : ''}
      ${entry.status === 'checked_in'
        ? html`<form method="post" action="/console/accommodations/reservations/${entry.reservationId}/check-out">${hidden(args, p.id)}<button class="btn btn-primary" type="submit">${c(locale, 'เช็กเอาต์', 'Check out', '退房')}</button></form><form method="post" action="/console/accommodations/reservations/${entry.reservationId}/undo-check-in">${hidden(args, p.id)}<button class="link-btn" type="submit">${c(locale, 'ยกเลิกเช็กอิน', 'Undo check-in', '撤销入住')}</button></form>`
        : ''}
      ${entry.paymentState !== 'paid' && entry.status !== 'cancelled'
        ? html`<form method="post" action="/console/accommodations/reservations/${entry.reservationId}/payment" class="ops-pay-form">${hidden(args, p.id)}<select name="method"><option value="cash_on_arrival">${c(locale, 'เงินสด', 'Cash', '现金')}</option><option value="promptpay">${c(locale, 'พร้อมเพย์', 'PromptPay', 'PromptPay')}</option><option value="bank_transfer">${c(locale, 'โอนธนาคาร', 'Transfer', '银行转账')}</option><option value="card">${c(locale, 'บัตร', 'Card', '刷卡')}</option></select><input type="number" name="amountTHB" min="1" inputmode="numeric" value="${due || ''}" placeholder="฿"><button class="btn" type="submit">${c(locale, 'รับเงิน', 'Take payment', '收款')}</button></form>`
        : ''}
    </div>
  </article>`;
}

function deskView(p: AccommodationProperty, args: OpsArgs, locale: Locale): Raw {
  const day = args.ops.desk;
  if (!day) return html``;
  const seen = new Set<string>();
  const everybody = [...day.arrivals, ...day.inHouse, ...day.departures]
    .filter((entry) => (seen.has(entry.reservationId) ? false : (seen.add(entry.reservationId), true)));
  return html`<div class="ops-body">
    <div class="ops-tiles">
      <div class="ops-tile ${day.awaitingCheckIn ? 'warn' : ''}"><b>${day.awaitingCheckIn}</b>
        <span>${c(locale, 'รอเช็กอิน', 'To check in', '待入住')}</span></div>
      <div class="ops-tile ${day.awaitingCheckOut ? 'warn' : ''}"><b>${day.awaitingCheckOut}</b>
        <span>${c(locale, 'รอเช็กเอาต์', 'To check out', '待退房')}</span></div>
      <div class="ops-tile"><b>${day.inHouse.length}</b>
        <span>${c(locale, 'กำลังเข้าพัก', 'In house', '在住')}</span></div>
    </div>
    ${everybody.length
      ? html`<div class="ops-rows">${everybody.map((entry) => deskRow(p, entry, args, locale))}</div>`
      : html`<div class="stay-empty">${hospitalityIcon('calendar')}<p>${c(locale,
        'ไม่มีผู้เข้าพักในวันที่เลือก', 'Nobody is due on this date.', '所选日期没有住客。')}</p></div>`}
  </div>`;
}

/* ---------------------------------------------------------- the room board -- */

function roomsView(p: AccommodationProperty, args: OpsArgs, locale: Locale): Raw {
  const board = args.ops.board;
  if (!board) return html``;
  if (!board.length) {
    return html`<div class="ops-body"><div class="stay-empty">${hospitalityIcon('bed')}
      <p>${c(locale,
        'ยังไม่ได้สร้างเลขห้อง เพิ่มได้ที่ขั้นตอนห้องพัก',
        'No room numbers yet. Add them in the rooms step.',
        '尚未创建房号，请在房型步骤中添加。')}</p>
      <a class="btn" href="/console/accommodations?id=${p.id}&step=4">${c(locale, 'ไปสร้างเลขห้อง', 'Add room numbers', '去创建房号')}</a></div></div>`;
  }
  const byFloor = new Map<string, RoomBoardEntry[]>();
  for (const entry of board) {
    const floor = entry.unit.floor || c(locale, 'ทั้งหมด', 'All rooms', '全部');
    byFloor.set(floor, [...(byFloor.get(floor) ?? []), entry]);
  }
  return html`<div class="ops-body">
    <div class="ops-legend">${(Object.keys(STATE_LABEL) as RoomState[]).map((state) =>
      html`<span class="${state}">${label(STATE_LABEL, state, locale)}</span>`)}</div>
    ${[...byFloor.entries()].map(([floor, entries]) => html`<section class="ops-floor">
      <h4>${c(locale, 'ชั้น', 'Floor', '楼层')} ${floor}</h4>
      <div class="ops-grid-rooms">${entries.map((entry) => html`<div class="ops-room ${entry.state}">
        <b>${entry.unit.roomNumber}</b>
        <small>${label(STATE_LABEL, entry.state, locale)}</small>
        ${entry.guest ? html`<span>${entry.guest.guestName}</span><span class="ops-muted">→ ${entry.guest.checkOutDate}</span>` : ''}
        ${entry.unit.housekeeping === 'cleaning' && entry.unit.status === 'active'
          ? html`<form method="post" action="/console/accommodations/${p.id}/rooms/${entry.unit.id}/housekeeping">${hidden(args, p.id)}<input type="hidden" name="state" value="ready"><button class="link-btn" type="submit">${c(locale, 'ทำความสะอาดแล้ว', 'Mark clean', '已清洁')}</button></form>`
          : ''}
      </div>`)}</div>
    </section>`)}
  </div>`;
}

/* ------------------------------------------------------- the room calendar -- */

function gridView(p: AccommodationProperty, args: OpsArgs, locale: Locale): Raw {
  const grid = args.ops.grid;
  if (!grid) return html``;
  if (!grid.rooms.length) {
    return html`<div class="ops-body"><div class="stay-empty">${hospitalityIcon('calendar')}
      <p>${c(locale,
        'ปฏิทินรายห้องจะขึ้นเมื่อสร้างเลขห้องแล้ว',
        'The room calendar appears once rooms are numbered.',
        '创建房号后会显示房间日历。')}</p></div></div>`;
  }
  return html`<div class="ops-body">
    <div class="ops-grid-nav">
      <a href="/console/accommodations?id=${p.id}&view=grid&opsDate=${shift(grid.from, -14)}">← ${c(locale, 'ก่อนหน้า', 'Previous', '上一页')}</a>
      <b>${grid.from} – ${shift(grid.to, -1)}</b>
      <a href="/console/accommodations?id=${p.id}&view=grid&opsDate=${grid.to}">${c(locale, 'ถัดไป', 'Next', '下一页')} →</a>
    </div>
    <div class="ops-legend">${(Object.keys(STATE_LABEL) as RoomState[]).map((state) =>
      html`<span class="${state}">${label(STATE_LABEL, state, locale)}</span>`)}</div>
    <div class="stay-calendar-scroll"><table class="ops-grid">
      <thead><tr><th>${c(locale, 'ห้อง', 'Room', '房间')}</th>
        ${grid.dates.map((date) => html`<th>${shortDay(date, locale)}</th>`)}</tr></thead>
      <tbody>${grid.rooms.map((roomRow) => html`<tr>
        <th><b>${roomRow.unit.roomNumber}</b><small>${roomRow.unit.roomTypeName}</small></th>
        ${roomRow.days.map((day) => html`<td class="${day.state}" title="${day.guestName || label(STATE_LABEL, day.state, locale)}">${day.arrival ? html`<span>${day.guestName}</span>` : ''}</td>`)}
      </tr>`)}</tbody>
    </table></div>
  </div>`;
}

/* ----------------------------------------------------------- housekeeping -- */

function housekeepingView(p: AccommodationProperty, args: OpsArgs, locale: Locale): Raw {
  const queue = args.ops.housekeeping;
  if (!queue) return html``;
  return html`<div class="ops-body">
    ${queue.length
      ? html`<div class="ops-rows">${queue.map((task) => html`<article class="ops-row hk">
        <div class="ops-who"><strong>${task.unit.roomNumber}</strong><span>${task.unit.roomTypeName}</span></div>
        <div class="ops-when">${task.arrivingToday
          ? html`<strong class="ops-urgent">${c(locale, 'มีคนเข้าพักวันนี้', 'Arriving today', '今日有客入住')}</strong><span>${task.arrivingToday.guestName}</span>`
          : html`<span class="ops-muted">${c(locale, 'ไม่มีคนเข้าวันนี้', 'Nobody arriving today', '今日无人入住')}</span>`}</div>
        <div class="ops-actions"><form method="post" action="/console/accommodations/${p.id}/rooms/${task.unit.id}/housekeeping">${hidden(args, p.id)}<input type="hidden" name="state" value="ready"><button class="btn btn-primary" type="submit">${c(locale, 'ทำความสะอาดเสร็จแล้ว', 'Done, room is ready', '已清洁完成')}</button></form></div>
      </article>`)}</div>`
      : html`<div class="stay-empty">${hospitalityIcon('check')}<p>${c(locale,
        'ทุกห้องสะอาดพร้อมขาย', 'Every room is made up.', '所有房间均已整理完毕。')}</p></div>`}
    <p class="ops-note">${c(locale,
      'ห้องจะเข้าคิวนี้เองเมื่อกดเช็กเอาต์ ไม่ต้องมาบันทึกเพิ่ม',
      'Rooms queue here by themselves at checkout. Nobody has to remember to add one.',
      '退房时房间会自动进入此队列，无需手动添加。')}</p>
  </div>`;
}

/* ----------------------------------------------------------------- guests -- */

function guestsView(p: AccommodationProperty, args: OpsArgs, locale: Locale): Raw {
  const people = args.ops.guests;
  if (!people) return html``;
  return html`<div class="ops-body">
    <form class="ops-date" method="get" action="/console/accommodations">
      <input type="hidden" name="id" value="${p.id}">
      <input type="hidden" name="view" value="guests">
      <label>${c(locale, 'ค้นหา', 'Search', '搜索')}
        <input name="search" value="${args.ops.search}" placeholder="${c(locale, 'ชื่อ เบอร์โทร หรือรหัสจอง', 'Name, phone or reference', '姓名、电话或预订号')}"></label>
      <button class="btn" type="submit">${c(locale, 'ค้นหา', 'Search', '搜索')}</button>
    </form>
    ${people.length
      ? html`<div class="ops-rows">${people.map((person) => html`<article class="ops-row guest">
        <div class="ops-who"><strong>${person.name}</strong>
          <span>${person.phone || person.email || c(locale, 'ไม่มีข้อมูลติดต่อ', 'No contact', '无联系方式')}</span>
          ${person.returning ? html`<small class="ops-returning">${c(locale, 'ลูกค้าประจำ', 'Returning guest', '回头客')}</small>` : ''}</div>
        <div class="ops-when"><strong>${person.stays} ${c(locale, 'ครั้ง', 'stays', '次')}</strong>
          <span>${person.nights} ${c(locale, 'คืน', 'nights', '晚')} · ${baht(person.spentTHB)}</span></div>
        <div class="ops-when"><span class="ops-muted">${c(locale, 'ล่าสุด', 'Last stay', '最近')}</span>
          <strong>${person.lastStay}</strong></div>
        <details class="ops-history"><summary>${c(locale, 'ประวัติการเข้าพัก', 'Stay history', '住宿记录')}</summary>
          <ul>${person.history.map((stay) => html`<li><b>${stay.checkInDate} → ${stay.checkOutDate}</b> · ${stay.roomTypeName}${stay.roomNumber ? ` · ${c(locale, 'ห้อง', 'room', '房间')} ${stay.roomNumber}` : ''} · ${label(STATUS_LABEL, stay.status, locale)}${stay.totalTHB !== null ? ` · ${baht(stay.totalTHB)}` : ''}</li>`)}</ul></details>
      </article>`)}</div>`
      : html`<div class="stay-empty">${hospitalityIcon('users')}<p>${c(locale,
        'ยังไม่มีลูกค้าที่ตรงกับคำค้น', 'Nobody matches that search yet.', '没有符合条件的客户。')}</p></div>`}
    <p class="ops-note">${c(locale,
      'รายชื่อนี้สร้างจากการจองเอง ไม่ต้องกรอกซ้ำ แก้ชื่อหรือเบอร์ที่การจองแล้วตรงนี้เปลี่ยนตาม',
      'This list is built from the bookings themselves. Fix a name or number on the booking and it changes here.',
      '此列表由预订记录生成，在预订中修改姓名或电话，这里会同步更新。')}</p>
  </div>`;
}

/* ---------------------------------------------------------------- reports -- */

function reportsView(p: AccommodationProperty, args: OpsArgs, locale: Locale): Raw {
  const report = args.ops.report;
  if (!report) return html``;
  const slice = (title: string, items: PeriodReport['byRoomType']): Raw =>
    html`<section class="ops-slice"><h4>${title}</h4>
      ${items.length
        ? html`<table class="ops-table"><tbody>${items.map((item) => html`<tr><th>${item.label}</th><td>${item.bookings}</td><td>${item.roomNights} ${c(locale, 'คืน', 'nights', '晚')}</td><td><b>${baht(item.revenueTHB)}</b></td></tr>`)}</tbody></table>`
        : html`<p class="ops-muted">${c(locale, 'ไม่มีข้อมูล', 'Nothing in this period.', '此期间无数据。')}</p>`}
    </section>`;
  return html`<div class="ops-body">
    <form class="ops-date" method="get" action="/console/accommodations">
      <input type="hidden" name="id" value="${p.id}">
      <input type="hidden" name="view" value="reports">
      <label>${c(locale, 'ตั้งแต่', 'From', '起始')}
        <input type="date" name="reportFrom" value="${report.from}"></label>
      <label>${c(locale, 'ถึง (ไม่รวมวันนี้)', 'To (exclusive)', '截止（不含当日）')}
        <input type="date" name="reportTo" value="${report.to}"></label>
      <button class="btn" type="submit">${c(locale, 'ออกรายงาน', 'Run', '生成')}</button>
    </form>
    <div class="ops-tiles">
      <div class="ops-tile"><b>${baht(report.revenueTHB)}</b><span>${c(locale, 'รายได้', 'Revenue earned', '营业收入')}</span></div>
      <div class="ops-tile ok"><b>${baht(report.collectedTHB)}</b><span>${c(locale, 'เก็บเงินได้แล้ว', 'Collected', '已收款')}</span></div>
      <div class="ops-tile ${report.outstandingTHB ? 'warn' : ''}"><b>${baht(report.outstandingTHB)}</b><span>${c(locale, 'ค้างชำระ', 'Outstanding', '未收款')}</span></div>
      <div class="ops-tile"><b>${report.occupancyPct}%</b><span>${c(locale, 'อัตราเข้าพัก', 'Occupancy', '入住率')}</span></div>
      <div class="ops-tile"><b>${baht(report.adrTHB)}</b><span>${c(locale, 'ราคาเฉลี่ยต่อห้องที่ขายได้', 'Average room rate', '平均房价')}</span></div>
      <div class="ops-tile"><b>${baht(report.revparTHB)}</b><span>${c(locale, 'รายได้ต่อห้องที่มี', 'Revenue per room', '每间可售房收入')}</span></div>
      <div class="ops-tile"><b>${report.cancellations}</b><span>${c(locale, 'ยกเลิก', 'Cancellations', '取消')}</span></div>
      <div class="ops-tile ${report.noShows ? 'warn' : ''}"><b>${report.noShows}</b><span>${c(locale, 'ไม่มาเข้าพัก', 'No-shows', '未到店')}</span></div>
    </div>
    ${slice(c(locale, 'แยกตามประเภทห้อง', 'By room type', '按房型'), report.byRoomType)}
    ${slice(c(locale, 'แยกตามช่องทางการจอง', 'By booking source', '按预订渠道'), report.bySource)}
    <section class="ops-slice"><h4>${c(locale, 'รายวัน', 'Night by night', '每日明细')}</h4>
      <div class="stay-calendar-scroll"><table class="ops-table wide"><thead><tr>
        <th>${c(locale, 'วันที่', 'Date', '日期')}</th>
        <th>${c(locale, 'ห้องที่ขายได้', 'Rooms sold', '已售房')}</th>
        <th>${c(locale, 'อัตราเข้าพัก', 'Occupancy', '入住率')}</th>
        <th>${c(locale, 'รายได้', 'Revenue', '收入')}</th></tr></thead>
        <tbody>${report.byDay.map((day) => html`<tr><th>${shortDay(day.date, locale)}</th><td>${day.roomsSold} / ${day.roomsAvailable}</td><td>${day.occupancyPct}%</td><td>${baht(day.revenueTHB)}</td></tr>`)}</tbody></table></div>
    </section>
    <p class="ops-note">${c(locale,
      'ราคาของการเข้าพักถูกเฉลี่ยรายคืน การพักคร่อมเดือนจึงถูกนับแยกตามคืนที่เกิดขึ้นจริง',
      'A stay’s price is spread over its nights, so a stay across a month boundary counts in both months.',
      '住宿价格按晚均摊，跨月住宿会分别计入两个月。')}</p>
  </div>`;
}

/* ------------------------------------------------------------------------- */

/** The operations screen for one property, nav and all. */
export function operationsPanel(p: AccommodationProperty, args: OpsArgs, locale: Locale): Raw {
  const view = args.view;
  const body = view === 'dashboard' ? dashboardView(p, args, locale)
    : view === 'desk' ? deskView(p, args, locale)
      : view === 'rooms' ? roomsView(p, args, locale)
        : view === 'grid' ? gridView(p, args, locale)
          : view === 'housekeeping' ? housekeepingView(p, args, locale)
            : view === 'guests' ? guestsView(p, args, locale)
              : reportsView(p, args, locale);
  const dated = view !== 'guests' && view !== 'reports';
  return html`<section class="ops-panel">
    <header class="ops-head">
      <div><p class="kicker">${c(locale, 'จัดการการเข้าพัก', 'RUNNING THE PROPERTY', '住宿运营')}</p>
        <h2>${c(locale, ...VIEW_LABEL[view])}</h2></div>
      ${dated ? datePicker(p, args, locale) : ''}
    </header>
    ${opsNav(p, args, locale)}
    ${body}
  </section>`;
}

/** Styles for everything above. Kept here so the screens and their CSS move together. */
export const OPS_CSS = `.stay-run-link{margin:0 0 14px}
.stay-run-link a{display:inline-flex;align-items:center;gap:9px;padding:11px 16px;border:1px solid #9ad0b4;border-radius:14px;background:linear-gradient(135deg,#edfcf4,#fff);color:#116b45;text-decoration:none;font-weight:800;font-size:13px}
.stay-run-link a:hover{border-color:#13875a;background:#e2f8ee}
.sale-status{margin:0 0 18px;padding:20px;border:1px solid #cfe3f0;border-radius:22px;background:rgba(255,255,255,.95);box-shadow:0 12px 34px rgba(15,76,126,.07)}
.sale-status.on{border-color:#9ad8b7;background:linear-gradient(135deg,#f2fdf7,rgba(255,255,255,.96))}
.sale-status.off{border-color:#f0c9a4;background:linear-gradient(135deg,#fff8f1,rgba(255,255,255,.96))}
.sale-status>header{display:flex;justify-content:space-between;align-items:center;gap:16px}
.sale-status h2{margin:2px 0;font-size:26px}
.sale-status.on h2{color:#116b45}.sale-status.off h2{color:#9c4a12}
.sale-status>header p{margin:3px 0;color:#5c7a92;font-size:13px}
.sale-status>header p b{color:#0a3d70;font-size:15px}
.sale-dot{display:grid;place-items:center;flex:0 0 auto;width:68px;height:68px;border-radius:50%;font-size:18px;font-weight:900}
.sale-status.on .sale-dot{background:#dcf6e8;color:#116b45}
.sale-status.off .sale-dot{background:#ffeedd;color:#9c4a12}
.sale-rooms{display:grid;gap:8px;margin:16px 0 0;padding:0;list-style:none}
.sale-rooms li{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1.2fr) auto;gap:12px;align-items:center;padding:12px 14px;border:1px solid #dfeaf2;border-radius:14px;background:#fff}
.sale-rooms li.ok{border-color:#bfe6cf;background:#f7fdfa}
.sale-rooms li.stuck{border-color:#f2d6b6;background:#fffaf4}
.sale-room-name,.sale-room-state{display:flex;flex-direction:column;gap:3px;min-width:0}
.sale-room-name strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#0a3562}
.sale-room-name small,.sale-room-state small{color:#6b8498;font-size:11px}
.sale-warn{color:#b5581b!important;font-weight:800}
.sale-room-state b{font-size:13px;color:#9c4a12}
.sale-ok-text{color:#116b45!important}
.sale-fix{display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;min-height:38px;padding:9px 15px;border:1px solid #0768c8;border-radius:999px;background:#fff;color:#0755ad;text-decoration:none;font:inherit;font-size:13px;font-weight:800;cursor:pointer}
.sale-fix.go{border-color:#0768c8;background:linear-gradient(135deg,#0876cf,#064aa7);color:#fff}
.sale-fix:hover{filter:brightness(1.06)}
.sale-fix-none{display:block;width:1px}
.sale-blockers{margin-top:16px;padding:14px 16px;border-radius:16px;background:#fff6ee;border:1px solid #f2d6b6}
.sale-blockers.ready{background:#f1fcf6;border-color:#bfe6cf}
.sale-blockers h3{margin:0 0 9px;font-size:15px;color:#9c4a12}
.sale-blockers.ready h3{color:#116b45}
.sale-blockers ul{display:grid;gap:6px;margin:0;padding:0;list-style:none}
.sale-blockers li{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:8px 11px;border-radius:11px;background:rgba(255,255,255,.75);font-size:13px;color:#6b4a2d}
.sale-blockers li a{flex:0 0 auto;color:#0755ad;font-weight:800;text-decoration:none;white-space:nowrap}
.sale-blockers li a:hover{text-decoration:underline}
@media(max-width:860px){.sale-rooms li{grid-template-columns:1fr}.sale-fix,.sale-rooms li form{justify-self:stretch}.sale-fix{width:100%;box-sizing:border-box}.sale-status>header{flex-direction:column;align-items:flex-start}}
.ops-panel{margin:0 0 24px;padding:22px;border:1px solid rgba(141,194,230,.62);border-radius:24px;background:rgba(255,255,255,.94);box-shadow:0 14px 42px rgba(15,76,126,.08)}
.ops-head{display:flex;justify-content:space-between;align-items:flex-end;gap:18px;flex-wrap:wrap}
.ops-head h2{margin:2px 0}
.ops-date{display:flex;align-items:flex-end;gap:9px;flex-wrap:wrap}
.ops-date label{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:800;color:#4c6f8b}
.ops-date input{min-height:40px;padding:7px 10px;border:1px solid #b9d3e6;border-radius:10px;font:inherit;color:#0b3159}
/* The header is a flex row, which squeezes a short button down to its first
   letter. These three stop it shrinking and give it something to be. */
.ops-date button{flex:0 0 auto;white-space:nowrap;min-height:40px;padding:8px 16px;border:1px solid #91c4e6;border-radius:10px;background:#edf8ff;color:#0759ad;font:inherit;font-weight:800;cursor:pointer}
.ops-date button:hover{background:#dff1ff}
.ops-date label{flex:0 1 auto;min-width:0}
.ops-nav{display:flex;gap:7px;margin:16px 0 4px;flex-wrap:wrap}
.ops-nav a{display:inline-flex;align-items:center;gap:7px;padding:9px 13px;border:1px solid #cde1ee;border-radius:999px;background:#fff;color:#2b5f85;text-decoration:none;font-weight:800;font-size:13px}
.ops-nav a.on{border-color:#0870c9;background:#e8f5ff;color:#0759ad}
.ops-nav .hospitality-icon{width:16px;height:16px}
.ops-body{margin-top:16px}
.ops-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
.ops-tile{display:grid;gap:3px;padding:14px;border:1px solid #dcebf4;border-radius:15px;background:#f9fdff}
.ops-tile b{font-size:24px;color:#0759ad;line-height:1.1}
.ops-tile span{color:#5c7a92;font-size:12px;font-weight:700}
.ops-tile.warn{border-color:#f0c9a4;background:#fff6ee}.ops-tile.warn b{color:#b5581b}
.ops-tile.ok{border-color:#a8ddbd;background:#f0fcf4}.ops-tile.ok b{color:#176e42}
.ops-body h3{margin:22px 0 10px}
.ops-note{margin:16px 0 0;padding:12px 14px;border-left:3px solid #bcd8e8;color:#5c7a92;font-size:12px;line-height:1.6}
.ops-rows{display:grid;gap:9px;margin-top:14px}
.ops-row{display:grid;grid-template-columns:minmax(130px,1fr) minmax(150px,1fr) minmax(150px,1.1fr) minmax(120px,auto) minmax(180px,auto);gap:12px;align-items:center;padding:13px;border:1px solid #d7e8f2;border-radius:15px;background:#fbfdff}
.ops-row.hk{grid-template-columns:minmax(90px,.5fr) minmax(180px,1fr) auto}
.ops-row.guest{grid-template-columns:minmax(160px,1.2fr) minmax(130px,.8fr) minmax(110px,.6fr)}
.ops-who,.ops-when{display:flex;flex-direction:column;gap:3px;min-width:0}
.ops-who span,.ops-when span{color:#607c95;font-size:12px}
.ops-ref{color:#8aa3b7;font-size:10px;letter-spacing:.06em;font-weight:800}
.ops-muted{color:#8aa3b7;font-size:12px}
.ops-urgent{color:#b5581b}
.ops-returning{display:inline-block;margin-top:3px;padding:2px 7px;border-radius:999px;background:#e6f7ee;color:#176e42;font-size:10px;font-weight:800}
.ops-rooms{display:flex;flex-wrap:wrap;gap:5px;align-items:center}
.ops-chip{padding:6px 10px;border:1px solid #9ccbe8;border-radius:999px;background:#eaf6ff;color:#0759ad;font:inherit;font-size:12px;font-weight:800;font-variant-numeric:tabular-nums;cursor:pointer}
.ops-pick{display:flex;gap:5px}
.ops-pick select{min-height:34px;border:1px solid #b9d3e6;border-radius:9px;font:inherit;font-size:12px;padding:4px 7px}
.ops-state{display:flex;flex-direction:column;gap:5px;align-items:flex-start}
.ops-pay{padding:4px 9px;border-radius:999px;font-size:11px;font-weight:800}
.ops-pay.ok{background:#e6f7ee;color:#176e42}
.ops-pay.part{background:#fff3c9;color:#795800}
.ops-pay.due{background:#ffe9ec;color:#a22635}
.ops-pay.demo{background:#eef1f4;color:#44566a}
.ops-actions{display:flex;flex-direction:column;align-items:stretch;gap:5px}
.ops-actions .btn{min-height:34px;padding:6px 12px;font-size:12px;white-space:nowrap}
.ops-pay-form{display:flex;gap:4px;align-items:center}
.ops-pay-form select,.ops-pay-form input{min-height:32px;border:1px solid #b9d3e6;border-radius:9px;font:inherit;font-size:12px;padding:4px 6px}
.ops-pay-form input{width:76px}
.ops-legend{display:flex;gap:7px;flex-wrap:wrap;margin:4px 0 14px}
.ops-legend span{padding:5px 10px;border-radius:999px;font-size:11px;font-weight:800}
.ops-legend .available,.ops-room.available,.ops-grid td.available{background:#e5f8ec;color:#176e42}
.ops-legend .reserved,.ops-room.reserved,.ops-grid td.reserved{background:#dcecff;color:#14528f}
.ops-legend .occupied,.ops-room.occupied,.ops-grid td.occupied{background:#ffe2e5;color:#a22635}
.ops-legend .cleaning,.ops-room.cleaning,.ops-grid td.cleaning{background:#fff3c9;color:#795800}
.ops-legend .maintenance,.ops-room.maintenance,.ops-grid td.maintenance{background:#e7e9ec;color:#4e5965}
.ops-floor{margin-top:18px}
.ops-floor h4{margin:0 0 9px;color:#315a78}
.ops-grid-rooms{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:9px}
.ops-room{display:grid;gap:2px;padding:12px;border-radius:14px;min-height:76px;align-content:start}
.ops-room b{font-size:19px;font-variant-numeric:tabular-nums}
.ops-room small,.ops-room span{font-size:11px}
.ops-grid-nav{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:12px}
.ops-grid-nav a{padding:8px 11px;border:1px solid #bcd8e8;border-radius:10px;text-decoration:none;background:#fff;font-weight:700}
.ops-grid{border-collapse:separate;border-spacing:0;min-width:1100px;width:100%}
.ops-grid th,.ops-grid td{padding:6px;border-right:1px solid #e2edf2;border-bottom:1px solid #e2edf2;text-align:center;font-size:11px}
.ops-grid thead th{position:sticky;top:0;background:#edf7fc;color:#315a78;z-index:1}
.ops-grid tbody th{position:sticky;left:0;min-width:120px;text-align:left;background:#f4faff;z-index:2}
.ops-grid tbody th b{display:block;font-size:14px;font-variant-numeric:tabular-nums}
.ops-grid tbody th small{color:#688ba3}
.ops-grid td{min-width:62px;height:34px;overflow:hidden}
.ops-grid td span{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:800}
.ops-slice{margin-top:22px}
.ops-slice h4{margin:0 0 9px;color:#315a78}
.ops-table{width:100%;border-collapse:collapse}
.ops-table th,.ops-table td{padding:9px 11px;border-bottom:1px solid #e6eff5;text-align:left;font-size:13px}
.ops-table td{text-align:right}
.ops-table.wide{min-width:560px}
.ops-table.wide thead th{background:#edf7fc;color:#315a78;font-size:12px}
.ops-history{grid-column:1/-1;margin-top:4px;border-top:1px solid #e6eff5;padding-top:8px}
.ops-history>summary{cursor:pointer;color:#0759ad;font-weight:800;font-size:12px}
.ops-history ul{margin:8px 0 0;padding-left:18px;color:#4c6f8b;font-size:12px;line-height:1.8}
@media(max-width:1100px){.ops-row,.ops-row.guest{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.ops-row>.ops-actions,.ops-row>.ops-rooms{grid-column:1/-1}}
@media(max-width:720px){.ops-panel{padding:15px}.ops-row,.ops-row.guest,.ops-row.hk{grid-template-columns:1fr}.ops-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.ops-actions .btn{width:100%}}`;
