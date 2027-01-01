/**
 * Two of the team's desks that were written by hand inside the routes, with a
 * page of their own and no way back to the rest of the console: guides waiting
 * for approval, and shop reviews somebody reported.
 */

import { html, type Raw } from './escape.ts';
import { layout } from './html.ts';
import { formatDateTime, loc, type Locale } from './i18n.ts';

interface Desk { locale: Locale; hostName: string; reviewer: string | null; csrf: string }

const say = (locale: Locale, th: string, en: string, zh: string): string => loc({ th, en, zh }, locale);
const hidden = (csrf: string): Raw => html`<input type="hidden" name="csrf" value="${csrf}">`;
const quiet = (words: string): Raw => html`<div class="empty"><p class="muted">${words}</p></div>`;

export interface ReportedShopReview {
  id: string; reason: string; created_at: string; body: string; rating: number; review_id: string; shop_name: string;
}

export function shopReviewsPage({ locale, hostName, reviewer, csrf }: Desk, reports: readonly ReportedShopReview[]): string {
  const title = say(locale, 'รายงานรีวิวร้านค้า', 'Shop review reports', '商家评价举报');
  return layout({ title, locale, hostName, reviewer, signedIn: true, activeNav: 'shopReviews', canModerate: true, path: '/console/shop-reviews' }, html`
    <h1>${title}</h1>
    ${reports.length === 0 ? quiet(say(locale, 'ไม่มีรายงานค้างตรวจ', 'No reports waiting for review.', '没有待处理的举报。')) : ''}
    ${reports.map((r) => html`<article class="sheet">
      <strong>${r.shop_name} · ${r.rating} ${say(locale, 'ดาว', r.rating === 1 ? 'star' : 'stars', '星')}</strong>
      <p>${r.body}</p>
      <p class="muted">${say(locale, 'รายงาน', 'Reported', '举报')}: ${r.reason} · ${formatDateTime(r.created_at, locale)}</p>
      <form class="actions" method="post" action="/console/shop-reviews/${encodeURIComponent(r.id)}/decide">
        ${hidden(csrf)}
        <button class="btn danger" name="decision" value="hide">${say(locale, 'ซ่อนรีวิว', 'Hide the review', '隐藏评价')}</button>
        <button class="btn" name="decision" value="dismiss">${say(locale, 'ยกเลิกรายงาน', 'Dismiss the report', '驳回举报')}</button>
      </form></article>`)}`);
}

export interface PendingGuide {
  id: string; name: string; area_key: string; description: string; guide_languages: string; guide_skills: string;
  guide_tour_styles: string; guide_line_id: string; created_at: string; document_id: string | null; profile_photo_id: string | null;
}

/** Older profiles have no skills, or something that is not a list. */
function skillsOf(guide: PendingGuide): string[] {
  try {
    const parsed: unknown = JSON.parse(guide.guide_skills);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch { return []; }
}

function guideCard(guide: PendingGuide, csrf: string, locale: Locale): Raw {
  const skills = skillsOf(guide);
  const at = `/console/guides/${encodeURIComponent(guide.id)}`;
  const fact = (label: string, value: string | Raw) => html`<p><strong>${label}:</strong> ${value}</p>`;
  return html`<article class="sheet">
    <h2>${guide.profile_photo_id ? html`<img src="/shops/guide-photos/${encodeURIComponent(guide.profile_photo_id)}"
      alt="${say(locale, 'รูปโปรไฟล์ไกด์', 'Guide profile photo', '导游头像')}" style="width:72px;height:72px;border-radius:50%;object-fit:cover">` : ''}${guide.name}</h2>
    ${fact(say(locale, 'พื้นที่', 'Area', '地区'), guide.area_key)}
    ${fact(say(locale, 'ภาษา', 'Languages', '语言'), guide.guide_languages)}
    ${fact(say(locale, 'ความสามารถ', 'Skills', '技能'), skills.length ? html`<ul>${skills.map((skill) => html`<li>${skill}</li>`)}</ul>` : '—')}
    ${fact(say(locale, 'สไตล์ทัวร์', 'Tour styles', '旅游风格'), guide.guide_tour_styles)}
    ${fact('LINE ID', guide.guide_line_id || '—')}
    <p>${guide.description}</p>
    ${guide.document_id
      ? html`<p><a href="${at}/license" target="_blank" rel="noopener">${say(locale, 'ดูภาพใบอนุญาต (ข้อมูลส่วนตัว)', 'View private license image', '查看执照图片（私人信息）')}</a></p>`
      : html`<p style="color:var(--color-accent-700)">${say(locale, 'ยังไม่มีภาพใบอนุญาต จึงยังอนุมัติไม่ได้', 'License image has not been uploaded; approval is unavailable.', '尚未上传执照图片，无法批准。')}</p>`}
    <form class="actions" method="post" action="${at}/decide">
      ${hidden(csrf)}
      ${guide.document_id
        ? html`<button class="btn btn-primary" name="decision" value="approve">${say(locale, 'อนุมัติและเผยแพร่โปรไฟล์', 'Approve and publish profile', '批准并发布资料')}</button>`
        : html`<button class="btn btn-primary" name="decision" value="approve" disabled>${say(locale, 'อนุมัติและเผยแพร่โปรไฟล์', 'Approve and publish profile', '批准并发布资料')}</button>`}
      <button class="btn danger" name="decision" value="reject">${say(locale, 'ปฏิเสธ · ให้แก้ไขข้อมูล', 'Reject · request changes', '拒绝 · 要求修改')}</button>
    </form>
    <p class="muted">${say(locale, 'ส่งเมื่อ', 'Submitted', '提交时间')}: ${formatDateTime(guide.created_at, locale)}</p>
  </article>`;
}

export function guidesPage({ locale, hostName, reviewer, csrf }: Desk, guides: readonly PendingGuide[]): string {
  return layout({
    title: say(locale, 'ตรวจสอบโปรไฟล์ไกด์', 'Guide approvals', '导游审批'), locale, hostName, reviewer,
    signedIn: true, activeNav: 'guides', canModerate: true, path: '/console/guides',
  }, html`
    <h1>${say(locale, 'โปรไฟล์ไกด์ที่รอตรวจสอบ', 'Guide profiles awaiting approval', '等待审批的导游资料')}</h1>
    <p>${say(locale,
      'การอนุมัติ “ไม่ได้” ควบคุมการแสดงผล โปรไฟล์ไกด์จะเป็นสาธารณะทันทีที่เจ้าของตั้งเป็น active ไม่ว่าจะอนุมัติ ปฏิเสธ หรือยังไม่เคยตรวจ — การกดอนุมัติหรือปฏิเสธที่นี่เป็นการบันทึกการตัดสินใจของคุณ และไม่เปลี่ยนสิ่งที่นักท่องเที่ยวเห็น หากต้องการเอาโปรไฟล์ลง ให้ปิดสถานะ active ภาพใบอนุญาตเป็นข้อมูลส่วนตัวและผู้ดูแลเท่านั้นที่เปิดดูได้',
      'Approval does NOT control visibility. A guide profile is public as soon as its owner marks it active, whether it was approved, rejected, or never reviewed — approving or rejecting here records your decision and changes nothing a traveller sees. To take a profile down, deactivate it. License images are private and accessible to moderators only.',
      '审批并不控制是否显示。导游资料在其所有者设为 active 后立即公开，无论已批准、被拒绝还是从未审核。在此批准或拒绝只会记录您的决定，不会改变游客看到的内容。如需撤下资料，请停用它。执照图片属于私人信息，仅管理人员可查看。')}</p>
    ${guides.length === 0 ? quiet(say(locale,
      'ไม่มีโปรไฟล์ไกด์ที่รอตรวจสอบ และรายการนี้มีแนวโน้มจะว่างตลอด เพราะไม่มีส่วนใดในแอปที่เพิ่มเข้ามาได้อีก หน้าจออัปโหลดใบอนุญาตและรูปโปรไฟล์ถูกถอดออกไปแล้ว รายการว่างไม่ได้หมายความว่าไกด์ทุกคนถูกตรวจแล้ว',
      'No guide profiles are waiting for review. Expect this list to stay empty: nothing in the app can add to it any more, because the licence and profile-photo upload screens were removed. An empty list does not mean every guide has been checked.',
      '没有等待审核的导游资料。此列表预计会一直为空：应用中已无法再添加，因为执照与头像上传页面已移除。列表为空并不代表所有导游都已审核。')) : ''}
    ${guides.map((guide) => guideCard(guide, csrf, locale))}`);
}
