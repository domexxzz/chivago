import { AREAS, isHostQuestArea, type Localised } from '@chivago/core';
import type { AdminPlace, AdminPost, AdminUser, AdminWriter } from '../admin-service.ts';
import { html, raw, type Raw } from './escape.ts';
import { layout } from './html.ts';
import { formatDateTime, formatNumber, loc, t, type Locale } from './i18n.ts';
import type { ConsoleArt } from './console-art.ts';
import { MENU } from './menu.ts';
import { art, menuLine } from './shell.ts';

type Copy = {
  title: string; subtitle: string; users: string; places: string; posts: string; grants: string;
  search: string; save: string; disable: string; enable: string; hide: string; restore: string; look: string;
  addPlace: string; grant: string; audit: string;
  writers: string; writersNote: string; notYet: string;
};
const COPY: Record<Locale, Copy> = {
  en: { title: 'Administration', subtitle: 'Manage people, places, community posts and inventory.', users: 'Users', places: 'Places', posts: 'Community posts', grants: 'Rewards & inventory', search: 'Search', save: 'Save', disable: 'Disable', enable: 'Enable', hide: 'Hide', restore: 'Restore', look: 'Open photo or video', addPlace: 'Add or update a place', grant: 'Grant to user', audit: 'Every change is written to the admin audit log.', writers: 'Who may write activities', writersNote: 'The host you choose writes dated activities on the Write activities page. An administrator, or a reviewer from another host, approves each one before anybody sees it.', notYet: 'Not opened' },
  th: { title: 'ระบบผู้ดูแล', subtitle: 'จัดการผู้ใช้ สถานที่ โพสต์คอมมูนิตี้ และไอเทม', users: 'ผู้ใช้', places: 'สถานที่', posts: 'โพสต์คอมมูนิตี้', grants: 'รางวัลและไอเทม', search: 'ค้นหา', save: 'บันทึก', disable: 'ระงับ', enable: 'เปิดใช้งาน', hide: 'ซ่อน', restore: 'นำกลับ', look: 'เปิดดูรูปหรือวิดีโอ', addPlace: 'เพิ่มหรือแก้ไขสถานที่', grant: 'เพิ่มของให้ผู้ใช้', audit: 'ทุกการเปลี่ยนแปลงจะถูกบันทึกใน Admin Audit Log', writers: 'ใครลงกิจกรรมได้', writersNote: 'หน่วยงานที่เลือกจะลงกิจกรรมที่มีวันที่ได้ในหน้า “สร้างกิจกรรม” ทุกรายการต้องให้ผู้ดูแลระบบหรือผู้อนุมัติจากหน่วยงานอื่นอนุมัติก่อน คนทั่วไปจึงจะเห็น', notYet: 'ยังไม่เปิดสิทธิ์' },
  zh: { title: '管理系统', subtitle: '管理用户、地点、社区帖子与物品。', users: '用户', places: '地点', posts: '社区帖子', grants: '奖励与物品', search: '搜索', save: '保存', disable: '停用', enable: '启用', hide: '隐藏', restore: '恢复', look: '查看照片或视频', addPlace: '新增或更新地点', grant: '发放给用户', audit: '所有变更都会写入管理员审计日志。', writers: '谁可以发布活动', writersNote: '所选单位可在“创建活动”页面填写有日期的活动。每项活动须由管理员或其他单位的审核人批准后才会公开。', notYet: '未开放' },
};

/** What each part is for, and the few words that were English on every page. */
const WORDS = {
  hints: {
    activities: { th: 'เปิดสิทธิ์ให้ชุมชนหรือหน่วยงานเขียนกิจกรรมที่มีวันที่', en: 'Let a community or an office write dated activities', zh: '允许社区或单位发布有日期的活动' },
    users: { th: 'แก้ชื่อ เปลี่ยนประเภทบัญชี หรือระงับบัญชี', en: 'Change a name or an account type, or suspend somebody', zh: '修改名称、账户类型或停用账户' },
    places: { th: 'เพิ่ม แก้ไข หรือซ่อนหมุดบนแผนที่', en: 'Add, change or hide a pin on the map', zh: '新增、修改或隐藏地图标记' },
    posts: { th: 'ซ่อนโพสต์ที่มีคนแจ้ง หรือนำกลับมา', en: 'Hide a post somebody reported, or bring one back', zh: '隐藏被举报的帖子，或恢复显示' },
    grants: { th: 'เพิ่มแต้มหรือของให้บัญชีหนึ่ง', en: 'Give one account points or an item', zh: '向某个账户发放积分或物品' },
  },
  type: { th: 'ประเภทบัญชี', en: 'Account type', zh: '账户类型' },
  traveller: { th: 'นักท่องเที่ยว', en: 'Traveller', zh: '游客' },
  operator: { th: 'ผู้ประกอบการ', en: 'Operator', zh: '商家' },
  suspend: { th: 'ระงับบัญชีนี้', en: 'Suspend this account', zh: '停用此账户' },
  media: { th: '[รูปหรือวิดีโอ]', en: '[photo or video]', zh: '[照片或视频]' },
  notFound: { th: 'ไม่พบ “{q}” ในผู้ใช้ สถานที่ หรือโพสต์', en: 'Nothing found for “{q}” among people, places or posts', zh: '在用户、地点和帖子中未找到“{q}”' },
  none: { th: 'ไม่มีรายการ', en: 'Nothing here', zh: '没有内容' },
  findHint: { th: 'ชื่อคน ชื่อสถานที่ หรือคำในโพสต์', en: 'A person, a place or words in a post', zh: '用户、地点或帖子内容' },
} as const;

/** The notice keys the routes redirect with: what to say, and which part to leave open. */
const NOTICES: Record<string, { part: Part; words: Localised }> = {
  'user-saved': { part: 'users', words: { th: 'บันทึกบัญชีแล้ว', en: 'Account saved', zh: '账户已保存' } },
  'place-saved': { part: 'places', words: { th: 'บันทึกสถานที่แล้ว', en: 'Place saved', zh: '地点已保存' } },
  'place-visibility-saved': { part: 'places', words: { th: 'เปลี่ยนการแสดงสถานที่แล้ว', en: 'Place visibility changed', zh: '地点显示状态已更改' } },
  'activity-writer-saved': { part: 'activities', words: { th: 'บันทึกสิทธิ์ลงกิจกรรมแล้ว', en: 'Activity right saved', zh: '活动权限已保存' } },
  'post-visibility-saved': { part: 'posts', words: { th: 'เปลี่ยนการแสดงโพสต์แล้ว', en: 'Post visibility changed', zh: '帖子显示状态已更改' } },
  'grant-complete': { part: 'grants', words: { th: 'เพิ่มของให้ผู้ใช้แล้ว', en: 'Given to the account', zh: '已发放给用户' } },
};

const nothingFound = (query: string, locale: Locale): string => loc(WORDS.notFound, locale).replace('{q}', () => query);
/** The administrator's other pages, which are this page's neighbours in the menu. */
const CONTENT_PAGES = MENU.flatMap((group) => (group.key === 'admin' ? group.items : [])).filter((item) => item.key !== 'admin');

type Part = 'activities' | 'users' | 'places' | 'posts' | 'grants';
interface Ctx { c: Copy; locale: Locale; csrf: string }

const hidden = (csrf: string): Raw => html`<input type="hidden" name="csrf" value="${csrf}">`;
const visibility = ({ c, csrf }: Ctx, action: string, isHidden: boolean): Raw => html`<form method="post" action="${action}">
  ${hidden(csrf)}<input type="hidden" name="hidden" value="${isHidden ? '0' : '1'}">
  <button class="btn ${isHidden ? '' : 'danger'}" type="submit">${isHidden ? c.restore : c.hide}</button></form>`;

function userRow(u: AdminUser, ctx: Ctx): Raw {
  const { c, locale, csrf } = ctx;
  const option = (value: 'traveller' | 'operator') =>
    html`<option value="${value}"${raw(u.accountType === value ? ' selected' : '')}>${loc(WORDS[value], locale)}</option>`;
  return html`<form method="post" action="/console/admin/users/${encodeURIComponent(u.id)}" class="row edit">
    ${hidden(csrf)}
    <label class="wide">${u.email ?? u.phone ?? u.id}<input type="text" name="displayName" value="${u.displayName}" required></label>
    <label>${loc(WORDS.type, locale)}<select name="accountType">${option('traveller')}${option('operator')}</select></label>
    <label class="tick"><input type="checkbox" name="disabled" value="1"${raw(u.disabledAt ? ' checked' : '')}> ${loc(WORDS.suspend, locale)}</label>
    <span class="muted">Trip ${formatNumber(u.trip, locale)} · Green ${formatNumber(u.green, locale)} · EXP ${formatNumber(u.exp, locale)}</span>
    <button class="btn" type="submit">${c.save}</button>
  </form>`;
}

function placesPart(places: AdminPlace[], ctx: Ctx): Raw {
  const { c, csrf } = ctx;
  return html`<details class="inset"><summary>${c.addPlace}</summary>
      <form method="post" action="/console/admin/places" class="fields">
        ${hidden(csrf)}
        <input type="text" name="id" placeholder="place-id" required><input type="text" name="layer" placeholder="culture" required>
        <input type="text" name="nameEn" placeholder="English name" required><input type="text" name="nameTh" placeholder="ชื่อภาษาไทย" required>
        <input type="text" name="province" placeholder="TH-20"><input type="text" name="lat" placeholder="13.1600" required>
        <input type="text" name="lng" placeholder="100.8100" required><button class="btn btn-primary" type="submit">${c.save}</button>
      </form>
    </details>
    ${places.map((p) => html`<div class="row"><div style="flex:1;min-width:0"><strong>${p.nameTh}</strong> · ${p.nameEn}<div class="muted">${p.id} · ${p.layer} · ${p.lat}, ${p.lng}</div></div>${visibility(ctx, `/console/admin/places/${encodeURIComponent(p.id)}/visibility`, Boolean(p.hiddenAt))}</div>`)}`;
}

function writersPart(writers: AdminWriter[], { c, locale, csrf }: Ctx): Raw {
  return html`<p class="note">${c.writersNote} <a href="/console/quest-desk">${t('questDesk', locale)} →</a></p>
    ${writers.map((h) => html`<form method="post" action="/console/admin/hosts/${encodeURIComponent(h.id)}/writes-for" class="row edit">
      ${hidden(csrf)}
      <div class="wide"><strong>${h.name}</strong><div class="muted">${h.id}</div></div>
      <select name="area" aria-label="${c.writers}: ${h.name}">
        <option value="">${c.notYet}</option>
        ${AREAS.filter((a) => isHostQuestArea(a.key)).map((a) => html`<option value="${a.key}"${raw(a.key === h.area ? ' selected' : '')}>${loc(a.name, locale)}</option>`)}
      </select>
      <button class="btn btn-secondary" type="submit">${c.save}</button>
    </form>`)}`;
}

function postRow(p: AdminPost, ctx: Ctx): Raw {
  const { c, locale } = ctx;
  return html`<div class="row"><div style="flex:1;min-width:0"><strong>${p.author}</strong><p>${p.body.slice(0, 240) || loc(WORDS.media, locale)}</p>
    ${p.mediaUrl ? html`<p><a href="${p.mediaUrl}" target="_blank" rel="noopener">${c.look}</a></p>` : ''}
    <div class="muted">${formatDateTime(p.createdAt, locale)} · ♥ ${p.likes} · 💬 ${p.comments}${p.reports > 0 ? html` · <strong class="danger">⚑ ${p.reports} (${p.reasons.join(', ')})</strong>` : ''}</div></div>
    ${visibility(ctx, `/console/admin/posts/${encodeURIComponent(p.id)}/visibility`, Boolean(p.hiddenAt))}</div>`;
}

interface GrantableItem { key: string; kind: string; rarity: string; name: Localised }

function grantsPart(items: GrantableItem[], { c, locale, csrf }: Ctx): Raw {
  return html`<form method="post" action="/console/admin/grants" class="fields">
    ${hidden(csrf)}
    <input type="text" name="userId" placeholder="User ID" required>
    <select name="kind"><option value="trip">Trip Points</option><option value="green">Green Points</option><option value="exp">EXP</option><option value="item">Mascot / Fashion item</option></select>
    <input type="text" name="amount" placeholder="Amount">
    <select name="itemKey"><option value="">— item —</option>${items.map((item) => html`<option value="${item.key}">${loc(item.name, locale)} · ${item.kind} · ${item.rarity}</option>`)}</select>
    <input type="text" name="note" placeholder="Reason / note" class="whole">
    <button class="btn btn-primary whole" type="submit">${c.grant}</button>
  </form>`;
}

/**
 * One part of the page, shut until it is wanted. It was one page 8,600 pixels
 * long on a phone, and the right to write activities sat below 29 places.
 */
function part(args: { id: Part; picture: ConsoleArt; title: string; count?: number; isOpen: boolean; locale: Locale }, body: Raw): Raw {
  const { id, picture, title, count, isOpen, locale } = args;
  return html`<details class="fold" id="${id}"${raw(isOpen ? ' open' : '')}>
    <summary>${art(picture, 40)}<span><h2>${title}${count === undefined ? '' : ` (${formatNumber(count, locale)})`}</h2><small>${loc(WORDS.hints[id], locale)}</small></span></summary>
    <div>${body}</div></details>`;
}

export function adminPage(input: {
  locale: Locale; hostName: string; reviewer: string | null; csrf: string; query: string;
  users: AdminUser[]; places: AdminPlace[]; posts: AdminPost[]; writers: AdminWriter[];
  items: GrantableItem[];
  counts: { users: number; places: number; posts: number; grants: number };
  notice?: string | null;
}): string {
  const { locale, counts, query, users, places, posts } = input;
  const c = COPY[locale];
  const ctx: Ctx = { c, locale, csrf: input.csrf };
  const notice = input.notice && Object.hasOwn(NOTICES, input.notice) ? NOTICES[input.notice] : undefined;
  const open = (id: Part, found = 0): boolean => notice?.part === id || (query !== '' && found > 0);
  const none = html`<p class="muted">${loc(WORDS.none, locale)}</p>`;
  return layout({ title: c.title, locale, hostName: input.hostName, reviewer: input.reviewer,
    signedIn: true, activeNav: 'admin', canModerate: true, canAdmin: true, path: '/console/admin' }, html`
    <h1>${c.title}</h1>
    <p class="muted">${c.subtitle} ${c.audit}</p>
    ${notice ? html`<p class="done" role="status">${loc(notice.words, locale)}</p>` : ''}
    <form method="get" action="/console/admin" class="find">
      <input class="input" type="search" name="q" value="${query}" aria-label="${c.search}" placeholder="${loc(WORDS.findHint, locale)}">
      <button class="btn btn-primary" type="submit">${c.search}</button>
    </form>
    ${query !== '' && users.length + places.length + posts.length === 0 ? html`<p role="status"><strong>${nothingFound(query, locale)}</strong></p>` : ''}
    ${part({ id: 'activities', picture: 'community', title: c.writers, isOpen: open('activities'), locale }, writersPart(input.writers, ctx))}
    ${part({ id: 'users', picture: 'person', title: c.users, count: counts.users, isOpen: open('users', users.length), locale },
      users.length === 0 ? none : html`${users.map((u) => userRow(u, ctx))}`)}
    ${part({ id: 'places', picture: 'map', title: c.places, count: counts.places, isOpen: open('places', places.length), locale }, placesPart(places, ctx))}
    ${part({ id: 'posts', picture: 'scroll', title: c.posts, count: counts.posts, isOpen: open('posts', posts.length), locale },
      posts.length === 0 ? none : html`${posts.map((p) => postRow(p, ctx))}`)}
    ${part({ id: 'grants', picture: 'trophy', title: c.grants, isOpen: open('grants'), locale }, grantsPart(input.items, ctx))}
    <section class="sheet">${CONTENT_PAGES.map((item) => menuLine(item, locale))}</section>
    <script>
      // A link to one part (#activities) opens it.
      (function () {
        var named = location.hash && document.getElementById(location.hash.slice(1));
        if (named && named.tagName === 'DETAILS') { named.open = true; named.scrollIntoView(); }
      })();
    </script>
  `);
}
