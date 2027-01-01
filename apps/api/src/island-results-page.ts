/**
 * The island's results, for anybody with the address.
 *
 * ONE MARK IS ONE JOB. "Seven cups" drawn as seven cups can be checked by eye
 * and is what somebody remembers; a bar or a percentage is not. The marks are
 * green because green in this product means one thing, that a person checked
 * it (packages/tokens).
 *
 * WHAT IS NOT KNOWN HAS ITS OWN PLACE ON THE PAGE, under the figures and not
 * in a footnote, because a reader fills a silence with a guess.
 */
import type { QuestDeed } from '@chivago/core';

import { esc, SHARE_CARD } from './guide-pages.ts';
import type { IslandResults, ResultCounts } from './island-results-service.ts';
import {
  DEEDS, givenLine, howCounted, JOBS_PASSED, momentName, monthName, NOT_COLLECTED, PEOPLE, RESULT_LANGS, weighedLine, WORDS,
  type ResultLang,
} from './island-results-words.ts';

export const resultsPath = (lang: ResultLang): string => `/results/${lang}`;
export const resultsCsvPath = (lang: ResultLang): string => `/results/${lang}/monthly.csv`;

/** More marks than this stop being countable, and a phone has to draw them. */
const MARKS_SHOWN = 60;

/** 24 by 24, in the colour of the text around them. */
const MARKS: Readonly<Record<QuestDeed | 'coupon', string>> = {
  cup: '<path d="M6 7h12l-1.3 13.2a2 2 0 0 1-2 1.8H9.3a2 2 0 0 1-2-1.8z"/><rect x="5" y="4" width="14" height="2.4" rx="1.2"/>',
  walk: '<path d="M8.2 2.5c2 0 3.3 2 3.3 4.6 0 2-.6 3.4-.8 4.7l-4.7.5C5.6 10.7 5 9.3 5 7.2 5 4.5 6.2 2.5 8.2 2.5zM6.2 13.7l4.4-.5c.2 1.9-.5 3.1-2 3.2-1.4.2-2.3-.9-2.4-2.7z"/><path d="M15.8 7.5c2 0 3.2 2 3.2 4.7 0 2.1-.6 3.5-1 5.1l-4.7-.5c-.2-1.3-.8-2.7-.8-4.7 0-2.6 1.3-4.6 3.3-4.6zM17.8 18.7c-.1 1.8-1 2.9-2.4 2.7-1.5-.1-2.2-1.3-2-3.2z"/>',
  cleanup: '<path d="M9 6.5 7.5 3h9L15 6.5z"/><path d="M8.8 7.5h6.4c3 2.2 4.8 5.4 4.8 8.9 0 3.4-2.3 5.1-8 5.1s-8-1.7-8-5.1c0-3.5 1.8-6.7 4.8-8.9z"/>',
  other: '<path d="M12 2.5a7 7 0 0 0-7 7c0 5 7 12 7 12s7-7 7-12a7 7 0 0 0-7-7zm0 9.6a2.7 2.7 0 1 1 0-5.4 2.7 2.7 0 0 1 0 5.4z"/>',
  coupon: '<path d="M3 6.5h18v3.6a2 2 0 0 0 0 3.8v3.6H3v-3.6a2 2 0 0 0 0-3.8z"/>',
};

const STYLE = `
:root{--ground:#E6F3F8;--sheet:#fff;--ink:#0e2a4f;--soft:#4d6480;--line:#d3e3ec;--checked:#25874c;--link:#005f94;--faint:#b9ccd8}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--ground);color:var(--ink);font:17px/1.65 "Noto Sans Thai","Leelawadee UI",Thonburi,system-ui,-apple-system,sans-serif}
a{color:var(--link)}
a:focus-visible,.scroll:focus-visible{outline:3px solid var(--link);outline-offset:3px;border-radius:4px}
.wrap{max-width:720px;margin:0 auto;padding-left:max(20px,env(safe-area-inset-left,0px));padding-right:max(20px,env(safe-area-inset-right,0px))}
.top{display:flex;justify-content:space-between;padding-top:18px;font-weight:600}
.top a{text-decoration:none;padding:8px 0}
h1{font-size:clamp(2rem,1.5rem + 2.6vw,2.9rem);line-height:1.25;margin:26px 0 8px;text-wrap:balance}
h2{font-size:1.25rem;line-height:1.4;margin:44px 0 10px}
p{margin:0 0 10px;max-width:60ch}
.soft{color:var(--soft)}
.lead{font-size:1.25rem;font-weight:600;margin-top:20px}
.lead b{font-size:1.7rem}
.practice{background:#fff3d6;border:1px solid #e0b95a;border-radius:12px;padding:12px 16px;margin:18px 0}
.sheet{background:var(--sheet);border-radius:22px;margin-top:22px;padding:6px 22px}
.deed{padding:22px 0;border-top:1px solid var(--line)}
.deed:first-child{border-top:0}
.deed p{margin:0}
.many{font-size:1.35rem;font-weight:700;line-height:1.2}
.many b{font-size:2.9rem;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.marks{display:flex;flex-wrap:wrap;gap:7px;margin-top:12px;color:var(--checked);font-weight:600}
.marks svg{width:28px;height:28px;fill:currentColor}
.nothing .many{color:var(--soft);font-weight:600}
.nothing .marks{color:var(--faint)}
.coming li{display:flex;gap:14px;align-items:center}
.coming svg{width:28px;height:28px;flex:none;fill:var(--faint)}
.months{padding:6px 12px}
.scroll{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}
th,td{padding:10px 2px;text-align:right;border-top:1px solid var(--line);white-space:nowrap}
th:first-child{text-align:left;padding-left:0}
tbody th{font-weight:400}
thead th{border-top:0;font-size:12px;font-weight:600;color:var(--soft);padding-top:6px;padding-bottom:6px}
thead .group{text-align:center}
thead tr+tr th:first-child{text-align:right;padding-left:2px}
tfoot th,tfoot td{font-weight:700}
.split{border-left:1px solid var(--line)}
ul{margin:0;padding:0;list-style:none}
li{padding:10px 0;border-top:1px solid var(--line)}
li:first-child{border-top:0}
.go{display:inline-block;background:var(--link);color:#fff;text-decoration:none;font-weight:600;border-radius:999px;padding:12px 24px;margin:34px 0 46px}
.file{margin-top:14px}
`.trim();

const number = (n: number): string => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
const mark = (kind: QuestDeed | 'coupon'): string => `<svg viewBox="0 0 24 24" aria-hidden="true">${MARKS[kind]}</svg>`;

function deed(lang: ResultLang, kind: QuestDeed | 'coupon', n: number, more: string | null): string {
  const { unit, what } = DEEDS[kind];
  const rest = n - MARKS_SHOWN;
  const marks = mark(kind).repeat(Math.max(1, Math.min(n, MARKS_SHOWN))) + (rest > 0 ? `<span aria-hidden="true">+${number(rest)}</span>` : '');
  return `<section class="deed${n === 0 ? ' nothing' : ''}">`
    + `<p class="many">${n === 0 ? esc(WORDS.none[lang]) : `<b>${number(n)}</b> ${esc(unit[lang](n))}`}</p>`
    + `<p>${esc(what[lang])}</p>`
    + (more ? `<p class="soft">${esc(more)}</p>` : '')
    + `<div class="marks">${marks}</div></section>`;
}

const ORDER = ['cup', 'walk', 'cleanup', 'other', 'coupon'] as const;

function deeds(lang: ResultLang, { passed, deeds: done, weightKg, weighed, couponsGiven, couponsUsed }: ResultCounts): string {
  // Before anything is done, "none yet" five times over says less than what is coming.
  if (passed === 0 && couponsUsed === 0) {
    return `<h2>${esc(WORDS.willCount[lang])}</h2><div class="sheet"><ul class="coming">${ORDER
      .map((kind) => `<li>${mark(kind)}<span>${esc(DEEDS[kind].what[lang])}</span></li>`).join('')}</ul></div>`;
  }
  const more: Partial<Record<(typeof ORDER)[number], string | null>> = {
    cleanup: weighedLine(lang, weightKg, weighed, done.cleanup),
    coupon: givenLine(lang, couponsGiven),
  };
  return `<div class="sheet">${ORDER
    .map((kind) => deed(lang, kind, kind === 'coupon' ? couponsUsed : done[kind], more[kind] ?? null)).join('')}</div>`;
}

function monthTable(lang: ResultLang, { months, total }: IslandResults): string {
  const w = (key: keyof typeof WORDS): string => esc(WORDS[key][lang]);
  const cells = (c: ResultCounts): string =>
    [c.sent, c.passed, c.refused, c.waiting].map((n) => `<td>${number(n)}</td>`).join('')
    + `<td class="split">${number(c.couponsGiven)}</td><td>${number(c.couponsUsed)}</td>`;
  return `<div class="sheet months"><div class="scroll" role="region" tabindex="0" aria-labelledby="by-month"><table aria-labelledby="by-month">`
    + `<thead><tr><th rowspan="2" scope="col">${w('month')}</th><th colspan="4" class="group" scope="colgroup">${w('jobs')}</th>`
    + `<th colspan="2" class="group split" scope="colgroup">${w('coupons')}</th></tr>`
    + `<tr>${(['sent', 'passed', 'refused', 'waiting'] as const).map((key) => `<th scope="col">${w(key)}</th>`).join('')}`
    + `<th class="split" scope="col">${w('given')}</th><th scope="col">${w('used')}</th></tr></thead>`
    + `<tbody>${months.map((m) => `<tr><th scope="row">${esc(monthName(m.month, lang))}</th>${cells(m)}</tr>`).join('')}</tbody>`
    + (months.length > 1 ? `<tfoot><tr><th scope="row">${w('total')}</th>${cells(total)}</tr></tfoot>` : '')
    + `</table></div></div>`;
}

const listOf = (items: readonly string[]): string =>
  `<div class="sheet"><ul>${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul></div>`;

function lead(lang: ResultLang, { passed, people }: ResultCounts): string {
  if (passed === 0) {
    return `<p class="lead">${esc(WORDS.noneYet[lang])}</p><p class="soft">${esc(WORDS.noneYetMore[lang])}</p>`;
  }
  return `<p class="lead"><b>${number(passed)}</b> ${esc(JOBS_PASSED[lang](passed))} `
    + `${lang === 'th' ? 'จาก' : 'by'} <b>${number(people)}</b> ${esc(PEOPLE[lang](people))}</p>`;
}

export function resultsPage(origin: string, lang: ResultLang, results: IslandResults, practice: boolean): string {
  const w = (key: keyof typeof WORDS): string => esc(WORDS[key][lang]);
  const other = RESULT_LANGS.find((l) => l !== lang) ?? lang;
  const alternates = RESULT_LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${esc(origin + resultsPath(l))}">`).join('');
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">`
    + `<title>${w('title')} · ChivarGo</title><meta name="description" content="${w('lede')}">`
    + `<meta name="robots" content="noindex,follow"><link rel="canonical" href="${esc(origin + resultsPath(lang))}">${alternates}`
    + `<meta name="theme-color" content="#E6F3F8"><meta property="og:site_name" content="ChivarGo">`
    + `<meta property="og:title" content="${w('title')}"><meta property="og:description" content="${w('lede')}">`
    + `<meta property="og:image" content="${esc(origin + SHARE_CARD)}"><style>${STYLE}</style></head><body>`
    + `<div class="wrap"><nav class="top"><a href="/">ChivarGo</a><a href="${resultsPath(other)}" hreflang="${other}" lang="${other}">${w('otherLang')}</a></nav>`
    + `<main><h1>${w('title')}</h1><p>${w('lede')}</p>`
    + (practice ? `<p class="practice" role="note">${w('practice')}</p>` : '')
    + lead(lang, results.total)
    + `<p class="soft">${w('asOf')} ${esc(momentName(results.asOf, lang))}</p>`
    + deeds(lang, results.total)
    + `<h2 id="by-month">${w('byMonth')}</h2>${monthTable(lang, results)}`
    + `<p class="file"><a href="${resultsCsvPath(lang)}" download>${w('download')}</a> <span class="soft">${w('downloadNote')}</span></p>`
    + `<h2>${w('notCollected')}</h2>${listOf(NOT_COLLECTED.map((item) => item[lang]))}`
    + `<h2>${w('howCounted')}</h2>${listOf(howCounted(lang, results.unchecked))}`
    + `<a class="go" href="/?area=koh-sichang&amp;screen=quests">${w('doOne')}</a>`
    + `</main></div></body></html>\n`;
}
