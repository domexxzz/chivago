import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { BOAT_CHAT_HOURLY_LIMIT, BOAT_CHAT_MAX_LENGTH } from '@chivago/core';
import { openTestDb, type DB } from './db-node.ts';
import { decideBoat, saveBoat } from './boat-desk-service.ts';
import { holdSeats } from './boat-service.ts';
import {
  BoatChatRefused, deskChats, deskThread, replyFromBoat, sendToBoat, travellerChats, travellerThread,
} from './boat-chat-service.ts';

/**
 * A traveller talking to a boat. What has to hold: only a traveller opens a
 * thread, and only with a checked boat; each side sees only its own threads;
 * nothing written is rewritten; and the push never carries the words.
 */

let db: DB;
const NOW = new Date('2026-12-20T01:00:00.000Z'); // 08:00 on the island
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

function account(id: string, type: 'operator' | 'traveller', name = `คุณ ${id}`) {
  db.prepare('INSERT INTO users (id, display_name, locale, created_at) VALUES (?,?,?,?)')
    .run(id, name, 'th', NOW.toISOString());
  db.prepare(`INSERT INTO user_accounts
    (id, email, phone, password_hash, account_type, business_name, business_type, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(
    id, null, `08${id.slice(-8).padStart(8, '0')}`, 'hash', type,
    type === 'operator' ? name : null, type === 'operator' ? 'transport' : null,
    NOW.toISOString(), NOW.toISOString(),
  );
  return id;
}

const FORM = {
  name: 'เรือสีชังทัวร์', fromPierId: 'pier-ko-loy', toPierId: 'pier-tha-lang',
  timesOut: '10:00, 14:00', timesBack: '12:00', seats: 30, fareThb: 60, promptPay: '0812345678',
  contact: 'LINE @sichangboat',
};

function boatOf(owner: string, verify = true) {
  account(owner, 'operator', 'เรือสีชังทัวร์');
  const boat = saveBoat(db, owner, FORM, NOW);
  if (verify) decideBoat(db, boat.id, 'verify', null, NOW, boat.updatedAt);
  return boat;
}

const refused = (code: string, status?: number) => (err: unknown) =>
  err instanceof BoatChatRefused && err.code === code && (status === undefined || err.status === status);

const pushes = (userId: string) => db.prepare(
  'SELECT kind, params, data FROM notifications WHERE user_id = ? ORDER BY created_at',
).all(userId) as { kind: string; params: string; data: string }[];

beforeEach(() => { db = openTestDb(); });

describe('who may speak first', () => {
  test('a traveller writes to a checked boat, and the boat sees the thread', () => {
    const boat = boatOf('u-boat');
    account('u-trav', 'traveller');

    const sent = sendToBoat(db, 'u-trav', boat.id, '  ไป 10:00 หกคน มีที่ไหมคะ  ', NOW);
    assert.equal(sent.body, 'ไป 10:00 หกคน มีที่ไหมคะ');
    assert.equal(sent.from, 'traveller');
    assert.equal(sent.mine, true);

    const list = deskChats(db, 'u-boat');
    assert.equal(list.length, 1);
    assert.equal(list[0].guestName, 'คุณ u-trav');
    assert.equal(list[0].unread, 1);
    assert.equal(list[0].last.body, 'ไป 10:00 หกคน มีที่ไหมคะ');
  });

  test('A BOAT CANNOT WRITE TO SOMEBODY WHO NEVER WROTE TO IT', () => {
    boatOf('u-boat');
    account('u-trav', 'traveller');
    assert.throws(() => replyFromBoat(db, 'u-boat', 'u-trav', 'โปรโมชั่นพิเศษ!', NOW), refused('NOT_FOUND', 404));
  });

  test('a boat the team has not checked takes no first message', () => {
    const boat = boatOf('u-boat', false);
    account('u-trav', 'traveller');
    assert.throws(() => sendToBoat(db, 'u-trav', boat.id, 'hello', NOW), refused('BOAT_NOT_CHECKED', 409));
  });

  test('a boat that does not exist is not found', () => {
    account('u-trav', 'traveller');
    assert.throws(() => sendToBoat(db, 'u-trav', 'no-such-boat', 'hello', NOW), refused('NOT_FOUND', 404));
  });

  test('an owner does not chat with their own boat', () => {
    const boat = boatOf('u-boat');
    assert.throws(() => sendToBoat(db, 'u-boat', boat.id, 'hello', NOW), refused('OWN_BOAT', 400));
  });

  test('an empty or over-long message is refused with its reason', () => {
    const boat = boatOf('u-boat');
    account('u-trav', 'traveller');
    assert.throws(() => sendToBoat(db, 'u-trav', boat.id, '   ', NOW), (err: unknown) =>
      refused('INVALID_MESSAGE', 400)(err) && (err as BoatChatRefused).problem === 'empty');
    assert.throws(() => sendToBoat(db, 'u-trav', boat.id, 'x'.repeat(BOAT_CHAT_MAX_LENGTH + 1), NOW), (err: unknown) =>
      refused('INVALID_MESSAGE', 400)(err) && (err as BoatChatRefused).problem === 'too-long');
  });
});

describe('a thread between the two of them', () => {
  test('the boat answers, the traveller reads it, and both see the same thread in order', () => {
    const boat = boatOf('u-boat');
    account('u-trav', 'traveller');
    sendToBoat(db, 'u-trav', boat.id, 'มีที่หกคนไหม', NOW);
    replyFromBoat(db, 'u-boat', 'u-trav', 'มีครับ 10:00 เหลือ 12 ที่', later(2));

    const mine = travellerThread(db, 'u-trav', boat.id, later(3));
    assert.equal(mine.boat.name, 'เรือสีชังทัวร์');
    assert.equal(mine.boat.contact, 'LINE @sichangboat', 'a checked boat shows its other way to reach it');
    assert.deepEqual(mine.messages.map((m) => [m.from, m.mine]), [['traveller', true], ['boat', false]]);

    const theirs = deskThread(db, 'u-boat', 'u-trav', later(3));
    assert.deepEqual(theirs.messages.map((m) => [m.from, m.mine]), [['traveller', false], ['boat', true]]);
  });

  test('opening a thread reads what the other side wrote, and only that', () => {
    const boat = boatOf('u-boat');
    account('u-trav', 'traveller');
    sendToBoat(db, 'u-trav', boat.id, 'one', NOW);
    sendToBoat(db, 'u-trav', boat.id, 'two', later(1));
    assert.equal(deskChats(db, 'u-boat')[0].unread, 2);

    replyFromBoat(db, 'u-boat', 'u-trav', 'yes', later(2));
    assert.equal(travellerChats(db, 'u-trav')[0].unread, 1);
    // Writing back is not reading: the seller has still not opened the thread.
    assert.equal(deskChats(db, 'u-boat')[0].unread, 2);

    deskThread(db, 'u-boat', 'u-trav', later(3));
    assert.equal(deskChats(db, 'u-boat')[0].unread, 0);
    assert.equal(travellerChats(db, 'u-trav')[0].unread, 1, 'the boat opening it does not read its own reply for the traveller');

    const seen = travellerThread(db, 'u-trav', boat.id, later(4));
    assert.equal(travellerChats(db, 'u-trav')[0].unread, 0);
    assert.equal(seen.messages.find((m) => m.from === 'traveller')?.readAt, later(3).toISOString(), 'the traveller sees when the boat read it');
  });

  test('the seller sees the traveller\'s bookings on this boat beside the thread', () => {
    const boat = boatOf('u-boat');
    account('u-trav', 'traveller');
    const held = holdSeats(db, {
      userId: 'u-trav', crossingId: `boat-${boat.id}-out`, departDate: '2026-12-20', departTime: '10:00',
      seats: 2, pay: 'promptpay', now: NOW,
    });
    assert.ok(held.hold);
    sendToBoat(db, 'u-trav', boat.id, 'โอนแล้วนะคะ', NOW);

    const thread = deskThread(db, 'u-boat', 'u-trav', NOW);
    assert.equal(thread.bookings.length, 1);
    assert.equal(thread.bookings[0].seats, 2);
    assert.equal(thread.bookings[0].pay, 'promptpay');
  });

  test('ANOTHER BOAT CANNOT READ THIS THREAD, AND ANOTHER TRAVELLER HAS NONE', () => {
    const boat = boatOf('u-boat');
    boatOf('u-other');
    account('u-trav', 'traveller');
    account('u-else', 'traveller');
    sendToBoat(db, 'u-trav', boat.id, 'private question', NOW);

    assert.equal(deskChats(db, 'u-other').length, 0);
    assert.throws(() => deskThread(db, 'u-other', 'u-trav', NOW), refused('NOT_FOUND', 404));
    assert.throws(() => replyFromBoat(db, 'u-other', 'u-trav', 'hi', NOW), refused('NOT_FOUND', 404));
    assert.equal(travellerChats(db, 'u-else').length, 0);
    assert.deepEqual(travellerThread(db, 'u-else', boat.id, NOW).messages, []);
  });

  test('a traveller lists every boat they wrote to, newest first', () => {
    const a = boatOf('u-boat');
    const b = boatOf('u-boat2');
    account('u-trav', 'traveller');
    sendToBoat(db, 'u-trav', a.id, 'first', NOW);
    sendToBoat(db, 'u-trav', b.id, 'second', later(5));
    assert.deepEqual(travellerChats(db, 'u-trav').map((c) => c.boatId), [b.id, a.id]);
  });

  test('a boat being checked again keeps its history readable but takes no new first word', () => {
    const boat = boatOf('u-boat');
    account('u-trav', 'traveller');
    sendToBoat(db, 'u-trav', boat.id, 'before', NOW);
    saveBoat(db, 'u-boat', { ...FORM, name: 'เรือใหม่' }, later(1)); // a new name goes back to the team

    const thread = travellerThread(db, 'u-trav', boat.id, later(2));
    assert.equal(thread.messages.length, 1);
    assert.equal(thread.boat.contact, null, 'a boat the team is checking again does not hand out its number');
    assert.equal(thread.boat.open, false);
    assert.throws(() => sendToBoat(db, 'u-trav', boat.id, 'after', later(2)), refused('BOAT_NOT_CHECKED', 409));
    // The boat can still answer the person waiting on it.
    assert.equal(replyFromBoat(db, 'u-boat', 'u-trav', 'กำลังตรวจใหม่ครับ', later(3)).from, 'boat');
  });
});

describe('what is written stays written', () => {
  test('THE DATABASE REFUSES TO REWRITE A MESSAGE', () => {
    const boat = boatOf('u-boat');
    account('u-trav', 'traveller');
    const sent = sendToBoat(db, 'u-trav', boat.id, 'there was room for six', NOW);
    assert.throws(() => db.prepare('UPDATE boat_messages SET body = ? WHERE id = ?').run('there was room for two', sent.id));
    assert.throws(() => db.prepare("UPDATE boat_messages SET from_side = 'boat' WHERE id = ?").run(sent.id));
  });

  test('a message goes with the traveller\'s account, and with the boat', () => {
    const boat = boatOf('u-boat');
    account('u-trav', 'traveller');
    account('u-trav2', 'traveller');
    sendToBoat(db, 'u-trav', boat.id, 'one', NOW);
    sendToBoat(db, 'u-trav2', boat.id, 'two', NOW);

    db.prepare('DELETE FROM users WHERE id = ?').run('u-trav');
    assert.deepEqual(deskChats(db, 'u-boat').map((c) => c.travellerId), ['u-trav2']);

    db.prepare('DELETE FROM boats WHERE id = ?').run(boat.id);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM boat_messages').get() as { n: number }).n, 0);
  });
});

describe('telling the other side', () => {
  test('one push per unread run, and never the words themselves', () => {
    const boat = boatOf('u-boat');
    account('u-trav', 'traveller', 'Mali');
    sendToBoat(db, 'u-trav', boat.id, 'my phone is 0899999999', NOW);
    sendToBoat(db, 'u-trav', boat.id, 'and we are six', later(1));

    const toBoat = pushes('u-boat');
    assert.equal(toBoat.length, 1, 'two quick lines make one push');
    assert.equal(toBoat[0].kind, 'boat_chat_to_boat');
    assert.deepEqual(JSON.parse(toBoat[0].params), { guest: 'Mali' });
    assert.deepEqual(JSON.parse(toBoat[0].data), { screen: 'boatDesk' });
    assert.ok(!toBoat[0].params.includes('0899999999'));

    deskThread(db, 'u-boat', 'u-trav', later(2));
    sendToBoat(db, 'u-trav', boat.id, 'are you there?', later(3));
    assert.equal(pushes('u-boat').length, 2, 'once read, the next message tells them again');

    replyFromBoat(db, 'u-boat', 'u-trav', 'yes', later(4));
    const toTraveller = pushes('u-trav');
    assert.equal(toTraveller.length, 1);
    assert.equal(toTraveller[0].kind, 'boat_chat_to_traveller');
    assert.deepEqual(JSON.parse(toTraveller[0].params), { boat: 'เรือสีชังทัวร์' });
    assert.deepEqual(JSON.parse(toTraveller[0].data), { screen: 'boats' });
  });

  test('a traveller with no name is not announced as ChivarGo', () => {
    const boat = boatOf('u-boat');
    account('u-trav', 'traveller', '   ');
    sendToBoat(db, 'u-trav', boat.id, 'hello', NOW);
    assert.deepEqual(JSON.parse(pushes('u-boat')[0].params), { guest: 'Traveller' });
    assert.equal(deskThread(db, 'u-boat', 'u-trav', NOW).guestName, '-');
  });
});

describe('a sender who will not stop', () => {
  test(`${BOAT_CHAT_HOURLY_LIMIT} messages an hour, then a wait`, () => {
    const boat = boatOf('u-boat');
    account('u-trav', 'traveller');
    for (let i = 0; i < BOAT_CHAT_HOURLY_LIMIT; i++) sendToBoat(db, 'u-trav', boat.id, `m${i}`, later(i));
    assert.throws(() => sendToBoat(db, 'u-trav', boat.id, 'one more', later(BOAT_CHAT_HOURLY_LIMIT)), refused('TOO_MANY_MESSAGES', 429));
    assert.equal(sendToBoat(db, 'u-trav', boat.id, 'next hour', later(61)).body, 'next hour');
  });
});
