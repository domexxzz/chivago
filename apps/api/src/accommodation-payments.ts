/**
 * What has actually been collected on a booking.
 *
 * "Partially paid" did not exist here, and could not, because every payment
 * row hung off a booking hold - the fifteen-minute window somebody spends
 * checking out in the app. A deposit taken over the phone, a balance settled
 * in cash at departure and a refund issued a week later have no hold and
 * never will, so none of them could be written down at all.
 *
 * THE STATE IS DERIVED, NEVER STORED. What is paid is the sum of the paid
 * rows; comparing that to the price is the whole of it. A stored flag would
 * be a second answer to a question the rows already answer, and the two would
 * part company the first time a refund was recorded against one and not the
 * other. The cost is a sum on every read, over a handful of rows per booking.
 *
 * NOTHING HERE MOVES REAL MONEY, and nothing here should be made to. Rows
 * carry `demo` exactly as the online flow's do. Recording a payment is the
 * desk writing down what it was handed; the handing over happened in the
 * world, between two people, and this is the note about it.
 */

import { randomUUID } from 'node:crypto';
import { row, rows, transact, type DB } from './db.ts';
import { InvalidAccommodation } from './accommodation-service.ts';
import { paymentsAreDemo } from './accommodation-booking.ts';

/** Methods a desk can write down, which is a wider set than the app offers. */
export const DESK_METHODS = ['cash_on_arrival', 'promptpay', 'bank_transfer', 'card'] as const;
export type DeskMethod = (typeof DESK_METHODS)[number];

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
  /** Money in, less anything given back. */
  paidTHB: number;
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
  const paidIn = entries
    .filter((entry) => entry.status === 'paid' && entry.kind !== 'refund')
    .reduce((sum, entry) => sum + entry.amountTHB, 0);
  const partialRefunds = entries
    .filter((entry) => entry.status === 'paid' && entry.kind === 'refund')
    .reduce((sum, entry) => sum + entry.amountTHB, 0);
  const fullRefunds = entries
    .filter((entry) => entry.status === 'refunded')
    .reduce((sum, entry) => sum + entry.amountTHB, 0);

  const paidTHB = Math.max(0, paidIn - partialRefunds);
  const refundedTHB = partialRefunds + fullRefunds;
  const dueTHB = totalTHB === null ? 0 : Math.max(0, totalTHB - paidTHB);

  const state: PaymentState = paidTHB > 0
    ? (totalTHB === null || paidTHB >= totalTHB ? 'paid' : 'partially_paid')
    : (refundedTHB > 0 ? 'refunded' : 'unpaid');

  return { totalTHB, paidTHB, refundedTHB, dueTHB, state, entries: [...entries] };
}

const reservationFor = (
  db: DB, operatorId: string, reservationId: string,
): { id: string; total_thb: number | null; status: string; guest_name: string } => {
  const found = row<{ id: string; total_thb: number | null; status: string; guest_name: string }>(
    db.prepare(`SELECT r.id,r.total_thb,r.status,r.guest_name FROM accommodation_reservations r
      JOIN accommodation_properties p ON p.id=r.property_id
      WHERE r.id=? AND p.operator_id=?`).get(reservationId, operatorId));
  if (!found) throw new InvalidAccommodation('Reservation not found.');
  return found;
};

/** What is owed on one booking. */
export function paymentSummary(db: DB, operatorId: string, reservationId: string): PaymentSummary {
  const booking = reservationFor(db, operatorId, reservationId);
  return summarise(booking.total_thb, paymentEntries(db, reservationId));
}

/**
 * Write down money the desk was handed.
 *
 * The amount is checked against what is owed, because the commonest typing
 * error at a desk is a missing or extra zero, and 18,000 recorded against an
 * 1,800 baht stay is a refund conversation three weeks later. Overpayment is
 * refused rather than rounded down: if the guest really did pay more, the
 * price on the booking is what is wrong, and that is the thing to fix.
 */
export function recordPayment(
  db: DB, operatorId: string, reservationId: string, input: Record<string, unknown>,
  now = new Date(),
): PaymentSummary {
  return transact(db, () => {
    const booking = reservationFor(db, operatorId, reservationId);
    if (booking.status === 'cancelled') {
      throw new InvalidAccommodation('That booking was cancelled. Record a refund instead.');
    }
    const method = String(input.method ?? '') as DeskMethod;
    if (!DESK_METHODS.includes(method)) throw new InvalidAccommodation('Choose how it was paid.');

    const amount = Math.trunc(Number(input.amountTHB));
    if (!Number.isFinite(amount) || amount < 1) {
      throw new InvalidAccommodation('Enter the amount received in baht.');
    }
    const before = summarise(booking.total_thb, paymentEntries(db, reservationId));
    if (booking.total_thb !== null && amount > before.dueTHB) {
      throw new InvalidAccommodation(
        `Only ${before.dueTHB} THB is outstanding on this booking. Change the price if ${amount} is right.`,
      );
    }

    const id = randomUUID();
    const demo = paymentsAreDemo() ? 1 : 0;
    const kind = booking.total_thb !== null && amount < before.dueTHB ? 'deposit' : 'balance';
    db.prepare(`INSERT INTO accommodation_payments
      (id,reservation_id,method,amount_thb,status,reference,demo,kind,note,created_at,paid_at)
      VALUES (?,?,?,?,'paid',?,?,?,?,?,?)`).run(
      id, reservationId, method, amount,
      `${demo ? 'DEMO' : 'DESK'}-${id.replace(/-/g, '').slice(0, 10).toUpperCase()}`,
      demo, kind, String(input.note ?? '').trim().slice(0, 400),
      now.toISOString(), now.toISOString(),
    );
    return summarise(booking.total_thb, paymentEntries(db, reservationId));
  });
}

/**
 * Give money back.
 *
 * A refund for the whole of a single payment turns that payment over, which
 * keeps the ledger reading the way the money moved: one thing happened to
 * one payment. Anything else is written as its own row, because two partial
 * refunds against one payment are two events and flattening them loses the
 * first.
 */
export function refundPayment(
  db: DB, operatorId: string, reservationId: string, input: Record<string, unknown>,
  now = new Date(),
): PaymentSummary {
  return transact(db, () => {
    const booking = reservationFor(db, operatorId, reservationId);
    const entries = paymentEntries(db, reservationId);
    const before = summarise(booking.total_thb, entries);

    const amount = Math.trunc(Number(input.amountTHB));
    if (!Number.isFinite(amount) || amount < 1) throw new InvalidAccommodation('Enter the amount to refund.');
    if (amount > before.paidTHB) {
      throw new InvalidAccommodation(
        `Only ${before.paidTHB} THB has been collected on this booking.`,
      );
    }

    const whole = entries.find(
      (entry) => entry.status === 'paid' && entry.kind !== 'refund' && entry.amountTHB === amount,
    );
    const at = now.toISOString();
    if (whole) {
      db.prepare("UPDATE accommodation_payments SET status='refunded',paid_at=NULL,refunded_at=?,note=? WHERE id=?")
        .run(at, String(input.note ?? '').trim().slice(0, 400), whole.id);
      return summarise(booking.total_thb, paymentEntries(db, reservationId));
    }

    const id = randomUUID();
    const demo = paymentsAreDemo() ? 1 : 0;
    db.prepare(`INSERT INTO accommodation_payments
      (id,reservation_id,method,amount_thb,status,reference,demo,kind,note,created_at,paid_at)
      VALUES (?,?,?,?,'paid',?,?,'refund',?,?,?)`).run(
      id, reservationId, String(input.method ?? 'cash_on_arrival'), amount,
      `${demo ? 'DEMO' : 'RFND'}-${id.replace(/-/g, '').slice(0, 10).toUpperCase()}`,
      demo, String(input.note ?? '').trim().slice(0, 400), at, at,
    );
    return summarise(booking.total_thb, paymentEntries(db, reservationId));
  });
}

/**
 * Paid and outstanding for a whole list of bookings, in two queries.
 *
 * The desk list and the reports both need this for every row on screen, and
 * calling `paymentSummary` per booking turned a forty-room morning into
 * eighty round trips.
 */
export function paymentStatesFor(
  db: DB, reservationIds: readonly string[],
): Map<string, { paidTHB: number; refundedTHB: number }> {
  const totals = new Map<string, { paidTHB: number; refundedTHB: number }>();
  if (!reservationIds.length) return totals;
  const holes = reservationIds.map(() => '?').join(',');
  const found = rows<{ reservation_id: string; status: string; kind: string; amount_thb: number }>(
    db.prepare(`SELECT COALESCE(p.reservation_id,h.reservation_id) reservation_id,
        p.status,p.kind,p.amount_thb
      FROM accommodation_payments p
      LEFT JOIN accommodation_booking_holds h ON h.id=p.hold_id
      WHERE COALESCE(p.reservation_id,h.reservation_id) IN (${holes})`).all(...reservationIds));
  for (const id of reservationIds) totals.set(id, { paidTHB: 0, refundedTHB: 0 });
  for (const record of found) {
    const entry = totals.get(record.reservation_id);
    if (!entry) continue;
    if (record.status === 'paid' && record.kind !== 'refund') entry.paidTHB += record.amount_thb;
    if (record.status === 'paid' && record.kind === 'refund') {
      entry.paidTHB -= record.amount_thb;
      entry.refundedTHB += record.amount_thb;
    }
    if (record.status === 'refunded') entry.refundedTHB += record.amount_thb;
  }
  for (const entry of totals.values()) entry.paidTHB = Math.max(0, entry.paidTHB);
  return totals;
}

/** The same rule as `summarise`, for a booking whose totals are already known. */
export function stateOf(
  totalTHB: number | null, paidTHB: number, refundedTHB: number,
): PaymentState {
  if (paidTHB > 0) return totalTHB === null || paidTHB >= totalTHB ? 'paid' : 'partially_paid';
  return refundedTHB > 0 ? 'refunded' : 'unpaid';
}
