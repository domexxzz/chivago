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
import { mountScreen, server } from './interact.ts';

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
      for (const line of [brief.summary, ...brief.requirements, ...(brief.note ? [brief.note] : [])]) {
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

  test('the walk names both buttons to press, the four hours and the daylight', async () => {
    const ui = await atTheSite('SG-13');
    assert.match(ui.text(), /open Tha Lang pier in the app and check in/);
    assert.match(ui.text(), /within 4 hours of that check-in, then press “I’m at the site”/);
    assert.match(ui.text(), /daylight/);
  });
});
