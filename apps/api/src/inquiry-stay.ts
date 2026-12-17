/**
 * A stay agreed through an inquiry is written down twice: the booking on the
 * inquiry (`bookings`), which both sides see and a fee is worked out from, and
 * the reservation that holds the room (`accommodation_reservations`).
 *
 * THEY END TOGETHER. The guest can cancel on the inquiry or in their list of
 * bookings, and the property on the inquiry or at the desk. Each of those used
 * to write one row only, so a room stayed taken for nobody, or a guest could
 * confirm a stay the desk had already cancelled.
 *
 * Both functions answer false when the other half says the stay happened.
 * Nothing is written then, and the caller refuses in its own words.
 */

import { row, type DB } from './db.ts';

export type CancelledBy = 'operator' | 'traveller';

/** The room goes back on sale. A no-show is already an ending, and stays one. */
export function endReservationOf(
  db: DB, inquiryId: string, cancel: { by: CancelledBy; actorId: string; at: string },
): boolean {
  const stay = row<{ id: string; status: string }>(db.prepare(`SELECT r.id,r.status FROM bookings b
    JOIN accommodation_reservations r ON r.id=b.reservation_id WHERE b.inquiry_id=?`).get(inquiryId));
  if (!stay) return true;
  if (stay.status === 'checked_in' || stay.status === 'checked_out') return false;
  db.prepare(`UPDATE accommodation_reservations SET status='cancelled',cancelled_at=?,cancelled_by=?,
    cancelled_by_role=?,updated_at=? WHERE id=? AND status IN ('pending','confirmed')`)
    .run(cancel.at, cancel.actorId, cancel.by, cancel.at, stay.id);
  return true;
}

/** The booking on the inquiry, when there is one, says it was cancelled too. */
export function endInquiryBookingOf(
  db: DB, reservationId: string, cancel: { by: CancelledBy; at: string },
): boolean {
  const booking = row<{ guest_confirmed_at: string | null }>(db.prepare(
    'SELECT guest_confirmed_at FROM bookings WHERE reservation_id=? AND cancelled_at IS NULL',
  ).get(reservationId));
  if (!booking) return true;
  if (booking.guest_confirmed_at) return false;
  db.prepare('UPDATE bookings SET cancelled_at=?,cancelled_by=? WHERE reservation_id=? AND cancelled_at IS NULL')
    .run(cancel.at, cancel.by, reservationId);
  return true;
}
