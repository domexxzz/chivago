import type { Context, Hono } from 'hono';
import type { HostSession } from '../host-auth.ts';
import type { DB } from '../db.ts';
import { isCalendarDate, islandDateKey } from '@chivago/core';
import {
  InvalidAccommodation, accommodationCalendar, accommodationGalleryOf, addRatePlan, addRoomType, cancelReservation,
  addRoomTypePhoto,
  confirmRoomCount, createProperty, createReservation, policiesOf, propertiesOf, reservationsOf,
  propertyOf, publishProblems, publishProperty, ratePlansOf, roomTypesOf, savePolicies,
  setRateAndAvailability, updateFacilities, updateLocation, updatePropertyInfo, updateRoomTypeBasics,
} from '../accommodation-service.ts';
import { boundedForm, BodyTooLarge } from '../http.ts';
import { MAX_BYTES, UnsupportedUpload } from '../uploads.ts';
import { accommodationsPage } from './accommodations.ts';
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

const BASE = '/console/accommodations';

export function mountAccommodationRoutes(app: Hono, deps: Deps): void {
  const { db, currentSession, localeFor, canModerate, marketplaceOnly, csrfFor, csrfValid } = deps;

  const draw = (c: Context, error: string | null = null) => {
    const session = currentSession(c)!;
    const id = c.req.query('id') ?? '';
    const step = Math.min(6, Math.max(1, Number(c.req.query('step') ?? 1) || 1));
    const calendarStart = c.req.query('calendarStart') ?? islandDateKey(new Date());
    const requestedGuestDate = c.req.query('guestDate') ?? '';
    const guestDate = isCalendarDate(requestedGuestDate) ? requestedGuestDate : islandDateKey(new Date());
    const selected = id ? propertyOf(db, session.hostId, id) : null;
    const properties = propertiesOf(db, session.hostId);
    return c.html(accommodationsPage({
      locale: localeFor(c), hostName: session.hostName, reviewer: session.reviewer,
      canModerate: canModerate(session), marketplaceOnly: marketplaceOnly(session), csrf: csrfFor(session),
      properties, selected, step, guestDate,
      galleryByProperty: Object.fromEntries(properties.map((property)=>[
        property.id, accommodationGalleryOf(db, session.hostId, property.id),
      ])),
      roomsByProperty: Object.fromEntries(properties.map((property)=>[
        property.id, roomTypesOf(db, session.hostId, property.id),
      ])),
      reservationsByProperty: Object.fromEntries(properties.map((property)=>[
        property.id, reservationsOf(db, session.hostId, property.id),
      ])),
      calendarByProperty: Object.fromEntries(properties.map((property)=>[
        property.id, accommodationCalendar(db, session.hostId, property.id, calendarStart, 14),
      ])),
      rooms: selected ? roomTypesOf(db, session.hostId, selected.id) : [],
      rates: selected ? ratePlansOf(db, session.hostId, selected.id) : [],
      policies: selected ? policiesOf(db, session.hostId, selected.id) : null,
      publishProblems: selected ? publishProblems(db, session.hostId, selected.id) : [], error,
    // This is the destination of a POST/Redirect/GET validation flow. The
    // action was rejected, but the recovered HTML page loaded successfully;
    // returning 400 here makes browsers report the page itself as a failed
    // resource and can suppress normal rendering in embedded webviews.
    }), 200);
  };

  app.get('/accommodations', (c) => {
    try { return draw(c, c.req.query('error') ?? null); }
    catch (err) {
      // A bookmark can retain a property id from another local database or a
      // previous operator session. Ownership must still fail closed, but the
      // safe recovery is the signed-in operator's own list. Echoing the
      // ownership exception as a 400 leaves a valid account on a broken page.
      if (err instanceof InvalidAccommodation) return c.redirect(BASE, 303);
      throw err;
    }
  });

  app.get('/accommodations/:id/guest-book', (c) => {
    const session=currentSession(c)!;
    const date=c.req.query('date')??'';
    if(!isCalendarDate(date)) return c.json({ok:false,error:'INVALID_DATE'},400);
    try {
      const confirmed=reservationsOf(db,session.hostId,c.req.param('id')??'')
        .filter((reservation)=>reservation.status==='confirmed');
      const guests=confirmed
        .filter((reservation)=>reservation.checkInDate<=date&&reservation.checkOutDate>=date)
        .map((reservation)=>({
          id:reservation.id,guestName:reservation.guestName,guestPhone:reservation.guestPhone,
          roomNumber:reservation.roomNumber,roomTypeName:reservation.roomTypeName,
          checkInDate:reservation.checkInDate,checkOutDate:reservation.checkOutDate,
          adults:reservation.adults,children:reservation.children,
          state:reservation.checkOutDate===date?'departure':reservation.checkInDate===date?'arrival':'in_house',
        }));
      return c.json({
        date,
        stats:{
          inHouse:confirmed.filter((reservation)=>reservation.checkInDate<=date&&reservation.checkOutDate>date).length,
          arrivals:confirmed.filter((reservation)=>reservation.checkInDate===date).length,
          departures:confirmed.filter((reservation)=>reservation.checkOutDate===date).length,
        },
        guests,
      });
    } catch(err) {
      if(err instanceof InvalidAccommodation) return c.json({ok:false,error:'NOT_FOUND'},404);
      throw err;
    }
  });

  const act = (path: string, step: number, next: number, run: (args: {
    session: HostSession; id: string; body: Record<string, unknown>;
    context: Context;
  }) => string | void | Promise<string | void>) => app.post(path, async (c) => {
    const session = currentSession(c)!;
    let body:Record<string,unknown>;
    try {
      body=(c.req.header('content-type')??'').includes('multipart/form-data')
        ? Object.fromEntries((await boundedForm(c,MAX_BYTES+128*1024)).entries())
        : await c.req.parseBody();
    } catch(error) {
      if(error instanceof BodyTooLarge) {
        const target=(c.req.param('id')??'')?`${BASE}?id=${encodeURIComponent(c.req.param('id')??'')}&step=${step}`:BASE;
        return c.redirect(`${target}${target.includes('?')?'&':'?'}error=${encodeURIComponent(error.message)}`,303);
      }
      throw error;
    }
    if (!csrfValid(session, body.csrf)) return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', BASE), 403);
    const id = c.req.param('id') ?? '';
    try {
      const made = await run({ session, id, body, context: c });
      return c.redirect(`${BASE}?id=${encodeURIComponent(made || id)}&step=${next}`, 303);
    } catch (err) {
      if (!(err instanceof InvalidAccommodation) && !(err instanceof UnsupportedUpload)) throw err;
      const target = id ? `${BASE}?id=${encodeURIComponent(id)}&step=${step}` : BASE;
      const separator = target.includes('?') ? '&' : '?';
      return c.redirect(`${target}${separator}error=${encodeURIComponent(err.message)}`, 303);
    }
  });

  act('/accommodations', 1, 2, ({session,body}) => createProperty(db, session.hostId, body).id);
  act('/accommodations/:id/info', 1, 4, ({session,id,body}) => updatePropertyInfo(db,session.hostId,id,body));
  act('/accommodations/:id/location', 2, 3, ({session,id,body}) => updateLocation(db,session.hostId,id,body));
  act('/accommodations/:id/facilities', 3, 4, ({session,id,body}) => updateFacilities(db,session.hostId,id,body));
  act('/accommodations/:id/room-types', 4, 4, async ({session,id,body}) => {
    const roomId=addRoomType(db,session.hostId,id,body);
    const photo=body.photoFile;
    if(photo instanceof File&&photo.size>0) await addRoomTypePhoto(
      db,session.hostId,id,roomId,Buffer.from(await photo.arrayBuffer()),
    );
  });
  act('/accommodations/:id/room-types/:roomId/basic', 4, 4, async ({session,id,body,context}) => {
    const roomId=context.req.param('roomId')??'';
    updateRoomTypeBasics(db, session.hostId, id, roomId, body);
    const photo=body.photoFile;
    if(photo instanceof File&&photo.size>0) await addRoomTypePhoto(
      db,session.hostId,id,roomId,Buffer.from(await photo.arrayBuffer()),
    );
  });
  act('/accommodations/:id/room-types/:roomId/confirm-count', 4, 4, ({session,id,body,context}) => {
    confirmRoomCount(db, session.hostId, id, context.req.param('roomId') ?? '', body.totalRooms);
  });
  act('/accommodations/:id/rate-plans', 5, 5, ({session,id,body}) => addRatePlan(db,session.hostId,id,body));
  act('/accommodations/:id/availability', 5, 5, ({session,id,body}) => {
    setRateAndAvailability(db,session.hostId,id,body);
  });
  act('/accommodations/:id/policies', 6, 6, ({session,id,body}) => savePolicies(db,session.hostId,id,body));
  act('/accommodations/:id/publish', 6, 6, ({session,id}) => {
    publishProperty(db,session.hostId,id);
  });

  app.post('/accommodations/:id/reservations', async (c) => {
    const session=currentSession(c)!; const body=await c.req.parseBody(); const id=c.req.param('id')??'';
    if(!csrfValid(session,body.csrf)) return c.html(messagePage(localeFor(c),'sessionExpired','signInAgain',BASE),403);
    try { createReservation(db,session.hostId,id,body); return c.redirect(BASE,303); }
    catch(err){ if(!(err instanceof InvalidAccommodation)) throw err; return c.redirect(`${BASE}?error=${encodeURIComponent(err.message)}`,303); }
  });

  app.post('/accommodations/reservations/:reservationId/cancel', async (c) => {
    const session=currentSession(c)!; const body=await c.req.parseBody();
    if(!csrfValid(session,body.csrf)) return c.html(messagePage(localeFor(c),'sessionExpired','signInAgain',BASE),403);
    try { cancelReservation(db,session.hostId,c.req.param('reservationId')??''); return c.redirect(BASE,303); }
    catch(err){ if(!(err instanceof InvalidAccommodation)) throw err; return c.redirect(`${BASE}?error=${encodeURIComponent(err.message)}`,303); }
  });
}
