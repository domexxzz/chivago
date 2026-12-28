/**
 * A property saying, for itself, that it takes bookings made in the app.
 *
 * TWO SWITCHES, AND BOTH MUST BE ON. `CHIVAGO_STAY_BOOKING` is ChivarGo's and
 * closes every property at once. This one belongs to the property. With only
 * the first, the hotel that was ready waited for the one that was not, and
 * opening meant somebody here vouching for desks they had never stood at.
 *
 * What it promises is asked for each time it opens, because each one is a way
 * a guest ends up at a desk with no room: nobody saw the booking, everybody
 * thought it was paid for, or the room was sold somewhere else that morning.
 */

import { type DB } from './db.ts';
import { closeToBookings } from './accommodation-booking-policy.ts';
import { InvalidAccommodation, propertyOf } from './accommodation-service.ts';

/** Form field names too, so the page and the rule cannot list different ones. */
export const BOOKING_PROMISES = ['checksDaily', 'paidAtDesk', 'roomsAreReal'] as const;
export type BookingPromise = (typeof BOOKING_PROMISES)[number];

/**
 * Start selling again after a stop. NOT a ceremony any more.
 *
 * `confirmed` is still taken, and still ignored unless the caller sends the
 * promises - the web console's form sends them, and a form that asks a
 * question should not have its answer thrown away. What changed is that a
 * caller who sends nothing is no longer refused: a published property is
 * open by default (accommodation-booking-policy.ts), so re-opening one that
 * was closed is the same press as closing it, not a different screen.
 */
export function startTakingBookings(
  db: DB, operatorId: string, propertyId: string, confirmed: Record<string, unknown> = {}, now = new Date(),
): void {
  const property = propertyOf(db, operatorId, propertyId);
  if (property.status !== 'published') {
    throw new InvalidAccommodation('Publish the property before taking bookings.');
  }
  db.prepare(`UPDATE accommodation_properties
    SET bookings_closed_at=NULL, takes_bookings_since=COALESCE(takes_bookings_since,?)
    WHERE id=? AND operator_id=?`).run(now.toISOString(), propertyId, operatorId);
}

/** The operator's own stop. Unpublishing does the same: see closeToBookings. */
export function stopTakingBookings(db: DB, operatorId: string, propertyId: string, now = new Date()): void {
  propertyOf(db, operatorId, propertyId);
  closeToBookings(db, propertyId, now);
}
