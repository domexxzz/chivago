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
 * NOTHING HERE MOVES MONEY, and nothing here should be made to. Recording a
 * payment is the desk writing down what it was handed; the handing over
 * happened in the world, between two people, and this is the note about it.
 * So a row written here is never a demo row: the note is real even though
 * the app's own payments are pretend, and the two must never be added up
 * together. `accommodation-ledger.ts` is where they are kept apart.
 */

import { randomUUID } from 'node:crypto';
import { row, transact, type DB } from './db.ts';
import { paymentEntries, paymentSummaryOf, type PaymentSummary } from './accommodation-ledger.ts';
import { InvalidAccommodation } from './accommodation-service.ts';

/** Methods a desk can write down, which is a wider set than the app offers. */
export const DESK_METHODS = ['cash_on_arrival', 'promptpay', 'bank_transfer', 'card'] as const;
export type DeskMethod = (typeof DESK_METHODS)[number];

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
  return paymentSummaryOf(db, reservationId, booking.total_thb);
}

/** A slip number the desk can read back. The prefix says which way the money went. */
const slip = (prefix: 'DESK' | 'RFND', id: string): string =>
  `${prefix}-${id.replace(/-/g, '').slice(0, 10).toUpperCase()}`;

const methodFrom = (value: unknown): DeskMethod => {
  const method = String(value ?? '') as DeskMethod;
  if (!DESK_METHODS.includes(method)) throw new InvalidAccommodation('Choose how it was paid.');
  return method;
};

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
    const method = methodFrom(input.method);

    const amount = Math.trunc(Number(input.amountTHB));
    if (!Number.isFinite(amount) || amount < 1) {
      throw new InvalidAccommodation('Enter the amount received in baht.');
    }
    const before = paymentSummaryOf(db, reservationId, booking.total_thb);
    if (booking.total_thb !== null && amount > before.dueTHB) {
      throw new InvalidAccommodation(
        `Only ${before.dueTHB} THB is outstanding on this booking. Change the price if ${amount} is right.`,
      );
    }

    const id = randomUUID();
    const kind = booking.total_thb !== null && amount < before.dueTHB ? 'deposit' : 'balance';
    db.prepare(`INSERT INTO accommodation_payments
      (id,reservation_id,method,amount_thb,status,reference,demo,kind,note,created_at,paid_at)
      VALUES (?,?,?,?,'paid',?,0,?,?,?,?)`).run(
      id, reservationId, method, amount, slip('DESK', id), kind, String(input.note ?? '').trim().slice(0, 400),
      now.toISOString(), now.toISOString(),
    );
    return paymentSummaryOf(db, reservationId, booking.total_thb);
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
    const before = paymentSummaryOf(db, reservationId, booking.total_thb);

    const amount = Math.trunc(Number(input.amountTHB));
    if (!Number.isFinite(amount) || amount < 1) throw new InvalidAccommodation('Enter the amount to refund.');
    if (amount > before.paidTHB) {
      throw new InvalidAccommodation(
        `Only ${before.paidTHB} THB has been collected on this booking.`,
      );
    }

    const whole = paymentEntries(db, reservationId).find(
      (entry) => !entry.demo && entry.status === 'paid' && entry.kind !== 'refund' && entry.amountTHB === amount,
    );
    const at = now.toISOString();
    if (whole) {
      db.prepare("UPDATE accommodation_payments SET status='refunded',paid_at=NULL,refunded_at=?,note=? WHERE id=?")
        .run(at, String(input.note ?? '').trim().slice(0, 400), whole.id);
      return paymentSummaryOf(db, reservationId, booking.total_thb);
    }

    const id = randomUUID();
    db.prepare(`INSERT INTO accommodation_payments
      (id,reservation_id,method,amount_thb,status,reference,demo,kind,note,created_at,paid_at)
      VALUES (?,?,?,?,'paid',?,0,'refund',?,?,?)`).run(
      id, reservationId, methodFrom(input.method ?? 'cash_on_arrival'), amount, slip('RFND', id),
      String(input.note ?? '').trim().slice(0, 400), at, at,
    );
    return paymentSummaryOf(db, reservationId, booking.total_thb);
  });
}
