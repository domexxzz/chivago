/**
 * An operator's tours, activities and transfers, and what a traveller reads
 * about each before asking: one photograph and a few facts (UX review item 4).
 *
 * Its own page since the inquiries page became accommodation-first (#352)
 * and hid the listings it used to carry. A stay is not edited here: the
 * accommodation workspace already holds its photographs, and the app shows
 * the property's first one on the stay's card.
 *
 * EVERY FACT IS OPTIONAL AND SHOWN AS STATED. The form never pre-fills a
 * guess, and an empty field is "not said", which the app shows as nothing.
 */

import {
  LICENCE_STATED, LISTING_KIND_LABEL, MAX_GROUP_SIZE, MAX_INCLUDES_LENGTH, listingFacts,
  type Listing, type ListingKind,
} from '@chivago/core';
import { html, layout, type Raw } from './html.ts';
import type { Locale } from './i18n.ts';

const ADDABLE_KINDS: readonly ListingKind[] = ['tour', 'experience', 'transfer'];
const MINUTES_PER_HOUR = 60;

const baht = (n: number): string => `${n.toLocaleString('en-US')} THB`;

type Pick3 = (th: string, en: string, zh: string) => string;

const STYLE = html`<style>
  .listing-card{display:grid;grid-template-columns:200px minmax(0,1fr);gap:20px;margin:16px 0;padding:18px;border:1px solid #d4e6f2;border-radius:18px;background:#f9fcff}
  .listing-card>*{min-width:0}
  .listing-photo{width:200px;height:150px;border-radius:14px;object-fit:cover;background:#e3eef6}
  .listing-photo-empty{display:grid;place-items:center;width:200px;height:150px;border:1px dashed #a9c8dd;border-radius:14px;background:#eef5fa;color:#56738b;font-size:13px;text-align:center;padding:10px;box-sizing:border-box}
  .listing-card h3{margin:4px 0;font-size:18px;overflow-wrap:anywhere}
  .listing-meta{display:flex;flex-wrap:wrap;gap:6px 16px;margin:6px 0;color:#56738b;font-size:13px}
  .listing-facts{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0;padding:0;list-style:none}
  .listing-facts li{padding:4px 10px;border-radius:999px;background:#e6f2fb;color:#0d4f86;font-size:13px}
  .listing-details{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:12px}
  .listing-details p{margin:0}.listing-details .wide{grid-column:1/-1}
  .listing-details input,.listing-form input,.listing-form select{box-sizing:border-box;width:100%;min-height:40px;border:1px solid #b9d3e6;border-radius:10px;background:#fff}
  .listing-details .pair{display:flex;gap:8px}.listing-details .pair input{width:50%}
  .listing-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:14px}
  .listing-form p{margin:0}.listing-form .wide{grid-column:1/-1}
  .listing-card button,.listing-form button{min-height:44px;padding:10px 20px;border-radius:999px}
  @media(max-width:800px){.listing-card{grid-template-columns:1fr}.listing-photo,.listing-photo-empty{width:100%;height:190px}.listing-details,.listing-form{grid-template-columns:1fr}.listing-details .wide,.listing-form .wide{grid-column:auto}}
</style>`;

function factChips(l: Listing, locale: Locale, pick: Pick3): Raw {
  const facts = listingFacts(l);
  if (facts.length === 0) {
    return html`<p class="muted">${pick(
      'ยังไม่ได้ระบุรายละเอียด นักท่องเที่ยวจะเห็นแค่ชื่อและราคา',
      'No facts stated yet. Travellers see only the title and price.',
      '尚未填写详情。游客只能看到名称和价格。',
    )}</p>`;
  }
  return html`<ul class="listing-facts" aria-label="${pick('ที่นักท่องเที่ยวเห็น', 'What travellers read', '游客看到的内容')}">
    ${facts.map((f) => html`<li>${locale === 'th' ? f.text.th : locale === 'zh' ? (f.text.zh ?? f.text.en) : f.text.en}</li>`)}
  </ul>`;
}

function detailsForm(l: Listing, csrf: string, pick: Pick3): Raw {
  // A zero part reads as empty: "4" and "", not "4" and "0".
  const part = (n: number) => (n > 0 ? String(n) : '');
  const hours = l.durationMinutes === null ? '' : part(Math.floor(l.durationMinutes / MINUTES_PER_HOUR));
  const minutes = l.durationMinutes === null ? '' : part(l.durationMinutes % MINUTES_PER_HOUR);
  return html`<form method="post" action="/console/listings/${l.id}/details" enctype="multipart/form-data" class="listing-details">
    <input type="hidden" name="csrf" value="${csrf}">
    <p class="wide"><label>${pick('รูปถ่าย (JPEG, PNG หรือ WebP ไม่เกิน 8 MB)', 'Photograph (JPEG, PNG or WebP, up to 8 MB)', '照片（JPEG、PNG 或 WebP，最大 8 MB）')}<br>
      <input name="photoFile" type="file" accept="image/jpeg,image/png,image/webp"></label>
      ${l.photoUrl === null ? '' : html`<br><label><input type="checkbox" name="removePhoto" value="1" style="width:auto;min-height:0"> ${pick('เอารูปนี้ออก', 'Take this photograph down', '移除这张照片')}</label>`}</p>
    <p><span>${pick('ใช้เวลา', 'How long it takes', '所需时间')}</span>
      <span class="pair">
        <input name="durationHours" type="number" min="0" max="24" step="1" value="${hours}" aria-label="${pick('ชั่วโมง', 'Hours', '小时')}" placeholder="${pick('ชม.', 'hr', '小时')}">
        <input name="durationMinutes" type="number" min="0" max="59" step="1" value="${minutes}" aria-label="${pick('นาที', 'Minutes', '分钟')}" placeholder="${pick('นาที', 'min', '分钟')}">
      </span></p>
    <p><label>${pick('เวลาออกเดินทาง', 'Departs at', '出发时间')}<br>
      <input name="departsAt" type="time" value="${l.departsAt ?? ''}"></label></p>
    <p><label>${pick('รวมอะไรบ้าง (ภาษาไทย)', 'What is included, in Thai', '包含内容（泰语）')}<br>
      <input name="includesTh" type="text" maxlength="${MAX_INCLUDES_LENGTH}" value="${l.includes?.th ?? ''}" placeholder="อาหารกลางวันบนเรือ"></label></p>
    <p><label>${pick('รวมอะไรบ้าง (ภาษาอังกฤษ)', 'What is included, in English', '包含内容（英语）')}<br>
      <input name="includesEn" type="text" maxlength="${MAX_INCLUDES_LENGTH}" value="${l.includes?.en ?? ''}" placeholder="Lunch on board"></label></p>
    <p><label>${pick('รับได้สูงสุด (คน)', 'Largest group, people', '最多人数')}<br>
      <input name="maxParty" type="number" min="1" max="${MAX_GROUP_SIZE}" step="1" value="${l.maxParty ?? ''}"></label></p>
    <p class="wide note">${pick(
      'ทุกช่องไม่บังคับ เว้นว่างไว้ดีกว่าเดา ช่องที่ว่างจะไม่แสดงในแอป',
      'Every field is optional. Leave one empty rather than guess: an empty field shows nothing in the app.',
      '每一项都是选填。宁可留空也不要猜测：留空的项目不会在应用中显示。',
    )}</p>
    <p class="wide"><button type="submit">${pick('บันทึก', 'Save', '保存')}</button></p>
  </form>`;
}

function listingCard(l: Listing, csrf: string, locale: Locale, pick: Pick3): Raw {
  const title = locale === 'th' ? l.title.th : l.title.en;
  const kind = LISTING_KIND_LABEL[l.kind];
  return html`<article class="listing-card" id="listing-${l.id}">
    <div>${l.photoUrl === null
    ? html`<div class="listing-photo-empty">${pick('ยังไม่มีรูป แอปจะแสดงไอคอนประเภทแทน', 'No photograph yet. The app shows the kind’s icon instead.', '还没有照片。应用会显示类型图标。')}</div>`
    : html`<img class="listing-photo" src="${l.photoUrl}" alt="${title}">`}</div>
    <div>
      <p class="kicker">${locale === 'th' ? kind.th : locale === 'zh' ? (kind.zh ?? kind.en) : kind.en}</p>
      <h3>${title}</h3>
      <div class="listing-meta">
        <span>${l.whereLabel}</span>
        <span>${l.fromTHB === null ? pick('ไม่ได้ระบุราคา', 'no price stated', '未注明价格') : `${pick('เริ่มต้น', 'from', '起价')} ${baht(l.fromTHB)}`}</span>
        ${l.licenceNo === null ? '' : html`<span>${pick('ใบอนุญาต', 'Licence', '执照')} ${l.licenceNo} · ${pick('ตามที่คุณระบุ', 'as you stated', '按您填写')}</span>`}
      </div>
      ${factChips(l, locale, pick)}
      <form method="post" action="/console/listings/${l.id}/active" style="display:inline">
        <input type="hidden" name="csrf" value="${csrf}">
        <input type="hidden" name="active" value="${l.active ? '0' : '1'}">
        <button type="submit" class="btn">${l.active ? pick('พักไว้', 'Pause', '暂停') : pick('เปิดรับอีกครั้ง', 'Resume', '恢复')}</button>
      </form>
      ${l.active ? '' : html` <span class="muted">${pick('พักอยู่ ไม่รับคำถามใหม่', 'paused — takes no new questions', '已暂停，不接受新咨询')}</span>`}
      ${detailsForm(l, csrf, pick)}
    </div>
  </article>`;
}

function addForm(csrf: string, locale: Locale, pick: Pick3): Raw {
  return html`<form method="post" action="/console/listings" class="listing-form">
    <input type="hidden" name="csrf" value="${csrf}">
    <p><label>${pick('ประเภท', 'Kind', '类型')}<br>
      <select name="kind">${ADDABLE_KINDS.map((k) => html`
        <option value="${k}">${locale === 'th' ? LISTING_KIND_LABEL[k].th : LISTING_KIND_LABEL[k].en}</option>`)}
      </select></label></p>
    <p><label>${pick('ชื่อ (ภาษาไทย)', 'Title in Thai', '名称（泰语）')}<br><input name="titleTh" type="text" required></label></p>
    <p><label>${pick('ชื่อ (ภาษาอังกฤษ)', 'Title in English', '名称（英语）')}<br><input name="titleEn" type="text" required></label></p>
    <p><label>${pick('สถานที่', 'Where', '地点')}<br><input name="whereLabel" type="text" required placeholder="Thong Krut pier"></label></p>
    <p><label>${pick('ราคาเริ่มต้น (บาท) ไม่บังคับ', '“From” price, THB (optional)', '起价（泰铢，选填）')}<br>
      <input name="fromTHB" type="number" min="0" step="1"></label></p>
    <p><label>${pick('เลขใบอนุญาตประกอบธุรกิจนำเที่ยว (จำเป็นสำหรับทัวร์)', 'Department of Tourism licence number (required for a tour)', '旅游局执照编号（旅游团必填）')}<br>
      <input name="licenceNo" type="text"></label></p>
    <p class="note wide">${locale === 'th' ? LICENCE_STATED.th : LICENCE_STATED.en}</p>
    <p class="wide"><button type="submit">${pick('เพิ่ม', 'Add', '添加')}</button></p>
  </form>`;
}

export function listingsPage(args: {
  locale: Locale;
  hostName: string;
  reviewer: string | null;
  canModerate: boolean;
  marketplaceOnly: boolean;
  csrf: string;
  /** Every listing of this operator's; stays are left to the accommodation workspace. */
  listings: Listing[];
  error?: string | null;
}): string {
  const { locale, csrf } = args;
  const pick: Pick3 = (th, en, zh) => (locale === 'th' ? th : locale === 'zh' ? zh : en);
  const mine = args.listings.filter((l) => l.kind !== 'stay');
  const body = html`${STYLE}
    <h1>${pick('ทัวร์ กิจกรรม และการเดินทาง', 'Tours, activities & transfers', '旅游团、活动与接送')}</h1>
    <p class="muted">${pick(
      'นักท่องเที่ยวเห็นรายการเหล่านี้ในแอป รูปหนึ่งรูปกับรายละเอียดไม่กี่ข้อคือสิ่งที่เขาอ่านก่อนตัดสินใจถาม',
      'Travellers see these in the app. One photograph and a few facts are what they read before they ask you.',
      '游客会在应用中看到这些项目。一张照片和几项详情，是他们询问前会看的内容。',
    )}</p>
    ${args.error ? html`<p class="note danger" style="padding:12px" role="alert">${args.error}</p>` : ''}
    <section class="panel">
      ${mine.length === 0
    ? html`<p class="note">${pick(
      'ยังไม่มีรายการ เพิ่มด้านล่าง นักท่องเที่ยวจะส่งคำถามถึงคุณได้เมื่อมีรายการแล้ว',
      'Nothing listed yet. Add one below: travellers can ask you about it once it is listed.',
      '还没有项目。在下方添加：上架后游客即可向您咨询。',
    )}</p>`
    : mine.map((l) => listingCard(l, csrf, locale, pick))}
    </section>
    <section class="panel">
      <h2>${pick('เพิ่มรายการ', 'Add a listing', '添加项目')}</h2>
      <p class="note">${pick('หากเป็นที่พัก ให้ใช้ ', 'For accommodation, use the ', '住宿请使用')}<a href="/console/accommodations">${pick('ระบบจัดการที่พัก', 'accommodation workspace', '住宿管理')}</a>.</p>
      ${addForm(csrf, locale, pick)}
    </section>`;

  return layout({
    title: pick('ทัวร์และกิจกรรม', 'Tours & activities', '旅游团与活动'),
    locale,
    hostName: args.hostName,
    reviewer: args.reviewer,
    signedIn: true,
    activeNav: 'listings',
    canModerate: args.canModerate,
    marketplaceOnly: args.marketplaceOnly,
    path: '/console/listings',
  }, body);
}
