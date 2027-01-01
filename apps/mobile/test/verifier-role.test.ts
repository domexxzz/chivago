/** Who checked the work, on the card a passed quest shows. */
import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';
import { createElement as h } from 'react';
import type { QuestProgress } from '@chivago/core';

import { QuestDetailScreen } from '../src/screens/QuestDetail.tsx';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { mountScreen, server } from './interact.ts';
import * as fx from './fixtures.ts';

const noop = () => {};
const at = '2027-01-09T05:00:00.000Z';
const done = (verifiedBy?: unknown) => ({
  userId: 'u', questId: 'q1', stage: 'complete', joinedAt: at, arrivedAt: at, proofSubmittedAt: at, verifiedAt: at,
  rejectedAt: null, rejectionReason: null, weightKg: null, verifiedBy,
}) as QuestProgress;

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; __setLocaleForTests('en'); });

async function read(progress: QuestProgress, locale: 'th' | 'en' | 'zh' = 'th'): Promise<string> {
  __setLocaleForTests(locale);
  const quest = fx.quest({ rewardPoints: 0, rewardExp: 100 });
  const net = server({ '/quests/q1': { quest, progress, voucher: null }, '/quests/q1/statement': { statement: null } });
  restore = net.restore;
  const ui = await mountScreen(h(QuestDetailScreen, { questId: 'q1', onBack: noop, onOpenWallet: noop, onToast: noop, onPointsChanged: noop }));
  return ui.text();
}

describe('a quest that passed', () => {
  test('says who checked it, as a role', async () => {
    assert.match(await read(done('team')), /ตรวจโดยทีม ChivarGo/);
  });

  test('tells a municipality from the community', async () => {
    const town = await read(done('municipality'));
    assert.match(town, /ตรวจโดยเทศบาล/);
    assert.doesNotMatch(town, /ตรวจโดยชุมชน/);
  });

  test('in the language the phone is in', async () => {
    assert.match(await read(done('community'), 'en'), /Checked by the local community/);
  });

  for (const [what, by] of [['work passed before this was kept', null], ['an older server', undefined], ['a role this app does not know', 'committee']] as const) {
    test(`${what} shows the card and no role`, async () => {
      const said = await read(done(by));
      assert.match(said, /\+100 EXP/);
      assert.doesNotMatch(said, /ตรวจโดย/);
    });
  }
});
