/** Session-authenticated staff routes for the Campus Care queue. */
import type { Context, Hono } from 'hono';
import type { DB } from '../db.ts';
import type { HostSession } from '../host-auth.ts';
import { boundedForm, BodyTooLarge } from '../http.ts';
import {
  CampusCareError, assignCampusCareCase, campusCareCaseForDesk, campusCareDeskCases, campusCareDeskScope,
  campusCarePhotoForDesk, closeCampusCareCase, dismissCampusCareCase, startCampusCareCase,
} from '../campus-care-service.ts';
import type { Locale } from './i18n.ts';
import { campusCareCasePage, campusCareDeniedPage, campusCareDeskPage } from './campus-care.ts';
import { messagePage } from './views.ts';

interface Deps {
  db: DB;
  currentSession: (c: Context) => HostSession | null;
  localeFor: (c: Context) => Locale;
  canModerate: (s: HostSession) => boolean;
  csrfFor: (s: HostSession) => string;
  csrfValid: (s: HostSession, submitted: unknown) => boolean;
  afterDecision?: () => void;
}
const DESK = '/console/campus-care';

export function mountCampusCare(app: Hono, deps: Deps): void {
  const { db, currentSession, localeFor, canModerate, csrfFor, csrfValid, afterDecision } = deps;
  const chrome = (c: Context, session: HostSession) => ({
    locale: localeFor(c), hostName: session.hostName, reviewer: session.reviewer, canModerate: canModerate(session),
  });
  const drawCase = (c: Context, session: HostSession, id: string, problem?: string, status: 200 | 400 | 409 | 413 = 200) => {
    const item = campusCareCaseForDesk(db, campusCareDeskScope(db, session), id);
    if (!item) return c.html(messagePage(localeFor(c), 'notFound', 'notInYourQueue', DESK), 404);
    return c.html(campusCareCasePage({ ...chrome(c, session), item, csrf: csrfFor(session), problem }), status);
  };

  app.get('/campus-care', (c) => {
    const session = currentSession(c)!;
    const scope = campusCareDeskScope(db, session);
    if (scope.length === 0) return c.html(campusCareDeniedPage(chrome(c, session)), 403);
    return c.html(campusCareDeskPage({ ...chrome(c, session), cases: campusCareDeskCases(db, scope) }));
  });
  app.get('/campus-care/:id', (c) => drawCase(c, currentSession(c)!, c.req.param('id') ?? ''));
  app.get('/campus-care/:id/photo', (c) => {
    const session = currentSession(c)!;
    const photo = campusCarePhotoForDesk(db, campusCareDeskScope(db, session), c.req.param('id') ?? '');
    return photo
      ? c.body(new Uint8Array(photo.bytes), 200, { 'content-type': photo.mime, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' })
      : c.body('Not found', 404);
  });

  const decide = (action: 'assign' | 'start' | 'close' | 'dismiss') => async (c: Context) => {
    const session = currentSession(c)!;
    const id = c.req.param('id') ?? '';
    let form: FormData;
    try { form = await boundedForm(c, 16 * 1024); }
    catch (err) {
      if (!(err instanceof BodyTooLarge)) throw err;
      return drawCase(c, session, id, 'The form is too large.', 413);
    }
    if (!csrfValid(session, form.get('csrf'))) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', `${DESK}/${id}`), 403);
    }
    const scope = campusCareDeskScope(db, session);
    const actor = session.reviewer ?? session.hostName;
    try {
      if (action === 'assign') assignCampusCareCase(db, scope, id, actor, form.get('assignee'));
      else if (action === 'start') startCampusCareCase(db, scope, id, actor, form.get('note'));
      else if (action === 'close') closeCampusCareCase(db, scope, id, actor, form.get('note'));
      else dismissCampusCareCase(db, scope, id, actor, form.get('note'));
      afterDecision?.();
      return c.redirect(`${DESK}/${id}`, 303);
    } catch (err) {
      if (!(err instanceof CampusCareError)) throw err;
      if (err.code === 'CAMPUS_CARE_NOT_FOUND') return c.html(messagePage(localeFor(c), 'notFound', 'notInYourQueue', DESK), 404);
      return drawCase(c, session, id, err.message, err.status === 409 ? 409 : 400);
    }
  };
  app.post('/campus-care/:id/assign', decide('assign'));
  app.post('/campus-care/:id/start', decide('start'));
  app.post('/campus-care/:id/close', decide('close'));
  app.post('/campus-care/:id/dismiss', decide('dismiss'));
}
