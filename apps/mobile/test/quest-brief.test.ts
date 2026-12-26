/**
 * What each island quest asks for, and what its proof form asks back.
 */
import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';
import { createElement as h } from 'react';
import { ACTIVE_QUESTS, isShoreStretch } from '@chivago/core';

import { questArtworkSource } from '../src/components/QuestArtwork.tsx';
import { sichangPilotBrief } from '../src/data/sichang-quests.ts';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { QuestDetailScreen } from '../src/screens/QuestDetail.tsx';
import * as fx from './fixtures.ts';
import { mountScreen, refuses, server } from './interact.ts';

const noop = () => {};
const quests = ACTIVE_QUESTS.filter((q) => !isShoreStretch(q.id));
const seeded = (code: string) => ACTIVE_QUESTS.find((q) => q.code === code)!;

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; __setLocaleForTests('en'); });

/** A quest open at its site, where the photographs are taken. */
const atTheSite = async (code: string) => {
  const quest = seeded(code);
  const path = `/quests/${quest.id}`;
  const net = server({
    [path]: { quest, voucher: null, progress: fx.progress({ questId: quest.id, stage: 'arrived' }) },
    [`${path}/statement`]: { statement: null },
  });
  restore = net.restore;
  return mountScreen(h(QuestDetailScreen, { questId: quest.id, onBack: noop, onOpenWallet: noop, onToast: noop, onPointsChanged: noop }));
};

describe('every island quest a visitor can join', () => {
  test('says what to do in three languages', () => {
    for (const { code } of quests) {
      const brief = sichangPilotBrief(code);
      assert.ok(brief, `${code} opens with no list of what to do`);
      for (const line of [brief.summary, ...brief.requirements, ...(brief.note ? [brief.note] : []), ...Object.values(brief.start ?? {})]) {
        assert.ok(line.en && line.th && line.zh, `${code}: "${line.en}" is missing a language`);
      }
    }
  });

  test('has a picture of its own', () => {
    const pictures = quests.map((q) => questArtworkSource(q));
    assert.equal(new Set(pictures).size, quests.length, 'two quests share one picture');
  });
});

describe('the proof form', () => {
  test('asks a clean-up for its weight', async () => {
    const ui = await atTheSite('SG-03');
    assert.match(ui.text(), /Waste collected \(kg\)/);
    assert.match(ui.text(), /weight of waste collected/);
  });

  for (const code of ['SG-12', 'SG-13', 'SG-02']) {
    test(`does not ask ${code} what its rubbish weighed`, async () => {
      __setLocaleForTests('th');
      const ui = await atTheSite(code);
      assert.match(ui.text(), /ส่งหลักฐาน/);
      assert.doesNotMatch(ui.text(), /น้ำหนักขยะ/);
      assert.match(ui.text(), /ตรวจสอบโดยผู้จัดภายใน 24 ชม\./);
    });
  }
});

describe('the two everyday quests', () => {
  test('the own cup asks the shop first, and says that no shop has signed up', async () => {
    __setLocaleForTests('th');
    const ui = await atTheSite('SG-12');
    assert.match(ui.text(), /ถามร้านก่อน/);
    assert.match(ui.text(), /ยังไม่มีร้านที่ตกลงเข้าร่วม/);
  });

  test('both say how long to wait before the proof can go', async () => {
    for (const code of ['SG-12', 'SG-13']) {
      const ui = await atTheSite(code);
      assert.match(ui.text(), /10 minutes/, code);
      restore?.();
    }
  });

  test('arriving on the walk is a check-in, so the balance is read again', async () => {
    const quest = seeded('SG-13');
    const path = `/quests/${quest.id}`;
    const net = server({
      '/config': { fenceOff: true },
      [path]: { quest, voucher: null, progress: fx.progress({ questId: quest.id, stage: 'joined' }) },
      [`POST ${path}/arrive`]: fx.progress({ questId: quest.id, stage: 'arrived' }),
      [`${path}/statement`]: { statement: null },
    });
    restore = net.restore;
    let refreshed = 0;
    const ui = await mountScreen(h(QuestDetailScreen, {
      questId: quest.id, onBack: noop, onOpenWallet: noop, onToast: noop, onPointsChanged: () => { refreshed += 1; },
    }));
    await ui.press(/I’m at the site|I'm at the site/);
    assert.ok(net.calls.some((c) => c.method === 'POST' && c.path === `${path}/arrive`));
    assert.equal(refreshed, 1);
  });

  /** SG-13 joined and not yet arrived, with the check-ins this person has made today. */
  const setOff = async (checkedIn: string[], answer: Record<string, unknown> = {}) => {
    const quest = seeded('SG-13');
    const path = `/quests/${quest.id}`;
    const net = server({
      '/config': { fenceOff: true },
      '/checkins/today': checkedIn,
      [path]: { quest, voucher: null, progress: fx.progress({ questId: quest.id, stage: 'joined' }) },
      [`${path}/statement`]: { statement: null },
      ...answer,
    });
    restore = net.restore;
    const said: string[] = [];
    let refreshed = 0;
    const ui = await mountScreen(h(QuestDetailScreen, {
      questId: quest.id, onBack: noop, onOpenWallet: noop, onToast: (m: string) => { said.push(m); }, onPointsChanged: () => { refreshed += 1; },
    }));
    return { ui, net, said, refreshed: () => refreshed };
  };

  test('the walk is started from its own page, at the pier', async () => {
    const { ui, net, said, refreshed } = await setOff([], {
      'POST /places/sc-pier/checkin': { awarded: true, pointsAwarded: 20, walk: null },
    });
    await ui.press('Check in at Tha Lang pier');
    assert.ok(net.calls.some((c) => c.method === 'POST' && c.path === '/places/sc-pier/checkin'));
    assert.deepEqual(said, ['Checked in · +20 Trip Points']);
    assert.equal(refreshed(), 1);
    assert.match(ui.text(), /Checked in at Tha Lang pier today/);
    await assert.rejects(ui.press('Check in at Tha Lang pier'), /no pressable/);
  });

  test('somebody who already checked in at the pier is only asked to arrive', async () => {
    const { ui } = await setOff(['sc-pier']);
    assert.match(ui.text(), /Checked in at Tha Lang pier today/);
    await assert.rejects(ui.press('Check in at Tha Lang pier'), /no pressable/);
  });

  test('somebody already checked in at the palace is told a walk cannot be measured today', async () => {
    for (const today of [['sc-palace'], ['sc-pier', 'sc-palace']]) {
      const { ui } = await setOff(today);
      assert.match(ui.text(), /Already checked in at the palace today/);
      assert.doesNotMatch(ui.text(), /Reach the palace within 4 hours of that/);
      await assert.rejects(ui.press('Check in at Tha Lang pier'), /no pressable/);
      assert.ok(ui.find(/I’m at the site|I'm at the site/), 'somebody who just walked there still has to arrive');
      restore?.();
    }
  });

  test('a walk that brought them to the pier is said beside the check-in', async () => {
    const walk = { fromPlaceId: 'sc-shops', fromPlaceName: 'Shop row', metres: 900, minutes: 12, points: 30 };
    const { ui, said } = await setOff([], { 'POST /places/sc-pier/checkin': { awarded: true, pointsAwarded: 20, walk } });
    await ui.press('Check in at Tha Lang pier');
    assert.deepEqual(said, ['Checked in · +20 Trip Points · +30 T for walking here from Shop row']);
  });

  test('where they walked from is named in the language they read', async () => {
    const walk = {
      fromPlaceId: 'sc-shops', fromPlaceName: 'Shop row', fromPlace: { en: 'Shop row', th: 'ย่านร้านค้า', zh: '商铺街' },
      metres: 900, minutes: 12, points: 30,
    };
    __setLocaleForTests('zh');
    const { ui, said } = await setOff([], { 'POST /places/sc-pier/checkin': { awarded: true, pointsAwarded: 20, walk } });
    await ui.press('在塔朗码头签到');
    assert.match(said.join(), /从商铺街步行到此/);
  });

  test('a pier already checked in, that the page did not know of, does not send them home until tomorrow', async () => {
    const { ui, said, refreshed } = await setOff([], {
      '/checkins/today': refuses('INTERNAL', 'no'),
      'POST /places/sc-pier/checkin': { awarded: false, pointsAwarded: 0, walk: null },
    });
    await ui.press('Check in at Tha Lang pier');
    assert.match(said.join(), /^Checked in at Tha Lang pier today/);
    assert.equal(refreshed(), 0);
  });

  test('arriving is never held back by a start that was missed', async () => {
    const quest = seeded('SG-13');
    const { ui, net } = await setOff([], { [`POST /quests/${quest.id}/arrive`]: fx.progress({ questId: quest.id, stage: 'arrived' }) });
    await ui.press(/I’m at the site|I'm at the site/);
    assert.ok(net.calls.some((c) => c.path === `/quests/${quest.id}/arrive`));
  });

  test('a start the server refuses is not shown as made', async () => {
    const { ui, said, refreshed } = await setOff([], { 'POST /places/sc-pier/checkin': refuses('OUTSIDE_GEOFENCE', 'You are 900 m away') });
    await ui.press('Check in at Tha Lang pier');
    assert.deepEqual(said, ['Move closer to the activity location and try again.']);
    assert.equal(refreshed(), 0);
    assert.doesNotMatch(ui.text(), /Checked in at Tha Lang pier today/);
  });

  test('no other quest offers a check-in at a place', async () => {
    const quest = seeded('SG-12');
    const path = `/quests/${quest.id}`;
    const net = server({
      [path]: { quest, voucher: null, progress: fx.progress({ questId: quest.id, stage: 'joined' }) },
      [`${path}/statement`]: { statement: null },
    });
    restore = net.restore;
    const ui = await mountScreen(h(QuestDetailScreen, { questId: quest.id, onBack: noop, onOpenWallet: noop, onToast: noop, onPointsChanged: noop }));
    assert.doesNotMatch(ui.text(), /Check in at/);
    assert.ok(!net.calls.some((c) => c.path === '/checkins/today'));
  });

  test('the walk names both buttons to press, the four hours and the daylight', async () => {
    const ui = await atTheSite('SG-13');
    assert.match(ui.text(), /press “Check in at Tha Lang pier” on this page as you set off/);
    assert.match(ui.text(), /within 4 hours of that check-in, then press “I’m at the site”/);
    assert.match(ui.text(), /daylight/);
  });
});
