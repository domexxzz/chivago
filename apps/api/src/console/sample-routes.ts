/**
 * The addresses behind `sample.ts`. Mounted by `routes.ts`, behind its session
 * check; a tour operator never reaches them (OPERATOR_PATHS).
 *
 * NOTHING HERE WRITES. The form carries no CSRF token because pressing it only
 * works out which words the next page shows.
 */

import { isRejectionReasonKey } from '@chivago/core';
import type { Context, Hono } from 'hono';
import type { DB } from '../db.ts';
import type { HostSession } from '../host-auth.ts';
import { queueStats } from '../review-service.ts';
import type { Locale } from './i18n.ts';
import { SAMPLE_COUNT } from './sample-data.ts';
import { SAMPLE_PATH } from './sample-words.ts';
import { sampleCouponsPage, sampleHistoryPage, sampleJobPage, samplePage, type Reader } from './sample.ts';

interface Deps {
  db: DB;
  currentSession: (c: Context) => HostSession | null;
  localeFor: (c: Context) => Locale;
  canModerate: (s: HostSession) => boolean;
}

/** The job a number in an address names, when it is one of them. */
function jobNumber(text: string | undefined): number | null {
  const n = /^\d$/.test(text ?? '') ? Number(text) : 0;
  return n >= 1 && n <= SAMPLE_COUNT ? n : null;
}

export function mountSample(app: Hono, { db, currentSession, localeFor, canModerate }: Deps): void {
  const reader = (c: Context): Reader => {
    const session = currentSession(c)!;
    return {
      locale: localeFor(c), hostName: session.hostName, reviewer: session.reviewer,
      pendingCount: queueStats(db, session.hostId).pending, canModerate: canModerate(session),
    };
  };
  const toStart = (c: Context) => c.redirect(SAMPLE_PATH, 303);

  app.get('/sample', (c) => {
    const n = jobNumber(c.req.query('job'));
    const pressed = c.req.query('pressed');
    const done = n && (pressed === 'approve' || pressed === 'reject') ? { index: n - 1, pressed } as const : undefined;
    return c.html(samplePage(reader(c), new Date(), done));
  });

  app.get('/sample/history', (c) => c.html(sampleHistoryPage(reader(c), new Date())));

  app.get('/sample/coupons', (c) => {
    const who = reader(c);
    return who.canModerate ? c.html(sampleCouponsPage(who, new Date())) : toStart(c);
  });

  app.get('/sample/job/:n', (c) => {
    const n = jobNumber(c.req.param('n'));
    return n ? c.html(sampleJobPage(reader(c), new Date(), n, c.req.query('need') === 'reason')) : toStart(c);
  });

  app.post('/sample/job/:n', async (c) => {
    const body = await c.req.parseBody();
    const n = jobNumber(c.req.param('n'));
    if (!n) return toStart(c);
    if (body.decision === 'approve') return c.redirect(`${SAMPLE_PATH}?pressed=approve&job=${n}`, 303);
    // As on a real job, a reason or a note will do, and turning somebody down without either is not taken.
    const saidWhy = isRejectionReasonKey(String(body.reason ?? '')) || String(body.note ?? '').trim() !== '';
    return c.redirect(saidWhy
      ? `${SAMPLE_PATH}?pressed=reject&job=${n}` : `${SAMPLE_PATH}/job/${n}?need=reason#decide`, 303);
  });
}
