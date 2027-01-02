import { strict as assert } from 'node:assert';
import { test, describe, beforeEach } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import {
  applyMovement, awardQuestReward, ensureWallet, getBalances, getExp, getLedger, reverseMovement,
} from './wallet-service.ts';
import { inbox } from './notification-service.ts';
import { arriveAtQuest, distanceMetres, getProgress, InvalidTransition, joinQuest, OutsideGeofence, questCountsFor, resolveVerification, submitProof, TooSoonAfterArrival } from './quest-service.ts';
import { FixTooCoarse, MockedLocation } from './presence-service.ts';
import { travelEventsFor, travelJournalFor } from './travel-event-service.ts';

let db: DB;
const USER = 'u1';
const QUEST = 'q1';
/** Chaweng Beach - the real site for BC-04. */
const SITE = { lat: 9.5357, lng: 100.0617 };
const PHOTO = [{ uri: 'file://p1.jpg', lat: SITE.lat, lng: SITE.lng, takenAt: '2026-10-14T03:00:00Z' }];

beforeEach(() => {
  db = openTestDb();
  const now = new Date().toISOString();
  db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?,?,?)').run(USER, 'John', now);
  ensureWallet(db, USER);
  // Opening balance goes through the ledger like every other movement, so
  // the fixture exercises the same path production does.
  applyMovement(db, {
    userId: USER, label: 'Opening', host: 'Test', amount: 1240,
    currency: 'green', kind: 'adjustment', sourceRef: `test:opening:${USER}`,
  });
  db.prepare('INSERT INTO hosts (id, name, type) VALUES (?,?,?)').run(
    'h1', 'Samui Municipality', 'municipality');
  db.prepare(
    `INSERT INTO quests (id, code, name_en, name_th, where_label, duration, reward_points,
       host_id, kind, lat, lng, geofence_radius_m)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(QUEST, 'BC-04', 'Beach Cleanup', 'x', 'Chaweng Beach', '45 min', 150,
        'h1', 'today', SITE.lat, SITE.lng, 250);
});

/** Fifteen minutes from now: past the dwell floor, so a proof is not a drive-by. */
const afterDwell = () => new Date(Date.now() + 15 * 60_000);

const runToVerification = () => {
  joinQuest(db, USER, QUEST);
  arriveAtQuest(db, USER, QUEST, SITE);
  return submitProof(db, USER, QUEST, { photos: PHOTO, weightKg: 4.2 }, afterDwell());
};

describe('a count stands beside the weight, and neither stands in for the other', () => {
  const wholeItemsOf = (proofId: string) =>
    (db.prepare('SELECT whole_items FROM proofs WHERE id = ?').get(proofId) as
      unknown as { whole_items: number | null }).whole_items;

  test('A BAG CAN BE WEIGHED AND COUNTED IN THE SAME BREATH', () => {
    joinQuest(db, USER, QUEST);
    arriveAtQuest(db, USER, QUEST, SITE);
    const { proofId } = submitProof(
      db, USER, QUEST, { photos: PHOTO, weightKg: 4.2, wholeItems: 31 }, afterDwell());

    const row = db.prepare('SELECT weight_kg, whole_items FROM proofs WHERE id = ?')
      .get(proofId) as unknown as { weight_kg: number; whole_items: number };
    assert.equal(row.weight_kg, 4.2);
    assert.equal(row.whole_items, 31,
      'the count has to survive the write: the bag is tipped after it is weighed, '
      + 'and nothing can recover how many were unbroken from the kilograms');
  });

  test('NOT COUNTING IS NOT THE SAME ANSWER AS COUNTING NONE', () => {
    joinQuest(db, USER, QUEST);
    arriveAtQuest(db, USER, QUEST, SITE);
    const silent = submitProof(db, USER, QUEST, { photos: PHOTO, weightKg: 1 }, afterDwell());
    assert.equal(wholeItemsOf(silent.proofId), null,
      'a proof whose submitter never counted says so with null, not with a zero '
      + 'that would read as "counted, none whole"');
  });

  test('COUNTING AND FINDING NONE IS A NUMBER, AND IT IS KEPT', () => {
    joinQuest(db, USER, QUEST);
    arriveAtQuest(db, USER, QUEST, SITE);
    const counted = submitProof(
      db, USER, QUEST, { photos: PHOTO, weightKg: 1, wholeItems: 0 }, afterDwell());
    assert.equal(wholeItemsOf(counted.proofId), 0);
  });

  test('a negative count is refused rather than stored', () => {
    joinQuest(db, USER, QUEST);
    arriveAtQuest(db, USER, QUEST, SITE);
    assert.throws(
      () => submitProof(
        db, USER, QUEST, { photos: PHOTO, weightKg: 1, wholeItems: -1 }, afterDwell()),
      'fewer than none came out whole is a typo, and the table says so itself');
  });
});

/**
 * The ledger without the fixture's opening grant.
 *
 * The opening balance is a real movement now, so it writes a real row. These
 * tests are about what the code under test added, not about the fixture.
 */
const movements = (user = USER) =>
  getLedger(db, user).filter((e) => !e.sourceRef.startsWith('test:opening'));
describe('haversine distance', () => {
  test('zero for the same point', () => {
    assert.equal(Math.round(distanceMetres(SITE, SITE)), 0);
  });

  test('matches a known Samui separation', () => {
    // Chaweng Beach to Fisherman's Village is roughly 2.4 km.
    const d = distanceMetres(SITE, { lat: 9.5573, lng: 100.0596 });
    assert.ok(d > 2200 && d < 2600, `got ${Math.round(d)} m`);
  });

  test('is symmetric', () => {
    const a = { lat: 9.5357, lng: 100.0617 };
    const b = { lat: 9.4611, lng: 99.9908 };
    assert.ok(Math.abs(distanceMetres(a, b) - distanceMetres(b, a)) < 0.001);
  });
});

describe('the happy path', () => {
  test('join -> arrive -> proof -> verified -> points', () => {
    const joined = joinQuest(db, USER, QUEST);
    assert.equal(joined.stage, 'joined');
    assert.ok(joined.joinedAt);

    const arrived = arriveAtQuest(db, USER, QUEST, SITE);
    assert.equal(arrived.stage, 'arrived');

    const { progress, proofId } = submitProof(db, USER, QUEST, { photos: PHOTO, weightKg: 4.2 }, afterDwell());
    assert.equal(progress.stage, 'host_verification');

    assert.equal(getBalances(db, USER).green, 1240, 'no points before the host verifies');

    const result = resolveVerification(db, {
      userId: USER, questId: QUEST, proofId, approved: true,
    });
    assert.equal(result.progress.stage, 'complete');
    assert.equal(result.pointsAwarded, 150);
    assert.equal(getBalances(db, USER).green, 1390);
    assert.equal(getLedger(db, USER)[0]!.host, 'Samui Municipality');
    assert.equal(travelEventsFor(db, USER).filter((event) => event.type === 'QUEST_COMPLETED').length, 1);
    assert.equal(travelJournalFor(db, USER).filter((entry) => entry.kind === 'verified_quest').length, 1);
  });

  test('a Koh Sichang quest completes through real GPS, proof and host approval, then grants EXP only', () => {
    const questId = 'q-sg-explorer';
    db.prepare(
      `INSERT INTO quests (id, code, name_en, name_th, where_label, duration,
         reward_points, reward_exp, reward_currency, host_id, kind, lat, lng, geofence_radius_m)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(questId, 'SG-01', 'Sichang Explorer', 'นักสำรวจเกาะสีชัง', 'Koh Sichang',
      'Pilot schedule', 0, 150, 'trip', 'h1', 'today', SITE.lat, SITE.lng, 250);

    assert.equal(joinQuest(db, USER, questId).stage, 'joined');
    assert.equal(arriveAtQuest(db, USER, questId, SITE).stage, 'arrived');
    const { proofId, progress } = submitProof(
      db, USER, questId, { photos: PHOTO, weightKg: null }, afterDwell(),
    );
    assert.equal(progress.stage, 'host_verification');
    assert.equal(getExp(db, USER), 1240, 'no EXP before host approval');

    const result = resolveVerification(db, {
      userId: USER, questId, proofId, approved: true,
    });
    assert.equal(result.progress.stage, 'complete');
    assert.equal(getBalances(db, USER).trip, 0, 'the EXP quest must not invent Trip Points');
    assert.equal(getBalances(db, USER).green, 1240, 'the EXP quest must not invent Green Points');
    assert.equal(getExp(db, USER), 1390);
    assert.equal(movements()[0]?.exp, 150);
  });
});

describe('the client cannot award itself points', () => {
  test('submitting proof alone pays nothing', () => {
    runToVerification();
    assert.equal(getBalances(db, USER).green, 1240);
    assert.equal(movements().length, 0);
  });

  test('a repeated host callback pays once', () => {
    const { proofId } = runToVerification();
    const args = { userId: USER, questId: QUEST, proofId, approved: true };
    const first = resolveVerification(db, args);
    assert.equal(first.pointsAwarded, 150);
    // A second callback is now an invalid transition out of `complete`.
    assert.throws(() => resolveVerification(db, args), InvalidTransition);
    assert.equal(getBalances(db, USER).green, 1390, 'paid exactly once');
  });

  test('withdrawing a verified reward also withdraws its journal projection, but keeps the audit event', () => {
    const { proofId } = runToVerification();
    resolveVerification(db, { userId: USER, questId: QUEST, proofId, approved: true });
    assert.equal(travelJournalFor(db, USER).filter((entry) => entry.kind === 'verified_quest').length, 1);

    reverseMovement(db, {
      userId: USER,
      originalSourceRef: `quest:${QUEST}:user:${USER}`,
      reason: 'verification withdrawn',
    });
    assert.equal(travelJournalFor(db, USER).length, 0);
    const event = travelEventsFor(db, USER).find((entry) => entry.type === 'QUEST_COMPLETED');
    assert.ok(event?.invalidatedAt, 'the immutable audit event should be marked invalidated');
  });
});

describe('the second signal on the site', () => {
  test('proof a minute after arriving is a drive-by, and is refused', () => {
    joinQuest(db, USER, QUEST);
    arriveAtQuest(db, USER, QUEST, SITE);
    assert.throws(
      () => submitProof(db, USER, QUEST, { photos: PHOTO, weightKg: 4.2 }, new Date(Date.now() + 60_000)),
      TooSoonAfterArrival,
    );
    assert.equal(getProgress(db, USER, QUEST)!.stage, 'arrived', 'nothing moved');
  });

  test('proof with a position outside the site is refused even after the dwell', () => {
    joinQuest(db, USER, QUEST);
    arriveAtQuest(db, USER, QUEST, SITE);
    const namuang = { lat: 9.4611, lng: 99.9908 };
    assert.throws(
      () => submitProof(db, USER, QUEST, { photos: PHOTO, weightKg: 4.2, position: namuang }, afterDwell()),
      OutsideGeofence,
    );
  });

  test('proof with a second in-fence position, after the dwell, goes to the host', () => {
    joinQuest(db, USER, QUEST);
    arriveAtQuest(db, USER, QUEST, { ...SITE, accuracyM: 9 });
    const { progress } = submitProof(db, USER, QUEST, { photos: PHOTO, weightKg: 4.2, position: { ...SITE, accuracyM: 11 } }, afterDwell());
    assert.equal(progress.stage, 'host_verification');
  });

  test('arrival on a simulated fix is refused, and the stage does not move', () => {
    joinQuest(db, USER, QUEST);
    assert.throws(() => arriveAtQuest(db, USER, QUEST, { ...SITE, mocked: true }), MockedLocation);
    assert.equal(getProgress(db, USER, QUEST)!.stage, 'joined');
  });

  test('arrival on a fix wider than the site is refused', () => {
    joinQuest(db, USER, QUEST);
    assert.throws(() => arriveAtQuest(db, USER, QUEST, { ...SITE, accuracyM: 600 }), FixTooCoarse);
  });
});

describe('geofence', () => {
  test('arrival inside the radius succeeds', () => {
    joinQuest(db, USER, QUEST);
    // ~100 m north of the site.
    const nearby = { lat: SITE.lat + 0.0009, lng: SITE.lng };
    assert.equal(arriveAtQuest(db, USER, QUEST, nearby).stage, 'arrived');
  });

  test('arrival from the other side of the island is refused', () => {
    joinQuest(db, USER, QUEST);
    const namuang = { lat: 9.4611, lng: 99.9908 };
    assert.throws(() => arriveAtQuest(db, USER, QUEST, namuang), OutsideGeofence);
    assert.equal(getProgress(db, USER, QUEST)!.stage, 'joined', 'stage unchanged');
  });

  test('the refusal names the distance so the UI can explain it', () => {
    joinQuest(db, USER, QUEST);
    try {
      arriveAtQuest(db, USER, QUEST, { lat: 9.4611, lng: 99.9908 });
      assert.fail('should have thrown');
    } catch (err) {
      assert.ok(err instanceof OutsideGeofence);
      assert.equal(err.radiusM, 250);
      assert.ok(err.distanceM > 250);
    }
  });
});

/**
 * The trial switch at arrival and proof. With the fence open the app sends no
 * position at all, so a null one must be taken - and that must be the only
 * way a null one is taken.
 */
describe('arrival and proof with the fence open', () => {
  const withFenceOff = <T>(run: () => T): T => {
    const before = process.env.CHIVAGO_FENCE_OFF;
    process.env.CHIVAGO_FENCE_OFF = '1';
    try { return run(); } finally {
      if (before === undefined) delete process.env.CHIVAGO_FENCE_OFF;
      else process.env.CHIVAGO_FENCE_OFF = before;
    }
  };
  const keptFixes = () =>
    (db.prepare('SELECT COUNT(*) AS n FROM last_fix WHERE user_id = ?').get(USER) as { n: number }).n;

  test('arrival with no position is taken, marked unfenced, and keeps no fix', () => {
    joinQuest(db, USER, QUEST);
    assert.equal(withFenceOff(() => arriveAtQuest(db, USER, QUEST, null)).stage, 'arrived');
    const row = db.prepare('SELECT fence_enforced FROM quest_progress WHERE user_id = ? AND quest_id = ?')
      .get(USER, QUEST) as { fence_enforced: number };
    assert.equal(row.fence_enforced, 0);
    assert.equal(keptFixes(), 0);
  });

  test('arrival from the other side of the island is taken too', () => {
    joinQuest(db, USER, QUEST);
    const namuang = { lat: 9.4611, lng: 99.9908 };
    assert.equal(withFenceOff(() => arriveAtQuest(db, USER, QUEST, namuang)).stage, 'arrived');
  });

  test('proof with no position reaches the host straight after arriving: no dwell', () => {
    // The ten minutes stand in for presence, and with the fence open the
    // arrival was taken on trust. The host still decides.
    joinQuest(db, USER, QUEST);
    withFenceOff(() => arriveAtQuest(db, USER, QUEST, null));
    const proof = { photos: PHOTO, weightKg: null, position: null };
    const { progress } = withFenceOff(() => submitProof(db, USER, QUEST, proof, new Date(Date.now() + 60_000)));
    assert.equal(progress.stage, 'host_verification');
  });

  test('shut: arrival with no position is refused and the stage stays', () => {
    joinQuest(db, USER, QUEST);
    assert.throws(() => arriveAtQuest(db, USER, QUEST, null), /needs a position/);
    assert.equal(getProgress(db, USER, QUEST)!.stage, 'joined');
  });
});

describe('illegal transitions are refused', () => {
  test('cannot arrive without joining', () => {
    assert.throws(() => arriveAtQuest(db, USER, QUEST, SITE), InvalidTransition);
  });

  test('cannot submit proof without arriving', () => {
    joinQuest(db, USER, QUEST);
    assert.throws(
      () => submitProof(db, USER, QUEST, { photos: PHOTO, weightKg: 1 }),
      InvalidTransition,
    );
  });

  test('cannot verify a quest that was never submitted', () => {
    joinQuest(db, USER, QUEST);
    assert.throws(
      () => resolveVerification(db, { userId: USER, questId: QUEST, proofId: 'x', approved: true }),
      InvalidTransition,
    );
    assert.equal(getBalances(db, USER).green, 1240);
  });

  test('proof with no photos is refused', () => {
    joinQuest(db, USER, QUEST);
    arriveAtQuest(db, USER, QUEST, SITE);
    assert.throws(
      () => submitProof(db, USER, QUEST, { photos: [], weightKg: 4.2 }),
      /at least one photo/,
    );
  });
});

describe('rejection - the path the design omits', () => {
  test('a rejected proof returns the user to arrived, with a reason', () => {
    const { proofId } = runToVerification();
    const result = resolveVerification(db, {
      userId: USER, questId: QUEST, proofId, approved: false,
      reasonKey: 'not_at_site',
    });
    assert.equal(result.progress.stage, 'arrived');
    assert.equal(result.pointsAwarded, null);
    // The reason comes back BILINGUAL: the reviewer chose in their language,
    // the volunteer reads it in theirs.
    assert.match(result.progress.rejectionReason!.en, /not taken at the quest site/);
    assert.ok(/[฀-๿]/.test(result.progress.rejectionReason!.th), 'Thai missing');
    assert.equal(getBalances(db, USER).green, 1240, 'nothing paid');
  });

  test('the user can resubmit after a rejection and then be paid', () => {
    const first = runToVerification();
    resolveVerification(db, {
      userId: USER, questId: QUEST, proofId: first.proofId, approved: false,
      reasonKey: 'no_work_shown',
    });

    const second = submitProof(db, USER, QUEST, { photos: PHOTO, weightKg: 4.2 }, afterDwell());
    assert.equal(second.progress.stage, 'host_verification');
    assert.equal(second.progress.rejectionReason, null, 'stale rejection cleared');

    const ok = resolveVerification(db, {
      userId: USER, questId: QUEST, proofId: second.proofId, approved: true,
    });
    assert.equal(ok.pointsAwarded, 150);
    assert.equal(getBalances(db, USER).green, 1390, 'paid once, after the successful resubmit');
  });

  test('an arrival is not revoked by a rejection - they really were there', () => {
    const { proofId } = runToVerification();
    resolveVerification(db, {
      userId: USER, questId: QUEST, proofId, approved: false, reasonKey: 'no_work_shown',
    });
    assert.ok(getProgress(db, USER, QUEST)!.arrivedAt, 'arrival timestamp kept');
  });
});

describe('joining is idempotent', () => {
  test('re-joining does not reset progress', () => {
    joinQuest(db, USER, QUEST);
    arriveAtQuest(db, USER, QUEST, SITE);
    const again = joinQuest(db, USER, QUEST);
    assert.equal(again.stage, 'arrived', 'still at the site, not reset to joined');
  });
});

describe('notifying the volunteer — the loop this closes', () => {
  test('approval queues a notification in the SAME transaction as the award', () => {
    const { proofId } = runToVerification();
    resolveVerification(db, { userId: USER, questId: QUEST, proofId, approved: true });

    const items = inbox(db, USER);
    assert.equal(items.length, 1);
    assert.equal(items[0]!.kind, 'quest_approved');
    // Bilingual, and carrying the facts the volunteer needs.
    assert.ok(items[0]!.body.en.includes('150'), items[0]!.body.en);
    assert.ok(items[0]!.body.en.includes('Samui Municipality'));
    assert.ok(/[฀-๿]/.test(items[0]!.body.th), 'no Thai');
    assert.equal(items[0]!.data.screen, 'wallet');
  });

  test('a paid user is never an unnotified user', () => {
    // The failure this whole feature exists to prevent: points released and
    // nobody told. Both happen in one transaction or neither does.
    const { proofId } = runToVerification();
    resolveVerification(db, { userId: USER, questId: QUEST, proofId, approved: true });
    assert.equal(getBalances(db, USER).green, 1390, 'paid');
    assert.equal(inbox(db, USER).length, 1, 'and told');
  });

  test('rejection queues a notification pointing back at the quest', () => {
    const { proofId } = runToVerification();
    resolveVerification(db, {
      userId: USER, questId: QUEST, proofId, approved: false, reasonKey: 'not_at_site',
    });
    const items = inbox(db, USER);
    assert.equal(items[0]!.kind, 'quest_rejected');
    assert.equal(items[0]!.data.screen, 'quest');
    assert.equal(items[0]!.data.questId, QUEST);
  });

  test('a retried host callback does not notify twice', () => {
    const { proofId } = runToVerification();
    const args = { userId: USER, questId: QUEST, proofId, approved: true };
    resolveVerification(db, args);
    assert.throws(() => resolveVerification(db, args), InvalidTransition);
    assert.equal(inbox(db, USER).length, 1, 'notified exactly once');
  });

  test('submitting proof alone notifies nobody', () => {
    runToVerification();
    assert.equal(inbox(db, USER).length, 0);
  });

  test('a rejected then approved quest produces both notifications', () => {
    const first = runToVerification();
    resolveVerification(db, {
      userId: USER, questId: QUEST, proofId: first.proofId, approved: false,
      reasonKey: 'no_work_shown',
    });
    const second = submitProof(db, USER, QUEST, { photos: PHOTO, weightKg: 4.2 }, afterDwell());
    resolveVerification(db, {
      userId: USER, questId: QUEST, proofId: second.proofId, approved: true,
    });

    const kinds = inbox(db, USER).map((i) => i.kind);
    assert.deepEqual(kinds, ['quest_approved', 'quest_rejected'], 'newest first');
  });
});

describe('one piece of work, one proof in the queue', () => {
  test('submitting again while the host is still deciding is refused', () => {
    // The old machine allowed host_verification -> proof_submitted, so a
    // volunteer could file proof after proof against one quest, each a new
    // pending row, all but one orphaned the moment any was decided.
    runToVerification();
    assert.throws(
      () => submitProof(db, USER, QUEST, { photos: PHOTO, weightKg: 1 }),
      (err: unknown) => err instanceof InvalidTransition,
    );
    const pending = (db.prepare(
      'SELECT COUNT(*) AS n FROM proofs WHERE user_id = ? AND quest_id = ? AND reviewed_at IS NULL',
    ).get(USER, QUEST) as { n: number }).n;
    assert.equal(pending, 1);
  });
});

describe('a party on one proof', () => {
  const ANN = 'u2';
  const BOB = 'u3';
  const addUser = (id: string, name: string) => {
    db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?,?,?)').run(id, name, new Date().toISOString());
    ensureWallet(db, id);
  };
  const party = (...ids: string[]) => {
    db.prepare(`INSERT INTO parties (id, name, code_hash, created_by, created_at) VALUES ('p1', 'Us', 'hash-abc', ?, ?)`).run(ids[0], new Date().toISOString());
    for (const id of ids) db.prepare(`INSERT INTO party_members (party_id, user_id, joined_at) VALUES ('p1', ?, ?)`).run(id, new Date().toISOString());
  };
  const fixAt = (id: string, lat: number, lng: number, at: Date) =>
    db.prepare('INSERT OR REPLACE INTO last_fix (user_id, lat, lng, at) VALUES (?, ?, ?, ?)').run(id, lat, lng, at.toISOString());

  test('a member in the fence rides the proof, and one approval pays them both', () => {
    addUser(ANN, 'Ann'); addUser(BOB, 'Bob');
    party(USER, ANN, BOB);
    const at = afterDwell();
    fixAt(ANN, SITE.lat, SITE.lng, new Date(at.getTime() - 5 * 60_000));          // here, five minutes ago
    fixAt(BOB, 9.4442, 99.9711, new Date(at.getTime() - 5 * 60_000));            // twelve kilometres away
    joinQuest(db, USER, QUEST);
    arriveAtQuest(db, USER, QUEST, SITE);
    const { proofId, partyPresent } = submitProof(db, USER, QUEST, { photos: PHOTO, weightKg: null }, at);
    assert.deepEqual(partyPresent.map((m) => m.displayName), ['Ann']);
    assert.equal(getProgress(db, ANN, QUEST)?.stage, 'host_verification', 'Ann waits on the host with John');
    assert.equal(getProgress(db, BOB, QUEST), null, 'Bob was not there');

    resolveVerification(db, { userId: USER, questId: QUEST, proofId, approved: true, reviewedBy: 'K.' });
    assert.equal(getProgress(db, ANN, QUEST)?.stage, 'complete');
    assert.equal(getBalances(db, ANN).green, 150, 'the same award, once');
    assert.equal(getBalances(db, BOB).green, 0);
    assert.equal(movements(ANN).filter((e) => e.kind === 'quest_reward').length, 1);
  });

  test('an arrival made by riding a proof says whether the location was checked, and one already made keeps its own', () => {
    const fenceOf = (id: string) =>
      (db.prepare('SELECT fence_enforced AS f FROM quest_progress WHERE user_id = ? AND quest_id = ?').get(id, QUEST) as { f: number | null }).f;
    const CAT = 'u4';
    addUser(ANN, 'Ann'); addUser(BOB, 'Bob'); addUser(CAT, 'Cat');
    party(USER, ANN, BOB, CAT);
    const at = afterDwell();
    for (const id of [ANN, BOB, CAT]) fixAt(id, SITE.lat, SITE.lng, new Date(at.getTime() - 5 * 60_000));
    for (const id of [USER, BOB]) { joinQuest(db, id, QUEST); arriveAtQuest(db, id, QUEST, SITE); }
    joinQuest(db, CAT, QUEST);
    db.prepare('UPDATE quest_progress SET fence_enforced = 0 WHERE user_id = ?').run(BOB);
    submitProof(db, USER, QUEST, { photos: PHOTO, weightKg: null }, at);
    assert.equal(fenceOf(ANN), 1, 'a last position inside the fence is what let Ann ride');
    assert.equal(fenceOf(CAT), 1, 'joined before, but arrives by riding');
    assert.equal(fenceOf(BOB), 0, 'arrived before, when nobody checked');
  });

  test('a member whose last fix is too old is not present, however close it was', () => {
    addUser(ANN, 'Ann');
    party(USER, ANN);
    const at = afterDwell();
    fixAt(ANN, SITE.lat, SITE.lng, new Date(at.getTime() - 45 * 60_000));
    joinQuest(db, USER, QUEST);
    arriveAtQuest(db, USER, QUEST, SITE);
    const { partyPresent } = submitProof(db, USER, QUEST, { photos: PHOTO, weightKg: null }, at);
    assert.deepEqual(partyPresent, []);
  });

  test('a rejection sends the whole party back to arrived, with the reason', () => {
    addUser(ANN, 'Ann');
    party(USER, ANN);
    const at = afterDwell();
    fixAt(ANN, SITE.lat, SITE.lng, new Date(at.getTime() - 60_000));
    joinQuest(db, USER, QUEST);
    arriveAtQuest(db, USER, QUEST, SITE);
    const { proofId } = submitProof(db, USER, QUEST, { photos: PHOTO, weightKg: null }, at);
    resolveVerification(db, { userId: USER, questId: QUEST, proofId, approved: false, reasonKey: 'no_work_shown' });
    const ann = getProgress(db, ANN, QUEST)!;
    assert.equal(ann.stage, 'arrived');
    assert.ok(ann.rejectedAt, 'the refusal is on her record too');
    assert.equal(getBalances(db, ANN).green, 0);
  });

  test('with the fence open the party rides with no fix at all, still not twice', () => {
    // The trial switch: the app reads no GPS, so nobody has a fix to be "in
    // the fence" with. The party itself is the presence; finishers stay off.
    addUser(ANN, 'Ann'); addUser(BOB, 'Bob');
    party(USER, ANN, BOB);
    db.prepare(`INSERT INTO quest_progress (user_id, quest_id, stage, joined_at, verified_at) VALUES (?, ?, 'complete', ?, ?)`)
      .run(BOB, QUEST, new Date().toISOString(), new Date().toISOString());
    const before = process.env.CHIVAGO_FENCE_OFF;
    process.env.CHIVAGO_FENCE_OFF = '1';
    try {
      joinQuest(db, USER, QUEST);
      arriveAtQuest(db, USER, QUEST, null);
      const { partyPresent } = submitProof(db, USER, QUEST, { photos: PHOTO, weightKg: null, position: null }, afterDwell());
      assert.deepEqual(partyPresent.map((m) => m.displayName), ['Ann']);
    } finally {
      if (before === undefined) delete process.env.CHIVAGO_FENCE_OFF;
      else process.env.CHIVAGO_FENCE_OFF = before;
    }
  });

  test('a member who already finished this quest does not ride it again', () => {
    addUser(ANN, 'Ann');
    party(USER, ANN);
    db.prepare(`INSERT INTO quest_progress (user_id, quest_id, stage, joined_at, verified_at) VALUES (?, ?, 'complete', ?, ?)`)
      .run(ANN, QUEST, new Date().toISOString(), new Date().toISOString());
    const at = afterDwell();
    fixAt(ANN, SITE.lat, SITE.lng, new Date(at.getTime() - 60_000));
    joinQuest(db, USER, QUEST);
    arriveAtQuest(db, USER, QUEST, SITE);
    const { partyPresent } = submitProof(db, USER, QUEST, { photos: PHOTO, weightKg: null }, at);
    assert.deepEqual(partyPresent, []);
  });
});

/**
 * What a sponsor is shown their money produced.
 *
 * `questCountsFor` feeds the `/sponsor` page in the host console, which is the
 * report a buyer reads. `sponsorship.ts` in core already refuses to lead with
 * joins there, on the grounds that a join has cost the sponsor money and
 * delivered nothing. Green that was issued and then clawed back is the same
 * claim in a worse form: it delivered something and then stopped having.
 *
 * The fixture in `beforeEach` already grants an opening balance as an
 * `adjustment`, so every test here is also standing on the guard against the
 * over-fix — `kind <> 'adjustment'` would have changed what that gift means.
 */
describe('a sponsor is not billed a second time for work that was taken back', () => {
  const award = (questId: string, points = 150) => awardQuestReward(db, {
    userId: USER, questId, questName: 'Beach Cleanup', host: 'Samui Municipality',
    points, currency: 'green',
  });
  const takeBack = (questId: string) => reverseMovement(db, {
    userId: USER, originalSourceRef: `quest:${questId}:user:${USER}`,
    reason: 'proof was not what it claimed',
  });
  const issued = (questId: string) =>
    questCountsFor(db, [questId]).find((c) => c.questId === questId)!.greenPointsIssued;

  test('green that was clawed back is not still reported as issued', () => {
    award(QUEST);
    assert.equal(issued(QUEST), 150);

    takeBack(QUEST);
    assert.equal(issued(QUEST), 0, 'the sponsor report still counted the withdrawn award');
  });

  test('a quest that only ever had reversals reports zero, not a negative', () => {
    // The SUM drops the reversed row rather than adding its negative twin. If
    // it had added it, a quest whose only award was unwound would report -150
    // green issued, which is not a thing that can have happened.
    award(QUEST);
    takeBack(QUEST);
    assert.equal(issued(QUEST), 0);
  });

  /*
    The half #54 left open, and the half that carries the invoice.

    `sponsorOutcome` multiplies `verified` by the agreed rate per verified
    submission, so before this the sponsor report said the green had gone down
    and the bill had not - the two figures disagreeing on screen, with the
    money the one that was too high.
  */
  const verifiedCount = (questId: string) =>
    questCountsFor(db, [questId]).find((c) => c.questId === questId)!.verified;

  const approvedBy = (userId: string, questId: string) => {
    db.prepare('INSERT OR IGNORE INTO users (id, display_name, created_at) VALUES (?,?,?)')
      .run(userId, userId, new Date().toISOString());
    ensureWallet(db, userId);
    db.prepare(
      `INSERT OR REPLACE INTO quest_progress (user_id, quest_id, stage, joined_at,
         arrived_at, proof_submitted_at, verified_at)
       VALUES (?,?,'complete',?,?,?,?)`,
    ).run(userId, questId, new Date().toISOString(), new Date().toISOString(),
          new Date().toISOString(), new Date().toISOString());
    awardQuestReward(db, {
      userId, questId, questName: 'Beach Cleanup', host: 'Samui Municipality',
      points: 150, currency: 'green',
    });
  };

  test('A WITHDRAWN APPROVAL IS NOT STILL BILLED TO THE SPONSOR', () => {
    approvedBy(USER, QUEST);
    assert.equal(verifiedCount(QUEST), 1);

    takeBack(QUEST);
    assert.equal(verifiedCount(QUEST), 0, 'the sponsor was billed for work we withdrew');
    // And the two figures on the page now agree, which was the symptom.
    assert.equal(issued(QUEST), 0);
  });

  test('the host’s approval itself is not deleted or doubted', () => {
    // A reversal says the award does not stand. It does not say nobody
    // approved it, and the row that records who did stays exactly as it was.
    approvedBy(USER, QUEST);
    takeBack(QUEST);
    const still = db.prepare(
      'SELECT verified_at FROM quest_progress WHERE user_id = ? AND quest_id = ?',
    ).get(USER, QUEST) as unknown as { verified_at: string | null };
    assert.notEqual(still.verified_at, null, 'a reversal erased the host’s approval');
  });

  test('one withdrawal does not empty the quest’s bill', () => {
    approvedBy(USER, QUEST);
    approvedBy('bo2', QUEST);
    assert.equal(verifiedCount(QUEST), 2);
    takeBack(QUEST);
    assert.equal(verifiedCount(QUEST), 1, 'one traveller’s reversal emptied the whole bill');
  });

  test('AN APPROVAL WITH NO AWARD IS STILL BILLED', () => {
    // There is nothing to reverse. A host approved it and no reward was ever
    // issued, which is a quest configuration question, not a withdrawal - and
    // a check that dropped it would quietly stop paying hosts for real work.
    db.prepare('INSERT OR IGNORE INTO users (id, display_name, created_at) VALUES (?,?,?)')
      .run('noaward', 'No Award', new Date().toISOString());
    db.prepare(
      `INSERT OR REPLACE INTO quest_progress (user_id, quest_id, stage, joined_at,
         arrived_at, proof_submitted_at, verified_at)
       VALUES ('noaward',?,'complete',?,?,?,?)`,
    ).run(QUEST, new Date().toISOString(), new Date().toISOString(),
          new Date().toISOString(), new Date().toISOString());
    assert.equal(verifiedCount(QUEST), 1);
  });

  test('joins, arrivals and rejections are left alone', () => {
    // None of them is a claim the platform stops standing behind, and there
    // is no award attached to reverse.
    approvedBy(USER, QUEST);
    takeBack(QUEST);
    const c = questCountsFor(db, [QUEST]).find((x) => x.questId === QUEST)!;
    assert.equal(c.joined, 1);
    assert.equal(c.arrived, 1);
    assert.equal(c.verified, 0);
  });

  test('one reversal does not take the rest of the quest’s green with it', () => {
    db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?,?,?)')
      .run('bo', 'Bo', new Date().toISOString());
    ensureWallet(db, 'bo');
    award(QUEST);
    awardQuestReward(db, {
      userId: 'bo', questId: QUEST, questName: 'Beach Cleanup',
      host: 'Samui Municipality', points: 150, currency: 'green',
    });
    assert.equal(issued(QUEST), 300);

    takeBack(QUEST);
    assert.equal(issued(QUEST), 150, 'one traveller’s reversal emptied the whole quest');
  });
});
