import {
  PROPERTY_AMENITIES, PROPERTY_TYPES, ROOM_AMENITIES,
  type AccommodationPolicies, type AccommodationProperty, type AccommodationRatePlan,
  type AccommodationRoomType,
} from '@chivago/core';
import { html, layout, type Raw } from './html.ts';
import type { Locale } from './i18n.ts';
import type {
  AccommodationCalendar, AccommodationGalleryPhoto, AccommodationReservation,
  AccommodationRoomUnit,
  PublishBlocker,
} from '../accommodation-service.ts';
import { MAX_OPEN_DAYS, type RoomSaleReadiness } from '../accommodation-sale.ts';
import type { ShortNight } from '../accommodation-availability.ts';
import { hospitalityIcon, type HospitalityIcon } from './hospitality-ui.ts';
import { OPENING_CSS } from './accommodation-opening.ts';
import { NEWS_CSS, bookingNewsPanel, type NewsPlace, type PropertyNews } from './accommodation-news.ts';
import {
  OPS_CSS, blockerText, operationsPanel, saleStatusPanel,
  type OpsData, type OpsView, type SaleStatus,
} from './accommodation-ops.ts';

const propertyTypeLabel: Record<string, string> = {
  hotel:'Hotel', resort:'Resort', hostel:'Hostel', villa:'Villa', apartment:'Apartment', guesthouse:'Guesthouse',
};
const propertyAmenityLabel: Record<string,{th:string;en:string}> = {
  wifi:{th:'Wi-Fi',en:'Wi-Fi'}, parking:{th:'ที่จอดรถ',en:'Parking'}, pool:{th:'สระว่ายน้ำ',en:'Pool'},
  restaurant:{th:'ร้านอาหาร',en:'Restaurant'}, fitness:{th:'ฟิตเนส',en:'Fitness'},
  airport_transfer:{th:'รถรับส่งสนามบิน',en:'Airport transfer'}, accessible:{th:'รองรับผู้ใช้รถเข็น',en:'Accessible'},
};
const roomAmenityLabel: Record<string,{th:string;en:string}> = {
  wifi:{th:'Wi-Fi',en:'Wi-Fi'}, air_conditioning:{th:'เครื่องปรับอากาศ',en:'Air conditioning'}, tv:{th:'โทรทัศน์',en:'TV'},
  refrigerator:{th:'ตู้เย็น',en:'Refrigerator'}, coffee_maker:{th:'เครื่องชงกาแฟ',en:'Coffee maker'},
  private_bathroom:{th:'ห้องน้ำส่วนตัว',en:'Private bathroom'}, safety_box:{th:'ตู้นิรภัย',en:'Safety box'},
  work_desk:{th:'โต๊ะทำงาน',en:'Work desk'}, washing_machine:{th:'เครื่องซักผ้า',en:'Washing machine'}, balcony:{th:'ระเบียง',en:'Balcony'},
};

interface Args {
  locale: Locale; hostName: string; reviewer: string | null; canModerate: boolean; marketplaceOnly: boolean;
  csrf: string; properties: AccommodationProperty[]; selected: AccommodationProperty | null; step: number;
  guestDate: string;
  galleryByProperty: Record<string, AccommodationGalleryPhoto[]>;
  roomsByProperty: Record<string, AccommodationRoomType[]>;
  reservationsByProperty: Record<string, AccommodationReservation[]>;
  calendarByProperty: Record<string, AccommodationCalendar>;
  rooms: AccommodationRoomType[]; rates: AccommodationRatePlan[]; policies: AccommodationPolicies | null;
  /** Per room of the selected property: can it be sold, and if not, why not. */
  readiness: RoomSaleReadiness[];
  /** The actual rooms, when the operator has listed them. Optional detail. */
  units: AccommodationRoomUnit[];
  unitCounts: Record<string, { listed: number; active: number }>;
  /** Room types with a night that has more guests than rooms. */
  shortNights: Record<string, ShortNight>;
  /** Which operations screen is open, when one is. Null means the step editor. */
  view: OpsView | null;
  /** What that screen needs. Only the open screen's field is filled in. */
  ops: OpsData | null;
  /** Can anybody book this yet, and if not, what is in the way. */
  saleStatus: SaleStatus | null;
  /** What guests booked and cancelled, here or at every property on the list. */
  news: { bookingOpen: boolean; entries: PropertyNews[]; place: NewsPlace | null };
  publishProblems: PublishBlocker[]; error: string | null;
}

// `html` escapes interpolated values. Returning plain text here avoids escaping
// the same form value twice (for example, turning `&` into `&amp;amp;`).
const val = (value: unknown) => String(value ?? '');
const checked = (on: boolean) => on ? ' checked' : '';
const copy = (locale:Locale,th:string,en:string,zh:string) => locale==='th'?th:locale==='zh'?zh:en;
const coverOf = (args:Args,id:string) => args.galleryByProperty[id]?.[0] ?? null;
function progress(id: string, step: number, locale:Locale): Raw {
  const items = [
    { step:1, icon:'building' as HospitalityIcon, label:copy(locale,'1. ข้อมูลที่พัก','1. Property','1. 住宿信息') },
    { step:4, icon:'bed' as HospitalityIcon, label:copy(locale,'2. ประเภทห้อง','2. Room types','2. 房型') },
  ];
  return html`<ol class="stay-steps">${items.map((item,index)=>html`<li class="${step===item.step?'on':step>item.step?'done':''}">
    <a href="/console/accommodations?id=${id}&step=${item.step}"><span>${step>item.step?hospitalityIcon('check'):hospitalityIcon(item.icon)}</span><b>${item.label}</b></a></li>`)}</ol>`;
}

function advancedProgress(id:string,step:number,locale:Locale):Raw{
  const items=[
    {step:2,icon:'map-pin' as HospitalityIcon,label:copy(locale,'ทำเลและติดต่อ','Location & contact','位置与联系')},
    {step:3,icon:'sparkles' as HospitalityIcon,label:copy(locale,'บริการของที่พัก','Property facilities','住宿设施')},
    {step:5,icon:'calendar' as HospitalityIcon,label:copy(locale,'ราคาและห้องว่าง','Rates & availability','价格与房态')},
    {step:6,icon:'check' as HospitalityIcon,label:copy(locale,'นโยบายและเผยแพร่','Policies & publish','政策与发布')},
  ];
  const open=items.some((item)=>item.step===step);
  return html`<details class="stay-advanced-nav"${open?' open':''}><summary>${hospitalityIcon('settings')}<span><b>${copy(locale,'การตั้งค่าเพิ่มเติม','Additional settings','更多设置')}</b><small>${copy(locale,'ทำเล บริการ ราคา และนโยบาย','Location, facilities, rates and policies','位置、设施、价格和政策')}</small></span></summary><nav>${items.map((item)=>html`<a class="${step===item.step?'on':''}" href="/console/accommodations?id=${id}&step=${item.step}">${hospitalityIcon(item.icon)}<span>${item.label}</span></a>`)}</nav></details>`;
}

const shiftDay=(date:string,days:number)=>new Date(Date.parse(`${date}T00:00:00Z`)+days*86_400_000).toISOString().slice(0,10);
const shortDay=(date:string,locale:Locale)=>new Intl.DateTimeFormat(locale==='th'?'th-TH':locale==='zh'?'zh-CN':'en-GB',{
  weekday:'short',day:'numeric',month:'short',timeZone:'UTC',
}).format(new Date(`${date}T00:00:00Z`));

function reservationWorkspace(p:AccommodationProperty,args:Args,locale:Locale):Raw{
  const c=(th:string,en:string,zh:string)=>copy(locale,th,en,zh);
  const reservations=args.reservationsByProperty[p.id]??[],rooms=args.roomsByProperty[p.id]??[],calendar=args.calendarByProperty[p.id];
  const confirmed=reservations.filter((item)=>item.status!=='cancelled');
  const selectedDate=args.guestDate;
  const inHouse=confirmed.filter((item)=>item.checkInDate<=selectedDate&&item.checkOutDate>selectedDate);
  const dayGuests=confirmed.filter((item)=>item.checkInDate<=selectedDate&&item.checkOutDate>=selectedDate);
  const arrivals=confirmed.filter((item)=>item.checkInDate===selectedDate);
  const departures=confirmed.filter((item)=>item.checkOutDate===selectedDate);
  const stateLabel:Record<string,string>={
    available:c('ว่าง','Available','有房'),low:c('เหลือน้อย','Low','紧张'),full:c('เต็ม','Full','满房'),
    closed:c('ปิดขาย','Closed','停售'),unverified:c('รอยืนยันจำนวน','Count pending','待确认数量'),
  };
  return html`<section class="stay-operations" data-guest-book data-property-id="${p.id}" data-label-room="${c('ห้อง','ROOM','房间')}" data-label-unassigned="${c('ยังไม่ระบุ','Not assigned','未分配')}" data-label-no-phone="${c('ไม่มีเบอร์ติดต่อ','No phone','无联系电话')}" data-label-adults="${c('ผู้ใหญ่','adults','成人')}" data-label-children="${c('เด็ก','children','儿童')}" data-label-arrival="${c('เช็กอินวันนี้','Checks in today','今日入住')}" data-label-departure="${c('เช็กเอาต์วันนี้','Checks out today','今日退房')}" data-label-in-house="${c('กำลังเข้าพัก','In house','在住')}" data-label-empty="${c('ไม่มีผู้เข้าพักในวันที่เลือก','No guests on the selected date.','所选日期没有住客。')}" data-label-error="${c('โหลดรายชื่อไม่สำเร็จ กรุณาลองอีกครั้ง','Could not load guests. Please try again.','无法加载住客，请重试。')}">
    <div class="stay-ops-head"><div><p class="kicker">${propertyTypeLabel[p.propertyType]} · ${locale==='th'?p.nameTh:p.nameEn}</p><h2>${c('กำหนดการเข้าพักและห้องว่าง','Guest stays & room availability','入住安排与房态')}</h2><p>${c('บันทึกลูกค้าที่เข้าพักโดยตรง ยกเลิกได้โดยไม่ลบประวัติ และตรวจห้องว่างแยกตามประเภทห้อง','Record direct guests, cancel without deleting history, and see availability by room type.','记录直客入住、保留取消历史，并按房型查看房态。')}</p></div>
    <a class="stay-outline-btn" href="/console/accommodations?id=${p.id}&step=5">${hospitalityIcon('calendar')}${c('จัดการราคาและโควตา','Rates & inventory','价格与库存')}</a></div>
    <div class="stay-reservation-grid"><form method="post" action="/console/accommodations/${p.id}/reservations" class="stay-form stay-reservation-form">
      <input type="hidden" name="csrf" value="${args.csrf}"><h3 class="wide">${hospitalityIcon('plus')}${c('เพิ่มกำหนดการเข้าพัก','Add a guest stay','新增入住')}</h3>
      <label>${c('ชื่อผู้เข้าพัก','Guest name','住客姓名')}<input required name="guestName"></label>
      <label>${c('เบอร์ติดต่อ','Contact phone','联系电话')}<input name="guestPhone"></label>
      <label>${c('ประเภทห้อง','Room type','房型')}<select required name="roomTypeId"><option value="">${c('เลือกประเภทห้อง','Choose room type','选择房型')}</option>${rooms.map((room)=>html`<option value="${room.id}"${room.roomCountVerified?'':' disabled'}>${room.name} · ${room.totalRooms} ${c('ห้อง','rooms','间')}${room.roomCountVerified?'':` · ${c('รอยืนยันจำนวน','count pending','待确认数量')}`}</option>`)}</select></label>
      <label>${c('หมายเลขห้อง / วิลล่า','Room / villa number','房号 / 别墅号')}<input name="roomNumber" placeholder="${c('เช่น D-204','e.g. D-204','例如 D-204')}"></label>
      <label>${c('วันเช็กอิน','Check-in date','入住日期')}<input required type="date" name="checkInDate"></label>
      <label>${c('วันเช็กเอาต์','Check-out date','退房日期')}<input required type="date" name="checkOutDate"></label>
      <label>${c('จำนวนห้อง','Rooms','房间数')}<input required type="number" min="1" name="rooms" value="1"></label>
      <label>${c('ผู้ใหญ่','Adults','成人')}<input required type="number" min="1" name="adults" value="1"></label>
      <label>${c('เด็ก','Children','儿童')}<input required type="number" min="0" name="children" value="0"></label>
      <label class="wide">${c('หมายเหตุ','Note','备注')}<textarea name="note"></textarea></label>
      <p class="actions wide"><button class="btn btn-primary" type="submit">${hospitalityIcon('save')}${c('บันทึกกำหนดการ','Save stay','保存入住')}</button></p>
    </form>
    <div class="stay-reservations">
      <div class="stay-daily-head"><div><p class="kicker">${c('สมุดผู้เข้าพักรายวัน','DAILY GUEST BOOK','每日住客簿')}</p><h3 data-selected-date-label>${shortDay(selectedDate,locale)}</h3></div>
        <div class="stay-date-picker"><button type="button" data-day-shift="-1" aria-label="${c('วันก่อนหน้า','Previous day','前一天')}">←</button><input type="date" data-guest-date value="${selectedDate}"><button type="button" data-day-today>${c('วันนี้','Today','今天')}</button><button type="button" data-day-shift="1" aria-label="${c('วันถัดไป','Next day','后一天')}">→</button></div></div>
      <div class="stay-daily-stats"><span><b data-stat="inHouse">${inHouse.length}</b>${c('กำลังเข้าพัก','In house','在住')}</span><span><b data-stat="arrivals">${arrivals.length}</b>${c('เช็กอิน','Arrivals','入住')}</span><span><b data-stat="departures">${departures.length}</b>${c('เช็กเอาต์','Departures','退房')}</span></div>
      ${dayGuests.length?html`<div class="stay-daily-list">${dayGuests.map((item)=>{const departing=item.checkOutDate===selectedDate;const arriving=item.checkInDate===selectedDate;return html`<article><div class="stay-guest-avatar">${item.guestName.slice(0,1).toUpperCase()}</div><div class="stay-guest-main"><strong>${item.guestName}</strong><span>${item.guestPhone||c('ไม่มีเบอร์ติดต่อ','No phone','无联系电话')}</span><small class="stay-ref">${item.reference}${item.source==='traveller'?` · ${c('จองผ่านแอป','Booked in the app','App 预订')}`:''}</small></div><div class="stay-room-badge"><small>${c('ห้อง','ROOM','房间')}</small><b>${item.roomNumber||c('ยังไม่ระบุ','Not assigned','未分配')}</b></div><div class="stay-guest-room"><strong>${item.roomTypeName}</strong><span>${item.checkInDate} → ${item.checkOutDate} · ${item.adults} ${c('ผู้ใหญ่','adults','成人')}${item.children?` · ${item.children} ${c('เด็ก','children','儿童')}`:''}</span></div><span class="tag ${departing?'tag-warn':'tag-ok'}">${departing?c('เช็กเอาต์วันนี้','Checks out today','今日退房'):arriving?c('เช็กอินวันนี้','Checks in today','今日入住'):c('กำลังเข้าพัก','In house','在住')}</span><div class="stay-guest-actions">${item.status==='confirmed'?html`<form method="post" action="/console/accommodations/reservations/${item.id}/check-in"><input type="hidden" name="csrf" value="${args.csrf}"><input type="hidden" name="propertyId" value="${p.id}"><input type="hidden" name="guestDate" value="${selectedDate}"><input name="roomNumber" placeholder="${c('เลขห้อง','Room no.','房号')}" value="${item.roomNumber}" maxlength="80" size="6"><button class="btn btn-primary" type="submit">${c('เช็กอิน','Check in','入住')}</button></form>`:item.status==='checked_in'?html`<form method="post" action="/console/accommodations/reservations/${item.id}/check-out"><input type="hidden" name="csrf" value="${args.csrf}"><input type="hidden" name="propertyId" value="${p.id}"><input type="hidden" name="guestDate" value="${selectedDate}"><button class="btn btn-primary" type="submit">${c('เช็กเอาต์','Check out','退房')}</button></form><form method="post" action="/console/accommodations/reservations/${item.id}/undo-check-in"><input type="hidden" name="csrf" value="${args.csrf}"><input type="hidden" name="propertyId" value="${p.id}"><input type="hidden" name="guestDate" value="${selectedDate}"><button type="submit" class="link-btn">${c('ยกเลิกเช็กอิน','Undo check-in','撤销入住')}</button></form>`:html`<span class="tag tag-ok">${c('เช็กเอาต์แล้ว','Checked out','已退房')}</span>`}</div></article>`})}</div>`:html`<div class="stay-empty">${hospitalityIcon('calendar')}<p>${c('ไม่มีผู้เข้าพักในวันที่เลือก','No guests on the selected date.','所选日期没有住客。')}</p></div>`}
      ${reservations.length?html`<details class="stay-history"><summary>${c('ดูประวัติการเข้าพักทั้งหมด','View all stay history','查看全部入住记录')} · ${reservations.length}</summary><div class="stay-reservation-list">${reservations.map((item)=>html`<article class="${item.status==='cancelled'?'cancelled':''}"><div><strong>${item.guestName}</strong><span>${item.roomNumber?`${c('ห้อง','Room','房间')} ${item.roomNumber} · `:''}${item.roomTypeName}</span></div><div><b>${item.checkInDate} → ${item.checkOutDate}</b><span>${item.rooms} ${c('ห้อง','rooms','间')} · ${item.adults} ${c('ผู้ใหญ่','adults','成人')}${item.children?` · ${item.children} ${c('เด็ก','children','儿童')}`:''}</span></div><div><span class="tag ${item.status==='cancelled'?'tag-warn':'tag-ok'}">${item.status==='cancelled'?c('ยกเลิกแล้ว','Cancelled','已取消'):c('ยืนยัน','Confirmed','已确认')}</span>${item.status==='confirmed'?html`<form method="post" action="/console/accommodations/reservations/${item.id}/cancel"><input type="hidden" name="csrf" value="${args.csrf}"><button class="danger" type="submit">${c('ยกเลิก','Cancel','取消')}</button></form>`:''}</div></article>`)}</div></details>`:''}
    </div></div>
    ${calendar?html`<div class="stay-calendar-head"><div><h3>${c('ปฏิทินห้องว่าง 14 วัน','14-day room calendar','14天房态日历')}</h3><p>${c('รวมทุกประเภทห้องและแยกตามประเภทห้อง','All room types plus every room type separately','全部房型汇总及分房型')}</p></div><div class="stay-calendar-nav"><a href="/console/accommodations?calendarStart=${shiftDay(calendar.from,-14)}">← ${c('ก่อนหน้า','Previous','上一页')}</a><b>${calendar.from} – ${shiftDay(calendar.to,-1)}</b><a href="/console/accommodations?calendarStart=${calendar.to}">${c('ถัดไป','Next','下一页')} →</a></div></div>
      <div class="stay-calendar-scroll"><table class="stay-calendar"><thead><tr><th>${c('ประเภทห้อง','Room type','房型')}</th>${calendar.dates.map((date)=>html`<th>${shortDay(date,locale)}</th>`)}</tr></thead><tbody>${[calendar.total,...calendar.rooms].map((row,index)=>html`<tr class="${index===0?'total':''}"><th>${index===0?c('รวมทุกประเภทห้อง','All room types','全部房型'):row.roomTypeName}</th>${row.days.map((day)=>html`<td><div class="stay-day ${day.state}"><strong>${day.available===null?'—':day.available}</strong><span>${stateLabel[day.state]}</span><small>${c('จอง','booked','已订')} ${day.manualBooked+day.channelBooked} / ${c('ทั้งหมด','total','总')} ${day.totalRooms}</small>${day.roomsClosed?html`<small>${c('ปิด','closed','关闭')} ${day.roomsClosed}</small>`:''}</div></td>`)}</tr>`)}</tbody></table></div>
      <div class="stay-calendar-legend"><span class="available">${c('ว่าง','Available','有房')}</span><span class="low">${c('เหลือน้อย','Low','紧张')}</span><span class="full">${c('เต็ม','Full','满房')}</span><span class="closed">${c('ปิดขาย','Closed','停售')}</span><span class="unverified">${c('รอยืนยันจำนวน','Count pending','待确认数量')}</span></div>`:''}
  </section>`;
}

function dashboard(args: Args, locale:Locale): Raw {
  const th=locale==='th';
  return html`<section class="stay-dashboard-head"><div class="stay-title-icon">${hospitalityIcon('bed')}</div><div><p class="kicker">CHIVARGO HOSPITALITY</p>
    <h1>${copy(locale,'จัดการที่พัก','Accommodation management','住宿管理')}</h1>
    <p>${copy(locale,'เริ่มจากตั้งชื่อประเภทห้อง จำนวนห้อง และสิ่งอำนวยความสะดวก','Start with room type names, room counts and amenities.','先设置房型名称、房间数量和设施。')}</p></div>
    <div class="stay-metric"><span>${copy(locale,'รายการของคุณ','Your portfolio','您的住宿')}</span><strong>${args.properties.length}</strong><small>${copy(locale,'แห่ง','properties','家')}</small></div></section>
  ${args.error?html`<p class="stay-error" role="alert">${args.error}</p>`:''}
  ${bookingNewsPanel({csrf:args.csrf,...args.news},locale)}
  <section class="stay-manage-head"><div><span>${hospitalityIcon('building')}</span><div><h2>${copy(locale,'แก้ไขข้อมูลที่พัก','Edit property information','编辑住宿信息')}</h2>
    <p>${copy(locale,'เลือกที่พักเพื่อแก้ไขข้อมูล รูปภาพ ทำเล ประเภทห้อง ราคา และนโยบาย','Choose a property to update its details, photos, location, rooms, rates and policies.','选择住宿以编辑资料、图片、位置、房型、价格和政策。')}</p></div></div>
    <strong>${args.properties.length} ${copy(locale,'ที่พัก','properties','家住宿')}</strong></section>
  <section class="stay-cards">${args.properties.map((p)=>{const cover=coverOf(args,p.id);return html`<article class="stay-property-card">
    <div class="stay-property-media">${cover?html`<img src="${cover.url}" alt="${cover.altText}" loading="lazy">`:html`<div class="stay-photo-empty">CHIVARGO</div>`}</div>
    <div class="stay-property-copy"><div class="stay-card-top"><span class="tag ${p.status==='published'?'tag-ok':'tag-warn'}">${p.status==='published'?copy(locale,'เปิดให้บริการ','Published','已发布'):copy(locale,'ฉบับร่าง','Draft','草稿')}</span><span>${propertyTypeLabel[p.propertyType]}</span></div>
    <h2>${th?p.nameTh:p.nameEn}</h2><p class="stay-location">${hospitalityIcon('map-pin')}${p.province||copy(locale,'ยังไม่ได้ระบุทำเล','Location not completed','尚未填写位置')}</p>
    <div class="stay-counts"><span>${hospitalityIcon('bed')}<strong>${p.roomTypeCount}</strong>${copy(locale,'ประเภทห้อง','room types','种房型')}</span></div></div>
    <div class="stay-property-actions"><a class="stay-edit-btn" href="/console/accommodations?id=${p.id}&step=1">${hospitalityIcon('building')}${copy(locale,'แก้ไขข้อมูลที่พัก','Edit property','编辑住宿')}</a>
      <a class="stay-outline-btn" href="/console/accommodations?id=${p.id}&step=4">${hospitalityIcon('bed')}${copy(locale,'ประเภทห้อง','Room types','房型')}</a></div>
  </article>`;})}</section>
  ${args.properties.map((p,index)=>html`<details class="stay-ops-disclosure"${index===0?' open':''}><summary>${hospitalityIcon('calendar')}<span><b>${copy(locale,'การเข้าพักและปฏิทินห้องว่าง','Guest stays and room calendar','入住与房态日历')}</b><small>${copy(locale,'เลือกวันที่เพื่อดูว่าใครพักห้องไหนและประเภทใด','Choose a date to see every guest, room and room type.','选择日期查看住客、房号和房型。')}</small></span></summary>${reservationWorkspace(p,args,locale)}</details>`)}`;
}

function guestBookScript():Raw {
  return html`<script>
  (() => {
    const books = Array.from(document.querySelectorAll('[data-guest-book]'));
    const locale = document.documentElement.lang || 'th';
    const dateLabel = (value) => new Intl.DateTimeFormat(locale, { weekday:'short',day:'numeric',month:'short',timeZone:'UTC' }).format(new Date(value + 'T00:00:00Z'));
    const make = (tag,className,text) => {
      const element=document.createElement(tag);
      if(className) element.className=className;
      if(text!==undefined) element.textContent=String(text);
      return element;
    };
    const render = (book,payload) => {
      const statNames=['inHouse','arrivals','departures'];
      statNames.forEach((name) => {
        const target=book.querySelector('[data-stat="' + name + '"]');
        if(target) target.textContent=String(payload.stats[name] || 0);
      });
      const heading=book.querySelector('[data-selected-date-label]');
      if(heading) heading.textContent=dateLabel(payload.date);
      const list=book.querySelector('[data-daily-list]') || book.querySelector('.stay-daily-list,.stay-empty');
      if(!list) return;
      list.setAttribute('data-daily-list','');
      list.replaceChildren();
      if(!payload.guests.length) {
        list.className='stay-empty';
        list.append(make('p','',book.dataset.labelEmpty));
        return;
      }
      list.className='stay-daily-list';
      payload.guests.forEach((guest) => {
        const article=make('article');
        const avatar=make('div','stay-guest-avatar',(guest.guestName || '?').slice(0,1).toUpperCase());
        const main=make('div','stay-guest-main');
        main.append(make('strong','',guest.guestName),make('span','',guest.guestPhone || book.dataset.labelNoPhone));
        const room=make('div','stay-room-badge');
        room.append(make('small','',book.dataset.labelRoom),make('b','',guest.roomNumber || book.dataset.labelUnassigned));
        const detail=make('div','stay-guest-room');
        let people=guest.adults + ' ' + book.dataset.labelAdults;
        if(guest.children) people += ' · ' + guest.children + ' ' + book.dataset.labelChildren;
        detail.append(make('strong','',guest.roomTypeName),make('span','',guest.checkInDate + ' → ' + guest.checkOutDate + ' · ' + people));
        const stateText=guest.state==='departure'?book.dataset.labelDeparture:guest.state==='arrival'?book.dataset.labelArrival:book.dataset.labelInHouse;
        const state=make('span','tag ' + (guest.state==='departure'?'tag-warn':'tag-ok'),stateText);
        article.append(avatar,main,room,detail,state);
        list.append(article);
      });
    };
    const load = async (book,date) => {
      if(!date) return;
      const input=book.querySelector('[data-guest-date]');
      if(input) input.value=date;
      book.setAttribute('aria-busy','true');
      try {
        const response=await fetch('/console/accommodations/' + encodeURIComponent(book.dataset.propertyId) + '/guest-book?date=' + encodeURIComponent(date),{credentials:'same-origin',cache:'no-store'});
        if(!response.ok) throw new Error('guest-book');
        render(book,await response.json());
        const url=new URL(window.location.href);
        url.searchParams.set('guestDate',date);
        history.replaceState(null,'',url);
      } catch {
        const list=book.querySelector('[data-daily-list]') || book.querySelector('.stay-daily-list,.stay-empty');
        if(list){list.className='stay-empty';list.replaceChildren(make('p','',book.dataset.labelError));list.setAttribute('data-daily-list','');}
      } finally {
        book.removeAttribute('aria-busy');
      }
    };
    const shift = (date,days) => new Date(Date.parse(date + 'T00:00:00Z') + days*86400000).toISOString().slice(0,10);
    books.forEach((book) => {
      const list=book.querySelector('.stay-daily-list,.stay-empty');
      if(list) list.setAttribute('data-daily-list','');
      const input=book.querySelector('[data-guest-date]');
      input?.addEventListener('change',() => load(book,input.value));
      book.querySelectorAll('[data-day-shift]').forEach((button) => button.addEventListener('click',() => load(book,shift(input.value,Number(button.dataset.dayShift)))));
      book.querySelector('[data-day-today]')?.addEventListener('click',() => load(book,new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Bangkok'})));
    });
  })();
  </script>`;
}

function galleryPanel(p:AccommodationProperty,args:Args,locale:Locale):Raw{
  const gallery=args.galleryByProperty[p.id]??[]; const main=gallery[0];
  return html`<aside class="stay-gallery"><div class="stay-gallery-main">${main?html`<img src="${main.url}" alt="${main.altText}">`:html`<div class="stay-photo-empty">${hospitalityIcon('image')}${copy(locale,'ยังไม่มีภาพ','No photos yet','暂无图片')}</div>`}<span class="stay-recommended">${hospitalityIcon('image')}${copy(locale,'ภาพปก','Cover','封面')}</span></div>
  <div class="stay-gallery-thumbs">${gallery.slice(1,4).map((photo)=>html`<img src="${photo.url}" alt="${photo.altText}" loading="lazy">`)}${gallery.length>4?html`<span>+${gallery.length-4}</span>`:''}</div>
  <p>${copy(locale,'แกลเลอรีจะแสดงภาพที่พักก่อน แล้วตามด้วยภาพประเภทห้อง','Property photos appear first, followed by room photos.','先显示住宿图片，再显示房型图片。')}</p></aside>`;
}

function infoStep(p:AccommodationProperty,args:Args,locale:Locale):Raw{const c=(th:string,en:string,zh:string)=>copy(locale,th,en,zh);return html`<form method="post" action="/console/accommodations/${p.id}/info" class="stay-form">
  <input type="hidden" name="csrf" value="${args.csrf}"><label>${c('ชื่อที่พัก (ไทย)','Thai name','泰文名称')}<input required name="nameTh" value="${val(p.nameTh)}"></label>
  <label>${c('ชื่อที่พัก (อังกฤษ)','English name','英文名称')}<input required name="nameEn" value="${val(p.nameEn)}"></label>
  <label>${c('ประเภทที่พัก','Property type','住宿类型')}<select name="propertyType">${PROPERTY_TYPES.map((x)=>html`<option value="${x}"${p.propertyType===x?' selected':''}>${propertyTypeLabel[x]}</option>`)}</select></label>
  <label class="wide">${c('คำอธิบายภาษาไทย','Thai description','泰文介绍')}<textarea name="descriptionTh">${p.descriptionTh}</textarea></label>
  <label class="wide">${c('คำอธิบายภาษาอังกฤษ','English description','英文介绍')}<textarea name="descriptionEn">${p.descriptionEn}</textarea></label>
  <p class="actions wide"><button class="btn btn-primary">${hospitalityIcon('save')}${c('บันทึกและไปประเภทห้อง','Save and set up rooms','保存并设置房型')}</button></p></form>`}

function locationStep(p:AccommodationProperty,args:Args,locale:Locale):Raw{const c=(th:string,en:string,zh:string)=>copy(locale,th,en,zh);return html`<form method="post" action="/console/accommodations/${p.id}/location" class="stay-form">
  <input type="hidden" name="csrf" value="${args.csrf}"><label>${c('ประเทศ','Country','国家')}<input name="country" value="${val(p.country)}"></label>
  <label>${c('จังหวัด','Province','省/府')}<input required name="province" value="${val(p.province)}"></label><label>${c('อำเภอ','District','区/县')}<input name="district" value="${val(p.district)}"></label>
  <label>${c('ตำบล','Subdistrict','街道/乡镇')}<input name="subdistrict" value="${val(p.subdistrict)}"></label><label class="wide">${c('ที่อยู่','Address','地址')}<input required name="addressLine" value="${val(p.addressLine)}"></label>
  <label>${c('รหัสไปรษณีย์','Postal code','邮政编码')}<input name="postalCode" value="${val(p.postalCode)}"></label><label>${c('ละติจูด','Latitude','纬度')}<input required type="number" step="any" name="lat" value="${val(p.lat)}"></label>
  <label>${c('ลองจิจูด','Longitude','经度')}<input required type="number" step="any" name="lng" value="${val(p.lng)}"></label><label>${c('โทรศัพท์','Phone','电话')}<input name="phone" value="${val(p.phone)}"></label>
  <label>${c('อีเมล','Email','电子邮箱')}<input type="email" name="email" value="${val(p.email)}"></label><label>${c('เว็บไซต์','Website','网站')}<input type="url" name="website" value="${val(p.website)}"></label>
  <p class="actions wide"><button class="btn btn-primary">${hospitalityIcon('save')}${c('บันทึกและไปสิ่งอำนวยความสะดวก','Save and continue','保存并继续')}</button></p></form>`}

function facilitiesStep(p:AccommodationProperty,args:Args,locale:Locale):Raw{const th=locale==='th';const c=(thai:string,en:string,zh:string)=>copy(locale,thai,en,zh);return html`<form method="post" action="/console/accommodations/${p.id}/facilities" class="stay-form">
  <input type="hidden" name="csrf" value="${args.csrf}"><label>${c('เช็กอินตั้งแต่','Check-in from','入住开始时间')}<input type="time" name="checkInFrom" value="${p.checkInFrom}"></label>
  <label>${c('เช็กอินถึง','Check-in until','入住截止时间')}<input type="time" name="checkInUntil" value="${p.checkInUntil}"></label><label>${c('เช็กเอาต์ก่อน','Check-out until','退房时间')}<input type="time" name="checkOutUntil" value="${p.checkOutUntil}"></label>
  <label class="wide">${c('ภาษาที่พนักงานสื่อสารได้ (คั่นด้วยจุลภาค)','Staff languages (comma separated)','员工语言（用逗号分隔）')}<input name="staffLanguages" value="${val(p.staffLanguages.join(', '))}"></label>
  <fieldset class="wide"><legend>${c('สิ่งอำนวยความสะดวกของที่พัก','Property facilities','住宿设施')}</legend><div class="stay-checks">${PROPERTY_AMENITIES.map((key)=>html`<label><input type="checkbox" name="amenity_${key}" value="1"${checked(p.amenities.includes(key))}> ${th?propertyAmenityLabel[key].th:propertyAmenityLabel[key].en}</label>`)}</div></fieldset>
  <fieldset class="wide"><legend>${c('เพิ่มรูปที่พัก','Add property photo','添加住宿图片')}</legend><div class="stay-form"><label class="wide">URL<input type="url" name="photoUrl" placeholder="https://..."></label>
    <label>${c('หมวดรูป','Category','图片类别')}<select name="photoCategory"><option value="exterior">Exterior</option><option value="lobby">Lobby</option><option value="pool">Pool</option><option value="restaurant">Restaurant</option><option value="other">Other</option></select></label>
    <label>${c('คำอธิบายภาพ','Alt text','图片说明')}<input name="photoAlt"></label></div><p class="muted">${c('เพิ่มได้ครั้งละ 1 รูป ปัจจุบันมี ','Add one at a time. Current photos: ','每次添加一张，当前图片数：')}${p.photoCount}</p></fieldset>
  <p class="actions wide"><button class="btn btn-primary">${hospitalityIcon('save')}${c('บันทึกและไปประเภทห้อง','Save and continue','保存并继续')}</button></p></form>`}

function roomsStep(p:AccommodationProperty,args:Args,locale:Locale):Raw{
  const c=(th:string,en:string,zh:string)=>copy(locale,th,en,zh);
  const amenityName=(key:string)=>locale==='th'?roomAmenityLabel[key].th:roomAmenityLabel[key].en;
  const totalRooms=args.rooms.reduce((sum,room)=>sum+room.totalRooms,0);
  const roomPhotos=new Map((args.galleryByProperty[p.id]??[]).filter((photo)=>photo.roomName).map((photo)=>[photo.roomName!,photo]));
  const hiddenDefaults=html`<input type="hidden" name="freeChildren" value="0"><input type="hidden" name="maxExtraBeds" value="0">`;
  const factFields=(r?:AccommodationRoomType)=>html`<div class="stay-room-fact-fields">
    <label>${c('ผู้ใหญ่สูงสุด','Max adults','最多成人')}<input required type="number" min="1" name="maxAdults" value="${r?.maxAdults??2}"></label>
    <label>${c('เด็กสูงสุด','Max children','最多儿童')}<input required type="number" min="0" name="maxChildren" value="${r?.maxChildren??0}"></label>
    <label>${c('ประเภทเตียง','Bed type','床型')}<input required name="bedType" value="${val(r?.bedType??'Standard')}" placeholder="King / Twin / Single"></label>
    <label>${c('จำนวนเตียง','Beds','床数')}<input required type="number" min="1" name="bedCount" value="${r?.bedCount??1}"></label>
    <label>${c('ขนาดห้อง (ตร.ม.)','Room size (sqm)','面积（平方米）')}<input type="number" min="0" step="0.1" name="sizeSqm" value="${val(r?.sizeSqm)}" placeholder="32"></label>
    <label>${c('จำนวนห้องน้ำ','Bathrooms','浴室数')}<input required type="number" min="1" name="bathrooms" value="${r?.bathrooms??1}"></label>
    <label class="stay-room-view-field">${c('วิวจากห้อง','Room view','客房景观')}<input name="viewName" value="${val(r?.viewName)}" placeholder="Ocean / Sea view"></label>
  </div>`;
  return html`<section class="stay-room-simple-head"><div><p class="kicker">${c('ข้อมูลต้นทาง · หลังบ้าน','Source of truth · operator console','数据源 · 商家后台')}</p><h3>${c('กรอกครั้งเดียว แล้วแสดงข้อมูลชุดเดียวกันบนหน้าลูกค้า','Enter once and show the same facts to travellers','填写一次，旅客端同步显示')}</h3></div><div><strong>${args.rooms.length}</strong><span>${c('ประเภท','types','种')}</span><strong>${totalRooms}</strong><span>${c('ห้องรวม','rooms total','间客房')}</span></div></section>
  <div class="stay-room-simple-list">${args.rooms.map((r,index)=>{const photo=roomPhotos.get(r.name);const ready=args.readiness.find((entry)=>entry.roomTypeId===r.id);return html`<form method="post" enctype="multipart/form-data" action="/console/accommodations/${p.id}/room-types/${r.id}/basic" class="stay-room-simple-card"><input type="hidden" name="csrf" value="${args.csrf}">
    <header class="stay-room-card-head"><span>${c(`ประเภทที่ ${index+1}`,`Room type ${index+1}`,`房型 ${index+1}`)}</span><b>${r.name}</b><small>${r.totalRooms} ${c('ห้อง','rooms','间')} · ${r.minRateTHB===null?c('ยังไม่ตั้งราคา','Price not set','未设置价格'):`฿${r.minRateTHB.toLocaleString('en-US')} / ${c('คืน','night','晚')}`}</small>${ready?(ready.sellable?html`<span class="stay-sale-tag ok">${c(`ขายได้ · เปิด ${ready.openNights} คืน ถึง ${ready.openUntil}`,`On sale · ${ready.openNights} nights open to ${ready.openUntil}`,`可售 · 开放 ${ready.openNights} 晚，至 ${ready.openUntil}`)}</span>`:html`<a class="stay-sale-tag blocked" href="/console/accommodations?id=${p.id}&step=${ready.needsPublish?6:5}">${ready.needsRatePlan?c('ยังจองไม่ได้ · ไปสร้างราคาและวันว่าง →','Not bookable · set a price and dates →','无法预订 · 去设置价格与可售日期 →'):ready.needsPublish?c('ราคาพร้อมแล้ว · ต้องเผยแพร่ที่พักก่อนจึงจองได้ →','Priced and open · publish the property to sell it →','价格已就绪 · 需发布住宿后方可售卖 →'):c('ยังจองไม่ได้ · ไปเปิดวันว่างและราคา →','Not bookable · open nights and a price →','无法预订 · 去开放日期与价格 →')}</a>`):''}</header>
    <aside class="stay-room-media"><div class="stay-room-photo">${photo?html`<img src="${photo.url}" alt="${photo.altText}" loading="lazy">`:html`<span>${hospitalityIcon('image')}${c('ยังไม่มีรูปห้อง','No room photo yet','暂无房间图片')}</span>`}</div>
      <label class="stay-room-photo-field">${c('เลือกรูปจากเครื่อง','Choose a photo file','从设备选择图片')}<input type="file" name="photoFile" accept="image/jpeg,image/png,image/webp"><small>${c('JPG, PNG หรือ WebP ไม่เกิน 8 MB','JPG, PNG or WebP up to 8 MB','JPG、PNG 或 WebP，不超过 8 MB')}</small></label>
      <label class="stay-room-photo-field">${c('หรือเพิ่มจาก URL','Or add from URL','或从网址添加')}<input type="url" name="photoUrl" placeholder="https://..."><small>${c('รูปใหม่จะเพิ่มในแกลเลอรีหลังบันทึก','A new photo is added to the gallery after saving.','保存后新图片将添加到图库。')}</small></label></aside>
    <section class="stay-room-editor"><div class="stay-room-simple-fields"><label>${c('ชื่อประเภทห้อง','Room type name','房型名称')}<input required name="name" value="${val(r.name)}"></label><label>${c('มีทั้งหมดกี่ห้อง','Total rooms','房间数量')}<input required type="number" min="1" name="totalRooms" value="${r.totalRooms}"></label><label>${c('ราคาเริ่มต้น/คืน (บาท)','Starting price/night (THB)','起价/晚（泰铢）')}<input required type="number" min="0" step="1" name="minRateTHB" value="${val(r.minRateTHB)}"></label></div>
      ${factFields(r)}
      <fieldset><legend>${c('สิ่งอำนวยความสะดวกในห้อง','Room amenities','客房设施')}</legend><div class="stay-checks">${ROOM_AMENITIES.map((key)=>html`<label><input type="checkbox" name="amenity_${key}" value="1"${checked(r.amenities.includes(key))}> ${amenityName(key)}</label>`)}</div></fieldset>
      <div class="stay-room-public-preview"><span>${c('ตัวอย่างที่ลูกค้าเห็น','Traveller card preview','旅客端预览')}</span><div><strong>${r.name}</strong><small>${r.maxAdults+r.maxChildren} ${c('ผู้เข้าพัก','guests','位住客')} · ${r.bedCount} × ${r.bedType}${r.sizeSqm?` · ${r.sizeSqm} m²`:''} · ${r.bathrooms} ${c('ห้องน้ำ','bathroom(s)','间浴室')}${r.viewName?` · ${r.viewName}`:''}</small></div><b>${r.minRateTHB===null?'—':`฿${r.minRateTHB.toLocaleString('en-US')}`}</b></div>
      <p class="actions"><button class="btn btn-primary" type="submit">${hospitalityIcon('save')}${c('บันทึกและอัปเดตหน้าลูกค้า','Save and update traveller card','保存并更新旅客端')}</button></p></section></form>`;})}</div>
  ${roomNumbersPanel(p,args,locale)}
  <form method="post" enctype="multipart/form-data" action="/console/accommodations/${p.id}/room-types" class="stay-room-add"><input type="hidden" name="csrf" value="${args.csrf}">${hiddenDefaults}
    <div class="stay-section-head"><span>${hospitalityIcon('plus')}</span><div><h3>${c('เพิ่มประเภทห้อง','Add another room type','添加房型')}</h3><p>${c('เพิ่มทีละประเภท ระบบจะนับจำนวนประเภทและจำนวนห้องรวมให้อัตโนมัติ','Add one type at a time; totals update automatically.','逐一添加，系统会自动汇总。')}</p></div></div>
    <div class="stay-room-simple-fields"><label>${c('ชื่อประเภทห้อง','Room type name','房型名称')}<input required name="name" placeholder="${c('เช่น Deluxe Sea View','e.g. Deluxe Sea View','例如：豪华海景房')}"></label><label>${c('มีทั้งหมดกี่ห้อง','How many rooms','房间数量')}<input required type="number" min="1" name="totalRooms" value="1"></label><label>${c('ราคาเริ่มต้น/คืน (บาท)','Starting price/night (THB)','起价/晚（泰铢）')}<input required type="number" min="0" step="1" name="minRateTHB" placeholder="2500"></label></div>
    ${factFields()}
    <div class="stay-room-upload-fields"><label>${c('เลือกรูปจากเครื่อง','Choose a photo file','从设备选择图片')}<input type="file" name="photoFile" accept="image/jpeg,image/png,image/webp"><small>${c('JPG, PNG หรือ WebP ไม่เกิน 8 MB','JPG, PNG or WebP up to 8 MB','JPG、PNG 或 WebP，不超过 8 MB')}</small></label><label>${c('หรือเพิ่มจาก URL','Or add from URL','或从网址添加')}<input type="url" name="photoUrl" placeholder="https://..."></label></div>
    <fieldset><legend>${c('สิ่งอำนวยความสะดวกในห้อง','Room amenities','客房设施')}</legend><div class="stay-checks">${ROOM_AMENITIES.map((key)=>html`<label><input type="checkbox" name="amenity_${key}" value="1"> ${amenityName(key)}</label>`)}</div></fieldset>
    <p class="actions"><button class="btn btn-primary" type="submit">${hospitalityIcon('plus')}${c('เพิ่มประเภทห้อง','Add room type','添加房型')}</button></p></form>`;
}

/** More guests than rooms on some night: said where the room was shut, not found out at the desk. */
function shortNightNotice(short:ShortNight|undefined,locale:Locale):Raw{
  if(!short) return html``;
  return html`<p class="stay-unit-short" role="alert">${copy(locale,
    `คืนวันที่ ${short.date} มีคนจองไว้ ${short.promised} ห้อง แต่ใช้ได้ ${short.rooms} ห้อง กรุณาหาห้องให้แขกหรือติดต่อแขกก่อนถึงวัน`,
    `On ${short.date}, ${short.promised} rooms are booked and only ${short.rooms} can be used. Find another room for the guest, or call them before the day.`,
    `${short.date} 当晚已预订 ${short.promised} 间，但仅有 ${short.rooms} 间可用。请提前为客人安排其他房间或联系客人。`)}</p>`;
}

/*
  THE ROOM NUMBERS.

  A room type says "ten Deluxe". A front desk says "301". This panel is where
  the second becomes a thing the console knows, and it is optional on purpose:
  a guesthouse with four rooms and no numbers on the doors never has to open it.

  It is on the room-type step rather than a step of its own because the
  question "how many rooms, and which" is one question, and splitting it
  across two pages is how the six-step wizard got confusing in the first place.
*/
function roomNumbersPanel(p:AccommodationProperty,args:Args,locale:Locale):Raw{
  const c=(th:string,en:string,zh:string)=>copy(locale,th,en,zh);
  if(args.rooms.length===0) return html``;
  const lists=args.rooms.map((room)=>{
    const mine=args.units.filter((unit)=>unit.roomTypeId===room.id);
    const count=args.unitCounts[room.id]??{listed:0,active:0};
    const summary=mine.length===0
      ?c('ยังไม่ได้ใส่เลขห้อง','No room numbers yet','尚未填写房号')
      :count.listed===count.active
        ?c(`${count.listed} ห้อง`,`${count.listed} rooms`,`${count.listed} 间`)
        :c(`${count.listed} ห้อง · ปิดซ่อม ${count.listed-count.active}`,`${count.listed} rooms · ${count.listed-count.active} out of service`,`${count.listed} 间 · ${count.listed-count.active} 间停用`);
    const warning=shortNightNotice(args.shortNights[room.id],locale);
    if(mine.length===0) return html`<article class="stay-unit-group"><h4>${room.name}</h4><p class="stay-unit-empty">${summary}</p>${warning}</article>`;
    return html`<article class="stay-unit-group"><h4>${room.name}</h4><p class="stay-unit-empty">${summary}</p>${warning}
      <details class="stay-unit-details"${mine.length<=24?' open':''}><summary>${c('ดูและแก้เลขห้อง','Show and edit room numbers','查看并编辑房号')}</summary>
      <div class="stay-unit-chips">${mine.map((unit)=>html`<form method="post" action="/console/accommodations/${p.id}/rooms/${unit.id}/status" class="stay-unit-chip ${unit.status}"><input type="hidden" name="csrf" value="${args.csrf}"><input type="hidden" name="status" value="${unit.status==='active'?'out_of_service':'active'}"><button type="submit" title="${unit.status==='active'?c('กดเพื่อปิดห้องนี้ชั่วคราว','Click to take this room out of service','点击暂停此房间'):c('กดเพื่อเปิดห้องนี้กลับมา','Click to put this room back in service','点击恢复此房间')}">${unit.roomNumber}</button></form>`)}</div>
      <p class="stay-unit-hint">${c('กดเลขห้องเพื่อปิดซ่อมหรือเปิดกลับมา ห้องที่ปิดจะไม่ถูกขายแต่ยังอยู่ในระบบ','Click a number to take that room out of service or put it back. A room out of service is not sold, but it still exists.','点击房号可暂停或恢复该房间。停用的房间不会被售卖，但仍保留在系统中。')}</p></details></article>`;
  });
  return html`<section class="stay-room-add stay-unit-panel">
    <div class="stay-section-head"><span>${hospitalityIcon('bed')}</span><div><h3>${c('เลขห้องจริง','Your actual room numbers','实际房号')}</h3><p>${c('ใส่ไว้เพื่อให้หน้าเช็กอินเลือกห้องได้ ไม่ใส่ก็ขายได้ตามปกติ','Fill these in so the check-in desk can pick a real room. Selling works without them.','填写后前台可直接选择房间；不填也不影响销售。')}</p></div></div>
    <div class="stay-unit-groups">${lists}</div>
    <form method="post" action="/console/accommodations/${p.id}/rooms" class="stay-form stay-unit-form"><input type="hidden" name="csrf" value="${args.csrf}">
      <label>${c('ประเภทห้อง','Room type','房型')}<select name="roomTypeId">${args.rooms.map((room)=>html`<option value="${room.id}">${room.name}</option>`)}</select></label>
      <label>${c('จำนวนชั้น','Floors','楼层数')}<input type="number" min="1" name="floors" value="1"></label>
      <label>${c('ห้องต่อชั้น','Rooms per floor','每层房间数')}<input type="number" min="1" name="perFloor" placeholder="10"></label>
      <label>${c('เริ่มที่ชั้น','First floor number','起始楼层')}<input type="number" min="0" name="firstFloor" value="1"></label>
      <label>${c('คำนำหน้า (ถ้ามี)','Prefix (optional)','前缀（可选）')}<input name="prefix" placeholder="A-"></label>
      <label class="wide">${c('หรือพิมพ์เลขห้องเอง','Or type the room numbers yourself','或自行输入房号')}<textarea name="numbers" rows="2" placeholder="101 102 103"></textarea><small>${c('คั่นด้วยเว้นวรรคหรือจุลภาค ถ้าใส่ช่องนี้ ระบบจะใช้ช่องนี้แทนรูปแบบชั้น','Separate with spaces or commas. Filling this in replaces the floor pattern above.','用空格或逗号分隔。填写此项将覆盖上方的楼层规则。')}</small></label>
      <p class="actions wide"><button class="btn btn-primary">${hospitalityIcon('plus')}${c('เพิ่มเลขห้อง','Add room numbers','添加房号')}</button></p>
      <p class="stay-unit-hint wide">${c('ตัวอย่าง 3 ชั้น ชั้นละ 10 ห้อง เริ่มชั้น 1 จะได้ 101-110, 201-210, 301-310 รวม 30 ห้อง ถ้าใส่เลขไม่ครบ จำนวนห้องเดิมจะไม่ลดลง ถ้าจำนวนเดิมยังไม่เคยยืนยัน ระบบจะยังไม่ขายห้องนี้จนกว่าจะยืนยันจำนวนห้อง','Example: 3 floors, 10 rooms each, starting at floor 1 gives 101-110, 201-210, 301-310 - thirty rooms. Numbering only some of the rooms does not lower the room count. If that count was never confirmed, the room stays off sale until you confirm it.','例如：3 层、每层 10 间、从 1 层开始，将生成 101-110、201-210、301-310 共 30 间。只填写部分房号不会减少原房间数；若原房间数尚未确认，确认之前该房型不会开放销售。')}</p>
    </form></section>`;
}

function ratesStep(p:AccommodationProperty,args:Args,locale:Locale):Raw {
  const c=(th:string,en:string,zh:string)=>copy(locale,th,en,zh);

  const quickOpen = args.rooms.length===0 ? html`` : html`
    <section class="stay-subpanel stay-quick-open"><header><span>${hospitalityIcon('calendar')}</span><div><h3>${c('เปิดขายแบบเร็ว','Put a room on sale','快速开放销售')}</h3><p>${c('ใส่ราคาต่อคืนกับจำนวนวัน แล้วห้องนี้จะมีราคาและวันว่างพร้อมขาย ที่เหลือข้างล่างไว้ปรับทีหลัง','A nightly price and a number of days is all a room needs to go on sale. The detailed forms below are for adjusting it afterwards.','只需填写每晚价格和天数，房间即可上架销售。下方的详细表单用于后续调整。')}</p></div></header>
      <form method="post" action="/console/accommodations/${p.id}/open-for-sale" class="stay-form"><input type="hidden" name="csrf" value="${args.csrf}">
        <label>${c('ประเภทห้อง','Room type','房型')}<select name="roomTypeId">${args.rooms.map((r)=>html`<option value="${r.id}">${r.name}${r.minRateTHB===null?` — ${c('ยังไม่ได้ใส่ราคา','no price yet','尚未设置价格')}`:` — ฿${r.minRateTHB.toLocaleString('en-US')} / ${c('คืน','night','晚')}`}</option>`)}</select></label>
        <label>${c('เปิดขายกี่วัน','How many days to open','开放天数')}<input required type="number" min="1" max="${MAX_OPEN_DAYS}" name="days" value="90"></label>
        <label>${c('เริ่มวันที่ (ว่างไว้ = วันนี้)','Start date (blank = today)','开始日期（留空＝今天）')}<input type="date" name="from"></label>
        <label>${c('ขายกี่ห้อง (ว่างไว้ = ทุกห้อง)','Rooms on sale (blank = all)','开放房间数（留空＝全部）')}<input type="number" min="1" name="roomsForSale"></label>
        <label class="stay-inline-check wide"><input type="checkbox" name="reprice" value="1"><span>${c('ใช้ราคาบนการ์ดห้องกับคืนที่เปิดขายไว้แล้วด้วย','Also put the price on the room card on nights that are already open','已开放的日期也改用房型卡片上的价格')}</span></label>
        <p class="actions wide"><button class="btn btn-primary">${hospitalityIcon('save')}${c('เปิดขายเลย','Put it on sale','立即开放销售')}</button></p>
        <p class="stay-unit-hint wide">${c('ใช้ราคาที่กรอกไว้ในการ์ดห้อง กดซ้ำเพื่อเพิ่มวันได้ คืนที่เปิดไว้แล้วจะคงราคา จำนวนห้อง และวันที่คุณปิดขายไว้ตามเดิม ถ้าห้องนี้ยังไม่มีแพ็กเกจราคา ระบบจะสร้างชื่อ Standard rate ให้ โดยใช้เงื่อนไขยกเลิกและชำระเงินจากนโยบายที่พักของคุณ','This uses the price on the room card. Press it again to add more nights: nights already open keep their price, their number of rooms, and stay closed if you closed them. If the room has no rate plan yet, one called Standard rate is created with the cancellation and payment terms from your property policies.','此处使用房型卡片上的价格。再次点击可增加日期；已开放的日期会保留原有价格、房间数，以及您设置的停售状态。若该房型尚无价格方案，系统将创建名为 Standard rate 的方案，并采用您住宿政策中的取消与付款条款。')}</p>
      </form></section>`;
  const closeNights = args.rooms.length===0 ? html`` : html`
    <section class="stay-subpanel"><header><span>${hospitalityIcon('calendar')}</span><div><h3>${c('ปิดหรือเปิดขายบางคืน','Close or reopen some nights','停售或重新开放部分日期')}</h3><p>${c('ใช้ตอนไม่รับแขกบางคืน ราคาเดิมยังอยู่ครบ และการจองที่มีอยู่แล้วไม่ถูกยกเลิก','For nights you will not take guests. Prices are kept, and bookings you already have are not cancelled.','用于暂不接待的日期。价格会保留，已有预订不会被取消。')}</p></div></header>
      <form method="post" action="/console/accommodations/${p.id}/stop-sell" class="stay-form"><input type="hidden" name="csrf" value="${args.csrf}">
        <label>${c('ประเภทห้อง','Room type','房型')}<select name="roomTypeId">${args.rooms.map((r)=>html`<option value="${r.id}">${r.name}</option>`)}</select></label>
        <label>${c('ตั้งแต่คืนวันที่','From the night of','自该晚起')}<input required type="date" name="startDate"></label>
        <label>${c('ถึงคืนวันที่','To the night of','至该晚')}<input required type="date" name="endDate"></label>
        <p class="actions wide"><button class="btn btn-secondary" name="stopSell" value="">${c('เปิดขายกลับ','Reopen these nights','重新开放')}</button><button class="btn btn-primary" name="stopSell" value="1">${c('ปิดขายคืนเหล่านี้','Close these nights','停售这些日期')}</button></p>
      </form></section>`;
  const rateList = html`<div class="stay-list">${args.rates.map((r)=>html`<article><strong>${r.name}</strong><span>${args.rooms.find((x)=>x.id===r.roomTypeId)?.name??'—'} · ${r.breakfastIncluded?c('รวมอาหารเช้า','Breakfast included','含早餐'):c('ไม่รวมอาหารเช้า','Room only','仅房费')}</span></article>`)}</div>`;
  const planForm = args.rooms.length===0
    ? html`<p class="stay-error">${c('เพิ่มประเภทห้องก่อนสร้างแพ็กเกจราคา','Add a room type before creating a rate plan.','请先添加房型，再创建价格方案。')}</p>`
    : html`<form method="post" action="/console/accommodations/${p.id}/rate-plans" class="stay-form"><input type="hidden" name="csrf" value="${args.csrf}">
      <label>${c('ประเภทห้อง','Room type','房型')}<select name="roomTypeId">${args.rooms.map((r)=>html`<option value="${r.id}">${r.name}</option>`)}</select></label><label>${c('ชื่อแพ็กเกจ','Rate plan name','价格方案名称')}<input required name="name" placeholder="Breakfast Included"></label><label class="stay-inline-check"><input type="checkbox" name="breakfastIncluded"><span>${c('รวมอาหารเช้า','Breakfast included','含早餐')}</span></label>
      <label>${c('จำนวนผู้เข้าพักที่รวม','Included guests','包含住客人数')}<input type="number" min="1" name="includedGuests" value="2"></label><label>${c('จองล่วงหน้าขั้นต่ำ (วัน)','Minimum advance days','最少提前预订天数')}<input type="number" min="0" name="minAdvanceDays" value="0"></label><label>${c('จองล่วงหน้าสูงสุด (วัน)','Maximum advance days','最多提前预订天数')}<input type="number" min="0" name="maxAdvanceDays"></label>
      <label>${c('พักขั้นต่ำ (คืน)','Minimum nights','最少入住晚数')}<input type="number" min="1" name="minNights" value="1"></label><label>${c('พักสูงสุด (คืน)','Maximum nights','最多入住晚数')}<input type="number" min="1" name="maxNights"></label>
      <label class="wide">${c('เงื่อนไขยกเลิก','Cancellation policy','取消政策')}<textarea required name="cancellationPolicy"></textarea></label><label class="wide">${c('เงื่อนไขชำระเงิน','Payment policy','付款政策')}<textarea required name="paymentPolicy"></textarea></label>
      <p class="actions wide"><button class="btn btn-primary">${hospitalityIcon('plus')}${c('เพิ่มแพ็กเกจราคา','Add rate plan','添加价格方案')}</button></p></form>`;
  return html`<div class="stay-advanced-stack">
    ${quickOpen}
    ${closeNights}
    <section class="stay-subpanel"><header><span>${hospitalityIcon('wallet')}</span><div><h3>${c('แพ็กเกจราคาที่มีอยู่','Current rate plans','现有价格方案')}</h3><p>${c('ดูแพ็กเกจที่ผูกกับแต่ละประเภทห้อง','Review plans linked to each room type.','查看各房型关联的价格方案。')}</p></div></header>${rateList}</section>
    <section class="stay-subpanel"><header><span>${hospitalityIcon('plus')}</span><div><h3>${c('เพิ่มแพ็กเกจราคา','Add a rate plan','添加价格方案')}</h3><p>${c('ตั้งชื่อ เงื่อนไขยกเลิก และการชำระเงิน','Set the plan name, cancellation and payment terms.','设置方案名称、取消及付款条件。')}</p></div></header>${planForm}</section>
  </div>`;
}

function policiesStep(p:AccommodationProperty,args:Args,locale:Locale):Raw{const policy=args.policies;const c=(th:string,en:string,zh:string)=>copy(locale,th,en,zh);const labels={cancellation:c('การยกเลิก','Cancellation','取消政策'),payment:c('การชำระเงิน','Payment','付款政策'),children:c('เด็ก','Children','儿童政策'),extraBed:c('เตียงเสริม','Extra bed','加床政策'),pets:c('สัตว์เลี้ยง','Pets','宠物政策'),smoking:c('การสูบบุหรี่','Smoking','吸烟政策'),deposit:c('เงินประกัน','Deposit','押金政策')};return html`<div class="stay-advanced-stack"><section class="stay-subpanel"><header><span>${hospitalityIcon('settings')}</span><div><h3>${c('นโยบายของที่พัก','Property policies','住宿政策')}</h3><p>${c('กำหนดเงื่อนไขที่ลูกค้าต้องทราบก่อนจอง','Set the terms guests need before booking.','设置客人预订前须知的条款。')}</p></div></header><form method="post" action="/console/accommodations/${p.id}/policies" class="stay-form"><input type="hidden" name="csrf" value="${args.csrf}">
  ${(['cancellation','payment','children','extraBed','pets','smoking','deposit'] as const).map((key)=>html`<label class="wide">${labels[key]}<textarea required name="${key}">${policy?.[key]??''}</textarea></label>`)}
  <p class="actions wide"><button class="btn btn-secondary">${hospitalityIcon('save')}${c('บันทึกนโยบาย','Save policies','保存政策')}</button></p></form></section>
  <section class="stay-publish stay-subpanel"><h2>${hospitalityIcon('check')}${c('ตรวจความพร้อมก่อนเผยแพร่','Publish readiness','发布前检查')}</h2>${args.publishProblems.length===0?html`<p class="stay-ok">${c('ข้อมูลครบ พร้อมเผยแพร่','Everything required is complete.','信息完整，可以发布。')}</p>`:html`<ul>${args.publishProblems.map((problem)=>html`<li>${blockerText(problem,locale)}</li>`)}</ul>`}
  <form method="post" action="/console/accommodations/${p.id}/publish"><input type="hidden" name="csrf" value="${args.csrf}"><button class="btn btn-primary"${args.publishProblems.length?' disabled':''}>${hospitalityIcon('send')}${p.status==='published'?c('อัปเดตข้อมูลที่เผยแพร่','Update published listing','更新已发布住宿'):c('เผยแพร่ที่พัก','Publish property','发布住宿')}</button></form></section></div>`}

export function accommodationsPage(args:Args):string{
  const locale=args.locale; const th=locale==='th'; const p=args.selected;
  const stepTitles=locale==='th'
    ? ['','ข้อมูลที่พัก','ทำเลและช่องทางติดต่อ','สิ่งอำนวยความสะดวก','ประเภทห้องพัก','ราคาและห้องว่าง','นโยบายและเผยแพร่']
    : locale==='zh'
      ? ['','住宿信息','位置与联系方式','设施服务','房型','价格与房态','政策与发布']
      : ['','Property information','Location and contact','Facilities','Room types','Rates and availability','Policies and publish'];
  const body=html`<style>
    body{max-width:1680px;background:linear-gradient(180deg,#e9f7ff 0,#f7fbff 44%,#edf7ff 100%);color:#082b55}
    body:before{content:"";position:fixed;inset:auto 0 0;height:180px;z-index:-1;background:radial-gradient(70% 100% at 15% 100%,#bce6ff 0,transparent 65%),radial-gradient(75% 100% at 80% 100%,#d7efff 0,transparent 65%)}
    .bar{position:sticky;top:10px;z-index:20;margin-top:10px;padding:12px 18px;border:1px solid rgba(158,206,239,.72);border-radius:20px;background:rgba(255,255,255,.86);box-shadow:0 12px 34px rgba(13,72,125,.09);backdrop-filter:blur(16px)}
    .bar .brand{font-size:16px;color:#062858}.bar .kicker{color:#0d5fb4}.nav a,.lang a{border:0;border-radius:999px;background:#f4f9ff;text-transform:none;letter-spacing:0}.nav a.on,.lang a.on{background:#082d6b;color:#fff;box-shadow:0 6px 16px rgba(8,45,107,.22)}
    .panel,.stay-property-card,.stay-dashboard-head,.stay-editor-header,.stay-gallery{border:1px solid rgba(141,194,230,.55);box-shadow:0 14px 42px rgba(15,76,126,.09)}
    .stay-dashboard-head{display:grid;grid-template-columns:auto 1fr auto;gap:18px;align-items:center;padding:26px 28px;margin:18px 0;border-radius:24px;background:linear-gradient(130deg,rgba(255,255,255,.96),rgba(213,239,255,.9))}
    .hospitality-icon{display:inline-block;width:18px;height:18px;flex:0 0 auto;vertical-align:-3px}.stay-dashboard-head h1{margin:2px 0;font-size:clamp(28px,4vw,46px);letter-spacing:-.04em}.stay-dashboard-head p{margin:4px 0;color:#52718d}.stay-title-icon{display:grid;place-items:center;width:64px;height:64px;border-radius:20px;background:#dcedff;color:#0755a8}.stay-title-icon svg{width:34px;height:34px}
    .stay-metric{display:grid;grid-template-columns:max-content max-content;column-gap:8px;align-items:end;justify-content:end;justify-self:end;min-width:150px;padding:14px 18px;border-radius:16px;background:rgba(255,255,255,.75);text-align:right}.stay-metric span{grid-column:1/-1;font-size:12px;color:#4f6f8e}.stay-metric strong{font-size:38px;line-height:1;color:#073d83}.stay-metric small{padding-bottom:4px;color:#4f6f8e}
    .stay-manage-head{display:flex;align-items:center;justify-content:space-between;gap:18px;margin:0 0 12px;padding:16px 18px;border:1px solid rgba(141,194,230,.55);border-radius:20px;background:rgba(255,255,255,.82)}.stay-manage-head>div{display:flex;align-items:center;gap:12px;min-width:0}.stay-manage-head>div>span{display:grid;place-items:center;flex:0 0 42px;height:42px;border-radius:13px;background:#dff0ff;color:#075aad}.stay-manage-head h2,.stay-manage-head p{margin:0}.stay-manage-head h2{font-size:21px}.stay-manage-head p{margin-top:3px;color:#607c95;font-size:13px;line-height:1.45}.stay-manage-head>strong{flex:0 0 auto;padding:8px 12px;border-radius:999px;background:#e8f5ff;color:#0755a8;font-size:13px}
    .stay-cards{display:grid;gap:16px;margin:0 0 24px}.stay-property-card{display:grid;grid-template-columns:220px 1fr auto;gap:20px;align-items:center;padding:14px;border-radius:22px;background:rgba(255,255,255,.92)}.stay-property-media{height:132px;border-radius:15px;overflow:hidden;background:#dbeeff}.stay-property-media img{width:100%;height:100%;object-fit:cover}.stay-property-copy h2{margin:8px 0 3px;font-size:24px}.stay-location{margin:0;color:#55748f}.stay-card-top{display:flex;gap:10px;align-items:center;color:#55748f;font-size:12px}.tag{padding:5px 10px;border-radius:999px;font-weight:800}.tag-ok{background:#d8f8e4;color:#177245}.tag-warn{background:#fff0c9;color:#845b00}
    .stay-location{display:flex;align-items:center;gap:6px}.stay-counts{display:flex;gap:26px;margin-top:18px}.stay-counts span{display:flex;gap:6px;align-items:center;color:#597590;font-size:12px}.stay-counts .hospitality-icon{width:16px;height:16px;color:#0876b9}.stay-counts strong{font-size:17px;color:#0a386a}.stay-property-actions{display:grid;gap:9px;min-width:176px}.stay-edit-btn,.stay-outline-btn{display:flex;gap:9px;align-items:center;justify-content:center;min-height:44px;padding:10px 16px;border-radius:999px;font-weight:800;text-decoration:none;white-space:nowrap}.stay-edit-btn{border:1px solid #0768c8;background:linear-gradient(135deg,#0876cf,#064aa7);color:#fff;box-shadow:0 8px 18px rgba(6,74,167,.17)}.stay-edit-btn:hover{filter:brightness(1.07);transform:translateY(-1px)}.stay-outline-btn{border:1px solid #075cc1;color:#0755ad}.stay-outline-btn:hover{background:#075cc1;color:#fff}.stay-edit-btn:focus-visible,.stay-outline-btn:focus-visible{outline:3px solid rgba(8,118,185,.25);outline-offset:3px}
    .stay-create{border-radius:24px;background:rgba(255,255,255,.88)}.stay-section-head{display:flex;gap:14px;align-items:center;margin-bottom:22px}.stay-section-head>span{display:grid;place-items:center;width:42px;height:42px;border-radius:14px;background:#e1f0ff;color:#0755ad;font-size:24px}.stay-section-head h2,.stay-section-head p{margin:0}.stay-section-head p{color:#607d97;font-size:13px}
    .stay-editor-header{display:flex;justify-content:space-between;gap:18px;align-items:center;margin:16px 0 14px;padding:18px 22px;border-radius:22px;background:rgba(255,255,255,.9)}.stay-editor-header h1{margin:3px 0;font-size:32px}.stay-editor-header p{margin:0;color:#52718d}.stay-editor-meta{display:flex;gap:10px;align-items:center}.stay-editor-meta>span{padding:10px 14px;border-radius:999px;background:#fff;border:1px solid #cee5f6;font-weight:700}.stay-back{margin:20px 0 0}.stay-back a{text-decoration:none;font-weight:700}
    .stay-editor-grid{display:grid;grid-template-columns:minmax(260px,360px) minmax(0,1fr);gap:18px;align-items:start}.stay-editor-grid.room-simple{grid-template-columns:minmax(0,1fr)}.stay-gallery{position:sticky;top:108px;padding:12px;border-radius:22px;background:rgba(255,255,255,.92)}.stay-gallery-main{position:relative;height:260px;overflow:hidden;border-radius:16px;background:#dceeff}.stay-gallery-main img{width:100%;height:100%;object-fit:cover}.stay-recommended{position:absolute;top:12px;left:12px;padding:6px 10px;border-radius:999px;background:#ffcc57;color:#573e00;font-size:12px;font-weight:800}.stay-gallery-thumbs{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:9px}.stay-gallery-thumbs img,.stay-gallery-thumbs span{width:100%;height:74px;border-radius:11px;object-fit:cover}.stay-gallery-thumbs span{display:grid;place-items:center;background:#0b2f59;color:#fff;font-size:22px;font-weight:800}.stay-gallery>p{margin:12px 8px 5px;color:#607c95;font-size:12px;line-height:1.6}.stay-editor-content{min-width:0}.stay-work-panel{padding:26px 28px 30px;border-radius:22px;background:rgba(255,255,255,.93)}.stay-work-panel>h2{display:flex;gap:10px;align-items:center;margin:0 0 24px;padding:0 2px 18px;border-bottom:1px solid #dbeaf5}.stay-work-panel>.stay-form{padding:0 2px}.stay-work-panel>.stay-form .actions{margin:8px 0 0}
    .stay-steps{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;list-style:none;padding:0;margin:0 0 14px}.stay-steps a{display:flex;gap:8px;align-items:center;min-height:50px;padding:8px 14px;border:1px solid #d9e8f3;border-radius:14px;text-decoration:none;background:rgba(255,255,255,.82);color:#617b92;font-size:13px;transition:transform .18s,border-color .18s,box-shadow .18s}.stay-steps a:hover{transform:translateY(-1px);border-color:#8fc7ec;box-shadow:0 7px 18px rgba(8,82,140,.08)}.stay-steps a:focus-visible{outline:3px solid rgba(8,118,185,.22);outline-offset:2px}.stay-steps b{font-weight:700}.stay-steps span{display:grid;place-items:center;flex:0 0 30px;height:30px;border-radius:10px;background:#e6eff7;font-weight:800}.stay-steps span .hospitality-icon{width:16px;height:16px}.stay-steps .on a{border-color:#1684dd;background:linear-gradient(135deg,#1684dd,#0866c2);color:#fff;box-shadow:0 8px 18px rgba(8,102,194,.2)}.stay-steps .on span{background:rgba(255,255,255,.18)}.stay-steps .done span{background:#25a766;color:#fff}
    .stay-advanced-nav{margin:0 0 16px;border:1px solid #d2e5f1;border-radius:16px;background:rgba(255,255,255,.78);overflow:hidden}.stay-advanced-nav>summary{display:flex;align-items:center;gap:11px;padding:12px 15px;cursor:pointer;color:#315b7d}.stay-advanced-nav>summary>span{display:flex;flex-direction:column;min-width:0}.stay-advanced-nav>summary small{margin-top:2px;color:#6a8499}.stay-advanced-nav>nav{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;padding:0 12px 12px}.stay-advanced-nav a{display:flex;align-items:center;gap:8px;min-height:44px;padding:9px 11px;border:1px solid #d9e8f2;border-radius:12px;background:#f8fcff;color:#315b7d;text-decoration:none;font-size:12px;font-weight:700}.stay-advanced-nav a:hover{border-color:#82bfe7;background:#edf8ff}.stay-advanced-nav a.on{border-color:#0876cf;background:#e4f3ff;color:#0755a8;box-shadow:inset 0 0 0 1px #0876cf}.stay-advanced-nav a .hospitality-icon{width:16px;height:16px}
    .stay-form{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.stay-form label{display:flex;flex-direction:column;gap:7px;color:#153f67;font-weight:700}.stay-form input,.stay-form select,.stay-form textarea{box-sizing:border-box;width:100%;min-height:46px;padding:11px 13px;border:1px solid #b9d3e6;border-radius:11px;font:inherit;background:#fff;color:#0b3159;transition:.18s}.stay-form input:focus,.stay-form select:focus,.stay-form textarea:focus{outline:3px solid rgba(24,132,221,.13);border-color:#1684dd}.stay-form textarea{min-height:100px;resize:vertical}.stay-form .wide,.stay-form fieldset{grid-column:1/-1}.stay-form fieldset{border:1px solid #c9deed;border-radius:16px;padding:16px;background:#f8fcff}.stay-form legend{padding:0 8px;font-weight:800}.stay-checks{display:flex;gap:10px;flex-wrap:wrap}.stay-checks label{flex-direction:row;align-items:center;padding:8px 11px;border:1px solid #d6e6f1;border-radius:999px;background:#fff;font-weight:600}.stay-checks input{width:auto;min-height:auto;accent-color:#0874cf}.stay-form .stay-inline-check{align-self:end;display:flex;flex-direction:row;align-items:center;gap:10px;min-height:46px;padding:10px 13px;border:1px solid #d6e6f1;border-radius:11px;background:#f8fcff}.stay-form .stay-inline-check input{flex:0 0 auto;width:18px;height:18px;min-height:0;padding:0;accent-color:#0874cf}.stay-form .stay-inline-check span{min-width:0}
    .stay-form .actions{justify-content:flex-end}.btn.btn-primary,.stay-form button:not(.danger){padding:11px 20px;border:0;border-radius:999px;background:linear-gradient(135deg,#0876cf,#064aa7);color:#fff;font-weight:800;box-shadow:0 8px 20px rgba(6,74,167,.2)}.btn.btn-primary:hover,.stay-form button:not(.danger):hover{filter:brightness(1.06);transform:translateY(-1px)}.btn.btn-primary:focus-visible,.stay-form button:focus-visible{outline:3px solid rgba(8,118,185,.25);outline-offset:3px}.btn:disabled,.stay-form button:disabled{cursor:not-allowed;filter:grayscale(.4);opacity:.55;box-shadow:none;transform:none}.btn.btn-secondary{border-radius:999px}.stay-list{display:grid;gap:10px;margin-bottom:20px}.stay-list article{display:grid;grid-template-columns:minmax(180px,1.4fr) minmax(220px,2fr) auto;gap:12px;align-items:center;padding:14px 16px;border:1px solid #d7e7f2;border-radius:15px;background:#f9fcff}.stay-list article strong{color:#08386b}.stay-list article span{color:#607c95;font-size:13px}.stay-advanced-stack{display:grid;gap:16px}.stay-subpanel{padding:18px;border:1px solid #d4e6f1;border-radius:18px;background:#fbfdff}.stay-subpanel>header{display:flex;gap:12px;align-items:center;margin-bottom:16px}.stay-subpanel>header>span{display:grid;place-items:center;flex:0 0 42px;height:42px;border-radius:13px;background:#e2f1fc;color:#075bad}.stay-subpanel>header h3,.stay-subpanel>header p{margin:0}.stay-subpanel>header p{margin-top:3px;color:#657f95;font-size:12px}.stay-subpanel>.stay-list{margin-bottom:0}.stay-error{padding:13px 16px;border-left:4px solid #d33b4b;border-radius:12px;background:#fff0f2}.stay-ok{padding:13px 16px;border-left:4px solid #24a366;border-radius:12px;background:#eafaf1}.stay-publish{margin-top:0;padding:20px;border-radius:18px;background:#f7fbff}.stay-photo-empty{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:100%;background:linear-gradient(135deg,#d7efff,#b7dcf6);color:#0b4c88;font-weight:800;letter-spacing:.08em}.stay-recommended{display:flex;align-items:center;gap:5px}.stay-recommended .hospitality-icon{width:14px;height:14px}
    .stay-room-simple-head{display:flex;justify-content:space-between;gap:20px;align-items:center;margin-bottom:20px;padding:18px 20px;border:1px solid #c8e2f3;border-radius:18px;background:linear-gradient(135deg,#e9f7ff,#f9fdff)}.stay-room-simple-head h3,.stay-room-simple-head p{margin:2px 0}.stay-room-simple-head>div:last-child{display:grid;grid-template-columns:auto auto;gap:2px 8px;align-items:baseline;padding:10px 14px;border-radius:14px;background:#fff}.stay-room-simple-head strong{font-size:26px;color:#0759ad}.stay-room-simple-head span{font-size:12px;color:#5c7890}.stay-room-simple-list{display:grid;gap:20px}.stay-room-simple-card{display:grid;grid-template-columns:minmax(220px,270px) minmax(0,1fr);gap:18px 22px;margin:0;padding:20px;border:1px solid #bcdced;border-radius:22px;background:#fff;box-shadow:0 12px 30px rgba(16,72,113,.08)}.stay-room-add{display:grid;gap:16px;margin:22px 0 0;padding:20px;border:2px dashed #8fc7e9;border-radius:20px;background:linear-gradient(135deg,#f0f9ff,#fff)}.stay-room-card-head{grid-column:1/-1;display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:center;padding:10px 12px 15px;border-bottom:1px solid #dceaf3}.stay-room-card-head span{padding:6px 10px;border-radius:999px;background:#dff1ff;color:#0759ad;font-size:12px;font-weight:800}.stay-room-card-head b{font-size:20px;color:#0a3562}.stay-room-card-head small{color:#52728d;font-weight:700}.stay-sale-tag{grid-column:1/-1;justify-self:start;padding:6px 11px;border-radius:999px;font-size:12px;font-weight:800}.stay-sale-tag.ok{background:#e5f8ec;color:#176e42}.stay-sale-tag.blocked{background:#fff1e8;color:#b4471c;text-decoration:none;border:1px solid #f2c4a8}a.stay-sale-tag.blocked:hover{background:#ffe3d2}
    /* The room numbers. A chip is a button, because clicking one is the action. */
    .stay-unit-panel{margin-top:18px}
    .stay-unit-groups{display:grid;gap:12px;margin:12px 0 18px}
    .stay-unit-group{padding:12px 14px;border:1px solid rgba(141,194,230,.5);border-radius:14px;background:#fbfdff}
    .stay-unit-group h4{margin:0;font-size:14px;color:#07305f}
    .stay-unit-empty{margin:4px 0 0;font-size:12px;color:#4a6c91}
    .stay-unit-short{margin:8px 0 0;padding:10px 12px;border-radius:10px;background:#fff1e8;color:#8a3412;font-size:13px;line-height:1.55}
    .stay-unit-details{margin-top:8px}
    .stay-unit-details summary{cursor:pointer;font-size:12px;color:#0d5fb4}
    .stay-unit-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
    .stay-unit-chip{margin:0}
    .stay-unit-chip button{padding:4px 10px;border:1px solid #bcdcf4;border-radius:999px;background:#eef7ff;color:#07305f;font-size:12px;font-variant-numeric:tabular-nums;cursor:pointer}
    .stay-unit-chip button:hover{background:#dcedfd}
    .stay-unit-chip.out_of_service button{background:#f3f4f6;color:#8a94a1;border-color:#dfe3e8;text-decoration:line-through}
    .stay-unit-hint{margin:8px 0 0;font-size:12px;color:#4a6c91;line-height:1.55}
    .stay-quick-open{border:1px solid #9ad3b0;background:#f3fcf6}
    .stay-quick-open header h3{color:#14683f}.stay-room-media{display:grid;align-content:start;gap:12px}.stay-room-editor{display:grid;gap:14px;min-width:0}.stay-room-simple-fields{display:grid;grid-template-columns:minmax(0,2fr) minmax(130px,.8fr) minmax(170px,1fr);gap:14px}.stay-room-upload-fields{display:grid;grid-template-columns:1fr 1fr;gap:14px}.stay-room-editor .stay-room-simple-fields,.stay-room-editor fieldset,.stay-room-editor .actions{grid-column:auto;grid-row:auto}.stay-room-fact-fields{display:grid;grid-template-columns:repeat(4,minmax(105px,1fr));gap:12px}.stay-room-view-field{grid-column:span 2}.stay-room-simple-card label,.stay-room-add label{display:flex;flex-direction:column;gap:7px;font-weight:700}.stay-room-simple-card label small,.stay-room-add label small{color:#668198;font-weight:500}.stay-room-simple-card input,.stay-room-add input{box-sizing:border-box;width:100%;min-height:46px;padding:11px 13px;border:1px solid #b9d3e6;border-radius:11px;font:inherit;background:#fff}.stay-room-simple-card input[type=file],.stay-room-add input[type=file]{padding:8px;background:#f8fcff}.stay-room-simple-card input:focus,.stay-room-add input:focus{outline:3px solid rgba(24,132,221,.13);border-color:#1684dd}.stay-room-photo{height:210px;overflow:hidden;border-radius:17px;background:linear-gradient(135deg,#dcefff,#c4e2f5)}.stay-room-photo img{width:100%;height:100%;object-fit:cover}.stay-room-photo span{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:100%;color:#46718f;font-weight:800}.stay-room-simple-card fieldset,.stay-room-add fieldset{padding:14px;border:1px solid #cfe4ef;border-radius:16px;background:#f4fbff}.stay-room-simple-card legend,.stay-room-add legend{padding:0 7px;font-weight:800}.stay-room-public-preview{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:12px;align-items:center;padding:13px 15px;border:1px solid #bfe3e7;border-radius:15px;background:linear-gradient(135deg,#eefbfc,#fff)}.stay-room-public-preview>span{padding:6px 9px;border-radius:999px;background:#d6f2f0;color:#08776f;font-size:11px;font-weight:800}.stay-room-public-preview div{display:grid;gap:2px;min-width:0}.stay-room-public-preview strong{overflow:hidden;color:#0a3562;text-overflow:ellipsis;white-space:nowrap}.stay-room-public-preview small{color:#5b7489}.stay-room-public-preview>b{font-size:20px;color:#c94c18}.stay-room-simple-card .actions,.stay-room-add .actions{display:flex;justify-content:flex-end;margin:0}.stay-ops-disclosure{margin:0 0 22px}.stay-ops-disclosure>summary{display:flex;gap:12px;align-items:center;padding:15px 18px;border:1px solid #c9e0ee;border-radius:16px;background:#fff;cursor:pointer;color:#0a3d70}.stay-ops-disclosure>summary span{display:flex;flex-direction:column}.stay-ops-disclosure>summary small{margin-top:2px;color:#668198}.stay-ops-disclosure[open]>summary{border-radius:16px 16px 0 0}.stay-ops-disclosure .stay-operations{border-radius:0 0 20px 20px}
    .stay-operations{margin:0 0 24px;padding:22px;border:1px solid rgba(141,194,230,.62);border-radius:24px;background:rgba(255,255,255,.92);box-shadow:0 14px 42px rgba(15,76,126,.08)}.stay-ops-head,.stay-calendar-head{display:flex;justify-content:space-between;align-items:center;gap:18px}.stay-ops-head h2,.stay-calendar-head h3,.stay-reservations h3{margin:2px 0}.stay-ops-head p,.stay-calendar-head p{margin:4px 0;color:#607c95}.stay-reservation-grid{display:grid;grid-template-columns:minmax(360px,.82fr) minmax(480px,1.18fr);gap:18px;margin-top:20px}.stay-reservation-form{padding:18px;border:1px solid #d6e8f3;border-radius:18px;background:#f8fcff;grid-template-columns:repeat(2,minmax(0,1fr))}.stay-reservation-form h3{display:flex;align-items:center;gap:8px;margin:0}.stay-reservations{padding:18px;border:1px solid #d6e8f3;border-radius:18px;background:#fff}.stay-daily-head{display:flex;justify-content:space-between;align-items:center;gap:14px;padding-bottom:14px;border-bottom:1px solid #dcebf4}.stay-daily-head h3,.stay-daily-head p{margin:0}.stay-date-picker{display:flex;align-items:center;gap:7px;flex-wrap:wrap}.stay-date-picker input{min-height:40px;padding:7px 10px;border:1px solid #b9d3e6;border-radius:10px;font:inherit;color:#0b3159}.stay-date-picker button,.stay-date-picker a{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:7px 11px;border:1px solid #91c4e6;border-radius:10px;background:#edf8ff;color:#0759ad;text-decoration:none;font:inherit;font-weight:800}.stay-daily-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;margin-top:14px}.stay-daily-stats span{display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:13px;background:#edf8ff;color:#4c6f8b;font-size:12px;font-weight:700}.stay-daily-stats b{font-size:21px;color:#0759ad}.stay-daily-list{display:grid;gap:9px;margin-top:14px}.stay-daily-list article{display:grid;grid-template-columns:42px minmax(110px,.85fr) minmax(88px,.5fr) minmax(150px,1fr) auto minmax(176px,auto);gap:11px;align-items:center;padding:12px;border:1px solid #d7e8f2;border-radius:15px;background:#fbfdff}.stay-guest-avatar{display:grid;place-items:center;width:42px;height:42px;border-radius:13px;background:linear-gradient(135deg,#1598db,#0870c9);color:#fff;font-weight:900}.stay-guest-main,.stay-guest-room,.stay-room-badge{display:flex;flex-direction:column;gap:3px;min-width:0}.stay-guest-main span,.stay-guest-room span,.stay-room-badge small{color:#607c95;font-size:11px}.stay-guest-main strong,.stay-guest-room strong{overflow:hidden;text-overflow:ellipsis}.stay-room-badge{padding:7px 10px;border-radius:11px;background:#e9f7ff}.stay-room-badge b{color:#0759ad;font-size:16px}.stay-ref{color:#8aa3b7;font-size:10px;letter-spacing:.06em;font-weight:800}.stay-guest-actions{display:flex;flex-direction:column;align-items:flex-end;gap:5px}.stay-guest-actions .btn{white-space:nowrap}@media(max-width:1180px){.stay-daily-list article>.stay-guest-actions{grid-column:1/-1;align-items:stretch;border-top:1px solid #E6F0F4;padding-top:9px}.stay-guest-actions form{justify-content:flex-end}}.stay-guest-actions form{display:flex;align-items:center;gap:5px}.stay-guest-actions input{width:68px;min-height:34px;padding:5px 7px;border:1px solid #b9d3e6;border-radius:9px;font:inherit;font-size:12px;color:#0b3159}.stay-guest-actions .btn{min-height:34px;padding:6px 12px;font-size:12px}.link-btn{padding:0;border:0;background:none;color:#5d7b92;font:inherit;font-size:11px;text-decoration:underline;cursor:pointer}.link-btn:hover{color:#0759ad}.stay-history{margin-top:14px;border-top:1px solid #dcebf4;padding-top:13px}.stay-history>summary{cursor:pointer;color:#0759ad;font-weight:800}.stay-reservation-list{display:grid;gap:9px;margin-top:14px}.stay-reservation-list article{display:grid;grid-template-columns:minmax(140px,1fr) minmax(190px,1.3fr) auto;gap:12px;align-items:center;padding:12px;border:1px solid #dbe8ef;border-radius:14px;background:#fbfdff}.stay-reservation-list article.cancelled{opacity:.7;background:#f5f6f7}.stay-reservation-list article>div{display:flex;flex-direction:column;gap:3px;min-width:0}.stay-reservation-list article>div:last-child{align-items:flex-end}.stay-reservation-list span{color:#607c95;font-size:12px}.stay-reservation-list .danger{margin-top:6px;padding:7px 11px;border:1px solid #d94d5c;border-radius:10px;background:#fff;color:#b32637;font-weight:800}.stay-empty{display:grid;place-items:center;min-height:150px;margin-top:12px;border:1px dashed #bdd5e3;border-radius:16px;color:#607c95;text-align:center}.stay-empty .hospitality-icon{width:28px;height:28px}.stay-calendar-head{margin-top:24px}.stay-calendar-nav{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.stay-calendar-nav a{padding:8px 11px;border:1px solid #bcd8e8;border-radius:10px;text-decoration:none;background:#fff;font-weight:700}.stay-calendar-scroll{margin-top:12px;overflow-x:auto;border:1px solid #d3e5ef;border-radius:17px;background:#fff}.stay-calendar{border-collapse:separate;border-spacing:0;min-width:1480px;width:100%}.stay-calendar th,.stay-calendar td{padding:7px;border-right:1px solid #e2edf2;border-bottom:1px solid #e2edf2;text-align:center}.stay-calendar thead th{position:sticky;top:0;background:#edf7fc;color:#315a78;font-size:12px;z-index:1}.stay-calendar th:first-child{position:sticky;left:0;min-width:210px;text-align:left;background:#f4faff;z-index:2}.stay-calendar tr.total th,.stay-calendar tr.total td{background:#eaf5ff;font-weight:800}.stay-day{display:grid;gap:2px;min-width:72px;padding:8px 5px;border-radius:11px}.stay-day strong{font-size:20px}.stay-day span,.stay-day small{font-size:10px}.stay-day.available{background:#e5f8ec;color:#176e42}.stay-day.low{background:#fff3c9;color:#795800}.stay-day.full{background:#ffe2e5;color:#a22635}.stay-day.closed{background:#e7e9ec;color:#4e5965}.stay-day.unverified{background:#edf1f4;color:#687783}.stay-calendar-legend{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.stay-calendar-legend span{padding:6px 10px;border-radius:999px;font-size:11px;font-weight:800}.stay-calendar-legend .available{background:#e5f8ec;color:#176e42}.stay-calendar-legend .low{background:#fff3c9;color:#795800}.stay-calendar-legend .full{background:#ffe2e5;color:#a22635}.stay-calendar-legend .closed{background:#e7e9ec;color:#4e5965}.stay-calendar-legend .unverified{background:#edf1f4;color:#687783}
    /* Layout safety: Thai labels are taller and frequently longer than their
       English equivalents. Grid children default to min-width:auto, which was
       forcing cards wider than the viewport and clipping text. */
    .stay-dashboard-head>*,.stay-property-card>*,.stay-editor-grid>*,.stay-editor-header>*,.stay-form>*,.stay-list article>*{min-width:0}
    .stay-dashboard-head{grid-template-columns:auto minmax(0,1fr) auto}
    .stay-property-card{grid-template-columns:minmax(180px,220px) minmax(0,1fr) auto}
    .stay-property-copy,.stay-editor-content,.stay-work-panel,.stay-form label,.stay-form fieldset{min-width:0}
    .stay-dashboard-head h1,.stay-property-copy h2,.stay-editor-header h1,.stay-work-panel h2,.stay-steps a,.stay-form label,.stay-list article,.stay-outline-btn,.btn{overflow-wrap:anywhere;word-break:normal;white-space:normal}
    .stay-dashboard-head h1,.stay-editor-header h1{line-height:1.25;padding-block:3px}
    .stay-property-copy h2,.stay-work-panel h2{line-height:1.35}
    .stay-dashboard-head p,.stay-property-copy p,.stay-editor-header p,.stay-list article{line-height:1.55}
    .stay-counts,.stay-editor-meta,.stay-form .actions{flex-wrap:wrap}
    .stay-counts span{min-width:0}
    .stay-steps li{min-width:0}
    .stay-steps a{align-items:flex-start;height:auto;min-height:62px;line-height:1.45}
    .stay-steps span{margin-top:1px}
    .stay-form input,.stay-form select,.stay-form textarea{min-width:0;line-height:1.45}
    .stay-form button,.stay-outline-btn,.btn{height:auto;min-height:44px;line-height:1.4;text-align:center}
    .stay-list article{grid-template-columns:minmax(0,1.4fr) minmax(0,2fr) auto}
    .stay-confirm-count{grid-column:1/-1;display:flex;align-items:end;gap:10px;padding:12px;border:1px solid #f0c96a;border-radius:13px;background:#fff9e8}.stay-confirm-count label{display:flex;flex:1 1 220px;flex-direction:column;gap:6px;font-weight:700;color:#674b00}.stay-confirm-count input{box-sizing:border-box;width:100%;min-width:0;min-height:44px;padding:9px 12px;border:1px solid #d6b85d;border-radius:10px;font:inherit}.stay-confirm-count button{flex:0 1 auto}
    .stay-verification-needed{display:flex;align-items:center;justify-content:space-between;gap:18px;margin:18px 0;padding:18px;border:1px solid #efc45a;border-radius:16px;background:linear-gradient(135deg,#fff9e7,#fffdf6);color:#624800}.stay-verification-needed strong{display:block;font-size:17px;line-height:1.45}.stay-verification-needed p{margin:5px 0 0;line-height:1.55}.stay-verification-needed .btn{flex:0 0 auto}
    @media(max-width:1250px){.stay-steps{display:flex;overflow-x:auto;overscroll-behavior-inline:contain;padding-bottom:6px;scrollbar-width:thin}.stay-steps li{flex:0 0 184px}.stay-property-card{grid-template-columns:180px minmax(0,1fr)}.stay-property-actions{grid-column:1/-1;display:flex;min-width:0}.stay-property-actions a{flex:1 1 220px}.stay-dashboard-head{grid-template-columns:auto minmax(0,1fr)}.stay-metric{grid-column:1/-1;justify-self:start;justify-content:start;text-align:left}}
    @media(max-width:1000px){.stay-editor-grid{grid-template-columns:1fr}.stay-gallery{position:static}.stay-gallery-main{height:340px}.stay-form{grid-template-columns:repeat(2,minmax(0,1fr))}.stay-list article{grid-template-columns:minmax(0,1fr) minmax(0,1.5fr)}.stay-list article>.actions{grid-column:1/-1}.stay-advanced-nav>nav{grid-template-columns:repeat(2,minmax(0,1fr))}.stay-room-simple-card{grid-template-columns:200px minmax(0,1fr)}.stay-room-simple-fields{grid-template-columns:1fr 1fr}.stay-room-simple-fields label:first-child{grid-column:1/-1}.stay-room-fact-fields{grid-template-columns:repeat(3,minmax(100px,1fr))}.stay-room-view-field{grid-column:span 2}.stay-room-public-preview{grid-template-columns:1fr auto}.stay-room-public-preview>span{grid-column:1/-1;justify-self:start}.stay-reservation-grid{grid-template-columns:1fr}.stay-daily-list article{grid-template-columns:42px minmax(120px,.8fr) minmax(90px,.5fr) minmax(160px,1fr) auto}}
    @media(max-width:720px){body{padding-left:12px;padding-right:12px}.bar{top:5px;border-radius:16px}.stay-dashboard-head{grid-template-columns:1fr;padding:18px}.stay-title-icon{width:48px;height:48px}.stay-metric{grid-column:auto;justify-self:start;justify-content:start;text-align:left}.stay-manage-head{align-items:flex-start}.stay-manage-head>strong{display:none}.stay-property-card{grid-template-columns:1fr}.stay-property-media{height:200px}.stay-property-actions{display:grid}.stay-property-actions a{width:100%;box-sizing:border-box}.stay-counts{gap:12px;justify-content:flex-start}.stay-counts span{flex:1 1 120px}.stay-editor-header{align-items:flex-start;flex-direction:column}.stay-editor-meta{width:100%;justify-content:flex-start}.stay-gallery-main{height:260px}.stay-form{grid-template-columns:1fr}.stay-list article{grid-template-columns:1fr}.stay-list article>.actions{grid-column:auto}.stay-confirm-count{grid-column:auto;flex-direction:column;align-items:stretch}.stay-confirm-count button{width:100%}.stay-verification-needed{align-items:stretch;flex-direction:column}.stay-verification-needed .btn{width:100%}.stay-outline-btn{justify-content:center}.stay-work-panel{padding:14px}.stay-steps{display:grid;grid-template-columns:1fr}.stay-steps li{flex-basis:auto}.stay-advanced-nav>nav{grid-template-columns:1fr}.stay-subpanel{padding:14px}.stay-subpanel>header{align-items:flex-start}.stay-form .actions{justify-content:stretch}.stay-form .actions .btn,.stay-form .actions button{flex:1 1 100%}.stay-room-simple-head{align-items:flex-start;flex-direction:column}.stay-room-simple-card{display:grid;grid-template-columns:1fr;padding:14px}.stay-room-card-head{grid-template-columns:1fr}.stay-room-card-head small{display:block}.stay-room-photo{height:210px}.stay-room-simple-fields,.stay-room-fact-fields{grid-template-columns:1fr}.stay-room-simple-fields label:first-child,.stay-room-view-field{grid-column:auto}.stay-room-public-preview{grid-template-columns:1fr}.stay-room-public-preview>b{justify-self:start}.stay-room-simple-card .actions button,.stay-room-add .actions button{width:100%}.stay-operations{padding:15px}.stay-ops-head,.stay-calendar-head,.stay-daily-head{align-items:flex-start;flex-direction:column}.stay-date-picker{width:100%}.stay-date-picker input{flex:1;min-width:140px}.stay-daily-stats{grid-template-columns:1fr}.stay-daily-list article{grid-template-columns:42px minmax(0,1fr)}.stay-room-badge,.stay-guest-room,.stay-daily-list article>.tag,.stay-guest-actions{grid-column:2}.stay-guest-actions{align-items:stretch}.stay-reservation-form{grid-template-columns:1fr}.stay-reservation-list article{grid-template-columns:1fr}.stay-reservation-list article>div:last-child{align-items:flex-start}}
    ${OPS_CSS}${NEWS_CSS}${OPENING_CSS}
  </style>${p?html`<p class="stay-back"><a href="/console/accommodations">${hospitalityIcon('chevron-left')} ${copy(locale,'กลับไปหน้ารายการที่พัก','Back to properties','返回住宿列表')}</a></p>
  <section class="stay-editor-header"><div><p class="kicker">${propertyTypeLabel[p.propertyType]} · CHIVARGO</p><h1>${th?p.nameTh:p.nameEn}</h1><p>${p.district||p.province||copy(locale,'ยังไม่ได้ระบุทำเล','Location not completed','尚未填写位置')}</p></div><div class="stay-editor-meta"><span class="tag ${p.status==='published'?'tag-ok':'tag-warn'}">${p.status==='published'?copy(locale,'เปิดให้บริการ','Published','已发布'):copy(locale,'ฉบับร่าง','Draft','草稿')}</span><span>${p.roomTypeCount} ${copy(locale,'ประเภทห้อง','room types','种房型')}</span></div></section>
  ${args.error?html`<p class="stay-error" role="alert">${args.error}</p>`:''}
  ${bookingNewsPanel({csrf:args.csrf,...args.news},locale)}
  ${args.saleStatus?saleStatusPanel(p,args.saleStatus,args.csrf,locale):''}
  ${args.view&&args.ops
    ? operationsPanel(p,{csrf:args.csrf,view:args.view,ops:args.ops},locale)
    : html`<div class="stay-editor-grid ${args.step!==1?'room-simple':''}">${args.step===1?galleryPanel(p,args,locale):''}<div class="stay-editor-content">${progress(p.id,args.step,locale)}${advancedProgress(p.id,args.step,locale)}<p class="stay-run-link"><a href="/console/accommodations?id=${p.id}&view=dashboard">${hospitalityIcon('building')}${copy(locale,'เปิดหน้าจัดการการเข้าพัก (เคาน์เตอร์ สถานะห้อง แม่บ้าน ลูกค้า รายงาน)','Open the operations screens (desk, rooms, housekeeping, guests, reports)','打开运营界面（前台、房态、清洁、客户、报表）')}</a></p><section class="panel stay-work-panel"><h2>${hospitalityIcon(args.step===4?'bed':args.step===2?'map-pin':args.step===3?'sparkles':args.step===5?'calendar':args.step===6?'check':'building')}${stepTitles[args.step]}</h2>
  ${args.step===1?infoStep(p,args,locale):args.step===2?locationStep(p,args,locale):args.step===3?facilitiesStep(p,args,locale):args.step===4?roomsStep(p,args,locale):args.step===5?ratesStep(p,args,locale):policiesStep(p,args,locale)}</section></div></div>`}`:html`${dashboard(args,locale)}${guestBookScript()}`}`;
  return layout({title:copy(locale,'จัดการที่พัก','Accommodation','住宿管理'),locale,hostName:args.hostName,reviewer:args.reviewer,signedIn:true,activeNav:'accommodations',canModerate:args.canModerate,marketplaceOnly:args.marketplaceOnly,path:'/console/accommodations'},body);
}
