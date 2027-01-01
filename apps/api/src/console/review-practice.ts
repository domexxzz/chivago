/**
 * Practice for somebody who has never reviewed: five made-up jobs on the real
 * review page, each answered straight after. Pages only - the jobs are in
 * review-practice-jobs.ts and the addresses in review-practice-routes.ts.
 */

import { REJECTION_REASONS, type Localised } from '@chivago/core';
import { html, layout, type Raw } from './html.ts';
import { consoleStrings, formatDateTime, formatNumber, loc, type Locale } from './i18n.ts';
import {
  PRACTICE_COUNT, marksFor, writeGiven, type Answer, type Mark, type PracticeJob,
} from './review-practice-jobs.ts';
import { PRACTICE_PATH, PRACTICE_WORDS as W } from './review-practice-words.ts';
import { decisionFields, photoFigure, proofEvidence } from './views.ts';

export interface Reader { locale: Locale; hostName: string; reviewer: string | null; pendingCount: number; canModerate: boolean }

const MARK_COLOUR: Record<Mark, string> = {
  right: 'var(--color-ok-700)', reason: 'var(--color-warn-700)', wrong: 'var(--color-accent-700)',
};

/** Job `n`'s page, or its answer, with everything answered before it. */
export const practiceAddress = (page: string, given: readonly Answer[] = []): string =>
  `${PRACTICE_PATH}${page}${given.length ? `?given=${writeGiven(given)}` : ''}`;

const filled = (words: Localised, locale: Locale, values: Record<string, number>): string =>
  Object.entries(values).reduce((text, [key, n]) => text.replace(`{${key}}`, formatNumber(n, locale)), loc(words, locale));

const answerWords = (answer: Answer, locale: Locale): string =>
  (answer === 'approve' ? loc(W.approve, locale) : loc(W.reject, locale).replace('{why}', loc(REJECTION_REASONS[answer], locale)));

function drawn(reader: Reader, path: string, title: string, body: Raw): string {
  return layout({ ...reader, title, path, signedIn: true, activeNav: 'queue' }, body);
}

/** Said at the top of every practice job, in a box of its own, so nobody takes one for a real person's. */
const madeUpBox = (n: number, locale: Locale): Raw => html`
  <div role="note" style="margin:0 0 24px;padding:12px 16px;border:2px dashed var(--color-brand-400);border-radius:var(--radius-md)">
    <strong>${filled(W.jobOf, locale, { n, all: PRACTICE_COUNT })}</strong>
    <div class="muted">${loc(W.madeUp, locale)}</div>
  </div>`;

export function practiceStartPage(reader: Reader): string {
  const { locale } = reader;
  return drawn(reader, PRACTICE_PATH, loc(W.title, locale), html`
    <h3>${loc(W.title, locale)}</h3>
    <p style="max-width:60ch">${loc(W.intro, locale)}</p>
    <h4 style="margin-top:28px">${loc(W.ruleHeading, locale)}</h4>
    <ul style="padding-left:20px">${W.rules.map((rule) => html`<li style="margin-top:4px">${loc(rule, locale)}</li>`)}</ul>
    <p class="muted" style="max-width:60ch;margin-top:20px">${loc(W.nothingKept, locale)}</p>
    <p class="actions"><a class="btn btn-primary" style="padding:12px 20px" href="${practiceAddress('/1')}">${loc(W.start, locale)}</a></p>`);
}

export function practiceJobPage(reader: Reader, job: PracticeJob, given: readonly Answer[], needsReason: boolean): string {
  const { locale } = reader;
  const n = given.length + 1;
  return drawn(reader, practiceAddress(`/${n}`, given), filled(W.jobOf, locale, { n, all: PRACTICE_COUNT }), html`
    ${madeUpBox(n, locale)}
    ${proofEvidence(job.item, locale)}
    <form method="post" action="${PRACTICE_PATH}/${n}" id="decide" style="margin-top:32px">
      <input type="hidden" name="given" value="${writeGiven(given)}">
      ${needsReason ? html`<p role="alert" style="color:var(--color-accent-700);max-width:64ch"><strong>${loc(W.needReason, locale)}</strong></p>` : ''}
      ${decisionFields(job.item, locale)}
    </form>`);
}

export function practiceAnswerPage(reader: Reader, jobs: readonly PracticeJob[], given: readonly Answer[]): string {
  const { locale } = reader;
  const n = given.length;
  const job = jobs[n - 1]!;
  const answer = given[n - 1]!;
  const mark = marksFor(given, jobs)[n - 1]!;
  const fact = (label: Localised, words: string): Raw => html`
    <div style="margin-top:16px"><div class="kicker">${loc(label, locale)}</div><div style="max-width:60ch;margin-top:2px">${words}</div></div>`;
  const last = n === PRACTICE_COUNT;
  return drawn(reader, practiceAddress(`/${n}/answer`, given), filled(W.jobOf, locale, { n, all: PRACTICE_COUNT }), html`
    <div class="kicker">${filled(W.jobOf, locale, { n, all: PRACTICE_COUNT })}</div>
    <h3 data-mark="${mark}" style="margin-top:6px;color:${MARK_COLOUR[mark]}">${loc(W[mark], locale)}</h3>
    <div class="photos">${job.item.photos.map((photo) => photoFigure(photo, job.item, locale))}</div>
    ${fact(consoleStrings.submitted, formatDateTime(job.item.submittedAt, locale))}
    ${mark === 'right' ? '' : fact(W.yours, answerWords(answer, locale))}
    ${fact(W.answer, answerWords(job.right, locale))}
    ${fact(W.because, loc(job.because, locale))}
    ${fact(W.lesson, loc(job.lesson, locale))}
    <p class="actions"><a class="btn btn-primary" style="padding:12px 20px"
      href="${practiceAddress(last ? '/done' : `/${n + 1}`, given)}">${loc(last ? W.seeScore : W.next, locale)}</a></p>`);
}

export function practiceDonePage(reader: Reader, jobs: readonly PracticeJob[], given: readonly Answer[]): string {
  const { locale } = reader;
  const marks = marksFor(given, jobs);
  const right = marks.filter((mark) => mark === 'right').length;
  const ready = right === PRACTICE_COUNT;
  const score = filled(W.score, locale, { right, all: PRACTICE_COUNT });
  return drawn(reader, practiceAddress('/done', given), score, html`
    <h3>${score}</h3>
    <p style="max-width:60ch">${loc(ready ? W.allRight : W.notAllRight, locale)}</p>
    <p class="muted" style="max-width:60ch">${loc(W.writeDown, locale)}</p>
    ${marks.map((mark, i) => html`
      <div class="row" style="flex-direction:row">
        <div class="code" aria-hidden="true">${formatNumber(i + 1, locale)}</div>
        <div style="flex:1;min-width:0">
          <strong style="color:${MARK_COLOUR[mark]}">${loc(W[mark], locale)}</strong>
          <div class="muted">${loc(W.answer, locale)}: ${answerWords(jobs[i]!.right, locale)}</div>
          <a href="${practiceAddress(`/${i + 1}/answer`, given.slice(0, i + 1))}"
            style="display:inline-block;padding:10px 0">${loc(W.seeAnswer, locale)}</a>
        </div>
      </div>`)}
    <h4 style="margin-top:32px">${loc(W.moreHeading, locale)}</h4>
    <ul style="padding-left:20px;max-width:64ch">${W.more.map((more) => html`<li style="margin-top:6px">${loc(more, locale)}</li>`)}</ul>
    <p class="actions">
      <a class="btn ${ready ? 'btn-primary' : 'btn-secondary'}" style="padding:12px 20px" href="/console">${loc(W.toQueue, locale)}</a>
      <a class="btn ${ready ? 'btn-secondary' : 'btn-primary'}" style="padding:12px 20px" href="${PRACTICE_PATH}">${loc(W.again, locale)}</a>
    </p>`);
}
