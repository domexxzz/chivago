/**
 * A quest that gives a shop's reward.
 *
 * What these hold is the chain the island's plan is judged on: the team ties a
 * quest to a reward a shop agreed to, a traveller is told before joining, the
 * coupon comes only after a host approves, and the shop alone marks it used.
 * And the three ways that chain could cost a shop money it never offered:
 * no agreement, no limit, and a shop that has closed.
 */
import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import {
  QuestCouponRefused, offerableRewards, questCouponReport, questCouponsFor, setQuestCoupon, shopQuestCoupons,
  stopQuestCoupon,
} from './quest-coupon-service.ts';
import { getOffer, listOffers } from './repo.ts';
import { issueQuestCoupon, questVoucherOf, vouchersOf } from './reward-voucher-service.ts';
import { listShopRewards, redeemShopVoucher, saveShopReward } from './shop-reward-service.ts';

let db: DB;
const NOW = new Date('2027-02-10T03:00:00.000Z');
const QUEST = 'q-sg-trash-hero';
const OFFER = 'shop-reward-coffee';
const setting = {
  questId: QUEST, offerId: OFFER, expiresDays: 30, limit: 2 as number | null, fundedByOrg: null as string | null, shopAgreed: true,
};
const set = (over: Partial<typeof setting> = {}) => setQuestCoupon(db, { ...setting, ...over }, 'Nok', NOW);
const refused = (run: () => unknown, words: RegExp) =>
  assert.throws(run, (err: unknown) => err instanceof QuestCouponRefused && words.test(err.problem.en));

beforeEach(() => {
  db = openTestDb();
  const user = db.prepare('INSERT INTO users(id,display_name,created_at) VALUES(?,?,?)');
  for (const id of ['owner', 'ana', 'bo', 'cy']) user.run(id, id, NOW.toISOString());
  db.prepare(`INSERT INTO user_accounts(id,password_hash,account_type,created_at,updated_at) VALUES('owner','x','operator',?,?)`)
    .run(NOW.toISOString(), NOW.toISOString());
  db.prepare(`INSERT INTO hosts(id,name,type) VALUES('h1','Island team','community')`).run();
  const quest = db.prepare(`INSERT INTO quests(id,code,name_en,name_th,where_label,duration,reward_points,reward_currency,host_id,kind,lat,lng,geofence_radius_m)
    VALUES(?,?,?,?,'Beach','1h',0,'trip','h1','today',13.15,100.8,100)`);
  quest.run(QUEST, 'SG-03', 'Trash Hero', 'ฮีโร่เก็บขยะ');
  quest.run('q-sg-local-treasure', 'SG-04', 'Local Treasure', 'ของดีสีชัง');
  db.prepare(`INSERT INTO local_shops(id,owner_id,name,category,area_key,lat,lng,active,created_at,updated_at)
    VALUES('shop1','owner','ร้านกาแฟท่าล่าง','ร้านอาหาร','koh-sichang',13.16,100.81,1,?,?)`).run(NOW.toISOString(), NOW.toISOString());
  const offer = db.prepare(`INSERT INTO offers(id,category,name,merchant,merchant_short,cost_points,currency,available,value_thb,shop_id)
    VALUES(?,'local',?,'ร้านกาแฟท่าล่าง','กาแฟท่าล่าง',100,'trip',?,?,?)`);
  offer.run(OFFER, 'กาแฟเย็น 1 แก้ว', 1, 45, 'shop1');
  offer.run('shop-reward-hidden', 'ของที่ซ่อน', 0, 20, 'shop1');
  offer.run('shop-reward-unpriced', 'ของที่ระลึก', 1, null, 'shop1');
  offer.run('partner-spa', 'Spa', 1, 900, null);
  db.prepare(`INSERT INTO organisations(id,name_en,name_th,kind,created_at) VALUES('org1','A sponsor','ผู้สนับสนุน','company',?)`)
    .run(NOW.toISOString());
});

/*
  The shop says "ten at most". The same reward used to stay on sale for Trip
  Points as well, where nothing counts, so ten was never the most.
*/
describe('the number a shop agreed to is the whole number', () => {
  const onSale = () => listOffers(db).filter((o) => o.shopId === 'shop1').map((o) => o.id);
  const buyable = (id = OFFER) => getOffer(db, id)!.available;
  const shownToVisitors = () => listShopRewards(db, 'ana', 'shop1').map((r) => r.id).sort();
  const ownersView = () => listShopRewards(db, 'owner', 'shop1').find((r) => r.id === OFFER)!;

  test('a reward given by a quest is not for sale for points, in the market or on the shop\'s page', () => {
    assert.ok(buyable());
    assert.equal(ownersView().questOnly, false);
    set();
    assert.equal(buyable(), false);
    assert.deepEqual(onSale(), ['shop-reward-unpriced']);
    assert.deepEqual(shownToVisitors(), ['shop-reward-unpriced']);
    assert.equal(issueQuestCoupon(db, 'ana', QUEST, NOW)?.offerId, OFFER, 'the quest still gives it');
  });

  test('its owner still has it, told apart from the ones that points buy', () => {
    set();
    assert.equal(ownersView().questOnly, true);
    assert.equal(ownersView().available, true, 'not hidden: hiding is how the shop stops it');
    const saved = saveShopReward(db, 'owner', 'shop1', { name: 'ชาเย็น 1 แก้ว', costPoints: 100, valueTHB: 45 }, OFFER);
    assert.equal(saved.questOnly, true, 'a new name does not put it back on sale');
    assert.equal(buyable(), false);
  });

  test('stopping it does not quietly put it on sale', () => {
    set();
    stopQuestCoupon(db, QUEST, 'Nok', NOW);
    assert.equal(buyable(), false);
  });

  test('nor does the quest moving to another reward, once one was given', () => {
    set();
    issueQuestCoupon(db, 'ana', QUEST, NOW);
    set({ offerId: 'shop-reward-unpriced' });
    assert.equal(buyable(), false);
    assert.equal(buyable('shop-reward-unpriced'), false);
  });

  test('a partner\'s offer, which no shop here agreed a number for, is left as it was', () => {
    db.prepare("INSERT INTO quest_coupon_rewards(quest_id, offer_id) VALUES(?, 'partner-spa')").run(QUEST);
    assert.ok(buyable('partner-spa'));
  });
});

describe('what the team may set', () => {
  test('a reward a shop put up and is showing, and nothing else', () => {
    assert.deepEqual(offerableRewards(db).map((r) => r.id).sort(), [OFFER, 'shop-reward-unpriced']);
    refused(() => set({ offerId: 'shop-reward-hidden' }), /not showing/);
    refused(() => set({ offerId: 'partner-spa' }), /not showing/);
    refused(() => set({ offerId: 'nothing' }), /not showing/);
    refused(() => set({ questId: 'nothing' }), /quest/i);
  });

  test('never without the shop having agreed', () => {
    refused(() => set({ shopAgreed: false }), /agreed/);
    assert.equal(questCouponsFor(db).size, 0);
  });

  test('a limit and a life the shop can live with', () => {
    for (const limit of [null, 0, -1, 1.5, Number.NaN, 1_001]) refused(() => set({ limit }), /how many/i);
    for (const expiresDays of [0, 366, 2.5, Number.NaN]) refused(() => set({ expiresDays }), /days/);
  });

  test('money from a body needs a body that exists and a price to pay', () => {
    refused(() => set({ fundedByOrg: 'nobody' }), /organisation/);
    refused(() => set({ fundedByOrg: 'org1', offerId: 'shop-reward-unpriced' }), /baht/);
    set({ fundedByOrg: 'org1' });
    issueQuestCoupon(db, 'ana', QUEST, NOW);
    assert.equal((db.prepare('SELECT funded_by FROM vouchers').get() as { funded_by: string }).funded_by, 'org1');
  });
});

describe('what a traveller is promised, and gets', () => {
  test('the reward, the shop and how many are left', () => {
    set();
    assert.deepEqual(questCouponsFor(db).get(QUEST), {
      rewardName: 'กาแฟเย็น 1 แก้ว', merchant: 'ร้านกาแฟท่าล่าง', shopId: 'shop1', valueTHB: 45, expiresDays: 30, left: 2,
    });
    issueQuestCoupon(db, 'ana', QUEST, NOW);
    assert.equal(questCouponsFor(db).get(QUEST)!.left, 1);
  });

  test('stops at the limit, and stops being promised', () => {
    set();
    assert.ok(issueQuestCoupon(db, 'ana', QUEST, NOW));
    assert.ok(issueQuestCoupon(db, 'bo', QUEST, NOW));
    assert.equal(issueQuestCoupon(db, 'cy', QUEST, NOW), null);
    assert.equal(questCouponsFor(db).has(QUEST), false);
  });

  test('a retried approval gives the same coupon, even after the last one went', () => {
    set({ limit: 1 });
    const first = issueQuestCoupon(db, 'ana', QUEST, NOW)!;
    assert.equal(issueQuestCoupon(db, 'ana', QUEST, NOW)!.id, first.id);
    stopQuestCoupon(db, QUEST, 'Nok', NOW);
    assert.equal(issueQuestCoupon(db, 'ana', QUEST, NOW)!.id, first.id);
  });

  test('nothing is promised or given when the team stops it, the shop hides it or the shop closes', () => {
    const off = [
      () => stopQuestCoupon(db, QUEST, 'Nok', NOW),
      () => { set(); db.prepare('UPDATE offers SET available = 0 WHERE id = ?').run(OFFER); },
      () => { db.prepare('UPDATE offers SET available = 1 WHERE id = ?').run(OFFER); db.prepare('UPDATE local_shops SET active = 0').run(); },
      () => { db.prepare('DELETE FROM local_shops').run(); },
    ];
    set();
    for (const turnOff of off) {
      turnOff();
      assert.equal(questCouponsFor(db).size, 0);
      assert.equal(issueQuestCoupon(db, 'ana', QUEST, NOW), null);
    }
  });

  test('it is in their backpack with the name of the thing, and nobody else’s', () => {
    set();
    const given = issueQuestCoupon(db, 'ana', QUEST, NOW)!;
    assert.equal(given.rewardName, 'กาแฟเย็น 1 แก้ว');
    assert.equal(vouchersOf(db, 'ana')[0]!.rewardName, 'กาแฟเย็น 1 แก้ว');
    assert.equal(questVoucherOf(db, 'ana', QUEST)!.code, given.code);
    assert.equal(questVoucherOf(db, 'bo', QUEST), null);
    assert.deepEqual(vouchersOf(db, 'bo'), []);
  });
});

describe('what the shop and the team can count', () => {
  const give = (who: string, questId = QUEST) => issueQuestCoupon(db, who, questId, NOW)!.code;

  test('given and used, per quest, and never who', () => {
    set();
    const code = give('ana');
    give('bo');
    redeemShopVoucher(db, 'owner', 'shop1', code, NOW);
    const mine = shopQuestCoupons(db, 'shop1');
    assert.deepEqual(mine, [{
      questId: QUEST, questName: { en: 'Trash Hero', th: 'ฮีโร่เก็บขยะ' }, rewardName: 'กาแฟเย็น 1 แก้ว',
      giving: false, limit: 2, issued: 2, used: 1,
    }]);
    assert.doesNotMatch(JSON.stringify(mine), /ana|bo/);
    assert.deepEqual(shopQuestCoupons(db, 'another-shop'), []);
  });

  test('an owner using their own coupon is not a customer', () => {
    set();
    redeemShopVoucher(db, 'owner', 'shop1', give('owner'), NOW);
    const [line] = shopQuestCoupons(db, 'shop1');
    assert.deepEqual([line!.issued, line!.used], [0, 0]);
    assert.equal(questCouponsFor(db).get(QUEST)!.left, 1, 'but it was one of the coupons the shop allowed');
    assert.deepEqual(questCouponReport(db).months, []);
  });

  test('used coupons by month, in the island’s time and not in London’s', () => {
    set({ limit: 10 });
    redeemShopVoucher(db, 'owner', 'shop1', give('ana'), new Date('2027-02-28T16:59:00.000Z'));
    redeemShopVoucher(db, 'owner', 'shop1', give('bo'), new Date('2027-02-28T17:01:00.000Z'));
    assert.deepEqual(questCouponReport(db).months.map((m) => [m.month, m.shopName, m.used, m.valueTHB]), [
      ['2027-03', 'ร้านกาแฟท่าล่าง', 1, 45], ['2027-02', 'ร้านกาแฟท่าล่าง', 1, 45],
    ]);
  });

  test('changing the reward keeps what was already given on the shop’s list', () => {
    set();
    give('ana');
    set({ offerId: 'shop-reward-unpriced' });
    assert.deepEqual(shopQuestCoupons(db, 'shop1').map((l) => [l.rewardName, l.giving, l.issued]).sort(), [
      ['กาแฟเย็น 1 แก้ว', false, 1], ['ของที่ระลึก', true, 0],
    ].sort());
  });

  test('the team sees who set it and when', () => {
    set();
    const [line] = questCouponReport(db).settings;
    assert.deepEqual([line!.setBy, line!.setAt, line!.shopName], ['Nok', NOW.toISOString(), 'ร้านกาแฟท่าล่าง']);
  });
});

describe('what the shop agreed to stays what it agreed to', () => {
  const used = (user: string) => redeemShopVoucher(db, 'owner', 'shop1', issueQuestCoupon(db, user, QUEST, NOW)!.code, NOW);

  test('somebody deleting their account does not hand the shop one more to give', () => {
    set({ limit: 1 });
    used('ana');
    db.prepare("DELETE FROM users WHERE id = 'ana'").run();
    assert.equal(questCouponsFor(db).size, 0, 'the one it agreed to has been drunk');
    assert.equal(issueQuestCoupon(db, 'bo', QUEST, NOW), null);
    // Saving the same thing again is not a fresh start; agreeing to more is one more.
    set({ limit: 1 });
    assert.equal(questCouponsFor(db).size, 0);
    set({ limit: 2 });
    assert.equal(questCouponsFor(db).get(QUEST)!.left, 1);
  });

  test('a body paying for it pays the price that was agreed, whatever the shop writes later', () => {
    set({ fundedByOrg: 'org1' });
    db.prepare('UPDATE offers SET value_thb = 5000 WHERE id = ?').run(OFFER);
    assert.equal(questCouponsFor(db).get(QUEST)!.valueTHB, 45);
    assert.equal(issueQuestCoupon(db, 'ana', QUEST, NOW)!.valueTHB, 45);
    set({ fundedByOrg: 'org1' });
    assert.equal(questCouponsFor(db).get(QUEST)!.valueTHB, 5000, 'until the team asks again');
  });

  test('a shop that takes its page down keeps the months it had', () => {
    set();
    used('ana');
    const before = questCouponReport(db).months;
    db.prepare("DELETE FROM local_shops WHERE id = 'shop1'").run();
    assert.deepEqual(questCouponReport(db).months, before);
    assert.equal(questCouponsFor(db).size, 0);
  });
});
