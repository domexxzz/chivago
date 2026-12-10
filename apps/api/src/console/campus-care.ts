/** Server-rendered Campus Care queue and case detail for campus staff. */
import type { CampusCareCase, CampusCareCategory, CampusCareStatus, Localised } from '@chivago/core';
import { html, layout, type Raw } from './html.ts';
import type { Locale } from './i18n.ts';

interface Chrome { locale: Locale; hostName: string; reviewer: string | null; canModerate: boolean }
const say = (locale: Locale, value: Localised) => locale === 'th' ? value.th : locale === 'zh' ? (value.zh ?? value.en) : value.en;
const L = (locale: Locale, en: string, th: string, zh?: string) => say(locale, { en, th, zh });
const time = (iso: string, locale: Locale) => new Intl.DateTimeFormat(
  locale === 'th' ? 'th-TH' : locale === 'zh' ? 'zh-CN' : 'en-GB',
  { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' },
).format(new Date(iso));

const CATEGORY: Record<CampusCareCategory, Localised> = {
  facility: { en: 'Facility', th: 'อาคารและอุปกรณ์', zh: '设施' },
  cleanliness: { en: 'Cleanliness', th: 'ความสะอาด', zh: '清洁' },
  accessibility: { en: 'Accessibility', th: 'การเข้าถึง', zh: '无障碍' },
  it: { en: 'IT', th: 'ไอที', zh: 'IT' },
  other: { en: 'Other', th: 'อื่น ๆ', zh: '其他' },
};
const STATUS: Record<CampusCareStatus, Localised> = {
  open: { en: 'Open', th: 'รอรับเรื่อง', zh: '待处理' },
  assigned: { en: 'Assigned', th: 'มอบหมายแล้ว', zh: '已指派' },
  closed: { en: 'Closed', th: 'ปิดงานแล้ว', zh: '已结案' },
  dismissed: { en: 'Dismissed', th: 'ยกเลิกเรื่อง', zh: '已驳回' },
};

const chrome = (c: Chrome, title: string, path: string, body: Raw) => layout({
  title, locale: c.locale, hostName: c.hostName, reviewer: c.reviewer,
  signedIn: true, activeNav: 'campusCare', canModerate: c.canModerate, path,
}, body);

export function campusCareDeskPage(c: Chrome & { cases: CampusCareCase[] }): string {
  const active = c.cases.filter((item) => item.status === 'open' || item.status === 'assigned');
  const finished = c.cases.filter((item) => item.status === 'closed' || item.status === 'dismissed');
  const table = (items: CampusCareCase[]) => items.length === 0
    ? html`<p class="muted">${L(c.locale, 'Nothing here.', 'ไม่มีรายการ', '暂无记录。')}</p>`
    : html`<table class="table" style="width:100%"><thead><tr>
        <th>${L(c.locale, 'Case', 'เลขเคส', '案件')}</th><th>${L(c.locale, 'Category', 'ประเภท', '类别')}</th>
        <th>${L(c.locale, 'Issue', 'เรื่อง', '问题')}</th><th>${L(c.locale, 'Location', 'สถานที่', '地点')}</th>
        <th>${L(c.locale, 'Status', 'สถานะ', '状态')}</th><th>${L(c.locale, 'Updated', 'อัปเดต', '更新时间')}</th>
      </tr></thead><tbody>${items.map((item) => html`<tr>
        <td><a href="/console/campus-care/${item.id}"><strong>${item.number}</strong></a></td>
        <td>${say(c.locale, CATEGORY[item.category])}</td><td>${item.title}</td><td>${item.location}</td>
        <td>${say(c.locale, STATUS[item.status])}</td><td>${time(item.updatedAt, c.locale)}</td>
      </tr>`)}</tbody></table>`;
  return chrome(c, L(c.locale, 'Campus Care', 'Campus Care', '校园服务'), '/console/campus-care', html`
    <h1>${L(c.locale, 'Campus Care', 'Campus Care', '校园服务')}</h1>
    <p class="muted">${L(c.locale,
      'Reports contain no reporter name. Assign responsibility, record the outcome, and let the reporter follow the same case number.',
      'รายการไม่แสดงชื่อผู้แจ้ง ให้มอบหมายผู้รับผิดชอบ บันทึกผล และให้ผู้แจ้งติดตามด้วยเลขเคสเดียวกัน',
      '报告不显示报告人姓名。请指派负责人并记录处理结果，报告人可用同一案件编号跟踪。')}</p>
    <div class="card"><div class="kicker">${L(c.locale, 'Needs action', 'ต้องดำเนินการ', '待处理')}</div>${table(active)}</div>
    <div class="card" style="margin-top:20px"><div class="kicker">${L(c.locale, 'Finished', 'เสร็จแล้ว', '已完成')}</div>${table(finished)}</div>
  `);
}

export function campusCareCasePage(c: Chrome & { item: CampusCareCase; csrf: string; problem?: string }): string {
  const { item, locale } = c;
  const active = item.status === 'open' || item.status === 'assigned';
  const started = item.events.some((event) => event.action === 'started');
  const actionLabel = (action: CampusCareCase['events'][number]['action']) => action === 'submitted'
    ? L(locale, 'Submitted', 'ส่งแล้ว', '已提交')
    : action === 'assigned'
      ? L(locale, 'Accepted', 'รับเรื่องแล้ว', '已受理')
      : action === 'started'
        ? L(locale, 'Work started', 'กำลังแก้ไข', '处理中')
        : say(locale, STATUS[action]);
  return chrome(c, item.number, `/console/campus-care/${item.id}`, html`
    <p><a href="/console/campus-care">← ${L(locale, 'Campus Care queue', 'คิว Campus Care', 'Campus Care 队列')}</a></p>
    <h1>${item.number}</h1>
    ${c.problem ? html`<div class="notice bad">${c.problem}</div>` : ''}
    <div class="card">
      <div class="kicker">${say(locale, STATUS[item.status])} · ${say(locale, CATEGORY[item.category])}</div>
      <h2>${item.title}</h2><p>${item.description}</p>
      <p><strong>${L(locale, 'Location', 'สถานที่', '地点')}:</strong> ${item.location}</p>
      ${item.assignee ? html`<p><strong>${L(locale, 'Responsible', 'ผู้รับผิดชอบ', '负责人')}:</strong> ${item.assignee}</p>` : ''}
      ${item.targetAt ? html`<p><strong>${L(locale, 'Pilot target', 'เวลาเป้าหมายช่วงนำร่อง', '试点目标时间')}:</strong> ${time(item.targetAt, locale)}</p>` : ''}
      ${item.photoUrl ? html`<figure style="margin:16px 0 0"><img src="/console/campus-care/${item.id}/photo" alt="${L(locale, 'Photo attached to the report', 'รูปที่แนบมากับเรื่อง', '报告附件照片')}" style="display:block;max-width:100%;max-height:520px;border-radius:14px;object-fit:contain"><figcaption class="muted">${L(locale, 'Reporter attachment', 'รูปจากผู้แจ้ง', '报告人附件')}</figcaption></figure>` : ''}
      <p class="muted">${L(locale, 'Submitted', 'ส่งเมื่อ', '提交时间')} ${time(item.submittedAt, locale)}</p>
    </div>
    ${item.status === 'open' ? html`<div class="card" style="margin-top:20px">
      <h2>${L(locale, 'Assign', 'มอบหมาย', '指派')}</h2>
      <form method="post" action="/console/campus-care/${item.id}/assign">
        <input type="hidden" name="csrf" value="${c.csrf}">
        <label>${L(locale, 'Team or responsible person', 'ทีมหรือผู้รับผิดชอบ', '团队或负责人')}<input name="assignee" required maxlength="100"></label>
        <button class="btn btn-primary" type="submit">${L(locale, 'Assign', 'มอบหมาย', '指派')}</button>
      </form></div>` : ''}
    ${item.status === 'assigned' && !started ? html`<div class="card" style="margin-top:20px">
      <h2>${L(locale, 'Start work', 'เริ่มดำเนินการ', '开始处理')}</h2>
      <form method="post" action="/console/campus-care/${item.id}/start"><input type="hidden" name="csrf" value="${c.csrf}">
        <label>${L(locale, 'Optional progress note', 'บันทึกความคืบหน้า (ไม่บังคับ)', '进度备注（可选）')}<textarea name="note" maxlength="500"></textarea></label>
        <button class="btn btn-primary" type="submit">${L(locale, 'Mark as in progress', 'ทำเครื่องหมายว่ากำลังแก้', '标记为处理中')}</button></form>
    </div>` : ''}
    ${active ? html`<div class="grid" style="margin-top:20px">
      ${started ? html`<div class="card"><h2>${L(locale, 'Close as completed', 'ปิดงานว่าสำเร็จ', '完成并结案')}</h2>
        <form method="post" action="/console/campus-care/${item.id}/close"><input type="hidden" name="csrf" value="${c.csrf}">
          <label>${L(locale, 'Outcome shown to the reporter', 'ผลที่จะแสดงต่อผู้แจ้ง', '向报告人显示的结果')}<textarea name="note" required maxlength="500"></textarea></label>
          <button class="btn btn-primary" type="submit">${L(locale, 'Close case', 'ปิดเคส', '结案')}</button></form></div>` : ''}
      <div class="card"><h2>${L(locale, 'Dismiss', 'ยกเลิกเรื่อง', '驳回')}</h2>
        <form method="post" action="/console/campus-care/${item.id}/dismiss"><input type="hidden" name="csrf" value="${c.csrf}">
          <label>${L(locale, 'Reason shown to the reporter', 'เหตุผลที่จะแสดงต่อผู้แจ้ง', '向报告人显示的原因')}<textarea name="note" required maxlength="500"></textarea></label>
          <button class="btn" type="submit">${L(locale, 'Dismiss case', 'ยกเลิกเคส', '驳回案件')}</button></form></div>
    </div>` : ''}
    <div class="card" style="margin-top:20px"><h2>${L(locale, 'History', 'ประวัติ', '历史')}</h2>
      <ol>${item.events.map((event) => html`<li><strong>${actionLabel(event.action)}</strong>
        · ${time(event.at, locale)} · ${event.actor}${event.note ? html`<br>${event.note}` : ''}</li>`)}</ol>
    </div>
  `);
}

export function campusCareDeniedPage(c: Chrome): string {
  return chrome(c, 'Campus Care', '/console/campus-care', html`
    <h1>Campus Care</h1><p>${L(c.locale, 'This login has no campus desk.', 'บัญชีนี้ไม่มีสิทธิ์ดูคิวของวิทยาเขต', '此账号无权查看校园队列。')}</p>`);
}
