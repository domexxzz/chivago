/**
 * The cost page: what a body's beach-reward money did. CHV-35.
 *
 * The ticket exists because *หน่วยงานรัฐคิดความคุ้มทุนจากภาษีท่องเที่ยวได้* - a
 * municipality paying for this out of tourism tax has to answer its own
 * finance people. So the layout is an auditor's, the way `esg.ts` is: the
 * PERIOD first, because every figure below is meaningless without it, then
 * the money, then the weight, and then - with equal weight and not in a
 * footnote - the four things this report will not claim.
 *
 * THE RATIO IS PRINTED LAST AND LABELLED. Spend over weight is the number a
 * reader will quote, and on its own it reads as the programme's efficiency.
 * It is not: the island's own crews clear most piles with no reward involved.
 * It sits under the refusals rather than above them for that reason.
 */

import {
  debrisValueHeadline, type DebrisValueReport, type FundingBasis, type FundingBody,
} from '@chivago/core';
import { esc, html, layout, type Raw } from './html.ts';
import type { Locale } from './i18n.ts';

interface Chrome {
  locale: Locale;
  hostName: string;
  reviewer: string | null;
  canModerate: boolean;
}

const baht = (n: number): string => `${Math.round(n).toLocaleString('en-US')} THB`;

function figure(value: string, label: string, thai: string, tone: 'lead' | 'plain' = 'plain'): Raw {
  return html`
    <div class="figure ${tone === 'lead' ? 'figure--lead' : ''}">
      <div class="figure__value">${value}</div>
      <div class="figure__label">${label}</div>
      <div class="figure__label figure__label--th">${thai}</div>
    </div>`;
}

const BASIS: Record<FundingBasis, { en: string; th: string }> = {
  declared: { en: 'Declared, not signed', th: 'แจ้งไว้ ยังไม่มีหนังสือ' },
  signed: { en: 'Signed', th: 'มีหนังสือรับรอง' },
};

function fundForm(area: string, bodies: FundingBody[], csrf: string, locale: Locale): Raw {
  const th = locale === 'th';
  return html`
    <section class="panel">
      <h2>${th ? 'บันทึกงบประมาณ' : 'Record the budget'}</h2>
      <form method="post" action="/console/debris/value/fund" class="row">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <input type="hidden" name="area" value="${esc(area)}">
        <label>${th ? 'หน่วยงาน' : 'Body'}
          <select name="orgId" required>
            ${bodies.map((b) => html`<option value="${esc(b.id)}">${esc(b.name[locale] ?? b.name.en)}</option>`)}
          </select>
        </label>
        <label>${th ? 'งบ (บาท)' : 'Budget (THB)'}
          <input type="number" name="fundedTHB" min="0" step="1" required>
        </label>
        <label>${th ? 'สถานะของเงิน' : 'Basis'}
          <select name="basis">
            <option value="declared">${esc(BASIS.declared[th ? 'th' : 'en'])}</option>
            <option value="signed">${esc(BASIS.signed[th ? 'th' : 'en'])}</option>
          </select>
        </label>
        <button type="submit">${th ? 'บันทึก' : 'Save'}</button>
      </form>
      <p class="note">
        A budget is what the body says it has put up, recorded by whoever typed it.
        Declared money and signed money are not the same money, and the report says which.
        <span lang="th">งบคือจำนวนที่หน่วยงานแจ้งไว้ โดยมีชื่อคนบันทึก เงินที่แจ้งกับเงินที่มีหนังสือไม่ใช่เงินก้อนเดียวกัน และรายงานจะบอกว่าเป็นแบบไหน</span>
      </p>
    </section>`;
}

export function debrisValuePage(v: Chrome & {
  area: string;
  report: DebrisValueReport | null;
  bodies: FundingBody[];
  /** Every body on the books, for the funding form - not only those funding here. */
  fundable: FundingBody[];
  csrf: string;
  problem?: string;
}): string {
  const th = v.locale === 'th';
  const chrome = (body: Raw) => layout({
    title: th ? 'ความคุ้มทุน' : 'Reward spending', locale: v.locale, hostName: v.hostName,
    reviewer: v.reviewer, signedIn: true, activeNav: 'debris', canModerate: v.canModerate,
    debrisDesk: true, path: '/console/debris/value',
  }, body);

  const problem = v.problem
    ? html`<p class="problem" role="alert">${esc(v.problem)}</p>`
    : html``;

  if (!v.report) {
    /*
      No report rather than a page of zeroes. A body that never put money into
      this island showing 0 THB and 0 kg reads as a programme that achieved
      nothing, which is a different statement from "nobody has funded one".
    */
    return chrome(html`
      <h1>${th ? 'ความคุ้มทุนของรางวัล' : 'Reward spending'}</h1>
      ${problem}
      <p class="lede">
        ${th ? 'ยังไม่มีหน่วยงานใดบันทึกงบรางวัลของเกาะนี้' : 'No body has recorded a reward budget for this island yet.'}
      </p>
      <section class="panel">
        <p class="note">
          A report needs a funder and a period. Until a body records what it has put up there
          is nothing to report against, and this page will not invent a budget to compare with.
          <span lang="th">รายงานต้องมีผู้ให้งบและช่วงเวลา ถ้ายังไม่มีหน่วยงานบันทึกงบไว้ ก็ไม่มีอะไรให้เทียบ และหน้านี้จะไม่สมมติงบขึ้นมาเอง</span>
        </p>
      </section>
      ${fundForm(v.area, v.fundable, v.csrf, v.locale)}
      <p><a href="/console/debris">${th ? '← กลับไปหน้าคิว' : '← Back to the queue'}</a></p>`);
  }

  const r = v.report;
  const said = debrisValueHeadline(r);
  const ratio = r.bahtPerKgRecorded;

  return chrome(html`
    <h1>${esc(r.body.name[v.locale] ?? r.body.name.en)}</h1>

    ${v.bodies.length > 1
      ? html`<p class="row">${v.bodies.map((b) => (b.id === r.body.id
        ? html`<strong>${esc(b.name[v.locale] ?? b.name.en)}</strong>`
        : html`<a href="/console/debris/value?org=${esc(b.id)}">${esc(b.name[v.locale] ?? b.name.en)}</a>`))}</p>`
      : html``}

    ${problem}

    <!--
      The dates lead. A figure with no period on it is not a reportable
      figure, and one quoted on its own is how a budget argument goes wrong.
    -->
    <p class="lede"><strong>${esc(r.period.from)} → ${esc(r.period.to)}</strong></p>
    <p class="lede">${esc(th ? said.th : said.en)}</p>
    <p class="note">${esc(BASIS[r.basis][th ? 'th' : 'en'])}</p>

    <section class="panel">
      <h2>${th ? 'เงิน' : 'The money'}</h2>
      <div class="figures">
        ${figure(baht(r.fundedTHB), 'Budget recorded', 'งบที่บันทึกไว้')}
        ${figure(
          `${r.spendIsFloor ? '≥ ' : ''}${baht(r.spend.pricedTHB)}`,
          'Rewards issued', 'รางวัลที่ออกไป', 'lead',
        )}
        ${figure(String(r.spend.issued), 'Vouchers', 'จำนวนคูปอง')}
        ${r.overspentTHB > 0
          ? figure(baht(r.overspentTHB), 'Past the budget', 'เกินงบ')
          : figure(baht(r.leftTHB), 'Budget left', 'งบที่เหลือ')}
      </div>
      ${r.spend.unpriced > 0
        ? html`<p class="note">
            ${r.spend.unpriced === 1
              ? html`One of the rewards issued has no price recorded against it,`
              : html`${esc(String(r.spend.unpriced))} of the rewards issued have no price recorded against them,`}
            so every baht figure on this page is a floor and not a total. They are counted as
            unpriced rather than as zero: a missing price is a gap in the data, not a reward worth nothing.
            <span lang="th">มีรางวัล ${esc(String(r.spend.unpriced))} ใบที่ไม่ได้บันทึกราคาไว้ ตัวเลขเงินทุกตัวในหน้านี้จึงเป็นอย่างน้อย ไม่ใช่ยอดจริง นับเป็นไม่มีราคา ไม่ใช่ศูนย์ เพราะราคาที่หายไปคือข้อมูลที่ขาด ไม่ใช่รางวัลที่ไม่มีมูลค่า</span>
          </p>`
        : html``}
    </section>

    <section class="panel">
      <h2>${th ? 'ขยะที่เกาะบันทึกได้' : 'What the island recorded'}</h2>
      <div class="figures">
        ${figure(`${r.collected.kg.toLocaleString('en-US')} kg`, 'Collected and weighed', 'เก็บและชั่งแล้ว', 'lead')}
        ${figure(String(r.collected.cases), 'Cases closed', 'เคสที่ปิดแล้ว')}
      </div>
      <p class="note">
        Every pile the island weighed in this period, by whoever cleared it - the municipality's
        own crews included. It is not the rubbish these rewards paid for.
        <span lang="th">ทุกกองที่เกาะชั่งในช่วงนี้ ไม่ว่าใครเก็บ รวมทีมของเทศบาลเอง ไม่ใช่ขยะที่รางวัลก้อนนี้จ่ายให้เก็บ</span>
      </p>
    </section>

    <!--
      The refusals come BEFORE the ratio, on purpose. A reader who meets the
      ratio first has already formed the conclusion the refusals exist to
      prevent.
    -->
    <section class="panel">
      <h2>${th ? 'สิ่งที่รายงานนี้ไม่ได้บอก' : 'What this report does not claim'}</h2>
      <ul>
        ${r.notClaimed.map((n) => html`<li>${esc(th ? n.th : n.en)}</li>`)}
      </ul>
    </section>

    <section class="panel">
      <h2>${th ? 'อัตราต่อกิโลกรัม' : 'Per kilogram'}</h2>
      ${ratio === null
        ? html`<p class="note">
            Nothing was weighed in this period, so there is no figure here.
            <span lang="th">ช่วงนี้ยังไม่มีการชั่ง จึงไม่มีตัวเลขนี้</span>
          </p>`
        : html`
          <div class="figures">
            ${figure(`${r.spendIsFloor ? '≥ ' : ''}${ratio.toLocaleString('en-US')} THB/kg`,
              'Reward baht per kilogram recorded', 'บาทรางวัลต่อกิโลกรัมที่บันทึกได้')}
          </div>
          <p class="note">
            A budget ratio: this body's reward spending divided by everything the island weighed in
            the same period. Not the cost of clearing a kilogram, and not a price for rubbish.
            <span lang="th">เป็นอัตราทางงบประมาณ คือเงินรางวัลของหน่วยงานนี้หารด้วยขยะทั้งหมดที่เกาะชั่งในช่วงเดียวกัน ไม่ใช่ต้นทุนการเก็บต่อกิโลกรัม และไม่ใช่ราคาขยะ</span>
          </p>`}
    </section>

    ${fundForm(v.area, v.fundable, v.csrf, v.locale)}
    <p><a href="/console/debris">${th ? '← กลับไปหน้าคิว' : '← Back to the queue'}</a></p>`);
}
