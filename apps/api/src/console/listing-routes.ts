/**
 * `/console/listings`: an operator's tours, activities and transfers, the
 * photograph and facts a traveller reads on each, and the form that adds one.
 *
 * Every write re-checks ownership inside the service rather than trusting the
 * id in the path, exactly as the inquiry routes do.
 */

import type { Context, Hono } from 'hono';
import type { HostSession } from '../host-auth.ts';
import type { DB } from '../db.ts';
import { InvalidListing, addListing, listingsOf, setListingActive } from '../inquiry-service.ts';
import { removeListingPhoto, setListingDetails, setListingPhoto } from '../listing-details.ts';
import { boundedForm, BodyTooLarge } from '../http.ts';
import { MAX_BYTES, UnsupportedUpload } from '../uploads.ts';
import { listingsPage } from './listings.ts';
import type { Locale } from './i18n.ts';
import { messagePage } from './views.ts';

interface Deps {
  db: DB;
  currentSession: (c: Context) => HostSession | null;
  localeFor: (c: Context) => Locale;
  canModerate: (s: HostSession) => boolean;
  marketplaceOnly: (s: HostSession) => boolean;
  csrfFor: (s: HostSession) => string;
  csrfValid: (s: HostSession, submitted: unknown) => boolean;
}

const BASE = '/console/listings';
/** A photograph plus the few text fields beside it. */
const MAX_FORM_BYTES = MAX_BYTES + 128 * 1024;
const MINUTES_PER_HOUR = 60;
const DURATION_SENTENCE = 'A duration is whole minutes, between 15 minutes and 24 hours.';

/** Back to the page, to the listing's own card when there is one. */
const back = (c: Context, err?: string, listingId?: string) => c.redirect(
  `${BASE}${err ? `?error=${encodeURIComponent(err)}` : ''}${listingId ? `#listing-${encodeURIComponent(listingId)}` : ''}`,
  303,
);

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** Hours and minutes as two fields; both empty is "not said". */
function durationFrom(hoursField: unknown, minutesField: unknown): number | null {
  const h = text(hoursField);
  const m = text(minutesField);
  if (h === '' && m === '') return null;
  const hours = h === '' ? 0 : Number(h);
  const minutes = m === '' ? 0 : Number(m);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || minutes < 0
    || minutes >= MINUTES_PER_HOUR) {
    throw new InvalidListing(DURATION_SENTENCE);
  }
  return hours * MINUTES_PER_HOUR + minutes;
}

/** Empty is "not said"; anything else goes to the service to be checked. */
const numberOrNull = (v: unknown): number | null => (text(v) === '' ? null : Number(text(v)));

const optionalWholeNumber = (v: unknown): number | null | 'bad' => {
  const s = text(v);
  if (s === '') return null;
  const n = Number(s);
  return Number.isInteger(n) && n >= 0 ? n : 'bad';
};

export function mountListingRoutes(app: Hono, deps: Deps): void {
  const { db, currentSession, localeFor, canModerate, marketplaceOnly, csrfFor, csrfValid } = deps;
  const expired = (c: Context) => c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', BASE), 403);

  app.get('/listings', (c) => {
    const session = currentSession(c)!;
    return c.html(listingsPage({
      locale: localeFor(c),
      hostName: session.hostName,
      reviewer: session.reviewer,
      canModerate: canModerate(session),
      marketplaceOnly: marketplaceOnly(session),
      csrf: csrfFor(session),
      listings: listingsOf(db, session.hostId),
      error: c.req.query('error') ?? null,
    }));
  });

  app.post('/listings', async (c) => {
    const session = currentSession(c)!;
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) return expired(c);
    const from = optionalWholeNumber(form.fromTHB);
    if (from === 'bad') return back(c, 'A “from” price is whole baht, or left empty.');
    try {
      const made = addListing(db, {
        operatorId: session.hostId,
        kind: String(form.kind ?? ''),
        titleEn: String(form.titleEn ?? ''),
        titleTh: String(form.titleTh ?? ''),
        whereLabel: String(form.whereLabel ?? ''),
        fromTHB: from,
        licenceNo: String(form.licenceNo ?? ''),
      });
      // Straight to its card, where the photograph and facts go next.
      return back(c, undefined, made.id);
    } catch (err) {
      if (err instanceof InvalidListing) return back(c, err.message);
      throw err;
    }
  });

  app.post('/listings/:id/active', async (c) => {
    const session = currentSession(c)!;
    const form = await c.req.parseBody();
    if (!csrfValid(session, form.csrf)) return expired(c);
    const id = c.req.param('id');
    try {
      setListingActive(db, session.hostId, id, String(form.active ?? '') === '1');
    } catch (err) {
      if (err instanceof InvalidListing) return back(c, err.message);
      throw err;
    }
    return back(c, undefined, id);
  });

  /*
    The facts first, then the photograph: a refused photograph then costs the
    operator only the photograph, not the facts they typed beside it.
  */
  app.post('/listings/:id/details', async (c) => {
    const session = currentSession(c)!;
    const id = c.req.param('id');
    let form: Record<string, unknown>;
    try {
      form = (c.req.header('content-type') ?? '').includes('multipart/form-data')
        ? Object.fromEntries((await boundedForm(c, MAX_FORM_BYTES)).entries())
        : await c.req.parseBody();
    } catch (err) {
      if (err instanceof BodyTooLarge) return back(c, err.message, id);
      throw err;
    }
    if (!csrfValid(session, form.csrf)) return expired(c);
    try {
      setListingDetails(db, session.hostId, id, {
        durationMinutes: durationFrom(form.durationHours, form.durationMinutes),
        departsAt: text(form.departsAt),
        includesEn: text(form.includesEn),
        includesTh: text(form.includesTh),
        maxParty: numberOrNull(form.maxParty),
      });
      const photo = form.photoFile;
      if (text(form.removePhoto) === '1') {
        removeListingPhoto(db, session.hostId, id);
      } else if (photo instanceof File && photo.size > 0) {
        await setListingPhoto(db, session.hostId, id, Buffer.from(await photo.arrayBuffer()));
      }
    } catch (err) {
      if (err instanceof InvalidListing || err instanceof UnsupportedUpload) return back(c, err.message, id);
      throw err;
    }
    return back(c, undefined, id);
  });
}
