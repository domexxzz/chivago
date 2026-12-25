import { strict as assert } from 'node:assert';
import { test, describe, beforeEach } from 'node:test';

import { BOAT_CROSSINGS, type BoatCrossing, type BoatSailing } from '@chivago/core';
import { openTestDb, type DB } from './db-node.ts';
import {
  SEATS_PER_HOLD_MAX, cancelHold, crossingsForArea, crossingsOnDay, holdSeats, holdsFor,
  seatsTaken,
} from './boat-service.ts';

/**
 * A seat on a boat, which is a promise somebody acts on by going to a pier.
 *
 * Two things have to hold or this ticket does harm rather than nothing:
 * nobody may hold a seat on a sailing no operator stated, and a seat nobody
 * counted must not be handed over as if it were counted. The second is the
 * case this island is actually in today.
 */

let db: DB;

const addUser = (id: string): void => {
  db.prepare('INSERT INTO users (id, display_name, locale, created_at) VALUES (?,?,?,?)')
    .run(id, id, 'en', new Date().toISOString());
};

const sailing = (over: Partial<BoatSailing> = {}): BoatSailing => ({
  at: '07:30', days: 'daily', saidBy: 'sign', readOn: '2026-12-19', note: null, ...over,
});

const crossing = (over: Partial<BoatCrossing> = {}): BoatCrossing => ({
  id: 'x-sichang', operatorId: 'op-1', fromPierId: 'pier-ko-loi', toPierId: 'pier-tha-lang',
  area: 'koh-sichang',
  departures: { kind: 'stated', sailings: [sailing(), sailing({ at: '16:00' })] },
  crossingMinutes: null, seats: null, fare: null, source: 'test',
  ...over,
});

const counted = (n: number, over: Partial<BoatCrossing> = {}): BoatCrossing =>
  crossing({ seats: { value: n, saidBy: 'operator', readOn: '2026-12-19', source: 'ticket seller' }, ...over });

/** Island noon on Saturday 19 Dec 2026. */
const noon = new Date('2026-12-19T05:00:00.000Z');
const TODAY = '2026-12-19';

const ask = (over: Record<string, unknown> = {}) => ({
  userId: 'rider-a', crossingId: 'x-sichang', departDate: TODAY, departTime: '16:00', seats: 2,
  now: noon, ...over,
}) as Parameters<typeof holdSeats>[1];

beforeEach(() => {
  db = openTestDb();
  addUser('rider-a');
  addUser('rider-b');
});

describe('the shipped catalogue serves one island and invents nothing for the rest', () => {
  test('Sichang has both directions; no other area grew a crossing', () => {
    assert.equal(BOAT_CROSSINGS.length, 2, 'the shipped catalogue changed shape');
    assert.equal(crossingsForArea(db, 'koh-sichang', noon).length, 2,
      'the island lost a direction');
    for (const area of ['samui', 'rmutt'] as const) {
      assert.deepEqual(crossingsForArea(db, area, noon), [], `${area} grew a crossing from nowhere`);
    }
  });

  /*
    The shipped times carry no capacity, so the service must keep passing
    requests rather than counting seats. This is the end-to-end form of the
    guard in `packages/core/src/boat.test.ts`.
  */
  test('the shipped crossings offer a request, never a counted seat', () => {
    for (const today of crossingsForArea(db, 'koh-sichang', noon)) {
      assert.equal(today.bookability, 'request-only', `${today.crossing.id} firmed up a request`);
      assert.equal(today.seatsLeft, null, `${today.crossing.id} put a number on uncounted seats`);
      assert.match(today.says.holding.en, /not a reserved seat/);
    }
  });

  test('a hold against a crossing nobody has surveyed is refused, with words', () => {
    const result = holdSeats(db, ask());
    assert.equal(result.because, 'unknown-crossing');
    assert.equal(result.hold, null);
    assert.match(result.says.en, /not one this app knows about/);
  });
});

describe('picking a seat on a boat whose layout is known', () => {
  const ferry = { crossingId: 'xing-ko-loy-to-sichang', departTime: '16:00' };
  const picked = () => crossingsForArea(db, 'koh-sichang', new Date('2026-12-19T08:30:00.000Z'))
    .find((x) => x.crossing.id === ferry.crossingId)!;

  test('the pick is kept, shown to the next traveller, and still only a request', () => {
    const { hold, says } = holdSeats(db, ask({ ...ferry, seatIds: ['L4C', 'L4D'] }));
    assert.deepEqual(hold?.seatIds, ['L4C', 'L4D']);
    assert.equal(hold?.wasCounted, false, 'a pick turned a request into a reservation');
    assert.match(says.en, /not a reserved seat/);
    assert.deepEqual(holdsFor(db, 'rider-a')[0]?.seatIds, ['L4C', 'L4D']);
    assert.equal(picked().next?.at, '16:00');
    assert.deepEqual(picked().seatsPicked, ['L4C', 'L4D']);
  });

  test('two travellers cannot be given the same seat, and a refusal stores nothing', () => {
    holdSeats(db, ask({ ...ferry, seatIds: ['L4C'] }));
    const second = holdSeats(db, ask({ ...ferry, userId: 'rider-b', seatIds: ['L4D', 'L4C'] }));
    assert.equal(second.because, 'seat-taken');
    assert.deepEqual(holdsFor(db, 'rider-b'), []);
  });

  test('the same seat is free on another sailing, another day and the way back', () => {
    holdSeats(db, ask({ ...ferry, seatIds: ['L4C'] }));
    for (const other of [
      { departTime: '17:00' }, { departDate: '2026-12-20' }, { crossingId: 'xing-sichang-to-ko-loy' },
    ]) {
      assert.equal(holdSeats(db, ask({ ...ferry, userId: 'rider-b', seatIds: ['L4C'], ...other })).because, null);
    }
  });

  test('giving the seats back frees the pick', () => {
    const { hold } = holdSeats(db, ask({ ...ferry, seatIds: ['U1A'] }));
    cancelHold(db, { userId: 'rider-a', holdId: hold!.id, now: noon });
    assert.equal(holdSeats(db, ask({ ...ferry, userId: 'rider-b', seatIds: ['U1A'] })).because, null);
  });

  test('seats that are not on the boat are refused, and no pick is still fine', () => {
    for (const seatIds of [['L14A'], ['L1A', 'L1A'], ['L1A', 'L1B', 'L1C'], 'L1A', { 0: 'L1A' }]) {
      assert.equal(holdSeats(db, ask({ ...ferry, seatIds })).because, 'bad-seats', JSON.stringify(seatIds));
    }
    assert.equal(holdSeats(db, ask({ seatIds: ['L1A'] }), [crossing()]).because, 'bad-seats');
    assert.deepEqual(holdSeats(db, ask(ferry)).hold?.seatIds, []);
  });
});

describe('what a screen is told about a crossing today', () => {
  test('the next stated sailing, who said it, and that payment is at the pier', () => {
    const [today] = crossingsForArea(db, 'koh-sichang', noon, [crossing()]);
    assert.equal(today!.next?.at, '16:00', 'it offered a sailing that has already gone');
    assert.equal(today!.bookability, 'request-only');
    assert.equal(today!.seatsLeft, null, 'it put a number on seats nobody counted');
    assert.match(today!.says.departures.en, /16:00/);
    assert.match(today!.says.departures.en, /the sign at the pier/);
    assert.match(today!.says.holding.en, /Pay at the pier/i);
  });

  test('a counted boat reports the seats that are left', () => {
    holdSeats(db, ask({ seats: 3 }), [counted(40)]);
    const [today] = crossingsForArea(db, 'koh-sichang', noon, [counted(40)]);
    assert.equal(today!.bookability, 'reservable');
    assert.equal(today!.seatsLeft, 37);
  });

  test('once the last stated sailing has gone it says so, and counts nothing', () => {
    const evening = new Date('2026-12-19T13:00:00.000Z'); // 20:00 island
    const [today] = crossingsForArea(db, 'koh-sichang', evening, [counted(40)]);
    assert.equal(today!.next, null);
    assert.equal(today!.seatsLeft, null, 'it reported seats on a boat that has gone');
    assert.match(today!.says.departures.en, /No more sailings stated for today/);
  });
});

describe('a hold only lands on a sailing somebody who runs it stated', () => {
  test('an unpublished timetable has nothing to hold', () => {
    const quiet = crossing({ departures: { kind: 'unpublished', asOf: TODAY, source: 'asked at the pier' } });
    const result = holdSeats(db, ask(), [quiet]);
    assert.equal(result.because, 'none-stated');
    assert.match(result.says.en, /nothing to hold/);
  });

  test('a time that is not one of the stated sailings is refused', () => {
    assert.equal(holdSeats(db, ask({ departTime: '09:15' }), [crossing()]).because, 'unknown-sailing');
  });

  test('a sailing that does not run that weekday is refused for that date', () => {
    const weekdaysOnly = crossing({
      departures: { kind: 'stated', sailings: [sailing({ at: '16:00', days: ['mon', 'tue', 'wed', 'thu', 'fri'] })] },
    });
    // 19 Dec 2026 is a Saturday on the island; 21 Dec is the Monday.
    assert.equal(holdSeats(db, ask(), [weekdaysOnly]).because, 'not-that-day');
    assert.equal(holdSeats(db, ask({ departDate: '2026-12-21' }), [weekdaysOnly]).because, null);
  });

  test('a date in the past is refused, by the island’s calendar', () => {
    assert.equal(holdSeats(db, ask({ departDate: '2026-12-18' }), [crossing()]).because, 'past');
    // Today still counts, even for a sailing later today.
    assert.equal(holdSeats(db, ask({ departDate: TODAY }), [crossing()]).because, null);
  });

  test('a date that is not a date is refused rather than coerced', () => {
    for (const bad of ['19-12-2026', '2026-12', 'tomorrow', '']) {
      assert.equal(holdSeats(db, ask({ departDate: bad }), [crossing()]).because, 'past', `${bad} got through`);
    }
    for (const bad of ['4pm', '16:0', '25:00', '']) {
      assert.equal(holdSeats(db, ask({ departTime: bad }), [crossing()]).because, 'past', `${bad} got through`);
    }
  });
});

describe('how many seats, and whether anybody counted them', () => {
  test('a party of none, half a person, or a coachload is refused', () => {
    for (const seats of [0, -1, 1.5, SEATS_PER_HOLD_MAX + 1]) {
      assert.equal(holdSeats(db, ask({ seats }), [crossing()]).because, 'bad-party', `${seats} got through`);
    }
    assert.equal(holdSeats(db, ask({ seats: SEATS_PER_HOLD_MAX }), [crossing()]).because, null);
  });

  test('a counted boat fills up and then refuses', () => {
    const boat = [counted(4)];
    assert.equal(holdSeats(db, ask({ userId: 'rider-a', seats: 3 }), boat).because, null);
    assert.equal(holdSeats(db, ask({ userId: 'rider-b', seats: 2 }), boat).because, 'full');
    assert.equal(holdSeats(db, ask({ userId: 'rider-b', seats: 1 }), boat).because, null);
    assert.equal(seatsTaken(db, 'x-sichang', TODAY, '16:00'), 4);
  });

  test('AN UNCOUNTED BOAT NEVER REFUSES, AND THE WORDS ADMIT IT', () => {
    /*
      The case this island is in. Nobody has published how many people these
      boats take, so this server cannot know when one is full - and the
      dishonest versions are both available: refuse at some invented number,
      or hand over a "reserved seat". It does neither. It passes the request
      on and says, in the same breath, that it is a request.
    */
    const boat = [crossing()]; // seats: null
    for (const userId of ['rider-a', 'rider-b']) {
      const result = holdSeats(db, ask({ userId, seats: SEATS_PER_HOLD_MAX }), boat);
      assert.equal(result.because, null);
      assert.equal(result.hold!.wasCounted, false, 'it recorded an uncounted seat as counted');
      assert.match(result.says.en, /a request, not a reserved seat/);
      assert.match(result.says.th, /ไม่ใช่ที่นั่งที่กันไว้แล้ว/);
    }
    assert.equal(seatsTaken(db, 'x-sichang', TODAY, '16:00'), 24);
  });

  test('a later survey does not turn yesterday’s request into a reservation', () => {
    // Taken while nobody had counted the boat...
    const taken = holdSeats(db, ask(), [crossing()]);
    assert.equal(taken.hold!.wasCounted, false);
    // ...and an operator states a capacity afterwards. The row must not move.
    const [mine] = holdsFor(db, 'rider-a');
    assert.equal(mine!.wasCounted, false, 'the row was rewritten by a survey that came later');
    assert.equal(crossingsForArea(db, 'koh-sichang', noon, [counted(40)])[0]!.bookability, 'reservable');
  });

  test('the same traveller cannot hold the same sailing twice', () => {
    const boat = [counted(40)];
    assert.equal(holdSeats(db, ask(), boat).because, null);
    assert.equal(holdSeats(db, ask(), boat).because, 'already-held');
    // A different sailing of the same crossing is a different question.
    assert.equal(holdSeats(db, ask({ departTime: '07:30', departDate: '2026-12-20' }), boat).because, null);
  });
});

describe('giving the seats back', () => {
  test('a cancellation frees the seats and keeps the row', () => {
    const boat = [counted(4)];
    const held = holdSeats(db, ask({ seats: 4 }), boat).hold!;
    assert.equal(seatsTaken(db, 'x-sichang', TODAY, '16:00'), 4);

    assert.deepEqual(cancelHold(db, { userId: 'rider-a', holdId: held.id, now: noon }), { cancelled: true, because: null });
    assert.equal(seatsTaken(db, 'x-sichang', TODAY, '16:00'), 0, 'the seats were not given back');

    const [row] = holdsFor(db, 'rider-a');
    assert.equal(row!.status, 'cancelled', 'the row was deleted rather than cancelled');
    assert.equal(row!.cancelledBy, 'traveller');
    assert.ok(row!.cancelledAt, 'a cancellation with no time on it');
  });

  test('and then the sailing can be held again', () => {
    const boat = [counted(4)];
    const held = holdSeats(db, ask({ seats: 4 }), boat).hold!;
    cancelHold(db, { userId: 'rider-a', holdId: held.id, now: noon });
    assert.equal(holdSeats(db, ask({ seats: 4 }), boat).because, null);
  });

  test('a cancellation cannot be taken back, and the database is what says so', () => {
    const held = holdSeats(db, ask(), [counted(40)]).hold!;
    cancelHold(db, { userId: 'rider-a', holdId: held.id, now: noon });
    assert.equal(cancelHold(db, { userId: 'rider-a', holdId: held.id, now: noon }).because, 'already-cancelled');
    // Not merely the service refusing: a hand-edited row is refused too.
    assert.throws(
      () => db.prepare('UPDATE seat_holds SET cancelled_at = ? WHERE id = ?').run(null, held.id),
      /cancellation cannot be taken back/,
    );
  });

  test('which sailing and how many seats are written once', () => {
    const held = holdSeats(db, ask(), [counted(40)]).hold!;
    for (const [column, value] of [['seats', 9], ['depart_time', '07:30'], ['was_counted', 0]] as const) {
      assert.throws(
        () => db.prepare(`UPDATE seat_holds SET ${column} = ? WHERE id = ?`).run(value, held.id),
        /written once/,
        `${column} was editable`,
      );
    }
  });

  test('somebody else’s hold is not found, rather than refused', () => {
    const held = holdSeats(db, ask({ userId: 'rider-a' }), [counted(40)]).hold!;
    assert.equal(cancelHold(db, { userId: 'rider-b', holdId: held.id, now: noon }).because, 'unknown-hold');
    assert.equal(seatsTaken(db, 'x-sichang', TODAY, '16:00'), 2, 'rider-b cancelled rider-a’s seats');
  });

  test('a hold that does not exist is not found', () => {
    assert.equal(cancelHold(db, { userId: 'rider-a', holdId: 'nope', now: noon }).because, 'unknown-hold');
  });
});

describe('a hold belongs to the person who made it', () => {
  test('each traveller sees only their own, newest first', () => {
    const boat = [counted(40)];
    holdSeats(db, ask({ userId: 'rider-a', departDate: TODAY }), boat);
    holdSeats(db, ask({ userId: 'rider-a', departDate: '2026-12-20', now: new Date('2026-12-19T05:01:00.000Z') }), boat);
    holdSeats(db, ask({ userId: 'rider-b' }), boat);

    const mine = holdsFor(db, 'rider-a');
    assert.equal(mine.length, 2);
    assert.equal(mine[0]!.departDate, '2026-12-20', 'not newest first');
    assert.equal(holdsFor(db, 'rider-b').length, 1);
  });

  test('deleting the account takes the holds with it', () => {
    // PDPA: `DELETE /profile` is one delete on `users` and leans on the key.
    holdSeats(db, ask(), [counted(40)]);
    db.prepare('DELETE FROM users WHERE id = ?').run('rider-a');
    assert.deepEqual(holdsFor(db, 'rider-a'), [], 'a hold outlived the account that made it');
  });
});

/**
 * A named day, which is what somebody booking ahead is actually asking about.
 *
 * `crossingsForArea` answers "what is the next boat". This answers "what
 * sails on the 15th", and the difference that matters is that seats are
 * counted PER SAILING. One figure for the crossing would print the 07:00's
 * remaining seats against the 16:00, which is how a traveller ends up at a
 * pier being told the boat they were shown as half empty is full.
 */
describe('what sails on one named day', () => {
  /** The Saturday after TODAY, so nothing is dropped for having sailed. */
  const LATER = '2026-12-26';

  test("EVERY SAILING THAT DAY, EARLIEST FIRST, WITH THE DAY'S OWN SEAT COUNT", () => {
    const [found] = crossingsOnDay(db, 'koh-sichang', LATER, noon, [counted(40)]);
    assert.deepEqual(found?.sailings.map((s) => s.at), ['07:30', '16:00']);
    assert.deepEqual(found?.sailings.map((s) => s.seatsLeft), [40, 40]);
  });

  /*
    THE TEST THIS WHOLE ENDPOINT EXISTS FOR. Hold seats on one sailing and
    the OTHER sailing that day must be untouched.
  */
  test('SEATS ARE COUNTED PER SAILING, NOT ONCE FOR THE CROSSING', () => {
    holdSeats(db, ask({ departDate: LATER, departTime: '16:00', seats: 3 }), [counted(40)]);

    const [found] = crossingsOnDay(db, 'koh-sichang', LATER, noon, [counted(40)]);
    const byTime = Object.fromEntries((found?.sailings ?? []).map((s) => [s.at, s.seatsLeft]));
    assert.equal(byTime['16:00'], 37, 'the held seats were not taken off their own sailing');
    assert.equal(byTime['07:30'], 40, "the morning boat lost seats held on the afternoon's");
  });

  test('a day other than today also keeps them apart from TODAY\'s holds', () => {
    holdSeats(db, ask({ departDate: TODAY, departTime: '16:00', seats: 2 }), [counted(40)]);

    const [later] = crossingsOnDay(db, 'koh-sichang', LATER, noon, [counted(40)]);
    assert.equal(
      later?.sailings.find((s) => s.at === '16:00')?.seatsLeft, 40,
      "next Saturday's boat lost seats somebody held for today",
    );
  });

  /*
    Null is not zero. A crossing whose operator never stated a capacity is
    still askable, and a 0 on that line would read as "full" to a traveller
    who would in fact be welcome aboard.
  */
  test('A CROSSING NOBODY COUNTED SAYS NULL, NEVER ZERO', () => {
    const [found] = crossingsOnDay(db, 'koh-sichang', LATER, noon, [crossing()]);
    assert.deepEqual(found?.sailings.map((s) => s.seatsLeft), [null, null]);
    assert.equal(found?.bookability, 'request-only', 'an uncounted boat stopped being askable');
  });

  test('asking for today still drops the boats that have gone', () => {
    const [today] = crossingsOnDay(db, 'koh-sichang', TODAY, noon, [counted(40)]);
    assert.deepEqual(today?.sailings.map((s) => s.at), ['16:00'], 'noon offered the 07:30');
  });

  test('a crossing with no published timetable comes back with no sailings, not missing', () => {
    const silent = crossing({
      departures: { kind: 'unpublished', asOf: TODAY, source: 'test' },
    });
    const [found] = crossingsOnDay(db, 'koh-sichang', LATER, noon, [silent]);
    assert.ok(found, 'the crossing vanished rather than saying it has no timetable');
    assert.deepEqual(found?.sailings, []);
  });
});
