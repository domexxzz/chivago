/**
 * What has been paid on a booking: the reading half.
 *
 * Writing a payment down is `accommodation-payments.ts`. This half is apart so
 * that the booking flow, the desk, the guest book and the reports can all ask
 * the same question without importing each other.
 *
 * A DEMO PAYMENT IS NOT MONEY, and no figure here counts one. The app's online
 * payments are pretend (accommodation-booking.ts), and they used to be summed
 * with the rest: the desk showed a guest as paid in full and the month's
 * report listed baht "collected" that nobody had handed over. Demo rows stay
 * in `entries`, marked, and their total is given apart as `demoTHB` so a
 * screen can say what happened - never added to what the hotel holds.
 */

import { rows, type DB } from './db.ts';

export type PaymentState = 'unpaid' | 'partially_paid' | 'paid' | 'refunded';

export interface LedgerEntry {
  id: string;
  method: string;
  amountTHB: number;
  status: string;
  /** A deposit and a balance are money in; a refund is money back out. */
  kind: 'deposit' | 'balance' | 'refund';
  reference: string;
  note: string;
  demo: boolean;
  createdAt: string;
  paidAt: string | null;
}

export interface PaymentSummary {
  /** The price of the stay. Null when nothing priced it - an old manual booking. */
  totalTHB: number | null;
  /** Real money in, less anything given back. */
  paidTHB: number;
  /** What the guest went through the motions of paying in the app. Nobody has it. */
  demoTHB: number;
  refundedTHB: number;
  /** What the guest still owes. Never negative: an overpayment is not a debt. */
  dueTHB: number;
  state: PaymentState;
  entries: LedgerEntry[];
}

interface PaymentRow {
  id: string; method: string; amount_thb: number; status: string; kind: string;
  reference: string; note: string; demo: number; created_at: string; paid_at: string | null;
}

const entryFrom = (record: PaymentRow): LedgerEntry => ({
  id: record.id,
  method: record.method,
  amountTHB: record.amount_thb,
  status: record.status,
  kind: record.kind as LedgerEntry['kind'],
  reference: record.reference,
  note: record.note,
  demo: Boolean(record.demo),
  createdAt: record.created_at,
  paidAt: record.paid_at,
});

/**
 * Every payment touching a booking, however it got there.
 *
 * Two ways in, because there are two ways a payment is made: online, where
 * the row was written against the hold before the reservation existed, and at
 * the desk, where it is written against the reservation directly. The hold
 * route has to stay or every booking paid in the app loses its payment.
 */
export function paymentEntries(db: DB, reservationId: string): LedgerEntry[] {
  return rows<PaymentRow>(db.prepare(`SELECT p.id,p.method,p.amount_thb,p.status,p.kind,
      p.reference,p.note,p.demo,p.created_at,p.paid_at
    FROM accommodation_payments p
    LEFT JOIN accommodation_booking_holds h ON h.id=p.hold_id
    WHERE p.reservation_id=? OR h.reservation_id=?
    ORDER BY p.created_at`).all(reservationId, reservationId)).map(entryFrom);
}

/**
 * The arithmetic, in one place.
 *
 * A row that was refunded in full is no longer money the hotel holds, so it
 * leaves the paid total rather than being subtracted from it twice. A partial
 * refund cannot do that - the row is still partly good - so it is written as
 * its own `refund` row and comes off the total here.
 */
export function summarise(totalTHB: number | null, entries: readonly LedgerEntry[]): PaymentSummary {
  const { paidTHB, refundedTHB, demoTHB } = totalsOf(entries);
  return {
    totalTHB,
    paidTHB,
    demoTHB,
    refundedTHB,
    dueTHB: totalTHB === null ? 0 : Math.max(0, totalTHB - paidTHB),
    state: stateOf(totalTHB, paidTHB, refundedTHB),
    entries: [...entries],
  };
}

export interface PaymentTotals {
  paidTHB: number;
  refundedTHB: number;
  demoTHB: number;
}

const totalsOf = (entries: readonly LedgerEntry[]): PaymentTotals => {
  const total = (keep: (entry: LedgerEntry) => boolean): number =>
    entries.filter(keep).reduce((sum, entry) => sum + entry.amountTHB, 0);
  const paidIn = total((entry) => !entry.demo && entry.status === 'paid' && entry.kind !== 'refund');
  const partialRefunds = total((entry) => !entry.demo && entry.status === 'paid' && entry.kind === 'refund');
  const fullRefunds = total((entry) => !entry.demo && entry.status === 'refunded');
  return {
    paidTHB: Math.max(0, paidIn - partialRefunds),
    refundedTHB: partialRefunds + fullRefunds,
    demoTHB: total((entry) => entry.demo && entry.status === 'paid' && entry.kind !== 'refund'),
  };
};

/** One booking's money, for a caller that has already checked whose booking it is. */
export const paymentSummaryOf = (
  db: DB, reservationId: string, totalTHB: number | null,
): PaymentSummary => summarise(totalTHB, paymentEntries(db, reservationId));

/**
 * The totals for a whole list of bookings, in one query.
 *
 * The desk list and the reports both need this for every row on screen, and
 * calling `paymentSummary` per booking turned a forty-room morning into
 * eighty round trips.
 *
 * THE IDS GO IN AS ONE JSON VALUE, not one parameter each. Durable Object
 * storage takes at most 100 parameters, so a list of placeholders works for
 * every test and for a hotel's first hundred bookings, and then the guest
 * book and the month's report stop opening.
 */
export function paymentStatesFor(
  db: DB, reservationIds: readonly string[],
): Map<string, PaymentTotals> {
  if (!reservationIds.length) return new Map();
  const found = rows<PaymentRow & { for_reservation: string }>(
    db.prepare(`SELECT COALESCE(p.reservation_id,h.reservation_id) for_reservation,
        p.id,p.method,p.amount_thb,p.status,p.kind,p.reference,p.note,p.demo,p.created_at,p.paid_at
      FROM accommodation_payments p
      LEFT JOIN accommodation_booking_holds h ON h.id=p.hold_id
      WHERE COALESCE(p.reservation_id,h.reservation_id) IN (SELECT value FROM json_each(?))`)
      .all(JSON.stringify(reservationIds)));
  const byReservation = new Map<string, LedgerEntry[]>();
  for (const record of found) {
    byReservation.set(record.for_reservation, [
      ...(byReservation.get(record.for_reservation) ?? []), entryFrom(record),
    ]);
  }
  return new Map(reservationIds.map((id) => [id, totalsOf(byReservation.get(id) ?? [])]));
}

/** Where a booking stands, from what it costs and what has really been paid. */
export function stateOf(
  totalTHB: number | null, paidTHB: number, refundedTHB: number,
): PaymentState {
  if (paidTHB > 0) return totalTHB === null || paidTHB >= totalTHB ? 'paid' : 'partially_paid';
  return refundedTHB > 0 ? 'refunded' : 'unpaid';
}
