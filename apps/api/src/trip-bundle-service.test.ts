import { strict as assert } from 'node:assert';
import { test, describe, beforeEach } from 'node:test';

import type { BoatCrossing, BoatSailing } from '@chivago/core';
import { openTestDb, type DB } from './db-node.ts';
import { cancelHold, holdSeats } from './boat-service.ts';
import { addListing, declineInquiry, sendInquiry, withdrawInquiry } from './inquiry-service.ts';
import { bundlesFor, tieTrip, untie } from './trip-bundle-service.ts';

/**
 * A boat tied to a bed, met by the database.
 *
 * The assertions that carry weight are all about what the tie does NOT do:
 * cancelling one half leaves the other standing and says so; untying cancels
 * neither; and no package can be made out of somebody else's travel.
 */

let db: DB;
const NOW = new Date('2027-01-10T03:00:00.000Z');
const SAILS = '2027-01-19';

const sailing = (over: Partial<BoatSailing> = {}): BoatSailing => ({
  at: '07:30', days: 'daily', saidBy: 'sign', readOn: '2026-12-19', note: null, ...over,
});

const CATALOGUE: readonly BoatCrossing[] = [{
  id: 'x-sichang', operatorId: 'op-boat', fromPierId: 'pier-ko-loi', toPierId: 'pier-tha-lang',
  area: 'koh-sichang', departures: { kind: 'stated', sailings: [sailing()] },
  crossingMinutes: null, seats: null, fare: null, source: 'test',
}];

const seats = (userId = 'ana'): string => {
  const held = holdSeats(db, {
    userId, crossingId: 'x-sichang', departDate: SAILS, departTime: '07:30', seats: 2, now: NOW,
  }, CATALOGUE);
  assert.ok(held.hold, `a hold for ${userId} was refused: ${held.because}`);
  return held.hold.id;
};

const stayListing = (): string => addListing(db, {
  operatorId: 'op-stay', kind: 'stay', titleEn: 'Sichang View rooms', titleTh: 'ห้องพักสีชังวิว',
  whereLabel: 'Tha Lang', fromTHB: null, licenceNo: null,
}, NOW).id;

const room = (userId = 'ana', forDate = SAILS): string => sendInquiry(db, {
  listingId: stayListing(), userId, forDate, partySize: 2, message: 'Two of us, a room for the night?',
} as Parameters<typeof sendInquiry>[1], NOW).id;

beforeEach(() => {
  db = openTestDb();
  for (const [id, name] of [['op-boat', 'Ko Loi Boats'], ['op-stay', 'Sichang View']] as const) {
    db.prepare('INSERT INTO hosts (id,name,type) VALUES (?,?,?)').run(id, name, 'company');
  }
  for (const u of ['ana', 'bo']) {
    db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?,?,?)').run(u, u, NOW.toISOString());
  }
});

/*
  WHAT A PACKAGE DOES NOT CHECK, PINNED SO IT IS VISIBLE IN CI AND NOT IN A
  DEMO.

  `bundleProblems` checks three things - the stay's date parses, it is not
  before the sailing, and neither half has ended. It does not check WHERE
  either half is, and it cannot: `listings` carries `where_label`, a free-text
  line in the operator's own words ("Bophut", "Thong Krut pier"), and neither
  it nor `hosts` carries an area or a coordinate. A crossing does carry
  `area`. So there is one side to compare and nothing to compare it with, and
  parsing the operator's words into a province is the kind of guess this
  codebase refuses everywhere else.

  The consequence is the test below, and it passes today on purpose. The
  moment somebody gives `listings` an area, this test should fail and be
  rewritten as the refusal - which is the point of writing it now.
*/
describe('the gap: a package cannot tell one province from another', () => {
  test('TODAY A SICHANG CROSSING TIES TO A ROOM ON SAMUI, AND NOTHING SAYS A WORD', () => {
    const samui = addListing(db, {
      operatorId: 'op-stay', kind: 'stay',
      titleEn: 'Beachfront villa, Bophut', titleTh: 'วิลลาริมหาด โบ๊พุต',
      // 700 km from the pier this crossing leaves from.
      whereLabel: 'Bophut', fromTHB: 1800, licenceNo: null,
    }, NOW).id;
    const asked = sendInquiry(db, {
      listingId: samui, userId: 'ana', forDate: SAILS, partySize: 2,
      message: 'A room for the night?',
    } as Parameters<typeof sendInquiry>[1], NOW).id;

    const tied = tieTrip(db, { userId: 'ana', holdId: seats(), inquiryId: asked }, NOW);
    assert.ok(tied.tied, `the tie was refused for another reason: ${tied.because}`);
    assert.deepEqual(tied.problems, [],
      'something started checking geography - good; rewrite this test as the refusal');
  });
});

describe('a package is made of two things the traveller already has', () => {
  test('ties a held seat to a question about a bed, and says it is not a booking', () => {
    const result = tieTrip(db, { userId: 'ana', holdId: seats(), inquiryId: room() }, NOW);
    assert.equal(result.because, null);
    assert.ok(result.tied);
    assert.equal(result.tied.state, 'both');
    assert.equal(result.tied.stayName, 'Sichang View');
    assert.match(result.says.en, /not a booking/i);
    assert.match(result.says.th, /ไม่ใช่การจอง/);
  });

  test("ANOTHER TRAVELLER'S HOLD IS UNKNOWN, NOT FORBIDDEN", () => {
    const theirs = seats('bo');
    const result = tieTrip(db, { userId: 'ana', holdId: theirs, inquiryId: room() }, NOW);
    assert.equal(result.because, 'unknown-hold');
    assert.equal(result.tied, null);
    // Nothing in the words admits the hold exists: that would be an answer
    // about somebody else's travel.
    assert.doesNotMatch(result.says.en, /belongs|another traveller|not yours/i);
  });

  test("another traveller's question is unknown too", () => {
    const result = tieTrip(db, { userId: 'ana', holdId: seats(), inquiryId: room('bo') }, NOW);
    assert.equal(result.because, 'unknown-inquiry');
  });

  test('a question about a tour is refused: there is no bed in it', () => {
    const tour = addListing(db, {
      operatorId: 'op-boat', kind: 'tour', titleEn: 'Snorkelling', titleTh: 'ดำน้ำ',
      whereLabel: 'Tha Lang', fromTHB: null, licenceNo: '31/01234',
    }, NOW).id;
    const asked = sendInquiry(db, {
      listingId: tour, userId: 'ana', forDate: SAILS, partySize: 2, message: 'Two of us?',
    } as Parameters<typeof sendInquiry>[1], NOW);
    const result = tieTrip(db, { userId: 'ana', holdId: seats(), inquiryId: asked.id }, NOW);
    assert.equal(result.because, 'not-a-stay');
  });

  test('a room for the night before the boat arrives is refused, with the reason', () => {
    const result = tieTrip(db, {
      userId: 'ana', holdId: seats(), inquiryId: room('ana', '2027-01-18'),
    }, NOW);
    assert.equal(result.because, 'stay-before-sailing');
    assert.deepEqual(result.problems, ['stay-before-sailing']);
    assert.match(result.says.en, /before the boat/i);
  });

  test('a seat already in another trip is refused rather than hitting the index', () => {
    const hold = seats();
    assert.equal(tieTrip(db, { userId: 'ana', holdId: hold, inquiryId: room() }, NOW).because, null);
    const again = tieTrip(db, { userId: 'ana', holdId: hold, inquiryId: room() }, NOW);
    assert.equal(again.because, 'already-tied');
    assert.match(again.says.en, /already part of another trip/i);
  });

  test('AND THE DATABASE REFUSES IT TOO, FOR ANY PATH THAT SKIPS THE SERVICE', () => {
    const hold = seats();
    const first = tieTrip(db, { userId: 'ana', holdId: hold, inquiryId: room() }, NOW);
    assert.ok(first.tied);
    assert.throws(() => db.prepare(`INSERT INTO trip_bundles (id,user_id,hold_id,inquiry_id,created_at)
      VALUES ('forced','ana',?,?,?)`).run(hold, room(), NOW.toISOString()), /UNIQUE/);
  });

  test('a cancelled hold cannot be tied: there is no crossing left', () => {
    const hold = seats();
    cancelHold(db, { userId: 'ana', holdId: hold, now: NOW });
    const result = tieTrip(db, { userId: 'ana', holdId: hold, inquiryId: room() }, NOW);
    assert.equal(result.because, 'boat-ended');
  });

  test('a withdrawn question cannot be tied either', () => {
    const inquiry = room();
    withdrawInquiry(db, 'ana', inquiry, NOW);
    const result = tieTrip(db, { userId: 'ana', holdId: seats(), inquiryId: inquiry }, NOW);
    assert.equal(result.because, 'stay-ended');
  });
});

describe('HALF A PACKAGE CAN BE CANCELLED, AND THE OTHER HALF IS STILL THERE', () => {
  test('cancelling the hold leaves the question open, and the package says so', () => {
    const hold = seats();
    const inquiry = room();
    tieTrip(db, { userId: 'ana', holdId: hold, inquiryId: inquiry }, NOW);

    assert.equal(cancelHold(db, { userId: 'ana', holdId: hold, now: NOW }).cancelled, true);

    const [view] = bundlesFor(db, 'ana', NOW);
    assert.ok(view, 'the package disappeared when half of it was cancelled');
    assert.equal(view.state, 'stay-only');
    assert.equal(view.stay.now, 'sent', 'cancelling the boat half closed the question');
    assert.match(view.says.en, /still being asked/i);
  });

  test('the operator declining leaves the seats held, and the package says so', () => {
    const hold = seats();
    const inquiry = room();
    tieTrip(db, { userId: 'ana', holdId: hold, inquiryId: inquiry }, NOW);

    declineInquiry(db, { operatorId: 'op-stay', inquiryId: inquiry, reason: 'Full that week' }, NOW);

    const [view] = bundlesFor(db, 'ana', NOW);
    assert.ok(view);
    assert.equal(view.state, 'boat-only');
    assert.equal(view.boat.status, 'open', "a decline released the traveller's seats");
    assert.match(view.says.en, /seats on the crossing are still/i);
  });

  test('an unanswered question ends on its own, and the seats are untouched', () => {
    tieTrip(db, { userId: 'ana', holdId: seats(), inquiryId: room() }, NOW);
    // Past the day asked about: `inquiryState` derives `expired` with nobody
    // having done anything at all.
    const [view] = bundlesFor(db, 'ana', new Date('2027-01-20T03:00:00.000Z'));
    assert.ok(view);
    assert.equal(view.state, 'boat-only');
    assert.equal(view.boat.status, 'open');
  });

  test('both halves gone is still listed, not quietly dropped', () => {
    const hold = seats();
    const inquiry = room();
    tieTrip(db, { userId: 'ana', holdId: hold, inquiryId: inquiry }, NOW);
    cancelHold(db, { userId: 'ana', holdId: hold, now: NOW });
    withdrawInquiry(db, 'ana', inquiry, NOW);

    const [view] = bundlesFor(db, 'ana', NOW);
    assert.ok(view, 'a package with nothing left vanished instead of saying so');
    assert.equal(view.state, 'neither');
  });
});

describe('untying cancels neither half', () => {
  test('both halves survive untouched', () => {
    const hold = seats();
    const inquiry = room();
    const tied = tieTrip(db, { userId: 'ana', holdId: hold, inquiryId: inquiry }, NOW);
    assert.ok(tied.tied);

    const result = untie(db, { userId: 'ana', bundleId: tied.tied.id }, NOW);
    assert.equal(result.untied, true);
    assert.match(result.says.en, /Neither was cancelled/i);
    assert.match(result.says.th, /ไม่มีอะไรถูกยกเลิก/);

    assert.deepEqual(bundlesFor(db, 'ana', NOW), []);
    const stillHeld = row(db, 'SELECT status FROM seat_holds WHERE id = ?', hold);
    assert.equal(stillHeld, 'open', 'untying cancelled the hold');
    const stillOpen = row(db, 'SELECT state FROM inquiries WHERE id = ?', inquiry);
    assert.equal(stillOpen, 'sent', 'untying withdrew the question');
  });

  test('the same two halves can be tied again afterwards', () => {
    const hold = seats();
    const inquiry = room();
    const first = tieTrip(db, { userId: 'ana', holdId: hold, inquiryId: inquiry }, NOW);
    untie(db, { userId: 'ana', bundleId: first.tied!.id }, NOW);
    const second = tieTrip(db, { userId: 'ana', holdId: hold, inquiryId: inquiry }, NOW);
    assert.equal(second.because, null, 'the history of an untied package blocked a new one');
    assert.notEqual(second.tied!.id, first.tied!.id);
  });

  test('AND THE HISTORY OF THE UNTIED ONE SURVIVES', () => {
    const first = tieTrip(db, { userId: 'ana', holdId: seats(), inquiryId: room() }, NOW);
    untie(db, { userId: 'ana', bundleId: first.tied!.id }, NOW);
    const kept = row(db, 'SELECT untied_at FROM trip_bundles WHERE id = ?', first.tied!.id);
    assert.equal(kept, NOW.toISOString(), 'the untied row was deleted instead of marked');
  });

  test('a package that was untied is not tied again by hand', () => {
    const first = tieTrip(db, { userId: 'ana', holdId: seats(), inquiryId: room() }, NOW);
    untie(db, { userId: 'ana', bundleId: first.tied!.id }, NOW);
    assert.throws(() => db.prepare('UPDATE trip_bundles SET untied_at = NULL WHERE id = ?')
      .run(first.tied!.id), /not tied again/);
  });

  test("another traveller's package is unknown", () => {
    const theirs = tieTrip(db, { userId: 'bo', holdId: seats('bo'), inquiryId: room('bo') }, NOW);
    assert.ok(theirs.tied);
    assert.equal(untie(db, { userId: 'ana', bundleId: theirs.tied.id }, NOW).because, 'unknown-bundle');
    assert.equal(bundlesFor(db, 'bo', NOW).length, 1, "somebody else's untie went through");
  });

  test('untying one already untied is not an error', () => {
    const first = tieTrip(db, { userId: 'ana', holdId: seats(), inquiryId: room() }, NOW);
    untie(db, { userId: 'ana', bundleId: first.tied!.id }, NOW);
    const again = untie(db, { userId: 'ana', bundleId: first.tied!.id }, NOW);
    assert.equal(again.untied, false);
    assert.equal(again.because, null);
  });
});

/** One column of one row, as the database holds it. */
function row(database: DB, sql: string, ...params: string[]): unknown {
  const found = database.prepare(sql).get(...params) as Record<string, unknown> | undefined;
  return found === undefined ? undefined : Object.values(found)[0];
}
