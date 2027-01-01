/**
 * `/results`: what was done on the island, with no account needed to read it.
 *
 * Mounted beside the guide, above everything that hands a visitor an account.
 */
import type { Hono } from 'hono';

import type { DB } from './db.ts';
import { fenceOff } from './fence.ts';
import type { AppEnv } from './http.ts';
import { resultsCsv } from './island-results-csv.ts';
import { resultsPage, resultsPath } from './island-results-page.ts';
import { islandResults, type IslandResults } from './island-results-service.ts';
import { isResultLang, type ResultLang } from './island-results-words.ts';

const DEFAULT_LANG: ResultLang = 'th';

/**
 * How long one count is given to everybody who asks. Short, unlike the guide's
 * five minutes: somebody who has just had a job passed opens this page to see
 * it there. Not nought: the page is open to anybody, every row is read to make
 * it, and one process answers all of the app.
 */
export const HELD_MS = 10_000;

const HEADERS = { 'cache-control': `public, max-age=${HELD_MS / 1000}`, 'x-content-type-options': 'nosniff' } as const;

interface Held { at: number; countUnchecked: boolean; results: IslandResults }

/** One per database: tests open one each, and must not read another's. */
const heldBy = new WeakMap<DB, Held>();

function currentResults(db: DB, countUnchecked: boolean, now = Date.now()): IslandResults {
  const held = heldBy.get(db);
  if (held && held.countUnchecked === countUnchecked && now >= held.at && now - held.at < HELD_MS) return held.results;
  const results = islandResults(db, { countUnchecked });
  heldBy.set(db, { at: now, countUnchecked, results });
  return results;
}

export function mountIslandResults(app: Hono<AppEnv>, database: () => DB): void {
  const read = () => currentResults(database(), fenceOff());

  app.get('/results', (c) => c.redirect(resultsPath(DEFAULT_LANG), 302));
  app.get('/results/', (c) => c.redirect(resultsPath(DEFAULT_LANG), 302));

  app.get('/results/:lang', (c) => {
    const lang = c.req.param('lang');
    if (!isResultLang(lang)) return c.text('No such page', 404);
    const origin = process.env.CHIVAGO_PUBLIC_URL ?? new URL(c.req.url).origin;
    return c.html(resultsPage(origin, lang, read(), fenceOff()), 200, HEADERS);
  });

  app.get('/results/:lang/monthly.csv', (c) => {
    const lang = c.req.param('lang');
    if (!isResultLang(lang)) return c.text('No such file', 404);
    const results = read();
    return c.body(resultsCsv(results, lang, fenceOff()), 200, {
      ...HEADERS,
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="koh-sichang-results-${results.months[0]?.month ?? 'all'}-${lang}.csv"`,
    });
  });
}
