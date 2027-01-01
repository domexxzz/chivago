/**
 * The first page a member of staff sees, and the phone's whole menu.
 *
 * It answers one question - is somebody waiting for me - and puts that job on
 * the first screen of a phone, with its picture.
 */

import { html, type Raw } from './escape.ts';
import { layout } from './html.ts';
import { formatNumber, formatWaiting, loc, t, type Locale } from './i18n.ts';
import type { ConsoleArt } from './console-art.ts';
import { PRACTICE_PATH, PRACTICE_WORDS } from './review-practice-words.ts';
import { SAMPLE_PATH, SAMPLE_WORDS } from './sample-words.ts';
import { art, menuBody, SHELL_WORDS } from './shell.ts';
import { checkLabel, questNameFor, questWhereFor, rewardText } from './views.ts';
import type { Viewer } from './viewer.ts';
import type { Waiting } from './waiting.ts';
import type { ReviewItem } from '../review-service.ts';

const WORDS = {
  hello: { th: 'สวัสดี', en: 'Hello', zh: '您好' },
  jobs: { th: 'มี {n} งานรอตรวจ', en: '{n} waiting for you', zh: '有 {n} 项待审核' },
  clear: { th: 'ไม่มีงานรอตรวจ', en: 'Nothing waiting for you', zh: '没有待审核的任务' },
  oldest: { th: 'งานที่รอนานที่สุด ส่งเมื่อ {when}', en: 'The oldest arrived {when}', zh: '等待最久的一项：{when}' },
  late: { th: 'เกิน 24 ชม. {n} งาน', en: '{n} past 24 hours', zh: '{n} 项超过 24 小时' },
  alerts: { th: 'มีคำขอความช่วยเหลือที่ยังไม่จบ {n} เรื่อง', en: 'Calls for help still open: {n}', zh: '尚未结束的求助：{n}' },
  look: { th: 'เปิดดู', en: 'Open', zh: '查看' },
  others: { th: 'เรื่องอื่นที่รอทีม', en: 'Also waiting for the team', zh: '团队的其他待办' },
  often: { th: 'ใช้บ่อย', en: 'Often used', zh: '常用' },
  history: { th: 'ดูงานที่ตัดสินไปแล้ว', en: 'What has been decided', zh: '查看已作出的决定' },
  activities: { th: 'ชวนคนมาร่วมงานที่มีวันและเวลา', en: 'Invite people to something with a date', zh: '邀请大家参加有日期的活动' },
  menu: { th: 'ดูว่าหน้านี้ทำอะไรได้อีก', en: 'See what else is here', zh: '查看更多功能' },
} as const;

const fill = (words: string, values: Record<string, string>): string =>
  Object.entries(values).reduce((text, [key, value]) => text.replace(`{${key}}`, value), words);

interface Stats { pending: number; overdue: number }

/** `oldest` is the first of the queue, so the hero and that job's own card tell the same time. */
export function hero(locale: Locale, name: string, stats: Stats, oldest?: ReviewItem): Raw {
  const isWaiting = stats.pending > 0;
  return html`<section class="wave-hero">
    <p>${loc(WORDS.hello, locale)} ${name}</p>
    <h1>${isWaiting ? fill(loc(WORDS.jobs, locale), { n: formatNumber(stats.pending, locale) }) : loc(WORDS.clear, locale)}</h1>
    <p>${isWaiting ? fill(loc(WORDS.oldest, locale), { when: formatWaiting(oldest?.waitingHours ?? 0, locale) }) : t('nothingToReviewBlurb', locale)}</p>
    ${stats.overdue > 0 ? html`<span class="late">${fill(loc(WORDS.late, locale), { n: formatNumber(stats.overdue, locale) })}</span>` : ''}
    ${art('changchang', 150)}
  </section>`;
}

/** One job, all of it one press. Its picture first: that is what gets judged. */
export function jobCard(item: ReviewItem, locale: Locale, href = `/console/proof/${item.proofId}`): Raw {
  const [photo] = item.photos;
  const facts = [
    item.questCode,
    `${formatNumber(item.photos.length, locale)} ${t(item.photos.length === 1 ? 'photo' : 'photos', locale)}`,
    ...(item.weightKg === null ? [] : [`${formatNumber(item.weightKg, locale)} kg`]),
    rewardText(item, locale),
  ].filter(Boolean);
  return html`<a class="job" href="${href}">
    ${photo ? html`<img class="job-photo" src="${photo.url}" alt="" loading="lazy">` : html`<span class="job-photo job-none">${t('noPhotos', locale)}</span>`}
    <span class="job-words">
      <b>${questNameFor(item, locale)}</b>
      <span class="muted">${questWhereFor(item, locale)}<br>${facts.join(' · ')}</span><br>
      <span class="badge ${item.overdue ? 'badge-overdue' : 'badge-ok'}">${formatWaiting(item.waitingHours, locale)}</span>
      ${item.checks.filter((c) => c.status === 'fail' || c.status === 'warn').map((c) => html`<span class="badge badge-ok"
        style="border-color:var(--color-accent);color:var(--color-accent-700)">${checkLabel(c.key, locale)}</span>`)}
      ${item.priorRejections > 0 ? html`<span class="badge badge-ok">${formatNumber(item.priorRejections, locale)} ${t('priorRejections', locale)}</span>` : ''}
    </span>
    <span class="job-go" aria-hidden="true">›</span>
  </a>`;
}

/** An empty queue says nothing about what this page is for. This does, with made-up work (sample.ts). */
const sampleOffer = (locale: Locale): Raw => html`<a class="job" href="${SAMPLE_PATH}">
  <img class="job-photo" src="/media/places/sc-palace.jpg" alt="" loading="lazy">
  <span class="job-words"><b>${loc(SAMPLE_WORDS.offer, locale)}</b><span class="muted">${loc(SAMPLE_WORDS.offerHint, locale)}</span></span>
  <span class="job-go" aria-hidden="true">›</span>
</a>`;

const tile = (href: string, picture: ConsoleArt, title: string, hint: string | Raw): Raw =>
  html`<a class="tile" href="${href}">${art(picture, 44)}<b>${title}</b>${typeof hint === 'string' ? html`<small>${hint}</small>` : hint}</a>`;

export interface HomeArgs {
  locale: Locale; hostName: string; reviewer: string | null;
  items: ReviewItem[]; stats: Stats; others: Waiting[];
  /** Live SOS alerts. Every member of staff may open that desk, so every one is told, above their own work. */
  alerts: number;
}

const alarm = (alerts: number, locale: Locale): Raw | '' => (alerts === 0 ? '' : html`<a class="alarm" href="/console/sos" role="alert">
  <b>SOS</b><span>${fill(loc(WORDS.alerts, locale), { n: formatNumber(alerts, locale) })}</span><u>${loc(WORDS.look, locale)}</u></a>`);

export function homePage({ locale, hostName, reviewer, items, stats, others, alerts }: HomeArgs): string {
  const body = html`
    ${alarm(alerts, locale)}
    ${hero(locale, reviewer ?? hostName, stats, items[0])}
    ${stats.pending === 0 ? sampleOffer(locale) : items.map((item) => jobCard(item, locale))}
    ${others.length === 0 ? '' : html`<h2>${loc(WORDS.others, locale)}</h2>
      <div class="tiles">${others.map((w) => tile(w.href, w.art, loc(w.label, locale), html`<span class="count">${formatNumber(w.count, locale)}${w.isFull ? '+' : ''}</span>`))}</div>`}
    <h2 style="margin-top:20px">${loc(WORDS.often, locale)}</h2>
    <div class="tiles">
      ${tile(PRACTICE_PATH, 'practice', loc(PRACTICE_WORDS.title, locale), loc(PRACTICE_WORDS.offer, locale))}
      ${tile('/console/quest-desk', 'community', t('questDesk', locale), loc(WORDS.activities, locale))}
      ${tile('/console/history', 'scroll', t('history', locale), loc(WORDS.history, locale))}
      ${tile('/console/menu', 'map', loc(SHELL_WORDS.menuTitle, locale), loc(WORDS.menu, locale))}
    </div>
    <p><button id="notify-me" type="button" class="btn">${t('notifyMe', locale)}</button></p>`;
  return layout({
    title: t('queue', locale), locale, hostName, reviewer,
    signedIn: true, activeNav: 'queue', pendingCount: stats.pending, path: '/console',
  }, body);
}

export function menuPage(locale: Locale, viewer: Viewer, pendingCount: number): string {
  return layout({
    title: loc(SHELL_WORDS.menuTitle, locale), locale, hostName: viewer.hostName, reviewer: viewer.reviewer,
    signedIn: true, activeNav: 'menu', pendingCount, path: '/console/menu',
  }, menuBody(viewer, locale));
}
