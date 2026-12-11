/**
 * Where somebody who buys scrap says so, and where somebody decides. CHV-33.
 *
 * TWO AUDIENCES, TWO PAGES, ONE FILE, exactly as `applications.ts` next door:
 * the form is read by a merchant who has never heard of this app, the queue
 * by a moderator who sees it daily, and they live together because the
 * wording has to match - what the form promises is what the queue has to
 * make easy to do.
 *
 * WHAT THIS IS NOT, AND THE PAGES SAY SO OUT LOUD:
 *
 *   NOT A SALE. `BUYER_IS_NOT_A_SALE` is printed on both pages. Nothing here
 *   weighs anything, handles the material or moves money - the same rule the
 *   boat pages keep about fares.
 *
 *   NOT AN ACCOUNT. Approving a buyer mints no console key, because there is
 *   nothing in this console for a glass merchant to do. The queue therefore
 *   has no id field beside Approve, which is the visible difference from the
 *   operator queue and is explained on the page rather than left to surprise
 *   the moderator.
 *
 *   NOT A RATE CARD. Every price carries the day it was said, and anything
 *   past `QUOTE_FRESH_DAYS` is shown as old. See `sayQuote` in core: the
 *   sentence is composed there, not here, so the form, this queue and the
 *   debris desk cannot drift into describing the same number three ways.
 *
 * BOTH LANGUAGES, TOGETHER, on the public half. The console picks one
 * (i18n.ts) because its users are known staff; the merchant who followed a
 * link is not, and asking them to find a language switcher before they can
 * read the first field is asking too much. Thai first.
 */

import {
  BUYER_IS_NOT_A_SALE, BUYER_QUOTE_IS_DATED, DEBRIS_KINDS, DEBRIS_KIND_LABEL,
  islandDateKey, sayQuote,
  type DebrisKind, type Localised,
} from '@chivago/core';
import type { ScrapBuyer } from '../scrap-buyer-service.ts';
import { esc, html, layout, type Raw } from './html.ts';
import type { Locale } from './i18n.ts';

/* Borrowed shapes, not borrowed classes: see the note in applications.ts. */
const BOX = 'border:2px solid var(--color-text);padding:16px 18px;margin:24px 0';
const BOX_LOUD = 'border:3px solid var(--color-accent);padding:16px 18px;margin:24px 0';
const LEDE = 'font-size:16px;line-height:1.6;max-width:62ch';

const both = (copy: Localised): Raw => html`<span lang="th">${copy.th}</span>
  <span class="muted" lang="en">${copy.en}</span>`;

const field = (args: {
  name: string;
  label: Localised;
  value?: string | null;
  type?: string;
  required?: boolean;
  hint?: Localised;
  maxLength: number;
}): Raw => html`
  <div class="field" style="margin-top:16px">
    <label for="${esc(args.name)}">${both(args.label)}${args.required ? ' *' : ''}</label>
    <input class="input" type="${esc(args.type ?? 'text')}" id="${esc(args.name)}"
           name="${esc(args.name)}" value="${esc(args.value ?? '')}"
           maxlength="${args.maxLength}" ${args.required ? html`required` : ''}
           style="width:100%">
    ${args.hint ? html`<p class="muted" style="margin:6px 0 0">${both(args.hint)}</p>` : ''}
  </div>`;

/**
 * One material, a price box and nothing else.
 *
 * THE PRICE BOX IS NOT REQUIRED, and the hint says what leaving it blank
 * means. A merchant who will not quote over the phone is a merchant worth
 * having the number of, and a form that forced a figure would get a made-up
 * one - which is worse than none, because nobody could tell afterwards.
 */
const materialRow = (kind: DebrisKind, values: Record<string, string>): Raw => {
  const label = DEBRIS_KIND_LABEL[kind];
  const checked = values[`buys_${kind}`] === 'on';
  return html`
    <div style="display:flex;gap:12px;align-items:center;margin-top:10px;flex-wrap:wrap">
      <label style="min-width:200px">
        <input type="checkbox" name="buys_${esc(kind)}" ${checked ? html`checked` : ''}>
        <span lang="th">${label.th}</span> <span class="muted" lang="en">${label.en}</span>
      </label>
      <input class="input" type="number" step="0.01" min="0" dir="ltr"
             name="price_${esc(kind)}" value="${esc(values[`price_${kind}`] ?? '')}"
             placeholder="บาท/กก. · baht per kg" style="width:180px">
    </div>`;
};

/**
 * The form.
 *
 * `values` is what they typed, handed back on a refusal: a public form that
 * clears itself when one field is wrong is a form somebody fills in twice
 * and then gives up on.
 */
export function applyBuyerPage(args: {
  locale: Locale;
  problems?: readonly Localised[];
  values?: Record<string, string>;
  today?: string;
}): string {
  const v = args.values ?? {};
  const problems = args.problems ?? [];
  const today = args.today ?? islandDateKey(new Date());

  const body = html`
    <h1>ลงทะเบียนผู้รับซื้อของเก่า · Buy what the island clears</h1>
    <p style="${LEDE}">
      <span lang="th">ถ้าคุณรับซื้อแก้ว พลาสติก หรือของอื่นที่เก็บได้จากชายหาด
      กรอกไว้ที่นี่ ทีมที่เก็บขยะจะได้รู้ว่าโทรหาใคร</span>
      <span class="muted" lang="en">If you buy glass, plastic or anything else that comes off
      these beaches, leave your details. The crews clearing it will know who to call.</span>
    </p>

    <!--
      Said before the fields, not after the button. Somebody who thinks they
      are signing up to be paid by this app should find out while they can
      still stop reading.
    -->
    <section style="${BOX}">
      <p style="margin:0">${both(BUYER_IS_NOT_A_SALE)}</p>
    </section>

    ${
      problems.length > 0
        ? html`<div style="${BOX_LOUD}">
            <p style="margin:0 0 8px"><strong><span lang="th">ยังส่งไม่ได้</span>
              <span lang="en">Not sent yet</span></strong></p>
            <ul style="margin:0;padding-left:20px">
              ${problems.map((p) => html`<li>${both(p)}</li>`)}
            </ul>
          </div>`
        : ''
    }

    <form method="post" action="/console/apply-buyer" style="max-width:560px;margin-top:24px">
      ${field({
        name: 'businessName', maxLength: 120, required: true,
        label: { th: 'ชื่อร้าน / ชื่อธุรกิจ', en: 'Business name' },
        value: v.businessName,
        hint: {
          th: 'เขียนตามที่คุณใช้จริง ภาษาไทยหรืออังกฤษก็ได้',
          en: 'However you write it yourself. Thai or English.',
        },
      })}

      ${field({
        name: 'whereLabel', maxLength: 120, required: true,
        label: { th: 'รับของที่ไหน', en: 'Where you take it' },
        value: v.whereLabel,
        hint: { th: 'เช่น ศรีราชา, ท่าเรือเกาะลอย', en: 'For example: Si Racha, Ko Loi pier.' },
      })}

      ${field({
        name: 'contactName', maxLength: 120, required: true,
        label: { th: 'ชื่อผู้ติดต่อ', en: 'Who we should ask for' },
        value: v.contactName,
      })}

      ${field({
        name: 'contactPhone', maxLength: 40, required: true, type: 'tel',
        label: { th: 'เบอร์โทร', en: 'Phone' },
        value: v.contactPhone,
      })}

      ${field({
        name: 'contactEmail', maxLength: 160, type: 'email',
        label: { th: 'อีเมล (ถ้ามี)', en: 'Email, if you have one' },
        value: v.contactEmail,
      })}

      <div class="field" style="margin-top:24px">
        <p style="margin:0 0 4px"><strong>${both({
          th: 'รับซื้ออะไรบ้าง และราคาเท่าไร', en: 'What you buy, and what you pay',
        })}</strong></p>
        <p class="muted" style="margin:0 0 4px">${both({
          th: 'ติ๊กสิ่งที่รับซื้อ ช่องราคาจะเว้นว่างก็ได้ ถ้าไม่สะดวกบอกราคาทางโทรศัพท์',
          en: 'Tick what you buy. Leave the price blank if you would rather not quote over the phone.',
        })}</p>
        <p class="muted" style="margin:0 0 8px">${both(BUYER_QUOTE_IS_DATED)}</p>
        ${DEBRIS_KINDS.map((kind) => materialRow(kind, v))}
      </div>

      <!--
        The date every price on this form is stated on, in one field.

        One date for the whole form rather than one per material, because
        somebody filling this in is quoting a day's prices in a single sitting
        - and six date boxes is how a form gets abandoned. Prefilled with
        today, and editable, because this is often typed in by whoever made
        the phone call rather than by the merchant.
      -->
      <div class="field" style="margin-top:16px">
        <label for="statedOn">${both({ th: 'ราคาวันที่', en: 'Prices as of' })} *</label>
        <input class="input" type="date" id="statedOn" name="statedOn" required dir="ltr"
               value="${esc(v.statedOn ?? today)}" style="width:200px">
      </div>

      <div class="field" style="margin-top:16px">
        <label for="note">${both({ th: 'อยากบอกอะไรเพิ่ม', en: 'Anything else' })}</label>
        <textarea id="note" name="note" maxlength="600">${esc(v.note ?? '')}</textarea>
      </div>

      <button class="btn btn-primary btn-block" type="submit" style="margin-top:20px">
        <span lang="th">ส่งแบบฟอร์ม</span> · <span lang="en">Send</span>
      </button>
    </form>
  `;

  return layout(
    {
      title: 'ลงทะเบียนผู้รับซื้อของเก่า · Buy what the island clears',
      locale: args.locale,
      hostName: 'ลงทะเบียนผู้รับซื้อของเก่า',
      publicPage: true,
    },
    body,
  );
}

/** What they see after sending. No account, no key — a reference and a wait. */
export function applyBuyerSentPage(args: { locale: Locale; id: string }): string {
  return layout(
    {
      title: 'ส่งแล้ว · Sent',
      locale: args.locale,
      hostName: 'ส่งแล้ว · Sent',
      publicPage: true,
    },
    html`
      <h1><span lang="th">ได้รับแบบฟอร์มแล้ว</span> <span lang="en">· We have it</span></h1>
      <p style="${LEDE}">
        <span lang="th">จะมีคนโทรติดต่อคุณ ยังไม่มีอะไรของคุณขึ้นในแอป และไม่มีบัญชีผู้ใช้
        สำหรับผู้รับซื้อ — ที่คุณให้ไว้คือเบอร์ที่ทีมเก็บขยะจะโทรหา</span>
        <span class="muted" lang="en">Somebody will call you. Nothing of yours appears in the
        app, and there is no account for a buyer — what you have left is a number the clearing
        crews can ring.</span>
      </p>
      <p>
        <span lang="th">เลขอ้างอิง</span> <span class="muted" lang="en">Reference</span><br>
        <code dir="ltr">${esc(args.id)}</code>
      </p>
      <p class="muted">
        <span lang="th">เก็บไว้อ้างอิงเวลาโทรคุย — เลขนี้ไม่ใช่รหัสเข้าใช้งาน</span>
        <span lang="en">Keep it for the call. It is not an access key and opens nothing.</span>
      </p>
    `,
  );
}

/* ------------------------------------------------------- the moderator's -- */

const STATE_LABEL: Record<ScrapBuyer['state'], Localised> = {
  pending: { en: 'Waiting', th: 'รอพิจารณา', zh: '等待中' },
  approved: { en: 'Approved', th: 'อนุมัติแล้ว', zh: '已通过' },
  rejected: { en: 'Not taken up', th: 'ไม่รับ', zh: '未予受理' },
};

const detail = (label: Localised, value: string): Raw => html`
  <div style="margin-top:6px">${both(label)}: <strong>${esc(value)}</strong></div>`;

/**
 * What this buyer said, one line a material.
 *
 * THE SENTENCES COME FROM CORE. `sayQuote` already knows how to say a price
 * that is current, one that is months old and one that was never given, and
 * it says them the same way here as it will wherever the debris desk shows
 * them. A table of bare numbers rendered in this file would be the console
 * quietly disagreeing with the rest of the product about what a figure means.
 */
/*
  THE MATERIAL IS THE LABEL, NOT PART OF THE SENTENCE. This list runs over
  every material one buyer named, so each line has to say which - but the
  business name is the `<h3>` directly above it, and `sayQuote` used to carry
  it, so the name came out twice two lines apart. The label is markup here and
  the sentence says only what the quote can.
*/
const quoteLines = (buyer: ScrapBuyer, today: string): Raw => html`
  <ul style="margin:12px 0 0;padding-left:20px">
    ${buyer.quotes.map((quote) => html`<li>
      <strong>${esc(DEBRIS_KIND_LABEL[quote.kind].th)}</strong> — ${esc(sayQuote(quote, today).th)}
      <span class="muted">${esc(DEBRIS_KIND_LABEL[quote.kind].en)} — ${esc(sayQuote(quote, today).en)}</span>
    </li>`)}
  </ul>`;

/**
 * One waiting application, with the two decisions beside it.
 *
 * NO ID FIELD BESIDE APPROVE, unlike the operator queue. Approving mints no
 * account, so there is nothing to name - and the note under the buttons says
 * so, because a moderator who works both queues will look for the box.
 */
function pendingRow(buyer: ScrapBuyer, csrf: string, today: string): Raw {
  return html`
    <section style="${BOX}">
      <h3 style="margin:0">${esc(buyer.businessName)}</h3>
      <p class="muted" style="margin:4px 0 12px">
        ${esc(buyer.whereLabel)} — ${esc(buyer.submittedAt.slice(0, 10))}
      </p>

      ${detail({ th: 'ผู้ติดต่อ', en: 'Contact' }, buyer.contactName)}
      ${detail({ th: 'โทร', en: 'Phone' }, buyer.contactPhone)}
      ${buyer.contactEmail ? detail({ th: 'อีเมล', en: 'Email' }, buyer.contactEmail) : ''}
      ${quoteLines(buyer, today)}
      ${buyer.note ? html`<p style="margin-top:12px">${esc(buyer.note)}</p>` : ''}

      <p class="muted" style="margin-top:16px">
        <span lang="th">ก่อนกดอนุมัติ: โทรคุยแล้วว่ารับซื้อจริง และรับที่ไหน
        การอนุมัติไม่ได้เปิดบัญชีให้ใคร เป็นการบอกว่าเบอร์นี้โทรได้</span>
        <span lang="en">Before approving: you have rung them, and they do buy this and say
        where. Approving opens no account — it says this number may be called.</span>
      </p>

      <div class="actions">
        <form method="post" action="/console/scrap-buyers/${esc(buyer.id)}/approve">
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <button type="submit"><span lang="th">อนุมัติ</span> · Approve</button>
        </form>
        <form method="post" action="/console/scrap-buyers/${esc(buyer.id)}/reject">
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <input name="reason" type="text" required placeholder="เหตุผล · reason" style="width:220px">
          <button type="submit" class="danger"><span lang="th">ไม่รับ</span> · Decline</button>
        </form>
      </div>
    </section>`;
}

export function scrapBuyersPage(args: {
  locale: Locale;
  hostName: string;
  reviewer: string | null;
  csrf: string;
  pending: ScrapBuyer[];
  decided: ScrapBuyer[];
  today?: string;
  error?: string | null;
}): string {
  const today = args.today ?? islandDateKey(new Date());
  const body = html`
    <h1>ผู้รับซื้อของเก่า · Who buys what we clear</h1>
    <p style="${LEDE}">
      <span lang="th">แบบฟอร์มจาก /console/apply-buyer ทุกช่องเป็นสิ่งที่ผู้สมัครกรอกเอง
      ยังไม่มีใครตรวจ</span>
      <span class="muted" lang="en">From the form at /console/apply-buyer. Every field is typed
      by the applicant and checked by nobody.</span>
    </p>

    <section style="${BOX}">
      <p style="margin:0">${both(BUYER_IS_NOT_A_SALE)}</p>
    </section>

    ${args.error ? html`<p style="${BOX_LOUD}">${esc(args.error)}</p>` : ''}

    ${
      args.pending.length === 0
        ? html`<p class="empty muted">
            <span lang="th">ไม่มีใบสมัครรอพิจารณา</span>
            <span lang="en">Nothing waiting.</span>
          </p>`
        : args.pending.map((buyer) => pendingRow(buyer, args.csrf, today))
    }

    ${
      args.decided.length > 0
        ? html`
          <h2 style="margin-top:40px"><span lang="th">ตัดสินแล้ว</span> <span lang="en">Decided</span></h2>
          <table>
            <tbody>
              ${args.decided.map((buyer) => html`
                <tr>
                  <td>${esc(buyer.businessName)}</td>
                  <td>${STATE_LABEL[buyer.state].th} · ${STATE_LABEL[buyer.state].en}</td>
                  <td class="muted">${esc(buyer.decidedAt?.slice(0, 10) ?? '')}</td>
                  <td class="muted">${esc(buyer.decidedBy ?? '')}</td>
                  <td class="muted">${esc(buyer.quotes.map((q) => DEBRIS_KIND_LABEL[q.kind].th).join(', '))}</td>
                  <td class="muted">${esc(buyer.reason ?? '')}</td>
                </tr>`)}
            </tbody>
          </table>`
        : ''
    }
  `;

  return layout(
    {
      title: 'ผู้รับซื้อของเก่า · Scrap buyers',
      locale: args.locale,
      hostName: args.hostName,
      reviewer: args.reviewer,
      signedIn: true,
      canModerate: true,
      activeNav: 'scrapBuyers',
      path: '/console/scrap-buyers',
    },
    body,
  );
}
