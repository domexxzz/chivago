/**
 * Host console routes.
 *
 * Mounted at /console. Session-cookie authenticated, host-scoped, and the only
 * human-facing way to release points.
 */

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';

import type { DB } from '../db.ts';
import { MODERNIST_CSS } from './stylesheet.ts';
import {
  login, logout, pruneSessions, readCookie, resolveSession,
  SESSION_COOKIE, SESSION_TTL_MS, type HostSession,
} from '../host-auth.ts';
import {
  DEBRIS_KINDS,
  applicationProblems, esgReport, islandDateKey, isListingKind, isRejectionReasonKey,
  scrapBuyerProblems,
  sponsorOutcome,
  type EsgPeriod, type ListingKind, type Sponsor, type Sponsorship,
} from '@chivago/core';
import { listQuests } from '../repo.ts';
import { acceptInvite, HostInviteRefused, readInvite } from '../host-invite-service.ts';
import { inviteClosedPage, invitePage, inviteWelcomePage } from './invite.ts';
import { sponsorPage } from './sponsor.ts';
import { esgPage } from './esg.ts';
import { coastalPage } from './coastal.ts';
import { questsPage } from './quests.ts';
import { mountQuestDesk } from './quest-desk-routes.ts';
import { mountQuestCoupons } from './quest-coupon-routes.ts';
import { mountDebrisDesk } from './debris-desk-routes.ts';
import { debrisDeskScope } from '../debris-desk-service.ts';
import { reviewDeclaredPage } from './review-declared.ts';
import {
  InvalidCountersignature, countersignaturesFor, recordCountersignature, withdrawCountersignature,
} from '../countersign-service.ts';
import {
  InvalidStatementUse, declareUse, usesOf, withdrawUse,
} from '../statement-use-service.ts';
import {
  InvalidPlanLock, lockFor, lockPlan, planDigest, planOf, supersedePlan,
} from '../plan-lock-service.ts';
import {
  InvalidAdjustment, adjustmentById, adjustmentsForQuests, resumeClaim, standDown, voidAdjustment,
} from '../adjustment-service.ts';
import { InvalidIntent, preflightFor, setIntent } from '../indicator-service.ts';
import {
  InvalidInquiry, MIN_ANSWERS_FOR_RESPONSE_TIME, answerInquiry,
  cancelBooking, declineInquiry, inquiriesForOperator, isExampleOperator, listingsOf,
  medianResponseHours, recordBooking,
} from '../inquiry-service.ts';
import { inquiriesPage } from './inquiries.ts';
import {
  accommodationCalendar, accommodationGalleryOf, propertiesOf as accommodationPropertiesOf,
  reservationsOf, roomTypesOf,
} from '../accommodation-service.ts';
import { bookingNewsSummary } from '../accommodation-news.ts';
import { mountAccommodationRoutes } from './accommodation-routes.ts';
import { mountListingRoutes } from './listing-routes.ts';
import { kpiReading } from '../kpi-service.ts';
import { statementMissingPage, statementPage } from './statement.ts';
import { storiesPage } from './stories.ts';
import { decidedStories, fetchStoryMedia, pendingStories, reviewStory, setStoriesOpen, storiesOpen } from '../story-service.ts';
import {
  InvalidPeriod, draftStatement, issueStatement, readStatement, statementsFor,
} from '../statement-service.ts';
import { activityInPeriod } from '../esg-service.ts';
import { coastalCalibration, recordDriftRun } from '../coastal-calibration.ts';
import { publishedDriftRun } from '../drift-sidecar.ts';
import { evidenceFor } from '../evidence-service.ts';
import { evidenceCsv, evidencePage } from './evidence.ts';
import {
  InvalidTreeRecord, recordTreePlanting, setTreeCommitment, treeCommitmentsFor,
} from '../tree-impact-service.ts';
import {
  addOrganisation, addSponsorship, basisFor, InvalidFunding, listOrganisations, organisationById,
  recordPayment, removeSponsorship, sponsorshipsFor, UnknownOrganisation,
} from '../organisation-service.ts';
import { organisationsPage } from './organisations.ts';
import {
  InvalidApplication, approveApplication, decidedApplications, pendingApplications,
  rejectApplication, submitApplication,
} from '../operator-application-service.ts';
import { applicationsPage, applyPage, applySentPage } from './applications.ts';
import { applyBuyerPage, applyBuyerSentPage, scrapBuyersPage } from './scrap-buyers.ts';
import {
  InvalidScrapBuyer, approveScrapBuyer, decidedScrapBuyers, pendingScrapBuyers,
  rejectScrapBuyer, submitScrapBuyer,
} from '../scrap-buyer-service.ts';
import { pendingQueue, queueStats, recentDecisions, reviewItem } from '../review-service.ts';
import {
  DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, localeFromAcceptLanguage, type Locale,
} from './i18n.ts';
import { readAdventureEvidencePhotoForHost, readPhotoForHost } from '../uploads.ts';
import { questCountsFor, resolveVerification } from '../quest-service.ts';
import { recordAssistAtDecision } from '../assist-service.ts';
import {
  adventureReviewPage, assistFragment, assistPending, detailPage, historyPage, loginPage, messagePage, queuePage,
} from './views.ts';
import { sosDeskPage } from './sos-desk.ts';
import { acknowledgeAlert, liveAlerts, recentAlerts, resolveAlert } from '../sos-service.ts';
import { escalationsFor } from '../escalation-service.ts';
import { summarise } from '../position-service.ts';
import {
  declineAppeal, dismissReports, filteredLog, hideReview, moderationCounts,
  moderationQueue, restoreReview,
  type ModerationAction, type ModerationFilter,
} from '../place-review-service.ts';
import { auditLogPage, batchesPage, moderationPage } from './moderation.ts';
import {
  approveBatch, cancelBatch, pendingBatches, previewBatch, proposeBatch,
  SameApprover,
} from '../batch-service.ts';
import {
  BATCH_PREVIEW, DECLARED_MEASURED_BY, INDICATOR_RULES, UNKNOWN_FACTS,
  assess, isFramework, isQuestMeasure, measureFromUnit, parseDeclaredCsv, planStanding,
  reconcile, reviewDeclared,
  type ActivityFacts, type KpiMeasure, type Placement,
} from '@chivago/core';
import { clientAddress } from '../client-address.ts';
import { flaggedModerators, moderatorWatch } from '../moderator-watch.ts';
import { mediaBytes } from '../media-store.ts';
import { isModerationReasonKey } from '@chivago/core';
import {
  InvalidAdminAction, adminCounts, adminPlaces, adminPosts, adminUsers, adminWriters, editAdminUser,
  grantToUser, grantableItems, saveAdminPlace, setPlaceHidden, setPostHidden, setWritesFor,
} from '../admin-service.ts';
import { adminPage } from './admin.ts';
import { adventureCmsPage } from './adventure-cms.ts';
import { seasonCmsPage } from './season-cms.ts';
import { BoatDeskRefused, boatsWaiting, decideBoat } from '../boat-desk-service.ts';
import { boatChecksPage } from './boat-checks.ts';
import {
  AdventureCmsError, addAdventureChapter, addAdventureNode, adventureContentDetail,
  cloneAdventureToDraft, createAdventureContent, listAdventureContent, setAdventureContentStatus,
  type AdventureCmsStatus,
} from '../adventure-cms-service.ts';
import {
  SeasonError, addSeasonItem, bindSeasonQuest, createSeason, listSeasonsForAdmin, setSeasonStatus,
} from '../season-service.ts';
import type { SeasonStatus } from '@chivago/core';
import {
  ActivityVerificationError, createActivityQr, pendingEvidenceForHost, reviewEvidence,
  qrCodesForHost, revokeActivityQr, setPolicy,
} from '../activity-verification-service.ts';

/**
 * CSRF token, derived from the session token.
 *
 * The cookie is already SameSite=Strict, which blocks the cross-site form post
 * this defends against. This is the second layer: SameSite is a browser
 * behaviour, and browsers vary.
 */
const csrfFor = (session: HostSession): string =>
  Buffer.from(session.token).toString('base64url').slice(0, 32);

const csrfValid = (session: HostSession, submitted: unknown): boolean => {
  const expected = Buffer.from(csrfFor(session));
  const actual = Buffer.from(String(submitted ?? ''));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
};

/**
 * The three forms a stranger can send are a few short fields. They are read
 * before the attempt is counted, so what is read has a ceiling.
 */
const publicForm = bodyLimit({
  maxSize: 256 * 1024,
  onError: (c) => c.text('ข้อมูลที่ส่งมาใหญ่เกินไป · That form is too large.', 413),
});

const LOGIN_ATTEMPTS_PER_WINDOW = Number(process.env.CHIVAGO_LOGIN_ATTEMPTS ?? 10);
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const loginAttempts = new Map<string, number[]>();

/**
 * FAILED attempts are what is counted. A reviewer who signs in every morning
 * is not the problem; somebody trying keys is, and a correct sign-in clears
 * the slate for its address because the person at the keyboard has just
 * proved who they are.
 */
export function loginBlocked(address: string, now = Date.now()): boolean {
  const recent = (loginAttempts.get(address) ?? []).filter((t) => now - t < LOGIN_WINDOW_MS);
  loginAttempts.set(address, recent);
  return recent.length >= LOGIN_ATTEMPTS_PER_WINDOW;
}

export function noteLoginFailure(address: string, now = Date.now()): void {
  const recent = (loginAttempts.get(address) ?? []).filter((t) => now - t < LOGIN_WINDOW_MS);
  recent.push(now);
  loginAttempts.set(address, recent);
}

export const clearLoginFailures = (address: string): void => { loginAttempts.delete(address); };

/** Test seam: forget every address. */
export const __resetLoginAttemptsForTests = (): void => { loginAttempts.clear(); };

/**
 * The public application form's limit (docs/67).
 *
 * Counted per address and over an hour, not per quarter hour, because the
 * thing being protected is different: a sign-in costs CPU, while this costs a
 * moderator's attention. A queue with four hundred invented businesses in it
 * is a queue the real one at the bottom never gets read out of.
 *
 * EVERY submission counts, not only the refused ones. A bot that fills the
 * fields correctly is exactly the case worth slowing down.
 */
const APPLY_PER_HOUR = Number(process.env.CHIVAGO_APPLY_LIMIT ?? 6);
const APPLY_WINDOW_MS = 60 * 60 * 1000;
const applyAttempts = new Map<string, number[]>();

export function applyBlocked(address: string, now = Date.now()): boolean {
  const recent = (applyAttempts.get(address) ?? []).filter((t) => now - t < APPLY_WINDOW_MS);
  applyAttempts.set(address, recent);
  return recent.length >= APPLY_PER_HOUR;
}

export function noteApplyAttempt(address: string, now = Date.now()): void {
  const recent = (applyAttempts.get(address) ?? []).filter((t) => now - t < APPLY_WINDOW_MS);
  recent.push(now);
  applyAttempts.set(address, recent);
}

/** Test seam: forget every address. */
export const __resetApplyAttemptsForTests = (): void => { applyAttempts.clear(); };

export interface ConsoleHooks {
  /** Runs after a proof decision commits. The server uses it to flush pushes. */
  afterDecision?: () => void;
}

export function consoleRoutes(database: DB | (() => DB), hooks: ConsoleHooks = {}): Hono {
  /*
    `server.ts` receives its database after import (Node opens a file; Workers
    supply Durable Object storage). A plain argument would capture the
    pre-initialisation `undefined` forever. Tests still pass a concrete DB;
    production passes a getter and this proxy resolves it on every operation.
  */
  const db: DB = typeof database === 'function'
    ? new Proxy({} as DB, {
      get(_target, property) {
        const current = database();
        const value = Reflect.get(current as object, property);
        return typeof value === 'function' ? value.bind(current) : value;
      },
    })
    : database;
  const app = new Hono();

  /**
   * The Modernist stylesheet, so the console looks like the product.
   *
   * RESOLVED FROM THIS FILE, NOT FROM THE WORKING DIRECTORY. It was
   * `join(process.cwd(), 'public', ...)`, which is only right when the server
   * is started from `apps/api` - which is what `pnpm api` does, and is why
   * this looked fine for months. The Dockerfile sets `WORKDIR /repo` and runs
   * `apps/api/src/server.ts`, so on the pilot this read `/repo/public/...`,
   * threw ENOENT, and answered 500. Every console page has been served
   * unstyled in production since the console shipped.
   *
   * It is not a cosmetic failure. `html.ts` styles its inputs with
   * `border: 2px solid var(--color-text)`; with no stylesheet the custom
   * property is undefined, the whole shorthand is invalid, and the border
   * computes to none - so on /console/apply the first three required fields
   * were invisible to the business trying to fill them in.
   */
  /*
    Served from the bundle, not from disk.

    It was a `readFileSync` of `public/modernist.css`, which is fine on one
    machine and impossible on Cloudflare Workers - there is no disk, and the
    route answered 503 there. That is not cosmetic, for the reason above: with
    no stylesheet the custom property is undefined, the border shorthand is
    invalid, and the first three required fields on /console/apply are
    invisible to the business filling them in.

    `stylesheet.ts` is generated from the .css file by
    `scripts/build-console-css.mjs`, so the CSS is still CSS to edit, and
    `stylesheet.test.ts` fails the build if the two drift. In the bundle it is
    always there - no deploy step to forget, which a stylesheet the console
    cannot do without should not depend on.
  */
  app.get('/assets/modernist.css', (c) =>
    c.body(MODERNIST_CSS, 200, {
      'content-type': 'text/css; charset=utf-8',
      // Hashless name, so it must revalidate: a console whose stylesheet is a
      // year stale is the invisible-borders bug again, arriving by cache.
      'cache-control': 'no-cache',
    }));

  const currentSession = (c: { req: { header: (n: string) => string | undefined } }) =>
    resolveSession(db, readCookie(c.req.header('cookie'), SESSION_COOKIE));

  /** Whether to draw the Reviews tab at all. Hidden, not disabled. */
  const canModerate = (s: HostSession) => s.role === 'moderator' || s.role === 'admin';
  const canAdmin = (s: HostSession) => s.role === 'admin';

  /** An operator's login: its listings and its questions, nothing else. */
  const marketplaceOnly = (s: HostSession) => s.hostType === 'operator';

  const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

  /**
   * A reporting period, from a query string or a form. Defaults to the
   * current calendar year, which is what an annual report is filed against;
   * a fiscal year that is not January to December overrides it.
   */
  const readPeriod = (from: unknown, to: unknown): EsgPeriod => {
    const year = new Date().getUTCFullYear();
    return {
      from: isDate(from) ? from : `${year}-01-01`,
      to: isDate(to) ? to : `${year}-12-31`,
    };
  };

  /** A year of evidence, counted backwards from today. */
  const COASTAL_WINDOW_DAYS = 365;

  /**
   * The shoreline page's own default period: a trailing year, not a calendar
   * one.
   *
   * `readPeriod` above is right for a statement, because a statement is filed
   * against a calendar year. The shoreline page is not a statement. It asks
   * whether the model pointed at the shorelines that turned out to matter,
   * and that question is answered by the evidence that exists, not by the
   * evidence that happens to share a year number with today.
   *
   * A calendar default answers it wrongly twice. Every 1 January the page
   * discards every cleanup ever weighed and shows an empty table until
   * somebody walks a beach again - and worse for this pilot, the field day is
   * 18-20 December 2026 while the final is 16 January 2027, so the default
   * would hide the whole day's work from the one reading that matters, on a
   * page that would look like it had simply found nothing.
   *
   * A trailing window has no such edge. An explicit `from`/`to` still wins,
   * and the form on the page can still ask for a calendar year.
   */
  const readCoastalPeriod = (from: unknown, to: unknown, now: Date = new Date()): EsgPeriod => {
    const day = (d: Date): string => d.toISOString().slice(0, 10);
    return {
      from: isDate(from) ? from : day(new Date(now.getTime() - COASTAL_WINDOW_DAYS * 86_400_000)),
      to: isDate(to) ? to : day(now),
    };
  };

  /**
   * Which language to render in.
   *
   * An explicit choice wins and persists. Failing that, honour the browser's
   * Accept-Language rather than forcing Thai on a hotel partner in Singapore.
   * Only then fall back to the default.
   */
  const localeFor = (c: { req: { header: (n: string) => string | undefined } }): Locale => {
    const chosen = readCookie(c.req.header('cookie'), LOCALE_COOKIE);
    if (isLocale(chosen)) return chosen;
    return localeFromAcceptLanguage(c.req.header('accept-language')) ?? DEFAULT_LOCALE;
  };

  /**
   * The language switcher.
   *
   * A GET that sets a cookie, which is unusual - but this changes nothing about
   * the user's data, only how a page is drawn, and a form POST for a two-item
   * switcher would be heavier for no safety gained. The redirect target is
   * validated below so it cannot become an open redirect.
   */
  app.get('/lang/:locale', (c) => {
    const chosen = c.req.param('locale');
    if (!isLocale(chosen)) return c.redirect('/console', 303);

    const requested = c.req.query('to') ?? '/console';
    // Only same-origin console paths. Without this, /console/lang/th?to=https://
    // evil.example would hand an attacker a redirect off our own domain.
    const safe = requested.startsWith('/console') && !requested.startsWith('//')
      ? requested
      : '/console';

    c.header(
      'set-cookie',
      [
        `${LOCALE_COOKIE}=${chosen}`,
        'Path=/console',
        'SameSite=Strict',
        'Max-Age=31536000',
        process.env.CHIVAGO_SECURE_COOKIES === '1' ? 'Secure' : '',
      ].filter(Boolean).join('; '),
    );
    return c.redirect(safe, 303);
  });

  // -- Sign in ------------------------------------------------------------

  // -- An invitation to verify (host-invite-service.ts) ---------------------
  // Public like /login: the link itself is the credential, once.

  app.get('/invite/:token', (c) => {
    const invite = readInvite(db, c.req.param('token'));
    c.header('cache-control', 'no-store');
    if (invite.state !== 'open') return c.html(inviteClosedPage(localeFor(c), invite.state), 404);
    return c.html(invitePage(localeFor(c), invite));
  });

  app.post('/invite/:token', async (c) => {
    const token = c.req.param('token');
    const locale = localeFor(c);
    c.header('cache-control', 'no-store');
    const invite = readInvite(db, token);
    if (invite.state !== 'open') return c.html(inviteClosedPage(locale, invite.state), 404);
    const form = await c.req.parseBody();
    const reviewer = String(form.reviewer ?? '').trim();
    if (!reviewer) return c.html(invitePage(locale, invite, true), 400);
    let accepted: { hostId: string; key: string };
    try {
      accepted = acceptInvite(db, token, reviewer);
    } catch (err) {
      if (err instanceof HostInviteRefused) return c.html(inviteClosedPage(locale, 'used'), 409);
      throw err;
    }
    const session = login(db, accepted.key, reviewer);
    if (session) {
      c.header('set-cookie', [
        `${SESSION_COOKIE}=${session.token}`, 'Path=/console', 'HttpOnly', 'SameSite=Strict',
        `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
        process.env.CHIVAGO_SECURE_COOKIES === '1' ? 'Secure' : '',
      ].filter(Boolean).join('; '));
    }
    return c.html(inviteWelcomePage(locale, invite.hostName, accepted.key));
  });

  app.get('/login', (c) => c.html(loginPage(localeFor(c))));

  app.post('/login', publicForm, async (c) => {
    // Every attempt costs a scrypt derivation PER HOST (the check is
    // timing-uniform on purpose), so an unmetered login form was a CPU
    // denial-of-service that needed no key at all. Ten tries a quarter hour
    // is more than any person mistyping a 20-character key needs.
    //
    // The form is read BEFORE the count is, here and in both forms below:
    // waiting between looking at the count and adding to it let attempts
    // that arrived together all pass as the first.
    const form = await c.req.parseBody();
    const address = clientAddress(c);
    if (loginBlocked(address)) {
      return c.text('Too many sign-in attempts from this connection. Try again in 15 minutes.', 429);
    }
    const key = String(form.key ?? '').trim();
    const username = String(form.username ?? '').trim() || null;
    const requestedNext = String(form.next ?? '').trim();
    const next = requestedNext.startsWith('/console') && !requestedNext.startsWith('//')
      ? requestedNext
      : '/console';
    const reviewerTyped = String(form.reviewer ?? '').trim();
    const reviewer = reviewerTyped || username;
    // An access key is shared by an organisation, so the key says WHICH
    // organisation and only the typed name says who. Without it the history
    // reads "—" where the person vouching for the work belongs. Asked before
    // the key is checked, so this answer says nothing about the key.
    if (key && !username && !reviewerTyped) {
      return c.html(loginPage(localeFor(c), 'reviewer'), 400);
    }

    pruneSessions(db);
    const session = login(db, key, reviewer, username);
    if (session) clearLoginFailures(address);
    else noteLoginFailure(address);
    if (!session) {
      // Deliberately vague: naming which half was wrong helps an attacker
      // enumerate valid keys.
      return c.html(loginPage(localeFor(c), true), 401);
    }

    c.header(
      'set-cookie',
      [
        `${SESSION_COOKIE}=${session.token}`,
        'Path=/console',
        'HttpOnly',
        'SameSite=Strict',
        `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
        // Secure is omitted on plain HTTP so the pilot works over a LAN; set
        // CHIVAGO_SECURE_COOKIES=1 the moment this is behind TLS.
        process.env.CHIVAGO_SECURE_COOKIES === '1' ? 'Secure' : '',
      ]
        .filter(Boolean)
        .join('; '),
    );
    return c.redirect(next, 303);
  });

  app.get('/logout', (c) => {
    logout(db, readCookie(c.req.header('cookie'), SESSION_COOKIE));
    c.header('set-cookie', `${SESSION_COOKIE}=; Path=/console; HttpOnly; Max-Age=0`);
    return c.redirect('/console/login', 303);
  });

  // -- The door for a business with no account (docs/67) ------------------

  app.get('/apply', (c) => c.html(applyPage({ locale: localeFor(c) })));

  app.post('/apply', publicForm, async (c) => {
    // A public form that writes rows. Nothing here needs a key, so the only
    // thing between it and a thousand rows is this: six in an hour from one
    // address is more than any business filling in one form needs, and a
    // flooded queue is a queue a moderator stops reading.
    const form = await c.req.parseBody();
    const address = clientAddress(c);
    if (applyBlocked(address)) {
      return c.text(
        'พยายามส่งหลายครั้งเกินไป ลองอีกครั้งในหนึ่งชั่วโมง · Too many submissions from this connection. Try again in an hour.',
        429,
      );
    }
    const text = (key: string): string => (typeof form[key] === 'string' ? form[key] : '');
    const values = {
      businessName: text('businessName'), kind: text('kind'), whereLabel: text('whereLabel'),
      contactName: text('contactName'), contactPhone: text('contactPhone'),
      contactEmail: text('contactEmail'), licenceNo: text('licenceNo'), note: text('note'),
    };

    // Checked here as well as in the service, because the page renders the
    // whole list of problems and a service that only throws the first one
    // would make a business owner submit five times to learn five things.
    const problems = !isListingKind(values.kind)
      ? [{ en: 'Choose what kind of business this is.', th: 'เลือกประเภทธุรกิจ', zh: '请选择这是哪一类商家。' }]
      : applicationProblems({
        businessName: values.businessName,
        kind: values.kind as ListingKind,
        whereLabel: values.whereLabel,
        contactName: values.contactName,
        contactPhone: values.contactPhone,
        contactEmail: values.contactEmail || null,
        licenceNo: values.licenceNo || null,
        note: values.note || null,
      });

    noteApplyAttempt(address);
    if (problems.length > 0) {
      return c.html(applyPage({ locale: localeFor(c), problems, values }), 400);
    }

    const submitted = submitApplication(db, values);
    return c.html(applySentPage({ locale: localeFor(c), id: submitted.id }));
  });

  /*
    -- The scrap buyer's form (CHV-33) -------------------------------------

    Public, like the one above, and rate limited by the same counter: both
    write rows on nothing but a stranger's say-so, and a flooded queue is a
    queue a moderator stops reading. Sharing the counter is deliberate - six
    submissions an hour from one connection is more than one business filling
    in one form needs, whichever form it is.
  */
  app.get('/apply-buyer', (c) => c.html(applyBuyerPage({ locale: localeFor(c) })));

  app.post('/apply-buyer', publicForm, async (c) => {
    const form = await c.req.parseBody();
    const address = clientAddress(c);
    if (applyBlocked(address)) {
      return c.text(
        'พยายามส่งหลายครั้งเกินไป ลองอีกครั้งในหนึ่งชั่วโมง · Too many submissions from this connection. Try again in an hour.',
        429,
      );
    }
    const text = (key: string): string => (typeof form[key] === 'string' ? form[key] : '');

    /*
      The form carries one date for the whole page and a tick plus a price
      box per material; the model wants one quote an item, each with its own
      date. Folded here rather than in the service, because this shape
      belongs to this HTML form and nothing else should have to know it.

      AN EMPTY PRICE BOX STAYS EMPTY. `null`, never 0 - the difference
      between "would not say" and "takes it for nothing" is the whole point.
    */
    const statedOn = text('statedOn');
    const quotes = DEBRIS_KINDS
      .filter((kind) => text(`buys_${kind}`) !== '')
      .map((kind) => ({
        kind,
        bahtPerKg: text(`price_${kind}`).trim() === '' ? null : Number(text(`price_${kind}`)),
        statedOn,
      }));

    const values: Record<string, string> = {
      businessName: text('businessName'), whereLabel: text('whereLabel'),
      contactName: text('contactName'), contactPhone: text('contactPhone'),
      contactEmail: text('contactEmail'), note: text('note'), statedOn,
    };
    // Handed back so a refusal does not clear the ticks and the prices too.
    for (const kind of DEBRIS_KINDS) {
      if (text(`buys_${kind}`) !== '') values[`buys_${kind}`] = 'on';
      if (text(`price_${kind}`) !== '') values[`price_${kind}`] = text(`price_${kind}`);
    }

    // Checked here as well as in the service, because the page renders the
    // whole list and a service that throws the first problem would make
    // somebody submit five times to learn five things.
    const problems = scrapBuyerProblems({
      businessName: values.businessName!, whereLabel: values.whereLabel!,
      contactName: values.contactName!, contactPhone: values.contactPhone!,
      contactEmail: values.contactEmail || null, note: values.note || null,
      quotes,
    }, islandDateKey(new Date()));

    noteApplyAttempt(address);
    if (problems.length > 0) {
      return c.html(applyBuyerPage({ locale: localeFor(c), problems, values }), 400);
    }

    const submitted = submitScrapBuyer(db, {
      businessName: values.businessName, whereLabel: values.whereLabel,
      contactName: values.contactName, contactPhone: values.contactPhone,
      contactEmail: values.contactEmail, note: values.note, quotes,
    });
    return c.html(applyBuyerSentPage({ locale: localeFor(c), id: submitted.id }));
  });

  // -- Everything below requires a session --------------------------------

  /**
   * What an operator's login may reach: its listings, its questions, and the
   * way out (docs/62).
   *
   * Everything else in this console is verifying volunteer work, sponsors'
   * money, public statements or somebody's emergency - the SOS desk shows a
   * traveller's live position - and a business signed up to answer questions
   * about a boat trip has no part in any of it. An ALLOWLIST, so a page added
   * next month is closed to operators until somebody decides otherwise,
   * rather than open until somebody notices.
   */
  const OPERATOR_PATHS = [
    /^\/inquiries$/, /^\/inquiries\/waiting$/, /^\/inquiries\/[^/]+\/(answer|decline)$/,
    /^\/listings$/, /^\/listings\/[^/]+\/(active|details)$/, /^\/logout$/,
    /^\/accommodations$/, /^\/accommodations\/[^/]+\/(info|location|facilities|room-types|rate-plans|policies|publish|guest-book)$/,
    /^\/accommodations\/[^/]+\/room-types\/[^/]+\/(confirm-count|basic)$/,
    /^\/accommodations\/[^/]+\/reservations$/, /^\/accommodations\/reservations\/[^/]+\/cancel$/,
    /^\/accommodations\/reservations\/[^/]+\/(check-in|check-out|undo-check-in|edit)$/,
    /* The rest of the desk: the booking's states, its real rooms, and its money. */
    /^\/accommodations\/reservations\/[^/]+\/(confirm|no-show|assign|unassign|payment|refund)$/,
    /^\/accommodations\/[^/]+\/desk$/,
    /^\/accommodations\/[^/]+\/news\/seen$/,
    /^\/accommodations\/[^/]+\/(unpublish|stop-sell|take-bookings|stop-bookings)$/,
    /^\/accommodations\/[^/]+\/(rate-plans|room-types|photos)\/[^/]+\/remove$/,
    /^\/accommodations\/[^/]+\/(rooms|open-for-sale)$/,
    /^\/accommodations\/[^/]+\/rooms\/[^/]+\/(status|remove|housekeeping)$/,
  ];

  /**
   * WHERE SOMEBODY WITHOUT A SESSION IS SENT.
   *
   * An operator reaching a console page is not a stranger - they have an
   * account, they are very likely signed in to the app already, and the
   * credentials this console used to ask for are a second set that nobody
   * issued them. So they go to the app's own sign-in, which then hands them
   * back here through `/account/console-session`.
   *
   * ONLY A GET. A form post has no page to resume and no body that would
   * survive the trip, so it still lands on `/console/login`, where staff sign
   * in with a key and where an operator ends up if the app is not there to
   * send them to.
   *
   * The path is carried as a parameter and is always one of this console's
   * own, built here from the request rather than taken from anything the
   * caller sent. The app checks it again before it follows it: an open
   * redirect out of a sign-in page is worth refusing twice.
   */
  const signInPathFor = (c: { req: { method: string; url: string; path: string } }): string => {
    if (c.req.method !== 'GET') return '/console/login';
    const here = new URL(c.req.url);
    return `/?signin=${encodeURIComponent(`${here.pathname}${here.search}`)}`;
  };

  app.use('*', async (c, next) => {
    if (
      c.req.path.endsWith('/login') ||
      // The form a business that has no account fills in (docs/67). The only
      // page here a stranger may reach, and it reads nothing: a submission
      // creates a request that grants no login and appears in no screen until
      // a moderator approves it.
      c.req.path.endsWith('/apply') ||
      // And the one a scrap buyer fills in (CHV-33). Same reasoning exactly:
      // it reads nothing, grants nothing, and appears on no screen until a
      // moderator has rung them. It needs its own line because it does not
      // end in '/apply'.
      c.req.path.endsWith('/apply-buyer') ||
      c.req.path.endsWith('/assets/modernist.css') ||
      // An invitation link (host-invite-service.ts): the token is the credential.
      c.req.path.includes('/invite/') ||
      c.req.path.includes('/lang/')
    ) {
      return next();
    }
    const session = currentSession(c);
    if (!session) return c.redirect(signInPathFor(c), 303);
    if (marketplaceOnly(session)) {
      // Mounted under /console, the path still carries the prefix.
      const path = c.req.path.replace(/^\/console(?=\/|$)/, '') || '/';
      // The console opens on the review queue; an operator's opens on its questions.
      if (path === '/') return c.redirect('/console/inquiries', 303);
      if (!OPERATOR_PATHS.some((allowed) => allowed.test(path))) {
        return c.html(messagePage(localeFor(c), 'operatorOnlyTitle', 'operatorOnly', '/console/inquiries'), 403);
      }
    }
    return next();
  });

  const requireAdmin = (c: Parameters<typeof currentSession>[0]): HostSession | null => {
    const session = currentSession(c);
    return session && canAdmin(session) ? session : null;
  };

  const adminFailure = (c: { text: (value: string, status?: 400 | 403 | 404) => Response }, err: unknown) => {
    if (err instanceof InvalidAdminAction) return c.text(err.message, 400);
    throw err;
  };

  // -- Global administration ---------------------------------------------
  app.get('/admin', (c) => {
    const session = requireAdmin(c);
    if (!session) return c.text('Not found', 404);
    const query = (c.req.query('q') ?? '').trim().slice(0, 100);
    return c.html(adminPage({
      locale: localeFor(c), hostName: session.hostName, reviewer: session.reviewer,
      csrf: csrfFor(session), query, users: adminUsers(db, query), places: adminPlaces(db, query),
      posts: adminPosts(db, query), writers: adminWriters(db), items: grantableItems(), counts: adminCounts(db),
      notice: c.req.query('notice') ?? null,
    }));
  });

  app.post('/admin/users/:id', async (c) => {
    const session = requireAdmin(c); if (!session) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) return c.text('Session expired', 403);
    try {
      editAdminUser(db, session.hostId, c.req.param('id'), {
        displayName: String(form.displayName ?? ''),
        accountType: String(form.accountType) === 'operator' ? 'operator' : 'traveller',
        disabled: String(form.disabled ?? '') === '1',
      });
      return c.redirect('/console/admin?notice=user-saved', 303);
    } catch (err) { return adminFailure(c, err); }
  });

  app.post('/admin/places', async (c) => {
    const session = requireAdmin(c); if (!session) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) return c.text('Session expired', 403);
    try {
      saveAdminPlace(db, session.hostId, {
        id: String(form.id ?? ''), nameEn: String(form.nameEn ?? ''), nameTh: String(form.nameTh ?? ''),
        layer: String(form.layer ?? ''), province: String(form.province ?? ''),
        lat: Number(form.lat), lng: Number(form.lng),
      });
      return c.redirect('/console/admin?notice=place-saved', 303);
    } catch (err) { return adminFailure(c, err); }
  });

  app.post('/admin/places/:id/visibility', async (c) => {
    const session = requireAdmin(c); if (!session) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) return c.text('Session expired', 403);
    try {
      setPlaceHidden(db, session.hostId, c.req.param('id'), String(form.hidden) === '1');
      return c.redirect('/console/admin?notice=place-visibility-saved', 303);
    } catch (err) { return adminFailure(c, err); }
  });

  app.post('/admin/hosts/:id/writes-for', async (c) => {
    const session = requireAdmin(c); if (!session) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) return c.text('Session expired', 403);
    try {
      setWritesFor(db, session.hostId, c.req.param('id'), String(form.area ?? '') || null);
      return c.redirect('/console/admin?notice=activity-writer-saved#activities', 303);
    } catch (err) { return adminFailure(c, err); }
  });

  app.post('/admin/posts/:id/visibility', async (c) => {
    const session = requireAdmin(c); if (!session) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) return c.text('Session expired', 403);
    try {
      setPostHidden(db, session.hostId, c.req.param('id'), String(form.hidden) === '1');
      return c.redirect('/console/admin?notice=post-visibility-saved', 303);
    } catch (err) { return adminFailure(c, err); }
  });

  app.post('/admin/grants', async (c) => {
    const session = requireAdmin(c); if (!session) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) return c.text('Session expired', 403);
    const kind = String(form.kind ?? '');
    if (!['trip', 'green', 'exp', 'item'].includes(kind)) return c.text('Invalid grant', 400);
    try {
      grantToUser(db, session.hostId, { userId: String(form.userId ?? ''),
        kind: kind as 'trip' | 'green' | 'exp' | 'item', amount: Number(form.amount),
        itemKey: String(form.itemKey ?? ''), note: String(form.note ?? '') });
      return c.redirect('/console/admin?notice=grant-complete', 303);
    } catch (err) { return adminFailure(c, err); }
  });

  const adventureCmsFailure = (c: { redirect: (location: string, status: 303) => Response }, err: unknown) => {
    if (err instanceof AdventureCmsError) {
      return c.redirect(`/console/admin/adventures?error=${encodeURIComponent(err.message)}`, 303);
    }
    throw err;
  };

  app.get('/admin/adventures', (c) => {
    const session = requireAdmin(c); if (!session) return c.text('Not found', 404);
    const details = listAdventureContent(db).map((arc) => adventureContentDetail(db, arc.id));
    const places = db.prepare('SELECT id,name_en,name_th FROM places WHERE admin_hidden_at IS NULL ORDER BY name_en').all() as Array<{ id: string; name_en: string; name_th: string }>;
    const quests = db.prepare('SELECT id,name_en,name_th FROM quests ORDER BY name_en').all() as Array<{ id: string; name_en: string; name_th: string }>;
    return c.html(adventureCmsPage({
      locale: localeFor(c), hostName: session.hostName, reviewer: session.reviewer, csrf: csrfFor(session), details,
      places: places.map((p) => ({ id: p.id, name: `${p.name_th} · ${p.name_en}` })),
      quests: quests.map((q) => ({ id: q.id, name: `${q.name_th} · ${q.name_en}` })),
      notice: c.req.query('notice') ?? null, error: c.req.query('error') ?? null,
    }));
  });

  app.post('/admin/adventures', async (c) => {
    const session = requireAdmin(c); if (!session) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) return c.text('Session expired', 403);
    try {
      createAdventureContent(db, session.hostId, form);
      return c.redirect('/console/admin/adventures?notice=adventure-draft-created', 303);
    } catch (err) { return adventureCmsFailure(c, err); }
  });

  app.post('/admin/adventures/:id/chapters', async (c) => {
    const session = requireAdmin(c); if (!session) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) return c.text('Session expired', 403);
    try {
      addAdventureChapter(db, session.hostId, c.req.param('id'), form);
      return c.redirect('/console/admin/adventures?notice=chapter-created', 303);
    } catch (err) { return adventureCmsFailure(c, err); }
  });

  app.post('/admin/adventures/:id/chapters/:chapterId/nodes', async (c) => {
    const session = requireAdmin(c); if (!session) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) return c.text('Session expired', 403);
    try {
      addAdventureNode(db, session.hostId, c.req.param('id'), c.req.param('chapterId'), form);
      return c.redirect('/console/admin/adventures?notice=location-created', 303);
    } catch (err) { return adventureCmsFailure(c, err); }
  });

  app.post('/admin/adventures/:id/status', async (c) => {
    const session = requireAdmin(c); if (!session) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) return c.text('Session expired', 403);
    const status = String(form.status ?? '');
    if (!['draft', 'published', 'archived'].includes(status)) return c.text('Invalid status', 400);
    try {
      setAdventureContentStatus(db, session.hostId, c.req.param('id'), status as AdventureCmsStatus);
      return c.redirect(`/console/admin/adventures?notice=${encodeURIComponent(`adventure-${status}`)}`, 303);
    } catch (err) { return adventureCmsFailure(c, err); }
  });

  app.post('/admin/adventures/:id/clone', async (c) => {
    const session = requireAdmin(c); if (!session) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) return c.text('Session expired', 403);
    try {
      cloneAdventureToDraft(db, session.hostId, c.req.param('id'), form.newId);
      return c.redirect('/console/admin/adventures?notice=adventure-cloned-to-draft', 303);
    } catch (err) { return adventureCmsFailure(c, err); }
  });

  const seasonCmsFailure = (c: { redirect: (location: string, status: 303) => Response }, err: unknown) => {
    if (err instanceof SeasonError) return c.redirect(`/console/admin/seasons?error=${encodeURIComponent(err.message)}`, 303);
    throw err;
  };

  app.get('/admin/seasons', (c) => {
    const session = requireAdmin(c); if (!session) return c.text('Not found', 404);
    const quests = db.prepare('SELECT id,name_en,name_th FROM quests ORDER BY name_en').all() as Array<{ id: string; name_en: string; name_th: string }>;
    return c.html(seasonCmsPage({
      locale: localeFor(c), hostName: session.hostName, reviewer: session.reviewer, csrf: csrfFor(session),
      seasons: listSeasonsForAdmin(db), quests: quests.map((q) => ({ id: q.id, name: `${q.name_th} · ${q.name_en}` })),
      notice: c.req.query('notice') ?? null, error: c.req.query('error') ?? null,
    }));
  });

  app.post('/admin/seasons', async (c) => {
    const session = requireAdmin(c); if (!session) return c.text('Not found', 404);
    const form = await c.req.parseBody(); if (!csrfValid(session, form.csrf)) return c.text('Session expired', 403);
    try { createSeason(db, session.hostId, form); return c.redirect('/console/admin/seasons?notice=season-draft-created', 303); }
    catch (err) { return seasonCmsFailure(c, err); }
  });

  app.post('/admin/seasons/:id/quests', async (c) => {
    const session = requireAdmin(c); if (!session) return c.text('Not found', 404);
    const form = await c.req.parseBody(); if (!csrfValid(session, form.csrf)) return c.text('Session expired', 403);
    try { bindSeasonQuest(db, session.hostId, c.req.param('id'), String(form.questId ?? ''), form.coinReward); return c.redirect('/console/admin/seasons?notice=quest-bound', 303); }
    catch (err) { return seasonCmsFailure(c, err); }
  });

  app.post('/admin/seasons/:id/items', async (c) => {
    const session = requireAdmin(c); if (!session) return c.text('Not found', 404);
    const form = await c.req.parseBody(); if (!csrfValid(session, form.csrf)) return c.text('Session expired', 403);
    try { addSeasonItem(db, session.hostId, c.req.param('id'), form); return c.redirect('/console/admin/seasons?notice=item-added', 303); }
    catch (err) { return seasonCmsFailure(c, err); }
  });

  app.post('/admin/seasons/:id/status', async (c) => {
    const session = requireAdmin(c); if (!session) return c.text('Not found', 404);
    const form = await c.req.parseBody(); if (!csrfValid(session, form.csrf)) return c.text('Session expired', 403);
    const status = String(form.status ?? '');
    if (!['draft','scheduled','active','ended','archived'].includes(status)) return c.text('Invalid status', 400);
    try { setSeasonStatus(db, session.hostId, c.req.param('id'), status as SeasonStatus); return c.redirect('/console/admin/seasons?notice=season-status-updated', 303); }
    catch (err) { return seasonCmsFailure(c, err); }
  });

  app.get('/', (c) => {
    const session = currentSession(c)!;
    if (canAdmin(session)) return c.redirect('/console/admin', 303);
    const items = pendingQueue(db, session.hostId);
    const stats = queueStats(db, session.hostId);
    return c.html(
      queuePage(
        localeFor(c), session.hostName, session.reviewer, items, stats,
        canModerate(session), debrisDeskScope(db, session).length > 0,
      ),
    );
  });

  /**
   * The queue's count, for the page to poll. A host reviewing from a phone
   * between two other things sees the badge and the tab title move without
   * reloading, and - if they said yes to it - a notification when a new
   * proof lands. Nothing more than the number: the proofs are behind the
   * session like everything else.
   */
  /** Rooms booked and cancelled that nobody here has seen. A number and a time, never a name. */
  const stayNewsFor = (session: HostSession): { stays: number; staysAt: string } => {
    const { count, newest } = bookingNewsSummary(db, session.hostId);
    return { stays: count, staysAt: newest };
  };

  app.get('/pending', (c) => {
    const session = currentSession(c)!;
    c.header('cache-control', 'no-store');
    return c.json({ pending: queueStats(db, session.hostId).pending, ...stayNewsFor(session) });
  });

  // Adventure activity verification uses the same host session and CSRF
  // boundary as Quest proof. JSON keeps it usable by the responsive console.
  app.get('/adventure/evidence', (c) => {
    const session = currentSession(c)!;
    c.header('cache-control', 'private, no-store');
    return c.json({
      evidence: pendingEvidenceForHost(db, session.hostId),
      qrCodes: qrCodesForHost(db, session.hostId),
      csrf: csrfFor(session),
    });
  });

  app.get('/adventure/reviews', (c) => {
    const session = currentSession(c)!;
    const evidence = pendingEvidenceForHost(db, session.hostId);
    return c.html(adventureReviewPage(
      localeFor(c), session.hostName, session.reviewer, evidence,
      csrfFor(session), queueStats(db, session.hostId).pending + evidence.length,
    ));
  });

  app.post('/adventure/evidence/:id/decide', async (c) => {
    const session = currentSession(c)!;
    const body = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>));
    if (!csrfValid(session, c.req.header('x-csrf-token'))) return c.json({ error: 'session expired' }, 403);
    try {
      const evidence = reviewEvidence(db, {
        hostId: session.hostId,
        reviewer: session.reviewer ?? session.hostName,
        evidenceId: c.req.param('id'),
        approved: body.approved === true,
        reason: typeof body.reason === 'string' ? body.reason : null,
      });
      return c.json({ data: evidence });
    } catch (err) {
      if (err instanceof ActivityVerificationError) return c.json({ error: err.message, code: err.code }, err.status as 400);
      throw err;
    }
  });

  app.post('/adventure/qr', async (c) => {
    const session = currentSession(c)!;
    const body = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>));
    if (!csrfValid(session, c.req.header('x-csrf-token'))) return c.json({ error: 'session expired' }, 403);
    const secret = process.env.CHIVAGO_QR_SIGNING_SECRET ?? '';
    try {
      const created = createActivityQr(db, {
        hostId: session.hostId,
        nodeId: String(body.nodeId ?? ''),
        type: body.type === 'dynamic' ? 'dynamic' : 'static',
        createdBy: session.reviewer ?? session.hostName,
        signingSecret: secret,
        ttlSeconds: typeof body.ttlSeconds === 'number' ? body.ttlSeconds : undefined,
      });
      return c.json({ data: created });
    } catch (err) {
      if (err instanceof ActivityVerificationError) return c.json({ error: err.message, code: err.code }, err.status as 400);
      throw err;
    }
  });

  app.post('/adventure/qr/:id/revoke', (c) => {
    const session = currentSession(c)!;
    if (!csrfValid(session, c.req.header('x-csrf-token'))) return c.json({ error: 'session expired' }, 403);
    return c.json({ data: { revoked: revokeActivityQr(db, session.hostId, c.req.param('id'), session.reviewer ?? session.hostName) } });
  });

  app.post('/adventure/policies/:nodeId', async (c) => {
    const session = currentSession(c)!;
    if (!canAdmin(session)) return c.json({ error: 'not found' }, 404);
    if (!csrfValid(session, c.req.header('x-csrf-token'))) return c.json({ error: 'session expired' }, 403);
    const body = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>));
    try {
      const policy = setPolicy(db, String(body.hostId ?? session.hostId), {
        nodeId: c.req.param('nodeId'),
        requiresGps: body.requiresGps !== false,
        requiresQr: body.requiresQr === true,
        requiresEvidence: body.requiresEvidence === true,
        requiresHost: body.requiresHost === true,
        geofenceRadiusM: Number(body.geofenceRadiusM ?? 150),
        rewardPoints: Number(body.rewardPoints ?? 0),
        rewardExp: Number(body.rewardExp ?? 0),
        rewardCurrency: body.rewardCurrency === 'green' ? 'green' : 'trip',
      });
      return c.json({ data: policy });
    } catch (err) {
      if (err instanceof ActivityVerificationError) return c.json({ error: err.message, code: err.code }, err.status as 400);
      throw err;
    }
  });

  app.get('/adventure/evidence/photo/:id', async (c) => {
    const session = currentSession(c)!;
    const blob = await readAdventureEvidencePhotoForHost(db, session.hostId, c.req.param('id'));
    if (!blob) return c.text('Not found', 404);
    return c.body(new Uint8Array(blob.bytes), 200, {
      'content-type': blob.mime,
      'cache-control': 'private, no-store',
      'content-security-policy': "default-src 'none'",
      'x-content-type-options': 'nosniff',
    });
  });

  app.get('/history', (c) => {
    const session = currentSession(c)!;
    return c.html(
      historyPage(
        localeFor(c),
        session.hostName,
        session.reviewer,
        recentDecisions(db, session.hostId),
        queueStats(db, session.hostId).pending,
        canModerate(session),
      ),
    );
  });

  /**
   * The AI block of one proof, for the detail page to swap in when the
   * answer lands (docs/64). Host-scoped through reviewItem like the page, so
   * another host's proof 404s. The HTML is rendered and escaped here; the
   * page only places it.
   */
  app.get('/proof/:id/assist', (c) => {
    const session = currentSession(c)!;
    const item = reviewItem(db, session.hostId, c.req.param('id'));
    c.header('cache-control', 'no-store');
    if (!item) return c.json({ error: 'not found' }, 404);
    return c.json({
      pending: assistPending(item),
      status: item.checks.find((k) => k.key === 'ai')?.status ?? 'unknown',
      html: assistFragment(item, localeFor(c)).value,
    });
  });

  app.get('/proof/:id', (c) => {
    const session = currentSession(c)!;
    // reviewItem is host-scoped, so another host's proof id 404s rather than
    // leaking that it exists.
    const item = reviewItem(db, session.hostId, c.req.param('id'));
    if (!item) {
      return c.html(messagePage(localeFor(c), 'notFound', 'notInYourQueue'), 404);
    }
    return c.html(
      detailPage(
        localeFor(c),
        session.hostName,
        session.reviewer,
        item,
        queueStats(db, session.hostId).pending,
        csrfFor(session),
        canModerate(session),
      ),
    );
  });

  /** Photo bytes. Authorisation is enforced in the SQL, not here. */
  app.get('/photo/:id', async (c) => {
    const session = currentSession(c)!;
    const blob = await readPhotoForHost(db, session.hostId, c.req.param('id'));
    if (!blob) return c.text('Not found', 404);
    // Hono wants a plain Uint8Array over a plain ArrayBuffer; the bytes may
    // arrive over a buffer type TypeScript treats more loosely, so re-wrap.
    return c.body(new Uint8Array(blob.bytes), 200, {
      'content-type': blob.mime,
      // Photos of volunteers are personal data. Never let a shared proxy hold
      // one, and never let a browser keep it after sign-out.
      'cache-control': 'private, no-store',
      'content-security-policy': "default-src 'none'",
      'x-content-type-options': 'nosniff',
    });
  });

  // -- The decision -------------------------------------------------------

  /**
   * The duty desk.
   *
   * NOT host-scoped, unlike everything else in this console. An emergency does
   * not belong to whichever municipality posted the quest someone was doing at
   * the time, and scoping it would mean an alert nobody is looking at.
   *
   * That is a deliberate widening of access and it needs a matching operational
   * rule: only issue keys to organisations that have agreed to watch this
   * screen. See docs/08-sos-dispatch.md.
   */
  /**
   * The sponsor's view of their own money.
   *
   * PILOT SHAPE. There is no sponsors table yet, because there are no
   * contracts yet — so the funding is declared here, in one visible constant,
   * rather than in a database that would imply an agreement nobody has signed.
   * The COUNTS underneath it are real: read from quest_progress and the
   * ledger, the same rows a host's Approve click writes.
   *
   * When the first sponsor actually signs, this constant becomes a table and
   * nothing else on this page changes.
   */
  app.get('/sponsor', (c) => {
    const session = currentSession(c)!;

    /*
      Which organisation. `?org=` names one; with none named the first is
      shown, and with none at all the page says so rather than inventing a
      funder. That last case is the shipped default: the table starts empty.
    */
    const organisations = listOrganisations(db);
    const asked = c.req.query('org');
    const sponsor = asked
      ? organisationById(db, asked)
      : organisations[0];
    if (!sponsor) {
      return c.html(sponsorPage(localeFor(c), session.hostName, session.reviewer, null, [], [], 'declared'));
    }

    const sponsorships = sponsorshipsFor(db, sponsor.id);
    const counts = questCountsFor(db, sponsorships.map((s) => s.questId));
    const outcome = sponsorOutcome(sponsor, sponsorships, counts);

    const names = new Map(listQuests(db, undefined, { everyHostQuest: true }).map((q) => [q.id, q.name.en]));
    const rows = sponsorships.map((s) => {
      const found = counts.find((x) => x.questId === s.questId);
      return {
        questId: s.questId,
        name: names.get(s.questId) ?? s.questId,
        joined: found?.joined ?? 0,
        verified: found?.verified ?? 0,
        fundedTHB: s.fundedTHB,
      };
    });

    return c.html(sponsorPage(
      localeFor(c), session.hostName, session.reviewer, outcome, rows, organisations, basisFor(db, sponsor.id),
    ));
  });

  /**
   * The same funding, read as an ESG filing rather than a sponsor update.
   *
   * PILOT SHAPE, like the sponsor page: the partner and the funding are
   * constants here because no contract exists yet, and a table would imply an
   * agreement nobody has signed. The ACTIVITY underneath is real, read from
   * quest_progress inside the stated period.
   *
   * The period defaults to the current calendar year, which is the one an
   * annual report is filed against. `?from=&to=` overrides it, because a
   * partner's fiscal year is very often not January to December.
   */
  app.get('/esg', (c) => {
    const session = currentSession(c)!;

    // Same organisations as the sponsor page, read the same way. An empty
    // table is a page that says nothing has been funded, not a page with an
    // invented partner on it.
    const organisations = listOrganisations(db);
    const asked = c.req.query('org');
    const partner = asked ? organisationById(db, asked) : organisations[0];
    if (!partner) {
      return c.html(esgPage(localeFor(c), session.hostName, session.reviewer, null, [], 'declared'));
    }

    const funded = sponsorshipsFor(db, partner.id).map((s) => ({
      questId: s.questId, fundedTHB: s.fundedTHB, perVerifiedTHB: s.perVerifiedTHB,
    }));
    const period = readPeriod(c.req.query('from'), c.req.query('to'));

    const { classified, excludedUnclassified } = activityInPeriod(db, partner.id, funded, period);
    const report = esgReport(partner, period, classified, excludedUnclassified);

    return c.html(esgPage(
      localeFor(c), session.hostName, session.reviewer, report, organisations, basisFor(db, partner.id),
    ));
  });

  /**
   * The field team's page: did the drift model point at the shorelines that
   * turned out to matter?
   *
   * The run is read over HTTP from our own origin rather than from a copy, so
   * the console and the traveller's map can never be ranking two different
   * coastlines - see drift-sidecar.ts. A null run is a page that says so and
   * reports every weighed kilo as unattributed, which is why nothing here
   * refuses to render without one.
   *
   * NOT SCOPED BY HOST, unlike the statement below, and that is deliberate:
   * a shoreline is not anybody's property, and a calibration computed from
   * one host's approvals only would answer a question nobody is asking. The
   * `/console` prefix is already behind the session gate.
   */
  app.get('/coastal', async (c) => {
    const session = currentSession(c)!;
    const period = readCoastalPeriod(c.req.query('from'), c.req.query('to'));
    const run = await publishedDriftRun();
    /*
      Kept the moment it is seen, rather than by a cron somebody will not
      notice has stopped. Until `drift_runs` existed every run but the latest
      had been overwritten, so no cleanup in the whole history of this project
      could be compared with the prediction it was supposed to test - see the
      table's note in migrations.ts. Seeing the same run again is the normal
      case and costs one ignored insert.
    */
    recordDriftRun(db, run, new Date().toISOString());
    const report = coastalCalibration(db, run, period.from, period.to);
    return c.html(coastalPage(localeFor(c), session.hostName, session.reviewer, report));
  });

  /**
   * The statement of verified activity (docs/31): what THIS host approved,
   * for a period, drafted free and issued on purpose. Scoped by session -
   * a host can only ever state its own quests.
   */
  app.get('/statement', (c) => {
    const session = currentSession(c)!;
    const period = readPeriod(c.req.query('from'), c.req.query('to'));
    if (period.from > period.to) {
      return c.html(messagePage(localeFor(c), 'statement', 'periodOutOfOrder', '/console/statement'), 400);
    }
    // `readPeriod` checks the shape, `draftStatement` checks the calendar:
    // `2026-13-01` passed the first and threw out of the second, which the
    // POST caught and this GET answered with a 500.
    let draft;
    try {
      draft = draftStatement(db, session.hostId, period, new Date(), session.reviewer);
    } catch (e) {
      if (e instanceof InvalidPeriod) {
        return c.html(messagePage(localeFor(c), 'statement', 'periodOutOfOrder', '/console/statement'), 400);
      }
      throw e;
    }
    return c.html(statementPage({
      locale: localeFor(c),
      hostName: session.hostName,
      reviewer: session.reviewer,
      canModerate: canModerate(session),
      draft,
      issued: statementsFor(db, session.hostId),
      // Every conclusion against any of this host's statements, so the panel
      // below the table is the whole picture rather than one statement's.
      signatures: statementsFor(db, session.hostId)
        .flatMap((st) => countersignaturesFor(db, st.id)),
      uses: statementsFor(db, session.hostId).flatMap((st) => usesOf(db, st.id)),
      orgs: listOrganisations(db),
      csrf: csrfFor(session),
      origin: new URL(c.req.url).origin,
      justIssued: c.req.query('issued') ?? null,
    }));
  });

  /**
   * The evidence pack behind one issued statement.
   *
   * NOT PUBLIC, unlike the statement it belongs to. `/statements/:id` is open
   * to anyone holding the id because it carries counts and no people; this
   * carries a row per approval, and a row per approval is a person's day even
   * with a reference where the name would be.
   *
   * Scoped to the host whose statement it is. A moderator is not given a way
   * in here either: cross-host reading is the rule this console exists to
   * enforce, and an evidence pack is the last place to make an exception.
   */
  app.get('/evidence', (c) => {
    const session = currentSession(c)!;
    const id = c.req.query('id') ?? '';
    const statement = readStatement(db, id);
    // Same answer for "no such statement" and "not yours": telling a host
    // which ids exist elsewhere is itself a cross-host leak.
    if (!statement || statement.host.id !== session.hostId) {
      return c.html(statementMissingPage(localeFor(c), id), 404);
    }

    const items = evidenceFor(db, statement.id, session.hostId, statement.period);
    const reconciliation = reconcile(statement, items);
    const origin = new URL(c.req.url).origin;

    if (c.req.query('format') === 'csv') {
      c.header('content-type', 'text/csv; charset=utf-8');
      c.header('content-disposition', `attachment; filename="${statement.id}-evidence.csv"`);
      // Never cached: unlike the statement, this changes as the rows under it
      // do, and a stale copy is the one thing it exists to prevent.
      c.header('cache-control', 'no-store');
      return c.body(evidenceCsv(statement, items, reconciliation, origin));
    }

    c.header('cache-control', 'no-store');
    return c.html(evidencePage({
      locale: localeFor(c),
      hostName: session.hostName,
      statement,
      items,
      reconciliation,
      origin,
    }));
  });

  /**
   * Stories waiting for this host (docs/44). A host reviews where it hosts;
   * a moderator anywhere. The page reloads itself, because it is open on a
   * phone on a stage.
   */
  /*
    The host's own quests, and what each was agreed to be measured by.

    Scoped by `host_id` like every other read in this console. A moderator
    sees the same page for the host they are signed in as, plus the form to
    agree an indicator - setting one is an act with a partner behind it, the
    same shape as funding.
  */
  mountQuestDesk(app, { db, currentSession, localeFor, canModerate, csrfFor, csrfValid });
  mountQuestCoupons(app, { db, currentSession, localeFor, canModerate, csrfFor, csrfValid });
  // The debris desk: the island's municipality and the platform's moderators (debris-desk-service.ts).
  mountDebrisDesk(app, { db, currentSession, localeFor, canModerate, csrfFor, csrfValid });
  mountAccommodationRoutes(app, { db, currentSession, localeFor, canModerate, marketplaceOnly, csrfFor, csrfValid });
  mountListingRoutes(app, { db, currentSession, localeFor, canModerate, marketplaceOnly, csrfFor, csrfValid });

  app.get('/quests', (c) => {
    const session = currentSession(c)!;
    const period = readPeriod(c.req.query('from'), c.req.query('to'));
    const rows_ = db.prepare(
      'SELECT id, name_en, name_th FROM quests WHERE host_id = ? ORDER BY name_en',
    ).all(session.hostId) as unknown as { id: string; name_en: string; name_th: string }[];

    return c.html(questsPage({
      locale: localeFor(c),
      hostName: session.hostName,
      canModerate: canModerate(session),
      csrf: csrfFor(session),
      period,
      quests: rows_.map((q) => {
        const lock = lockFor(db, q.id);
        const plan = planOf(db, q.id);
        return {
          questId: q.id,
          nameEn: q.name_en,
          nameTh: q.name_th,
          reading: kpiReading(db, q.id, period),
          // The digest is recomputed from the quest as it stands, so a plan
          // that somehow moved behind the lock shows as drifted rather than
          // as sealed.
          standing: planStanding(lock, plan === null ? null : planDigest(plan)),
          lockedAt: lock?.lockedAt ?? null,
          verifiedAtLock: lock?.verifiedAtLock ?? null,
          preflight: preflightFor(db, q.id),
        };
      }),
    }));
  });

  app.post('/quests/kpi', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/quests'), 403);
    }

    const questId = String(form.questId ?? '');
    // Scoped, like every write in this console: a moderator signed in as one
    // host does not agree indicators on another host's quests.
    const owned = db.prepare('SELECT id FROM quests WHERE id = ? AND host_id = ?')
      .get(questId, session.hostId);
    if (!owned) return c.redirect('/console/quests', 303);

    const measure = String(form.measure ?? '');
    if (measure === '') {
      // Clearing it clears the target with it. A baseline and a target with
      // nothing to measure them in are two numbers nobody can read.
      db.prepare(
        'UPDATE quests SET kpi_measure = NULL, kpi_baseline = NULL, kpi_target = NULL WHERE id = ?',
      ).run(questId);
      return c.redirect('/console/quests', 303);
    }
    if (!isQuestMeasure(measure)) return c.redirect('/console/quests', 303);

    const number = (v: unknown): number | null => {
      const n = Number(v);
      return typeof v === 'string' && v.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null;
    };
    try {
      db.prepare('UPDATE quests SET kpi_measure = ?, kpi_baseline = ?, kpi_target = ? WHERE id = ?')
        .run(measure, number(form.baseline), number(form.target), questId);
    } catch (err) {
      // The trigger refuses a change while a plan is locked. That is the
      // point of the lock, so it answers as a message rather than a 500.
      if (err instanceof Error && /locked measurement plan/.test(err.message)) {
        return c.redirect(`/console/quests?error=${encodeURIComponent(err.message)}`, 303);
      }
      throw err;
    }
    return c.redirect('/console/quests', 303);
  });

  /*
    Where a partner intends to report a quest's figure.

    Stage three of docs/60: the indicator rule, run while the plan can still
    change. Moderator only and scoped to the signed-in host, like every other
    quest write here.

    DELIBERATELY NOT FROZEN BY A PLAN LOCK. The point of catching a wrong line
    early is being able to act on it. If the lock froze the filing line too,
    the pre-flight would find the mistake and leave nobody able to correct it
    without superseding a measurement plan that was never wrong.
  */
  app.post('/quests/intent', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/quests'), 403);
    }
    const questId = String(form.questId ?? '');
    const owned = db.prepare('SELECT id FROM quests WHERE id = ? AND host_id = ?')
      .get(questId, session.hostId);
    if (!owned) return c.redirect('/console/quests', 303);
    try {
      setIntent(db, questId, {
        framework: String(form.framework ?? ''),
        line: String(form.line ?? ''),
        materialOrigin: String(form.materialOrigin ?? ''),
        organisationRole: String(form.organisationRole ?? ''),
        insideBoundary: String(form.insideBoundary ?? ''),
      });
    } catch (err) {
      if (err instanceof InvalidIntent) {
        return c.redirect(`/console/quests?error=${encodeURIComponent(err.message)}`, 303);
      }
      throw err;
    }
    return c.redirect('/console/quests', 303);
  });

  /*
    Fixing what a quest will be measured by, and setting a plan aside.

    `validation.ts` carries the distinction this implements: validation is the
    check on the plan, verification the check on the result, and this platform
    had only ever done the second. Moderator only, scoped to the signed-in
    host like every other write here.

    A LATE LOCK IS ALLOWED. The service records how many activities were
    already verified, and the page never calls a late lock an early one.
    Refusing would move the plan into an email and leave us holding nothing.
  */
  app.post('/quests/plan/lock', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/quests'), 403);
    }
    const questId = String(form.questId ?? '');
    const owned = db.prepare('SELECT id FROM quests WHERE id = ? AND host_id = ?')
      .get(questId, session.hostId);
    if (!owned) return c.redirect('/console/quests', 303);
    try {
      lockPlan(db, questId, session.reviewer ?? session.hostName);
    } catch (err) {
      if (err instanceof InvalidPlanLock) {
        return c.redirect(`/console/quests?error=${encodeURIComponent(err.message)}`, 303);
      }
      throw err;
    }
    return c.redirect('/console/quests', 303);
  });

  app.post('/quests/plan/supersede', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/quests'), 403);
    }
    const questId = String(form.questId ?? '');
    const owned = db.prepare('SELECT id FROM quests WHERE id = ? AND host_id = ?')
      .get(questId, session.hostId);
    if (!owned) return c.redirect('/console/quests', 303);
    try {
      supersedePlan(db, questId, String(form.reason ?? ''));
    } catch (err) {
      if (err instanceof InvalidPlanLock) {
        return c.redirect(`/console/quests?error=${encodeURIComponent(err.message)}`, 303);
      }
      throw err;
    }
    return c.redirect('/console/quests', 303);
  });

  /*
    Side A: reviewing a file a partner who already files sends in.

    Moderator only. This is ChivarGo's own judgement applied to somebody
    else's data, not a self-service check a host runs on themselves - and the
    page it produces is a REVIEW, never a statement. See
    `packages/core/src/declared.ts` for why that distinction is the feature.

    Nothing is stored. The sheet is read, reported on, and dropped: an
    imported file sitting in this database would be a second, unverified
    record of somebody's activity inside a system whose whole claim is that
    its records are verified.
  */
  /*
    The facts a moderator has answered, read off the form.

    `measuredBy` is NOT among them and cannot be: a pasted file is
    self-declared by definition, and asking would invite the answer
    "verified" - which is exactly what `DECLARED_NOT_VERIFIED` at the top of
    that page exists to refuse. It is fixed here rather than offered.
  */
  const factsFrom = (form: Record<string, unknown>): ActivityFacts => {
    const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => {
      const s_ = String(v ?? '');
      return (allowed as readonly string[]).includes(s_) ? (s_ as T) : fallback;
    };
    const bound = String(form.insideBoundary ?? '');
    return {
      materialOrigin: pick(form.materialOrigin,
        ['own_operations', 'third_party', 'mixed', 'unknown'] as const, 'unknown'),
      organisationRole: pick(form.organisationRole,
        ['generator', 'manager', 'funder', 'unknown'] as const, 'unknown'),
      insideBoundary: bound === 'yes' ? true : bound === 'no' ? false : 'unknown',
      measuredBy: DECLARED_MEASURED_BY,
    };
  };

  const reviewForm = (c: Parameters<typeof localeFor>[0], session: ReturnType<typeof currentSession>,
    period: { from: string; to: string }, pasted: string, statedTotal: string,
    review: ReturnType<typeof reviewDeclared> | null, missing: string[],
    extra: {
      framework?: string; line?: string; facts?: ActivityFacts;
      measure?: KpiMeasure | null; placement?: Placement | null;
    } = {}) =>
    reviewDeclaredPage({
      locale: localeFor(c), hostName: session!.hostName, csrf: csrfFor(session!),
      period, pasted, statedTotal, review, missing,
      framework: extra.framework ?? 'gri',
      line: extra.line ?? '306-3',
      facts: extra.facts ?? UNKNOWN_FACTS,
      measure: extra.measure ?? null,
      placement: extra.placement ?? null,
    });

  app.get('/review', (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const period = readPeriod(c.req.query('from'), c.req.query('to'));
    return c.html(reviewForm(c, session, period, '', '', null, []));
  });

  app.post('/review', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/review'), 403);
    }

    const period = readPeriod(form.from, form.to);
    const pasted = String(form.sheet ?? '');
    const statedTotalRaw = String(form.statedTotal ?? '');
    const statedTotal = statedTotalRaw.trim() === '' || !Number.isFinite(Number(statedTotalRaw))
      ? null
      : Number(statedTotalRaw);

    const sheet = parseDeclaredCsv(pasted);
    if (sheet.missing.length > 0) {
      return c.html(reviewForm(c, session, period, pasted, statedTotalRaw, null, sheet.missing));
    }
    const review = reviewDeclared(sheet.rows, period, statedTotal);

    /*
      The measure is read off THEIR unit column, never chosen here. A sheet in
      a unit this platform does not measure comes back null, and the page says
      so rather than quietly running a rule written about a different kind of
      figure.

      The placement only runs when the moderator asked for it - `carry` - so a
      first paste reviews the file and does not answer a question nobody put.
    */
    const units = new Set(
      sheet.rows.map((r) => (r.unit ?? '').trim().toLowerCase()).filter((u) => u !== ''),
    );
    const measure = units.size === 1 ? measureFromUnit([...units][0]!) : null;

    const framework = String(form.framework ?? 'gri');
    const line = String(form.line ?? '306-3').trim();
    const facts = factsFrom(form as Record<string, unknown>);
    const asked = String(form.carry ?? '') === '1';
    const placement = asked && measure !== null && isFramework(framework) && line !== ''
      ? assess(INDICATOR_RULES, measure, framework, line, facts)
      : null;

    return c.html(reviewForm(c, session, period, pasted, statedTotalRaw, review, [],
      { framework, line, facts, measure, placement }));
  });

  /*
    Recording an assurance provider's conclusion, and taking it back.

    Moderator only. The digest is read off the statement inside the service,
    never accepted from this form: a digest somebody types is a digest
    somebody could mistype into matching, which is the one way the binding
    could be defeated.
  */
  app.post('/statement/countersign', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/statement'), 403);
    }
    // Scoped: a moderator records conclusions on the statements of the host
    // they are signed in as, like every other write in this console.
    const id = String(form.statementId ?? '');
    if (!statementsFor(db, session.hostId).some((st) => st.id === id)) {
      return c.redirect('/console/statement', 303);
    }
    try {
      recordCountersignature(db, {
        statementId: id,
        signerName: String(form.signerName ?? ''),
        signerFirm: String(form.signerFirm ?? ''),
        standard: String(form.standard ?? ''),
        opinion: String(form.opinion ?? ''),
        scopeNote: String(form.scopeNote ?? ''),
        recordedBy: session.reviewer ?? session.hostName,
      });
    } catch (err) {
      if (err instanceof InvalidCountersignature) {
        return c.redirect(`/console/statement?error=${encodeURIComponent(err.message)}`, 303);
      }
      throw err;
    }
    return c.redirect('/console/statement', 303);
  });

  app.post('/statement/countersign/withdraw', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/statement'), 403);
    }
    const id = String(form.id ?? '');
    const mine = statementsFor(db, session.hostId)
      .flatMap((st) => countersignaturesFor(db, st.id))
      .some((sig) => sig.id === id);
    if (!mine) return c.redirect('/console/statement', 303);
    withdrawCountersignature(db, id, String(form.reason ?? ''));
    return c.redirect('/console/statement', 303);
  });

  /*
    Recording that an organisation used a statement in a disclosure, and
    taking it back.

    Moderator only, and scoped like every other write here: a moderator
    declares against the statements of the host they are signed in as. The
    digest is read off the statement inside the service.

    This is the visible half of double counting. It stops nobody from using a
    statement twice - `statement-use.ts` says so on the public page - and its
    value is that a second declarer shows up beside the first.
  */
  app.post('/statement/use', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/statement'), 403);
    }
    const id = String(form.statementId ?? '');
    if (!statementsFor(db, session.hostId).some((st) => st.id === id)) {
      return c.redirect('/console/statement', 303);
    }
    try {
      declareUse(db, {
        statementId: id,
        orgId: String(form.orgId ?? ''),
        kind: String(form.kind ?? ''),
        // NaN rather than 0 on a blank field, so the service refuses it as a
        // year instead of storing a plausible-looking wrong one.
        reportingYear: Number.parseInt(String(form.reportingYear ?? ''), 10),
        placeNote: String(form.placeNote ?? ''),
        declaredBy: session.reviewer ?? session.hostName,
      });
    } catch (err) {
      if (err instanceof InvalidStatementUse) {
        return c.redirect(`/console/statement?error=${encodeURIComponent(err.message)}`, 303);
      }
      throw err;
    }
    return c.redirect('/console/statement', 303);
  });

  app.post('/statement/use/withdraw', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/statement'), 403);
    }
    const id = String(form.id ?? '');
    const mine = statementsFor(db, session.hostId)
      .flatMap((st) => usesOf(db, st.id))
      .some((u) => u.id === id);
    if (!mine) return c.redirect('/console/statement', 303);
    withdrawUse(db, id, String(form.reason ?? ''));
    return c.redirect('/console/statement', 303);
  });

  /*
    An operator's listings and the questions waiting on them. docs/61.

    Every signed-in host, not moderators only: an operator is a host, and the
    page shows them their OWN listings and the inquiries about those. Every
    write re-checks ownership inside the service rather than trusting an id
    from the form.
  */
  const inquiriesView = (
    c: Parameters<typeof localeFor>[0], session: NonNullable<ReturnType<typeof currentSession>>,
    error: string | null = null,
  ) => {
    const now = new Date();
    const accommodations = accommodationPropertiesOf(db, session.hostId);
    const accommodation = accommodations[0] ?? null;
    const locale=localeFor(c);
    return inquiriesPage({
      locale,
      hostName: session.hostName,
      reviewer: session.reviewer,
      canModerate: canModerate(session),
      marketplaceOnly: marketplaceOnly(session),
      example: isExampleOperator(db, session.hostId),
      csrf: csrfFor(session),
      listings: listingsOf(db, session.hostId),
      inquiries: inquiriesForOperator(db, session.hostId, now),
      responseHours: medianResponseHours(db, session.hostId),
      minAnswers: MIN_ANSWERS_FOR_RESPONSE_TIME,
      now,
      error,
      gallery: accommodation ? accommodationGalleryOf(db, session.hostId, accommodation.id) : [],
      reservations: accommodations.flatMap((property)=>reservationsOf(db,session.hostId,property.id)),
      accommodations,
      roomsByProperty: Object.fromEntries(accommodations.map((property)=>[
        property.id, roomTypesOf(db,session.hostId,property.id),
      ])),
      calendarByProperty: Object.fromEntries(accommodations.map((property)=>[
        property.id, accommodationCalendar(db,session.hostId,property.id,islandDateKey(now),14),
      ])),
      accommodationNames: Object.fromEntries(accommodations.map((property)=>[
        property.id, locale==='th'?property.nameTh:property.nameEn,
      ])),
    });
  };

  app.get('/inquiries', (c) => {
    const session = currentSession(c)!;
    return c.html(inquiriesView(c, session, c.req.query('error') ?? null));
  });

  /**
   * How many questions are waiting on this account, for the page to poll -
   * the twin of `/pending`, in the same `{ pending }` shape so one script
   * serves both. An operator does not sit in the console all day, and a
   * question left three days reads as expired to the traveller: the badge
   * and the notification are how the first one gets noticed in time.
   */
  app.get('/inquiries/waiting', (c) => {
    const session = currentSession(c)!;
    c.header('cache-control', 'no-store');
    const pending = inquiriesForOperator(db, session.hostId, new Date())
      .filter((i) => i.now === 'sent').length;
    return c.json({ pending, ...stayNewsFor(session) });
  });

  const back = (c: Parameters<typeof localeFor>[0] & { redirect: (u: string, s: 303) => Response },
    err?: string) => c.redirect(err ? `/console/inquiries?error=${encodeURIComponent(err)}` : '/console/inquiries', 303);

  const optionalWholeNumber = (v: unknown): number | null | 'bad' => {
    const s_ = String(v ?? '').trim();
    if (s_ === '') return null;
    const n = Number(s_);
    return Number.isInteger(n) && n >= 0 ? n : 'bad';
  };

  app.post('/inquiries/:id/answer', async (c) => {
    const session = currentSession(c)!;
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/inquiries'), 403);
    }
    const quote = optionalWholeNumber(form.quoteTHB);
    if (quote === 'bad') return back(c, 'A quote is whole baht, or left empty.');
    try {
      answerInquiry(db, {
        operatorId: session.hostId, inquiryId: c.req.param('id'),
        answer: String(form.answer ?? ''), quoteTHB: quote,
      });
    } catch (err) {
      if (err instanceof InvalidInquiry) return back(c, err.message);
      throw err;
    }
    return back(c);
  });

  app.post('/inquiries/:id/decline', async (c) => {
    const session = currentSession(c)!;
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/inquiries'), 403);
    }
    try {
      declineInquiry(db, {
        operatorId: session.hostId, inquiryId: c.req.param('id'), reason: String(form.reason ?? ''),
      });
    } catch (err) {
      if (err instanceof InvalidInquiry) return back(c, err.message);
      throw err;
    }
    return back(c);
  });

  /*
    The operator writes down what the two of them agreed, once the stay has
    happened. NOT a reservation and not a price we set - see the note on
    `bookings` in migrations.ts.

    The figure is REQUIRED here, unlike the quote on an answer. A quote may be
    left empty because "ask me" is a real answer; a booking with no figure
    bills nothing and is only a row that looks like progress.
  */
  app.post('/inquiries/:id/booking', async (c) => {
    const session = currentSession(c)!;
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/inquiries'), 403);
    }
    const agreed = optionalWholeNumber(form.agreedTHB);
    if (agreed === 'bad' || agreed === null) {
      return back(c, 'What was agreed is whole baht, and a booking needs a figure.');
    }
    try {
      recordBooking(db, {
        operatorId: session.hostId, inquiryId: c.req.param('id'), agreedTHB: agreed,
      });
    } catch (err) {
      if (err instanceof InvalidInquiry) return back(c, err.message);
      throw err;
    }
    return back(c);
  });

  /*
    The operator cancels. Refused once the traveller has confirmed, by the
    service and by a CHECK on the table: a stay cannot have both happened and
    been cancelled, and a fee already computed from a confirmation cannot be
    undone from this side.
  */
  app.post('/inquiries/:id/booking/cancel', async (c) => {
    const session = currentSession(c)!;
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/inquiries'), 403);
    }
    try {
      cancelBooking(db, {
        inquiryId: c.req.param('id'), by: 'operator', actorId: session.hostId,
      });
    } catch (err) {
      if (err instanceof InvalidInquiry) return back(c, err.message);
      throw err;
    }
    return back(c);
  });

  app.get('/stories', (c) => {
    const session = currentSession(c)!;
    return c.html(storiesPage({
      locale: localeFor(c),
      hostName: session.hostName,
      reviewer: session.reviewer,
      canModerate: canModerate(session),
      pending: pendingStories(db, session.hostId),
      decided: decidedStories(db, session.hostId),
      csrf: csrfFor(session),
      open: storiesOpen(db),
    }));
  });

  /**
   * The door (docs/46). A moderator opens it when the first guest scans and
   * shuts it when the talk ends, from the phone on the stage; a host that
   * is not a moderator does not have the handle, and is not shown it.
   */
  /**
   * Organisations, and what they funded. Moderator only.
   *
   * A host who runs one quest must not be able to set the funding their own
   * work is measured against, so this is behind the same gate the review
   * moderation is, and the tab is hidden rather than disabled for everybody
   * else.
   */
  app.get('/organisations', (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    return c.html(organisationsPage({
      locale: localeFor(c),
      hostName: session.hostName,
      reviewer: session.reviewer,
      csrf: csrfFor(session),
      views: listOrganisations(db).map((org) => {
        const sponsorships = sponsorshipsFor(db, org.id);
        return {
          org,
          sponsorships,
          treeCommitments: treeCommitmentsFor(db, org.id),
          basis: basisFor(db, org.id),
          // Only this organisation's own stand-downs. A concession another
          // partner made is not this page's business and showing it here
          // would invite somebody to "undo" a statement they did not make.
          adjustments: adjustmentsForQuests(db, sponsorships.map((sp) => sp.questId))
            .filter((a) => a.orgId === org.id),
        };
      }),
      quests: listQuests(db, undefined, { everyHostQuest: true }).map((q) => ({ id: q.id, name: q.name.en })),
      error: c.req.query('error') ?? null,
      notice: c.req.query('notice') ?? null,
    }));
  });

  /**
   * Businesses asking to list (docs/67). Moderator only.
   *
   * Approving one creates an account that can put a claim in a business's
   * name in front of travellers, and `docs/62` step 1 makes that a decision
   * somebody has to have made a phone call for. Behind the same gate the
   * funding figures are, and the tab is hidden rather than disabled for
   * everybody else.
   */
  app.get('/applications', (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    return c.html(applicationsPage({
      locale: localeFor(c),
      hostName: session.hostName,
      reviewer: session.reviewer,
      csrf: csrfFor(session),
      pending: pendingApplications(db),
      decided: decidedApplications(db),
      error: c.req.query('error') ?? null,
    }));
  });

  app.post('/applications/:id/approve', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/applications'), 403);
    }
    let issued: { businessName: string; hostId: string; key: string };
    try {
      const result = approveApplication(db, {
        id: c.req.param('id'),
        hostId: String(form.hostId ?? ''),
        by: session.reviewer ?? session.hostName,
      });
      issued = {
        businessName: result.application.businessName,
        hostId: result.application.hostId!,
        key: result.key,
      };
    } catch (err) {
      if (err instanceof InvalidApplication) {
        return c.redirect(`/console/applications?error=${encodeURIComponent(err.message)}`, 303);
      }
      throw err;
    }
    /*
      RENDERED, NOT REDIRECTED. Every other decision on this console ends in a
      303 so a reload does not repeat it. This one cannot: the key exists only
      in this response, and bouncing through a redirect would mean either
      losing it or putting a live credential in a URL - where it lands in the
      browser's history, the proxy's log and the next screenshot.
    */
    return c.html(applicationsPage({
      locale: localeFor(c),
      hostName: session.hostName,
      reviewer: session.reviewer,
      csrf: csrfFor(session),
      pending: pendingApplications(db),
      decided: decidedApplications(db),
      issued,
    }), 200, { 'cache-control': 'no-store' });
  });

  app.post('/applications/:id/reject', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/applications'), 403);
    }
    try {
      rejectApplication(db, {
        id: c.req.param('id'),
        reason: String(form.reason ?? ''),
        by: session.reviewer ?? session.hostName,
      });
    } catch (err) {
      if (err instanceof InvalidApplication) {
        return c.redirect(`/console/applications?error=${encodeURIComponent(err.message)}`, 303);
      }
      throw err;
    }
    return c.redirect('/console/applications', 303);
  });

  /*
    -- The scrap buyer queue (CHV-33) --------------------------------------

    Behind the moderator gate, beside the operator queue, for the same
    reason: somebody is deciding whether a business a stranger named may be
    rung by a crew with a boatload of glass.

    NEITHER DECISION MINTS ANYTHING. Approving is a redirect like any other
    - there is no key to render once, which is why this pair has none of the
    care `/applications/:id/approve` takes over not putting a credential
    through a 303.
  */
  app.get('/scrap-buyers', (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    return c.html(scrapBuyersPage({
      locale: localeFor(c),
      hostName: session.hostName,
      reviewer: session.reviewer,
      csrf: csrfFor(session),
      pending: pendingScrapBuyers(db),
      decided: decidedScrapBuyers(db),
      error: c.req.query('error') ?? null,
    }));
  });

  app.post('/scrap-buyers/:id/approve', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/scrap-buyers'), 403);
    }
    try {
      approveScrapBuyer(db, {
        id: c.req.param('id'),
        by: session.reviewer ?? session.hostName,
      });
    } catch (err) {
      if (err instanceof InvalidScrapBuyer) {
        return c.redirect(`/console/scrap-buyers?error=${encodeURIComponent(err.message)}`, 303);
      }
      throw err;
    }
    return c.redirect('/console/scrap-buyers', 303);
  });

  app.post('/scrap-buyers/:id/reject', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/scrap-buyers'), 403);
    }
    try {
      rejectScrapBuyer(db, {
        id: c.req.param('id'),
        reason: String(form.reason ?? ''),
        by: session.reviewer ?? session.hostName,
      });
    } catch (err) {
      if (err instanceof InvalidScrapBuyer) {
        return c.redirect(`/console/scrap-buyers?error=${encodeURIComponent(err.message)}`, 303);
      }
      throw err;
    }
    return c.redirect('/console/scrap-buyers', 303);
  });

  app.post('/organisations', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/organisations'), 403);
    }
    try {
      addOrganisation(
        db,
        {
          name: String(form.name ?? ''),
          nameTh: typeof form.nameTh === 'string' ? form.nameTh : null,
          kind: String(form.kind ?? ''),
        },
        session.reviewer ?? session.hostName,
      );
    } catch (err) {
      if (err instanceof InvalidFunding) return c.redirect(`/console/organisations?error=${encodeURIComponent(err.message)}`, 303);
      throw err;
    }
    return c.redirect('/console/organisations', 303);
  });

  app.post('/organisations/:id/fund', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/organisations'), 403);
    }
    try {
      addSponsorship(
        db,
        {
          orgId: c.req.param('id'),
          questId: String(form.questId ?? ''),
          fundedTHB: Number(form.fundedTHB),
          perVerifiedTHB: Number(form.perVerifiedTHB),
          // Unticked is the default, and the default is the cautious one: a
          // figure nobody claimed was signed is declared.
          basis: form.basis === 'signed' ? 'signed' : 'declared',
        },
        session.reviewer ?? session.hostName,
      );
    } catch (err) {
      if (err instanceof InvalidFunding || err instanceof UnknownOrganisation) {
        return c.redirect(`/console/organisations?error=${encodeURIComponent(err.message)}`, 303);
      }
      throw err;
    }
    return c.redirect('/console/organisations', 303);
  });

  app.post('/organisations/:id/trees', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/organisations'), 403);
    }
    try {
      setTreeCommitment(db, c.req.param('id'), String(form.questId ?? ''), Number(form.treesPerVerified));
    } catch (err) {
      if (err instanceof InvalidTreeRecord) {
        return c.redirect(`/console/organisations?error=${encodeURIComponent(err.message)}`, 303);
      }
      throw err;
    }
    return c.redirect('/console/organisations', 303);
  });

  app.post('/organisations/:id/planting', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/organisations'), 403);
    }
    try {
      recordTreePlanting(db, {
        userId: String(form.userId ?? ''), sponsorId: c.req.param('id'), questId: String(form.questId ?? ''),
        trees: Number(form.trees), partner: String(form.partner ?? ''), plantedAt: String(form.plantedAt ?? ''),
        lat: Number(form.lat), lng: Number(form.lng),
        photo: {
          url: String(form.photoUrl ?? ''), credit: String(form.photoCredit ?? ''),
          licence: String(form.photoLicence ?? ''),
        },
      }, session.reviewer ?? session.hostName);
    } catch (err) {
      if (err instanceof InvalidTreeRecord) {
        return c.redirect(`/console/organisations?error=${encodeURIComponent(err.message)}`, 303);
      }
      throw err;
    }
    return c.redirect('/console/organisations', 303);
  });

  /*
    Money that arrived, recorded separately from the money that was agreed.

    A separate route and a separate form, not a fourth field on the funding
    one. Agreeing an amount and receiving it are different acts, usually days
    apart and often by different people, and a single form that took both
    would invite the figure to be typed once and then read as cash.
  */
  app.post('/organisations/:id/paid', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/organisations'), 403);
    }
    try {
      recordPayment(db, {
        orgId: c.req.param('id'),
        questId: String(form.questId ?? ''),
        receivedTHB: Number(form.receivedTHB),
      });
    } catch (err) {
      if (err instanceof InvalidFunding || err instanceof UnknownOrganisation) {
        return c.redirect(`/console/organisations?error=${encodeURIComponent(err.message)}`, 303);
      }
      throw err;
    }
    return c.redirect('/console/organisations', 303);
  });

  /*
    A partner standing down from a claim, and the two different ways it stops.

    `adjustment.ts` carries what this is and what it is not - the mechanism is
    borrowed from Article 6, where a government adjusts a national inventory
    under a treaty, and none of that is happening here.

    MODERATOR ONLY, and deliberately NOT scoped to the signed-in host the way
    the quest writes are. A stand-down is a statement about an ORGANISATION's
    reporting, recorded from a letter that organisation supplied, and the
    quests it touches may belong to several hosts. The organisations page is
    already moderator-only for exactly this reason.
  */
  app.post('/organisations/:id/stand-down', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/organisations'), 403);
    }
    try {
      standDown(db, {
        orgId: c.req.param('id'),
        questId: String(form.questId ?? ''),
        reason: String(form.reason ?? ''),
        recordedBy: session.reviewer ?? session.hostName,
      });
    } catch (err) {
      if (err instanceof InvalidAdjustment) {
        return c.redirect(`/console/organisations?error=${encodeURIComponent(err.message)}`, 303);
      }
      throw err;
    }
    return c.redirect('/console/organisations', 303);
  });

  /*
    Resuming and voiding are separate endpoints, not one endpoint with a flag.

    They mean different things - a partner claiming again from now on, versus
    a record that was wrong from the start - and only one of them is
    retroactive. A shared endpoint would put the difference in a form field,
    which is where it would eventually get set wrong.

    Both check that the adjustment belongs to the organisation in the path, so
    a crafted id cannot reach across to another partner's concession.
  */
  const endAdjustment = (
    orgId: string, id: string, reason: string, action: 'resume' | 'void',
  ): 'gone' | 'ok' | string => {
    const held = adjustmentById(db, id);
    if (held === null || held.orgId !== orgId) return 'gone';
    try {
      if (action === 'resume') resumeClaim(db, id, reason);
      else voidAdjustment(db, id, reason);
    } catch (err) {
      if (err instanceof InvalidAdjustment) return err.message;
      throw err;
    }
    return 'ok';
  };

  app.post('/organisations/:id/resume', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/organisations'), 403);
    }
    const out = endAdjustment(
      c.req.param('id'), String(form.id ?? ''), String(form.reason ?? ''), 'resume',
    );
    return c.redirect(
      out === 'ok' || out === 'gone'
        ? '/console/organisations'
        : `/console/organisations?error=${encodeURIComponent(out)}`,
      303,
    );
  });

  app.post('/organisations/:id/void-adjustment', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/organisations'), 403);
    }
    const out = endAdjustment(
      c.req.param('id'), String(form.id ?? ''), String(form.reason ?? ''), 'void',
    );
    return c.redirect(
      out === 'ok' || out === 'gone'
        ? '/console/organisations'
        : `/console/organisations?error=${encodeURIComponent(out)}`,
      303,
    );
  });

  app.post('/organisations/:id/unfund', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/organisations'), 403);
    }
    try {
      removeSponsorship(db, c.req.param('id'), String(form.questId ?? ''));
    } catch (err) {
      if (err instanceof InvalidFunding) {
        return c.redirect(`/console/organisations?error=${encodeURIComponent(err.message)}`, 303);
      }
      throw err;
    }
    return c.redirect('/console/organisations', 303);
  });

  app.post('/stories/door', async (c) => {
    const session = currentSession(c)!;
    if (!canModerate(session)) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/stories'), 403);
    }
    setStoriesOpen(db, form.open === '1', session.reviewer ?? session.hostName);
    return c.redirect('/console/stories', 303);
  });

  for (const which of ['media', 'poster'] as const) {
    app.get(`/stories/:id/${which}`, async (c) => {
      const session = currentSession(c)!;
      const blob = await fetchStoryMedia(db, c.req.param('id'), which, { forHost: session.hostId });
      if (!blob) return c.text('Not found', 404);
      return c.body(new Uint8Array(blob.bytes), 200, {
        'content-type': blob.mime,
        'cache-control': 'private, no-store',
        'content-security-policy': "default-src 'none'",
        'x-content-type-options': 'nosniff',
      });
    });
  }

  app.post('/stories/:id/:decision', async (c) => {
    const session = currentSession(c)!;
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/stories'), 403);
    }
    const decision = c.req.param('decision');
    if (decision !== 'approve' && decision !== 'hide') return c.text('Not found', 404);
    try {
      reviewStory(db, { hostId: session.hostId, storyId: c.req.param('id'), decision, reviewer: session.reviewer });
    } catch (e) {
      if ((e as Error).name === 'StoryNotFound') {
        return c.html(messagePage(localeFor(c), 'notFound', 'notInYourQueue', '/console/stories'), 404);
      }
      throw e;
    }
    return c.redirect('/console/stories', 303);
  });

  app.post('/statement', async (c) => {
    const session = currentSession(c)!;
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/statement'), 403);
    }
    // The period comes from the form, not the query string: what is issued
    // is what was on screen when the button was pressed.
    const period = readPeriod(form.from, form.to);
    try {
      const issued = issueStatement(db, session.hostId, period, session.reviewer);
      return c.redirect(`/console/statement?issued=${encodeURIComponent(issued.id)}`, 303);
    } catch (e) {
      if (e instanceof InvalidPeriod) {
        return c.html(messagePage(localeFor(c), 'statement', 'periodOutOfOrder', '/console/statement'), 400);
      }
      throw e;
    }
  });

  app.get('/sos', (c) => {
    const session = currentSession(c)!;
    const live = liveAlerts(db);
    // An escalated alert is one the system has already told the traveller
    // nobody answered. The desk must show that louder than anything else.
    const escalations = Object.fromEntries(
      live.map((a) => [a.id, escalationsFor(db, a.id)]),
    );
    // The trail matters more than the pin: a phone that stopped reporting looks
    // identical to a live one unless the desk is told otherwise.
    const trails = Object.fromEntries(live.map((a) => [a.id, summarise(db, a.id)]));
    return c.html(
      sosDeskPage(
        localeFor(c), session.hostName, session.reviewer,
        live, recentAlerts(db, 20), escalations, trails, canModerate(session),
        csrfFor(session),
      ),
    );
  });

  // Both carry the CSRF token, like every other state change on this console.
  // They were the two that did not, on the theory that SameSite=Strict was
  // enough - and a forged "acknowledge" is the worst forgery this system
  // has, because it tells someone in trouble that a named human has them.
  app.post('/sos/:id/acknowledge', async (c) => {
    const session = currentSession(c)!;
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/sos'), 403);
    }
    // The operator's NAME goes to the person in trouble, not "an operator".
    // Being told a human has you is the point.
    acknowledgeAlert(db, c.req.param('id'), session.reviewer ?? session.hostName);
    return c.redirect('/console/sos', 303);
  });

  app.post('/sos/:id/resolve', async (c) => {
    const session = currentSession(c)!;
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', '/console/sos'), 403);
    }
    resolveAlert(db, c.req.param('id'), session.reviewer ?? session.hostName);
    return c.redirect('/console/sos', 303);
  });

  // -- Review moderation --------------------------------------------------
  //
  // ROLE-gated, not host-scoped. Reviews are about places, which no host
  // owns, so there is nothing to scope by - and a hotel partner able to hide
  // a bad review of a rival's beach is a conflict the proof queue never has.
  // See docs/13-review-moderation.md.

  /** Refuse anything under /reviews to a non-moderator, in one place. */
  const requireModerator = (c: { req: { header: (n: string) => string | undefined } }) => {
    const session = currentSession(c)!;
    return canModerate(session) ? session : null;
  };

  // Reports on locally owned shops share the existing moderator session.
  app.get('/shop-reviews', (c) => {
    const session = requireModerator(c);
    if (!session) return c.html(messagePage(localeFor(c), 'moderatorsOnly', 'moderatorsOnlyBlurb'), 403);
    const escape = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
    const reports = db.prepare(`SELECT p.id,p.reason,p.created_at,r.body,r.rating,r.id AS review_id,s.name AS shop_name
      FROM local_shop_review_reports p JOIN local_shop_reviews r ON r.id=p.review_id
      JOIN local_shops s ON s.id=r.shop_id WHERE p.status='pending' ORDER BY p.created_at DESC LIMIT 100`).all() as unknown as {
      id: string; reason: string; created_at: string; body: string; rating: number; review_id: string; shop_name: string;
    }[];
    const entries = reports.map((r) => `<article style="background:white;border-radius:16px;padding:16px;margin:12px 0">
      <strong>${escape(r.shop_name)} · ${r.rating} ดาว</strong><p>${escape(r.body)}</p>
      <p>รายงาน: ${escape(r.reason)} · ${escape(r.created_at)}</p>
      <form method="post" action="/console/shop-reviews/${encodeURIComponent(r.id)}/decide">
        <input type="hidden" name="csrf" value="${escape(csrfFor(session))}">
        <button name="decision" value="hide">ซ่อนรีวิว</button>
        <button name="decision" value="dismiss">ยกเลิกรายงาน</button>
      </form></article>`).join('');
    const en = localeFor(c) === 'en';
    return c.html(`<!doctype html><html lang="${en ? 'en' : 'th'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${en ? 'Shop review reports' : 'รายงานรีวิวร้านค้า'}</title><link rel="stylesheet" href="/console/assets/modernist.css"></head><body style="padding:24px;max-width:900px;margin:auto;background:#edf6f9"><a href="/console/reviews">← ${en ? 'Place reviews' : 'รีวิวสถานที่'}</a> · <a href="/console/guides">${en ? 'Guide approvals' : 'อนุมัติไกด์'}</a><h1>${en ? 'Shop review reports' : 'รายงานรีวิวร้านค้า'}</h1>${entries || `<p>${en ? 'No reports waiting for review.' : 'ไม่มีรายงานค้างตรวจ'}</p>`}</body></html>`);
  });
  app.post('/shop-reviews/:id/decide', async (c) => {
    const session = requireModerator(c);
    if (!session) return c.html(messagePage(localeFor(c), 'moderatorsOnly', 'moderatorsOnlyBlurb'), 403);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain'), 403);
    const decision = String(form.decision);
    if (decision !== 'hide' && decision !== 'dismiss') return c.text('Invalid decision', 400);
    const report = db.prepare('SELECT review_id FROM local_shop_review_reports WHERE id=? AND status=?').get(c.req.param('id'), 'pending') as { review_id: string } | undefined;
    if (!report) return c.text('Report not found', 404);
    db.prepare('UPDATE local_shop_review_reports SET status=?,decided_at=?,decided_by=? WHERE id=?').run(decision === 'hide' ? 'resolved' : 'dismissed', new Date().toISOString(), session.reviewer ?? session.hostName, c.req.param('id'));
    if (decision === 'hide') db.prepare('UPDATE local_shop_reviews SET hidden_at=? WHERE id=?').run(new Date().toISOString(), report.review_id);
    return c.redirect('/console/shop-reviews', 303);
  });

  /*
    BOATS WAITING FOR A CHECK (console/boat-checks.ts).

    `boatsWaiting` and `decideBoat` have had tests since the boats were asked
    for, and the only door to them was `/internal/boats` behind one shared
    environment secret. This is the same two calls, behind the roles this
    console already keeps, so the check can be done by the person who walks
    the pier rather than by whoever holds a terminal.
  */
  app.get('/boat-checks', (c) => {
    const session = requireModerator(c);
    if (!session) return c.html(messagePage(localeFor(c), 'moderatorsOnly', 'moderatorsOnlyBlurb'), 403);
    return c.html(boatChecksPage({
      boats: boatsWaiting(db), locale: localeFor(c), csrf: csrfFor(session),
    }));
  });

  app.post('/boat-checks/:id/decide', async (c) => {
    const session = requireModerator(c);
    if (!session) return c.html(messagePage(localeFor(c), 'moderatorsOnly', 'moderatorsOnlyBlurb'), 403);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain'), 403);
    const decision = String(form.decision);
    if (decision !== 'verify' && decision !== 'refuse') return c.text('Invalid decision', 400);
    try {
      /*
        `updatedAt` is the version this moderator read, not null: a boat the
        owner changed after the page was drawn is refused rather than approved
        on the strength of what is no longer there.
      */
      decideBoat(
        db, c.req.param('id'), decision,
        typeof form.because === 'string' ? form.because : null,
        new Date(),
        typeof form.updatedAt === 'string' ? form.updatedAt : null,
      );
    } catch (err) {
      /*
        The service's own sentence - "the boat changed since you looked", "say
        why, so the owner can fix it" - is the answer. A generic page here
        would send a moderator back to a form with nothing to go on.
      */
      if (err instanceof BoatDeskRefused) return c.text(err.message, err.status as 400 | 404 | 409);
      throw err;
    }
    return c.redirect('/console/boat-checks', 303);
  });

  // Guide profiles and license documents are moderator-only until approved.
  /*
   * The guide review queue, which no longer gates anything.
   *
   * `148457f` made publication follow the owner's `active` flag alone, on
   * purpose: a guide is public the moment they activate the profile. This
   * page used to promise the opposite — "Only approved profiles are visible
   * in the app and on the map" — and that sentence outlived the behaviour it
   * described. A moderator reading it would reject a profile, believe they
   * had taken it off the map, and be wrong.
   *
   * So the page now says what is true, and says it first. Three things about
   * this queue are worth knowing before anyone decides its future:
   *
   *  - `decide` writes `guide_status` and never touches `active`, so approve
   *    and reject are both records of a decision and nothing more.
   *  - The only routes that set `pending` are the licence-document and
   *    profile-photo uploads, and `148457f` removed every screen that calls
   *    them. Nothing a guide does in the app can reach this list.
   *  - The licence image itself is still moderator-only, which is the one
   *    half of the old promise that held.
   *
   * Whether the queue should be removed, or re-wired to `active` so a
   * rejection actually takes a profile down, is a product decision. Until it
   * is made, the page does not pretend to be what it was.
   */
  app.get('/guides', (c) => {
    const session = requireModerator(c);
    if (!session) return c.html(messagePage(localeFor(c), 'moderatorsOnly', 'moderatorsOnlyBlurb'), 403);
    const en = localeFor(c) === 'en';
    const escape = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
    const guides = db.prepare(`SELECT s.id,s.name,s.area_key,s.description,s.guide_languages,s.guide_skills,s.guide_tour_styles,s.line_id AS guide_line_id,s.created_at,d.id AS document_id,p.id AS profile_photo_id
      FROM local_shops s LEFT JOIN local_guide_documents d ON d.shop_id=s.id LEFT JOIN local_guide_profile_photos p ON p.shop_id=s.id
      WHERE s.service_type='guide' AND s.guide_status='pending' ORDER BY s.created_at ASC LIMIT 100`).all() as unknown as {
      id: string; name: string; area_key: string; description: string; guide_languages: string; guide_skills: string; guide_tour_styles: string; guide_line_id: string; created_at: string; document_id: string | null; profile_photo_id: string | null;
    }[];
    const entries = guides.map((g) => { let skills: string[] = []; try { const parsed: unknown = JSON.parse(g.guide_skills); if (Array.isArray(parsed)) skills = parsed.filter((v): v is string => typeof v === 'string'); } catch { /* older profiles have no skills */ }
      return `<article style="background:white;border-radius:16px;padding:18px;margin:14px 0;box-shadow:0 2px 12px #123b6418">
      <h2 style="margin:0 0 8px">${escape(g.name)}</h2><p><strong>${en ? 'Area' : 'พื้นที่'}:</strong> ${escape(g.area_key)} · <strong>${en ? 'Languages' : 'ภาษา'}:</strong> ${escape(g.guide_languages)}</p>
      ${g.profile_photo_id ? `<img src="/shops/guide-photos/${encodeURIComponent(g.profile_photo_id)}" alt="${en ? 'Guide profile photo' : 'รูปโปรไฟล์ไกด์'}" style="width:96px;height:96px;border-radius:50%;object-fit:cover">` : ''}
      <p><strong>${en ? 'Skills' : 'ความสามารถ'}:</strong> ${skills.length ? `<ul>${skills.map((skill) => `<li>${escape(skill)}</li>`).join('')}</ul>` : '—'}</p><p><strong>${en ? 'Tour styles' : 'สไตล์ทัวร์'}:</strong> ${escape(g.guide_tour_styles)}</p><p><strong>LINE ID:</strong> ${escape(g.guide_line_id || '—')}</p><p>${escape(g.description)}</p>
      ${g.document_id ? `<p><a href="/console/guides/${encodeURIComponent(g.id)}/license" target="_blank" rel="noopener">${en ? 'View private license image' : 'ดูภาพใบอนุญาต (ข้อมูลส่วนตัว)'}</a></p>` : `<p style="color:#b91c1c">${en ? 'License image has not been uploaded; approval is unavailable.' : 'ยังไม่มีภาพใบอนุญาต จึงยังอนุมัติไม่ได้'}</p>`}
      <form method="post" action="/console/guides/${encodeURIComponent(g.id)}/decide"><input type="hidden" name="csrf" value="${escape(csrfFor(session))}">
      <button name="decision" value="approve" ${g.document_id ? '' : 'disabled'}>${en ? 'Approve and publish profile' : 'อนุมัติและเผยแพร่โปรไฟล์'}</button>
      <button name="decision" value="reject">${en ? 'Reject · request changes' : 'ปฏิเสธ · ให้แก้ไขข้อมูล'}</button></form>
      <small>${en ? 'Submitted' : 'ส่งเมื่อ'}: ${escape(g.created_at)}</small></article>`;
    }).join('');
    return c.html(`<!doctype html><html lang="${en ? 'en' : 'th'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${en ? 'Guide approvals' : 'ตรวจสอบโปรไฟล์ไกด์'}</title><link rel="stylesheet" href="/console/assets/modernist.css"></head><body style="padding:24px;max-width:900px;margin:auto;background:#edf6f9"><nav><a href="/console/shop-reviews">← ${en ? 'Shop review reports' : 'รายงานรีวิวร้านค้า'}</a></nav><h1>${en ? 'Guide profiles awaiting approval' : 'โปรไฟล์ไกด์ที่รอตรวจสอบ'}</h1><p>${en ? 'Approval does NOT control visibility. A guide profile is public as soon as its owner marks it active, whether it was approved, rejected, or never reviewed — approving or rejecting here records your decision and changes nothing a traveller sees. To take a profile down, deactivate it. License images are private and accessible to moderators only.' : 'การอนุมัติ “ไม่ได้” ควบคุมการแสดงผล โปรไฟล์ไกด์จะเป็นสาธารณะทันทีที่เจ้าของตั้งเป็น active ไม่ว่าจะอนุมัติ ปฏิเสธ หรือยังไม่เคยตรวจ — การกดอนุมัติหรือปฏิเสธที่นี่เป็นการบันทึกการตัดสินใจของคุณ และไม่เปลี่ยนสิ่งที่นักท่องเที่ยวเห็น หากต้องการเอาโปรไฟล์ลง ให้ปิดสถานะ active ภาพใบอนุญาตเป็นข้อมูลส่วนตัวและผู้ดูแลเท่านั้นที่เปิดดูได้'}</p>${entries || `<p>${en ? 'No guide profiles are waiting for review. Expect this list to stay empty: nothing in the app can add to it any more, because the licence and profile-photo upload screens were removed. An empty list does not mean every guide has been checked.' : 'ไม่มีโปรไฟล์ไกด์ที่รอตรวจสอบ และรายการนี้มีแนวโน้มจะว่างตลอด เพราะไม่มีส่วนใดในแอปที่เพิ่มเข้ามาได้อีก หน้าจออัปโหลดใบอนุญาตและรูปโปรไฟล์ถูกถอดออกไปแล้ว รายการว่างไม่ได้หมายความว่าไกด์ทุกคนถูกตรวจแล้ว'}</p>`}</body></html>`);
  });
  app.get('/guides/:id/license', async (c) => {
    if (!requireModerator(c)) return c.html(messagePage(localeFor(c), 'moderatorsOnly', 'moderatorsOnlyBlurb'), 403);
    const doc = db.prepare(`SELECT d.mime_type,d.bytes,d.storage_key FROM local_guide_documents d JOIN local_shops s ON s.id=d.shop_id
      WHERE d.shop_id=? AND s.service_type='guide'`).get(c.req.param('id')) as { mime_type: string; bytes: Uint8Array; storage_key: string | null } | undefined;
    if (!doc) return c.text('Not found', 404);
    // The licence may live in the object store now; see media-store.ts.
    const bytes = await mediaBytes(doc);
    if (!bytes) {
      if (doc.storage_key) console.error('[chivago] media: licence missing from the object store', doc.storage_key);
      return c.text('Not found', 404);
    }
    c.header('content-type', doc.mime_type); c.header('cache-control', 'private, no-store'); c.header('x-content-type-options', 'nosniff');
    return c.body(Buffer.from(bytes));
  });
  app.post('/guides/:id/decide', async (c) => {
    const session = requireModerator(c);
    if (!session) return c.html(messagePage(localeFor(c), 'moderatorsOnly', 'moderatorsOnlyBlurb'), 403);
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain'), 403);
    const decision = String(form.decision);
    if (decision !== 'approve' && decision !== 'reject') return c.text('Invalid decision', 400);
    const guide = db.prepare("SELECT id FROM local_shops WHERE id=? AND service_type='guide' AND guide_status='pending'").get(c.req.param('id')) as { id: string } | undefined;
    if (!guide) return c.text('Guide profile not found', 404);
    if (decision === 'approve' && !db.prepare('SELECT 1 FROM local_guide_documents WHERE shop_id=?').get(guide.id)) return c.text('License image required', 400);
    db.prepare('UPDATE local_shops SET guide_status=?,guide_reviewed_at=?,guide_reviewed_by=?,updated_at=? WHERE id=?').run(decision === 'approve' ? 'approved' : 'rejected', new Date().toISOString(), session.reviewer ?? session.hostName, new Date().toISOString(), guide.id);
    return c.redirect('/console/guides', 303);
  });

  app.get('/reviews', (c) => {
    const session = requireModerator(c);
    if (!session) {
      return c.html(
        messagePage(localeFor(c), 'moderatorsOnly', 'moderatorsOnlyBlurb'),
        403,
      );
    }
    const raw = c.req.query('filter');
    const counts = moderationCounts(db);
    // The desk opens on the most urgent thing that exists: an author
    // answering us, then a reader flagging somebody, then the low-star lens.
    // It never opens on an empty page.
    const fallback: ModerationFilter =
      counts.appeals > 0 ? 'appeals' : counts.reported > 0 ? 'reported' : 'low';
    const filter: ModerationFilter =
      raw === 'appeals' || raw === 'reported' || raw === 'all' || raw === 'visible'
      || raw === 'hidden' || raw === 'low'
        ? raw
        : fallback;
    return c.html(
      moderationPage(
        localeFor(c), session.hostName, session.reviewer,
        moderationQueue(db, filter), counts, filter,
        csrfFor(session), queueStats(db, session.hostId).pending,
        flaggedModerators(db).length,
        pendingBatches(db).length,
      ),
    );
  });

  app.post('/reviews/:id/hide', async (c) => {
    const session = requireModerator(c);
    if (!session) return c.html(messagePage(localeFor(c), 'moderatorsOnly', 'moderatorsOnlyBlurb'), 403);

    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain'), 403);
    }

    // A KEY, not a sentence. The moderator picks in their language and the
    // author reads it in theirs. A take-down with no recorded reason is
    // unaccountable, so an unknown key is a refusal rather than a null.
    const rawReason = String(form.reason ?? '');
    if (!isModerationReasonKey(rawReason)) {
      return c.html(messagePage(localeFor(c), 'reasonRequired', 'reasonRequiredBlurb', '/console/reviews'), 400);
    }

    hideReview(db, {
      reviewId: c.req.param('id'),
      reasonKey: rawReason,
      moderator: session.reviewer ?? session.hostName,
      note: String(form.note ?? '').trim() || null,
    });
    return c.redirect('/console/reviews', 303);
  });

  app.post('/reviews/:id/restore', async (c) => {
    const session = requireModerator(c);
    if (!session) return c.html(messagePage(localeFor(c), 'moderatorsOnly', 'moderatorsOnlyBlurb'), 403);

    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain'), 403);
    }
    restoreReview(db, c.req.param('id'), session.reviewer ?? session.hostName);
    return c.redirect('/console/reviews?filter=hidden', 303);
  });

  /**
   * "Looked at it, it is fine."
   *
   * The third outcome. Without it a moderator can only hide or ignore, and
   * ignoring leaves the row at the top of the queue until someone hides it to
   * make it go away - which turns a report into a slow removal.
   */
  app.post('/reviews/:id/dismiss', async (c) => {
    const session = requireModerator(c);
    if (!session) return c.html(messagePage(localeFor(c), 'moderatorsOnly', 'moderatorsOnlyBlurb'), 403);

    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain'), 403);
    }
    dismissReports(db, c.req.param('id'), session.reviewer ?? session.hostName);
    return c.redirect('/console/reviews', 303);
  });

  /**
   * Refuse an appeal. There is no matching "uphold" route: upholding is
   * restore, which already exists. Two routes that both restore would be two
   * chances to forget one of them.
   */
  app.post('/reviews/:id/appeal/decline', async (c) => {
    const session = requireModerator(c);
    if (!session) return c.html(messagePage(localeFor(c), 'moderatorsOnly', 'moderatorsOnlyBlurb'), 403);

    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain'), 403);
    }
    declineAppeal(db, {
      reviewId: c.req.param('id'),
      moderator: session.reviewer ?? session.hostName,
    });
    return c.redirect('/console/reviews?filter=appeals', 303);
  });

  /** What has been decided, and by whom. Moderators only, like the desk. */
  /**
   * Propose a batch.
   *
   * Registered BEFORE `/reviews/:id/...` so `batches` is never mistaken for a
   * review id — Hono matches in registration order, and a route that shadows
   * another is the kind of bug that only shows up with real data.
   */
  app.post('/reviews/batches/propose', async (c) => {
    const session = requireModerator(c);
    if (!session) return c.html(messagePage(localeFor(c), 'moderatorsOnly', 'moderatorsOnlyBlurb'), 403);

    const form = await c.req.parseBody({ all: true });
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain'), 403);
    }

    const raw = form.reviewId;
    const reviewIds = Array.isArray(raw) ? raw.map(String) : raw ? [String(raw)] : [];
    const reason = String(form.reason ?? '');
    if (reviewIds.length === 0 || !isModerationReasonKey(reason)) {
      return c.html(
        messagePage(localeFor(c), 'reasonRequired', 'reasonRequiredBlurb', '/console/reviews'),
        400,
      );
    }

    proposeBatch(db, {
      reviewIds,
      reasonKey: reason,
      note: String(form.note ?? '').trim() || null,
      proposedBy: session.reviewer ?? session.hostName,
    });
    return c.redirect('/console/reviews/batches', 303);
  });

  /** Proposals waiting for a second pair of eyes. */
  app.get('/reviews/batches', (c) => {
    const session = requireModerator(c);
    if (!session) {
      return c.html(messagePage(localeFor(c), 'moderatorsOnly', 'moderatorsOnlyBlurb'), 403);
    }
    const batches = pendingBatches(db).map((batch) => ({
      batch,
      preview: previewBatch(db, batch, BATCH_PREVIEW),
    }));
    return c.html(
      batchesPage(
        localeFor(c), session.hostName, session.reviewer, batches,
        csrfFor(session), queueStats(db, session.hostId).pending,
      ),
    );
  });

  app.post('/reviews/batches/:id/approve', async (c) => {
    const session = requireModerator(c);
    if (!session) return c.html(messagePage(localeFor(c), 'moderatorsOnly', 'moderatorsOnlyBlurb'), 403);

    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain'), 403);
    }
    try {
      approveBatch(db, {
        batchId: c.req.param('id'),
        approver: session.reviewer ?? session.hostName,
      });
    } catch (err) {
      // The one refusal a moderator will actually hit, and it needs to say
      // WHY rather than 500 at them.
      if (err instanceof SameApprover) {
        return c.html(
          messagePage(localeFor(c), 'filterBatches', 'batchOwnProposal', '/console/reviews/batches'),
          403,
        );
      }
      throw err;
    }
    return c.redirect('/console/reviews/batches', 303);
  });

  app.post('/reviews/batches/:id/cancel', async (c) => {
    const session = requireModerator(c);
    if (!session) return c.html(messagePage(localeFor(c), 'moderatorsOnly', 'moderatorsOnlyBlurb'), 403);

    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain'), 403);
    }
    cancelBatch(db, c.req.param('id'));
    return c.redirect('/console/reviews/batches', 303);
  });

  app.get('/reviews/log', (c) => {

    const session = requireModerator(c);
    if (!session) {
      return c.html(messagePage(localeFor(c), 'moderatorsOnly', 'moderatorsOnlyBlurb'), 403);
    }
    const moderator = c.req.query('moderator') || undefined;
    const rawAction = c.req.query('action');
    const action: ModerationAction | undefined =
      rawAction === 'hide' || rawAction === 'restore' || rawAction === 'dismiss'
      || rawAction === 'appeal_declined'
        ? rawAction
        : undefined;
    return c.html(
      auditLogPage(
        localeFor(c), session.hostName, session.reviewer,
        filteredLog(db, { moderator, action }),
        queueStats(db, session.hostId).pending,
        moderatorWatch(db),
        { moderator, action },
      ),
    );
  });

  app.post('/decide', async (c) => {
    const session = currentSession(c)!;
    const form = await c.req.parseBody();

    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain'), 403);
    }

    const proofId = String(form.proofId ?? '');
    const approved = String(form.decision ?? '') === 'approve';
    // A KEY, not a sentence: the reviewer picks in their language, the
    // volunteer reads it in theirs.
    const rawReason = String(form.reason ?? '').trim();
    const reasonKey = isRejectionReasonKey(rawReason) ? rawReason : null;
    const note = String(form.note ?? '').trim().slice(0, 500);

    const item = reviewItem(db, session.hostId, proofId);
    if (!item) {
      return c.html(messagePage(localeFor(c), 'notFound', 'notInYourQueue'), 404);
    }

    // A rejection with no explanation is a dead end for the volunteer: they
    // cannot fix what they were not told about.
    if (!approved && !reasonKey && !note) {
      return c.html(
        messagePage(
          localeFor(c), 'reasonRequired', 'reasonRequiredBlurb', `/console/proof/${proofId}`,
        ),
        400,
      );
    }

    resolveVerification(db, {
      userId: item.userId,
      questId: item.questId,
      proofId,
      approved,
      reasonKey,
      reviewedBy: session.reviewer,
      reviewNote: note || null,
    });
    // What the host SAW: the page carries the AI status it rendered, since
    // the opinion may have landed between loading the page and deciding.
    // Anything but a status falls back to what is stored now.
    const seen = String(form.assistSeen ?? '');
    recordAssistAtDecision(
      db,
      proofId,
      ['pass', 'warn', 'fail', 'unknown'].includes(seen)
        ? seen
        : item.checks.find((c) => c.key === 'ai')?.status ?? null,
    );
    hooks.afterDecision?.();

    return c.redirect('/console', 303);
  });

  return app;
}

/** Exposed for tests. */
export const __csrfFor = csrfFor;
