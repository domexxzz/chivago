/**
 * A body's beach-reward money: whose reward each voucher was, and what the
 * body can show its finance people. CHV-35.
 */
import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { setBlobStore, type BlobStore } from './blob-store.ts';
import { openTestDb, type DB } from './db-node.ts';
import { DebrisFundError, debrisValueFor, fundDebrisRewards, rewardFundersFor } from './debris-value-service.ts';
import { closeDebrisCase, debrisDesk } from './debris-desk-service.ts';
import { submitDebrisReport } from './debris-report-service.ts';
import { issueQuestCoupon } from './reward-voucher-service.ts';

const NOW = new Date('2026-12-10T03:30:00.000Z');
const at = (h: number) => new Date(NOW.getTime() + h * 3_600_000);
const THAM_PHANG = { lat: 13.1454, lng: 100.806835 };
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

const blobs = new Map<string, Uint8Array>();
const store: BlobStore = {
  async put(key, bytes) { blobs.set(key, bytes); },
  async get(key) { return blobs.get(key) ?? null; },
  async delete(key) { blobs.delete(key); },
};

let db: DB;
const SICHANG = ['koh-sichang'] as const;
const PERIOD = { from: '2026-12-01', to: '2026-12-31' };

/** A priced offer, a quest, and a coupon reward that body `org` pays for. */
const reward = (questId: string, valueTHB: number | null, org: string | null) => {
  db.prepare(`INSERT INTO offers (id, category, name, merchant, merchant_short, cost_points, value_thb, available)
              VALUES (?,?,?,?,?,?,?,1)`)
    .run(`offer-${questId}`, 'food', 'Iced coffee', 'Baan Kafe', 'Baan', 50, valueTHB);
  db.prepare(
    `INSERT INTO quests (id, code, name_en, name_th, where_label, duration, reward_points,
       host_id, kind, lat, lng, geofence_radius_m)
     VALUES (?,?,?,?,'Ko Sichang','1 hr',100,'h-sichang','today',13.15,100.81,250)`,
  ).run(questId, questId.toUpperCase(), 'Beach clean', 'เก็บขยะชายหาด');
  db.prepare(`INSERT INTO quest_coupon_rewards (quest_id, offer_id, expires_days, active, funded_by_org)
              VALUES (?,?,?,1,?)`)
    .run(questId, `offer-${questId}`, 30, org);
};

/** A closed case, so the island has weighed something. */
const weigh = async (userId: string, kg: number, when = at(2)) => {
  await submitDebrisReport(db, {
    userId,
    raw: {
      position: { lat: THAM_PHANG.lat + Math.random() * 0.004, lng: THAM_PHANG.lng, accuracyM: 8 },
      takenAt: new Date(when.getTime() - 60_000).toISOString(),
      kinds: ['foam'], amount: 'pile', access: 'walk',
    },
    photo: JPEG,
  }, when);
  const open = debrisDesk(db, SICHANG, when).land;
  const found = open[open.length - 1]!;
  await closeDebrisCase(db, SICHANG, found.id, 'ปรีชา', {
    weightKg: String(kg), foundKinds: ['foam'], outcome: 'all', afterPhoto: null,
  }, when);
};

beforeEach(() => {
  blobs.clear();
  setBlobStore(store);
  db = openTestDb();
  for (const u of ['ana', 'bo', 'chai']) {
    db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?,?,?)').run(u, u, NOW.toISOString());
  }
  db.prepare('INSERT INTO hosts (id,name,type,role,campus,created_at) VALUES (?,?,?,?,?,?)')
    .run('h-sichang', 'Ko Sichang Municipality', 'municipality', 'host', 'koh-sichang', NOW.toISOString());
  db.prepare('INSERT INTO organisations (id, name_en, name_th, kind, created_at) VALUES (?,?,?,?,?)')
    .run('org-sichang', 'Ko Sichang Municipality', 'เทศบาลเมืองเกาะสีชัง', 'municipality', NOW.toISOString());
  db.prepare('INSERT INTO organisations (id, name_en, name_th, kind, created_at) VALUES (?,?,?,?,?)')
    .run('org-brand', 'A drinks brand', 'แบรนด์เครื่องดื่ม', 'brand', NOW.toISOString());
});

describe('WHOSE MONEY A REWARD WAS', () => {
  test('a coupon funded by a body records that body on the voucher', () => {
    reward('q-clean', 60, 'org-sichang');
    const v = issueQuestCoupon(db, 'ana', 'q-clean', at(1));
    assert.ok(v);
    const funded = db.prepare('SELECT funded_by FROM vouchers WHERE id = ?').get(v.id) as { funded_by: string | null };
    assert.equal(funded.funded_by, 'org-sichang');
  });

  test('A REWARD NOBODY FUNDED STAYS NULL, because a default would be a lie', () => {
    reward('q-own', 60, null);
    const v = issueQuestCoupon(db, 'ana', 'q-own', at(1));
    const funded = db.prepare('SELECT funded_by FROM vouchers WHERE id = ?').get(v!.id) as { funded_by: string | null };
    assert.equal(funded.funded_by, null);
  });

  test('one body’s spending does not pick up another body’s rewards', () => {
    reward('q-a', 60, 'org-sichang');
    reward('q-b', 500, 'org-brand');
    issueQuestCoupon(db, 'ana', 'q-a', at(1));
    issueQuestCoupon(db, 'bo', 'q-b', at(1));

    fundDebrisRewards(db, { orgId: 'org-sichang', area: 'koh-sichang', fundedTHB: 20_000, basis: 'declared' }, 'ปรีชา', NOW);
    const r = debrisValueFor(db, 'org-sichang', 'koh-sichang', PERIOD)!;
    assert.equal(r.spend.issued, 1);
    assert.equal(r.spend.pricedTHB, 60, 'the brand’s 500 THB landed in the municipality’s total');
  });
});

describe('what the body can show its finance people', () => {
  test('rewards out, rubbish weighed, and the budget left', async () => {
    reward('q-clean', 60, 'org-sichang');
    issueQuestCoupon(db, 'ana', 'q-clean', at(1));
    issueQuestCoupon(db, 'bo', 'q-clean', at(1));
    await weigh('chai', 120);
    fundDebrisRewards(db, { orgId: 'org-sichang', area: 'koh-sichang', fundedTHB: 20_000, basis: 'declared' }, 'ปรีชา', NOW);

    const r = debrisValueFor(db, 'org-sichang', 'koh-sichang', PERIOD)!;
    assert.equal(r.spend.issued, 2);
    assert.equal(r.spend.pricedTHB, 120);
    assert.equal(r.collected.kg, 120);
    assert.equal(r.collected.cases, 1);
    assert.equal(r.leftTHB, 19_880);
    assert.equal(r.bahtPerKgRecorded, 1);
  });

  test('AN UNPRICED REWARD IS NOT COUNTED AS ZERO BAHT, and marks the total a floor', () => {
    reward('q-priced', 60, 'org-sichang');
    reward('q-unpriced', null, 'org-sichang');
    issueQuestCoupon(db, 'ana', 'q-priced', at(1));
    issueQuestCoupon(db, 'bo', 'q-unpriced', at(1));
    fundDebrisRewards(db, { orgId: 'org-sichang', area: 'koh-sichang', fundedTHB: 20_000, basis: 'declared' }, 'ปรีชา', NOW);

    const r = debrisValueFor(db, 'org-sichang', 'koh-sichang', PERIOD)!;
    assert.equal(r.spend.issued, 2);
    assert.equal(r.spend.pricedTHB, 60);
    assert.equal(r.spend.unpriced, 1);
    assert.equal(r.spendIsFloor, true);
  });

  test('THE PERIOD IS A BOUNDARY, not decoration: nothing outside it is counted', async () => {
    reward('q-clean', 60, 'org-sichang');
    // Issued in November, weighed in November: outside a December report.
    issueQuestCoupon(db, 'ana', 'q-clean', new Date('2026-11-15T03:00:00.000Z'));
    await weigh('chai', 90, new Date('2026-11-16T03:00:00.000Z'));
    fundDebrisRewards(db, { orgId: 'org-sichang', area: 'koh-sichang', fundedTHB: 20_000, basis: 'declared' }, 'ปรีชา', NOW);

    const r = debrisValueFor(db, 'org-sichang', 'koh-sichang', PERIOD)!;
    assert.equal(r.spend.issued, 0);
    assert.equal(r.collected.kg, 0);
    assert.equal(r.bahtPerKgRecorded, null, 'a period with nothing in it produced a ratio');
  });

  test('a body that has funded nothing on this island has no report, rather than an empty one', () => {
    assert.equal(debrisValueFor(db, 'org-sichang', 'koh-sichang', PERIOD), null);
  });

  test('the report carries the body’s name and the basis of its money', () => {
    fundDebrisRewards(db, { orgId: 'org-sichang', area: 'koh-sichang', fundedTHB: 5_000, basis: 'signed' }, 'ปรีชา', NOW);
    const r = debrisValueFor(db, 'org-sichang', 'koh-sichang', PERIOD)!;
    assert.equal(r.body.name.th, 'เทศบาลเมืองเกาะสีชัง');
    assert.equal(r.body.kind, 'municipality');
    assert.equal(r.basis, 'signed', 'declared money and signed money are not the same money');
  });
});

describe('recording the money', () => {
  test('a body with no such record is refused, so a typo does not invent a funder', () => {
    assert.throws(
      () => fundDebrisRewards(db, { orgId: 'org-nope', area: 'koh-sichang', fundedTHB: 100, basis: 'declared' }, 'ปรีชา', NOW),
      (e: DebrisFundError) => e.code === 'NO_SUCH_ORG',
    );
  });

  test('a negative budget is refused', () => {
    assert.throws(
      () => fundDebrisRewards(db, { orgId: 'org-sichang', area: 'koh-sichang', fundedTHB: -1, basis: 'declared' }, 'ปรีชา', NOW),
      (e: DebrisFundError) => e.code === 'AMOUNT_INVALID',
    );
  });

  test('funding again replaces the figure and keeps who last set it', () => {
    fundDebrisRewards(db, { orgId: 'org-sichang', area: 'koh-sichang', fundedTHB: 5_000, basis: 'declared' }, 'ปรีชา', NOW);
    fundDebrisRewards(db, { orgId: 'org-sichang', area: 'koh-sichang', fundedTHB: 9_000, basis: 'signed' }, 'สุชาติ', at(5));

    const r = debrisValueFor(db, 'org-sichang', 'koh-sichang', PERIOD)!;
    assert.equal(r.fundedTHB, 9_000);
    assert.equal(r.basis, 'signed');
  });

  test('the island lists the bodies funding it, so a desk can pick one', () => {
    fundDebrisRewards(db, { orgId: 'org-sichang', area: 'koh-sichang', fundedTHB: 5_000, basis: 'declared' }, 'ปรีชา', NOW);
    fundDebrisRewards(db, { orgId: 'org-brand', area: 'koh-sichang', fundedTHB: 1_000, basis: 'declared' }, 'ปรีชา', NOW);

    const bodies = rewardFundersFor(db, 'koh-sichang');
    assert.deepEqual(bodies.map((b) => b.id).sort(), ['org-brand', 'org-sichang']);
  });

  test('and another island’s funders are not this island’s', () => {
    fundDebrisRewards(db, { orgId: 'org-brand', area: 'samui', fundedTHB: 1_000, basis: 'declared' }, 'ปรีชา', NOW);
    assert.deepEqual(rewardFundersFor(db, 'koh-sichang'), []);
  });
});
