import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { createElement as h } from 'react';
import { Linking } from 'react-native';
import { RETIRED_CODE_PREFIX, SEED_QUESTS, type Quest, type QuestStage } from '@chivago/core';

import { HomeScreen } from '../src/screens/HomeScreen.tsx';
import { ACTIVITIES_ON_HOME, activitiesToJoin, cardsExpected } from '../src/screens/home/community.tsx';
import { __setAreaForTests } from '../src/state/area.ts';
import { mountScreen, server } from './interact.ts';
import * as fx from './fixtures.ts';

/**
 * Taking part, on Home.
 *
 * The owner's call of 24 December: Home did not show that this product is
 * about joining in with the people of a place. So the activities lead the
 * page, above the doors. These tests hold what may stand there: only what
 * somebody can really join, never a date nobody gave, and never a chore
 * dressed as an outing.
 */

const NOW = new Date('2026-12-24T02:00:00Z');
const seeded = (code: string): Quest => {
  const quest = SEED_QUESTS.find((q) => q.code === code);
  assert.ok(quest, `${code} is not in the seed`);
  return quest;
};
const ISLAND_FIVE = ['SG-01', 'SG-02', 'SG-03', 'SG-04', 'SG-05'].map(seeded);
const ISLAND_NOW = [...ISLAND_FIVE, seeded('SG-12'), seeded('SG-13')];
const dated = (id: string, startsAt: string, endsAt: string, over: Partial<NonNullable<Quest['event']>> = {}): Quest =>
  ({ ...seeded('SG-01'), id, code: `HQ-${id}`, event: { startsAt, endsAt, seats: 20, taken: 3, closed: false, ...over } });
const codes = (quests: Quest[], progress = {}) =>
  activitiesToJoin(quests, progress, 'koh-sichang', NOW).map((q) => q.code);

describe('which activities Home offers', () => {
  test('the ones done with other people come first, and the server order holds for the rest', () => {
    assert.deepEqual(codes(ISLAND_FIVE), ['SG-03', 'SG-04', 'SG-02', 'SG-01', 'SG-05']);
  });

  test('the own cup stands second, with the shops, and the walk has a card too', () => {
    assert.deepEqual(codes(ISLAND_NOW), ['SG-03', 'SG-12', 'SG-04', 'SG-02', 'SG-01', 'SG-05', 'SG-13']);
  });

  test('a surveyed stretch of shoreline is a measurement, not something to invite a visitor to', () => {
    assert.deepEqual(codes([seeded('SG-06'), seeded('SG-11'), seeded('SG-03')]), ['SG-03']);
  });

  test('another place, a retired quest and a filming brief are not offered', () => {
    const elsewhere = fx.quest();
    const retired = { ...seeded('SG-01'), id: 'r', code: `${RETIRED_CODE_PREFIX}SG-01` };
    const brief = { ...seeded('SG-01'), id: 'c', code: 'CC-01' };
    assert.deepEqual(codes([elsewhere, retired, brief, seeded('SG-02')]), ['SG-02']);
  });

  test('one with a date leads, soonest first', () => {
    const later = dated('later', '2026-12-31T02:00:00Z', '2026-12-31T05:00:00Z');
    const sooner = dated('sooner', '2026-12-26T02:00:00Z', '2026-12-26T05:00:00Z');
    assert.deepEqual(codes([...ISLAND_FIVE, later, sooner]).slice(0, 3), ['HQ-sooner', 'HQ-later', 'SG-03']);
  });

  test('one that is over, or that its organiser closed, is not an invitation', () => {
    const over = dated('over', '2026-12-20T02:00:00Z', '2026-12-20T05:00:00Z');
    const closed = dated('closed', '2026-12-26T02:00:00Z', '2026-12-26T05:00:00Z', { closed: true });
    assert.deepEqual(codes([over, closed]), []);
  });

  test('a full one stays: a place can open, and the card says it is full', () => {
    const full = dated('full', '2026-12-26T02:00:00Z', '2026-12-26T05:00:00Z', { taken: 20 });
    assert.deepEqual(codes([full]), ['HQ-full']);
  });

  test('one you joined and never reached goes when it is over; one with proof still to settle stays', () => {
    const over = dated('over', '2026-12-20T02:00:00Z', '2026-12-20T05:00:00Z');
    const at = (stage: QuestStage) => ({ over: fx.progress({ questId: 'over', stage }) });
    assert.deepEqual(codes([over], at('joined')), []);
    assert.deepEqual(codes([over], at('arrived')), ['HQ-over']);
    assert.deepEqual(codes([over], at('host_verification')), ['HQ-over']);
    assert.deepEqual(codes([over], at('complete')), []);
  });

  test('yours comes before all of them, and one you finished goes last', () => {
    const progress = {
      [seeded('SG-05').id]: fx.progress({ questId: seeded('SG-05').id, stage: 'arrived' }),
      [seeded('SG-03').id]: fx.progress({ questId: seeded('SG-03').id, stage: 'complete' }),
    };
    assert.deepEqual(codes(ISLAND_FIVE, progress), ['SG-05', 'SG-04', 'SG-02', 'SG-01', 'SG-03']);
  });

  test('the row holds a place for each card this release ships, so the doors do not move when they arrive', () => {
    assert.equal(cardsExpected('koh-sichang', NOW), ISLAND_NOW.length);
    assert.equal(cardsExpected('rmutt', NOW), 0);
    assert.ok(cardsExpected('samui', NOW) > 0);
  });

  test('it stops at a handful: the quests page has the rest', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...seeded('SG-01'), id: `q${i}`, code: `HQ-${i}` }));
    assert.equal(codes(many).length, ACTIVITIES_ON_HOME);
  });
});

const noop = () => {};
const props = {
  onOpenMap: noop, onOpenQuests: noop, onOpenWallet: noop, onOpenImpact: noop, onOpenConcierge: noop,
  onOpenSafety: noop, onOpenParty: noop, onOpenProfile: noop, now: NOW,
};
const routes = (over: Record<string, unknown> = {}) => ({
  '/places': [fx.place()], '/quests': { quests: ISLAND_FIVE, progress: {} }, ...over,
});
const HEAD = /Join in with the community/;

describe('the section on Home', () => {
  let restore: (() => void) | null = null;
  beforeEach(() => { __setAreaForTests('koh-sichang'); });
  afterEach(() => { restore?.(); restore = null; mock.restoreAll(); });

  const home = async (over: Record<string, unknown> = {}, more: object = {}) => {
    const s = server(routes(over)); restore = s.restore;
    return mountScreen(h(HomeScreen, { ...props, ...more }));
  };

  test('says what each activity is and who runs it', async () => {
    const ui = await home();
    assert.match(ui.text(), HEAD);
    assert.match(ui.text(), /Trash Hero/);
    assert.match(ui.text(), /Join a supervised island clean-up/);
    assert.match(ui.text(), /By ChivarGo team · Koh Sichang/);
    ui.unmount();
  });

  test('stands above the doors, on the first screen of a phone', async () => {
    const said = (await home()).text();
    assert.ok(said.search(HEAD) > 0 && said.search(HEAD) < said.indexOf('Wallet'));
  });

  test('a card opens its own activity, and "See all" opens the quests page', async () => {
    const opened: string[] = [];
    const ui = await home({}, { onOpenQuest: (id: string) => opened.push(id), onOpenQuests: () => opened.push('all') });
    await ui.press(/^Trash Hero/);
    await ui.press(/See all: Join in/);
    assert.deepEqual(opened, ['q-sg-trash-hero', 'all']);
    ui.unmount();
  });

  test('a shop reward tied to an activity is on its card', async () => {
    const coupon = { rewardName: 'Iced tea', merchant: 'Pier Cafe', valueTHB: null, left: 4, expiresDays: 7 } as unknown as Quest['coupon'];
    const ui = await home({ '/quests': { quests: [{ ...seeded('SG-03'), coupon }], progress: {} } });
    assert.match(ui.text(), /Coupon: Iced tea/);
    ui.unmount();
  });

  test('a date is shown when the activity has one, and none is made up when it does not', async () => {
    const soon = dated('soon', '2026-12-26T02:00:00Z', '2026-12-26T05:00:00Z');
    const ui = await home({ '/quests': { quests: [soon, seeded('SG-03')], progress: {} } });
    assert.match(ui.text(), /26 Dec 09:00–12:00|Dec 26 09:00–12:00/);
    assert.match(ui.text(), /17 of 20 places left/);
    assert.match(ui.text(), /Pilot schedule/);
    ui.unmount();
  });

  test('one an organiser wrote says what happens, or at least where to meet', async () => {
    const soon = { ...dated('soon', '2026-12-26T02:00:00Z', '2026-12-26T05:00:00Z'), code: 'H-1A2B3C', where: { en: 'Tham Phang beach', th: 'หาดถ้ำพัง' } };
    const told = { ...soon, id: 'told', code: 'H-4D5E6F', about: { en: 'Bring gloves.', th: 'นำถุงมือมาด้วย' } };
    const ui = await home({ '/quests': { quests: [soon, told], progress: {} } });
    assert.match(ui.text(), /Meet at Tham Phang beach/);
    assert.match(ui.text(), /Bring gloves\./);
    ui.unmount();
  });

  test('the island\'s own tourism club has a card that opens its page, counted like its Local Picks card', async () => {
    const open = mock.method(Linking, 'openURL', async () => true);
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    await ui.press(/^Workshops with islanders/);
    assert.equal(open.mock.calls[0]?.arguments[0], 'https://www.facebook.com/CBT.Sichang');
    const counted = s.calls.filter((c) => /shops\/picks\/sc-ko-sichang-community-based-tourism-club\/tap/.test(c.path));
    assert.deepEqual(counted.map((c) => c.body), [{ kind: 'page' }]);
    ui.unmount();
  });

  test('an area with nothing to join has no section, and no island club', async () => {
    __setAreaForTests('rmutt');
    const ui = await home();
    assert.doesNotMatch(ui.text(), HEAD);
    assert.doesNotMatch(ui.text(), /Workshops with islanders/);
    ui.unmount();
  });

  test('when the activities cannot be read it says so, and the rest of Home stands', async () => {
    const s = server({ '/places': [fx.place()] }); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    assert.match(ui.text(), /Could not load activities/);
    assert.ok(ui.labels().includes('Party'));
    ui.unmount();
  });

  test('says so in an area with no island club too, rather than showing nothing', async () => {
    __setAreaForTests('rmutt');
    const s = server({ '/places': [fx.place()] }); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    assert.match(ui.text(), /Could not load activities/);
    ui.unmount();
  });

  test('the button says where you are with it', async () => {
    const stage = (code: string, to: QuestStage) => [seeded(code).id, fx.progress({ questId: seeded(code).id, stage: to })];
    const full = dated('full', '2026-12-26T02:00:00Z', '2026-12-26T05:00:00Z', { taken: 20 });
    const ui = await home({ '/quests': {
      quests: [...ISLAND_FIVE, full],
      progress: Object.fromEntries([stage('SG-01', 'arrived'), stage('SG-02', 'host_verification'), stage('SG-04', 'complete')]),
    } });
    const ends = (name: string) => ui.labels().find((label) => label.startsWith(name))?.split(', ').at(-1);
    assert.equal(ends('Trash Hero'), 'Join in');
    assert.equal(ends('Local Treasure'), 'Done');
    assert.equal(ends('Secret Recipe'), 'Waiting for approval');
    assert.ok(ui.labels().some((label) => label.startsWith('Sichang Explorer') && label.endsWith('Carry on')));
    assert.ok(ui.labels().some((label) => label.endsWith('Every place is taken, Full')));
    ui.unmount();
  });

  test('the boats are not on Home any more', async () => {
    const ui = await home({}, { onOpenBoats: noop, onOpenBoatBack: noop });
    assert.ok(!ui.labels().includes('Boats and piers'));
    assert.ok(!ui.labels().includes('Do not miss the boat back'));
    ui.unmount();
  });
});
