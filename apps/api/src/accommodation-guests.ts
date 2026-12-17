/**
 * The people who have stayed, gathered from the bookings they left behind.
 *
 * NOT A NEW TABLE, DELIBERATELY. A guest record that is written separately
 * from the booking is a guest record that drifts from it: the desk corrects a
 * misspelt name on the reservation and the guest list keeps the old one, and
 * within a season there are two Khun Somchais and nobody knows which is real.
 * The bookings already hold every fact a small property needs about a guest -
 * name, phone, email, what they stayed in, what they paid - so this reads
 * them rather than copying them.
 *
 * What that costs is the matching: two bookings are the same person when they
 * share a phone number, and failing that an email, and failing that a name.
 * A phone number is what a Thai guesthouse actually has and actually reuses,
 * which is why it is tried first.
 *
 * What it buys is that a property with four hundred bookings has a guest list
 * the moment this ships, with no migration and nothing to keep in step.
 */

import { ERASED_GUEST } from './accommodation-erasure.ts';
import { rows, type DB } from './db.ts';
import { InvalidAccommodation } from './accommodation-service.ts';
import { paymentStatesFor } from './accommodation-ledger.ts';

export interface GuestStay {
  reservationId: string;
  reference: string;
  roomTypeName: string;
  roomNumber: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  status: string;
  totalTHB: number | null;
  paidTHB: number;
}

export interface GuestRecord {
  /** Phone, else email, else the lowercased name. Stable enough to link on. */
  key: string;
  name: string;
  phone: string;
  email: string;
  stays: number;
  nights: number;
  /** Only what has actually been collected. A quoted price is not a spend. */
  spentTHB: number;
  firstStay: string;
  lastStay: string;
  /** Somebody who has stayed more than once and is worth recognising. */
  returning: boolean;
  history: GuestStay[];
}

interface GuestRow {
  id: string; reference: string; guest_name: string; guest_phone: string; guest_email: string;
  room_number: string; room_type_name: string; check_in_date: string; check_out_date: string;
  status: string; total_thb: number | null;
}

const nightsBetween = (from: string, to: string): number =>
  Math.max(0, Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000));

const keyOf = (record: GuestRow): string => {
  const phone = record.guest_phone.replace(/[^0-9+]/g, '');
  if (phone.length >= 6) return `phone:${phone}`;
  const email = record.guest_email.trim().toLowerCase();
  if (email.includes('@')) return `email:${email}`;
  return `name:${record.guest_name.trim().toLowerCase()}`;
};

const ownedProperty = (db: DB, operatorId: string, propertyId: string): void => {
  const found = rows(db.prepare('SELECT 1 FROM accommodation_properties WHERE id=? AND operator_id=?')
    .all(propertyId, operatorId));
  if (!found.length) throw new InvalidAccommodation('Property not found.');
};

/**
 * Everybody who has ever booked, most recent stay first.
 *
 * Cancellations are included in the history but not counted as a stay: the
 * person is real and the desk may well want their number, but they did not
 * sleep here and saying they did would make every occupancy figure built on
 * this wrong.
 *
 * Somebody who deleted their account is left out. Their stays still count in
 * the calendar and the report; what is gone is the person, and several of
 * them under one placeholder would read as one very loyal guest.
 */
export function guestBook(
  db: DB, operatorId: string, propertyId: string, search = '', limit = 200,
): GuestRecord[] {
  ownedProperty(db, operatorId, propertyId);
  const records = rows<GuestRow>(db.prepare(`SELECT r.id,r.reference,r.guest_name,r.guest_phone,
      r.guest_email,r.room_number,rt.name room_type_name,r.check_in_date,r.check_out_date,
      r.status,r.total_thb
    FROM accommodation_reservations r
    JOIN accommodation_room_types rt ON rt.id=r.room_type_id
    WHERE r.property_id=? AND NOT (r.user_id IS NULL AND r.source<>'manual' AND r.guest_name=?)
    ORDER BY r.check_in_date DESC`).all(propertyId, ERASED_GUEST));

  const money = paymentStatesFor(db, records.map((record) => record.id));
  const people = new Map<string, GuestRecord>();

  for (const record of records) {
    const key = keyOf(record);
    const stayed = record.status !== 'cancelled';
    const paid = money.get(record.id)?.paidTHB ?? 0;
    const nights = nightsBetween(record.check_in_date, record.check_out_date);
    const entry = people.get(key) ?? {
      key,
      name: record.guest_name,
      phone: record.guest_phone,
      email: record.guest_email,
      stays: 0,
      nights: 0,
      spentTHB: 0,
      firstStay: record.check_in_date,
      lastStay: record.check_in_date,
      returning: false,
      history: [],
    };
    /* The newest booking's spelling wins: it is the one somebody checked most recently. */
    if (!entry.history.length) {
      entry.name = record.guest_name;
      entry.phone = record.guest_phone;
      entry.email = record.guest_email;
    } else {
      entry.phone ||= record.guest_phone;
      entry.email ||= record.guest_email;
    }
    entry.history.push({
      reservationId: record.id,
      reference: record.reference,
      roomTypeName: record.room_type_name,
      roomNumber: record.room_number,
      checkInDate: record.check_in_date,
      checkOutDate: record.check_out_date,
      nights,
      status: record.status,
      totalTHB: record.total_thb,
      paidTHB: paid,
    });
    if (stayed) {
      entry.stays += 1;
      entry.nights += nights;
      entry.spentTHB += paid;
    }
    if (record.check_in_date < entry.firstStay) entry.firstStay = record.check_in_date;
    if (record.check_in_date > entry.lastStay) entry.lastStay = record.check_in_date;
    entry.returning = entry.stays > 1;
    people.set(key, entry);
  }

  const wanted = search.trim().toLowerCase();
  const found = [...people.values()].filter((person) => !wanted
    || person.name.toLowerCase().includes(wanted)
    || person.phone.toLowerCase().includes(wanted)
    || person.email.toLowerCase().includes(wanted)
    || person.history.some((stay) => stay.reference.toLowerCase().includes(wanted)));

  return found
    .sort((a, b) => b.lastStay.localeCompare(a.lastStay))
    .slice(0, Math.min(1000, Math.max(1, Math.trunc(limit) || 200)));
}

/** One guest, by the key `guestBook` gave them. */
export function guestByKey(
  db: DB, operatorId: string, propertyId: string, key: string,
): GuestRecord | null {
  return guestBook(db, operatorId, propertyId, '', 1000).find((person) => person.key === key) ?? null;
}
