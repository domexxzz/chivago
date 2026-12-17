import type { Context, Hono } from 'hono';
import type { HostSession } from '../host-auth.ts';
import type { DB } from '../db.ts';
import { isCalendarDate, islandDateKey } from '@chivago/core';
import {
  InvalidAccommodation, accommodationCalendar, accommodationGalleryOf, addRatePlan, addRoomType, cancelReservation,
  addRoomTypePhoto,
  confirmRoomCount, createProperty, createReservation, policiesOf, propertiesOf, reservationsOf,
  propertyOf, publishProblems, publishProperty, ratePlansOf, roomTypesOf, savePolicies,
  updateFacilities, updateLocation, updatePropertyInfo, updateRoomTypeBasics,
  removePhoto, removeRatePlan, removeRoomType, unpublishProperty,
  addRoomNumbers, roomUnits, roomUnitCounts, setRoomUnitStatus,
  removeRoomUnit,
} from '../accommodation-service.ts';
import { openForSale, roomSaleReadiness, setStopSell, shortNightsOf } from '../accommodation-sale.ts';
import { bookingOpenFor, stayBookingIsOpen } from '../accommodation-booking-policy.ts';
import { startTakingBookings, stopTakingBookings } from '../accommodation-opening.ts';
import { bookingNewsOf, markBookingNewsSeen } from '../accommodation-news.ts';
import {
  checkIn, checkOut, confirmReservation, deskDay, editReservation, markNoShow, undoCheckIn,
} from '../accommodation-desk.ts';
import {
  assignRoom, freeRoomsFor, housekeepingQueue, roomBoard, roomCalendar, setHousekeeping,
  unassignRoom, type RoomUnitView,
} from '../accommodation-rooms.ts';
import { recordPayment, refundPayment } from '../accommodation-payments.ts';
import { guestBook } from '../accommodation-guests.ts';
import { dashboard as propertyDashboard, periodReport } from '../accommodation-reports.ts';
import { isOpsView, type OpsData, type OpsView, type SaleStatus } from './accommodation-ops.ts';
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

  /*
    ONLY THE SCREEN BEING LOOKED AT IS BUILT.

    Every one of these is several queries over a property's whole history, and
    a desk that wants today's arrivals should not pay for the year's revenue
    report to be totalled first. The nulls are the point: each view fills in
    its own field and leaves the rest alone.
  */
  const opsFor = (
    c: Context, session: HostSession, propertyId: string, view: OpsView,
  ): OpsData => {
    const today = islandDateKey(new Date());
    const asked = c.req.query('opsDate') ?? '';
    const date = isCalendarDate(asked) ? asked : today;
    const search = String(c.req.query('search') ?? '').slice(0, 80);
    const blank: OpsData = {
      date, search, desk: null, board: null, grid: null, housekeeping: null,
      guests: null, report: null, dashboard: null, freeRooms: {},
    };

    if (view === 'desk') {
      const day = deskDay(db, session.hostId, propertyId, date);
      const freeRooms: Record<string, RoomUnitView[]> = {};
      const seen = new Set<string>();
      for (const entry of [...day.arrivals, ...day.inHouse, ...day.departures]) {
        if (seen.has(entry.reservationId)) continue;
        seen.add(entry.reservationId);
        /* Its own booking must not count against it, or a move looks impossible. */
        freeRooms[entry.reservationId] = freeRoomsFor(
          db, propertyId, entry.roomTypeId, entry.checkInDate, entry.checkOutDate,
          entry.reservationId,
        );
      }
      return { ...blank, desk: day, freeRooms };
    }
    if (view === 'rooms') return { ...blank, board: roomBoard(db, session.hostId, propertyId, date) };
    if (view === 'grid') return { ...blank, grid: roomCalendar(db, session.hostId, propertyId, date, 14) };
    if (view === 'housekeeping') {
      return { ...blank, housekeeping: housekeepingQueue(db, session.hostId, propertyId, date) };
    }
    if (view === 'guests') return { ...blank, guests: guestBook(db, session.hostId, propertyId, search) };
    if (view === 'reports') {
      /* A calendar month to the day after today, which is the span anybody asks for first. */
      const askedFrom = c.req.query('reportFrom') ?? '';
      const askedTo = c.req.query('reportTo') ?? '';
      const from = isCalendarDate(askedFrom) ? askedFrom : `${today.slice(0, 7)}-01`;
      const fallbackTo = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000)
        .toISOString().slice(0, 10);
      const to = isCalendarDate(askedTo) && askedTo > from ? askedTo : fallbackTo;
      return { ...blank, report: periodReport(db, session.hostId, propertyId, from, to) };
    }
    return { ...blank, dashboard: propertyDashboard(db, session.hostId, propertyId, date) };
  };

  /** The three existing readers, joined into the one question an operator asks. */
  const saleStatusOf = (session: HostSession, propertyId: string): SaleStatus => {
    const readiness = roomSaleReadiness(db, session.hostId, propertyId);
    return {
      published: propertyOf(db, session.hostId, propertyId).status === 'published',
      rooms: roomTypesOf(db, session.hostId, propertyId).map((room) => {
        const ready = readiness.find((item) => item.roomTypeId === room.id);
        return {
          id: room.id,
          name: room.name,
          minRateTHB: room.minRateTHB,
          sellable: ready?.sellable ?? false,
          needsRatePlan: ready?.needsRatePlan ?? true,
          needsOpenNights: ready?.needsOpenNights ?? false,
          needsPublish: ready?.needsPublish ?? false,
          openNights: ready?.openNights ?? 0,
          openUntil: ready?.openUntil ?? null,
          fromTHB: ready?.fromTHB ?? null,
          stoppedNights: ready?.stoppedNights ?? 0,
          allOutOfService: ready?.allOutOfService ?? false,
        };
      }),
      bookingOpen: stayBookingIsOpen(),
      blockers: publishProblems(db, session.hostId, propertyId),
    };
  };

  const draw = (c: Context, error: string | null = null) => {
    const session = currentSession(c)!;
    const id = c.req.query('id') ?? '';
    const step = Math.min(6, Math.max(1, Number(c.req.query('step') ?? 1) || 1));
    const calendarStart = c.req.query('calendarStart') ?? islandDateKey(new Date());
    const requestedGuestDate = c.req.query('guestDate') ?? '';
    const guestDate = isCalendarDate(requestedGuestDate) ? requestedGuestDate : islandDateKey(new Date());
    const asked = c.req.query('view') ?? '';
    const view: OpsView | null = isOpsView(asked) ? asked : null;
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
      readiness: selected ? roomSaleReadiness(db, session.hostId, selected.id) : [],
      units: selected ? roomUnits(db, session.hostId, selected.id) : [],
      unitCounts: selected ? roomUnitCounts(db, session.hostId, selected.id) : {},
      shortNights: selected ? shortNightsOf(db, session.hostId, selected.id) : {},
      reservationsByProperty: Object.fromEntries(properties.map((property)=>[
        property.id, reservationsOf(db, session.hostId, property.id),
      ])),
      calendarByProperty: Object.fromEntries(properties.map((property)=>[
        property.id, accommodationCalendar(db, session.hostId, property.id, calendarStart, 14),
      ])),
      rooms: selected ? roomTypesOf(db, session.hostId, selected.id) : [],
      rates: selected ? ratePlansOf(db, session.hostId, selected.id) : [],
      policies: selected ? policiesOf(db, session.hostId, selected.id) : null,
      view: selected && view ? view : null,
      ops: selected && view ? opsFor(c, session, selected.id, view) : null,
      /*
        Built for every screen, not just step 6. The whole reason this exists
        is that an operator could be six steps deep and never learn the
        property was unsellable; showing it only where they already had to
        look would change nothing.
      */
      saleStatus: selected ? saleStatusOf(session, selected.id) : null,
      news: {
        bookingOpen: (selected ? [selected] : properties).some((property) => bookingOpenFor(db, property.id)),
        entries: (selected ? [selected] : properties).map((property) => ({
          property, news: bookingNewsOf(db, session.hostId, property.id),
        })),
        place: selected ? { step, view, opsDate: c.req.query('opsDate') ?? '' } : null,
      },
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
  act('/accommodations/:id/rooms', 4, 4, ({ session, id, body }) => {
    addRoomNumbers(db, session.hostId, id, body);
  });
  act('/accommodations/:id/rooms/:unitId/status', 4, 4, ({ session, id, body, context }) => {
    setRoomUnitStatus(db, session.hostId, id, context.req.param('unitId') ?? '',
      body.status === 'out_of_service' ? 'out_of_service' : 'active', String(body.note ?? ''));
  });
  act('/accommodations/:id/rooms/:unitId/remove', 4, 4, ({ session, id, context }) => {
    removeRoomUnit(db, session.hostId, id, context.req.param('unitId') ?? '');
  });
  /*
    Clean or dirty, which is not the same question as in service or not, and
    so is not the route above. A room can be spotless and shut for repairs.
  */
  app.post('/accommodations/:id/rooms/:unitId/housekeeping', async (c) => {
    const session = currentSession(c)!;
    const body = await c.req.parseBody();
    if (!csrfValid(session, body.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', BASE), 403);
    }
    const id = c.req.param('id') ?? '';
    const view = String(body.view ?? '');
    const back = `${BASE}?id=${encodeURIComponent(id)}&view=${isOpsView(view) ? view : 'housekeeping'}&opsDate=${encodeURIComponent(String(body.opsDate ?? ''))}`;
    try {
      setHousekeeping(db, session.hostId, id, c.req.param('unitId') ?? '',
        body.state === 'cleaning' ? 'cleaning' : 'ready');
      return c.redirect(back, 303);
    } catch (err) {
      if (!(err instanceof InvalidAccommodation)) throw err;
      return c.redirect(`${back}&error=${encodeURIComponent(err.message)}`, 303);
    }
  });
  /* The shortcut past the three long forms below. See openForSale. */
  act('/accommodations/:id/open-for-sale', 5, 5, ({ session, id, body }) => {
    openForSale(db, session.hostId, id, body);
  });
  act('/accommodations/:id/rate-plans', 5, 5, ({session,id,body}) => addRatePlan(db,session.hostId,id,body));
  /*
    No route for setRateAndAvailability any more. The console used to carry a
    long per-date form beside the one-press "put it on sale", and two forms
    that both opened dates - one of them refusing until a rate plan existed -
    taught an operator nothing except that they had missed something. The
    service call stays; it is what openForSale writes through.
  */
  act('/accommodations/:id/policies', 6, 6, ({session,id,body}) => savePolicies(db,session.hostId,id,body));
  act('/accommodations/:id/publish', 6, 6, ({session,id}) => {
    publishProperty(db,session.hostId,id);
  });

  /** Back to the screen the "seen" button was on, so nobody loses the desk they had open. */
  const newsPlace = (propertyId: string, body: Record<string, unknown>): string => {
    if (body.onProperty !== '1') return BASE;
    const view = String(body.view ?? '');
    const date = String(body.opsDate ?? '');
    const screen = isOpsView(view) ? `view=${view}` : `step=${Number(body.step) || 1}`;
    return `${BASE}?id=${encodeURIComponent(propertyId)}&${screen}${isCalendarDate(date) ? `&opsDate=${date}` : ''}`;
  };
  app.post('/accommodations/:id/news/seen', async (c) => {
    const session = currentSession(c)!;
    const body = await c.req.parseBody();
    if (!csrfValid(session, body.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', BASE), 403);
    }
    const id = c.req.param('id') ?? '';
    const back = newsPlace(id, body);
    try {
      markBookingNewsSeen(db, session.hostId, id, body.upTo);
      return c.redirect(back, 303);
    } catch (err) {
      if (!(err instanceof InvalidAccommodation)) throw err;
      return c.redirect(`${back}${back.includes('?') ? '&' : '?'}error=${encodeURIComponent(err.message)}`, 303);
    }
  });

  app.post('/accommodations/:id/reservations', async (c) => {
    const session=currentSession(c)!; const body=await c.req.parseBody(); const id=c.req.param('id')??'';
    if(!csrfValid(session,body.csrf)) return c.html(messagePage(localeFor(c),'sessionExpired','signInAgain',BASE),403);
    try { createReservation(db,session.hostId,id,body); return c.redirect(BASE,303); }
    catch(err){ if(!(err instanceof InvalidAccommodation)) throw err; return c.redirect(`${BASE}?error=${encodeURIComponent(err.message)}`,303); }
  });


  /*
    THE DESK: arriving, leaving, and the corrections that happen every day.

    All of these are plain form posts that land back on the same page, because
    the console is server-rendered and a desk on a slow connection should not
    need JavaScript to check a guest in. See console/html.ts for why.
  */
  const deskAction = (path: string, run: (args: {
    session: HostSession; reservationId: string; body: Record<string, unknown>;
  }) => void) => app.post(path, async (c) => {
    const session = currentSession(c)!;
    const body = await c.req.parseBody();
    if (!csrfValid(session, body.csrf)) {
      return c.html(messagePage(localeFor(c), 'sessionExpired', 'signInAgain', BASE), 403);
    }
    /*
      Back to the exact screen the button was on.

      The old guest book posts `guestDate` and nothing else; the operations
      screens post `propertyId`, `view` and `opsDate`. Honouring whichever
      arrived keeps both working, and a desk that checks somebody in from the
      room board is not thrown back to a list it was not looking at.
    */
    const propertyId = String(body.propertyId ?? '');
    const view = String(body.view ?? '');
    const back = isOpsView(view) && propertyId
      ? `${BASE}?id=${encodeURIComponent(propertyId)}&view=${view}&opsDate=${encodeURIComponent(String(body.opsDate ?? ''))}`
      : `${BASE}?guestDate=${encodeURIComponent(String(body.guestDate ?? ''))}`;
    try {
      run({ session, reservationId: c.req.param('reservationId') ?? '', body });
      return c.redirect(back, 303);
    } catch (err) {
      if (!(err instanceof InvalidAccommodation)) throw err;
      return c.redirect(`${back}&error=${encodeURIComponent(err.message)}`, 303);
    }
  });

  deskAction('/accommodations/reservations/:reservationId/check-in', ({ session, reservationId, body }) => {
    checkIn(db, session.hostId, reservationId, String(body.roomNumber ?? ''));
  });
  deskAction('/accommodations/reservations/:reservationId/check-out', ({ session, reservationId }) => {
    checkOut(db, session.hostId, reservationId);
  });
  deskAction('/accommodations/reservations/:reservationId/undo-check-in', ({ session, reservationId }) => {
    undoCheckIn(db, session.hostId, reservationId);
  });
  deskAction('/accommodations/reservations/:reservationId/edit', ({ session, reservationId, body }) => {
    editReservation(db, session.hostId, reservationId, body);
  });

  /*
    THE REST OF THE DESK: the states a booking passes through before anybody
    arrives, the real room it is put in, and the money.
  */
  deskAction('/accommodations/reservations/:reservationId/confirm', ({ session, reservationId }) => {
    confirmReservation(db, session.hostId, reservationId);
  });
  deskAction('/accommodations/reservations/:reservationId/no-show', ({ session, reservationId }) => {
    markNoShow(db, session.hostId, reservationId);
  });
  deskAction('/accommodations/reservations/:reservationId/assign', ({ session, reservationId, body }) => {
    assignRoom(db, session.hostId, reservationId, String(body.unitId ?? ''));
  });
  deskAction('/accommodations/reservations/:reservationId/unassign', ({ session, reservationId, body }) => {
    unassignRoom(db, session.hostId, reservationId, String(body.unitId ?? ''));
  });
  deskAction('/accommodations/reservations/:reservationId/payment', ({ session, reservationId, body }) => {
    recordPayment(db, session.hostId, reservationId, {
      method: String(body.method ?? ''),
      amountTHB: Number(body.amountTHB ?? 0),
      note: String(body.note ?? ''),
    });
  });
  deskAction('/accommodations/reservations/:reservationId/refund', ({ session, reservationId, body }) => {
    refundPayment(db, session.hostId, reservationId, {
      amountTHB: Number(body.amountTHB ?? 0),
      note: String(body.note ?? ''),
    });
  });

  /* The day at the desk as JSON, for the guest book that refreshes itself. */
  app.get('/accommodations/:id/desk', (c) => {
    const session = currentSession(c)!;
    const date = c.req.query('date') ?? '';
    try {
      return c.json(deskDay(db, session.hostId, c.req.param('id') ?? '', date));
    } catch (err) {
      if (err instanceof InvalidAccommodation) return c.json({ ok: false, error: err.message }, 400);
      throw err;
    }
  });

  /*
    TAKING THINGS AWAY. Each one answers with what it actually did - deleted
    or retired - because "removed" meaning two different things is exactly how
    an operator ends up believing a rate is gone while bookings still use it.
  */
  act('/accommodations/:id/rate-plans/:ratePlanId/remove', 5, 5, ({ session, id, context }) => {
    removeRatePlan(db, session.hostId, id, context.req.param('ratePlanId') ?? '');
  });
  act('/accommodations/:id/room-types/:roomId/remove', 4, 4, ({ session, id, context }) => {
    removeRoomType(db, session.hostId, id, context.req.param('roomId') ?? '');
  });
  act('/accommodations/:id/photos/:photoId/remove', 3, 3, ({ session, id, body, context }) => {
    removePhoto(db, session.hostId, id, body.scope === 'room' ? 'room' : 'property',
      context.req.param('photoId') ?? '');
  });
  act('/accommodations/:id/unpublish', 6, 6, ({ session, id }) => {
    unpublishProperty(db, session.hostId, id);
  });
  act('/accommodations/:id/take-bookings', 6, 6, ({ session, id, body }) => {
    startTakingBookings(db, session.hostId, id, body);
  });
  act('/accommodations/:id/stop-bookings', 6, 6, ({ session, id }) => {
    stopTakingBookings(db, session.hostId, id);
  });
  act('/accommodations/:id/stop-sell', 5, 5, ({ session, id, body }) => {
    setStopSell(db, session.hostId, id, body);
  });

  app.post('/accommodations/reservations/:reservationId/cancel', async (c) => {
    const session=currentSession(c)!; const body=await c.req.parseBody();
    if(!csrfValid(session,body.csrf)) return c.html(messagePage(localeFor(c),'sessionExpired','signInAgain',BASE),403);
    try {
      cancelReservation(db,session.hostId,c.req.param('reservationId')??'',new Date(),String(body.reason??''));
      return c.redirect(BASE,303);
    }
    catch(err){ if(!(err instanceof InvalidAccommodation)) throw err; return c.redirect(`${BASE}?error=${encodeURIComponent(err.message)}`,303); }
  });
}
