/**
 * The addresses behind `review-practice.ts`. Mounted by `routes.ts`, behind
 * its session check; a tour operator never reaches them (OPERATOR_PATHS).
 *
 * NOTHING HERE WRITES. The form carries no CSRF token because pressing it
 * changes nothing: it only works out the address of the answer. What was
 * answered so far is in that address, and an address that does not add up
 * goes back to the start rather than guessing.
 */

import type { Context, Hono } from 'hono';
import type { DB } from '../db.ts';
import type { HostSession } from '../host-auth.ts';
import { queueStats } from '../review-service.ts';
import type { Locale } from './i18n.ts';
import { PRACTICE_COUNT, practiceJobs, readGiven, type Answer } from './review-practice-jobs.ts';
import { PRACTICE_PATH } from './review-practice-words.ts';
import {
  practiceAddress, practiceAnswerPage, practiceDonePage, practiceJobPage, practiceStartPage, type Reader,
} from './review-practice.ts';

interface Deps {
  db: DB;
  currentSession: (c: Context) => HostSession | null;
  localeFor: (c: Context) => Locale;
  canModerate: (s: HostSession) => boolean;
}

export function mountReviewPractice(app: Hono, { db, currentSession, localeFor, canModerate }: Deps): void {
  const reader = (c: Context): Reader => {
    const session = currentSession(c)!;
    return {
      locale: localeFor(c), hostName: session.hostName, reviewer: session.reviewer,
      pendingCount: queueStats(db, session.hostId).pending, canModerate: canModerate(session),
    };
  };
  const toStart = (c: Context) => c.redirect(PRACTICE_PATH, 303);
  /** The job in the address, when it is one of them. */
  const jobNumber = (c: Context): number | null => {
    const n = c.req.param('n') ?? '';
    return /^\d$/.test(n) && Number(n) >= 1 && Number(n) <= PRACTICE_COUNT ? Number(n) : null;
  };
  /** The answers in the address, when there are exactly as many as this page needs. */
  const answers = (text: string | undefined, count: number): Answer[] | null => {
    const given = readGiven(text);
    return given?.length === count ? given : null;
  };

  app.get('/practice', (c) => c.html(practiceStartPage(reader(c))));

  app.get('/practice/done', (c) => {
    const given = answers(c.req.query('given'), PRACTICE_COUNT);
    return given ? c.html(practiceDonePage(reader(c), practiceJobs(new Date()), given)) : toStart(c);
  });

  app.get('/practice/:n', (c) => {
    const n = jobNumber(c);
    const given = n && answers(c.req.query('given'), n - 1);
    if (!n || !given) return toStart(c);
    return c.html(practiceJobPage(reader(c), practiceJobs(new Date())[n - 1]!, given, c.req.query('need') === 'reason'));
  });

  app.post('/practice/:n', async (c) => {
    const body = await c.req.parseBody();
    const n = jobNumber(c);
    const given = n && answers(String(body.given ?? ''), n - 1);
    if (!n || !given) return toStart(c);
    const answer = readGiven(body.decision === 'approve' ? 'approve' : String(body.reason ?? ''))?.[0];
    // As on a real job, turning somebody down without saying why is not taken.
    // `#decide` lands on the words that say so, which are a long way down a phone.
    if (!answer || (body.decision !== 'approve' && answer === 'approve')) {
      return c.redirect(`${practiceAddress(`/${n}`, given)}${given.length ? '&' : '?'}need=reason#decide`, 303);
    }
    return c.redirect(practiceAddress(`/${n}/answer`, [...given, answer]), 303);
  });

  app.get('/practice/:n/answer', (c) => {
    const n = jobNumber(c);
    const given = n && answers(c.req.query('given'), n);
    return n && given ? c.html(practiceAnswerPage(reader(c), practiceJobs(new Date()), given)) : toStart(c);
  });
}
