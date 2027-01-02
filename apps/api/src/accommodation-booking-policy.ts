/**
 * Whether the app may take a room booking at all, and how much of a hotel one
 * person may claim while it does.
 *
 * Kept apart from `accommodation-booking.ts`, which is the flow itself. These
 * are the decisions somebody will want to change without reading the flow.
 */

import { islandDateKey } from '@chivago/core';
import { row, transact, type DB } from './db.ts';

export class InvalidBooking extends Error {
  readonly code: string;
  constructor(message: string, code = 'INVALID_BOOKING') {
    super(message);
    this.name = 'InvalidBooking';
    this.code = code;
  }
}

type Env = Record<string, string | undefined>;

/**
 * Whether travellers may book a room in the app. OFF UNTIL SOMEBODY SAYS SO.
 *
 * A booking made here puts a real person at a real desk expecting a room, and
 * on the day this shipped no property had agreed to honour one. So the switch
 * is a decision (`CHIVAGO_STAY_BOOKING=1`), not a default, and a deployment
 * that forgets to set it refuses bookings rather than inventing them.
 *
 * What stays open when it is off: reading rooms and prices, asking the
 * property a question, and cancelling a booking somebody already has.
 */
export const stayBookingIsOpen = (env: Env = process.env): boolean =>
  env.CHIVAGO_STAY_BOOKING === '1';

/**
 * What is wrong with this deployment's booking configuration, in sentences,
 * or an empty list.
 *
 * CHECKED AT STARTUP SO IT IS NOT DISCOVERED BY A GUEST. The two settings
 * below disagree quietly and in opposite directions, and both disagreements
 * are only visible at the moment somebody tries to pay:
 *
 *   booking on + demo payments on, somewhere real
 *       every "paid" is make-believe. A guest's card is never charged, the
 *       hotel's own screens say the stay is settled, and the first anybody
 *       hears of it is at check-out.
 *
 *   booking on + demo payments off, with no provider
 *       there is no online method left at all, so the flow dead-ends on the
 *       payment step for every traveller who does not pick pay-at-property.
 *       Not dangerous, but worth saying out loud rather than fielding as a
 *       bug report.
 *
 * It REPORTS; it does not decide. Refusing to start would take a running
 * deployment down over a setting that only matters on the booking path, and
 * the path itself is already closed unless somebody turned it on. What it
 * must never do is let the first case pass without a word.
 */
export function bookingConfigProblems(env: Env = process.env): string[] {
  if (!stayBookingIsOpen(env)) return [];
  const problems: string[] = [];
  const demo = (env.CHIVAGO_DEMO_PAYMENTS ?? '1') !== '0';
  const live = env.NODE_ENV === 'production' || env.CHIVAGO_ENV === 'production';
  if (demo && live) {
    problems.push(
      'CHIVAGO_STAY_BOOKING=1 with demo payments on, in production: every online payment would be '
      + 'pretend while the desk is told it was paid. Set CHIVAGO_DEMO_PAYMENTS=0, or close booking.',
    );
  } else if (demo) {
    problems.push(
      'Booking is open with DEMO payments: no money moves, and only the team door can settle an '
      + 'online payment. Fine for a pilot, never for real guests.',
    );
  } else {
    problems.push(
      'Booking is open with demo payments off and no payment provider wired in: pay-at-property is '
      + 'the only method travellers can complete.',
    );
  }
  return problems;
}

/**
 * Whether this property takes bookings made in the app: PUBLISHED, AND NOT
 * TURNED OFF.
 *
 * It used to be an opt-in on a screen of its own, with three promises to
 * tick, and that is where every property stopped. An operator who had
 * already filled in rooms, rates, nights, photos and policies, and pressed
 * publish, was still not open, and nothing on their screen said so - the
 * rooms were out there with prices and no way to book them.
 *
 * So publishing is the decision now. It is not a weak one: `publishProblems`
 * refuses until the property has a description, an address, a photograph,
 * room types with their counts confirmed, a photograph of each, a rate plan
 * with prices, nights open for sale, and all seven policies written. A
 * listing that passes that is a hotel that means to sell rooms.
 *
 * What is lost, said plainly: nobody is asked, in those words, whether
 * somebody will be at the desk to read the booking. That question moves to
 * the screen that shows what publishing will do.
 *
 * Turning it off keeps the listing up and stops the selling, which is the
 * state a hotel wants when it is full or short-staffed.
 */
export const propertyTakesBookings = (db: DB, propertyId: string): boolean => row(db.prepare(
  "SELECT 1 FROM accommodation_properties WHERE id=? AND status='published' AND bookings_closed_at IS NULL",
).get(propertyId)) !== undefined;

/**
 * No new bookings here, and nothing half made left behind: a hold would keep
 * its room off sale until it ran out, for somebody who can no longer use it.
 * Bookings already made are not touched. Those guests are still coming.
 */
export function closeToBookings(db: DB, propertyId: string, now: Date): void {
  transact(db, () => {
    db.prepare('UPDATE accommodation_properties SET bookings_closed_at=? WHERE id=?')
      .run(now.toISOString(), propertyId);
    db.prepare(`UPDATE accommodation_payments SET status='failed',failure_reason=?
      WHERE status='pending' AND hold_id IN
        (SELECT id FROM accommodation_booking_holds WHERE property_id=? AND status='pending')`)
      .run('The property stopped taking bookings before payment completed.', propertyId);
    db.prepare(`UPDATE accommodation_booking_holds SET status='abandoned',updated_at=?
      WHERE property_id=? AND status='pending'`).run(now.toISOString(), propertyId);
  });
}

/** Both switches: what decides whether the app draws a Book button. */
export const bookingOpenFor = (db: DB, propertyId: string, env: Env = process.env): boolean =>
  stayBookingIsOpen(env) && propertyTakesBookings(db, propertyId);

/**
 * Whether this deployment's online payments are make-believe.
 *
 * Today they always are: there is no provider. Setting `CHIVAGO_DEMO_PAYMENTS`
 * to '0' does not switch a real one on, it switches the pretend one OFF, and
 * the only method left is paying at the property.
 */
export const paymentsAreDemo = (env: Env = process.env): boolean =>
  (env.CHIVAGO_DEMO_PAYMENTS ?? '1') !== '0';

/** How long a traveller has to finish paying before the room goes back on sale. */
export const HOLD_MINUTES = 15;
/** A bigger group is a conversation with the property, not a tap. */
export const MAX_ROOMS_PER_BOOKING = 4;
/** Enough to change your mind a few times; too few to keep a hotel shut. */
export const MAX_HOLDS_PER_HOUR = 6;
/** Nothing is charged, so this is what stops one person booking out a season. */
export const MAX_UPCOMING_BOOKINGS = 5;
/** How long an unfinished booking keeps the name and phone typed into it. */
export const STALE_HOLD_DAYS = 30;

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/**
 * Refuse a claim that is larger than one traveller's share.
 *
 * Counted from the rows rather than from memory, so a restart does not hand
 * everybody a fresh allowance. It is per account, and an account is cheap, so
 * this stops a person and slows a script. The ceiling on new accounts is
 * `CHIVAGO_REGISTRATIONS_PER_HOUR`.
 */
export function assertMayHold(db: DB, userId: string, now: Date): void {
  const recent = row<{ n: number }>(db.prepare(
    'SELECT COUNT(*) n FROM accommodation_booking_holds WHERE user_id=? AND created_at>?',
  ).get(userId, new Date(now.getTime() - HOUR_MS).toISOString()))?.n ?? 0;
  if (recent >= MAX_HOLDS_PER_HOUR) {
    throw new InvalidBooking('Too many rooms were held in the last hour. Please try again later.', 'TOO_MANY_HOLDS');
  }
  const upcoming = row<{ n: number }>(db.prepare(`SELECT COUNT(*) n FROM accommodation_reservations
    WHERE user_id=? AND source='traveller' AND status IN ('pending','confirmed') AND check_out_date>?`)
    .get(userId, islandDateKey(now)))?.n ?? 0;
  if (upcoming >= MAX_UPCOMING_BOOKINGS) {
    throw new InvalidBooking(
      `You already have ${upcoming} upcoming bookings. Cancel one, or contact the property.`,
      'TOO_MANY_BOOKINGS',
    );
  }
}

/**
 * Let go of whatever this person was holding before.
 *
 * ONE LIVE HOLD EACH. Choosing another room is how somebody changes their
 * mind, so the new claim replaces the old one instead of standing beside it.
 * Without this one person could hold every room in the building, fifteen
 * minutes at a time, and the property would read as sold out to everybody.
 */
export function releaseOpenHolds(db: DB, userId: string, now: Date): void {
  db.prepare(`UPDATE accommodation_booking_holds SET status='abandoned',updated_at=?
    WHERE user_id=? AND status='pending'`).run(now.toISOString(), userId);
}

/**
 * Delete bookings nobody finished, once nobody will ask about them.
 *
 * Each one holds a name, a phone number and an email for a stay that never
 * happened. A hold that became a booking is kept: it is what ties the booking
 * to how it was paid.
 */
export function purgeStaleHolds(db: DB, now = new Date()): number {
  const cutoff = new Date(now.getTime() - STALE_HOLD_DAYS * DAY_MS).toISOString();
  const result = db.prepare(
    'DELETE FROM accommodation_booking_holds WHERE reservation_id IS NULL AND expires_at<?',
  ).run(cutoff);
  return Number(result.changes ?? 0);
}
