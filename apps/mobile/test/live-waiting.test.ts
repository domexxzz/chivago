/**
 * The two screens that wait on somebody else, and what they do while they wait.
 *
 * A traveller submits proof and a host approves it; a traveller holds a coupon
 * up and a counter scans it. Both screens used to be whatever the server said
 * when they opened, so on stage the approval landed and the phone showed the
 * same waiting panel it had shown a minute earlier. These tests are about the
 * screen changing WITHOUT anybody pressing anything, and - just as much - about
 * the asking stopping: when the answer lands, when the screen closes, when the
 * app is folded away.
 *
 * The gap between asks is shrunk to a few milliseconds here. See
 * `__setWatchEveryMsForTests`; four seconds in a suite would mean these tests
 * were never written.
 */
import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';
import { createElement as h } from 'react';

import { QuestDetailScreen } from '../src/screens/QuestDetail.tsx';
import { VoucherSheet } from '../src/components/VoucherSheet.tsx';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { __setWatchEveryMsForTests } from '../src/state/store.tsx';
import { AppState } from 'react-native';
import { mountScreen, offline, server, settle } from './interact.ts';
import * as fx from './fixtures.ts';

const noop = () => {};
const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

/** Waiting on the host: proof is in, nothing left for the traveller to press. */
const waiting = {
  userId: 'u', questId: 'q1', stage: 'host_verification' as const, joinedAt: days(-1), arrivedAt: days(-1),
  proofSubmittedAt: days(-1), verifiedAt: null, rejectedAt: null, rejectionReason: null, weightKg: null,
};
const approved = { ...waiting, stage: 'complete' as const, verifiedAt: days(0), weightKg: 1.5 };
/** A refusal puts the quest back on `arrived`, with the reason beside it. */
const refused = {
  ...waiting, stage: 'arrived' as const, rejectedAt: days(0),
  rejectionReason: { en: 'The photo does not show the beach.', th: 'รูปไม่เห็นชายหาด', zh: '照片看不到海滩。' },
};

const voucher = (over = {}) => ({
  id: 'v1', code: 'CHV-7Q2X', offerId: 'r1', merchant: 'ร้านกาแฟท่าล่าง', costPoints: 0, issuedAt: days(-1),
  expiresAt: days(29), redeemedAt: null, sourceKind: 'quest' as const, sourceRef: 'quest:q1', shopId: 'shop-1',
  valueTHB: 45, status: 'active' as const, rewardName: 'Iced coffee', ...over,
});

let restore: (() => void) | null = null;
afterEach(() => {
  restore?.();
  restore = null;
  __setLocaleForTests('en');
  __setWatchEveryMsForTests();
  folded('active');
});

/**
 * Let a few asks go by.
 *
 * Not one `settle`: a tick is a timer firing, then a fetch resolving, then a
 * render. Each loop gives all three a turn, and several loops cover an ask
 * that happens to land on the wrong side of one.
 */
/**
 * The phone goes into a pocket, or the browser tab goes behind another one.
 *
 * `AppState` on web reads the document's visibility, and there is no document
 * here, so the state is written directly. What the hook does with it is the
 * thing under test; how the platform arrives at it is not.
 */
const folded = (state: 'active' | 'background') => {
  Object.defineProperty(AppState, 'currentState', { value: state, configurable: true });
};

const ticks = async (n = 6) => {
  for (let i = 0; i < n; i += 1) {
    await new Promise((done) => { setTimeout(done, 4); });
    await settle();
  }
};

/** The quest screen, with a route whose answer the test can change mid-flight. */
const openQuest = (answers: () => Record<string, unknown>) => {
  const net = server({
    '/quests/q1': () => ({ quest: fx.quest({ rewardPoints: 0, rewardExp: 200 }), voucher: null, ...answers() }),
    '/quests/q1/statement': { statement: null },
    '/statements/mine': { statements: [] },
  });
  restore = net.restore;
  return net;
};

describe('waiting for the host to decide', () => {
  test('an approval reaches the screen on its own, and brings the coupon with it', async () => {
    __setWatchEveryMsForTests(3);
    let decision: Record<string, unknown> = { progress: waiting };
    openQuest(() => decision);
    const ui = await mountScreen(h(QuestDetailScreen, {
      questId: 'q1', onBack: noop, onOpenWallet: noop, onToast: noop, onPointsChanged: noop,
    }));

    assert.match(ui.text(), /verif/i, 'opens on the waiting panel');
    assert.doesNotMatch(ui.text(), /Iced coffee/);

    // The host approves. NOBODY TOUCHES THE PHONE after this line.
    decision = { progress: approved, voucher: voucher() };
    await ticks();

    assert.match(ui.text(), /Iced coffee/, 'the coupon appeared by itself');
    ui.unmount();
  });

  test('a refusal reaches the screen on its own, with the reason', async () => {
    __setWatchEveryMsForTests(3);
    let decision: Record<string, unknown> = { progress: waiting };
    openQuest(() => decision);
    const ui = await mountScreen(h(QuestDetailScreen, {
      questId: 'q1', onBack: noop, onOpenWallet: noop, onToast: noop, onPointsChanged: noop,
    }));
    assert.doesNotMatch(ui.text(), /does not show the beach/);

    decision = { progress: refused };
    await ticks();

    assert.match(ui.text(), /does not show the beach/, 'the reason appeared by itself');
    ui.unmount();
  });

  test('the asking stops once the answer has landed', async () => {
    __setWatchEveryMsForTests(3);
    let decision: Record<string, unknown> = { progress: waiting };
    const net = openQuest(() => decision);
    const ui = await mountScreen(h(QuestDetailScreen, {
      questId: 'q1', onBack: noop, onOpenWallet: noop, onToast: noop, onPointsChanged: noop,
    }));

    decision = { progress: approved, voucher: voucher() };
    await ticks();
    const asked = net.calls.filter((c) => c.path.startsWith('/quests/q1')).length;
    await ticks(8);
    const asksSince = net.calls.filter((c) => c.path.startsWith('/quests/q1')).length - asked;

    assert.equal(asksSince, 0, 'kept asking after the answer arrived');
    ui.unmount();
  });

  test('a screen that is never waiting never asks twice', async () => {
    __setWatchEveryMsForTests(3);
    const net = openQuest(() => ({ progress: approved, voucher: voucher() }));
    const ui = await mountScreen(h(QuestDetailScreen, {
      questId: 'q1', onBack: noop, onOpenWallet: noop, onToast: noop, onPointsChanged: noop,
    }));
    await ticks();

    assert.equal(net.calls.filter((c) => c.path === '/quests/q1').length, 1);
    ui.unmount();
  });

  test('folding the app away stops the asking, and coming back resumes it', async () => {
    __setWatchEveryMsForTests(3);
    const net = openQuest(() => ({ progress: waiting }));
    const ui = await mountScreen(h(QuestDetailScreen, {
      questId: 'q1', onBack: noop, onOpenWallet: noop, onToast: noop, onPointsChanged: noop,
    }));
    await ticks(3);
    assert.ok(net.calls.filter((c) => c.path === '/quests/q1').length > 1, 'was asking while in front');

    folded('background');
    const asleep = net.calls.length;
    await ticks(8);
    assert.equal(net.calls.length, asleep, 'kept asking while the app was folded away');

    folded('active');
    await ticks(4);
    assert.ok(net.calls.length > asleep, 'did not start asking again on coming back');
    ui.unmount();
  });

  test('closing the screen stops the asking', async () => {
    __setWatchEveryMsForTests(3);
    const net = openQuest(() => ({ progress: waiting }));
    const ui = await mountScreen(h(QuestDetailScreen, {
      questId: 'q1', onBack: noop, onOpenWallet: noop, onToast: noop, onPointsChanged: noop,
    }));
    await ticks(3);
    assert.ok(net.calls.filter((c) => c.path === '/quests/q1').length > 1, 'was asking while open');

    ui.unmount();
    const atClose = net.calls.length;
    await ticks(8);

    assert.equal(net.calls.length, atClose, 'kept asking after the screen closed');
  });

  test('the signal dropping while waiting leaves the screen exactly as it was', async () => {
    __setWatchEveryMsForTests(3);
    let decision: unknown = { progress: waiting };
    const net = server({
      '/quests/q1': () => (decision === null
        ? offline()
        : { quest: fx.quest({ rewardPoints: 0, rewardExp: 200 }), voucher: null, ...(decision as object) }),
      '/quests/q1/statement': { statement: null },
      '/statements/mine': { statements: [] },
    });
    restore = net.restore;
    const ui = await mountScreen(h(QuestDetailScreen, {
      questId: 'q1', onBack: noop, onOpenWallet: noop, onToast: noop, onPointsChanged: noop,
    }));
    const waitingPanel = ui.text();

    decision = null; // the connection dies, and stays dead for several asks
    await ticks(8);

    assert.equal(ui.text(), waitingPanel, 'a failed ask changed the screen');
    ui.unmount();
  });
});

describe('holding a coupon up to the counter', () => {
  const openCoupon = (answers: () => unknown[]) => {
    const net = server({ 'GET /vouchers': () => answers() });
    restore = net.restore;
    return net;
  };

  test('the shop taking it turns the coupon over by itself, and the QR goes', async () => {
    __setWatchEveryMsForTests(3);
    let backpack: unknown[] = [voucher()];
    openCoupon(() => backpack);
    const ui = await mountScreen(h(VoucherSheet, { voucher: voucher(), onClose: noop }));

    assert.match(ui.text(), /CHV-7Q2X/);
    assert.doesNotMatch(ui.text(), /\bUsed\b/);

    // The counter scans it. NOBODY TOUCHES THE PHONE after this line.
    backpack = [voucher({ status: 'redeemed', redeemedAt: days(0) })];
    await ticks();

    assert.match(ui.text(), /\bUsed\b/, 'the coupon still called itself unspent');
    assert.match(ui.text(), /shop has taken this coupon/);
    ui.unmount();
  });

  test('it tells the backpack behind it, so the list is not left stale', async () => {
    __setWatchEveryMsForTests(3);
    let backpack: unknown[] = [voucher()];
    openCoupon(() => backpack);
    const told: string[] = [];
    const ui = await mountScreen(h(VoucherSheet, {
      voucher: voucher(), onClose: noop, onUpdated: (v: { status: string }) => told.push(v.status),
    }));

    backpack = [voucher({ status: 'redeemed', redeemedAt: days(0) })];
    await ticks();

    assert.deepEqual(told, ['redeemed'], 'told the list once, with the new status');
    ui.unmount();
  });

  test('a coupon that is already spent asks nothing at all', async () => {
    __setWatchEveryMsForTests(3);
    const net = openCoupon(() => [voucher({ status: 'redeemed' })]);
    const ui = await mountScreen(h(VoucherSheet, {
      voucher: voucher({ status: 'redeemed', redeemedAt: days(-1) }), onClose: noop,
    }));
    await ticks();

    assert.equal(net.calls.filter((c) => c.path === '/vouchers').length, 0);
    assert.match(ui.text(), /\bUsed\b/);
    ui.unmount();
  });

  test('closing the coupon stops the asking', async () => {
    __setWatchEveryMsForTests(3);
    const net = openCoupon(() => [voucher()]);
    const ui = await mountScreen(h(VoucherSheet, { voucher: voucher(), onClose: noop }));
    await ticks(3);
    assert.ok(net.calls.length > 0, 'was asking while open');

    ui.unmount();
    const atClose = net.calls.length;
    await ticks(8);

    assert.equal(net.calls.length, atClose, 'kept asking after the coupon was closed');
  });

  test('the signal dropping leaves the coupon on screen, QR and all', async () => {
    __setWatchEveryMsForTests(3);
    const net = server({ 'GET /vouchers': () => offline() });
    restore = net.restore;
    const ui = await mountScreen(h(VoucherSheet, { voucher: voucher(), onClose: noop }));
    const held = ui.text();

    await ticks(8);

    assert.equal(ui.text(), held, 'a failed ask changed the coupon');
    assert.match(ui.text(), /CHV-7Q2X/);
    ui.unmount();
  });
});
