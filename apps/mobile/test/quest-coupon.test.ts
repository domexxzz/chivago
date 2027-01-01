/**
 * A shop's coupon from a quest, on every screen it reaches: promised before
 * the work, held after it, opened at the counter, and counted for the shop.
 */
import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';
import { createElement as h } from 'react';
import { TextInput } from 'react-native';
import { progressionFor } from '@chivago/core';

import { QuestDetailScreen } from '../src/screens/QuestDetail.tsx';
import { QuestRow } from '../src/screens/MissionsScreen.tsx';
import { WalletScreen } from '../src/screens/WalletScreen.tsx';
import { ShopQuestCouponsPanel } from '../src/components/ShopQuestCouponsPanel.tsx';
import { ShopRewardsPanel } from '../src/components/ShopRewardsPanel.tsx';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { mount, mountScreen, server } from './interact.ts';
import * as fx from './fixtures.ts';

const noop = () => {};
const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const coupon = (over = {}) => ({
  rewardName: 'กาแฟเย็น 1 แก้ว', merchant: 'ร้านกาแฟท่าล่าง', shopId: 'shop-1', valueTHB: 45, expiresDays: 30, left: 12, ...over,
});
const voucher = (over = {}) => ({
  id: 'v1', code: 'CHV-7Q2X', offerId: 'r1', merchant: 'ร้านกาแฟท่าล่าง', costPoints: 0, issuedAt: days(-1), expiresAt: days(29),
  redeemedAt: null, sourceKind: 'quest' as const, sourceRef: 'quest:q1', shopId: 'shop-1', status: 'active' as const,
  rewardName: 'กาแฟเย็น 1 แก้ว', ...over,
});
const quest = (over = {}) => fx.quest({ rewardPoints: 0, rewardExp: 200, ...over });
const done = {
  userId: 'u', questId: 'q1', stage: 'complete' as const, joinedAt: days(-1), arrivedAt: days(-1), proofSubmittedAt: days(-1),
  verifiedAt: days(0), rejectedAt: null, rejectionReason: null, weightKg: 1.5,
};

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; __setLocaleForTests('en'); });

const openQuest = async (data: Record<string, unknown>) => {
  const net = server({ '/quests/q1': { progress: null, voucher: null, ...data }, '/quests/q1/statement': { statement: null } });
  restore = net.restore;
  return mountScreen(h(QuestDetailScreen, { questId: 'q1', onBack: noop, onOpenWallet: noop, onToast: noop, onPointsChanged: noop }));
};
const openBackpack = async (vouchers: unknown[]) => {
  const net = server({
    'GET /wallet': fx.wallet({ progression: progressionFor(200) }),
    'GET /companions': { companions: [], summary: { found: 0, total: 5, grown: 0 }, speciesAsOf: '2026-09-01' },
    'GET /passport': { visited: [], selfReported: [], evidence: [] },
    'GET /vouchers': vouchers,
  });
  restore = net.restore;
  return mountScreen(h(WalletScreen, {
    onOpenMarket: noop, onOpenAccount: noop, refreshKey: 0, notifications: [], unread: 0,
    onMarkRead: noop, onMarkAllRead: noop, onOpenQuest: noop, onOpenCompanion: noop,
  }));
};

describe('before the work', () => {
  test('the quest says what the coupon is, that a host must approve, and how many are left', async () => {
    __setLocaleForTests('th');
    const ui = await openQuest({ quest: quest({ coupon: coupon() }) });
    assert.match(ui.text(), /กาแฟเย็น 1 แก้ว/);
    assert.match(ui.text(), /ได้เมื่อผู้รับรองอนุมัติงานของคุณ ขณะที่ยังมีคูปองเหลือ/);
    assert.match(ui.text(), /เหลือ 12 ใบ/);
    ui.unmount();
  });

  test('a quest without one says nothing about coupons', async () => {
    const ui = await openQuest({ quest: quest() });
    assert.doesNotMatch(ui.text(), /[Cc]oupon/);
    ui.unmount();
  });

  test('the list names the coupon, to the eye and to a screen reader, until the quest is done', () => {
    const row = mount(h(QuestRow, { quest: quest({ coupon: coupon() }), progress: null, onPress: noop }));
    assert.match(row.text(), /Coupon: กาแฟเย็น 1 แก้ว/);
    assert.match(row.labels().join(), /coupon: กาแฟเย็น 1 แก้ว, ร้านกาแฟท่าล่าง/);
    row.unmount();
    const after = mount(h(QuestRow, { quest: quest({ coupon: coupon() }), progress: done, onPress: noop }));
    assert.doesNotMatch(after.text(), /Coupon/);
    after.unmount();
  });
});

describe('after it', () => {
  test('the finished quest hands over the coupon, and drops the promise', async () => {
    const ui = await openQuest({ quest: quest({ coupon: coupon() }), progress: done, voucher: voucher() });
    assert.match(ui.text(), /You earned a coupon/);
    assert.doesNotMatch(ui.text(), /Yours once the host approves/);
    assert.doesNotMatch(ui.text(), /CHV-7Q2X/, 'the code waits for the counter');
    await ui.pressText('Show coupon');
    assert.match(ui.text(), /CHV-7Q2X/);
    assert.match(ui.text(), /earned this with a quest/);
    assert.doesNotMatch(ui.text(), /settled to the merchant/, 'nobody paid this shop points');
    ui.unmount();
  });

  test('one past its date says so and offers no code', async () => {
    const ui = await openQuest({ quest: quest(), progress: done, voucher: voucher({ expiresAt: days(-1) }) });
    assert.match(ui.text(), /No longer valid/);
    assert.doesNotMatch(ui.text(), /Show coupon/);
    ui.unmount();
  });

  test('an EXP quest shows its EXP and never "+0 Green Points"', async () => {
    const ui = await openQuest({ quest: quest(), progress: done });
    assert.match(ui.text(), /\+200 EXP/);
    assert.match(ui.text(), /EXP added/);
    assert.doesNotMatch(ui.text(), /\+0|Green Points added/);
    ui.unmount();
  });

  test('a quest that pays points still says so', async () => {
    const ui = await openQuest({ quest: fx.quest(), progress: done });
    assert.match(ui.text(), /\+150/);
    assert.match(ui.text(), /Green Points added/);
    ui.unmount();
  });
});

describe('in the backpack', () => {
  test('a coupon opens to its code', async () => {
    const ui = await openBackpack([voucher()]);
    assert.match(ui.text(), /กาแฟเย็น 1 แก้ว/);
    assert.match(ui.text(), /Quest reward/);
    await ui.press(/^Show coupon: กาแฟเย็น/);
    assert.match(ui.text(), /Show this to the merchant/);
    ui.unmount();
  });

  test('a used one, and one past its date, are marked and do not open', async () => {
    const ui = await openBackpack([
      voucher({ status: 'redeemed', redeemedAt: days(0) }),
      voucher({ id: 'v2', code: 'CHV-OLD1', rewardName: 'Old tea', expiresAt: days(-2) }),
    ]);
    assert.match(ui.text(), /Used/);
    assert.match(ui.text(), /Expired/);
    assert.equal(ui.find(/^Show coupon: กาแฟเย็น/)?.props.disabled, true);
    assert.equal(ui.find(/^Show coupon: Old tea/)?.props.disabled, true);
    ui.unmount();
  });
});

describe('what the shop reads', () => {
  const line = { questId: 'q1', questName: { en: 'Trash Hero', th: 'ฮีโร่เก็บขยะ' }, rewardName: 'กาแฟเย็น 1 แก้ว', giving: true, limit: 50, issued: 9, used: 4 };
  test('given and used apart, how to stop, and never the word customers', () => {
    __setLocaleForTests('th');
    const ui = mount(h(ShopQuestCouponsPanel, { lines: [line] }));
    assert.match(ui.text(), /ใช้แล้ว 4 ใบ · ออกไป 9 จาก 50 ใบ/);
    assert.match(ui.text(), /ให้ซ่อนของรางวัลนั้น/);
    assert.doesNotMatch(ui.text(), /ลูกค้า|ตอนนี้ไม่ได้แจกแล้ว/);
    ui.unmount();
  });
  test('a stopped one says it has stopped', () => {
    const ui = mount(h(ShopQuestCouponsPanel, { lines: [{ ...line, giving: false }] }));
    assert.match(ui.text(), /Not being given now/);
    ui.unmount();
  });
});

describe('the shop’s own list of rewards', () => {
  const reward = (over = {}) => ({
    id: 'r1', shopId: 'shop-1', name: 'กาแฟเย็น 1 แก้ว', costPoints: 120, valueTHB: 45, currency: 'trip', available: true, questOnly: false, ...over,
  });
  const openRewards = async (rewards: unknown[]) => {
    __setLocaleForTests('th');
    const net = server({ '/shops/shop-1/rewards': rewards, 'PUT /shops/shop-1/rewards/r1': reward({ questOnly: true }) });
    restore = net.restore;
    return { ui: await mountScreen(h(ShopRewardsPanel, { shopId: 'shop-1' })), calls: net.calls };
  };
  const boxes = (ui: Awaited<ReturnType<typeof openRewards>>['ui']) =>
    ui.root.findAllByType(TextInput).map((n) => String(n.props.placeholder ?? ''));

  test('a reward a quest gives shows no price in points, and has no box to set one', async () => {
    const { ui, calls } = await openRewards([reward({ questOnly: true })]);
    assert.match(ui.text(), /เฉพาะคนทำภารกิจ แลกแต้มไม่ได้ · ฿45/);
    assert.doesNotMatch(ui.text(), /120 แต้มทริป/);
    await ui.pressText(/^แก้ไข$/);
    assert.ok(!boxes(ui).some((p) => /แต้มทริป/.test(p)), 'no price box');
    assert.ok(boxes(ui).some((p) => /มูลค่า/.test(p)), 'its worth in baht can still change');
    await ui.pressText(/^บันทึกของรางวัล$/);
    const sent = calls.find((c) => c.method === 'PUT')!.body as { costPoints: number };
    assert.equal(sent.costPoints, 120, 'the price it had is kept, so the server takes the save');
    ui.unmount();
  });

  test('any other reward still shows its price, and a box for it', async () => {
    const { ui } = await openRewards([reward()]);
    assert.match(ui.text(), /120 แต้มทริป · ฿45/);
    await ui.pressText(/^แก้ไข$/);
    assert.ok(boxes(ui).some((p) => /แต้มทริป/.test(p)));
    ui.unmount();
  });
});
