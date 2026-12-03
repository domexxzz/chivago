/**
 * An operator's listings, and the questions waiting on them.
 *
 * Stage two of `docs/61`. A traveller's question is only worth sending if
 * somebody answers it, and the person who answers is an operator signed in
 * here - an ordinary host, scoped to their own listings like every other
 * write in this console.
 *
 * WHAT WAITS IS SHOWN FIRST, WITH ITS DEADLINE. An inquiry expires when its
 * window closes or its day ends, and once it has the traveller has been told
 * it went unanswered. So the page leads with what is still open and says how
 * long each has left - computed by `answerBy`, the same instant the rule
 * enforces, so the page cannot promise time the server will refuse.
 *
 * THE REPLY FORM STILL SAYS NOTHING IS BOOKED, and that is still true where
 * it is said: answering a question reserves nothing, and what the two of them
 * agree happens between them.
 *
 * WHAT CAME OF IT IS WRITTEN DOWN AFTERWARDS, in its own section, and only
 * once. "Agreed and stayed" is recorded in the past tense about something that
 * already happened - which is the only kind of fact a commission may be billed
 * on, and the reason the two sections are kept apart on the page. An operator
 * reading top to bottom should never be answering a question and settling a
 * bill in the same breath.
 */

import {
  INQUIRY_IS_NOT_A_BOOKING, LICENCE_STATED, LISTING_KIND_LABEL, OPERATOR_PRIVACY, STATE_LABEL,
  answerBy, islandDateKey,
  type Listing, type ListingKind,
} from '@chivago/core';
import type { InquiryView } from '../inquiry-service.ts';
import { esc, html, layout, type Raw } from './html.ts';
import { t, type Locale } from './i18n.ts';
import type { AccommodationGalleryPhoto, AccommodationReservation } from '../accommodation-service.ts';
import { hospitalityIcon } from './hospitality-ui.ts';

const baht = (n: number): string => `${n.toLocaleString('en-US')} THB`;
const localCopy = (locale:Locale, th:string, en:string, zh:string):string => locale==='th'?th:locale==='zh'?zh:en;

/**
 * How long is left, in words an operator reads at a glance.
 *
 * Rounded DOWN to the hour, so the page never tells somebody they have an
 * hour when they have fifty-nine minutes.
 */
function timeLeft(i: InquiryView, now: Date, locale: Locale): string {
  const ms = answerBy(i).getTime() - now.getTime();
  const hours = Math.floor(ms / 3_600_000);
  if (hours < 1) return localCopy(locale,'เหลือไม่ถึง 1 ชั่วโมง','less than an hour left','剩余不到 1 小时');
  if (hours < 48) return localCopy(locale,`เหลืออีก ${hours} ชั่วโมง`,`${hours} ${hours === 1 ? 'hour' : 'hours'} left`, `剩余 ${hours} 小时`);
  const days = Math.floor(hours / 24);
  return localCopy(locale,`เหลืออีก ${days} วัน`,`${days} days left`,`剩余 ${days} 天`);
}

function waitingCard(
  i: InquiryView, listing: Listing | undefined, csrf: string, now: Date, locale: Locale,
): Raw {
  const th=locale==='th';
  const title = listing ? (th ? listing.title.th : listing.title.en) : '—';
  // The left rule is the console's pattern for one item in a list - the same
  // one conclusions and declared uses use. The first version nested a
  // .panel here, and the console's panels are flat, so two waiting inquiries
  // ran together and an operator could type one traveller's answer into the
  // other's form.
  return html`
    <article class="inquiry-card">
      <div class="inquiry-card-head"><div><span class="inquiry-status status-pending">${hospitalityIcon('clock')}${localCopy(locale,'รอตอบ','Pending','待回复')}</span><h3>${esc(title)}</h3></div><strong class="inquiry-deadline">${esc(timeLeft(i, now, locale))}</strong></div>
      <div class="inquiry-meta"><span>${hospitalityIcon('calendar')}${esc(i.forDate)}</span><span>${hospitalityIcon('users')}${esc(String(i.partySize))} ${localCopy(locale,'คน',i.partySize === 1 ? 'person' : 'people','位')}</span></div>
      <blockquote>${esc(i.message)}</blockquote>
      <form method="post" action="/console/inquiries/${esc(i.id)}/answer" class="inquiry-reply-form">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <p>
          <label>${th ? 'คำตอบของคุณ' : 'Your answer'}<br>
            <textarea name="answer" rows="3" required style="width:100%" placeholder="${localCopy(locale,'พิมพ์คำตอบที่ชัดเจนและเป็นมิตร…','Write a clear, helpful reply…','输入清晰友好的回复…')}"></textarea></label>
        </p>
        <p>
          <label>${th ? 'ราคาที่เสนอ (บาท)' : 'Your quote, THB'}
            <span class="muted">${th ? '(ไม่บังคับ)' : '(optional)'}</span><br>
            <input name="quoteTHB" type="number" min="0" step="1" style="width:140px"></label>
        </p>
        <!--
          Said where the operator types, not in a footer. The one misreading
          that matters is an operator thinking their reply confirms something.
        -->
        <p class="note">${th
    ? 'การตอบไม่ใช่การยืนยันการจอง หากตกลงกันได้ เป็นเรื่องระหว่างคุณกับนักท่องเที่ยวโดยตรง'
    : 'Answering does not confirm a booking. If you agree something, that is between you and the traveller directly.'}</p>
        <p class="actions"><button type="submit">${hospitalityIcon('send')}${localCopy(locale,'ส่งคำตอบ','Send answer','发送回复')}</button></p>
      </form>
      <form method="post" action="/console/inquiries/${esc(i.id)}/decline" class="inquiry-decline-form">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <input name="reason" type="text" placeholder="${th ? 'เหตุผล (ไม่บังคับ)' : 'reason (optional)'}" style="width:220px">
        <button type="submit" class="danger">${th ? 'รับไม่ได้' : 'Can’t help'}</button>
      </form>
    </article>`;
}

/**
 * What came of one answer, and the single form that writes it down.
 *
 * THE FIGURE IS A FIELD AND NOT A PREFILL. What was quoted is shown as the
 * input's placeholder so an operator can see what they offered, but it is not
 * submitted for them: prefilling would make "they paid the quote" the lazy
 * default and quietly lose the answer to "did they negotiate", which is the
 * reason the two amounts are stored separately at all.
 *
 * NO CANCEL BUTTON ONCE THE TRAVELLER HAS CONFIRMED. The route and a CHECK on
 * the table both refuse it, so a button there would be a button that always
 * fails - and on the one field a fee hangs on, a failing button reads as a way
 * out that somebody will keep trying.
 */
function bookingCard(
  i: InquiryView, listing: Listing | undefined, csrf: string, now: Date, locale: Locale,
): Raw {
  const th=locale==='th';
  const title = listing ? (th ? listing.title.th : listing.title.en) : '—';
  const b = i.booking;
  const head = html`
    <div class="inquiry-card-head"><div><span class="inquiry-status status-answered">${hospitalityIcon('check')}${localCopy(locale,'ตอบแล้ว','Answered','已回复')}</span><h3>${esc(title)}</h3></div><span class="inquiry-state">${esc(th ? STATE_LABEL[i.now].th : STATE_LABEL[i.now].en)}</span></div>
    <div class="inquiry-meta"><span>${hospitalityIcon('calendar')}${esc(i.forDate)}</span><span>${hospitalityIcon('users')}${esc(String(i.partySize))} ${localCopy(locale,'คน',i.partySize === 1 ? 'person' : 'people','位')}</span></div>
    ${i.answer ? html`<p class="muted" style="margin:6px 0 0">${th ? 'คุณตอบว่า' : 'You answered'}: ${esc(i.answer)}${
  i.quoteTHB === null ? '' : html` · ${th ? 'เสนอ' : 'quoted'} ${esc(baht(i.quoteTHB))}`}</p>` : ''}`;

  let rest: Raw | string;
  if (b === null) {
    /*
      Answered, nothing recorded. The stay may also be in the future, which
      the page SAYS rather than enforces: no rule on the server refuses a
      booking recorded early, so a disabled form here would be a rule the
      console invented, and a traveller who came a day sooner would have no
      path at all.
    */
    const ahead = i.forDate > islandDateKey(now);
    rest = html`
      ${ahead ? html`<p class="note">${th
    ? 'วันที่ถามยังไม่มาถึง บันทึกเมื่อเข้าพักแล้วจริง'
    : 'That date has not come yet. Record it once the stay has actually happened.'}</p>` : ''}
      <form method="post" action="/console/inquiries/${esc(i.id)}/booking" style="margin-top:10px">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <p>
          <label>${th ? 'ยอดที่ตกลงกัน (บาท)' : 'What was agreed, THB'}<br>
            <input name="agreedTHB" type="number" min="0" step="1" required style="width:140px"
              placeholder="${i.quoteTHB === null ? '' : esc(String(i.quoteTHB))}"></label>
        </p>
        <p class="note">${th
    ? 'บันทึกหลังการเข้าพักเกิดขึ้นแล้ว ไม่ใช่การจองล่วงหน้า และต้องให้นักท่องเที่ยวยืนยันก่อนจึงจะนับเป็นรายการที่เรียกเก็บได้'
    : 'Recorded after the stay happened, not reserved in advance — and the traveller confirms before it counts as billable.'}</p>
        <p class="actions"><button type="submit">${th ? 'บันทึกการเข้าพัก' : 'Record the stay'}</button></p>
      </form>`;
  } else if (b.cancelledAt) {
    const who = b.cancelledBy === 'traveller'
      ? (th ? 'นักท่องเที่ยว' : 'the traveller')
      : (th ? 'คุณ' : 'you');
    rest = html`<p style="margin:10px 0 0">${esc(baht(b.agreedTHB))} ·
      <span class="muted">${th
    ? `ยกเลิกโดย${who} ${b.cancelledAt.slice(0, 10)}`
    : `cancelled by ${who} on ${b.cancelledAt.slice(0, 10)}`}</span></p>`;
  } else if (b.guestConfirmedAt) {
    rest = html`
      <p style="margin:10px 0 0"><strong>${esc(baht(b.agreedTHB))}</strong> ·
        <span class="badge badge-ok">${th ? 'นักท่องเที่ยวยืนยันแล้ว' : 'confirmed by the traveller'}</span></p>
      <p class="note">${th
    ? 'ทั้งสองฝ่ายยืนยันแล้ว รายการนี้อยู่ในยอดที่เรียกเก็บได้ของรอบที่บันทึก และยกเลิกย้อนหลังไม่ได้'
    : 'Both sides stand behind it, so it counts towards what may be billed for the period it was recorded in. It cannot be cancelled now.'}</p>`;
  } else {
    rest = html`
      <p style="margin:10px 0 0"><strong>${esc(baht(b.agreedTHB))}</strong> ·
        <span class="muted">${th ? 'รอนักท่องเที่ยวยืนยัน' : 'waiting for the traveller to confirm'}</span></p>
      <p class="note">${th
    ? 'ยังไม่นับเป็นรายการที่เรียกเก็บได้จนกว่านักท่องเที่ยวจะยืนยันว่าเข้าพักจริง'
    : 'Nothing is billable until the traveller confirms the stay happened.'}</p>
      <form method="post" action="/console/inquiries/${esc(i.id)}/booking/cancel" style="margin-top:8px">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <button type="submit" class="danger">${th ? 'ยกเลิกรายการนี้' : 'Cancel it'}</button>
      </form>`;
  }

  return html`
    <article class="inquiry-card inquiry-card-past">
      ${head}${rest}
    </article>`;
}

function stayScheduleCard(
  item: AccommodationReservation, propertyName: string, locale: Locale,
): Raw {
  const c=(th:string,en:string,zh:string)=>localCopy(locale,th,en,zh);
  const date=new Date(`${item.checkInDate}T00:00:00Z`);
  const day=new Intl.DateTimeFormat(locale==='th'?'th-TH':locale==='zh'?'zh-CN':'en-GB',{
    day:'2-digit',timeZone:'UTC',
  }).format(date);
  const month=new Intl.DateTimeFormat(locale==='th'?'th-TH':locale==='zh'?'zh-CN':'en-GB',{
    month:'short',year:'numeric',timeZone:'UTC',
  }).format(date);
  return html`<article class="stay-schedule-card ${item.status==='cancelled'?'is-cancelled':''}">
    <div class="stay-schedule-date"><strong>${day}</strong><span>${month}</span></div>
    <div class="stay-schedule-copy"><div class="stay-schedule-top"><span class="inquiry-status ${item.status==='cancelled'?'status-cancelled':'status-answered'}">${hospitalityIcon(item.status==='cancelled'?'clock':'check')}${item.status==='cancelled'?c('ยกเลิกแล้ว','Cancelled','已取消'):c('ยืนยันแล้ว','Confirmed','已确认')}</span><small>${esc(propertyName)}</small></div>
      <h3>${esc(item.guestName)}</h3><p>${esc(item.roomTypeName)}</p>
      <div class="inquiry-meta"><span>${hospitalityIcon('calendar')}${c('เช็กอิน','Check-in','入住')} ${esc(item.checkInDate)} → ${c('เช็กเอาต์','Check-out','退房')} ${esc(item.checkOutDate)}</span><span>${hospitalityIcon('bed')}${item.rooms} ${c('ห้อง','room(s)','间')}</span><span>${hospitalityIcon('users')}${item.adults} ${c('ผู้ใหญ่','adult(s)','成人')}${item.children?` · ${item.children} ${c('เด็ก','child(ren)','儿童')}`:''}</span></div>
    </div>
  </article>`;
}

export function inquiriesPage(args: {
  locale: Locale;
  hostName: string;
  reviewer: string | null;
  canModerate: boolean;
  /** An operator's account: this page is its whole console (docs/62). */
  marketplaceOnly?: boolean;
  /** A made-up operator, for walking the flow. Said here as well as to travellers. */
  example?: boolean;
  csrf: string;
  listings: Listing[];
  inquiries: InquiryView[];
  /** Median hours to answer, or null when there are too few answers to say. */
  responseHours: number | null;
  minAnswers: number;
  now: Date;
  error?: string | null;
  gallery?: AccommodationGalleryPhoto[];
  reservations: AccommodationReservation[];
  accommodationNames: Record<string,string>;
}): string {
  const { locale, csrf, listings, inquiries, now } = args;
  const th = locale === 'th';
  const pick=(thai:string,english:string,chinese:string)=>locale==='th'?thai:locale==='zh'?chinese:english;
  const hero=args.gallery?.[0]??null;
  const byId = new Map(listings.map((l) => [l.id, l]));
  const waiting = inquiries.filter((i) => i.now === 'sent')
    // Soonest deadline first: the one about to expire is the one to answer.
    .sort((a, b) => answerBy(a).getTime() - answerBy(b).getTime());
  /*
    Three lists, not two. An answered inquiry used to sit in "Closed", which
    was true of the question and wrong about the operator: it is the one state
    where there is still something for them to do.
  */
  const afterAnswer = inquiries
    .filter((i) => i.now === 'answered' || i.now === 'booked' || i.now === 'cancelled')
    // Most recent stay date first: what to record is what just happened.
    .sort((a, b) => (a.forDate < b.forDate ? 1 : a.forDate > b.forDate ? -1 : 0));
  const closed = inquiries
    .filter((i) => i.now === 'declined' || i.now === 'expired' || i.now === 'withdrawn');
  const stays=[...args.reservations].sort((a,b)=>{
    if(a.status!==b.status) return a.status==='confirmed'?-1:1;
    return a.checkInDate.localeCompare(b.checkInDate)||a.createdAt.localeCompare(b.createdAt);
  });

  const body = html`<style>
    body{max-width:1560px;background:linear-gradient(180deg,#e8f6ff 0,#f8fbff 52%,#edf7ff 100%);color:#082b55}
    .bar{position:sticky;top:10px;z-index:20;margin-top:10px;padding:12px 18px;border:1px solid rgba(158,206,239,.72);border-radius:20px;background:rgba(255,255,255,.88);box-shadow:0 12px 34px rgba(13,72,125,.09);backdrop-filter:blur(16px)}.bar .brand{font-size:16px;color:#062858}.bar .kicker{color:#0d5fb4}.nav a,.lang a{border:0;border-radius:999px;background:#f4f9ff;text-transform:none;letter-spacing:0}.nav a.on,.lang a.on{background:#082d6b;color:#fff}
    .inquiry-hero{position:relative;display:grid;grid-template-columns:1.05fr .95fr;height:clamp(280px,22vw,340px);min-height:0;margin:14px 0 0;border:1px solid #b9d9ee;border-radius:26px;overflow:hidden;background:linear-gradient(135deg,#e7f6ff,#cceaff);box-shadow:0 16px 44px rgba(12,74,125,.12)}.inquiry-hero-copy{position:relative;z-index:2;display:flex;flex-direction:column;justify-content:center;padding:28px 38px;background:linear-gradient(90deg,rgba(238,249,255,.99),rgba(238,249,255,.91),rgba(238,249,255,.08))}.inquiry-hero h1{margin:4px 0;font-size:clamp(32px,4.4vw,48px);line-height:1.12;letter-spacing:-.04em}.inquiry-hero p{max-width:540px;margin:8px 0;color:#365f81}.inquiry-hero-media{min-width:0;height:100%;overflow:hidden}.inquiry-hero-media img{display:block;width:100%;height:100%;object-fit:cover;object-position:center}.inquiry-hero-empty{width:100%;height:100%;background:radial-gradient(circle at 40% 20%,#fff 0,transparent 30%),linear-gradient(145deg,#82cff4,#0e75bd)}.inquiry-wave{width:90px;height:7px;margin-top:14px;border-top:2px solid #157bd1;border-radius:50%}
    .hospitality-icon{display:inline-block;width:18px;height:18px;flex:0 0 auto;vertical-align:-3px}.inquiry-summary{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:-38px 24px 24px;position:relative;z-index:3}.inquiry-summary>div{display:grid;grid-template-columns:auto 1fr;gap:2px 12px;align-items:center;padding:14px 18px;border:1px solid #c9dfed;border-radius:16px;background:rgba(255,255,255,.96);box-shadow:0 10px 28px rgba(14,73,119,.08)}.inquiry-summary .summary-icon{grid-row:1/3;display:grid;place-items:center;width:42px;height:42px;border-radius:13px;background:#e3f3ff;color:#0876b9}.inquiry-summary strong{display:block;font-size:25px;line-height:1.1;color:#074f9e}.inquiry-summary span{font-size:12px;color:#607d97}
    .inquiry-summary,.inquiry-intro,.inquiry-response,.inquiry-listings{display:none}.inquiry-panel{margin:18px 0;border:1px solid rgba(146,195,226,.62);border-radius:22px;background:rgba(255,255,255,.96);box-shadow:0 12px 38px rgba(15,73,120,.08)}.inquiry-main-panel{position:relative;z-index:4;margin:-22px 18px 24px;padding:24px 28px}.inquiry-panel>h2,.inquiry-tools>h2{display:flex;gap:9px;justify-content:flex-start;align-items:center;margin-top:0;padding-bottom:12px;border-bottom:1px solid #dbe9f3}.inquiry-panel>h2 .hospitality-icon,.inquiry-tools>h2 .hospitality-icon{color:#0876b9}.inquiry-tools{padding-bottom:14px;border-bottom:1px solid #e1edf5}.inquiry-tools>h2{border:0;padding:0;margin:0}.inquiry-card{margin:16px 0;padding:20px;border:1px solid #d4e6f2;border-radius:18px;background:#f9fcff;transition:transform .18s,box-shadow .18s}.inquiry-card:hover{transform:translateY(-1px);box-shadow:0 10px 28px rgba(12,79,130,.08)}.inquiry-card-head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;margin:0;color:#153e68}.inquiry-card-head h3{margin:7px 0 0;font-size:18px;line-height:1.4}.inquiry-status{display:inline-flex;gap:5px;align-items:center;padding:5px 9px;border-radius:999px;font-size:11px;font-weight:800}.inquiry-status .hospitality-icon{width:14px;height:14px}.status-pending{background:#fff0c9;color:#775300}.status-answered{background:#dbf7e7;color:#166a43}.status-cancelled{background:#ffe6e8;color:#a52c3c}.inquiry-deadline{padding:7px 10px;border-radius:10px;background:#fff5da;color:#765000;font-size:12px}.inquiry-state{color:#52718d;font-size:12px}.inquiry-meta{display:flex;gap:16px;flex-wrap:wrap;margin-top:11px;color:#5c7891;font-size:12px}.inquiry-meta span{display:flex;gap:5px;align-items:center}.inquiry-meta .hospitality-icon{width:15px;height:15px;color:#1684d7}.inquiry-card blockquote{margin:14px 0;padding:16px 18px;border-left:4px solid #1684d7;border-radius:0 12px 12px 0;background:#edf7ff;white-space:pre-wrap}.inquiry-card-past{border-left:5px solid #55aee8}.stay-schedule-list{display:grid;gap:11px;margin-top:14px}.stay-schedule-card{display:grid;grid-template-columns:92px minmax(0,1fr);gap:16px;align-items:center;padding:14px;border:1px solid #d3e6f2;border-radius:17px;background:linear-gradient(135deg,#fbfeff,#f3faff)}.stay-schedule-card.is-cancelled{opacity:.72;background:#f7f7f8}.stay-schedule-date{display:grid;place-items:center;align-content:center;min-height:86px;border-radius:14px;background:linear-gradient(145deg,#0876cf,#0751aa);color:#fff;text-align:center}.stay-schedule-date strong{font-size:34px;line-height:1}.stay-schedule-date span{margin-top:5px;font-size:11px}.stay-schedule-copy{min-width:0}.stay-schedule-copy h3{margin:5px 0 0;font-size:20px}.stay-schedule-copy p{margin:2px 0;color:#587690}.stay-schedule-top{display:flex;justify-content:space-between;gap:12px;align-items:center}.stay-schedule-top small{color:#668198}
    .inquiry-reply-form{display:grid;grid-template-columns:minmax(0,1fr) 200px;gap:12px;align-items:end}.inquiry-reply-form p{margin:0}.inquiry-reply-form p:first-of-type{grid-row:span 2}.inquiry-reply-form .note,.inquiry-reply-form .actions{grid-column:1/-1}.inquiry-reply-form textarea,.inquiry-reply-form input,.inquiry-decline-form input,.listing-form input,.listing-form select{box-sizing:border-box;width:100%;border:1px solid #b9d3e6;border-radius:11px;background:#fff}.inquiry-reply-form textarea:focus,.inquiry-reply-form input:focus,.inquiry-decline-form input:focus,.listing-form input:focus,.listing-form select:focus{outline:3px solid rgba(24,132,221,.13);border-color:#1684dd}.inquiry-reply-form button,.listing-form button{display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:11px 20px;border:0;border-radius:999px;background:linear-gradient(135deg,#0876cf,#064aa7);color:#fff;font-weight:800;box-shadow:0 8px 18px rgba(6,74,167,.18);transition:transform .18s,filter .18s}.inquiry-reply-form button:hover,.listing-form button:hover{filter:brightness(1.06);transform:translateY(-1px)}.inquiry-reply-form button:focus-visible,.listing-form button:focus-visible,.inquiry-decline-form button:focus-visible{outline:3px solid rgba(8,118,185,.24);outline-offset:3px}.inquiry-decline-form{display:flex;gap:10px;margin-top:10px}.inquiry-decline-form button{white-space:nowrap}
    .listing-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:18px}.listing-form p{margin:0}.listing-form .wide,.listing-form .actions,.listing-form .note{grid-column:1/-1}.inquiry-panel table{border-collapse:separate;border-spacing:0;width:100%;overflow:hidden}.inquiry-panel th{padding:12px;background:#eaf5fd;color:#365c7d}.inquiry-panel td{padding:13px;border-bottom:1px solid #e0edf6}.inquiry-panel tr:last-child td{border-bottom:0}.inquiry-panel table button{border-radius:999px}
    /* Long Thai/Chinese copy must shrink inside the grid instead of widening
       the page. Explicit line heights also prevent tall glyphs being clipped. */
    .inquiry-hero>*,.inquiry-summary>*,.inquiry-panel>*,.inquiry-card>*,.inquiry-reply-form>*,.listing-form>*{min-width:0}
    .inquiry-hero h1,.inquiry-hero p,.inquiry-summary,.inquiry-card,.inquiry-card blockquote,.inquiry-panel h2,.inquiry-reply-form label,.listing-form label,.inquiry-reply-form button,.listing-form button{overflow-wrap:anywhere;word-break:normal;white-space:normal}
    .inquiry-hero h1{line-height:1.22;padding-block:3px}
    .inquiry-hero p,.inquiry-summary,.inquiry-card,.listing-form label,.inquiry-reply-form label{line-height:1.55}
    .inquiry-reply-form textarea,.inquiry-reply-form input,.inquiry-decline-form input,.listing-form input,.listing-form select{min-width:0;line-height:1.45}
    .inquiry-reply-form button,.listing-form button,.inquiry-decline-form button{height:auto;min-height:44px;line-height:1.4;text-align:center}
    .inquiry-decline-form{flex-wrap:wrap}.inquiry-decline-form input{flex:1 1 260px}.inquiry-decline-form button{flex:0 1 auto}.inquiry-empty{display:grid;place-items:center;gap:7px;min-height:130px;padding:20px;text-align:center;border:1px dashed #b7d8ed;border-radius:18px;background:linear-gradient(145deg,#f9fdff,#edf8ff);color:#52718d}.inquiry-empty .empty-icon{display:grid;place-items:center;width:50px;height:50px;border-radius:16px;background:#dff2ff;color:#0876b9}.inquiry-empty .hospitality-icon{width:24px;height:24px}.inquiry-empty strong{font-size:17px;color:#143f68}.inquiry-empty p{max-width:470px;margin:0}.inquiry-tools{display:flex;gap:10px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap}.inquiry-tools>h2{flex:1 1 260px}.inquiry-tools>p{margin:0}
    @media(max-width:1050px){.inquiry-reply-form{grid-template-columns:1fr}.inquiry-reply-form p:first-of-type{grid-row:auto}.inquiry-reply-form .note,.inquiry-reply-form .actions{grid-column:auto}.inquiry-summary{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @media(max-width:800px){.inquiry-hero{grid-template-columns:1fr;height:auto;min-height:0}.inquiry-hero-copy{padding:24px}.inquiry-hero-media{height:210px;order:-1}.inquiry-main-panel{margin:-16px 10px 20px;padding:18px}.listing-form{grid-template-columns:1fr}.listing-form .wide,.listing-form .actions,.listing-form .note{grid-column:auto}.inquiry-decline-form{flex-direction:column}.inquiry-decline-form button{width:100%}.inquiry-panel{padding:16px}.inquiry-card-head{flex-direction:column}.inquiry-deadline{align-self:flex-start}.stay-schedule-card{grid-template-columns:70px minmax(0,1fr);gap:11px;padding:11px}.stay-schedule-date{min-height:74px}.stay-schedule-date strong{font-size:28px}.stay-schedule-top{align-items:flex-start;flex-direction:column;gap:7px}}
  </style>
    <section class="inquiry-hero"><div class="inquiry-hero-copy"><p class="kicker">${pick('สัมผัสความสบาย บนเกาะสีชัง','COASTAL HOSPITALITY','海岛待客体验')}</p><h1>${pick('คำสอบถาม · Inquiries','Inquiries · คำสอบถาม','咨询与问答')}</h1>
    <p>${pick('ติดตามคำถามจากนักท่องเที่ยว ตอบกลับอย่างเป็นระบบ และเก็บประวัติการเข้าพักไว้ในที่เดียว','Answer traveller questions, follow every conversation and record completed stays in one place.','集中处理游客咨询、跟进对话并记录已完成的入住。')}</p><span class="inquiry-wave" aria-hidden="true"></span></div><div class="inquiry-hero-media">${hero?html`<img src="${hero.url}" alt="${hero.altText}">`:html`<div class="inquiry-hero-empty"></div>`}</div></section>
    <div class="inquiry-summary"><div><span class="summary-icon">${hospitalityIcon('mail')}</span><strong>${waiting.length}</strong><span>${pick('รอคุณตอบ','Waiting for you','待回复')}</span></div><div><span class="summary-icon">${hospitalityIcon('clock')}</span><strong>${afterAnswer.length}</strong><span>${pick('กำลังติดตาม','In progress','跟进中')}</span></div><div><span class="summary-icon">${hospitalityIcon('check')}</span><strong>${closed.length}</strong><span>${pick('ปิดแล้ว','Closed','已关闭')}</span></div></div>
    <div class="inquiry-intro"><p class="muted">${esc(th ? INQUIRY_IS_NOT_A_BOOKING.th : INQUIRY_IS_NOT_A_BOOKING.en)}</p>
    <p class="note">${esc(th ? OPERATOR_PRIVACY.th : OPERATOR_PRIVACY.en)}</p></div>
    ${args.example
    ? html`<p class="note danger" style="padding:12px">${esc(th
      ? 'บัญชีนี้เป็นตัวอย่าง ไม่ใช่ธุรกิจจริง ทุกหน้าจอที่นักท่องเที่ยวเห็นรายการของบัญชีนี้ '
        + 'จะบอกไว้ว่าเป็นตัวอย่าง และจะไม่แสดงเวลาตอบเฉลี่ย'
      : 'This account is an EXAMPLE, not a real business. Every screen that shows its listings '
        + 'to a traveller says so, and it is shown no response time.')}</p>`
    : ''}
    ${args.error ? html`<p class="note danger" style="padding:12px">${esc(args.error)}</p>` : ''}

    ${args.example ? '' : html`<p class="inquiry-response">
      ${args.responseHours === null
    ? (th
      ? `ยังแสดงเวลาตอบเฉลี่ยไม่ได้ จนกว่าจะตอบครบ ${args.minAnswers} ครั้ง`
      : `Your usual response time shows once you have answered ${args.minAnswers} inquiries.`)
    : (th
      ? `ปกติคุณตอบภายใน ${args.responseHours} ชั่วโมง (ค่ากลาง)`
      : `You usually answer within ${args.responseHours} hours (median).`)}
    </p>`}

    <section class="panel inquiry-panel inquiry-main-panel">
      <div class="inquiry-tools"><h2>${hospitalityIcon('calendar')}${pick('กำหนดการเข้าพัก','Upcoming guest stays','入住安排')} · ${stays.filter((item)=>item.status==='confirmed').length}</h2>${args.marketplaceOnly
    ? html`<p><button id="notify-me" type="button" class="btn" style="min-height:44px">${t('notifyMeQuestions', locale)}</button></p>`
    : ''}</div>
      ${stays.length === 0
    ? html`<div class="inquiry-empty"><span class="empty-icon">${hospitalityIcon('calendar')}</span><strong>${pick('ยังไม่มีลูกค้าจองเข้าพัก','No guest stays yet','暂无入住安排')}</strong><p>${pick('เมื่อมีการบันทึกการจอง ระบบจะแสดงวันเช็กอิน ชื่อลูกค้า และประเภทห้องที่นี่','Recorded bookings will appear here with check-in dates, guest names and room types.','记录预订后，此处将显示入住日期、住客姓名和房型。')}</p></div>`
    : html`<div class="stay-schedule-list">${stays.map((item)=>stayScheduleCard(item,args.accommodationNames[item.propertyId]??'—',locale))}</div>`}
    </section>

    ${waiting.length === 0 ? '' : html`<section class="panel inquiry-panel">
      <div class="inquiry-tools"><h2>${hospitalityIcon('message')}${pick('คำถามที่รอตอบ','Questions waiting for an answer','待回复咨询')} · ${waiting.length}</h2></div>${waiting.map((i) => waitingCard(i, byId.get(i.listingId), csrf, now, locale))}</section>`}

    ${afterAnswer.length === 0 ? '' : html`
    <section class="panel inquiry-panel">
      <h2>${hospitalityIcon('check')}${pick('หลังตอบไปแล้ว','After the answer','已回复')} · ${afterAnswer.length}</h2>
      <p class="note">${th
    ? 'บันทึกเมื่อเข้าพักเกิดขึ้นแล้ว ไม่ใช่การจองล่วงหน้า แพล็ตฟอร์มไม่ได้กันห้องหรือถือเงินแทนคุณ'
    : 'Recorded once a stay has happened, not reserved in advance. This platform holds neither the room nor the money.'}</p>
      ${afterAnswer.map((i) => bookingCard(i, byId.get(i.listingId), csrf, now, locale))}
    </section>`}

    <section class="panel inquiry-panel inquiry-listings" id="listings" hidden>
      <h2>${hospitalityIcon('building')}${pick('รายการของคุณ','Your listings','您的服务项目')}</h2>
      ${listings.length === 0
    ? html`<p class="note">${th
      ? 'ยังไม่มีรายการ นักท่องเที่ยวจะส่งคำถามถึงคุณได้เมื่อมีรายการแล้ว'
      : 'No listings yet. Travellers can ask you questions once you have one.'}</p>`
    : html`
      <div class="scroll">
        <table>
          <thead><tr>
            <th>${th ? 'ประเภท' : 'Kind'}</th><th>${th ? 'ชื่อ' : 'Title'}</th>
            <th>${th ? 'ที่' : 'Where'}</th><th>${th ? 'ราคาเริ่มต้น' : 'From'}</th>
            <th>${th ? 'ใบอนุญาต' : 'Licence'}</th><th></th>
          </tr></thead>
          <tbody>
            ${listings.map((l) => html`
              <tr>
                <td>${esc(th ? LISTING_KIND_LABEL[l.kind].th : LISTING_KIND_LABEL[l.kind].en)}</td>
                <td>${esc(th ? l.title.th : l.title.en)}</td>
                <td>${esc(l.whereLabel)}</td>
                <td>${l.fromTHB === null ? html`<span class="muted">${th ? 'ไม่ได้ระบุ' : 'not stated'}</span>` : esc(baht(l.fromTHB))}</td>
                <td>${l.licenceNo === null ? html`<span class="muted">—</span>` : html`${esc(l.licenceNo)}<br><span class="muted">${esc(th ? 'ตามที่คุณระบุ' : 'as you stated')}</span>`}</td>
                <td>
                  <form method="post" action="/console/listings/${esc(l.id)}/active">
                    <input type="hidden" name="csrf" value="${esc(csrf)}">
                    <input type="hidden" name="active" value="${l.active ? '0' : '1'}">
                    <button type="submit">${l.active ? (th ? 'พักไว้' : 'Pause') : (th ? 'เปิดรับอีกครั้ง' : 'Resume')}</button>
                  </form>
                  ${l.active ? '' : html`<span class="muted">${th ? 'พักอยู่ ไม่รับคำถามใหม่' : 'paused — takes no new questions'}</span>`}
                </td>
              </tr>`)}
          </tbody>
        </table>
      </div>`}

      <h3>${th ? 'เพิ่มรายการ' : 'Add a listing'}</h3>
      <p class="note">${th
        ? html`หากเป็นที่พัก ให้ใช้ <a href="/console/accommodations">ระบบจัดการที่พัก</a> เพื่อแยกประเภทห้อง แพ็กเกจราคา และห้องว่างรายวัน`
        : html`For accommodation, use the <a href="/console/accommodations">accommodation workspace</a> to manage room types, rate plans and daily availability.`}</p>
      <form method="post" action="/console/listings" class="listing-form">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <p>
          <label>${th ? 'ประเภท' : 'Kind'}<br>
            <select name="kind">
              ${(['tour', 'experience', 'transfer'] as ListingKind[]).map((k) => html`
                <option value="${k}">${esc(th ? LISTING_KIND_LABEL[k].th : LISTING_KIND_LABEL[k].en)}</option>`)}
            </select></label>
        </p>
        <p><label>${th ? 'ชื่อ (ภาษาไทย)' : 'Title in Thai'}<br>
          <input name="titleTh" type="text" required style="width:100%"></label></p>
        <p><label>${th ? 'ชื่อ (ภาษาอังกฤษ)' : 'Title in English'}<br>
          <input name="titleEn" type="text" required style="width:100%"></label></p>
        <p class="wide"><label>${th ? 'สถานที่' : 'Where'}<br>
          <input name="whereLabel" type="text" required placeholder="Thong Krut pier" style="width:100%"></label></p>
        <p><label>${th ? 'ราคาเริ่มต้น (บาท)' : '“From” price, THB'}
          <span class="muted">${th ? '(ไม่บังคับ — ว่างไว้ถ้ายังไม่ต้องการระบุ)' : '(optional — leave empty rather than guess)'}</span><br>
          <input name="fromTHB" type="number" min="0" step="1" style="width:140px"></label></p>
        <p><label>${th ? 'เลขใบอนุญาตประกอบธุรกิจนำเที่ยว' : 'Department of Tourism licence number'}
          <span class="muted">${th ? '(จำเป็นสำหรับทัวร์)' : '(required for a tour)'}</span><br>
          <input name="licenceNo" type="text" style="width:220px"></label></p>
        <p class="note wide">${esc(th ? LICENCE_STATED.th : LICENCE_STATED.en)}</p>
        <p class="actions"><button type="submit">${th ? 'เพิ่ม' : 'Add'}</button></p>
      </form>
    </section>

    ${closed.length === 0 ? '' : html`
    <section class="panel inquiry-panel">
      <h2>${hospitalityIcon('check')}${pick('ที่ปิดไปแล้ว','Closed','已关闭')}</h2>
      <div class="scroll">
        <table>
          <thead><tr>
            <th>${th ? 'รายการ' : 'Listing'}</th><th>${th ? 'วันที่ถาม' : 'For'}</th>
            <th>${th ? 'สถานะ' : 'Status'}</th><th>${th ? 'คำตอบ' : 'Answer'}</th>
          </tr></thead>
          <tbody>
            ${closed.map((i) => {
    const l = byId.get(i.listingId);
    return html`
              <tr>
                <td>${esc(l ? (th ? l.title.th : l.title.en) : '—')}</td>
                <td>${esc(i.forDate)}</td>
                <td>${esc(th ? STATE_LABEL[i.now].th : STATE_LABEL[i.now].en)}</td>
                <td>${i.answer ? esc(i.answer) : html`<span class="muted">—</span>`}${
  i.quoteTHB === null ? '' : html`<br><span class="muted">${esc(th ? 'เสนอ' : 'quoted')} ${esc(baht(i.quoteTHB))}</span>`}</td>
              </tr>`;
  })}
          </tbody>
        </table>
      </div>
    </section>`}`;

  return layout({
    title: 'Inquiries',
    locale,
    hostName: args.hostName,
    reviewer: args.reviewer,
    signedIn: true,
    activeNav: 'inquiries',
    canModerate: args.canModerate,
    marketplaceOnly: args.marketplaceOnly,
    // The badge an operator watches: questions waiting on them, not proofs.
    pendingCount: args.marketplaceOnly ? waiting.length : undefined,
    path: '/console/inquiries',
  }, body);
}
