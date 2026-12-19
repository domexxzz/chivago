import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { ticketQrText } from '@chivago/core';
import { openTestDb, type DB } from './db-node.ts';
import {
  BoatDeskRefused, boatBookings, boatDesk, boatsWaiting, confirmBooking, decideBoat, saveBoat,
} from './boat-desk-service.ts';
import { cancelHold, crossingsForArea, holdSeats, holdsFor } from './boat-service.ts';

/**
 * A boat registering itself, the team checking it, and its seller confirming
 * who paid. The money never passes through the app, so the one thing that
 * matters is that only the right seller can say a booking was paid - and that
 * a boat nobody checked never reaches a traveller with a PromptPay code.
 */

let db: DB;
const NOW = new Date('2026-12-20T01:00:00.000Z'); // 08:00 on the island
const TODAY = '2026-12-20';

function account(id: string, type: 'operator' | 'traveller', businessName = 'เรือสีชังทัวร์') {
  db.prepare('INSERT INTO users (id, display_name, locale, created_at) VALUES (?,?,?,?)')
    .run(id, type === 'traveller' ? `คุณ ${id}` : businessName, 'th', NOW.toISOString());
  db.prepare(`INSERT INTO user_accounts
    (id, email, phone, password_hash, account_type, business_name, business_type, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(
    id, null, `08${id.slice(-8).padStart(8, '0')}`, 'hash', type,
    type === 'operator' ? businessName : null, type === 'operator' ? 'transport' : null,
    NOW.toISOString(), NOW.toISOString(),
  );
  return id;
}

const FORM = {
  name: 'เรือสีชังทัวร์', fromPierId: 'pier-ko-loy', toPierId: 'pier-tha-lang',
  timesOut: '10:00, 14:00', timesBack: '12:00', seats: 30, fareThb: 60, promptPay: '0812345678',
  contact: 'LINE @sichangboat',
};

/** An operator whose boat is registered and checked, and a traveller. */
function checkedBoat(owner = 'u-boat') {
  account(owner, 'operator');
  const boat = saveBoat(db, owner, FORM, NOW);
  decideBoat(db, boat.id, 'verify', null, NOW, boat.updatedAt);
  return { owner, boat, out: `boat-${boat.id}-out`, back: `boat-${boat.id}-back` };
}

beforeEach(() => { db = openTestDb(); });

describe('registering a boat', () => {
  test('an operator registers their boat, and it waits for the team', () => {
    account('u-boat', 'operator');
    assert.equal(boatDesk(db, 'u-boat').boat, null);
    assert.equal(boatDesk(db, 'u-boat').suggestedName, 'เรือสีชังทัวร์', 'the name from sign-up, so it is not typed twice');

    const boat = saveBoat(db, 'u-boat', FORM, NOW);
    assert.equal(boat.status, 'pending');
    assert.deepEqual(boat.timesOut, ['10:00', '14:00']);
    assert.equal(boatDesk(db, 'u-boat').boat?.id, boat.id);
  });

  test('A TRAVELLER CANNOT REGISTER A BOAT', () => {
    account('u-trav', 'traveller');
    assert.throws(() => saveBoat(db, 'u-trav', FORM, NOW), (err: unknown) =>
      err instanceof BoatDeskRefused && err.code === 'NOT_AN_OPERATOR' && err.status === 403);
  });

  test('a bad form names every problem', () => {
    account('u-boat', 'operator');
    assert.throws(() => saveBoat(db, 'u-boat', { ...FORM, seats: 0, promptPay: '123' }, NOW), (err: unknown) =>
      err instanceof BoatDeskRefused && err.code === 'INVALID_BOAT'
        && JSON.stringify(err.problems) === JSON.stringify(['seats', 'promptpay']));
  });

  test('saving again edits the same boat, not a second one', () => {
    account('u-boat', 'operator');
    const first = saveBoat(db, 'u-boat', FORM, NOW);
    const second = saveBoat(db, 'u-boat', { ...FORM, seats: 40 }, NOW);
    assert.equal(second.id, first.id);
    assert.equal(second.seats, 40);
    assert.equal((db.prepare('SELECT COUNT(*) n FROM boats').get() as { n: number }).n, 1);
  });

  /*
    The PromptPay id is where a traveller's money goes. If it could change
    after the team checked the boat, checking it would mean nothing.
  */
  test('CHANGING WHERE THE MONEY GOES, OR THE NAME, SENDS THE BOAT BACK TO BE CHECKED', () => {
    const { owner } = checkedBoat();
    assert.equal(saveBoat(db, owner, { ...FORM, seats: 45, fareThb: 70, timesOut: '09:00' }, NOW).status, 'verified',
      'seats, fare and times are the boat\'s own word and need no new check');
    assert.equal(saveBoat(db, owner, { ...FORM, promptPay: '0899999999' }, NOW).status, 'pending');
  });

  test('A CHANGED CONTACT IS CHECKED AGAIN TOO: TRAVELLERS ARE SENT TO IT', () => {
    const { owner } = checkedBoat();
    assert.equal(saveBoat(db, owner, { ...FORM, contact: 'LINE @someone-else' }, NOW).status, 'pending');
  });

  /*
    The team reads the list, then verifies. If the owner saved a new
    PromptPay number in between, "verify" would approve a number nobody saw.
  */
  test('THE TEAM CAN ONLY VERIFY THE VERSION IT LOOKED AT', () => {
    account('u-boat', 'operator');
    const seen = saveBoat(db, 'u-boat', FORM, NOW);
    const later = new Date(NOW.getTime() + 60_000);
    saveBoat(db, 'u-boat', { ...FORM, promptPay: '0899999999' }, later);
    assert.throws(() => decideBoat(db, seen.id, 'verify', null, later, seen.updatedAt), (err: unknown) =>
      err instanceof BoatDeskRefused && err.code === 'BOAT_CHANGED' && err.status === 409);
    assert.throws(() => decideBoat(db, seen.id, 'verify', null, later, null), (err: unknown) =>
      err instanceof BoatDeskRefused && err.code === 'BOAT_CHANGED');
    assert.equal(boatDesk(db, 'u-boat').boat?.status, 'pending');
  });

  test('only a boat waiting for the team can be verified', () => {
    account('u-boat', 'operator');
    const boat = saveBoat(db, 'u-boat', FORM, NOW);
    const refused = decideBoat(db, boat.id, 'refuse', 'ไม่พบเรือ', NOW);
    assert.throws(() => decideBoat(db, boat.id, 'verify', null, NOW, refused.updatedAt), (err: unknown) =>
      err instanceof BoatDeskRefused && err.code === 'BOAT_CHANGED');
  });

  test('a refused boat is told why, and saving again asks again', () => {
    account('u-boat', 'operator');
    const boat = saveBoat(db, 'u-boat', FORM, NOW);
    decideBoat(db, boat.id, 'refuse', 'ไม่พบเรือที่ท่าเกาะลอย', NOW);
    assert.equal(boatDesk(db, 'u-boat').boat?.refusedBecause, 'ไม่พบเรือที่ท่าเกาะลอย');
    assert.equal(saveBoat(db, 'u-boat', FORM, NOW).status, 'pending');
  });

  test('the team sees the boats waiting for a check', () => {
    account('u-boat', 'operator');
    const boat = saveBoat(db, 'u-boat', FORM, NOW);
    assert.deepEqual(boatsWaiting(db).map((b) => b.id), [boat.id]);
    decideBoat(db, boat.id, 'verify', null, NOW, boat.updatedAt);
    assert.deepEqual(boatsWaiting(db), []);
  });
});

describe('a registered boat on the traveller\'s boat page', () => {
  test('A BOAT NOBODY CHECKED IS NOT ON THE PAGE', () => {
    account('u-boat', 'operator');
    saveBoat(db, 'u-boat', FORM, NOW);
    assert.equal(crossingsForArea(db, 'koh-sichang', NOW).filter((x) => x.boat).length, 0);
  });

  test('a checked boat is, with its seats counted and both ways to pay', () => {
    const { out } = checkedBoat();
    const today = crossingsForArea(db, 'koh-sichang', NOW).find((x) => x.crossing.id === out);
    assert.ok(today);
    assert.equal(today.bookability, 'reservable');
    assert.equal(today.seatsLeft, 30);
    assert.deepEqual(today.boat?.pays, ['cash', 'promptpay']);
    assert.match(today.says.holding.th, /พร้อมเพย์/);
  });

  test('the surveyed ferry is still there, paid at the pier as before', () => {
    checkedBoat();
    const ferry = crossingsForArea(db, 'koh-sichang', NOW).find((x) => x.crossing.id === 'xing-ko-loy-to-sichang');
    assert.equal(ferry?.boat, null);
  });

  test('booking says how the traveller will pay, what it costs, and gives a ticket', () => {
    const { out } = checkedBoat();
    account('u-trav', 'traveller');
    const result = holdSeats(db, { userId: 'u-trav', crossingId: out, departDate: TODAY, departTime: '10:00', seats: 2, pay: 'promptpay', now: NOW });
    assert.equal(result.because, null);
    assert.equal(result.hold?.pay, 'promptpay');
    assert.equal(result.hold?.amountThb, 120);
    assert.match(result.hold?.ticket ?? '', /^[A-Z0-9]{6}$/);
    assert.equal(result.hold?.boat?.promptPay, '0812345678');
    assert.equal(holdsFor(db, 'u-trav')[0].ticket, result.hold?.ticket);
  });

  test('a way to pay the boat does not take is refused', () => {
    const { owner, out } = checkedBoat();
    saveBoat(db, owner, { ...FORM, promptPay: '', seats: 30 }, NOW);
    const again = boatDesk(db, owner).boat!;
    decideBoat(db, again.id, 'verify', null, NOW, again.updatedAt);
    account('u-trav', 'traveller');
    const result = holdSeats(db, { userId: 'u-trav', crossingId: out, departDate: TODAY, departTime: '10:00', seats: 1, pay: 'promptpay', now: NOW });
    assert.equal(result.because, 'bad-pay');
  });

  test('a full boat refuses the next seat, because the boat counted them', () => {
    const { out } = checkedBoat();
    account('u-a', 'traveller');
    account('u-b', 'traveller');
    assert.equal(holdSeats(db, { userId: 'u-a', crossingId: out, departDate: TODAY, departTime: '10:00', seats: 12, now: NOW }).because, null);
    assert.equal(holdSeats(db, { userId: 'u-b', crossingId: out, departDate: TODAY, departTime: '10:00', seats: 12, now: NOW }).because, null);
    account('u-c', 'traveller');
    assert.equal(holdSeats(db, { userId: 'u-c', crossingId: out, departDate: TODAY, departTime: '10:00', seats: 7, now: NOW }).because, 'full');
  });

  test('IF THE BOAT GOES BACK TO BE CHECKED, ITS PROMPTPAY IS NO LONGER SHOWN', () => {
    const { owner, out } = checkedBoat();
    account('u-trav', 'traveller');
    holdSeats(db, { userId: 'u-trav', crossingId: out, departDate: TODAY, departTime: '10:00', seats: 1, pay: 'promptpay', now: NOW });
    saveBoat(db, owner, { ...FORM, promptPay: '0899999999' }, NOW);
    assert.equal(holdsFor(db, 'u-trav')[0].boat?.promptPay, null, 'an unchecked number never reaches a traveller');
  });
});

describe('the seller confirms', () => {
  function booked() {
    const boat = checkedBoat();
    account('u-trav', 'traveller');
    const { hold } = holdSeats(db, { userId: 'u-trav', crossingId: boat.out, departDate: TODAY, departTime: '10:00', seats: 2, pay: 'cash', now: NOW });
    return { ...boat, hold: hold! };
  }

  test('the seller sees today\'s bookings with the name, seats and what is owed', () => {
    const { owner, hold } = booked();
    const { bookings, date } = boatBookings(db, owner, undefined, NOW);
    assert.equal(date, TODAY);
    assert.equal(bookings.length, 1);
    assert.equal(bookings[0].holdId, hold.id);
    assert.equal(bookings[0].guestName, 'คุณ u-trav');
    assert.equal(bookings[0].amountThb, 120);
    assert.equal(bookings[0].confirmedAt, null);
  });

  test('ONE TAP CONFIRMS, AND THE TRAVELLER SEES IT', () => {
    const { owner, hold } = booked();
    const result = confirmBooking(db, owner, { holdId: hold.id, method: 'cash' }, NOW);
    assert.equal(result.alreadyConfirmed, false);
    assert.ok(result.booking.confirmedAt);
    assert.ok(holdsFor(db, 'u-trav')[0].confirmedAt);
  });

  test('scanning the ticket confirms the same booking', () => {
    const { owner, hold } = booked();
    const result = confirmBooking(db, owner, { ticket: ticketQrText(hold.ticket!) }, NOW);
    assert.equal(result.booking.holdId, hold.id);
    assert.equal(result.booking.pay, 'cash', 'with no method given, the one the traveller chose');
  });

  test('a traveller who paid another way at the pier is recorded as that', () => {
    const { owner, hold } = booked();
    assert.equal(confirmBooking(db, owner, { holdId: hold.id, method: 'promptpay' }, NOW).booking.pay, 'promptpay');
  });

  test('a second scan says it was already confirmed, not an error', () => {
    const { owner, hold } = booked();
    confirmBooking(db, owner, { holdId: hold.id }, NOW);
    assert.equal(confirmBooking(db, owner, { ticket: hold.ticket! }, NOW).alreadyConfirmed, true);
  });

  /*
    The whole of the seller's power is this one word, "paid". Another boat
    saying it - or a traveller saying it for themselves - would make the word
    worthless.
  */
  test('ANOTHER BOAT\'S SELLER CANNOT CONFIRM IT, AND IS NOT TOLD IT EXISTS', () => {
    const { hold } = booked();
    account('u-other', 'operator', 'เรืออื่น');
    saveBoat(db, 'u-other', { ...FORM, name: 'เรืออื่น' }, NOW);
    for (const by of [{ holdId: hold.id }, { ticket: hold.ticket! }]) {
      assert.throws(() => confirmBooking(db, 'u-other', by, NOW), (err: unknown) =>
        err instanceof BoatDeskRefused && err.code === 'NOT_FOUND' && err.status === 404);
    }
    assert.throws(() => confirmBooking(db, 'u-trav', { holdId: hold.id }, NOW), (err: unknown) =>
      err instanceof BoatDeskRefused && err.code === 'NOT_AN_OPERATOR');
  });

  test('a cancelled booking cannot be confirmed', () => {
    const { owner, hold } = booked();
    cancelHold(db, { userId: 'u-trav', holdId: hold.id, now: NOW });
    assert.throws(() => confirmBooking(db, owner, { holdId: hold.id }, NOW), (err: unknown) =>
      err instanceof BoatDeskRefused && err.code === 'BOOKING_CANCELLED');
  });

  test('A CONFIRMED BOOKING CANNOT BE CANCELLED FROM THE TRAVELLER\'S PHONE', () => {
    const { owner, hold } = booked();
    confirmBooking(db, owner, { holdId: hold.id }, NOW);
    assert.equal(cancelHold(db, { userId: 'u-trav', holdId: hold.id, now: NOW }).because, 'already-confirmed',
      'once the seller has the money, giving it back is a conversation at the pier');
  });

  test('something scanned that is not a ticket says so', () => {
    const { owner } = booked();
    assert.throws(() => confirmBooking(db, owner, { ticket: 'https://example.com' }, NOW), (err: unknown) =>
      err instanceof BoatDeskRefused && err.code === 'NOT_A_TICKET');
  });

  test('another day\'s list is asked for by date', () => {
    const { owner, out } = checkedBoat('u-boat2');
    account('u-t2', 'traveller');
    holdSeats(db, { userId: 'u-t2', crossingId: out, departDate: '2026-12-21', departTime: '14:00', seats: 1, now: NOW });
    assert.equal(boatBookings(db, owner, '2026-12-21', NOW).bookings.length, 1);
    assert.equal(boatBookings(db, owner, undefined, NOW).bookings.length, 0);
    assert.throws(() => boatBookings(db, owner, 'tomorrow', NOW), (err: unknown) =>
      err instanceof BoatDeskRefused && err.code === 'BAD_REQUEST');
  });
});
