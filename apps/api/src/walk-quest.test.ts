/**
 * SG-13, the quest that is a walk, from the pier to the reviewer's page - and
 * SG-12 beside it, because both are done by each person for themselves.
 */
import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { ACTIVE_QUESTS, SEED_HOSTS, SEED_PLACES } from '@chivago/core';

import { seedArea } from './area-opening.ts';
import { checkIn } from './checkin-service.ts';
import { openTestDb, type DB } from './db-node.ts';
import { createParty, joinParty } from './party-service.ts';
import { arriveOnQuest } from './quest-arrival.ts';
import { getProgress, joinQuest, resolveVerification, submitProof } from './quest-service.ts';
import { reviewItem } from './review-service.ts';
import { ensureWallet, reverseMovement } from './wallet-service.ts';

const HOST = SEED_HOSTS.sichangTeam!.id;
const WALK = ACTIVE_QUESTS.find((q) => q.code === 'SG-13')!;
const CUP = ACTIVE_QUESTS.find((q) => q.code === 'SG-12')!;
const CLEANUP = ACTIVE_QUESTS.find((q) => q.code === 'SG-03')!;
const PHOTOS = [{ uri: 'file://p.jpg', lat: null, lng: null, takenAt: null }];

/** Minutes after ten in the morning on the island, on a day that never moves. */
const at = (minutes: number) => new Date(Date.UTC(2026, 11, 20, 3, minutes));
const where = (placeId: string) => {
  const { lat, lng } = SEED_PLACES.find((p) => p.id === placeId)!;
  return { lat, lng };
};

let db: DB;
const checkInAt = (placeId: string, minutes: number, userId = 'u1') =>
  checkIn(db, { userId, placeId, now: at(minutes), ...where(placeId) });
const arrive = (quest: { id: string; lat: number; lng: number }, minutes: number, userId = 'u1') => {
  joinQuest(db, userId, quest.id, at(minutes));
  return arriveOnQuest(db, userId, quest.id, { lat: quest.lat, lng: quest.lng }, at(minutes));
};
const send = (questId: string, minutes: number, weightKg: number | null = null) =>
  submitProof(db, 'u1', questId, { photos: PHOTOS, weightKg }, at(minutes));
const checksOf = (proofId: string) => reviewItem(db, HOST, proofId)!.checks;
const walkOf = (proofId: string) => checksOf(proofId).find((c) => c.key === 'walk')!;

beforeEach(() => {
  delete process.env.CHIVAGO_FENCE_OFF;
  db = openTestDb();
  seedArea(db, 'koh-sichang');
  for (const id of ['u1', 'u2']) {
    db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?,?,?)').run(id, id, at(0).toISOString());
    ensureWallet(db, id);
  }
});
afterEach(() => { delete process.env.CHIVAGO_FENCE_OFF; });

describe('the walk from the pier to the palace', () => {
  test('checking in at the pier and arriving on the quest is all it takes', () => {
    checkInAt('sc-pier', 0);
    arrive(WALK, 32);
    const { proofId } = send(WALK.id, 45);
    assert.equal(walkOf(proofId).status, 'pass');
    assert.equal(walkOf(proofId).params.metres, 1620);
  });

  test('a stop on the way is the same walk', () => {
    checkInAt('sc-pier', 0);
    checkInAt('sc-marinestation', 25);
    arrive(WALK, 40);
    const walk = walkOf(send(WALK.id, 55).proofId);
    assert.equal(walk.status, 'pass');
    assert.ok(Number(walk.params.metres) > 1600);
  });

  test('checking in on the palace page first loses nothing', () => {
    checkInAt('sc-pier', 0);
    checkInAt('sc-palace', 30);
    arrive(WALK, 32);
    assert.equal(walkOf(send(WALK.id, 45).proofId).status, 'pass');
  });

  test('a ride is not a walk, and the reviewer is told that none was measured', () => {
    checkInAt('sc-pier', 0);
    arrive(WALK, 8);
    const walk = walkOf(send(WALK.id, 20).proofId);
    assert.equal(walk.status, 'unknown');
    assert.equal(walk.detailKey, 'walkNone');
  });

  test('only the last stretch on foot is a warning', () => {
    checkInAt('sc-marinestation', 0);
    arrive(WALK, 12);
    const walk = walkOf(send(WALK.id, 25).proofId);
    assert.equal(walk.status, 'warn');
    assert.equal(walk.params.metres, 530);
  });

  test('a proof that waited for signal until the next day still has its walk', () => {
    checkInAt('sc-pier', 0);
    arrive(WALK, 32);
    assert.equal(walkOf(send(WALK.id, 24 * 60).proofId).status, 'pass');
  });

  test('turned down once, a walk made the next day is the one that counts', () => {
    arrive(WALK, 0);
    const first = send(WALK.id, 12).proofId;
    assert.equal(walkOf(first).detailKey, 'walkNone');
    resolveVerification(db, {
      userId: 'u1', questId: WALK.id, proofId: first, approved: false, reasonKey: 'no_work_shown',
    });
    const nextDay = 24 * 60;
    checkInAt('sc-pier', nextDay);
    checkInAt('sc-palace', nextDay + 32);
    assert.equal(walkOf(send(WALK.id, nextDay + 45).proofId).status, 'pass');
  });

  test('yesterday\'s walk and another person\'s walk are not this one', () => {
    checkInAt('sc-pier', -24 * 60);
    checkInAt('sc-palace', -24 * 60 + 32);
    checkInAt('sc-pier', 0, 'u2');
    checkInAt('sc-palace', 32, 'u2');
    arrive(WALK, 40);
    assert.equal(walkOf(send(WALK.id, 55).proofId).status, 'unknown');
  });

  test('a walk that was taken back does not count', () => {
    checkInAt('sc-pier', 0);
    arrive(WALK, 32);
    const { proofId } = send(WALK.id, 45);
    const leg = db.prepare("SELECT source_ref FROM ledger WHERE kind = 'walk'").get() as unknown as { source_ref: string };
    reverseMovement(db, { userId: 'u1', originalSourceRef: leg.source_ref, reason: 'test' });
    assert.equal(walkOf(proofId).status, 'unknown');
  });

  test('with the location checks off, the metres are shown and nothing is vouched for', () => {
    process.env.CHIVAGO_FENCE_OFF = '1';
    checkInAt('sc-pier', 0);
    arrive(WALK, 2);
    const walk = walkOf(send(WALK.id, 3).proofId);
    assert.equal(walk.status, 'unknown');
    assert.equal(walk.detailKey, 'walkUnchecked');
    assert.equal(walk.params.metres, 1620);
  });

  test('arriving on any other quest checks nobody in', () => {
    arrive(CLEANUP, 0);
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM ledger WHERE kind = 'checkin'").get() as unknown as { n: number }).n, 0);
  });
});

describe('what each person does for themselves', () => {
  const together = (quest: { id: string; lat: number; lng: number }) => {
    const { code } = createParty(db, 'u1', 'Crew', at(-60));
    joinParty(db, 'u2', code, at(-59));
    arrive(quest, 0);
    arrive(quest, 1, 'u2');
    return send(quest.id, 12);
  };

  for (const quest of [CUP, WALK]) {
    test(`one proof of ${quest.code} does not finish it for the party`, () => {
      assert.deepEqual(together(quest).partyPresent, []);
      assert.equal(getProgress(db, 'u2', quest.id)!.stage, 'arrived');
    });
  }

  test('a clean-up is still shared', () => {
    assert.deepEqual(together(CLEANUP).partyPresent.map((m) => m.userId), ['u2']);
  });
});

describe('a weight on a quest that weighs nothing', () => {
  const weightOf = (proofId: string) =>
    (db.prepare('SELECT weight_kg FROM proofs WHERE id = ?').get(proofId) as unknown as { weight_kg: number | null }).weight_kg;

  test('is not kept, whatever an older app sends', () => {
    arrive(CUP, 0);
    const { proofId } = send(CUP.id, 12, 3.5);
    assert.equal(weightOf(proofId), null);
    assert.ok(!checksOf(proofId).some((c) => c.key === 'weight' || c.key === 'walk'));
  });

  test('is kept on a clean-up', () => {
    arrive(CLEANUP, 0);
    const { proofId } = send(CLEANUP.id, 12, 3.5);
    assert.equal(weightOf(proofId), 3.5);
    assert.ok(checksOf(proofId).some((c) => c.key === 'weight'));
  });
});
