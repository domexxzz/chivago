/**
 * Running the hotel from the phone: the day's work, not just the week's numbers.
 *
 * WHAT WAS ACTUALLY MISSING. Measured against what a property management
 * system is expected to do - front desk, housekeeping, rate management, folio
 * and billing, guest profiles, reporting - almost none of it was missing from
 * this codebase. accommodation-desk.ts checks guests in and out, takes
 * no-shows and edits bookings; accommodation-rooms.ts holds the room board,
 * assigns rooms and runs the housekeeping queue; accommodation-payments.ts
 * keeps the folio; accommodation-reports.ts computes occupancy, ADR and
 * RevPAR; accommodation-guests.ts is the guest book.
 *
 * Every one of them was reachable only from a web console behind a
 * staff-issued username and key. An owner standing at their own front desk
 * with a phone could read their numbers and nothing else - they could see that
 * a guest was due at two o'clock and had no way to check them in.
 *
 * So this file adds no hotel logic at all. It is the door: each function turns
 * the signed-in app account into its host id and calls the service that was
 * already there.
 *
 * TWO THINGS IT DELIBERATELY DOES NOT DO.
 *
 * It does not take a property id. The caller's own property is looked up from
 * their account, so no request can name somebody else's hotel.
 *
 * It does not move money. recordPayment is the desk writing down what it was
 * handed - cash over the counter, a transfer that already cleared - and every
 * row it writes carries `demo`, exactly as the online flow's do. Nothing here
 * charges a card, and nothing here should be made to.
 */

import { islandDateKey } from '@chivago/core';
import { transact, type DB } from './db.ts';
import { createReservation, propertiesOf } from './accommodation-service.ts';
import {
  checkIn, checkOut, confirmReservation, deskDay, editReservation, markNoShow, reservationLedger,
  undoCheckIn,
} from './accommodation-desk.ts';
import {
  assignRoom, autoAssignRooms, freeRoomsFor, housekeepingQueue, roomBoard, roomsOf, setHousekeeping,
  unassignRoom,
} from './accommodation-rooms.ts';
import { guestBook } from './accommodation-guests.ts';
import { dashboard, periodReport } from './accommodation-reports.ts';
import { paymentSummary, recordPayment, refundPayment } from './accommodation-payments.ts';
import { StayDeskRefused, stayHostFor } from './stay-desk-service.ts';

/**
 * The caller's own property, or a refusal telling them to open one first.
 *
 * Exported because the setup routes need exactly the same answer: an owner
 * with a phone never names a property id, and there must be ONE place that
 * decides which property a signed-in operator means. Two would eventually
 * disagree, and the one that disagreed would be an ownership hole.
 */
export function stayPropertyOf(db: DB, userId: string, now: Date): { hostId: string; propertyId: string } {
  const hostId = stayHostFor(db, userId, now);
  const property = propertiesOf(db, hostId)[0];
  if (!property) {
    throw new StayDeskRefused('NO_STAY_YET', 'เปิดที่พักของคุณก่อน แล้วหน้านี้จะมีข้อมูล', 404);
  }
  return { hostId, propertyId: property.id };
}

/** A date from the request, or today. Never a date from another time zone. */
function dayOf(input: unknown, now: Date): string {
  const asked = typeof input === 'string' ? input.trim() : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : islandDateKey(now);
}

const reservationIdOf = (input: { reservationId?: unknown }): string => {
  const id = typeof input.reservationId === 'string' ? input.reservationId.trim() : '';
  if (!id) throw new StayDeskRefused('BOOKING_REQUIRED', 'เลือกการจองก่อน', 400);
  return id;
};

/* ------------------------------------------------------------- front desk */

/**
 * The day: who is arriving, who is leaving, who is already in a room.
 *
 * This is the one screen a desk has open all day, so it carries the counts
 * with it rather than making the phone ask twice for the same morning.
 */
export function stayFrontDesk(db: DB, userId: string, date?: unknown, now = new Date()) {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  const day = dayOf(date, now);
  return { day, ...deskDay(db, hostId, propertyId, day) };
}

export function stayCheckIn(
  db: DB, userId: string, input: { reservationId?: unknown; roomNumber?: unknown }, now = new Date(),
) {
  const hostId = stayHostFor(db, userId, now);
  const roomNumber = typeof input.roomNumber === 'string' ? input.roomNumber.trim() : '';
  return checkIn(db, hostId, reservationIdOf(input), roomNumber, now);
}

export function stayCheckOut(
  db: DB, userId: string, input: { reservationId?: unknown }, now = new Date(),
) {
  return checkOut(db, stayHostFor(db, userId, now), reservationIdOf(input), now);
}

export function stayUndoCheckIn(
  db: DB, userId: string, input: { reservationId?: unknown }, now = new Date(),
) {
  return undoCheckIn(db, stayHostFor(db, userId, now), reservationIdOf(input), now);
}

export function stayConfirmBooking(
  db: DB, userId: string, input: { reservationId?: unknown }, now = new Date(),
) {
  return confirmReservation(db, stayHostFor(db, userId, now), reservationIdOf(input), now);
}

/**
 * A no-show.
 *
 * Kept apart from cancelling, because they are different facts about the same
 * empty room: one is a guest who told you, the other is a guest who did not,
 * and a property that cannot tell them apart cannot see a pattern in either.
 */
export function stayNoShow(
  db: DB, userId: string, input: { reservationId?: unknown }, now = new Date(),
) {
  return markNoShow(db, stayHostFor(db, userId, now), reservationIdOf(input), now);
}

/**
 * A walk-in, or a booking taken over the phone.
 *
 * The price is set in a second step rather than passed here, because
 * createReservation has never taken one - it writes the booking, and
 * editReservation is where a booking's price lives. Doing it in two calls
 * keeps one way of pricing a booking instead of two that could disagree.
 */
export function stayWalkIn(
  db: DB, userId: string, input: Record<string, unknown>, now = new Date(),
) {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  // One transaction: a price that is refused takes the booking with it, so
  // the desk pressing again after the error cannot hold the room twice.
  return transact(db, () => {
    const booking = createReservation(db, hostId, propertyId, input, now);
    if (input.totalTHB === undefined || input.totalTHB === '') return booking;
    editReservation(db, hostId, booking.id, { totalTHB: input.totalTHB }, now);
    return reservationLedger(db, hostId, propertyId, 1000)
      .find((entry) => entry.reservationId === booking.id) ?? booking;
  });
}

/** Correct a booking that was written wrong, its price included. */
export function stayEditBooking(
  db: DB, userId: string, input: Record<string, unknown>, now = new Date(),
) {
  const hostId = stayHostFor(db, userId, now);
  return editReservation(db, hostId, reservationIdOf(input), input, now);
}

export function stayLedger(db: DB, userId: string, now = new Date()) {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  return { entries: reservationLedger(db, hostId, propertyId, 200) };
}

/* ------------------------------------------- the room board and the cleaning */

export interface StayBoardView {
  day: string;
  board: ReturnType<typeof roomBoard>;
  cleaning: ReturnType<typeof housekeepingQueue>;
}

export function stayBoard(db: DB, userId: string, date?: unknown, now = new Date()): StayBoardView {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  const day = dayOf(date, now);
  return {
    day,
    board: roomBoard(db, hostId, propertyId, day),
    cleaning: housekeepingQueue(db, hostId, propertyId, day),
  };
}

/** Mark one room ready or needing a clean. The two states the board has. */
export function stayHousekeeping(
  db: DB, userId: string, input: { unitId?: unknown; state?: unknown }, now = new Date(),
) {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  const unitId = typeof input.unitId === 'string' ? input.unitId.trim() : '';
  if (!unitId) throw new StayDeskRefused('ROOM_REQUIRED', 'เลือกห้องก่อน', 400);
  const state = input.state === 'cleaning' ? 'cleaning' : input.state === 'ready' ? 'ready' : null;
  if (!state) throw new StayDeskRefused('STATE_REQUIRED', 'เลือกสถานะห้อง', 400);
  return setHousekeeping(db, hostId, propertyId, unitId, state);
}

/** Which physical rooms a booking could take, and which it already holds. */
export function stayRoomChoices(
  db: DB, userId: string, reservationId: unknown, now = new Date(),
) {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  const id = reservationIdOf({ reservationId });
  const held = roomsOf(db, id);
  /*
    The booking is found on the ledger rather than on today's desk, because a
    room is often picked for somebody arriving next week - and a chooser that
    only works for today's arrivals is a chooser nobody can plan with.
  */
  const booking = reservationLedger(db, hostId, propertyId, 1000)
    .find((entry) => entry.reservationId === id);
  const free = booking
    ? freeRoomsFor(db, propertyId, booking.roomTypeId,
      booking.checkInDate, booking.checkOutDate, id)
    : [];
  return { held, free };
}

export function stayAssignRoom(
  db: DB, userId: string, input: { reservationId?: unknown; unitId?: unknown }, now = new Date(),
) {
  const hostId = stayHostFor(db, userId, now);
  const unitId = typeof input.unitId === 'string' ? input.unitId.trim() : '';
  if (!unitId) throw new StayDeskRefused('ROOM_REQUIRED', 'เลือกห้องก่อน', 400);
  return assignRoom(db, hostId, reservationIdOf(input), unitId, now);
}

export function stayUnassignRoom(
  db: DB, userId: string, input: { reservationId?: unknown; unitId?: unknown }, now = new Date(),
) {
  const hostId = stayHostFor(db, userId, now);
  const unitId = typeof input.unitId === 'string' ? input.unitId.trim() : '';
  if (!unitId) throw new StayDeskRefused('ROOM_REQUIRED', 'เลือกห้องก่อน', 400);
  return unassignRoom(db, hostId, reservationIdOf(input), unitId, now);
}

export function stayAutoAssign(
  db: DB, userId: string, input: { reservationId?: unknown }, now = new Date(),
) {
  return autoAssignRooms(db, stayHostFor(db, userId, now), reservationIdOf(input), now);
}

/* ---------------------------------------------------------------- the folio */

/**
 * What has been collected on one booking, and writing down more.
 *
 * NOT A PAYMENT RAIL. recordPayment notes money that changed hands somewhere
 * else - cash at the counter, a transfer that already cleared - and every row
 * carries `demo`. The desk is keeping a book, not taking a card.
 */
export function stayFolio(db: DB, userId: string, reservationId: unknown, now = new Date()) {
  const hostId = stayHostFor(db, userId, now);
  return paymentSummary(db, hostId, reservationIdOf({ reservationId }));
}

export function stayRecordPayment(
  db: DB, userId: string, input: Record<string, unknown>, now = new Date(),
) {
  const hostId = stayHostFor(db, userId, now);
  return recordPayment(db, hostId, reservationIdOf(input), input, now);
}

export function stayRefund(
  db: DB, userId: string, input: Record<string, unknown>, now = new Date(),
) {
  const hostId = stayHostFor(db, userId, now);
  return refundPayment(db, hostId, reservationIdOf(input), input, now);
}

/* --------------------------------------------------------------- the books */

/** Today and the month so far: occupancy, ADR, RevPAR, and who is in. */
export function stayDashboard(db: DB, userId: string, date?: unknown, now = new Date()) {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  const day = dayOf(date, now);
  return { day, ...dashboard(db, hostId, propertyId, day) };
}

/** Any span the operator asks for, defaulting to the last thirty nights. */
export function stayReport(
  db: DB, userId: string, from?: unknown, to?: unknown, now = new Date(),
) {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  const end = dayOf(to, now);
  const asked = typeof from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(from.trim())
    ? from.trim()
    : new Date(Date.parse(`${end}T00:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10);
  return { span: { from: asked, to: end }, ...periodReport(db, hostId, propertyId, asked, end) };
}

/** Everyone who has stayed, newest first. `search` narrows by name or phone. */
export function stayGuests(db: DB, userId: string, search?: unknown, now = new Date()) {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  const term = typeof search === 'string' ? search.trim() : '';
  return { guests: guestBook(db, hostId, propertyId, term, 200) };
}
