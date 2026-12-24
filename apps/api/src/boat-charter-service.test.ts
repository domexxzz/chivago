import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import { decideBoat, saveBoat } from './boat-desk-service.ts';
import {
  CharterRefused, askForBoat, askedBy, charterInbox, decideAsk, withdrawAsk,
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
  askForBoat(db, userId, boatId, { departDate: TODAY, departTime: '10:00', people: 4, ...over }, NOW);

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

    assert.equal(refusalOf(() => ask(traveller, boat.id)).code, 'NOT_VERIFIED');
  });

  test('a boat that named no whole-boat price is not for hire, and says so differently', () => {
    const boat = hireableBoat('owner-3', { wholeBoatThb: '' });
    const traveller = account('t-1', 'traveller');

    const refusal = refusalOf(() => ask(traveller, boat.id));
    assert.equal(refusal.code, 'NOT_FOR_HIRE', 'not the same answer as "not checked yet"');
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

    assert.equal(refusalOf(() => ask(traveller, boat.id, { departTime: '03:00' })).code, 'NOT_A_SAILING');
  });

  test('a time it sails back on counts, because a whole boat can be asked for either way', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');

    assert.equal(ask(traveller, boat.id, { departTime: '12:00' }).departTime, '12:00');
  });

  test('today counts: a boat asked for at eight may well sail at two', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');

    assert.equal(ask(traveller, boat.id, { departDate: TODAY, departTime: '14:00' }).status, 'asked');
  });

  test('a day that has gone is refused', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');

    assert.equal(refusalOf(() => ask(traveller, boat.id, { departDate: '2026-12-19' })).code, 'PAST_DAY');
  });

  test('MORE PEOPLE THAN THE BOAT TAKES IS REFUSED HERE, NOT AT THE PIER', () => {
    const boat = hireableBoat(); // eight seats
    const traveller = account('t-1', 'traveller');

    const refusal = refusalOf(() => ask(traveller, boat.id, { people: 9 }));
    assert.equal(refusal.code, 'TOO_MANY');
    assert.match(refusal.message, /8/, 'and it says how many it does take');
  });

  test('a party of none is not a party', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');

    assert.equal(refusalOf(() => ask(traveller, boat.id, { people: 0 })).code, 'BAD_PEOPLE');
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

    const [mine] = askedBy(db, traveller);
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
    assert.equal(askedBy(db, traveller)[0].status, 'accepted');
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
    assert.equal(askedBy(db, traveller)[0].status, 'asked', 'and nothing moved');
  });

  test('the inbox holds only this owner\'s own asks, unanswered first', () => {
    const boat = hireableBoat();
    hireableBoat('owner-other', { name: 'เรืออื่น' });
    const a = account('t-1', 'traveller');
    const b = account('t-2', 'traveller');
    const first = ask(a, boat.id, { departTime: '14:00' });
    ask(b, boat.id, { departTime: '10:00' });
    decideAsk(db, 'owner-1', first.id, { accept: false }, NOW);

    const inbox = charterInbox(db, 'owner-1');

    assert.equal(inbox.length, 2);
    assert.equal(inbox[0].status, 'asked', 'the one with something to do is first');
    assert.equal(charterInbox(db, 'owner-other').length, 0, 'and the other boat sees none of it');
  });

  test('an answered ask cannot be answered again', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');
    const asked = ask(traveller, boat.id);
    decideAsk(db, 'owner-1', asked.id, { accept: true }, NOW);

    assert.equal(refusalOf(() => decideAsk(db, 'owner-1', asked.id, { accept: false }, NOW)).code, 'ALREADY_DECIDED');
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

  test('an ask the owner already answered cannot be withdrawn', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');
    const asked = ask(traveller, boat.id);
    decideAsk(db, 'owner-1', asked.id, { accept: true }, NOW);

    assert.equal(refusalOf(() => withdrawAsk(db, traveller, asked.id, NOW)).code, 'ALREADY_DECIDED');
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

    assert.equal(refusalOf(() => ask(traveller, boat.id)).code, 'ALREADY_ASKED');
    assert.equal(askedBy(db, traveller).length, 1, 'one request, not two');
  });

  test('asking again for a DIFFERENT sailing is a different request', () => {
    const boat = hireableBoat();
    const traveller = account('t-1', 'traveller');
    ask(traveller, boat.id, { departTime: '10:00' });

    assert.equal(ask(traveller, boat.id, { departTime: '14:00' }).status, 'asked');
    assert.equal(askedBy(db, traveller).length, 2);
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

    assert.equal(refusal.code, 'ALREADY_TAKEN');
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
