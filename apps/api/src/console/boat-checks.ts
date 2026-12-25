/**
 * Boats waiting for somebody to stand beside them.
 *
 * WHY THIS PAGE EXISTS. `boatsWaiting` and `decideBoat` have been in
 * `boat-desk-service.ts` since the boats were asked for, with tests, and the
 * only door to them was `/internal/boats` - a curl endpoint behind one shared
 * environment secret. So the check that protects travellers from paying a
 * stranger's PromptPay could only be done by somebody with a terminal and
 * that secret, while every other team job on this console has a page.
 *
 * MODERATORS, NOT ADMINS. The console already knows three roles, and the
 * judgement here is the one moderators make everywhere else on it: a business
 * filled in a form and somebody has to go and look. Admin is for changing the
 * island's data; approving a boat is not that. The nav tab sits beside guide
 * approvals because it is the same job.
 *
 * THE FORM CARRIES WHAT THE TEAM SAW. `decideBoat` takes the `updatedAt` from
 * the row the moderator read, so a boat whose owner edited it after the page
 * was drawn cannot be approved on the strength of the older version. That
 * check was built into the service and this page uses it rather than passing
 * null, which would quietly defeat it.
 */

import { BOAT_KIND_WORDS, BOAT_PIERS, pierName, type RegisteredBoat } from '@chivago/core';
import { esc, html, layout, type Raw } from './html.ts';
import { formatDateTime } from './i18n.ts';

type Locale = 'th' | 'en' | 'zh';

const WORDS = {
  title: { th: 'เรือรอตรวจ', en: 'Boats waiting for a check', zh: '等待核实的船' },
  none: {
    th: 'ไม่มีเรือค้างตรวจ',
    en: 'No boats are waiting.',
    zh: '没有等待核实的船。',
  },
  why: {
    th: 'เรือที่ยังไม่ตรวจจะไม่ปรากฏกับนักท่องเที่ยวเลย เพราะเรือที่ลงทะเบียนแสดงเลขพร้อมเพย์ที่คนแปลกหน้าโอนเข้าไป ต้องมีคนไปยืนดูที่ท่าก่อนว่าเป็นเรือลำนั้นจริง',
    en: 'A boat nobody has checked reaches no traveller. A registered boat shows a PromptPay id that strangers pay, so somebody stands at the pier and confirms it is the boat it says it is.',
    zh: '未经核实的船不会出现在旅客面前。已登记的船会显示陌生人付款的 PromptPay 号码，因此须有人到码头确认它确实是它所声称的船。',
  },
  seats: { th: 'ที่นั่ง', en: 'seats', zh: '座位' },
  fare: { th: 'ค่าโดยสาร', en: 'fare', zh: '票价' },
  promptpay: { th: 'พร้อมเพย์', en: 'PromptPay', zh: 'PromptPay' },
  cashOnly: { th: 'รับแต่เงินสด', en: 'cash only', zh: '仅收现金' },
  contact: { th: 'ติดต่อ', en: 'contact', zh: '联系方式' },
  minutes: { th: 'นาทีต่อเที่ยว', en: 'minutes a crossing', zh: '分钟（单程）' },
  noMinutes: { th: 'ไม่ได้บอกเวลาเดินทาง', en: 'gave no crossing time', zh: '未填写航行时间' },
  whole: { th: 'เหมาลำเที่ยวละ', en: 'whole boat', zh: '包船每班' },
  notWhole: { th: 'ไม่รับเหมาลำ', en: 'not hired out whole', zh: '不提供包船' },
  registered: { th: 'ลงทะเบียนเมื่อ', en: 'registered', zh: '登记于' },
  verify: { th: 'ตรวจแล้ว ผ่าน', en: 'Checked - approve', zh: '已核实 — 通过' },
  refuse: { th: 'ส่งกลับให้แก้', en: 'Send it back', zh: '退回修改' },
  because: {
    th: 'ถ้าส่งกลับ ต้องบอกเหตุผล เจ้าของเรือเป็นคนอ่าน',
    en: 'If you send it back, say why. The owner is who reads it.',
    zh: '退回时请说明原因，船主会读到。',
  },
} as const;

const say = (key: keyof typeof WORDS, locale: Locale) => WORDS[key][locale] ?? WORDS[key].en;

/** A pier's name, or its id for one no longer in the list - never a blank. */
const pier = (id: string, locale: Locale): string => {
  const found = BOAT_PIERS.find((p) => p.id === id);
  return found ? pierName(found)[locale] : id;
};

/** "Ko Loy pier → Tha Lang pier · 10:00, 14:00", one line for each way it sails. */
function ways(boat: RegisteredBoat, locale: Locale): string[] {
  const from = pier(boat.fromPierId, locale);
  const to = pier(boat.toPierId, locale);
  return [
    { route: `${from} → ${to}`, times: boat.timesOut },
    { route: `${to} → ${from}`, times: boat.timesBack },
  ].filter((w) => w.times.length > 0).map((w) => `${w.route} · ${w.times.join(', ')}`);
}

function boatCard(boat: RegisteredBoat, locale: Locale, csrf: string): Raw {
  /*
    Everything the owner typed, shown together: the person walking the pier is
    checking this list against a boat, and a field left off the page is a
    field nobody checks.
  */
  const facts = [
    BOAT_KIND_WORDS[boat.kind][locale],
    boat.minutesEach === null ? say('noMinutes', locale) : `${boat.minutesEach} ${say('minutes', locale)}`,
    `${boat.seats} ${say('seats', locale)}`,
    `${say('fare', locale)} ฿${boat.fareThb}`,
    boat.wholeBoatThb === null ? say('notWhole', locale) : `${say('whole', locale)} ฿${boat.wholeBoatThb}`,
    boat.promptPay ? `${say('promptpay', locale)} ${boat.promptPay}` : say('cashOnly', locale),
    boat.contact ? `${say('contact', locale)} ${boat.contact}` : '',
  ].filter(Boolean);

  return html`
    <article style="background:white;border-radius:16px;padding:16px;margin:12px 0">
      <strong>${boat.name}</strong>
      ${ways(boat, locale).map((way) => html`<p>${way}</p>`)}
      <p>${facts.join(' · ')}</p>
      <p style="color:#5b6b7a">${say('registered', locale)} ${formatDateTime(boat.createdAt, locale)}</p>
      <form method="post" action="/console/boat-checks/${esc(encodeURIComponent(boat.id))}/decide">
        <input type="hidden" name="csrf" value="${csrf}">
        <!--
          The version this moderator actually read. decideBoat refuses a
          verify whose updatedAt is not the current one, so an owner editing
          the boat between the page and the button cannot be approved blind.
        -->
        <input type="hidden" name="updatedAt" value="${boat.updatedAt}">
        <label style="display:block;margin:8px 0">
          ${say('because', locale)}
          <textarea name="because" rows="2" style="display:block;width:100%"></textarea>
        </label>
        <button name="decision" value="verify">${say('verify', locale)}</button>
        <button name="decision" value="refuse">${say('refuse', locale)}</button>
      </form>
    </article>`;
}

export function boatChecksPage(options: {
  boats: RegisteredBoat[];
  locale: Locale;
  csrf: string;
  pendingCount?: number;
}): string {
  const { boats, locale, csrf } = options;
  const body = boats.length === 0
    ? html`<p>${say('none', locale)}</p>`
    : html`${boats.map((b) => boatCard(b, locale, csrf))}`;

  return layout(
    {
      locale,
      title: say('title', locale),
      signedIn: true,
      activeNav: 'boatChecks',
      canModerate: true,
      path: '/console/boat-checks',
      pendingCount: options.pendingCount,
    },
    html`
      <h1>${say('title', locale)}</h1>
      <p style="max-width:60ch">${say('why', locale)}</p>
      ${body}`,
  );
}
