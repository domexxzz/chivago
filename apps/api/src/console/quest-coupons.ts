/**
 * Where the team ties a quest to a reward a shop agreed to give, and reads
 * what came of it.
 *
 * Moderators only. A shop never sees this page: it sees its own quests and its
 * own counts in the app, and stops a coupon by hiding the reward.
 *
 * THE MONTH TABLE IS THE POINT. Whether a shop is worth charging in a month is
 * decided on coupons that shop itself marked used, so that is the figure given
 * its own table and not a line in somebody's spreadsheet.
 */
import { QUEST_COUPON_DAYS, QUEST_COUPON_LIMIT, type Bilingual, type Sponsor } from '@chivago/core';

import type { OfferableReward, QuestCouponLine, QuestCouponReport } from '../quest-coupon-service.ts';
import { html, layout, type Raw } from './html.ts';
import type { Locale } from './i18n.ts';

const BOX = 'border:2px solid var(--color-text);padding:16px 18px;margin:24px 0';
const BOX_LOUD = 'border:3px solid var(--color-accent);padding:16px 18px;margin:24px 0';

export interface QuestCouponForm {
  questId: string; offerId: string; expiresDays: string; limit: string; fundedByOrg: string;
}
export const EMPTY_COUPON_FORM: QuestCouponForm = {
  questId: '', offerId: '', expiresDays: String(QUEST_COUPON_DAYS.usual), limit: '', fundedByOrg: '',
};

const baht = (value: number | null): string => (value === null ? '' : ` · ฿${value}`);

export function questCouponsPage(args: {
  locale: Locale;
  hostName: string;
  reviewer: string | null;
  csrf: string;
  quests: { id: string; name: Bilingual }[];
  rewards: OfferableReward[];
  funders: Sponsor[];
  report: QuestCouponReport;
  form?: QuestCouponForm;
  problem?: Bilingual | null;
}): string {
  // Chinese reads the English here, as on the other pages only the team opens.
  const say = (th: string, en: string): string => (args.locale === 'th' ? th : en);
  const named = (name: Bilingual): string => say(name.th, name.en);
  const form = args.form ?? EMPTY_COUPON_FORM;
  const funderName = new Map(args.funders.map((f) => [f.id, named(f.name)] as const));

  const select = (name: keyof QuestCouponForm, label: string, first: string, options: { id: string; text: string }[], required: boolean): Raw => html`
    <div class="field" style="margin-top:14px">
      <label for="${name}">${label}${required ? ' *' : ''}</label>
      <select class="input" id="${name}" name="${name}" ${required ? html`required` : ''} style="width:100%">
        <option value="">${first}</option>
        ${options.map((o) => html`<option value="${o.id}" ${form[name] === o.id ? html`selected` : ''}>${o.text}</option>`)}
      </select>
    </div>`;
  const count = (name: keyof QuestCouponForm, label: string, bounds: { min: number; max: number }): Raw => html`
    <div class="field" style="margin-top:14px">
      <label for="${name}">${label} *</label>
      <input class="input" type="number" id="${name}" name="${name}" value="${form[name]}"
             min="${bounds.min}" max="${bounds.max}" step="1" required style="width:180px">
    </div>`;

  const status = (line: QuestCouponLine): string => {
    if (line.giving) return say('กำลังแจก', 'Giving');
    if (!line.current) return say('หยุดแล้ว', 'Stopped');
    return line.limit !== null && line.given >= line.limit
      ? say('แจกครบแล้ว', 'Limit reached')
      : say('แจกไม่ได้ตอนนี้: ร้านซ่อนของรางวัลหรือปิดหน้าร้านอยู่', 'Not giving: the shop hid the reward or is offline');
  };
  const settingRow = (line: QuestCouponLine): Raw => html`
    <tr>
      <td><strong>${named(line.questName)}</strong></td>
      <td>${line.shopName}<br><span class="muted">${line.rewardName}${baht(line.valueTHB)}</span></td>
      <td>${line.issued}${line.limit === null ? '' : ` / ${line.limit}`}${line.given > line.issued ? html`<br><span class="muted">${say(
        `หักจากจำนวนที่ตกลงแล้ว ${line.given} ใบ รวมใบของเจ้าของร้านและบัญชีที่ลบไปแล้ว`,
        `${line.given} off the limit, with the owner’s own and deleted accounts’`)}</span>` : ''}</td>
      <td>${line.used}</td>
      <td>${line.fundedByOrg === null ? say('ร้านออกเอง', 'The shop') : funderName.get(line.fundedByOrg) ?? line.fundedByOrg}</td>
      <td>${status(line)}${line.setBy ? html`<br><span class="muted">${line.setBy} · ${line.setAt?.slice(0, 10) ?? ''}</span>` : ''}</td>
      <td>${line.current ? html`
        <form method="post" action="/console/quest-coupons/${encodeURIComponent(line.questId)}/stop">
          <input type="hidden" name="csrf" value="${args.csrf}">
          <button type="submit" class="danger">${say('หยุดแจก', 'Stop')}</button>
        </form>` : ''}</td>
    </tr>`;

  const body = html`
    <style>.coupons td, .coupons th { padding:8px 18px 8px 0; text-align:left; vertical-align:top; } h2 { margin-top:28px; }</style>
    <h1>${say('คูปองภารกิจ', 'Quest coupons')}</h1>
    <p>${say(
      'เลือกว่าภารกิจไหนแจกของรางวัลของร้านไหน คูปองออกให้เมื่อผู้รับรองอนุมัติงานแล้วเท่านั้น คนละ 1 ใบต่อภารกิจ และมีแต่ร้านที่กดใช้ได้',
      'Choose which quest gives which shop’s reward. A coupon is given only after a host approves the work, one per person per quest, and only the shop can mark it used.')}</p>

    ${args.problem ? html`<p style="${BOX_LOUD}" role="alert">${named(args.problem)}</p>` : ''}

    <section style="${BOX}">
      <h2 style="margin:0">${say('ผูกภารกิจกับร้าน', 'Tie a quest to a shop')}</h2>
      ${args.rewards.length === 0 ? html`<p>${say(
        'ยังไม่มีร้านไหนเปิดของรางวัล ให้ร้านเพิ่มของรางวัลในแอปก่อน ที่หน้าแก้ไขร้านค้า',
        'No shop is showing a reward yet. The shop adds one in the app first, on its Edit business page.')}</p>` : html`
      <form method="post" action="/console/quest-coupons" style="max-width:560px">
        <input type="hidden" name="csrf" value="${args.csrf}">
        ${select('questId', say('ภารกิจ', 'Quest'), say('เลือกภารกิจ', 'Choose a quest'),
          args.quests.map((q) => ({ id: q.id, text: named(q.name) })), true)}
        ${select('offerId', say('ของรางวัลของร้าน', 'The shop’s reward'), say('เลือกของรางวัล', 'Choose a reward'),
          args.rewards.map((r) => ({ id: r.id, text: `${r.shopName} — ${r.name}${baht(r.valueTHB)}` })), true)}
        ${count('limit', say('แจกได้ทั้งหมดกี่ใบ', 'How many in all'), QUEST_COUPON_LIMIT)}
        ${count('expiresDays', say('คูปองใช้ได้กี่วัน', 'Days a coupon lasts'), QUEST_COUPON_DAYS)}
        ${select('fundedByOrg', say('ใครออกค่าคูปอง', 'Who pays for it'), say('ร้านออกเอง', 'The shop itself'),
          args.funders.map((f) => ({ id: f.id, text: named(f.name) })), false)}
        <p style="margin-top:16px"><label>
          <input type="checkbox" name="shopAgreed" value="yes" required>
          ${say('ถามร้านแล้ว ร้านตกลงแจกของนี้ตามจำนวนข้างบน', 'The shop was asked, and agreed to give this many')}
        </label></p>
        <p class="muted">${say('ถ้าภารกิจนี้ผูกอยู่แล้ว การบันทึกจะเปลี่ยนเป็นค่าใหม่', 'If the quest is already tied, saving replaces what it gives.')}</p>
        <p class="muted">${say(
          'ของที่ผูกแล้วจะแลกด้วยแต้มทริปไม่ได้อีก แม้หยุดแจกแล้ว จึงไม่มีใครใช้แต้มมาแลกเกินจำนวนข้างบน ถ้าร้านอยากให้แลกแต้มด้วย ให้ร้านเพิ่มของรางวัลอีกรายการ',
          'Once tied, this reward can no longer be bought with Trip Points, even after you stop, so points cannot take more than the number above. A shop that wants to sell it for points too adds a second reward.')}</p>
        <button type="submit" class="btn btn-primary">${say('บันทึกและเริ่มแจก', 'Save and start giving')}</button>
      </form>`}
    </section>

    <h2>${say('ที่ตั้งไว้ และผลที่ได้', 'What is set, and what came of it')}</h2>
    ${args.report.settings.length === 0 ? html`<p class="empty muted">${say('ยังไม่ได้ผูกภารกิจไหน', 'Nothing is tied yet.')}</p>` : html`
    <div style="overflow-x:auto"><table class="coupons">
      <thead><tr>
        <th>${say('ภารกิจ', 'Quest')}</th><th>${say('ร้านและของรางวัล', 'Shop and reward')}</th>
        <th>${say('ออกแล้ว', 'Given')}</th><th>${say('ใช้แล้ว', 'Used')}</th>
        <th>${say('ใครออกเงิน', 'Who pays')}</th><th>${say('สถานะ', 'Status')}</th><th></th>
      </tr></thead>
      <tbody>${args.report.settings.map(settingRow)}</tbody>
    </table></div>`}

    <h2>${say('คูปองที่ใช้จริง รายเดือน', 'Coupons used, by month')}</h2>
    <p class="muted">${say(
      'นับเฉพาะใบที่ร้านกดรับ ไม่นับใบที่เจ้าของร้านใช้เอง ตัวเลขนี้ยังไม่ได้บอกว่าถ้าไม่มีคูปองลูกค้าจะมาหรือไม่ และถ้าคนที่ใช้คูปองลบบัญชี ยอดของคนนั้นจะหายไป',
      'Only coupons a shop marked used, and never the owner’s own. It does not say whether the customer would have come without one, and a person who deletes their account takes theirs off the count.')}</p>
    ${args.report.months.length === 0 ? html`<p class="empty muted">${say('ยังไม่มีใบไหนถูกใช้', 'None used yet.')}</p>` : html`
    <div style="overflow-x:auto"><table class="coupons">
      <thead><tr>
        <th>${say('เดือน', 'Month')}</th><th>${say('ร้าน', 'Shop')}</th>
        <th>${say('ใช้แล้ว (ใบ)', 'Used')}</th><th>${say('มูลค่าหน้าคูปอง (บาท)', 'Face value (baht)')}</th>
      </tr></thead>
      <tbody>${args.report.months.map((m) => html`<tr>
        <td>${m.month}</td><td>${m.shopName}</td><td>${m.used}</td><td>${m.valueTHB}</td>
      </tr>`)}</tbody>
    </table></div>`}
    <p style="margin-top:16px">
      <a href="/console/quest-coupons/monthly.csv" download>${say('ดาวน์โหลดคูปองของเกาะสีชัง แยกร้าน รายเดือน', 'Download Koh Sichang’s coupons by shop and month')}</a>
      <span class="muted">${say('เปิดใน Excel ได้ นับเฉพาะคูปองจากงานที่เช็กตำแหน่งแล้ว เหมือนหน้าผลของเกาะ มีชื่อร้าน จึงให้เฉพาะคนที่ควรเห็น', 'Opens in Excel. It counts only coupons from jobs whose location was checked, as the island’s results do. It names shops, so give it only to people who should see them.')}</span>
    </p>
    <p><a href="/results/${say('th', 'en')}">${say('เปิดหน้าผลของเกาะที่ทุกคนดูได้', 'Open the island’s results, which anybody can read')}</a></p>
  `;

  return layout({
    title: say('คูปองภารกิจ', 'Quest coupons'), locale: args.locale, hostName: args.hostName, reviewer: args.reviewer,
    signedIn: true, canModerate: true, activeNav: 'questCoupons', path: '/console/quest-coupons',
  }, body);
}
