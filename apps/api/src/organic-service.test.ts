import { strict as assert } from 'node:assert';
import { beforeEach, describe, it } from 'node:test';

import { creditedKg, organicTotals, shareOfIslandDay } from '@chivago/core';

import { openTestDb, type DB } from './db-node.ts';
import {
  HandoverRefused, attestHandover, awaitingAttestation, organicPeriod,
  recordHandover, refusalRate, shopHandovers,
} from './organic-service.ts';

let db: DB;
const NOW = '2026-12-19T15:00:00.000Z';

beforeEach(() => {
  db = openTestDb();
  db.prepare("INSERT INTO hosts (id,name,type) VALUES ('host-local','Somchai · Ko Sichang','community')").run();
  db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?,?,?)').run('owner-1', 'ป้าแดง', NOW);
  db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?,?,?)').run('owner-2', 'เจ้าของครัวทะเล', NOW);
  db.prepare(
    `INSERT INTO local_shops (id, owner_id, name, category, area_key, lat, lng, created_at, updated_at)
     VALUES ('shop-1','owner-1','ร้านป้าแดง','restaurant','koh-sichang',13.15,100.80,?,?)`,
  ).run(NOW, NOW);
  db.prepare(
    `INSERT INTO local_shops (id, owner_id, name, category, area_key, lat, lng, created_at, updated_at)
     VALUES ('shop-2','owner-2','ครัวทะเลสีชัง','restaurant','koh-sichang',13.16,100.81,?,?)`,
  ).run(NOW, NOW);
});

const log = (shopId: string, handedOn: string, weightKg: number) =>
  recordHandover(db, { shopId, handedOn, weightKg, weighedBy: 'น้องฝน' }, NOW);

describe('a kitchen weighs its own bin, and somebody else says what was in it', () => {
  it('records a weight the kitchen can log in thirty seconds', () => {
    // Arrange / Act
    const { id } = log('shop-1', '2026-12-19', 28.4);

    // Assert
    const rows = shopHandovers(db, 'shop-1', '2026-12-01', '2026-12-31');
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.id, id);
    assert.equal(rows[0]!.weight_kg, 28.4);
    assert.equal(rows[0]!.shop_name, 'ร้านป้าแดง');
  });

  /*
    THE LINE THE WHOLE MODULE EXISTS FOR. Until somebody has looked in the bin
    the row is a claim, and a claim must be distinguishable from evidence by a
    query, not by a convention nobody remembers.
  */
  it('leaves a handover ungraded until a third party grades it', () => {
    // Arrange
    log('shop-1', '2026-12-19', 28.4);

    // Act
    const rows = shopHandovers(db, 'shop-1', '2026-12-01', '2026-12-31');

    // Assert
    assert.equal(rows[0]!.grade, null);
    assert.equal(rows[0]!.attested_at, null);
    assert.equal(organicPeriod(db, '2026-12-01', '2026-12-31').creditedKg, 0);
    assert.equal(organicPeriod(db, '2026-12-01', '2026-12-31').awaitingAttestation, 1);
  });

  /*
    A shop is owned by a user and a bin is graded by a host, and those ids never
    match. The join is `user_accounts.host_id`, so this grades as the host row
    the owner really holds rather than passing a user id no grader would carry.
  */
  it('refuses to let the premises grade its own bin through the host its owner holds', () => {
    // Arrange
    db.prepare("INSERT INTO hosts (id,name,type) VALUES ('h_app_owner-1','ร้านป้าแดง','operator')").run();
    db.prepare(
      `INSERT INTO user_accounts (id, password_hash, account_type, host_id, created_at, updated_at)
       VALUES ('owner-1','x','operator','h_app_owner-1',?,?)`,
    ).run(NOW, NOW);
    const { id } = log('shop-1', '2026-12-19', 28.4);

    // Act / Assert
    assert.throws(
      () => attestHandover(db, id, {
        grade: 'A', attestedBy: 'เจ้าของร้านเอง', attestedHostId: 'h_app_owner-1',
      }, NOW),
      (err: unknown) => err instanceof HandoverRefused
        && err.refusal.code === 'ATTESTOR_IS_THE_PREMISES',
    );
    // the same host may still grade a kitchen it does not own
    const other = log('shop-2', '2026-12-19', 18);
    assert.doesNotThrow(() => attestHandover(db, other.id, {
      grade: 'A', attestedBy: 'ป้าแดง', attestedHostId: 'h_app_owner-1',
    }, NOW));
  });

  it('credits a graded handover, and counts a refusal as nothing', () => {
    // Arrange
    const clean = log('shop-1', '2026-12-19', 30);
    const dirty = log('shop-1', '2026-12-20', 25);

    // Act
    attestHandover(db, clean.id, {
      grade: 'A', attestedBy: 'สมชาย', attestedHostId: 'host-local',
    }, NOW);
    attestHandover(db, dirty.id, {
      grade: 'C', attestedBy: 'สมชาย', attestedHostId: 'host-local',
      rejectNote: 'มีถุงพลาสติกกับไม้เสียบปนมาทั้งถัง',
    }, NOW);

    // Assert
    const period = organicPeriod(db, '2026-12-01', '2026-12-31');
    assert.equal(period.weighedKg, 55);
    assert.equal(period.creditedKg, 30);
    assert.equal(period.byGrade.C.handovers, 1);
    assert.equal(period.byGrade.C.weighedKg, 25);
  });

  it('will not accept a refusal that does not say what was in the bin', () => {
    // Arrange
    const { id } = log('shop-1', '2026-12-19', 25);

    // Act / Assert
    assert.throws(
      () => attestHandover(db, id, {
        grade: 'C', attestedBy: 'สมชาย', attestedHostId: 'host-local',
      }, NOW),
      (err: unknown) => err instanceof HandoverRefused
        && err.refusal.code === 'GRADE_C_NEEDS_A_REASON',
    );
  });

  it('does not let a grade be written twice', () => {
    // Arrange
    const { id } = log('shop-1', '2026-12-19', 30);
    attestHandover(db, id, { grade: 'A', attestedBy: 'สมชาย', attestedHostId: 'host-local' }, NOW);

    // Act / Assert
    assert.throws(
      () => attestHandover(db, id, {
        grade: 'B', attestedBy: 'สมชาย', attestedHostId: 'host-local',
      }, NOW),
      (err: unknown) => err instanceof HandoverRefused && err.refusal.code === 'ALREADY_ATTESTED',
    );
  });

  /*
    A bin is a day. A second row for the same day would double a month without
    anybody noticing, so the database refuses it rather than the service.
  */
  it('keeps one bin per premises per day', () => {
    // Arrange
    log('shop-1', '2026-12-19', 30);

    // Act / Assert
    assert.throws(() => log('shop-1', '2026-12-19', 12));
    // the same day at a different kitchen is an ordinary second row
    assert.doesNotThrow(() => log('shop-2', '2026-12-19', 18));
  });

  it('refuses a weight no single day could be', () => {
    // Act / Assert
    for (const kg of [0, -4, 900]) {
      assert.throws(
        () => log('shop-1', '2026-12-19', kg),
        (err: unknown) => err instanceof HandoverRefused
          && err.refusal.code === 'WEIGHT_OUT_OF_RANGE',
        `${kg} kg should be refused`,
      );
    }
  });

  it('puts ungraded handovers in a queue for whoever walks round', () => {
    // Arrange
    log('shop-1', '2026-12-19', 30);
    const second = log('shop-2', '2026-12-19', 18);
    attestHandover(db, second.id, {
      grade: 'A', attestedBy: 'สมชาย', attestedHostId: 'host-local',
    }, NOW);

    // Act
    const queue = awaitingAttestation(db);

    // Assert
    assert.equal(queue.length, 1);
    assert.equal(queue[0]!.shop_id, 'shop-1');
  });

  it('tells a kitchen how often its own separation failed, and nothing before it has', () => {
    // Arrange
    assert.equal(refusalRate(db, 'shop-1', '2026-12-01', '2026-12-31'), null);
    const a = log('shop-1', '2026-12-19', 30);
    const b = log('shop-1', '2026-12-20', 30);
    attestHandover(db, a.id, { grade: 'A', attestedBy: 'ส', attestedHostId: 'host-local' }, NOW);
    attestHandover(db, b.id, {
      grade: 'C', attestedBy: 'ส', attestedHostId: 'host-local', rejectNote: 'ทิชชูทั้งถัง',
    }, NOW);

    // Act / Assert
    assert.equal(refusalRate(db, 'shop-1', '2026-12-01', '2026-12-31'), 50);
  });
});

describe('a percentage is never printed without the number it was divided by', () => {
  it('returns no share at all when nobody supplied an island figure', () => {
    // Arrange
    const { id } = log('shop-1', '2026-12-19', 30);
    attestHandover(db, id, { grade: 'A', attestedBy: 'ส', attestedHostId: 'host-local' }, NOW);

    // Act
    const period = organicPeriod(db, '2026-12-19', '2026-12-19');

    // Assert
    assert.equal(period.shareOfIslandDayPct, null);
    assert.equal(period.islandKgPerDay, null);
  });

  /*
    THE FIGURE THE PITCH TURNS ON. One medium kitchen separating properly is
    about 30 kg a day, which against 15 tonnes is 0.2% of the island - and
    about what the island's larvae shed was reported to take in on an average
    day in 2023. What it could take at most, nobody has told us.
  */
  it('reports one kitchen at 30 kg a day as 0.2% of a 15-tonne island', () => {
    // Arrange
    const { id } = log('shop-1', '2026-12-19', 30);
    attestHandover(db, id, { grade: 'A', attestedBy: 'ส', attestedHostId: 'host-local' }, NOW);

    // Act
    const period = organicPeriod(db, '2026-12-19', '2026-12-19', 15_000);

    // Assert
    assert.equal(period.creditedKgPerDay, 30);
    assert.equal(period.shareOfIslandDayPct, 0.2);
    assert.equal(period.premises, 1);
  });

  it('refuses to divide by an island that weighs nothing', () => {
    // Act / Assert
    assert.equal(shareOfIslandDay(30, 0), null);
    assert.equal(shareOfIslandDay(30, Number.NaN), null);
  });
});

describe("core's rules, held apart from any database", () => {
  it('never credits a refusal or an ungraded claim', () => {
    // Act / Assert
    assert.equal(creditedKg(40, 'A'), 40);
    assert.equal(creditedKg(40, 'B'), 40);
    assert.equal(creditedKg(40, 'C'), 0);
    assert.equal(creditedKg(40, null), 0);
  });

  it('adds weighed and credited up separately, because they are different questions', () => {
    // Act
    const totals = organicTotals([
      { weightKg: 30, grade: 'A' },
      { weightKg: 20, grade: 'B' },
      { weightKg: 25, grade: 'C' },
      { weightKg: 10, grade: null },
    ]);

    // Assert
    assert.equal(totals.handovers, 4);
    assert.equal(totals.weighedKg, 85);
    assert.equal(totals.creditedKg, 50);
    assert.equal(totals.awaitingAttestation, 1);
  });
});
