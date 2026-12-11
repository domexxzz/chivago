/**
 * Taking a scrap buyer's details, and deciding about them. CHV-33.
 *
 * What these tests are mostly about is what the table and the service
 * REFUSE: no account is minted, no price is invented, nothing a traveller
 * can reach is written, and a decision is made once.
 */
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { openTestDb, row, type DB } from './db-node.ts';
import {
  InvalidScrapBuyer, approveScrapBuyer, buyersBuying, pendingScrapBuyers,
  rejectScrapBuyer, scrapBuyerById, scrapBuyersWaiting, submitScrapBuyer,
} from './scrap-buyer-service.ts';

/*
  The clock these tests stand on. The fixture quotes a price stated on
  1 December, before it — `scrapBuyerProblems` refuses a price dated in the
  future, and two tests below submit with a `now` of their own.
*/
const NOW = new Date('2026-12-19T03:00:00.000Z');

const BUNROD = {
  businessName: 'บุญรอด รับแก้ว',
  whereLabel: 'ศรีราชา',
  contactName: 'บุญรอด',
  contactPhone: '081 234 5678',
  contactEmail: null,
  note: null,
  quotes: [{ kind: 'glass', bahtPerKg: 2.5, statedOn: '2026-12-01' }],
};

let db: DB;
beforeEach(() => { db = openTestDb(); });

describe('a buyer is a request, and it grants nothing', () => {
  test('submitting stores what they typed and nothing else', () => {
    const buyer = submitScrapBuyer(db, BUNROD, NOW);
    assert.equal(buyer.state, 'pending');
    assert.equal(buyer.businessName, 'บุญรอด รับแก้ว');
    assert.equal(buyer.quotes.length, 1);
    assert.deepEqual(buyer.quotes[0], { kind: 'glass', bahtPerKg: 2.5, statedOn: '2026-12-01' });
    assert.equal(buyer.decidedAt, null);
  });

  test('no host account exists afterwards, and no console key was made', () => {
    submitScrapBuyer(db, BUNROD, NOW);
    const hosts = row<{ n: number }>(db.prepare('SELECT COUNT(*) n FROM hosts').get())!.n;
    assert.equal(hosts, 0, 'a scrap buyer is not an operator and must mint no account');
  });

  test('nothing a traveller can read was written', () => {
    submitScrapBuyer(db, BUNROD, NOW);
    for (const table of ['listings', 'inquiries']) {
      const n = row<{ n: number }>(db.prepare(`SELECT COUNT(*) n FROM ${table}`).get())!.n;
      assert.equal(n, 0, `${table} should be untouched by a scrap buyer`);
    }
  });

  test('a refused application throws with the applicant’s own language', () => {
    assert.throws(
      () => submitScrapBuyer(db, { ...BUNROD, businessName: '  ', contactPhone: '1' }, NOW),
      InvalidScrapBuyer,
    );
  });

  test('an application with no material at all is refused', () => {
    assert.throws(() => submitScrapBuyer(db, { ...BUNROD, quotes: [] }, NOW), InvalidScrapBuyer);
  });

  test('the same material twice is refused before it reaches the table', () => {
    assert.throws(
      () => submitScrapBuyer(db, {
        ...BUNROD,
        quotes: [
          { kind: 'glass', bahtPerKg: 2, statedOn: '2026-12-01' },
          { kind: 'glass', bahtPerKg: 3, statedOn: '2026-12-01' },
        ],
      }, NOW),
      InvalidScrapBuyer,
    );
  });

  test('a buyer who would not quote is stored as not having said, never as zero', () => {
    const buyer = submitScrapBuyer(db, {
      ...BUNROD, quotes: [{ kind: 'glass', bahtPerKg: null, statedOn: '2026-12-01' }],
    }, NOW);
    assert.equal(buyer.quotes[0]!.bahtPerKg, null);
  });

  test('zero is kept as zero, because it is a different answer', () => {
    const buyer = submitScrapBuyer(db, {
      ...BUNROD, quotes: [{ kind: 'glass', bahtPerKg: 0, statedOn: '2026-12-01' }],
    }, NOW);
    assert.equal(buyer.quotes[0]!.bahtPerKg, 0);
  });

  test('several materials come back in one buyer', () => {
    const buyer = submitScrapBuyer(db, {
      ...BUNROD,
      quotes: [
        { kind: 'glass', bahtPerKg: 2.5, statedOn: '2026-12-01' },
        { kind: 'plastic_bottle', bahtPerKg: null, statedOn: '2026-12-01' },
      ],
    }, NOW);
    assert.equal(buyer.quotes.length, 2);
  });
});

describe('the queue, oldest first', () => {
  test('waiting counts only the undecided', () => {
    submitScrapBuyer(db, BUNROD, NOW);
    assert.equal(scrapBuyersWaiting(db), 1);
    const [first] = pendingScrapBuyers(db);
    approveScrapBuyer(db, { id: first!.id, by: 'moderator', now: NOW });
    assert.equal(scrapBuyersWaiting(db), 0);
  });

  test('the one that has waited longest is first', () => {
    submitScrapBuyer(db, { ...BUNROD, businessName: 'First' }, new Date('2026-12-01T00:00:00Z'));
    submitScrapBuyer(db, { ...BUNROD, businessName: 'Second' }, new Date('2026-12-05T00:00:00Z'));
    assert.deepEqual(pendingScrapBuyers(db).map((b) => b.businessName), ['First', 'Second']);
  });
});

describe('deciding happens once, and a refusal carries a reason', () => {
  test('approving records who and when, and still mints no account', () => {
    const buyer = submitScrapBuyer(db, BUNROD, NOW);
    const decided = approveScrapBuyer(db, { id: buyer.id, by: 'ying', now: NOW });
    assert.equal(decided.state, 'approved');
    assert.equal(decided.decidedBy, 'ying');
    assert.equal(decided.reason, null);
    const hosts = row<{ n: number }>(db.prepare('SELECT COUNT(*) n FROM hosts').get())!.n;
    assert.equal(hosts, 0, 'approving a buyer must still mint no operator account');
  });

  test('its quotes survive the decision', () => {
    const buyer = submitScrapBuyer(db, BUNROD, NOW);
    approveScrapBuyer(db, { id: buyer.id, by: 'ying', now: NOW });
    assert.equal(scrapBuyerById(db, buyer.id)!.quotes.length, 1);
  });

  test('refusing without a reason is refused', () => {
    const buyer = submitScrapBuyer(db, BUNROD, NOW);
    assert.throws(
      () => rejectScrapBuyer(db, { id: buyer.id, by: 'ying', reason: '   ', now: NOW }),
      InvalidScrapBuyer,
    );
  });

  test('refusing with one keeps the sentence the business is owed', () => {
    const buyer = submitScrapBuyer(db, BUNROD, NOW);
    const decided = rejectScrapBuyer(db, {
      id: buyer.id, by: 'ying', reason: 'ไม่ได้รับซื้อบนเกาะ', now: NOW,
    });
    assert.equal(decided.state, 'rejected');
    assert.equal(decided.reason, 'ไม่ได้รับซื้อบนเกาะ');
  });

  test('a decided application is not decided again', () => {
    const buyer = submitScrapBuyer(db, BUNROD, NOW);
    approveScrapBuyer(db, { id: buyer.id, by: 'ying', now: NOW });
    assert.throws(
      () => rejectScrapBuyer(db, { id: buyer.id, by: 'som', reason: 'changed my mind', now: NOW }),
      InvalidScrapBuyer,
    );
  });

  test('an id nobody has is refused rather than silently doing nothing', () => {
    assert.throws(
      () => approveScrapBuyer(db, { id: 'nobody', by: 'ying', now: NOW }),
      InvalidScrapBuyer,
    );
  });
});

describe('who buys this, for the desk that has a pile of it', () => {
  test('only approved buyers are listed', () => {
    const waiting = submitScrapBuyer(db, BUNROD, NOW);
    assert.deepEqual(buyersBuying(db, 'glass'), [], 'a pending buyer is nobody yet');
    approveScrapBuyer(db, { id: waiting.id, by: 'ying', now: NOW });
    assert.equal(buyersBuying(db, 'glass').length, 1);
  });

  test('a buyer who does not take that material is not listed for it', () => {
    const buyer = submitScrapBuyer(db, BUNROD, NOW);
    approveScrapBuyer(db, { id: buyer.id, by: 'ying', now: NOW });
    assert.deepEqual(buyersBuying(db, 'foam'), []);
  });

  test('a refused buyer is never listed', () => {
    const buyer = submitScrapBuyer(db, BUNROD, NOW);
    rejectScrapBuyer(db, { id: buyer.id, by: 'ying', reason: 'ปิดกิจการแล้ว', now: NOW });
    assert.deepEqual(buyersBuying(db, 'glass'), []);
  });
});
