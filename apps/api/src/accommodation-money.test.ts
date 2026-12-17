/**
 * Pretend money must not look like money.
 *
 * The app's online payments are a demonstration. The first version counted
 * them as collected: the desk showed "paid" for a guest who had paid nobody,
 * and the month's report added the figures up.
 */

import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { hotelFixture, type HotelFixture } from './accommodation-fixture.ts';
import { deskDay } from './accommodation-desk.ts';
import { guestBook } from './accommodation-guests.ts';
import { paymentSummary, recordPayment, refundPayment } from './accommodation-payments.ts';
import { periodReport } from './accommodation-reports.ts';
import { InvalidAccommodation } from './accommodation-service.ts';
import type { DB } from './db.ts';

let hotel: HotelFixture;
beforeEach(() => { hotel = hotelFixture(); });

const december = (db: DB = hotel.db) =>
  periodReport(db, hotel.operatorId, hotel.propertyId, '2026-12-01', '2027-01-01');
const pay = (reservationId: string, amountTHB: number) =>
  recordPayment(hotel.db, hotel.operatorId, reservationId, { method: 'cash_on_arrival', amountTHB });

describe('a demo payment', () => {
  test('leaves the booking unpaid at the desk, and says there was a demo', () => {
    hotel.book('ana');
    const arrival = deskDay(hotel.db, hotel.operatorId, hotel.propertyId, '2026-12-10').arrivals[0]!;
    assert.equal(arrival.paymentState, 'unpaid');
    assert.equal(arrival.paidTHB, 0);
    assert.equal(arrival.demoTHB, 3600);
  });

  test('is not in the report or in what a guest has spent', () => {
    hotel.book('ana');
    const report = december();
    assert.equal(report.collectedTHB, 0);
    assert.equal(report.revenueTHB, 3600, 'the stay is still worth what it is worth');
    assert.equal(report.outstandingTHB, 3600);
    assert.equal(guestBook(hotel.db, hotel.operatorId, hotel.propertyId)[0]!.spentTHB, 0);
  });

  test('does not stop the desk taking the real money', () => {
    const { reservationId } = hotel.book('ana');
    pay(reservationId, 3600);
    const summary = paymentSummary(hotel.db, hotel.operatorId, reservationId);
    assert.equal(summary.state, 'paid');
    assert.equal(summary.paidTHB, 3600);
    assert.equal(summary.demoTHB, 3600);
  });

  test('cannot be refunded, because there is nothing to give back', () => {
    const { reservationId } = hotel.book('ana');
    assert.throws(
      () => refundPayment(hotel.db, hotel.operatorId, reservationId, { amountTHB: 100 }),
      InvalidAccommodation,
    );
  });
});

describe('the figures', () => {
  test('two rooms earn the price of the booking once', () => {
    hotel.deskBooking({ rooms: 2, adults: 4 }, 7200);
    const report = december();
    assert.equal(report.roomNightsSold, 4);
    assert.equal(report.revenueTHB, 7200);
  });

  test('a booking with no price still shows the money it brought in', () => {
    pay(hotel.deskBooking().id, 900);
    assert.equal(december().collectedTHB, 900);
  });

  test('one guest who paid too much does not hide what another owes', () => {
    const settled = hotel.deskBooking({}, 1000);
    hotel.deskBooking({ guestName: 'Nok' }, 2000);
    pay(settled.id, 1000);
    // The price came down after it was paid, which a desk can agree to.
    hotel.db.prepare('UPDATE accommodation_reservations SET total_thb=500 WHERE id=?').run(settled.id);
    assert.equal(december().outstandingTHB, 2000);
  });

  /*
    A Durable Object accepts at most 100 values in one query and node:sqlite
    accepts thousands, so a list that binds one value per booking passes every
    test here and fails on the day a hotel gets busy. So this counts them.
  */
  test('a hotel with more than a hundred bookings can still be read', () => {
    const insert = hotel.db.prepare(`INSERT INTO accommodation_reservations
      (id,property_id,room_type_id,reference,guest_name,guest_phone,room_number,check_in_date,check_out_date,
       adults,children,rooms,status,source,note,created_at,updated_at,total_thb)
      VALUES (?,?,?,?,?,'','','2026-12-10','2026-12-12',1,0,1,'confirmed','manual','','2026-12-01','2026-12-01',100)`);
    for (let n = 0; n < 130; n += 1) {
      insert.run(`r${n}`, hotel.propertyId, hotel.roomId, `CHV-T${String(n).padStart(5, '0')}`, `Guest ${n}`);
    }
    const bound: number[] = [];
    const counting: DB = new Proxy(hotel.db, {
      get: (target, key) => {
        if (key !== 'prepare') {
          const value = Reflect.get(target, key) as unknown;
          return typeof value === 'function' ? value.bind(target) : value;
        }
        return (sql: string) => {
          bound.push((sql.match(/\?/g) ?? []).length);
          return target.prepare(sql);
        };
      },
    });
    assert.equal(deskDay(counting, hotel.operatorId, hotel.propertyId, '2026-12-10').arrivals.length, 130);
    assert.equal(guestBook(counting, hotel.operatorId, hotel.propertyId).length, 130);
    assert.equal(december(counting).revenueTHB, 13_000);
    assert.ok(Math.max(...bound) <= 100, `a query bound ${Math.max(...bound)} values`);
  });
});
