import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { statedSailings } from '@chivago/core';
import { openTestDb, type DB } from './db-node.ts';
import { boatById, decideBoat, saveBoat } from './boat-desk-service.ts';
import { crossingsForArea, crossingsOnDay, holdSeats } from './boat-service.ts';
import {
  CHARTER_ASKS_A_DAY, CHARTER_OPEN_ASKS, CharterRefused,
  askForBoat, askedBy, cancelHire, charterInbox, decideAsk, withdrawAsk,
} from './boat-charter-service.ts';

/**
 * Asking for the whole boat.
 *
 * What these guard is the difference between an ASK and a BOOKING. Nothing is
 * held while the owner thinks: a boat that may still be refused is not a boat
 * anybody should plan a day around, and a screen that implied otherwise would
 * send a family to a pier for a crossing that was never agreed.
 *
 * The two that matter most are at the bottom: a double-tapped button is one
 * request, and a boat can be hired out once for a given sailing. Both are held
 * by unique indexes rather than by a check-then-write, because a check-then-
 * write is only correct while nobody else is doing anything.
 */

let db: DB;
const NOW = new Date('2026-12-20T01:00:00.000Z'); // 08:00 on the island
const TODAY = '2026-12-20';

function account(id: string, type: 'operator' | 'traveller', businessName = 'เรือเหมาลำสีชัง') {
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
  name: 'เรือเร็วสีชัง', fromPierId: 'pier-ko-loy', toPierId: 'pier-tha-lang',
  timesOut: '10:00, 14:00', timesBack: '12:00', seats: 8, fareThb: 300,
  promptPay: '0812345678', contact: 'LINE @fastboat',
  kind: 'speedboat', minutesEach: 15, wholeBoatThb: 1800,
};

/** A checked speedboat that hires out whole, which is what can be asked for. */
function hireableBoat(ownerId = 'owner-1', over: Record<string, unknown> = {}) {
  account(ownerId, 'operator');
  const boat = saveBoat(db, ownerId, { ...FORM, ...over }, NOW);
  decideBoat(db, boat.id, 'verify', null, NOW, boat.updatedAt);
  return boat;
}

const ask = (userId: string, boatId: string, over: Record<string, unknown> = {}) =>
  askForBoat(db, userId, boatId, {
    direction: 'out', departDate: TODAY, departTime: '10:00', people: 4, expectedThb: 1800, ...over,
  }, NOW);

/** Seats on the way out, as the boat page books them. */
const seats = (userId: string, boatId: string, over: Record<string, unknown> = {}) => holdSeats(db, {
  userId, crossingId: `boat-${boatId}-out`, departDate: TODAY, departTime: '10:00', seats: 2, now: NOW, ...over,
});

/** What was queued for one person's phone. */
const pushes = (userId: string) => db.prepare(
  'SELECT kind, params, data FROM notifications WHERE user_id = ? ORDER BY created_at, rowid',
).all(userId) as { kind: string; params: string; data: string }[];

const refusalOf = (run: () => unknown): CharterRefused => {
  try { run(); } catch (err) {
    if (err instanceof CharterRefused) return err;
    throw err;
  }
  throw new Error('it was allowed, and should not have been');
};

beforeEach(() => { db = openTestDb(); });

/* ------------------------------------------------------- what can be asked */

describe('which boats can be asked for', () => {
  test('a checked boat that priced itself whole can be asked for', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');

    const asked = ask(traveller, boat.id);

    assert.equal(asked.status, 'asked');
    assert.equal(asked.quotedThb, 1800);
    assert.equal(asked.people, 4);
    assert.equal(asked.boatName, 'เรือเร็วสีชัง');
  });

  /*
    The same rule `registeredCrossings` holds: a whole-boat price is a larger
    sum than a fare, and an unchecked boat is a way to take a stranger's money.
  */
  test('A BOAT THE TEAM HAS NOT CHECKED CANNOT BE HIRED', () => {
    account('owner-2', 'operator');
    const boat = saveBoat(db, 'owner-2', FORM, NOW); // left pending
    const traveller = account('t-1', 'traveller');

    assert.equal(refusalOf(() => ask(traveller, boat.id)).code, 'BOAT_NOT_CHECKED');
  });

  test('a boat that named no whole-boat price is not for hire, and says so differently', () => {
    const boat = hireableBoat('owner-3', { wholeBoatThb: '' });
    const traveller = account('t-1', 'traveller');

    const refusal = refusalOf(() => ask(traveller, boat.id));
    assert.equal(refusal.code, 'CHARTER_NOT_FOR_HIRE', 'not the same answer as "not checked yet"');
  });

  test('a boat that does not exist is a 404, not a 400', () => {
    const traveller = account('t-1', 'traveller');
    assert.equal(refusalOf(() => ask(traveller, 'no-such-boat')).status, 404);
  });
});

/* ------------------------------------------------------- what can be asked for */

describe('what the ask has to say', () => {
  test('THE SAILING ASKED FOR MUST BE ONE THE BOAT ACTUALLY RUNS', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');

    assert.equal(refusalOf(() => ask(traveller, boat.id, { departTime: '03:00' })).code, 'CHARTER_NOT_A_SAILING');
  });

  test('a time it sails back on counts, because a whole boat can be asked for either way', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');

    assert.equal(ask(traveller, boat.id, { direction: 'back', departTime: '12:00' }).departTime, '12:00');
  });

  test('today counts: a boat asked for at eight may well sail at two', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');

    assert.equal(ask(traveller, boat.id, { departDate: TODAY, departTime: '14:00' }).status, 'asked');
  });

  test('a day that has gone is refused', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');

    assert.equal(refusalOf(() => ask(traveller, boat.id, { departDate: '2026-12-19' })).code, 'SAILING_LEFT');
  });

  test('MORE PEOPLE THAN THE BOAT TAKES IS REFUSED HERE, NOT AT THE PIER', () => {
    const boat = hireableBoat(); // eight seats
    const traveller = account('t-1', 'traveller');

    const refusal = refusalOf(() => ask(traveller, boat.id, { people: 9 }));
    assert.equal(refusal.code, 'CHARTER_TOO_MANY_PEOPLE');
    assert.match(refusal.message, /8/, 'and it says how many it does take');
  });

  test('a party of none is not a party', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');

    assert.equal(refusalOf(() => ask(traveller, boat.id, { people: 0 })).code, 'CHARTER_BAD_PEOPLE');
  });
});

/* --------------------------------------------------------------- the price */

describe('the price cannot move between the asking and the answering', () => {
  test('A REPRICED BOAT DOES NOT REPRICE A REQUEST ALREADY MADE', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');
    const asked = ask(traveller, boat.id);
    assert.equal(asked.quotedThb, 1800);

    saveBoat(db, 'owner-1', { ...FORM, wholeBoatThb: 3500 }, NOW);

    const [mine] = askedBy(db, traveller, NOW);
    assert.equal(mine.quotedThb, 1800, 'what was asked for is what was asked for');
  });
});

/* ------------------------------------------------------------- the answer */

describe('the owner answers', () => {
  test('an accepted ask carries the owner\'s yes, and the traveller sees it', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');
    const asked = ask(traveller, boat.id);

    const decided = decideAsk(db, 'owner-1', asked.id, { accept: true }, NOW);

    assert.equal(decided.status, 'accepted');
    assert.ok(decided.decidedAt);
    assert.equal(askedBy(db, traveller, NOW)[0].status, 'accepted');
  });

  test('a declined ask carries the owner\'s own words', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');
    const asked = ask(traveller, boat.id);

    const decided = decideAsk(db, 'owner-1', asked.id, { accept: false, because: 'คลื่นแรงวันนั้น' }, NOW);

    assert.equal(decided.status, 'declined');
    assert.equal(decided.decidedBecause, 'คลื่นแรงวันนั้น');
  });

  test('ANOTHER OWNER CANNOT ANSWER THIS BOAT\'S POST, AND LEARNS NOTHING', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');
    const asked = ask(traveller, boat.id);
    hireableBoat('owner-other', { name: 'เรืออื่น' });

    const refusal = refusalOf(() => decideAsk(db, 'owner-other', asked.id, { accept: true }, NOW));
    assert.equal(refusal.status, 404, 'the same answer as a request that does not exist');
    assert.equal(askedBy(db, traveller, NOW)[0].status, 'asked', 'and nothing moved');
  });

  test('the inbox holds only this owner\'s own asks, unanswered first', () => {
    const boat = hireableBoat();
    hireableBoat('owner-other', { name: 'เรืออื่น' });
    const a = account('t-1', 'traveller');
    const b = account('t-2', 'traveller');
    const first = ask(a, boat.id, { departTime: '14:00' });
    ask(b, boat.id, { departTime: '10:00' });
    decideAsk(db, 'owner-1', first.id, { accept: false }, NOW);

    const inbox = charterInbox(db, 'owner-1', NOW);

    assert.equal(inbox.length, 2);
    assert.equal(inbox[0].status, 'asked', 'the one with something to do is first');
    assert.equal(charterInbox(db, 'owner-other', NOW).length, 0, 'and the other boat sees none of it');
  });

  test('an answered ask cannot be answered again', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');
    const asked = ask(traveller, boat.id);
    decideAsk(db, 'owner-1', asked.id, { accept: true }, NOW);

    assert.equal(refusalOf(() => decideAsk(db, 'owner-1', asked.id, { accept: false }, NOW)).code, 'CHARTER_ANSWERED');
  });
});

/* ------------------------------------------------------- taking it back */

describe('the traveller takes it back', () => {
  test('an unanswered ask can be withdrawn, and then re-asked', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');
    const asked = ask(traveller, boat.id);

    assert.equal(withdrawAsk(db, traveller, asked.id, NOW).status, 'withdrawn');
    assert.equal(ask(traveller, boat.id).status, 'asked', 'the sailing is free to ask for again');
  });

  test('somebody else\'s ask is not yours to withdraw', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    const b = account('t-2', 'traveller');
    const asked = ask(a, boat.id);

    assert.equal(refusalOf(() => withdrawAsk(db, b, asked.id, NOW)).status, 404);
  });

  test('an ask the owner refused has nothing left to take back', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');
    const asked = ask(traveller, boat.id);
    decideAsk(db, 'owner-1', asked.id, { accept: false }, NOW);

    assert.equal(refusalOf(() => withdrawAsk(db, traveller, asked.id, NOW)).code, 'CHARTER_ANSWERED');
  });
});

/* ------------------------------------------- the two the database enforces */

describe('the rules the database holds, not the code', () => {
  /*
    The spec's "ป้องกันการจองซ้ำจากการกดปุ่มหลายครั้ง". A check-then-write
    would be correct only while nobody else is doing anything; the unique
    index is correct always.
  */
  test('A DOUBLE-TAPPED BUTTON IS ONE REQUEST', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');
    ask(traveller, boat.id);

    assert.equal(refusalOf(() => ask(traveller, boat.id)).code, 'CHARTER_ALREADY_ASKED');
    assert.equal(askedBy(db, traveller, NOW).length, 1, 'one request, not two');
  });

  test('asking again for a DIFFERENT sailing is a different request', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');
    ask(traveller, boat.id, { departTime: '10:00' });

    assert.equal(ask(traveller, boat.id, { departTime: '14:00' }).status, 'asked');
    assert.equal(askedBy(db, traveller, NOW).length, 2);
  });

  /*
    The spec's "ทดสอบกรณีผู้ใช้หลายคนจองที่นั่งสุดท้ายพร้อมกัน", in the shape a
    whole boat takes it: two travellers both want Saturday at ten, and the
    owner means to say yes to both. The boat can only go once.
  */
  test('A BOAT CANNOT BE HIRED OUT TWICE FOR THE SAME SAILING', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    const b = account('t-2', 'traveller');
    const first = ask(a, boat.id);
    const second = ask(b, boat.id);

    decideAsk(db, 'owner-1', first.id, { accept: true }, NOW);
    const refusal = refusalOf(() => decideAsk(db, 'owner-1', second.id, { accept: true }, NOW));

    assert.equal(refusal.code, 'CHARTER_TAKEN');
    assert.equal(refusal.status, 409);
  });

  test('but the owner may still DECLINE the second one', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    const b = account('t-2', 'traveller');
    const first = ask(a, boat.id);
    const second = ask(b, boat.id);
    decideAsk(db, 'owner-1', first.id, { accept: true }, NOW);

    assert.equal(decideAsk(db, 'owner-1', second.id, { accept: false, because: 'มีคนจองไปแล้ว' }, NOW).status, 'declined');
  });

  test('and a sailing that was accepted then has nothing to do with the next day', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    const b = account('t-2', 'traveller');
    decideAsk(db, 'owner-1', ask(a, boat.id).id, { accept: true }, NOW);
    const next = ask(b, boat.id, { departDate: '2026-12-21' });

    assert.equal(decideAsk(db, 'owner-1', next.id, { accept: true }, NOW).status, 'accepted');
  });
});

/* -------------------------------------------- one boat, sold one way at a time */

describe('a whole boat and single seats are never sold over each other', () => {
  test('A HIRED SAILING SELLS NO SEATS', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    const b = account('t-2', 'traveller');
    decideAsk(db, 'owner-1', ask(a, boat.id).id, { accept: true }, NOW);

    const refused = seats(b, boat.id);
    assert.equal(refused.hold, null);
    assert.equal(refused.because, 'hired');
    assert.ok(seats(b, boat.id, { departTime: '14:00' }).hold, 'the next sailing is still on sale');
    assert.ok(seats(b, boat.id, { departDate: '2026-12-21' }).hold, 'and so is the same one tomorrow');
  });

  test('A SAILING SOMEBODY BOOKED CANNOT BE HIRED OUT OVER THEM', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    const b = account('t-2', 'traveller');
    const asked = ask(a, boat.id); // asking holds nothing, so b can still book
    assert.ok(seats(b, boat.id).hold);

    assert.equal(refusalOf(() => decideAsk(db, 'owner-1', asked.id, { accept: true }, NOW)).code, 'CHARTER_SEATS_BOOKED');
    assert.equal(askedBy(db, a, NOW)[0].status, 'asked', 'and the ask is still there to answer');
    assert.equal(decideAsk(db, 'owner-1', asked.id, { accept: false }, NOW).status, 'declined');
  });

  test('nobody is left waiting for a yes that cannot come', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    const b = account('t-2', 'traveller');
    const c = account('t-3', 'traveller');
    decideAsk(db, 'owner-1', ask(a, boat.id).id, { accept: true }, NOW);
    assert.equal(refusalOf(() => ask(b, boat.id)).code, 'CHARTER_TAKEN');
    assert.equal(refusalOf(() => ask(a, boat.id)).code, 'CHARTER_ALREADY_ASKED', 'it is theirs, and is told so');

    seats(c, boat.id, { departTime: '14:00' });
    assert.equal(refusalOf(() => ask(b, boat.id, { departTime: '14:00' })).code, 'CHARTER_SEATS_BOOKED');
    assert.equal(refusalOf(() => ask(c, boat.id, { departTime: '14:00' })).code, 'CHARTER_OWN_SEATS');
  });

  test('the boat page moves past a hired sailing to one that still sells seats', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    const next = () => crossingsForArea(db, 'koh-sichang', NOW).find((x) => x.crossing.id === `boat-${boat.id}-out`)!;
    assert.equal(next().next?.at, '10:00');

    decideAsk(db, 'owner-1', ask(a, boat.id).id, { accept: true }, NOW);
    assert.equal(next().next?.at, '14:00');
    assert.match(next().says.departures.en, /14:00/);

    decideAsk(db, 'owner-1', ask(a, boat.id, { departTime: '14:00' }).id, { accept: true }, NOW);
    assert.equal(next().next, null);
    assert.match(next().says.departures.en, /No more sailings/, 'not "nobody has stated any"');
    assert.equal(statedSailings(next().crossing).length, 2, 'the timetable itself is untouched: it sails tomorrow');
  });
});

/* ------------------------------------------------------------- which way */

describe('which way the boat goes', () => {
  const bothAtTen = { timesOut: '10:00', timesBack: '10:00' };

  test('THE OWNER IS TOLD THE PIERS, NOT ONLY THE HOUR', () => {
    const boat = hireableBoat('owner-1', bothAtTen);
    const a = account('t-1', 'traveller');
    ask(a, boat.id, { direction: 'back' });

    const [waiting] = charterInbox(db, 'owner-1', NOW);
    assert.equal(waiting.direction, 'back');
    assert.equal(waiting.fromPierId, 'pier-tha-lang');
    assert.equal(waiting.toPierId, 'pier-ko-loy');
  });

  test('the ten o\'clock out and the ten o\'clock back are two sailings', () => {
    const boat = hireableBoat('owner-1', bothAtTen);
    const a = account('t-1', 'traveller');
    const b = account('t-2', 'traveller');
    decideAsk(db, 'owner-1', ask(a, boat.id, { direction: 'back' }).id, { accept: true }, NOW);

    assert.ok(seats(b, boat.id).hold, 'the way out still sells seats');
  });

  test('a time is only a sailing on the side it leaves from', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    assert.equal(refusalOf(() => ask(a, boat.id, { direction: 'back', departTime: '10:00' })).code, 'CHARTER_NOT_A_SAILING');
    assert.equal(refusalOf(() => ask(a, boat.id, { direction: undefined })).code, 'CHARTER_NOT_A_SAILING');
  });
});

/* --------------------------------------------------------------- the clock */

describe('a boat that has gone', () => {
  const NOON = new Date('2026-12-20T05:00:00.000Z');

  test('A SAILING THAT LEFT THIS MORNING CANNOT BE ASKED FOR', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    const at = (departTime: string) => askForBoat(db, a, boat.id, {
      direction: 'out', departDate: TODAY, departTime, people: 4, expectedThb: 1800,
    }, NOON);
    assert.equal(refusalOf(() => at('10:00')).code, 'SAILING_LEFT');
    assert.equal(at('14:00').status, 'asked');
  });

  test('NOR ACCEPTED, NOR CALLED OFF, ONCE IT HAS GONE', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    const b = account('t-2', 'traveller');
    const missed = ask(a, boat.id);
    const hired = ask(b, boat.id);
    decideAsk(db, 'owner-1', hired.id, { accept: true }, NOW);

    assert.equal(refusalOf(() => decideAsk(db, 'owner-1', missed.id, { accept: true }, NOON)).code, 'SAILING_LEFT');
    assert.equal(refusalOf(() => cancelHire(db, 'owner-1', hired.id, 'คลื่นแรง', NOON)).code, 'SAILING_LEFT');
    assert.equal(refusalOf(() => withdrawAsk(db, b, hired.id, NOON)).code, 'SAILING_LEFT');
  });

  test('a day that is not on the calendar is not a day', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    assert.equal(refusalOf(() => ask(a, boat.id, { departDate: '2027-02-31' })).code, 'CHARTER_BAD_DAY');
  });

  test('yesterday\'s asks leave both lists', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    ask(a, boat.id);
    const tomorrow = new Date('2026-12-21T01:00:00.000Z');
    assert.equal(charterInbox(db, 'owner-1', tomorrow).length, 0);
    assert.equal(askedBy(db, a, tomorrow).length, 0);
  });
});

/* ------------------------------------------------------------ calling it off */

describe('a yes can be called off, by either of them', () => {
  test('THE BOAT CALLS IT OFF WITH A REASON, AND THE SAILING IS FREE AGAIN', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    const b = account('t-2', 'traveller');
    const asked = ask(a, boat.id);
    decideAsk(db, 'owner-1', asked.id, { accept: true }, NOW);

    assert.equal(refusalOf(() => cancelHire(db, 'owner-1', asked.id, '   ', NOW)).code, 'CHARTER_NEEDS_REASON');
    const off = cancelHire(db, 'owner-1', asked.id, 'คลื่นแรง', NOW);

    assert.equal(off.status, 'cancelled');
    assert.equal(off.cancelledBy, 'owner');
    const [mine] = askedBy(db, a, NOW);
    assert.equal(mine.decidedBecause, 'คลื่นแรง', 'the traveller reads why');
    assert.ok(seats(b, boat.id).hold);
  });

  test('the traveller calls it off too, and the owner sees who did', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    const asked = ask(a, boat.id);
    decideAsk(db, 'owner-1', asked.id, { accept: true }, NOW);

    assert.equal(withdrawAsk(db, a, asked.id, NOW).status, 'cancelled');
    assert.equal(charterInbox(db, 'owner-1', NOW)[0].cancelledBy, 'traveller');
    assert.equal(ask(a, boat.id).status, 'asked', 'and may ask again');
  });

  test('only this boat\'s owner calls it off, and only a yes', () => {
    const boat = hireableBoat();
    hireableBoat('owner-other', { name: 'เรืออื่น' });
    const a = account('t-1', 'traveller');
    const asked = ask(a, boat.id);

    assert.equal(refusalOf(() => cancelHire(db, 'owner-1', asked.id, 'x', NOW)).code, 'CHARTER_ANSWERED');
    decideAsk(db, 'owner-1', asked.id, { accept: true }, NOW);
    assert.equal(refusalOf(() => cancelHire(db, 'owner-other', asked.id, 'x', NOW)).status, 404);
    assert.equal(askedBy(db, a, NOW)[0].status, 'accepted');
  });
});

/* ------------------------------------------------------------ what was seen */

describe('the price and the boat are the ones that were on the screen', () => {
  test('A PRICE THAT MOVED WHILE THEY READ IT IS NOT AGREED TO', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    saveBoat(db, 'owner-1', { ...FORM, wholeBoatThb: 5000 }, NOW);

    assert.equal(refusalOf(() => ask(a, boat.id)).code, 'CHARTER_PRICE_CHANGED');
    assert.equal(refusalOf(() => ask(a, boat.id, { expectedThb: undefined })).code, 'CHARTER_PRICE_CHANGED');
    assert.equal(ask(a, boat.id, { expectedThb: 5000 }).quotedThb, 5000);
  });

  test('a phone that still has the older form does not unprice the boat', () => {
    const boat = hireableBoat();
    const { kind: _kind, minutesEach: _minutes, wholeBoatThb: _whole, ...older } = FORM;
    saveBoat(db, 'owner-1', { ...older, fareThb: 350 }, NOW);

    const after = boatById(db, boat.id)!;
    assert.deepEqual([after.fareThb, after.kind, after.minutesEach, after.wholeBoatThb, after.status],
      [350, 'speedboat', 15, 1800, 'verified']);
    saveBoat(db, 'owner-1', { ...FORM, wholeBoatThb: '' }, NOW);
    assert.equal(boatById(db, boat.id)!.wholeBoatThb, null, 'an empty box still means not for hire');
  });

  test('a boat back with the team can say no, but not yes', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    const asked = ask(a, boat.id);
    saveBoat(db, 'owner-1', { ...FORM, promptPay: '0899999999' }, NOW);

    assert.equal(charterInbox(db, 'owner-1', NOW).length, 1, 'the ask has not gone anywhere');
    assert.equal(refusalOf(() => decideAsk(db, 'owner-1', asked.id, { accept: true }, NOW)).code, 'BOAT_NOT_CHECKED');
    assert.equal(decideAsk(db, 'owner-1', asked.id, { accept: false }, NOW).status, 'declined');
  });

  test('an owner does not hire their own boat', () => {
    const boat = hireableBoat();
    assert.equal(refusalOf(() => ask('owner-1', boat.id)).code, 'OWN_BOAT');
  });
});

/* ------------------------------------------------------------- how many asks */

describe('one traveller cannot fill a boat\'s inbox', () => {
  const day = (n: number) => new Date(Date.UTC(2026, 11, 21 + n)).toISOString().slice(0, 10);

  test(`${CHARTER_OPEN_ASKS} waiting at once`, () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    const first = ask(a, boat.id, { departDate: day(0) });
    for (let i = 1; i < CHARTER_OPEN_ASKS; i++) ask(a, boat.id, { departDate: day(i) });
    assert.equal(refusalOf(() => ask(a, boat.id, { departDate: day(20) })).code, 'CHARTER_TOO_MANY_ASKS');

    decideAsk(db, 'owner-1', first.id, { accept: false }, NOW);
    assert.equal(ask(a, boat.id, { departDate: day(20) }).status, 'asked', 'an answer makes room');
  });

  test(`and ${CHARTER_ASKS_A_DAY} a day, however many are taken back`, () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    for (let i = 0; i < CHARTER_ASKS_A_DAY; i++) withdrawAsk(db, a, ask(a, boat.id, { departDate: day(i) }).id, NOW);
    assert.equal(refusalOf(() => ask(a, boat.id, { departDate: day(20) })).code, 'CHARTER_TOO_MANY_ASKS');
  });
});

/* ------------------------------------------------------------ being told */

describe('each side is told when the other has moved', () => {
  test('who and which boat, never the note or the reason', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    const asked = ask(a, boat.id, { note: 'โทร 0899999999' });
    decideAsk(db, 'owner-1', asked.id, { accept: true }, NOW);
    cancelHire(db, 'owner-1', asked.id, 'เรือเสียที่หน้าบ้านลุง', NOW);

    assert.deepEqual(pushes('owner-1').map((p) => [p.kind, JSON.parse(p.data)]), [['charter_asked', { screen: 'boatDesk' }]]);
    assert.deepEqual(pushes(a).map((p) => p.kind), ['charter_accepted', 'charter_cancelled']);
    assert.deepEqual(JSON.parse(pushes(a)[0].data), { screen: 'boats' });
    assert.deepEqual(JSON.parse(pushes(a)[0].params), { boat: 'เรือเร็วสีชัง' });
    for (const p of [...pushes('owner-1'), ...pushes(a)]) assert.doesNotMatch(p.params, /0899999999|เรือเสีย/);
  });

  test('a no reaches the traveller, and a hire called off reaches the owner', () => {
    const boat = hireableBoat();
    const a = account('t-1', 'traveller');
    const b = account('t-2', 'traveller');
    decideAsk(db, 'owner-1', ask(a, boat.id).id, { accept: false }, NOW);
    assert.deepEqual(pushes(a).map((p) => p.kind), ['charter_declined']);

    const hired = ask(b, boat.id);
    decideAsk(db, 'owner-1', hired.id, { accept: true }, NOW);
    withdrawAsk(db, b, hired.id, NOW);
    assert.equal(pushes('owner-1').at(-1)?.kind, 'charter_called_off');
  });
});

describe('the search by date and a boat hired out whole', () => {
  test('a hired sailing is not offered, and the rest of that boat still is', () => {
    const boat = hireableBoat();
    account('u-1', 'traveller');
    const day = '2026-12-24';
    const times = (id: string) => crossingsOnDay(db, 'koh-sichang', day, NOW)
      .find((c) => c.crossing.id === id)?.sailings.map((s) => s.at);
    assert.deepEqual(times(`boat-${boat.id}-out`), ['10:00', '14:00']);

    decideAsk(db, 'owner-1', ask('u-1', boat.id, { departDate: day }).id, { accept: true }, NOW);

    assert.deepEqual(times(`boat-${boat.id}-out`), ['14:00'], 'seats were offered on a sailing somebody hired');
    assert.deepEqual(times(`boat-${boat.id}-back`), ['12:00']);
  });
});
