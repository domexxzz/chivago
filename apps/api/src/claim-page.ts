/**
 * The page an owner opens to say "this is mine", and the one button on it.
 *
 * WHO READS THIS. Somebody who has never heard of this product, standing in
 * their own shop, holding a phone, because a card or a message sent them here.
 * They did not come to sign up for anything. They came because they heard
 * there is a page about their business that they did not make.
 *
 * SO THE PAGE HAS TO DO THREE THINGS IN THAT ORDER: show them it really is
 * their shop, say plainly that we are not vouching for it, and offer one way
 * to take it over. Nothing else. No account, no password, no second screen.
 *
 * AND THE CLAIM IS ONE BUTTON WHEN WE ALREADY HOLD A PHONE NUMBER. The owner
 * proves nothing by typing - anyone can type. The proof is that WE RING THE
 * NUMBER THAT WAS ALREADY PUBLIC on the map before we ever met them, and the
 * person who answers at the shop is the person who owns it. So where the
 * listing carries a phone there is no field at all: press the button, wait for
 * the call. Where it does not, exactly one field.
 *
 * BOTH LANGUAGES, THAI FIRST, the same decision and the same reason as
 * `console/applications.ts`: the reader followed a link and asking them to
 * find a language control before the first sentence is asking too much.
 *
 * AND `publicPage: true` ON EVERY LAYOUT CALL HERE. Without it the console's
 * own chrome arrives - a nav, a language switcher whose cookie lives under
 * /console and cannot reach this page, and a "Sign in" link in the brand slot.
 * A page whose whole argument is "no account, nothing to fill in" with Sign in
 * across the top of it argues with itself, and the brand slot is better spent
 * on the name of the shop the page is about.
 */

import { LISTING_CLAIM_LABEL, LISTING_CLAIM_MEANING, type Bilingual, type ListingClaimState } from '@chivago/core';

import { esc, html, layout, raw } from './console/html.ts';

export interface ClaimPageListing {
  id: string;
  name: string;
  name_th: string | null;
  category: string;
  lat: number;
  lng: number;
  address_line: string | null;
  phone: string | null;
  opening_hours: string | null;
  website: string | null;
  source_attribution: string;
  source_licence: string;
  claim_state: ListingClaimState;
}

const CATEGORY_TH: Record<string, string> = {
  'tourism:hotel': 'โรงแรม',
  'tourism:guest_house': 'เกสต์เฮาส์ / รีสอร์ต',
  'tourism:hostel': 'ที่พักราคาประหยัด',
  'tourism:resort': 'รีสอร์ต',
  'amenity:restaurant': 'ร้านอาหาร',
  'amenity:cafe': 'คาเฟ่',
  'amenity:fast_food': 'ร้านอาหารจานด่วน',
  'shop:convenience': 'ร้านสะดวกซื้อ',
  'shop:ticket': 'ร้านจำหน่ายตั๋ว',
};

const categoryLabel = (category: string): string => CATEGORY_TH[category] ?? category;

/**
 * A phone number shown back to the person it belongs to, shortened.
 *
 * The full number is already on the page it came from, so this is not hiding
 * anything from its owner - it is making the page readable by somebody
 * checking whether we have the right shop, which is the only question the
 * first screen has to answer.
 */
export function firstNumber(phone: string): string {
  return phone.split(';')[0]!.trim();
}

/** What a stranger may type into one of the boxes here. */
const TEXT_MAX = 300;

/** One box of a public form: a string, trimmed and cut, whatever was sent. */
export function shortText(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, TEXT_MAX) : '';
}

export const OWNER_HOLDS_THIS_PAGE: Bilingual = {
  en: 'The owner has confirmed this page, so it cannot be taken down from here.',
  th: 'เจ้าของยืนยันหน้านี้แล้ว จึงนำออกจากตรงนี้ไม่ได้',
  zh: '店主已确认此页面，无法从此处下架。',
};

/** The page itself. Pure: a row in, a string out. */
export function claimPage(args: { listing: ClaimPageListing; sent?: boolean; problem?: Bilingual }): string {
  const { listing, sent, problem } = args;
  const name = listing.name_th ?? listing.name;
  const alsoKnownAs = listing.name_th && listing.name && listing.name_th !== listing.name
    ? listing.name
    : null;
  const phone = listing.phone ? firstNumber(listing.phone) : null;
  const state = listing.claim_state;

  if (sent) {
    return layout(
      { title: name, locale: 'th', hostName: name, signedIn: false, publicPage: true },
      html`
        <main class="claim">
          <h1>รับเรื่องแล้ว</h1>
          <p class="lead">เราจะติดต่อกลับเพื่อยืนยันว่าคุณเป็นเจ้าของ ${esc(name)} จริง</p>
          <p>ระหว่างนี้หน้านี้ยังขึ้นว่า <strong>มีผู้แจ้งว่าเป็นเจ้าของ</strong>
             และยังไม่ได้เปลี่ยนเป็นยืนยันแล้ว เพราะคนที่ยืนยันต้องเป็นคน ไม่ใช่ระบบ</p>
          <hr />
          <h2>Received</h2>
          <p>We will call to confirm that you own ${esc(name)}. Until a person has
             checked, this page still says somebody has claimed it - not that the
             owner has confirmed it.</p>
        </main>`,
    );
  }

  return layout(
    { title: name, locale: 'th', hostName: name, signedIn: false, publicPage: true },
    html`
      <main class="claim">
        ${problem ? html`<p role="alert"><strong>${esc(problem.th)}</strong><br />${esc(problem.en)}</p>` : raw('')}
        <p class="eyebrow">${esc(LISTING_CLAIM_LABEL[state].th)}</p>
        <h1>${esc(name)}</h1>
        ${alsoKnownAs ? html`<p class="alias">${esc(alsoKnownAs)}</p>` : raw('')}

        <dl class="facts">
          <dt>ประเภท</dt><dd>${esc(categoryLabel(listing.category))}</dd>
          ${listing.address_line ? html`<dt>ที่อยู่</dt><dd>${esc(listing.address_line)}</dd>` : raw('')}
          <dt>พิกัด</dt><dd>${esc(listing.lat.toFixed(5))}, ${esc(listing.lng.toFixed(5))}</dd>
          ${phone ? html`<dt>โทร</dt><dd>${esc(phone)}</dd>` : raw('')}
          ${listing.opening_hours ? html`<dt>เวลาเปิด</dt><dd>${esc(listing.opening_hours)}</dd>` : raw('')}
        </dl>

        <section class="honest">
          <p><strong>${esc(LISTING_CLAIM_MEANING[state].th)}</strong></p>
          <p class="small">ข้อมูลข้างบนมาจาก ${esc(listing.source_attribution)}
             (${esc(listing.source_licence)}) เราไม่ได้คัดลอกรูปหรือคำบรรยายของใคร
             และหน้านี้ไม่มีรีวิว ไม่มีคะแนน</p>
        </section>

        ${state === 'claimed'
          ? html`<p class="done">เจ้าของยืนยันหน้านี้แล้ว</p>`
          : state === 'claim_pending'
            ? html`<p class="done">มีผู้แจ้งว่าเป็นเจ้าของแล้ว กำลังรอการยืนยันจากคน</p>`
            : state === 'removed' ? raw('') : html`
              <form method="post" action="/claim/${esc(listing.id)}" class="claim-form">
                <h2>นี่ร้านของคุณใช่ไหม</h2>
                ${phone
                  ? html`
                    <p>กดปุ่มเดียว แล้วเรา<strong>โทรไปที่ ${esc(phone)}</strong>
                       ซึ่งเป็นเบอร์ที่อยู่บนแผนที่สาธารณะอยู่แล้ว
                       <strong>ไม่ต้องกรอกอะไรเลย ไม่ต้องสมัครสมาชิก</strong></p>
                    <input type="hidden" name="contact" value="${esc(phone)}" />`
                  : html`
                    <p>เราไม่มีเบอร์ของร้านนี้ <strong>ขอเบอร์เดียว</strong> ไว้โทรกลับยืนยัน
                       ไม่ต้องกรอกอย่างอื่น ไม่ต้องสมัครสมาชิก</p>
                    <label for="contact">เบอร์โทรที่ติดต่อได้</label>
                    <input id="contact" name="contact" inputmode="tel" required
                           autocomplete="tel" placeholder="08x-xxx-xxxx" />`}
                <label for="note">อยากบอกอะไรเพิ่ม (ไม่บังคับ)</label>
                <input id="note" name="note" placeholder="เช่น ขอแก้ชื่อร้าน หรือพิกัดคลาดเคลื่อน" />
                <button type="submit">นี่ร้านของฉัน</button>
              </form>

              <form method="post" action="/claim/${esc(listing.id)}/remove" class="remove-form">
                <h2>ไม่อยากให้มีหน้านี้</h2>
                <p>บอกได้เลย <strong>ไม่ต้องให้เหตุผล และเราไม่ถามกลับ</strong>
                   เรานำออกภายใน 24 ชั่วโมง</p>
                <input name="reason" placeholder="เหตุผล (ไม่บังคับ)" />
                <button type="submit" class="quiet">นำหน้านี้ออก</button>
              </form>`}

        <hr />
        <h2>${esc(LISTING_CLAIM_LABEL[state].en)}</h2>
        <p>${esc(LISTING_CLAIM_MEANING[state].en)} Facts from
           ${esc(listing.source_attribution)} (${esc(listing.source_licence)}).
           No photograph, description, review or rating is taken from anyone.</p>
        ${state === 'unclaimed'
          ? html`<p>If this is your business, press the button above. ${phone
              ? 'We will call the number already published on the map - nothing to fill in.'
              : 'We need one phone number to call you back on.'}
             You can also ask us to take the page down, with no reason and no questions.</p>`
          : raw('')}
      </main>`,
  );
}
