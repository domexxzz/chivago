/** The routes behind `quest-coupons.ts`. Mounted by `routes.ts`, behind its session check. */

import type { Context, Hono } from 'hono';
import type { Bilingual } from '@chivago/core';
import type { DB } from '../db.ts';
import { fenceOff } from '../fence.ts';
import type { HostSession } from '../host-auth.ts';
import { shopMonthsCsv } from '../island-results-csv.ts';
import { islandShopMonths } from '../island-results-service.ts';
import { listOrganisations } from '../organisation-service.ts';
import {
  QuestCouponRefused, offerableRewards, questCouponReport, setQuestCoupon, stopQuestCoupon,
} from '../quest-coupon-service.ts';
import { listQuests } from '../repo.ts';
import type { Locale } from './i18n.ts';
import { EMPTY_COUPON_FORM, questCouponsPage, type QuestCouponForm } from './quest-coupons.ts';
import { messagePage } from './views.ts';

interface Deps {
  db: DB;
  currentSession: (c: Context) => HostSession | null;
  localeFor: (c: Context) => Locale;
  canModerate: (s: HostSession) => boolean;
  csrfFor: (s: HostSession) => string;
  csrfValid: (s: HostSession, submitted: unknown) => boolean;
}

const PAGE = '/console/quest-coupons';

const readForm = (body: Record<string, unknown>): QuestCouponForm => Object.fromEntries(
  (Object.keys(EMPTY_COUPON_FORM) as (keyof QuestCouponForm)[]).map((key) => [key, String(body[key] ?? '').trim().slice(0, 200)]),
) as unknown as QuestCouponForm;

/** An empty number box is not a zero: `Number('')` is. */
const number = (value: string): number => (value === '' ? Number.NaN : Number(value));

export function mountQuestCoupons(app: Hono, deps: Deps): void {
  const { db, currentSession, localeFor, canModerate, csrfFor, csrfValid } = deps;

  const draw = (c: Context, session: HostSession, shown: { form?: QuestCouponForm; problem?: Bilingual } = {}) =>
    c.html(questCouponsPage({
      locale: localeFor(c), hostName: session.hostName, reviewer: session.reviewer, csrf: csrfFor(session),
      quests: listQuests(db).map(({ id, name }) => ({ id, name })),
      rewards: offerableRewards(db), funders: listOrganisations(db), report: questCouponReport(db), ...shown,
    }), shown.problem ? 400 : 200);

  /** A moderator, a page that is still theirs, then the act. */
  const act = (path: string, run: (args: { by: string; id: string; body: Record<string, unknown> }) => void) =>
    app.post(path, async (c) => {
      const session = currentSession(c)!;
      if (!canModerate(session)) return c.text('Not found', 404);
      const body = await c.req.parseBody();
      if (!csrfValid(session, body.csrf)) {
        return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', PAGE), 403);
      }
      try {
        run({ by: session.reviewer ?? session.hostName, id: c.req.param('id') ?? '', body });
      } catch (err) {
        if (!(err instanceof QuestCouponRefused)) throw err;
        return draw(c, session, { form: readForm(body), problem: err.problem });
      }
      return c.redirect(PAGE, 303);
    });

  app.get('/quest-coupons', (c) => {
    const session = currentSession(c)!;
    return canModerate(session) ? draw(c, session) : c.text('Not found', 404);
  });

  app.get('/quest-coupons/monthly.csv', (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    return c.body(shopMonthsCsv(islandShopMonths(db, { countUnchecked: fenceOff() }), localeFor(c) === 'th' ? 'th' : 'en'), 200, {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="koh-sichang-coupons-by-shop.csv"',
      'cache-control': 'private, no-store',
    });
  });

  act('/quest-coupons', ({ by, body }) => {
    const form = readForm(body);
    setQuestCoupon(db, {
      questId: form.questId, offerId: form.offerId, limit: number(form.limit), expiresDays: number(form.expiresDays),
      fundedByOrg: form.fundedByOrg || null, shopAgreed: body.shopAgreed === 'yes',
    }, by);
  });
  act('/quest-coupons/:id/stop', ({ by, id }) => { stopQuestCoupon(db, id, by); });
}
