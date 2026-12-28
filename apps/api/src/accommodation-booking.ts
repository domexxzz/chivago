/**
 * Booking a room from the app: quote, hold, pay, confirm, cancel.
 *
 * ────────────────────────────────────────────────────────────────────────
 *  NO MONEY MOVES IN THIS FILE, AND NO CREDENTIAL IS EVER ACCEPTED.
 *
 *  Every online payment it writes carries `demo = 1`, and no figure a hotel
 *  reads as money received counts those rows. There is no provider client,
 *  no card number field, no bank token and no webhook: `settlePayment` is
 *  called by the app itself, which means anybody who can reach the endpoint
 *  can mark their own booking paid. That is acceptable for a pilot where the
 *  money is settled at the desk, and it is NOT acceptable the day a real
 *  rail is added. When that day comes, the change is:
 *
 *    1. `settlePayment` stops being reachable from the traveller's session
 *       and is called only by a verified provider webhook;
 *    2. `demo` becomes 0 only on rows that webhook wrote;
 *    3. `CHIVAGO_DEMO_PAYMENTS` stops defaulting to on.
 *
 *  Until all three are done, every surface that shows a payment says it was
 *  pretend. A booking a traveller believes is paid, that no money backs, is
 *  worse than no booking at all - which is also why the whole flow is closed
 *  unless `CHIVAGO_STAY_BOOKING` opens it (accommodation-booking-policy.ts).
 * ────────────────────────────────────────────────────────────────────────
 *
 * The shape of the flow is the ordinary one, and it is deliberately not
 * "write the booking, then take the money". A room must stop being sellable
 * the moment somebody starts paying for it, and must come back if they walk
 * away - so the claim on the room is a HOLD with an expiry, and the
 * reservation is only written when the hold is settled.
 */

import { randomUUID } from 'node:crypto';
import { isCalendarDate, islandDateKey } from '@chivago/core';
import { row, rows, transact, type DB } from './db.ts';
import {
  availabilityFor, closedToDepartureOn, MAX_STAY_NIGHTS, nightsBetween, sellableAcross, stayRestriction,
} from './accommodation-availability.ts';
import {
  assertMayHold, HOLD_MINUTES, InvalidBooking, MAX_ROOMS_PER_BOOKING, paymentsAreDemo, propertyTakesBookings,
  releaseOpenHolds,
} from './accommodation-booking-policy.ts';
import { paymentSummaryOf } from './accommodation-ledger.ts';
import { bookingReference } from './accommodation-reference.ts';
import { endInquiryBookingOf } from './inquiry-stay.ts';

export { HOLD_MINUTES, InvalidBooking, paymentsAreDemo } from './accommodation-booking-policy.ts';

export type PaymentMethod = 'promptpay' | 'card' | 'cash_on_arrival';
const METHODS: readonly PaymentMethod[] = ['promptpay', 'card', 'cash_on_arrival'];

const whole = (value: unknown, label: string, min = 0): number => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < min) {
    throw new InvalidBooking(`${label} must be a whole number of at least ${min}.`);
  }
  return parsed;
};

const text = (value: unknown, max: number): string => String(value ?? '').trim().slice(0, max);

export interface StayRequest {
  roomTypeId: string;
  ratePlanId: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
  adults: number;
  children: number;
}

export interface StayQuote {
  propertyId: string;
  propertyName: string;
  roomTypeId: string;
  roomTypeName: string;
  ratePlanId: string;
  ratePlanName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  rooms: number;
  adults: number;
  children: number;
  nightlyTHB: readonly { date: string; priceTHB: number }[];
  roomTotalTHB: number;
  totalTHB: number;
  availableRooms: number;
  breakfastIncluded: boolean;
  cancellationPolicy: string;
  paymentPolicy: string;
}

interface PlanRow {
  id: string; name: string; property_id: string; room_type_id: string;
  included_guests: number; breakfast_included: number;
  cancellation_policy: string; payment_policy: string;
  min_nights: number; max_nights: number | null;
  min_advance_days: number; max_advance_days: number | null;
}

const NOT_TAKING_BOOKINGS = 'This property does not take bookings in the app. Please contact the property.';

/**
 * Price and check a stay without claiming anything.
 *
 * Called on every room card the traveller opens, and again inside the hold, so
 * the number they agreed to is recomputed from the rates rather than carried
 * from the client. A price that arrives in a request body is a price the
 * client chose.
 */
export function quoteStay(
  db: DB, request: StayRequest, now = new Date(), options: { ignoreHoldId?: string } = {},
): StayQuote {
  const checkIn = text(request.checkIn, 10);
  const checkOut = text(request.checkOut, 10);
  if (!isCalendarDate(checkIn) || !isCalendarDate(checkOut)) {
    throw new InvalidBooking('Choose valid check-in and check-out dates.', 'INVALID_DATES');
  }
  const nights = nightsBetween(checkIn, checkOut);
  if (nights < 1) throw new InvalidBooking('Check-out must be after check-in.', 'INVALID_DATES');
  if (nights > MAX_STAY_NIGHTS) {
    throw new InvalidBooking(`A stay may cover at most ${MAX_STAY_NIGHTS} nights.`, 'INVALID_DATES');
  }

  // The island's date, not UTC's: until seven in the morning they differ, and
  // the UTC one would sell a room for last night.
  const today = islandDateKey(now);
  if (checkIn < today) throw new InvalidBooking('That check-in date has passed.', 'INVALID_DATES');

  const rooms = whole(request.rooms, 'Rooms', 1);
  if (rooms > MAX_ROOMS_PER_BOOKING) {
    throw new InvalidBooking(
      `At most ${MAX_ROOMS_PER_BOOKING} rooms can be booked at once. Please contact the property for a larger group.`,
      'TOO_MANY_ROOMS',
    );
  }
  const adults = whole(request.adults, 'Adults', 1);
  const children = whole(request.children, 'Children', 0);

  const plan = row<PlanRow>(db.prepare(`SELECT rp.id,rp.name,rp.property_id,rp.room_type_id,rp.included_guests,
      rp.breakfast_included,rp.cancellation_policy,rp.payment_policy,rp.min_nights,rp.max_nights,
      rp.min_advance_days,rp.max_advance_days
    FROM accommodation_rate_plans rp WHERE rp.id=? AND rp.room_type_id=? AND rp.active=1`)
    .get(text(request.ratePlanId, 80), text(request.roomTypeId, 80)));
  if (!plan) throw new InvalidBooking('That rate is no longer offered.', 'RATE_NOT_FOUND');

  const property = row<{ id: string; name_th: string; name_en: string; status: string }>(db.prepare(
    'SELECT id,name_th,name_en,status FROM accommodation_properties WHERE id=?',
  ).get(plan.property_id));
  if (!property || property.status !== 'published') {
    throw new InvalidBooking('That accommodation is not open for booking.', 'NOT_BOOKABLE');
  }
  if (!propertyTakesBookings(db, property.id)) throw new InvalidBooking(NOT_TAKING_BOOKINGS, 'BOOKING_CLOSED');

  const roomType = row<{ id: string; name: string; max_adults: number; max_children: number; active: number }>(
    db.prepare('SELECT id,name,max_adults,max_children,active FROM accommodation_room_types WHERE id=?')
      .get(plan.room_type_id),
  );
  if (!roomType || !roomType.active) throw new InvalidBooking('That room is no longer offered.', 'ROOM_NOT_FOUND');
  if (adults > roomType.max_adults * rooms) {
    throw new InvalidBooking(`That room takes at most ${roomType.max_adults} adult(s) per room.`, 'TOO_MANY_GUESTS');
  }
  if (children > roomType.max_children * rooms) {
    throw new InvalidBooking(`That room takes at most ${roomType.max_children} child(ren) per room.`, 'TOO_MANY_GUESTS');
  }

  const leadDays = Math.round((Date.parse(`${checkIn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (leadDays < plan.min_advance_days) {
    throw new InvalidBooking(`This rate must be booked at least ${plan.min_advance_days} day(s) ahead.`, 'ADVANCE_RULE');
  }
  if (plan.max_advance_days !== null && leadDays > plan.max_advance_days) {
    throw new InvalidBooking(`This rate opens ${plan.max_advance_days} day(s) before arrival.`, 'ADVANCE_RULE');
  }
  if (nights < plan.min_nights) {
    throw new InvalidBooking(`This rate needs at least ${plan.min_nights} night(s).`, 'STAY_RULE');
  }
  if (plan.max_nights !== null && nights > plan.max_nights) {
    throw new InvalidBooking(`This rate covers at most ${plan.max_nights} night(s).`, 'STAY_RULE');
  }

  const nightly = availabilityFor(db, plan.room_type_id, checkIn, checkOut, {
    now, ignoreHoldId: options.ignoreHoldId,
  });
  const restriction = stayRestriction(nightly, closedToDepartureOn(db, plan.room_type_id, checkOut));
  if (restriction === 'no_inventory') throw new InvalidBooking('Those dates are not open for booking.', 'NO_INVENTORY');
  if (restriction === 'stay_restriction') throw new InvalidBooking('Those dates do not meet this rate\'s stay rules.', 'STAY_RULE');

  const available = sellableAcross(nightly);
  if (available < rooms) {
    throw new InvalidBooking(
      available > 0 ? `Only ${available} room(s) are left for those dates.` : 'Those dates are sold out.',
      'SOLD_OUT',
    );
  }

  const priceRows = rows<{ stay_date: string; price_thb: number }>(db.prepare(
    `SELECT stay_date,price_thb FROM accommodation_room_rates
      WHERE rate_plan_id=? AND stay_date>=? AND stay_date<? ORDER BY stay_date`,
  ).all(plan.id, checkIn, checkOut));
  if (priceRows.length !== nights) throw new InvalidBooking('Those dates are not priced yet.', 'NO_PRICE');

  const roomTotalTHB = priceRows.reduce((sum, day) => sum + day.price_thb, 0);
  return {
    propertyId: property.id,
    propertyName: property.name_th || property.name_en,
    roomTypeId: roomType.id,
    roomTypeName: roomType.name,
    ratePlanId: plan.id,
    ratePlanName: plan.name,
    checkIn,
    checkOut,
    nights,
    rooms,
    adults,
    children,
    nightlyTHB: priceRows.map((day) => ({ date: day.stay_date, priceTHB: day.price_thb })),
    roomTotalTHB,
    totalTHB: roomTotalTHB * rooms,
    availableRooms: available,
    breakfastIncluded: Boolean(plan.breakfast_included),
    cancellationPolicy: plan.cancellation_policy,
    paymentPolicy: plan.payment_policy,
  };
}

export interface HoldView {
  id: string;
  status: string;
  expiresAt: string;
  quote: StayQuote;
  guestName: string;
  guestPhone: string;
  guestEmail: string;
  reservationId: string | null;
}

/**
 * Claim the rooms for `HOLD_MINUTES` while the traveller pays.
 *
 * The quote is recomputed inside the same transaction that writes the hold,
 * so two people reaching the last room at once cannot both succeed: the second
 * one's `availabilityFor` already counts the first one's hold.
 *
 * Their own earlier hold is let go first, in the same transaction, so going
 * back to change the dates does not compete with themselves - and if the new
 * stay cannot be had, the rollback leaves the old hold standing.
 */
export function holdStay(
  db: DB,
  userId: string,
  request: StayRequest & { guestName: string; guestPhone?: string; guestEmail?: string; note?: string },
  now = new Date(),
): HoldView {
  if (!userId) throw new InvalidBooking('Sign in before booking.', 'NOT_SIGNED_IN');
  const guestName = text(request.guestName, 160);
  if (guestName.length < 2) throw new InvalidBooking('Enter the name the room is for.', 'INVALID_GUEST');

  return transact(db, () => {
    assertMayHold(db, userId, now);
    releaseOpenHolds(db, userId, now);
    const quote = quoteStay(db, request, now);
    const id = randomUUID();
    const at = now.toISOString();
    const expiresAt = new Date(now.getTime() + HOLD_MINUTES * 60_000).toISOString();
    db.prepare(`INSERT INTO accommodation_booking_holds
      (id,property_id,room_type_id,rate_plan_id,user_id,guest_name,guest_phone,guest_email,
       check_in_date,check_out_date,adults,children,rooms,total_thb,note,status,expires_at,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending',?,?,?)`).run(
      id, quote.propertyId, quote.roomTypeId, quote.ratePlanId, userId, guestName,
      text(request.guestPhone, 60), text(request.guestEmail, 160),
      quote.checkIn, quote.checkOut, quote.adults, quote.children, quote.rooms, quote.totalTHB,
      text(request.note, 1000), expiresAt, at, at,
    );
    return {
      id, status: 'pending', expiresAt, quote, guestName,
      guestPhone: text(request.guestPhone, 60), guestEmail: text(request.guestEmail, 160),
      reservationId: null,
    };
  });
}

interface HoldRow {
  id: string; property_id: string; room_type_id: string; rate_plan_id: string; user_id: string;
  guest_name: string; guest_phone: string; guest_email: string; note: string;
  check_in_date: string; check_out_date: string; adults: number; children: number; rooms: number;
  total_thb: number; status: string; expires_at: string; reservation_id: string | null;
}

const holdOf = (db: DB, holdId: string, userId: string): HoldRow => {
  const found = row<HoldRow>(db.prepare('SELECT * FROM accommodation_booking_holds WHERE id=? AND user_id=?')
    .get(holdId, userId));
  if (!found) throw new InvalidBooking('No booking of yours has that id.', 'HOLD_NOT_FOUND');
  return found;
};

/**
 * Mark a hold whose window has closed, so it stops looking pending.
 *
 * Availability never needed this - it filters on `expires_at` directly - but a
 * traveller looking at their own list does, and so does an operator asking
 * what happened to a booking that never arrived.
 */
export function expireHolds(db: DB, now = new Date()): number {
  const result = db.prepare(
    "UPDATE accommodation_booking_holds SET status='expired',updated_at=? WHERE status='pending' AND expires_at<=?",
  ).run(now.toISOString(), now.toISOString());
  return Number(result.changes ?? 0);
}

export interface PaymentView {
  id: string;
  holdId: string;
  method: PaymentMethod;
  amountTHB: number;
  status: string;
  reference: string;
  demo: boolean;
  /** What the guest is told to do. Never a scannable code - see the file header. */
  instruction: string;
  createdAt: string;
  paidAt: string | null;
}

const paymentFrom = (record: {
  id: string; hold_id: string; method: string; amount_thb: number; status: string;
  reference: string; demo: number; created_at: string; paid_at: string | null;
}): PaymentView => ({
  id: record.id,
  holdId: record.hold_id,
  method: record.method as PaymentMethod,
  amountTHB: record.amount_thb,
  status: record.status,
  reference: record.reference,
  demo: Boolean(record.demo),
  instruction: instructionFor(record.method as PaymentMethod, record.amount_thb, Boolean(record.demo)),
  createdAt: record.created_at,
  paidAt: record.paid_at,
});

/*
  WHAT THE GUEST IS SHOWN, AND WHAT THEY ARE DELIBERATELY NOT SHOWN.

  A real PromptPay flow puts an EMVCo payload on screen for the guest's bank
  app to scan. This returns a sentence instead, because a scannable payload is
  a request for real money against a real account, and nothing in this build is
  entitled to make one. Generating a decorative string that LOOKS like a QR
  payload would be worse: somebody would scan it.
*/
function instructionFor(method: PaymentMethod, amountTHB: number, demo: boolean): string {
  if (method === 'cash_on_arrival') return 'Nothing is taken now. Pay at the property when you arrive.';
  const prefix = demo ? 'DEMO - no money will be taken. ' : '';
  if (method === 'promptpay') {
    return `${prefix}In a live deployment a PromptPay QR for ${amountTHB} THB would appear here. Confirm to continue.`;
  }
  return `${prefix}In a live deployment a card form for ${amountTHB} THB would appear here. Confirm to continue.`;
}

interface PaymentRow {
  id: string; hold_id: string; method: string; amount_thb: number; status: string;
  reference: string; demo: number; created_at: string; paid_at: string | null;
}

const closeHold = (db: DB, holdId: string, status: 'expired' | 'abandoned', now: Date): void => {
  db.prepare('UPDATE accommodation_booking_holds SET status=?,updated_at=? WHERE id=?')
    .run(status, now.toISOString(), holdId);
};

/** Why this hold can go no further, or null. The property's reason first: it is the one worth reading. */
const whyClosed = (db: DB, hold: HoldRow): InvalidBooking | null => {
  if (!propertyTakesBookings(db, hold.property_id)) return new InvalidBooking(NOT_TAKING_BOOKINGS, 'BOOKING_CLOSED');
  return hold.status === 'pending' ? null : new InvalidBooking('That booking is no longer open.', 'HOLD_CLOSED');
};

const failPayment = (db: DB, paymentId: string, reason: string): void => {
  db.prepare("UPDATE accommodation_payments SET status='failed',failure_reason=? WHERE id=?")
    .run(reason, paymentId);
};

/** Online money is only ever pretend here, so without the pretence there is none to take. */
const assertMethodIsOffered = (method: string): void => {
  if (method !== 'cash_on_arrival' && !paymentsAreDemo()) {
    throw new InvalidBooking('Online payment is not available. Choose to pay at the property.', 'PAYMENT_UNAVAILABLE');
  }
};

/**
 * WHO IS ALLOWED TO SAY A PAYMENT LANDED.
 *
 * Not the person who owes it. `cash_on_arrival` is the one method a traveller
 * may settle from their own session, and the reason is that it claims NOTHING
 * about money: the row is worth zero, the balance stays owing on the
 * reservation, and the desk is the one that will be handed the cash. The
 * worst a forged one does is reserve a room the guest then has to pay for in
 * person - which is exactly what it says on the screen.
 *
 * Every other method claims money arrived. In a built-out deployment that
 * claim comes from the provider, over a signed webhook, and never from the
 * device that owes the money. There is no provider here yet, so the claim
 * comes from the team's own door instead (`x-host-secret`, see server.ts) -
 * which is not a payment rail and is not pretending to be one. It is the
 * seam the webhook will be wired into, kept out of the traveller's reach from
 * the first day so that wiring it is a change of caller and not a change of
 * trust model.
 *
 * Before this, the app posted {outcome:'paid'} to settle its own online
 * payment and got a confirmed booking back. Anybody who could reach the
 * endpoint could book a room and have the hotel's own desk screens report it
 * as paid for.
 */
export const settledByTraveller = (method: string): boolean => method === 'cash_on_arrival';

/** What a traveller is told when they try to settle money they have not handed over. */
export const NOT_YOURS_TO_SETTLE = 'This payment is confirmed by the payment provider, not by the app.';

/**
 * Begin paying for a hold.
 *
 * `cash_on_arrival` records an amount of zero because nothing is collected
 * online; what is owed stays on the reservation. The row exists so that
 * "they chose to pay at the desk" is a fact in the database rather than the
 * absence of one. It is not a demo row: nothing about it is pretend.
 *
 * One payment is in flight at a time. Asking again for the same method hands
 * back the one already there, and choosing another method retires it.
 */
export function startPayment(
  db: DB, userId: string, holdId: string, method: unknown, now = new Date(),
): PaymentView {
  const chosen = String(method ?? '') as PaymentMethod;
  if (!METHODS.includes(chosen)) throw new InvalidBooking('Choose a payment method.', 'INVALID_METHOD');
  assertMethodIsOffered(chosen);
  const hold = holdOf(db, holdId, userId);
  if (hold.status === 'paid') throw new InvalidBooking('That booking is already paid.', 'ALREADY_PAID');
  if (hold.status === 'pending' && hold.expires_at <= now.toISOString()) {
    closeHold(db, hold.id, 'expired', now);
    throw new InvalidBooking('That booking ran out of time. Please choose your room again.', 'HOLD_EXPIRED');
  }
  const closed = whyClosed(db, hold);
  if (closed) throw closed;

  const waiting = row<PaymentRow>(db.prepare(`SELECT * FROM accommodation_payments
    WHERE hold_id=? AND method=? AND status='pending' ORDER BY created_at DESC LIMIT 1`).get(hold.id, chosen));
  if (waiting) return paymentFrom(waiting);

  const id = randomUUID();
  const demo = chosen === 'cash_on_arrival' ? 0 : 1;
  const record: PaymentRow = {
    id, hold_id: hold.id, method: chosen, status: 'pending', demo,
    amount_thb: demo ? hold.total_thb : 0,
    reference: `${demo ? 'DEMO' : 'PAY'}-${id.replace(/-/g, '').slice(0, 10).toUpperCase()}`,
    created_at: now.toISOString(), paid_at: null,
  };
  transact(db, () => {
    db.prepare(`UPDATE accommodation_payments SET status='failed',failure_reason='Another method was chosen.'
      WHERE hold_id=? AND status='pending'`).run(hold.id);
    db.prepare(`INSERT INTO accommodation_payments
      (id,hold_id,method,amount_thb,status,reference,demo,created_at)
      VALUES (?,?,?,?,'pending',?,?,?)`).run(
      id, hold.id, chosen, record.amount_thb, record.reference, demo, record.created_at,
    );
  });
  return paymentFrom(record);
}

export interface BookingView {
  reservationId: string;
  reference: string;
  propertyId: string;
  propertyName: string;
  roomTypeName: string;
  guestName: string;
  guestPhone: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  rooms: number;
  adults: number;
  children: number;
  totalTHB: number | null;
  /** What is still to be paid at the property. A demo payment never lowers it. */
  dueTHB: number;
  status: string;
  source: string;
  payment: PaymentView | null;
  cancellationPolicy: string;
  cancelledReason: string;
  createdAt: string;
}

type Settlement = { booking: BookingView } | { refused: InvalidBooking };

const refuse = (message: string, code: string): Settlement => ({ refused: new InvalidBooking(message, code) });

/**
 * Who is saying the money arrived. See `settledByTraveller`.
 *
 * It defaults to 'provider' because every caller inside this file and in the
 * tests is standing in for one; the single place it must be 'traveller' is
 * the route a device reaches, and that route names it.
 */
export type Settler = 'traveller' | 'provider';

/** The reservation itself, and the payment and hold that now point at it. */
const writeBooking = (db: DB, hold: HoldRow, paymentId: string, now: Date): BookingView => {
  const reservationId = randomUUID();
  const at = now.toISOString();
  db.prepare(`INSERT INTO accommodation_reservations
    (id,property_id,room_type_id,rate_plan_id,user_id,reference,guest_name,guest_phone,guest_email,
     check_in_date,check_out_date,adults,children,rooms,total_thb,status,source,note,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'confirmed','traveller',?,?,?)`).run(
    reservationId, hold.property_id, hold.room_type_id, hold.rate_plan_id, hold.user_id,
    bookingReference(db), hold.guest_name, hold.guest_phone, hold.guest_email,
    hold.check_in_date, hold.check_out_date, hold.adults, hold.children, hold.rooms,
    hold.total_thb, hold.note, at, at,
  );
  db.prepare("UPDATE accommodation_payments SET status='paid',paid_at=?,reservation_id=? WHERE id=?")
    .run(at, reservationId, paymentId);
  db.prepare("UPDATE accommodation_booking_holds SET status='paid',reservation_id=?,updated_at=? WHERE id=?")
    .run(reservationId, at, hold.id);
  return bookingById(db, reservationId);
};

const settleWithin = (
  db: DB, userId: string, paymentId: string, outcome: 'paid' | 'failed', now: Date,
  by: Settler = 'provider',
): Settlement => {
  const payment = row<PaymentRow>(db.prepare(`SELECT p.* FROM accommodation_payments p
    JOIN accommodation_booking_holds h ON h.id=p.hold_id
    WHERE p.id=? AND h.user_id=?`).get(paymentId, userId));
  if (!payment) return refuse('No payment of yours has that id.', 'PAYMENT_NOT_FOUND');

  const hold = holdOf(db, payment.hold_id, userId);
  if (hold.status === 'paid' && hold.reservation_id) return { booking: bookingById(db, hold.reservation_id) };
  if (hold.status === 'expired' || (hold.status === 'pending' && hold.expires_at <= now.toISOString())) {
    failPayment(db, payment.id, 'The booking ran out of time.');
    closeHold(db, hold.id, 'expired', now);
    return refuse('That booking ran out of time before payment landed.', 'HOLD_EXPIRED');
  }
  const closed = whyClosed(db, hold);
  if (closed) return { refused: closed };
  if (payment.status !== 'pending') return refuse('That payment is closed. Start a new one.', 'PAYMENT_CLOSED');

  /*
    Checked AFTER the hold and the payment are known to be real and open, so
    a traveller poking at the endpoint learns nothing from the order of the
    refusals, and BEFORE anything is written.

    Giving up on a payment is theirs to do whatever the method: walking away
    from a card form is not a claim that money moved, and refusing it would
    strand the hold until it timed out.
  */
  if (outcome === 'paid' && by === 'traveller' && !settledByTraveller(payment.method)) {
    return refuse(NOT_YOURS_TO_SETTLE, 'PAYMENT_NOT_CONFIRMED_HERE');
  }

  if (outcome === 'failed') {
    failPayment(db, payment.id, 'Declined in demo flow.');
    return refuse('The payment was declined. Nothing was booked and nothing was taken.', 'PAYMENT_DECLINED');
  }
  assertMethodIsOffered(payment.method);

  /*
    THE LAST AVAILABILITY CHECK, and the one that matters.

    The hold already claimed the rooms, so this should always pass - it is
    here for the case it does not: an operator closing rooms, or shrinking
    the physical room count, between the hold and the payment. Taking money
    for a room that stopped existing is the one outcome worth a second query.
    The hold itself is excluded, or it would count against its own booking.
  */
  const nightly = availabilityFor(db, hold.room_type_id, hold.check_in_date, hold.check_out_date, {
    ignoreHoldId: hold.id, now,
  });
  if (sellableAcross(nightly) < hold.rooms) {
    failPayment(db, payment.id, 'Rooms were withdrawn before payment completed.');
    closeHold(db, hold.id, 'abandoned', now);
    return refuse('Those rooms were withdrawn before your payment finished. Nothing was taken.', 'SOLD_OUT');
  }
  return { booking: writeBooking(db, hold, payment.id, now) };
};

/**
 * Settle a payment, and only then write the reservation.
 *
 * ANSWERS WITH A BOOKING OR THROWS. It used to hand back the payment when one
 * was declined, with a 200 around it, and the app read anything that was not
 * an error as a booking: the guest saw "booked", with the payment's reference
 * where the booking's should have been, for a room nobody had reserved.
 *
 * `outcome` exists so the unhappy path can be walked in a demo and in tests.
 * A declined payment leaves the hold pending, because the guest may try
 * another method inside the window they still have.
 *
 * The refusal is thrown OUTSIDE the transaction, on purpose: thrown inside, it
 * would roll back the very marks that say why the payment failed.
 */
export function settlePayment(
  db: DB, userId: string, paymentId: string, outcome: 'paid' | 'failed' = 'paid', now = new Date(),
  by: Settler = 'provider',
): BookingView {
  const settled = transact(db, () => settleWithin(db, userId, paymentId, outcome, now, by));
  if ('refused' in settled) throw settled.refused;
  return settled.booking;
}

interface ReservationRow {
  id: string; reference: string; property_id: string; room_type_id: string; rate_plan_id: string | null;
  user_id: string | null; guest_name: string; guest_phone: string; check_in_date: string;
  check_out_date: string; adults: number; children: number; rooms: number; total_thb: number | null;
  status: string; source: string; cancelled_reason: string; created_at: string;
  property_name_th: string; property_name_en: string; room_type_name: string;
  cancellation_policy: string | null;
}

const RESERVATION_SELECT = `SELECT r.*, p.name_th property_name_th, p.name_en property_name_en,
    rt.name room_type_name, rp.cancellation_policy
  FROM accommodation_reservations r
  JOIN accommodation_properties p ON p.id=r.property_id
  JOIN accommodation_room_types rt ON rt.id=r.room_type_id
  LEFT JOIN accommodation_rate_plans rp ON rp.id=r.rate_plan_id`;

const viewFrom = (db: DB, record: ReservationRow): BookingView => {
  const payment = row<PaymentRow>(db.prepare(`SELECT pay.* FROM accommodation_payments pay
    JOIN accommodation_booking_holds h ON h.id=pay.hold_id
    WHERE h.reservation_id=? ORDER BY pay.status='paid' DESC, pay.created_at DESC LIMIT 1`).get(record.id));
  return {
    reservationId: record.id,
    reference: record.reference,
    propertyId: record.property_id,
    propertyName: record.property_name_th || record.property_name_en,
    roomTypeName: record.room_type_name,
    guestName: record.guest_name,
    guestPhone: record.guest_phone,
    checkInDate: record.check_in_date,
    checkOutDate: record.check_out_date,
    nights: nightsBetween(record.check_in_date, record.check_out_date),
    rooms: record.rooms,
    adults: record.adults,
    children: record.children,
    totalTHB: record.total_thb,
    dueTHB: paymentSummaryOf(db, record.id, record.total_thb).dueTHB,
    status: record.status,
    source: record.source,
    payment: payment ? paymentFrom(payment) : null,
    cancellationPolicy: record.cancellation_policy ?? '',
    cancelledReason: record.cancelled_reason,
    createdAt: record.created_at,
  };
};

export function bookingById(db: DB, reservationId: string): BookingView {
  const found = row<ReservationRow>(db.prepare(`${RESERVATION_SELECT} WHERE r.id=?`).get(reservationId));
  if (!found) throw new InvalidBooking('Booking not found.', 'NOT_FOUND');
  return viewFrom(db, found);
}

/** A traveller's own bookings, the soonest arrival first among the live ones. */
export function travellerBookings(db: DB, userId: string): BookingView[] {
  if (!userId) return [];
  return rows<ReservationRow>(db.prepare(`${RESERVATION_SELECT} WHERE r.user_id=?
    ORDER BY CASE r.status WHEN 'cancelled' THEN 1 ELSE 0 END, r.check_in_date, r.created_at DESC`)
    .all(userId)).map((record) => viewFrom(db, record));
}

/**
 * The traveller cancels their own booking.
 *
 * Allowed until the morning of arrival and not after: once the stay has begun
 * the room has been held empty for them and the conversation belongs at the
 * desk, not in an app.
 *
 * WHAT THIS DOES NOT DO IS DECIDE ABOUT MONEY. The rate plan's cancellation
 * policy is free text an operator wrote, and this code cannot read it. The
 * room is released immediately and the policy is handed back to the caller to
 * show; a refund is the operator's action, through `refundPayment`.
 */
export function cancelTravellerBooking(
  db: DB, userId: string, reservationId: string, reason = '', now = new Date(),
): BookingView {
  return transact(db, () => {
    const found = row<ReservationRow>(db.prepare(`${RESERVATION_SELECT} WHERE r.id=? AND r.user_id=?`)
      .get(reservationId, userId));
    if (!found) throw new InvalidBooking('No booking of yours has that id.', 'NOT_FOUND');
    if (found.status === 'cancelled') return viewFrom(db, found);
    const started = !['pending', 'confirmed'].includes(found.status)
      || found.check_in_date < islandDateKey(now);
    if (started) {
      throw new InvalidBooking('That stay has already started. Please speak to the property.', 'ALREADY_STARTED');
    }
    const at = now.toISOString();
    if (!endInquiryBookingOf(db, reservationId, { by: 'traveller', at })) {
      throw new InvalidBooking('You have confirmed this stay. Please speak to the property.', 'ALREADY_STARTED');
    }
    db.prepare(`UPDATE accommodation_reservations SET status='cancelled',cancelled_at=?,cancelled_by=?,
      cancelled_by_role='traveller',cancelled_reason=?,updated_at=? WHERE id=?`)
      .run(at, userId, text(reason, 300), at, reservationId);
    return bookingById(db, reservationId);
  });
}

/**
 * A traveller's open holds, so a half-finished booking can be resumed.
 *
 * Each is priced WITHOUT COUNTING ITSELF. Counted, a hold on the last room
 * reads as sold out to the one person holding it, and the list answered 500.
 * One whose room really has gone - the rate withdrawn, the property taken
 * offline - is left out, because it cannot be paid for either.
 */
export function openHolds(db: DB, userId: string, now = new Date()): HoldView[] {
  expireHolds(db, now);
  return rows<HoldRow>(db.prepare(
    "SELECT * FROM accommodation_booking_holds WHERE user_id=? AND status='pending' ORDER BY created_at DESC",
  ).all(userId)).flatMap((hold) => {
    const quote = quoteForHold(db, hold, now);
    return quote ? [{
      id: hold.id,
      status: hold.status,
      expiresAt: hold.expires_at,
      guestName: hold.guest_name,
      guestPhone: hold.guest_phone,
      guestEmail: hold.guest_email,
      reservationId: hold.reservation_id,
      quote,
    }] : [];
  });
}

const quoteForHold = (db: DB, hold: HoldRow, now: Date): StayQuote | null => {
  try {
    const quote = quoteStay(db, {
      roomTypeId: hold.room_type_id, ratePlanId: hold.rate_plan_id,
      checkIn: hold.check_in_date, checkOut: hold.check_out_date,
      rooms: hold.rooms, adults: hold.adults, children: hold.children,
    }, now, { ignoreHoldId: hold.id });
    // The price they agreed to is the one they will pay, whatever it is today.
    return { ...quote, totalTHB: hold.total_thb };
  } catch (err) {
    if (err instanceof InvalidBooking) return null;
    throw err;
  }
};

/**
 * Give an inquiry that became a booking a real room.
 *
 * THE OTHER HALF OF THE OVERBOOKING FIX. A stay agreed through an inquiry used
 * to write a `bookings` row and nothing else: it blocked no room, appeared on
 * no calendar, and was invisible to the guest book. An operator could agree a
 * stay in the morning and sell the same room in the afternoon with nothing
 * anywhere to warn them.
 *
 * The room type and the nights have to be supplied, because an inquiry does
 * not carry them - it has a date the traveller asked about and a party size,
 * which is a question, not an allocation. That is why this is called from the
 * console's booking form rather than inferred.
 */
export function allocateForInquiry(
  db: DB,
  args: {
    operatorId: string; listingId: string; userId: string | null;
    guestName: string; guestPhone?: string;
    roomTypeId: string; checkInDate: string; checkOutDate: string;
    rooms?: number; adults?: number; children?: number; totalTHB?: number | null;
    note?: string;
  },
  now = new Date(),
): { reservationId: string; reference: string } {
  const checkIn = text(args.checkInDate, 10);
  const checkOut = text(args.checkOutDate, 10);
  if (!isCalendarDate(checkIn) || !isCalendarDate(checkOut) || checkOut <= checkIn) {
    throw new InvalidBooking('Choose valid check-in and check-out dates for the stay.', 'INVALID_DATES');
  }
  if (nightsBetween(checkIn, checkOut) > MAX_STAY_NIGHTS) {
    throw new InvalidBooking(`A stay may cover at most ${MAX_STAY_NIGHTS} nights.`, 'INVALID_DATES');
  }
  const rooms = whole(args.rooms ?? 1, 'Rooms', 1);
  const adults = whole(args.adults ?? 1, 'Adults', 1);
  const children = whole(args.children ?? 0, 'Children', 0);

  // Ownership is checked through the listing, not the room id, so a room type
  // id guessed from another property cannot be allocated against this inquiry.
  const roomType = row<{ id: string; property_id: string }>(db.prepare(
    `SELECT rt.id, rt.property_id FROM accommodation_room_types rt
      JOIN accommodation_properties p ON p.id=rt.property_id
      WHERE rt.id=? AND rt.active=1 AND p.operator_id=? AND p.listing_id=?`,
  ).get(text(args.roomTypeId, 80), args.operatorId, args.listingId));
  if (!roomType) throw new InvalidBooking('Choose a room type from this property.', 'ROOM_NOT_FOUND');

  const nightly = availabilityFor(db, roomType.id, checkIn, checkOut, { now });
  const full = nightly.find((day) => day.physical < rooms);
  if (full) {
    throw new InvalidBooking(
      `Not enough physical rooms on ${full.date}. ${full.physical} free, ${rooms} requested.`,
      'SOLD_OUT',
    );
  }

  const reservationId = randomUUID();
  const reference = bookingReference(db);
  const at = now.toISOString();
  db.prepare(`INSERT INTO accommodation_reservations
    (id,property_id,room_type_id,user_id,reference,guest_name,guest_phone,
     check_in_date,check_out_date,adults,children,rooms,total_thb,status,source,note,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'confirmed','inquiry',?,?,?)`).run(
    reservationId, roomType.property_id, roomType.id, args.userId,
    reference, text(args.guestName, 160), text(args.guestPhone, 60),
    checkIn, checkOut, adults, children, rooms,
    args.totalTHB ?? null, text(args.note, 1000), at, at,
  );
  return { reservationId, reference };
}

/**
 * Whether a listing is a stay whose rooms this system actually allocates.
 *
 * A tour or a boat trip becomes a booking without touching a room, and must
 * keep doing so; only a listing with a published accommodation property
 * behind it has rooms to run out of.
 */
export function listingAllocatesRooms(db: DB, listingId: string): boolean {
  return Boolean(row(db.prepare(
    "SELECT 1 FROM accommodation_properties WHERE listing_id=? AND status='published'",
  ).get(listingId)));
}
