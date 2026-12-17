/**
 * What happens to somebody's room bookings when they delete their account.
 *
 * Neither bookings nor holds point at `users` with a foreign key, so deleting
 * the account left both behind: a name, a phone number and an email, kept for
 * good by the one action that promises they are gone.
 *
 * THE STAY OUTLIVES THE PERSON. A booking is also the property's record of a
 * room that was slept in and money that was taken, so the row stays - dates,
 * room, price, reference - with everything that says who it was removed. That
 * includes what the desk typed: "deposit from Somchai" in a payment note is
 * the name again, so free text goes whole rather than being searched.
 *
 * A STAY STILL TO COME IS CANCELLED. Kept, it would hold a room for somebody
 * the property can no longer reach and who can no longer cancel it.
 */

import { islandDateKey } from '@chivago/core';
import type { DB } from './db.ts';

/**
 * Where a name was. The console shows it as it is, so it reads in both languages.
 * Not proof on its own: a guest can type these words.
 */
export const ERASED_GUEST = 'ลบบัญชีแล้ว · Deleted account';

/** Must run inside the transaction that deletes the account. */
export function eraseStaysOf(db: DB, userId: string, now = new Date()): void {
  const at = now.toISOString();
  cancelStaysToCome(db, userId, now);
  keepPaymentsOfBookings(db, userId);
  db.prepare('DELETE FROM accommodation_booking_holds WHERE user_id=?').run(userId);
  db.prepare(`UPDATE accommodation_payments SET note='' WHERE reservation_id IN (
      SELECT id FROM accommodation_reservations WHERE user_id=?
    )`).run(userId);
  // `cancelled_by` held the traveller's own id when they were the one who cancelled.
  db.prepare(`UPDATE accommodation_reservations
    SET guest_name=?,guest_phone='',guest_email='',note='',cancelled_reason='',
      cancelled_by=CASE WHEN cancelled_by=? THEN NULL ELSE cancelled_by END,
      user_id=NULL,inquiry_id=NULL,updated_at=?
    WHERE user_id=?`).run(ERASED_GUEST, userId, at, userId);
}

function cancelStaysToCome(db: DB, userId: string, now: Date): void {
  const at = now.toISOString();
  db.prepare(`UPDATE accommodation_reservations
    SET status='cancelled',cancelled_at=?,cancelled_by_role='traveller',updated_at=?
    WHERE user_id=? AND status IN ('pending','confirmed') AND check_out_date>?`)
    .run(at, at, userId, islandDateKey(now));
}

/**
 * A payment made in the app hangs off the hold, and goes when the hold does.
 * The ones that became a booking are moved onto the booking first.
 */
function keepPaymentsOfBookings(db: DB, userId: string): void {
  db.prepare(`UPDATE accommodation_payments
    SET reservation_id=COALESCE(reservation_id,(
        SELECT h.reservation_id FROM accommodation_booking_holds h WHERE h.id=accommodation_payments.hold_id
      )),hold_id=NULL
    WHERE hold_id IN (
      SELECT id FROM accommodation_booking_holds WHERE user_id=? AND reservation_id IS NOT NULL
    )`).run(userId);
}
