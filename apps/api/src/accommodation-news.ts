/**
 * What travellers did to a property's rooms since somebody there last looked:
 * a booking made in the app, or one taken back.
 *
 * NOTHING IS WRITTEN WHEN IT HAPPENS. The reservation already says who made it,
 * who cancelled it and when, so the news is read from there and the property
 * keeps one time: the last moment it said it had seen. A retried payment
 * cannot announce a booking twice, and a name removed when an account is
 * deleted is not still sitting in a message.
 *
 * ONE LINE A BOOKING. One that was made and cancelled before anybody looked is
 * a cancellation; showing the booking beside it would have a room prepared for
 * a guest who is not coming.
 */

import { InvalidAccommodation, propertyOf } from './accommodation-service.ts';
import { row, rows, type DB } from './db.ts';

export type BookingNewsKind = 'booked' | 'cancelled';

export interface BookingNewsItem {
  reservationId: string;
  kind: BookingNewsKind;
  at: string;
  reference: string;
  guestName: string;
  roomTypeName: string;
  checkInDate: string;
  checkOutDate: string;
  rooms: number;
  cancelledReason: string;
}

export interface BookingNews {
  propertyId: string;
  /** Everything unseen, which can be more than is listed. */
  total: number;
  items: BookingNewsItem[];
  /** When the last listed one happened: what "seen" covers, and no more. */
  seenUpTo: string;
}

/** Listed at a time. The oldest come first, so seeing a page leaves the rest. */
export const NEWS_SHOWN = 30;

/*
  The first two lines are what the partial index
  idx_accommodation_reservations_news covers, word for word. A page left open
  asks every minute, and without the index each ask would read every booking
  the hotel ever took.
*/
const UNSEEN = `(r.source='traveller' OR r.cancelled_by_role='traveller')
    AND r.updated_at>COALESCE(p.booking_news_seen_at,'')
    AND ((r.source='traveller' AND r.status IN ('pending','confirmed')
        AND r.created_at>COALESCE(p.booking_news_seen_at,''))
      OR (r.cancelled_by_role='traveller' AND r.cancelled_at>COALESCE(p.booking_news_seen_at,'')))`;

export const NEWS_SUMMARY_SQL = `SELECT COUNT(*) count, MAX(COALESCE(r.cancelled_at,r.created_at)) newest
  FROM accommodation_properties p JOIN accommodation_reservations r ON r.property_id=p.id
  WHERE p.operator_id=? AND ${UNSEEN}`;

/** How much is unseen across everything this operator runs, and when the newest was. */
export function bookingNewsSummary(db: DB, operatorId: string): { count: number; newest: string } {
  const found = row<{ count: number; newest: string | null }>(db.prepare(NEWS_SUMMARY_SQL).get(operatorId));
  return { count: Number(found?.count ?? 0), newest: found?.newest ?? '' };
}

interface NewsRow {
  id: string; status: string; at: string; reference: string; guest_name: string;
  room_type_name: string; check_in_date: string; check_out_date: string; rooms: number;
  cancelled_reason: string;
}

const itemFrom = (found: NewsRow): BookingNewsItem => ({
  reservationId: found.id,
  kind: found.status === 'cancelled' ? 'cancelled' : 'booked',
  at: found.at,
  reference: found.reference,
  guestName: found.guest_name,
  roomTypeName: found.room_type_name,
  checkInDate: found.check_in_date,
  checkOutDate: found.check_out_date,
  rooms: found.rooms,
  cancelledReason: found.cancelled_reason,
});

/**
 * What "seen" may cover. Deleting an account cancels several stays in the same
 * instant, so when the first line that did not fit shares its time with the
 * last one that did, the cut goes before both and they are shown again.
 */
const seenUpToOf = (shown: readonly NewsRow[], next: NewsRow | undefined): string => {
  const last = shown.at(-1)?.at ?? '';
  if (next?.at !== last) return last;
  return shown.filter((item) => item.at < last).at(-1)?.at ?? last;
};

/** One property's news, the oldest unseen first. */
export function bookingNewsOf(db: DB, operatorId: string, propertyId: string): BookingNews {
  propertyOf(db, operatorId, propertyId);
  const found = rows<NewsRow & { total: number }>(db.prepare(`SELECT r.id,r.status,COALESCE(r.cancelled_at,r.created_at) at,
      r.reference,r.guest_name,rt.name room_type_name,r.check_in_date,r.check_out_date,r.rooms,r.cancelled_reason,
      COUNT(*) OVER () total
    FROM accommodation_properties p
    JOIN accommodation_reservations r ON r.property_id=p.id
    JOIN accommodation_room_types rt ON rt.id=r.room_type_id
    WHERE p.id=? AND ${UNSEEN}
    ORDER BY at,r.id LIMIT ?`).all(propertyId, NEWS_SHOWN + 1));
  const shown = found.slice(0, NEWS_SHOWN);
  return {
    propertyId,
    total: Number(found[0]?.total ?? 0),
    items: shown.map(itemFrom),
    seenUpTo: seenUpToOf(shown, found[NEWS_SHOWN]),
  };
}

const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/**
 * The property has seen everything up to `upTo`, the time of the last line on
 * the page it was shown. Not "now": a booking can land while the page is open,
 * and nobody has seen that one.
 */
export function markBookingNewsSeen(
  db: DB, operatorId: string, propertyId: string, upTo: unknown, now = new Date(),
): void {
  propertyOf(db, operatorId, propertyId);
  const asked = String(upTo ?? '');
  if (!TIMESTAMP.test(asked)) throw new InvalidAccommodation('Open the page again, then mark it as seen.');
  const at = asked < now.toISOString() ? asked : now.toISOString();
  db.prepare(`UPDATE accommodation_properties SET booking_news_seen_at=?
    WHERE id=? AND COALESCE(booking_news_seen_at,'')<?`).run(at, propertyId, at);
}
