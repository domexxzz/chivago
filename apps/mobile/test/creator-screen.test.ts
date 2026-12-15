import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';
import { createElement as h } from 'react';

import { CREATOR_BRIEFS, creatorQuest } from '@chivago/core';
import { CreatorScreen } from '../src/screens/CreatorScreen.tsx';
import { CommunityFeedScreen } from '../src/screens/CommunityFeedScreen.tsx';
import { MiniGameScreen } from '../src/screens/MiniGameScreen.tsx';
import { QuestDetailScreen } from '../src/screens/QuestDetail.tsx';
import { MissionsScreen } from '../src/screens/MissionsScreen.tsx';
import { mountScreen, server } from './interact.ts';
import * as fx from './fixtures.ts';

const HOST = { id: 'h1', name: 'Sample Host', type: 'community' } as const;
const post = (id: string, body: string) => ({
  id, body, createdAt: '2026-12-15T03:00:00.000Z', updatedAt: '2026-12-15T03:00:00.000Z',
  author: { id: 'ana', displayName: `Ana ${id}`, accountType: 'traveller', profilePhotoUrl: null },
  media: null, likeCount: 0, commentCount: 0, shareCount: 0, likedByMe: false, comments: [],
});

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; });

const mount = async (over: { quests?: unknown[]; posts?: unknown[] } = {}) => {
  const net = server({
    'GET /quests': { quests: over.quests ?? [], progress: {} },
    'GET /community/feed': { posts: over.posts ?? [] },
  });
  restore = net.restore;
  const went: string[] = [];
  const ui = await mountScreen(h(CreatorScreen, {
    onBack: () => {},
    onOpenGame: (key: string) => went.push(`game:${key}`),
    onOpenQuest: (id: string) => went.push(`quest:${id}`),
    onPost: (draft: string) => went.push(`post:${draft}`),
    onOpenCommunity: () => went.push('community'),
  }));
  return { ui, went };
};

describe('the creator space', () => {
  test('offers every brief, and the game to practise on', async () => {
    const { ui, went } = await mount();
    for (const brief of CREATOR_BRIEFS) assert.ok(ui.text().includes(brief.name.en), brief.code);
    await ui.press(/Frame it true/);
    assert.deepEqual(went, ['game:true-frame']);
    ui.unmount();
  });

  test('a brief no host has opened says it gives no XP, and can still be posted', async () => {
    const { ui, went } = await mount();
    await ui.press(/One bag, told straight/);
    assert.match(ui.text(), /no XP until a host agrees/);
    assert.doesNotMatch(ui.text(), /\+\d+ XP/);
    assert.doesNotMatch(ui.text(), /Open the quest/);
    await ui.pressText(/^Post my work$/);
    assert.match(went[0]!, /#CC01$/);
    ui.unmount();
  });

  test('a brief the API has published opens its quest and names who reviews it', async () => {
    const quest = creatorQuest(CREATOR_BRIEFS[0]!, HOST);
    const { ui, went } = await mount({ quests: [quest] });
    await ui.press(/One bag, told straight/);
    assert.match(ui.text(), /Sample Host reviews this one: \+100 XP/);
    await ui.pressText(/^Open the quest$/);
    assert.deepEqual(went, [`quest:${quest.id}`]);
    ui.unmount();
  });

  test('shows only the posts filed under a brief, without the tag', async () => {
    const { ui } = await mount({ posts: [post('1', 'Two bottles at the rocks #CC01'), post('2', 'Lunch was good')] });
    assert.match(ui.text(), /Two bottles at the rocks/);
    assert.doesNotMatch(ui.text(), /#CC01/);
    assert.doesNotMatch(ui.text(), /Lunch was good/);
    ui.unmount();
  });

  test('a post started from a brief names the brief once', async () => {
    const without = await mount();
    const times = (s: string) => s.split('One bag, told straight').length - 1;
    const listed = times(without.ui.text());
    without.ui.unmount(); restore?.();
    const { ui } = await mount({ posts: [post('1', 'One bag, told straight\n\nMostly rope #CC01')] });
    assert.match(ui.text(), /Mostly rope/);
    assert.equal(times(ui.text()), listed + 1);
    ui.unmount();
  });

  test('does not say "no XP" when it could not ask', async () => {
    const net = server({ 'GET /community/feed': { posts: [] } });
    restore = net.restore;
    const ui = await mountScreen(h(CreatorScreen, {
      onBack: () => {}, onOpenGame: () => {}, onOpenQuest: () => {}, onPost: () => {}, onOpenCommunity: () => {},
    }));
    await ui.press(/One bag, told straight/);
    assert.match(ui.text(), /could not be checked/);
    assert.doesNotMatch(ui.text(), /no XP until/);
    ui.unmount();
  });

  test('says plainly that nobody is paid', async () => {
    const { ui } = await mount();
    assert.match(ui.text(), /does not pay creators/);
    ui.unmount();
  });
});

describe('around it', () => {
  test('an opened brief is a creator brief on its quest page, not an island pilot', async () => {
    const quest = creatorQuest(CREATOR_BRIEFS[0]!, HOST);
    const net = server({ [`GET /quests/${quest.id}`]: { quest, progress: null } });
    restore = net.restore;
    const ui = await mountScreen(h(QuestDetailScreen, { questId: quest.id, onBack: () => {}, onOpenWallet: () => {}, onToast: () => {}, onPointsChanged: () => {} }));
    assert.match(ui.text(), /CREATOR BRIEF/);
    assert.match(ui.text(), /What to film/);
    assert.doesNotMatch(ui.text(), /PILOT/);
    ui.unmount();
  });

  test('the composer opens on the brief, and will not publish the brief alone', async () => {
    const net = server({ 'GET /community/feed': { posts: [] } });
    restore = net.restore;
    const said: string[] = [];
    const ui = await mountScreen(h(CommunityFeedScreen, {
      onBack: () => {}, onToast: (m: string) => said.push(m), initialDraft: 'One bag\n\n#CC01',
    }));
    await ui.pressText(/^Post$/);
    assert.ok(!net.calls.some((c) => c.method === 'POST'), 'an untouched brief was published');
    assert.match(said[0] ?? '', /Write something/);
    ui.unmount();
  });

  test('an open game wears its own picture, not the waste game’s', async () => {
    const ui = await mountScreen(h(MiniGameScreen, { gameKey: 'true-frame', onBack: () => {} }));
    assert.match(ui.text(), /Frame it true/);
    assert.doesNotMatch(ui.text(), /TRASH HERO/);
    ui.unmount();
  });

  test('an opened brief is listed, and leaves the pilot card’s count alone', async () => {
    const quest = creatorQuest(CREATOR_BRIEFS[0]!, HOST);
    const pilot = fx.quest({
      id: 'sg-1', code: 'SG-01', lat: 13.1454, lng: 100.806835, rewardPoints: 0, rewardExp: 150,
    });
    const net = server({
      'GET /quests': { quests: [pilot, quest], progress: {} },
      'GET /standing': { hosts: [], rankable: false },
      'GET /offers': [],
    });
    restore = net.restore;
    let opened = false;
    const ui = await mountScreen(h(MissionsScreen, {
      onOpen: () => {}, onOpenMarket: () => {}, onOpenCreator: () => { opened = true; },
    }));
    assert.match(ui.text(), /1 quests · up to 150 XP/);
    await ui.press(/^Creator space$/);
    assert.ok(opened);
    ui.unmount();
  });
});
