/**
 * One published hotel with three rooms that takes bookings, for tests.
 *
 * Nothing the server runs imports this. It exists so the tests about holds,
 * money and opening for sale argue about the same small property instead of
 * each building its own.
 */

import type { DB } from './db.ts';
import { openTestDb } from './db-node.ts';
import {
  addRatePlan, addRoomType, createProperty, createReservation, publishProperty, savePolicies,
  setRateAndAvailability, updateFacilities, updateLocation, type AccommodationReservation,
} from './accommodation-service.ts';
import {
  holdStay, settlePayment, startPayment, type BookingView, type PaymentMethod,
} from './accommodation-booking.ts';
import { BOOKING_PROMISES, startTakingBookings } from './accommodation-opening.ts';

/** 3 December 2026, 10:00 on the island. */
export const FIXTURE_NOW = new Date('2026-12-03T03:00:00.000Z');
export const FIXTURE_POLICY = 'Free until 3 days before arrival, then one night.';

type HoldRequest = Parameters<typeof holdStay>[2];

export interface HotelFixture {
  db: DB;
  operatorId: string;
  propertyId: string;
  roomId: string;
  rateId: string;
  /** A stay of two nights for two, 10 to 12 December, unless told otherwise. */
  stay: (overrides?: Record<string, unknown>) => HoldRequest;
  /** The whole flow a traveller walks, from the hold to the booking. */
  book: (userId: string, overrides?: Record<string, unknown>, method?: PaymentMethod, now?: Date) => BookingView;
  /** A booking written at the desk, optionally with a price on it. */
  deskBooking: (overrides?: Record<string, unknown>, totalTHB?: number) => AccommodationReservation;
}

const buildProperty = (db: DB, operatorId: string): string => {
  const { id } = createProperty(db, operatorId, {
    nameTh: 'สีชังซีวิว', nameEn: 'Sichang Seaview', propertyType: 'resort',
    descriptionTh: 'รีสอร์ตริมทะเล', descriptionEn: 'A seaside resort.',
  }, FIXTURE_NOW);
  updateLocation(db, operatorId, id, {
    country: 'Thailand', province: 'Chonburi', district: 'Ko Sichang', subdistrict: 'Tha Thewawong',
    addressLine: '1 Seaside Road', postalCode: '20120', lat: 13.159, lng: 100.805,
    phone: '0812345678', email: 'stay@example.com',
  }, FIXTURE_NOW);
  updateFacilities(db, operatorId, id, {
    checkInFrom: '14:00', checkInUntil: '23:00', checkOutUntil: '12:00', staffLanguages: 'ไทย',
    photoUrl: 'https://example.com/p.webp', photoCategory: 'exterior', photoAlt: 'Outside',
  }, FIXTURE_NOW);
  savePolicies(db, operatorId, id, {
    cancellation: FIXTURE_POLICY, payment: 'Pay at the property.', children: 'Free under 6.',
    extraBed: 'THB 500.', pets: 'None.', smoking: 'None.', deposit: 'THB 1,000.',
  }, FIXTURE_NOW);
  return id;
};

export const addFixtureRoom = (
  db: DB, operatorId: string, propertyId: string, overrides: Record<string, unknown> = {},
): string => addRoomType(db, operatorId, propertyId, {
  name: 'Deluxe', internalName: 'DLX', externalCode: 'D1', totalRooms: 3,
  minRateTHB: 1500, maxRateTHB: 3500, maxAdults: 2, maxChildren: 1, freeChildren: 1,
  maxExtraBeds: 1, sizeSqm: 30, bathrooms: 1, bedType: 'King', bedCount: 1, viewName: 'Sea',
  photoUrl: 'https://example.com/r.webp', photoCategory: 'wide', photoAlt: 'Room', ...overrides,
}, FIXTURE_NOW);

/** What a desk does when it is ready: promise the three things, and open. */
export const openFixtureBookings = (db: DB, operatorId: string, propertyId: string): void =>
  startTakingBookings(db, operatorId, propertyId,
    Object.fromEntries(BOOKING_PROMISES.map((promise) => [promise, '1'])), FIXTURE_NOW);

export function hotelFixture(): HotelFixture {
  const db = openTestDb();
  const operatorId = 'op-stay';
  db.prepare("INSERT INTO hosts (id,name,type) VALUES (?,'Sichang Stay','operator')").run(operatorId);
  const propertyId = buildProperty(db, operatorId);
  const roomId = addFixtureRoom(db, operatorId, propertyId);
  const rateId = addRatePlan(db, operatorId, propertyId, {
    roomTypeId: roomId, name: 'Breakfast', breakfastIncluded: '1', includedGuests: 2,
    cancellationPolicy: FIXTURE_POLICY, paymentPolicy: 'Pay at the property.',
    minAdvanceDays: 0, maxAdvanceDays: 365, minNights: 1, maxNights: 14,
  }, FIXTURE_NOW);
  setRateAndAvailability(db, operatorId, propertyId, {
    roomTypeId: roomId, ratePlanId: rateId, startDate: '2026-12-03', endDate: '2026-12-31',
    roomsForSale: 3, priceTHB: 1800, minStay: 1, maxStay: 14,
  });
  publishProperty(db, operatorId, propertyId, FIXTURE_NOW);
  openFixtureBookings(db, operatorId, propertyId);

  const stay: HotelFixture['stay'] = (overrides = {}) => ({
    roomTypeId: roomId, ratePlanId: rateId, checkIn: '2026-12-10', checkOut: '2026-12-12',
    rooms: 1, adults: 2, children: 0, guestName: 'Pim Srisai', guestPhone: '0899998888',
    ...overrides,
  }) as HoldRequest;

  return {
    db, operatorId, propertyId, roomId, rateId, stay,
    book: (userId, overrides = {}, method = 'promptpay', now = FIXTURE_NOW) => {
      const hold = holdStay(db, userId, stay(overrides), now);
      return settlePayment(db, userId, startPayment(db, userId, hold.id, method, now).id, 'paid', now);
    },
    deskBooking: (overrides = {}, totalTHB) => {
      const made = createReservation(db, operatorId, propertyId, {
        roomTypeId: roomId, guestName: 'Anan Kiat', guestPhone: '0811112222',
        checkInDate: '2026-12-10', checkOutDate: '2026-12-12', rooms: 1, adults: 2, children: 0,
        ...overrides,
      }, FIXTURE_NOW);
      if (totalTHB !== undefined) {
        db.prepare('UPDATE accommodation_reservations SET total_thb=? WHERE id=?').run(totalTHB, made.id);
      }
      return made;
    },
  };
}
