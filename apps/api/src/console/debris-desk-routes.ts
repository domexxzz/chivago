/**
 * Routes for the debris desk - see debris-desk-service.ts for who may see
 * what and why. Every state change carries the console's CSRF token, like the
 * SOS desk's: a forged "assign" would tell a reporter somebody is coming.
 */
import type { Context, Hono } from 'hono';
import { islandDateKey } from '@chivago/core';
import type { DB } from '../db.ts';
import {
  DebrisRunError, cancelDebrisRun, carryCaseOnRun, dropCaseFromRun, landDebrisRun, openDebrisRun, runsForDesk,
} from '../debris-boat-service.ts';
import {
  DebrisFundError, debrisValueFor, fundDebrisRewards, rewardFundersFor,
} from '../debris-value-service.ts';
import { listOrganisations } from '../organisation-service.ts';
import {
  DebrisDeskError, assignDebrisCase, closeDebrisCase, debrisCaseForDesk, debrisDesk, debrisDeskScope, dismissDebrisCase,
  readDebrisAfterPhotoForDesk, readDebrisPhotoForDesk, type DebrisDeskScope,
} from '../debris-desk-service.ts';
import type { HostSession } from '../host-auth.ts';
import { BodyTooLarge, boundedForm } from '../http.ts';
import { MAX_BYTES, UnsupportedUpload } from '../uploads.ts';
import { buyersForKinds } from '../scrap-buyer-service.ts';
import { debrisCasePage, debrisDeskPage, debrisNotYoursPage, type BuyersForCase } from './debris-desk.ts';
import { debrisValuePage } from './debris-value.ts';
import type { Locale } from './i18n.ts';
import { messagePage } from './views.ts';

interface Deps {
  db: DB;
  currentSession: (c: Context) => HostSession | null;
  localeFor: (c: Context) => Locale;
  canModerate: (s: HostSession) => boolean;
  csrfFor: (s: HostSession) => string;
  csrfValid: (s: HostSession, submitted: unknown) => boolean;
}

const DESK = '/console/debris';

export function mountDebrisDesk(app: Hono, deps: Deps): void {
  const { db, currentSession, localeFor, canModerate, csrfFor, csrfValid } = deps;

  const chromeOf = (c: Context, s: HostSession) => ({
    locale: localeFor(c), hostName: s.hostName, reviewer: s.reviewer, canModerate: canModerate(s),
  });

  const casePage = (c: Context, s: HostSession, scope: DebrisDeskScope, caseId: string, problem?: string, status: 200 | 400 | 409 | 413 | 415 = 200) => {
    const detail = debrisCaseForDesk(db, scope, caseId);
    if (!detail) return c.html(messagePage(localeFor(c), 'notFound', 'notInYourQueue', DESK), 404);
    /*
      WHAT WAS FOUND BEATS WHAT WAS REPORTED, once anybody has been.

      Before collection the kinds are what people standing on a beach said,
      and the card says so. After it they are what the crew wrote down, which
      is the list a merchant is actually being rung about - and they are not
      always the same list, which is the point of recording both.
    */
    const from = detail.collection ? 'found' : 'reported';
    const kinds = detail.collection ? detail.collection.foundKinds : detail.kinds;
    const buyers: BuyersForCase = { from, forKinds: buyersForKinds(db, kinds) };
    return c.html(debrisCasePage({
      ...chromeOf(c, s), detail, csrf: csrfFor(s), problem, runs: runsForDesk(db, scope), buyers,
    }), status);
  };

  app.get('/debris', (c) => {
    const session = currentSession(c)!;
    const scope = debrisDeskScope(db, session);
    if (scope.length === 0) {
      return c.html(debrisNotYoursPage({ ...chromeOf(c, session), municipality: session.hostType === 'municipality' }), 403);
    }
    return c.html(debrisDeskPage({ ...chromeOf(c, session), desk: debrisDesk(db, scope), csrf: csrfFor(session) }));
  });

  /*
    The cost page (CHV-35), registered BEFORE `/debris/:id` because `value` is
    a single segment and that route would otherwise read it as a case id.
  */
  const monthTo = (now: Date) => {
    const to = islandDateKey(now);
    return { from: `${to.slice(0, 7)}-01`, to };
  };

  const valuePage = (c: Context, s: HostSession, area: string, problem?: string, status: 200 | 400 | 403 = 200) => {
    const bodies = rewardFundersFor(db, area);
    const asked = c.req.query('org');
    // The asked-for body only if it funds THIS island: a query string must not
    // read another island's budget into this desk's page.
    const chosen = bodies.find((b) => b.id === asked) ?? bodies[0] ?? null;
    const period = {
      from: c.req.query('from') || monthTo(new Date()).from,
      to: c.req.query('to') || monthTo(new Date()).to,
    };
    return c.html(debrisValuePage({
      ...chromeOf(c, s),
      area,
      report: chosen ? debrisValueFor(db, chosen.id, area, period) : null,
      bodies,
      fundable: listOrganisations(db),
      csrf: csrfFor(s),
      problem,
    }), status);
  };

  app.get('/debris/value', (c) => {
    const session = currentSession(c)!;
    const scope = debrisDeskScope(db, session);
    if (scope.length === 0) {
      return c.html(debrisNotYoursPage({ ...chromeOf(c, session), municipality: session.hostType === 'municipality' }), 403);
    }
    return valuePage(c, session, scope[0]!);
  });

  app.post('/debris/value/fund', async (c) => {
    const session = currentSession(c)!;
    const scope = debrisDeskScope(db, session);
    if (scope.length === 0) {
      return c.html(debrisNotYoursPage({ ...chromeOf(c, session), municipality: session.hostType === 'municipality' }), 403);
    }
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', `${DESK}/value`), 403);
    }
    /*
      The island comes from the SCOPE, never from the form. A posted `area`
      would let a desk record a budget against somebody else's island, and the
      only reason the form carries one is to be ignored here.
    */
    const area = scope[0]!;
    try {
      fundDebrisRewards(db, {
        orgId: String(form.orgId ?? ''),
        area,
        fundedTHB: Number(form.fundedTHB),
        basis: form.basis === 'signed' ? 'signed' : 'declared',
      }, session.reviewer ?? session.hostName);
    } catch (err) {
      if (err instanceof DebrisFundError) {
        return valuePage(c, session, area, fundProblem(err, localeFor(c)), 400);
      }
      throw err;
    }
    return c.redirect('/console/debris/value', 303);
  });

  // Registered before `/debris/:id` for the reader, though the segment count already keeps them apart.
  app.get('/debris/photo/:reportId', async (c) => {
    const session = currentSession(c)!;
    const photo = await readDebrisPhotoForDesk(db, debrisDeskScope(db, session), c.req.param('reportId'));
    if (!photo) return c.text('Not found', 404);
    return c.body(new Uint8Array(photo.bytes), 200, {
      'content-type': photo.mime,
      // A reporter's photograph: never in a shared cache, never kept after the tab closes.
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    });
  });

  app.get('/debris/:id', (c) => {
    const session = currentSession(c)!;
    return casePage(c, session, debrisDeskScope(db, session), c.req.param('id'));
  });

  const decision = (action: 'assign' | 'dismiss') => async (c: Context) => {
    const session = currentSession(c)!;
    const caseId = c.req.param('id') ?? '';
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', `${DESK}/${caseId}`), 403);
    }
    const scope = debrisDeskScope(db, session);
    const actor = session.reviewer ?? session.hostName;
    try {
      if (action === 'assign') assignDebrisCase(db, scope, caseId, actor, String(form.note ?? ''));
      else dismissDebrisCase(db, scope, caseId, actor, String(form.reason ?? ''));
      return c.redirect(`${DESK}/${caseId}`, 303);
    } catch (err) {
      if (!(err instanceof DebrisDeskError)) throw err;
      if (err.code === 'NOT_FOUND') return c.html(messagePage(localeFor(c), 'notFound', 'notInYourQueue', DESK), 404);
      const locale = localeFor(c);
      const problem = err.code === 'REASON_REQUIRED'
        ? (locale === 'en' ? 'Say why it is being closed: the reporter is shown that it was closed.'
          : locale === 'zh' ? '请说明结案原因：报告人会看到已结案。'
            : 'กรุณาระบุเหตุผล ผู้รายงานจะเห็นว่าเคสถูกปิด')
        : (locale === 'en' ? 'This case has already been decided.' : locale === 'zh' ? '此案件已有决定。' : 'เคสนี้ตัดสินไปแล้ว');
      return casePage(c, session, scope, caseId, problem, err.code === 'REASON_REQUIRED' ? 400 : 409);
    }
  };

  app.post('/debris/:id/assign', decision('assign'));
  app.post('/debris/:id/dismiss', decision('dismiss'));

  /*
    Closing the job (F7). Multipart, because the after photo rides with it,
    and read with a ceiling like every other upload here. The token is in the
    form, so it is checked once the form is read and before anything is kept.
  */
  app.post('/debris/:id/close', async (c) => {
    const session = currentSession(c)!;
    const caseId = c.req.param('id');
    const locale = localeFor(c);
    const scope = debrisDeskScope(db, session);
    const said = (en: string, th: string, zh: string) => (locale === 'en' ? en : locale === 'zh' ? zh : th);
    let form: FormData;
    try {
      form = await boundedForm(c, MAX_BYTES + 64 * 1024);
    } catch (err) {
      if (!(err instanceof BodyTooLarge)) throw err;
      return casePage(c, session, scope, caseId, said('The photo is too large to send.', 'รูปใหญ่เกินกว่าจะส่งได้', '照片太大，无法发送。'), 413);
    }
    if (!csrfValid(session, form.get('csrf'))) {
      return c.html(messagePage(locale, 'sessionExpired', 'signInAgain', `${DESK}/${caseId}`), 403);
    }
    const photo = form.get('afterPhoto');
    // One answer on the form: 'none', or how much is left. Nothing else maps to an outcome.
    const left = form.get('left');
    const outcome = left === 'none' ? 'all' : typeof left === 'string' && left !== '' ? 'partial' : undefined;
    try {
      await closeDebrisCase(db, scope, caseId, session.reviewer ?? session.hostName, {
        weightKg: form.get('weightKg') ?? undefined,
        foundKinds: form.getAll('foundKinds'),
        outcome,
        leftAmount: outcome === 'partial' ? left : undefined,
        afterPhoto: photo instanceof File && photo.size > 0 ? Buffer.from(await photo.arrayBuffer()) : null,
      });
      return c.redirect(`${DESK}/${caseId}`, 303);
    } catch (err) {
      if (err instanceof UnsupportedUpload) {
        return casePage(c, session, scope, caseId, said('The after photo must be a JPEG, PNG or WebP.', 'รูปหลังเก็บต้องเป็น JPEG, PNG หรือ WebP', '清理后照片必须是 JPEG、PNG 或 WebP。'), 415);
      }
      if (!(err instanceof DebrisDeskError)) throw err;
      if (err.code === 'NOT_FOUND') return c.html(messagePage(locale, 'notFound', 'notInYourQueue', DESK), 404);
      const problem = {
        WEIGHT_REQUIRED: said('Weigh it first: the weight in kilograms, as the scale read.', 'ชั่งก่อน ใส่น้ำหนักเป็นกิโลกรัมตามที่ตาชั่งอ่านได้', '请先称重：填写秤上读数（公斤）。'),
        OUTCOME_REQUIRED: said('Say what is left on the sand: nothing, or how much.', 'ระบุว่าเหลืออะไรบนหาด ไม่เหลือ หรือเหลือมากแค่ไหน', '请说明沙滩上还剩什么：没有，或剩多少。'),
        LEFT_REQUIRED: said('Say how much is left, so the rest goes back on the queue.', 'ระบุว่าเหลือมากแค่ไหน ส่วนที่เหลือจะกลับเข้าคิว', '请说明剩余多少，以便重新排队。'),
        NOT_OPEN: said('This case has already been decided.', 'เคสนี้ตัดสินไปแล้ว', '此案件已有决定。'),
        REASON_REQUIRED: said('Say why.', 'กรุณาระบุเหตุผล', '请说明原因。'),
      }[err.code];
      return casePage(c, session, scope, caseId, problem, err.code === 'NOT_OPEN' ? 409 : 400);
    }
  });


  /*
    The boat half (CHV-36). Every one of these writes down something a person
    arranged; none of them asks a boat for anything, so there is nothing here
    that reaches outside the island's own records.

    Registered before `/debris/:id` would matter if the segment counts
    collided; they do not, but these stay together for reading.
  */
  const fundProblem = (err: DebrisFundError, locale: Locale): string => {
    const said = (en: string, th: string, zh: string) => (locale === 'en' ? en : locale === 'zh' ? zh : th);
    return {
      NO_SUCH_ORG: said(
        'No such body. Pick one that is on the books rather than typing a name.',
        'ไม่มีหน่วยงานนี้ เลือกจากที่มีในระบบ ไม่ใช่พิมพ์ชื่อเอง',
        '没有此机构。请从系统中选择，而不是自行输入名称。'),
      AMOUNT_INVALID: said('A budget is zero or more.', 'งบต้องเป็นศูนย์หรือมากกว่า', '预算须为零或以上。'),
      AREA_INVALID: said('Say which island.', 'ระบุว่าเกาะไหน', '请说明是哪个岛。'),
    }[err.code];
  };

  const runProblem = (err: DebrisRunError, locale: Locale): string => {
    const said = (en: string, th: string, zh: string) => (locale === 'en' ? en : locale === 'zh' ? zh : th);
    return {
      BOAT_REQUIRED: said('Say which boat.', 'ระบุว่าเรือลำไหน', '请说明哪条船。'),
      ARRANGED_BY_REQUIRED: said(
        'Say who arranged it: a run with no name behind it is a rumour.',
        'ระบุว่าใครเป็นคนนัด เที่ยวเรือที่ไม่มีชื่อคนนัดคือข่าวลือ',
        '请说明是谁安排的：没有负责人的船趟只是传闻。'),
      REASON_REQUIRED: said(
        'Say why no boat came: the next officer needs to know.',
        'ระบุว่าทำไมเรือไม่มา เจ้าหน้าที่คนถัดไปต้องรู้',
        '请说明船为何未到：下一位值班人员需要知道。'),
      DAY_HAS_PASSED: said('That day has gone by.', 'วันนั้นผ่านไปแล้ว', '那天已经过去了。'),
      REACHABLE_ON_FOOT: said(
        'That one can be reached on foot, so it stays on the land list.',
        'เคสนั้นเดินเข้าถึงได้ จึงอยู่ในรายการฝั่งบกตามเดิม',
        '那个案件可步行到达，因此仍留在陆上清单中。'),
      RUN_IS_OVER: said('That run is finished.', 'เที่ยวเรือนั้นจบแล้ว', '那趟船已结束。'),
      ALREADY_ON_A_RUN: said('That case is already on a boat.', 'เคสนั้นอยู่บนเที่ยวเรืออื่นแล้ว', '那个案件已在另一趟船上。'),
      WEIGHT_OUT_OF_RANGE: said(
        'Check the weight: that is more than a boat carries.',
        'ตรวจน้ำหนักอีกครั้ง มากกว่าที่เรือบรรทุกได้',
        '请核对重量：超过船的载量。'),
      NOT_YOUR_ISLAND: said('That run belongs to another island.', 'เที่ยวเรือนั้นเป็นของเกาะอื่น', '那趟船属于其他岛。'),
      NO_SUCH_RUN: said('No such run.', 'ไม่พบเที่ยวเรือนี้', '找不到该船趟。'),
      NO_SUCH_CASE: said('No such case on your island.', 'ไม่พบเคสนี้บนเกาะของคุณ', '在您的岛上找不到该案件。'),
    }[err.code];
  };

  /** Shared by every boat route: the token, the scope, and the officer's name. */
  const boatAct = (
    run: (scope: ReturnType<typeof debrisDeskScope>, actor: string, form: Record<string, unknown>, c: Context) => void,
    backTo: (c: Context) => string,
  ) => async (c: Context) => {
    const session = currentSession(c)!;
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', DESK), 403);
    }
    const scope = debrisDeskScope(db, session);
    try {
      run(scope, session.reviewer ?? session.hostName, form, c);
      return c.redirect(backTo(c), 303);
    } catch (err) {
      if (!(err instanceof DebrisRunError)) throw err;
      const locale = localeFor(c);
      const caseId = c.req.param('caseId');
      // A refusal about one case belongs on that case's page; the rest on the queue.
      if (caseId) return casePage(c, session, scope, caseId, runProblem(err, locale), 400);
      return c.html(
        debrisDeskPage({ ...chromeOf(c, session), desk: debrisDesk(db, scope), csrf: csrfFor(session), problem: runProblem(err, locale) }),
        400,
      );
    }
  };

  app.post('/debris/boats', boatAct((scope, actor, form) => {
    openDebrisRun(db, scope, {
      // One island per desk today, so the run belongs to the scope's island;
      // a desk that ever sees two will need to ask which.
      area: scope[0]!,
      plannedFor: String(form.plannedFor ?? ''),
      boatName: String(form.boatName ?? ''),
      saidBy: 'officer',
      landingName: String(form.landingName ?? ''),
      arrangedBy: String(form.arrangedBy ?? actor),
    });
  }, () => DESK));

  app.post('/debris/boats/:runId/land', boatAct((scope, actor, form, c) => {
    landDebrisRun(db, scope, c.req.param('runId') ?? '', {
      weightKg: Number(form.weightKg),
      landingName: String(form.landingName ?? ''),
    }, actor);
  }, () => DESK));

  app.post('/debris/boats/:runId/cancel', boatAct((scope, actor, form, c) => {
    cancelDebrisRun(db, scope, c.req.param('runId') ?? '', String(form.reason ?? ''), actor);
  }, () => DESK));

  // The case comes from the path; which boat comes from the officer's choice on the form.
  app.post('/debris/boats/carry/:caseId', boatAct((scope, actor, form, c) => {
    carryCaseOnRun(db, scope, String(form.runId ?? ''), c.req.param('caseId') ?? '', actor);
  }, (c) => `${DESK}/${c.req.param('caseId')}`));

  app.post('/debris/boats/:runId/off/:caseId', boatAct((scope, actor, _form, c) => {
    dropCaseFromRun(db, scope, c.req.param('runId') ?? '', c.req.param('caseId') ?? '', actor);
  }, (c) => `${DESK}/${c.req.param('caseId')}`));

  app.get('/debris/after/:caseId', async (c) => {
    const session = currentSession(c)!;
    const photo = await readDebrisAfterPhotoForDesk(db, debrisDeskScope(db, session), c.req.param('caseId'));
    if (!photo) return c.text('Not found', 404);
    return c.body(new Uint8Array(photo.bytes), 200, {
      'content-type': photo.mime, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff',
    });
  });
}
