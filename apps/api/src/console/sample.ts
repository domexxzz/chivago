/**
 * The console with work in it, for somebody who opens it before the first job
 * arrives. Every part is drawn by the real page's own function, so what they
 * see here is what they will meet. The made-up rows are in sample-data.ts.
 *
 * THE BAND STAYS ON THE SCREEN while the page scrolls. A picture of any part
 * of this could otherwise pass for the island's own figures.
 */

import { html, layout, type Raw } from './html.ts';
import { hero, jobCard } from './home.ts';
import { loc, t, type Locale } from './i18n.ts';
import { couponMonths, couponSettings } from './quest-coupons.ts';
import { PRACTICE_PATH, PRACTICE_WORDS } from './review-practice-words.ts';
import { art } from './shell.ts';
import { sampleCoupons, sampleDecisions, sampleJobs } from './sample-data.ts';
import { SAMPLE_PATH, SAMPLE_WORDS as W } from './sample-words.ts';
import { decisionFields, decisionTable, proofEvidence, rewardText } from './views.ts';

export interface Reader { locale: Locale; hostName: string; reviewer: string | null; pendingCount: number; canModerate: boolean }
export type Pressed = 'approve' | 'reject';

const band = (locale: Locale): Raw => html`
  <div class="sample-band" role="note"><b>${loc(W.band, locale)}</b><a href="/console">${loc(W.leave, locale)}</a></div>`;

/** Between the sample's own pages. Coupons are the team's, as the real page is. */
function parts({ locale, canModerate }: Reader, path: string): Raw {
  const all = [
    { href: SAMPLE_PATH, label: W.jobs }, { href: `${SAMPLE_PATH}/history`, label: W.history },
    ...(canModerate ? [{ href: `${SAMPLE_PATH}/coupons`, label: W.coupons }] : []),
  ];
  return html`<nav class="nav" aria-label="${loc(W.title, locale)}">
    ${all.map(({ href, label }) => (href === path
      ? html`<a href="${href}" class="on" aria-current="page">${loc(label, locale)}</a>`
      : html`<a href="${href}">${loc(label, locale)}</a>`))}
  </nav>`;
}

function drawn(reader: Reader, path: string, body: Raw): string {
  return layout(
    { ...reader, title: loc(W.title, reader.locale), path, signedIn: true, activeNav: 'sample' },
    html`${band(reader.locale)}${body}`,
  );
}

/** `done` is the job whose button was just pressed: it has left the list, as a real one would. */
export function samplePage(reader: Reader, now: Date, done?: { index: number; pressed: Pressed }): string {
  const { locale } = reader;
  const all = sampleJobs(now);
  const jobs = all.map((item, index) => ({ item, index })).filter(({ index }) => index !== done?.index);
  const stats = { pending: jobs.length, overdue: jobs.filter(({ item }) => item.overdue).length };
  const outcome = (): string => (done!.pressed === 'approve'
    ? loc(W.approved, locale).replace('{reward}', rewardText(all[done!.index]!, locale)) : loc(W.rejected, locale));
  return drawn(reader, SAMPLE_PATH, html`
    ${parts(reader, SAMPLE_PATH)}
    ${done ? html`<p class="done" role="status">${outcome()}</p>` : ''}
    ${hero(locale, reader.reviewer ?? reader.hostName, stats, jobs[0]?.item)}
    ${jobs.map(({ item, index }) => jobCard(item, locale, `${SAMPLE_PATH}/job/${index + 1}`))}
    <a class="job" href="${PRACTICE_PATH}">${art('practice', 64)}
      <span class="job-words"><b>${loc(PRACTICE_WORDS.title, locale)}</b><span class="muted">${loc(W.tryIt, locale)}</span></span>
      <span class="job-go" aria-hidden="true">›</span></a>`);
}

export function sampleJobPage(reader: Reader, now: Date, n: number, needsReason: boolean): string {
  const { locale } = reader;
  const item = sampleJobs(now)[n - 1]!;
  const path = `${SAMPLE_PATH}/job/${n}`;
  return drawn(reader, path, html`
    <p><a href="${SAMPLE_PATH}">&larr; ${t('backToQueue', locale)}</a></p>
    ${proofEvidence(item, locale)}
    <form class="sheet" id="decide" method="post" action="${path}">
      <h4>${t('decision', locale)}</h4>
      ${needsReason ? html`<p role="alert" style="color:var(--color-accent-700);max-width:64ch"><strong>${loc(W.needReason, locale)}</strong></p>` : ''}
      ${decisionFields(item, locale)}
    </form>`);
}

export function sampleHistoryPage(reader: Reader, now: Date): string {
  const path = `${SAMPLE_PATH}/history`;
  return drawn(reader, path, html`${parts(reader, path)}${decisionTable(sampleDecisions(now, reader.locale), reader.locale)}`);
}

export function sampleCouponsPage(reader: Reader, now: Date): string {
  const { locale } = reader;
  const path = `${SAMPLE_PATH}/coupons`;
  const report = sampleCoupons(now, locale);
  return drawn(reader, path, html`
    ${parts(reader, path)}
    <p>${loc(W.couponsLead, locale)}</p>
    ${couponSettings(report.settings, locale)}
    ${couponMonths(report.months, locale)}`);
}
