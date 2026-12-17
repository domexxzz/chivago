/**
 * What travellers booked and cancelled, on the page a property already opens.
 *
 * It clears when somebody presses "seen", not when the page is drawn. A browser
 * reopening last night's tabs would otherwise read the news with nobody at the
 * desk. See accommodation-news.ts for what counts and how it is remembered.
 */

import type { AccommodationProperty } from '@chivago/core';
import type { BookingNews, BookingNewsItem } from '../accommodation-news.ts';
import { html, type Raw } from './html.ts';
import { formatDateTime, t, type Locale } from './i18n.ts';
import { hospitalityIcon } from './hospitality-ui.ts';

export interface PropertyNews {
  property: AccommodationProperty;
  news: BookingNews;
}

/** The screen of the property the button was on, or null on the list of properties. */
export interface NewsPlace {
  step: number;
  view: string | null;
  opsDate: string;
}

interface PanelArgs {
  csrf: string;
  entries: PropertyNews[];
  /** Whether the app takes bookings at all. Closed and quiet, the panel stays away. */
  bookingOpen: boolean;
  place: NewsPlace | null;
}

const c = (locale: Locale, th: string, en: string, zh: string): string =>
  locale === 'th' ? th : locale === 'zh' ? zh : en;

const deskLink = (propertyId: string, date: string): string =>
  `/console/accommodations?id=${encodeURIComponent(propertyId)}&view=desk&opsDate=${encodeURIComponent(date)}`;

function line(propertyId: string, item: BookingNewsItem, locale: Locale): Raw {
  const cancelled = item.kind === 'cancelled';
  return html`<li class="${cancelled ? 'off' : 'on'}">
    <span class="tag ${cancelled ? 'tag-warn' : 'tag-ok'}">${cancelled
      ? c(locale, 'ยกเลิก', 'Cancelled', '已取消')
      : c(locale, 'จองใหม่', 'New booking', '新预订')}</span>
    <div><strong>${item.guestName}</strong>
      <span>${item.roomTypeName} × ${item.rooms} · ${item.checkInDate} → ${item.checkOutDate}</span>
      <small>${item.reference} · ${formatDateTime(item.at, locale)}</small>
      ${item.cancelledReason
        ? html`<small>${c(locale, 'เหตุผล', 'Reason', '原因')}: ${item.cancelledReason}</small>` : ''}</div>
    <a href="${deskLink(propertyId, item.checkInDate)}">${c(locale, 'เปิดเคาน์เตอร์', 'Open the desk', '打开前台')}</a>
  </li>`;
}

function seenForm(entry: PropertyNews, args: PanelArgs, locale: Locale): Raw {
  const { news } = entry;
  const listed = news.items.length;
  const more = news.total > listed;
  return html`<form method="post" action="/console/accommodations/${entry.property.id}/news/seen">
    <input type="hidden" name="csrf" value="${args.csrf}">
    <input type="hidden" name="upTo" value="${news.seenUpTo}">
    ${args.place ? html`<input type="hidden" name="onProperty" value="1">
      <input type="hidden" name="step" value="${args.place.step}">
      <input type="hidden" name="view" value="${args.place.view ?? ''}">
      <input type="hidden" name="opsDate" value="${args.place.opsDate}">` : ''}
    ${more ? html`<span>${c(locale,
      `แสดง ${listed} จาก ${news.total} รายการ กดรับทราบเพื่อดูที่เหลือ`,
      `Showing ${listed} of ${news.total}. Mark these as seen to read the rest.`,
      `显示 ${news.total} 条中的 ${listed} 条，标为已读后可查看其余。`)}</span>` : ''}
    <button type="submit" class="sale-fix go">${hospitalityIcon('check')} ${c(locale, 'รับทราบแล้ว', 'Seen', '已读')}</button>
  </form>`;
}

const propertyNews = (entry: PropertyNews, args: PanelArgs, locale: Locale): Raw =>
  html`<div class="stay-news-property">
    ${args.place ? '' : html`<h3>${locale === 'th' ? entry.property.nameTh : entry.property.nameEn}</h3>`}
    <ul>${entry.news.items.map((item) => line(entry.property.id, item, locale))}</ul>
    ${seenForm(entry, args, locale)}
  </div>`;

export function bookingNewsPanel(args: PanelArgs, locale: Locale): Raw | string {
  const waiting = args.entries.filter((entry) => entry.news.total > 0);
  const total = waiting.reduce((sum, entry) => sum + entry.news.total, 0);
  if (!args.bookingOpen && total === 0) return '';
  return html`<section class="stay-news ${total ? 'has-news' : ''}" aria-labelledby="stay-news-title">
    <header>
      <h2 id="stay-news-title">${hospitalityIcon('calendar')}${c(locale,
        'จองใหม่และยกเลิกจากในแอป', 'Booked and cancelled in the app', '应用内的新预订与取消')}${total ? ` · ${total}` : ''}</h2>
      <button id="notify-me" type="button" class="sale-fix">${t('notifyMeStays', locale)}</button>
    </header>
    ${total
      ? waiting.map((entry) => propertyNews(entry, args, locale))
      : html`<p>${c(locale,
        'ยังไม่มีรายการใหม่ เมื่อลูกค้าจองหรือยกเลิก รายการจะขึ้นตรงนี้',
        'Nothing new. When a guest books or cancels, it appears here.',
        '暂无新消息。客人预订或取消后会显示在这里。')}</p>`}
    <p class="stay-news-note">${c(locale,
      'แจ้งเตือนเด้งขึ้นได้เฉพาะบนคอมพิวเตอร์ที่เปิดหน้าหลังบ้านค้างไว้ บนมือถือให้ดูรายการตรงนี้',
      'Pop-up alerts work on a computer with this console left open. On a phone, check this list.',
      '弹出提醒仅在电脑上保持打开本后台时有效。使用手机时请查看此列表。')}</p>
  </section>`;
}

export const NEWS_CSS = `.stay-news{margin:0 0 18px;padding:18px 20px;border:1px solid #cfe3f0;border-radius:22px;background:rgba(255,255,255,.95)}
.stay-news.has-news{border-color:#0768c8;box-shadow:0 12px 34px rgba(15,76,126,.12)}
.stay-news>header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px}
.stay-news h2{display:flex;align-items:center;gap:9px;margin:0;font-size:20px;color:#0a3d70}
.stay-news h3{margin:14px 0 0;font-size:15px;color:#0a3562}
.stay-news p{margin:10px 0 0;color:#4d6b82;font-size:14px}
.stay-news .stay-news-note{font-size:12px}
.stay-news .sale-fix{gap:8px;min-height:44px;cursor:pointer}
.stay-news ul{display:grid;gap:8px;margin:12px 0 0;padding:0;list-style:none}
.stay-news li{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:12px;align-items:center;padding:12px 14px;border:1px solid #dfeaf2;border-radius:14px;background:#fff}
.stay-news li.off{border-color:#f2d6b6;background:#fffaf4}
.stay-news li div{display:flex;flex-direction:column;gap:3px;min-width:0;overflow-wrap:anywhere}
.stay-news li strong{color:#0a3562}.stay-news li div span{font-size:14px}.stay-news li small{color:#4d6b82;font-size:12px}
.stay-news li a{display:inline-flex;align-items:center;min-height:44px;color:#0755ad;font-weight:800;font-size:13px}
.stay-news form{display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:12px;margin-top:12px;font-size:13px;color:#4d6b82}
@media(max-width:640px){.stay-news li{grid-template-columns:minmax(0,1fr)}.stay-news li .tag{justify-self:start}}
`;
