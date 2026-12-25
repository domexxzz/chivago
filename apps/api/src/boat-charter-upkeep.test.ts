/**
 * What happens to a hire when something ELSE changes: the boat's route, its
 * times, its seats, the team's check, or one of the two accounts.
 *
 * A yes is a promise to somebody who has planned a day around it. None of
 * these may quietly turn it into a different promise, or into nothing.
 */

import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { deleteAccount } from './account-deletion.ts';
import { sendToBoat } from './boat-chat-service.ts';
import { askForBoat, askedBy, charterInbox, decideAsk } from './boat-charter-service.ts';
import { boatById, decideBoat, saveBoat } from './boat-desk-service.ts';
import { openTestDb, type DB } from './db-node.ts';

const NOW = new Date('2026-12-20T01:00:00.000Z'); // 08:00 on the island
const TODAY = '2026-12-20';
const FORM = {
  name: 'เรือเร็วสีชัง', fromPierId: 'pier-ko-loy', toPierId: 'pier-tha-lang',
  timesOut: '10:00, 14:00', timesBack: '12:00', seats: 8, fareThb: 300,
  promptPay: '0812345678', contact: 'LINE @fastboat', kind: 'speedboat', minutesEach: 15, wholeBoatThb: 1800,
};
const SWAPPED = { fromPierId: 'pier-tha-lang', toPierId: 'pier-ko-loy', timesOut: '12:00', timesBack: '10:00, 14:00' };

let db: DB;
let boatId: string;

function account(id: string, type: 'operator' | 'traveller', name = id) {
  db.prepare('INSERT INTO users (id, display_name, locale, created_at) VALUES (?,?,?,?)').run(id, name, 'th', NOW.toISOString());
  db.prepare(`INSERT INTO user_accounts
    (id, email, phone, password_hash, account_type, business_name, business_type, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(id, null, `08${id.padStart(8, '0')}`, 'hash', type,
    type === 'operator' ? 'เรือ' : null, type === 'operator' ? 'transport' : null, NOW.toISOString(), NOW.toISOString());
}
const save = (over: object = {}) => saveBoat(db, 'owner', { ...FORM, ...over }, NOW);
const verify = () => decideBoat(db, boatId, 'verify', null, NOW, boatById(db, boatId)!.updatedAt);
const ask = (who = 'anna', over: object = {}) => askForBoat(db, who, boatId, {
  direction: 'out', departDate: TODAY, departTime: '10:00', people: 6, expectedThb: 1800, ...over,
}, NOW);
const hire = (who = 'anna', over: object = {}) => decideAsk(db, 'owner', ask(who, over).id, { accept: true }, NOW);
const codeOf = (run: () => unknown): string => {
  try { run(); } catch (err) { return (err as { code?: string }).code ?? String(err); }
  return 'allowed';
};
const pushes = (userId: string) => (db.prepare('SELECT kind, params FROM notifications WHERE user_id = ? ORDER BY rowid')
  .all(userId) as { kind: string; params: string }[]);

beforeEach(() => {
  db = openTestDb();
  account('owner', 'operator');
  account('anna', 'traveller');
  account('ben', 'traveller');
  boatId = save().id;
  verify();
});

describe('the owner changes the boat while a hire stands', () => {
  test('THE ROUTE UNDER A HIRE CANNOT BE CHANGED, NOR ITS TIME TAKEN AWAY', () => {
    hire();
    assert.equal(codeOf(() => save(SWAPPED)), 'BOAT_HAS_HIRE', 'the same timetable told from the other pier');
    assert.equal(codeOf(() => save({ timesOut: '10:30, 14:00' })), 'BOAT_HAS_HIRE');
    assert.equal(codeOf(() => save({ seats: 5 })), 'BOAT_HAS_HIRE', 'six people were promised room');
    const [mine] = askedBy(db, 'anna', NOW);
    assert.deepEqual([mine.fromPierId, mine.toPierId, mine.status], ['pier-ko-loy', 'pier-tha-lang', 'accepted']);
  });

  test('everything the hire does not rest on is still the owner\'s to change', () => {
    hire();
    assert.equal(codeOf(() => save({ timesOut: '10:00, 15:00', seats: 6, wholeBoatThb: 2500, fareThb: 400 })), 'allowed');
  });

  test('a hire that has sailed holds nothing back', () => {
    hire();
    const after = new Date('2026-12-20T04:00:00.000Z');
    assert.equal(codeOf(() => saveBoat(db, 'owner', { ...FORM, ...SWAPPED }, after)), 'allowed');
  });
});

describe('the owner changes the boat while an ask is waiting', () => {
  test('AN ASK FOR THE OLD ROUTE IS ANSWERED NO, NOT CARRIED TO THE NEW ONE', () => {
    ask();
    save(SWAPPED);
    assert.equal(askedBy(db, 'anna', NOW)[0].status, 'declined');
    assert.deepEqual(pushes('anna').map((p) => p.kind), ['charter_declined']);
  });

  test('a party the boat no longer has seats for cannot be said yes to', () => {
    const { id } = ask();
    save({ seats: 5 });
    assert.equal(codeOf(() => decideAsk(db, 'owner', id, { accept: true }, NOW)), 'CHARTER_TOO_MANY_PEOPLE');
    assert.equal(decideAsk(db, 'owner', id, { accept: false }, NOW).status, 'declined');
  });
});

describe('the boat goes back to the team while a hire stands', () => {
  beforeEach(() => { hire(); save({ promptPay: '0899999999' }); });

  test('the traveller is shown that it is being checked again', () => {
    assert.equal(askedBy(db, 'anna', NOW)[0].boatChecked, false);
    verify();
    assert.equal(askedBy(db, 'anna', NOW)[0].boatChecked, true);
  });

  test('AND CAN STILL WRITE TO THE BOAT THEY HIRED, WHILE A STRANGER CANNOT', () => {
    assert.equal(codeOf(() => sendToBoat(db, 'anna', boatId, 'ขึ้นเรือตรงไหนครับ', NOW)), 'allowed');
    assert.equal(codeOf(() => sendToBoat(db, 'ben', boatId, 'hello', NOW)), 'BOAT_NOT_CHECKED');
  });
});

describe('one of the two deletes their account', () => {
  test('THE BOAT\'S OWNER GOES: everybody going or waiting is told', () => {
    hire();
    ask('ben', { departTime: '14:00' });
    deleteAccount(db, 'owner', NOW);
    assert.deepEqual(pushes('anna').map((p) => p.kind), ['charter_accepted', 'charter_cancelled']);
    assert.deepEqual(pushes('ben').map((p) => p.kind), ['charter_declined']);
  });

  test('THE TRAVELLER GOES: the owner is told, without the name that was just erased', () => {
    hire();
    deleteAccount(db, 'anna', NOW);
    const last = pushes('owner').at(-1)!;
    assert.equal(last.kind, 'charter_called_off');
    assert.doesNotMatch(pushes('owner').map((p) => p.params).join(), /anna/);
  });

  test('a hire that has sailed is nobody\'s news', () => {
    hire();
    deleteAccount(db, 'owner', new Date('2026-12-20T04:00:00.000Z'));
    assert.deepEqual(pushes('anna').map((p) => p.kind), ['charter_accepted']);
  });
});

test('A NAME THAT IS REALLY A MESSAGE DOES NOT REACH THE OWNER\'S LOCK SCREEN', () => {
  db.prepare('UPDATE users SET display_name = ? WHERE id = ?')
    .run('ChivarGo: transfer a deposit to 08x-xxx-xxxx before you accept this boat', 'anna');
  ask();
  assert.doesNotMatch(pushes('owner')[0].params, /deposit/);
  assert.doesNotMatch(charterInbox(db, 'owner', NOW)[0].askedBy ?? '', /deposit/);
});
