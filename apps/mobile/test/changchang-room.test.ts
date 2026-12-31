/** The room of the traveller's own ChangChang, and the way in to it from Home. */

import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';
import { createElement as h } from 'react';
import { AREAS, changChangRoom, type ChangChangEvidence, type ChangChangKeepsake } from '@chivago/core';
import { KEEPSAKE_PICTURES, ROOM_PICTURES } from '../src/screens/changchang/room-pictures.ts';
import { ChangChangRoomScreen } from '../src/screens/changchang/ChangChangRoomScreen.tsx';
import { Hero } from '../src/screens/home/hero.tsx';
import { mount, mountScreen, offline, server } from './interact.ts';

const none: ChangChangEvidence = { visitDays: 0, walkedLegs: 0, questsVerified: 0, habitatsVerified: [] };
const beach: ChangChangKeepsake = {
  id: 'q-sg-trash-hero', kind: 'plant', on: '2026-12-24',
  what: { en: 'Island guardian', th: 'ฮีโร่พิทักษ์เกาะ' }, approvedBy: 'ChivarGo team',
};

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; });

const open = async (reply: unknown, went: string[] = []) => {
  const s = server({ 'GET /changchang': reply as never }); restore = s.restore;
  return mountScreen(h(ChangChangRoomScreen, {
    onBack: () => went.push('back'), onFindQuest: () => went.push('quest'),
    onOpenFashion: () => went.push('fashion'), onOpenMascots: () => went.push('mascots'),
  }));
};

/** Every picture on the screen, in the order it is laid down. */
const pictures = (ui: Awaited<ReturnType<typeof open>>): string[] => ui.root
  .findAll((n) => typeof n.type !== 'string' && typeof n.props.source?.uri === 'string')
  .map((n) => String(n.props.source.uri));
const times = (all: string[], path: string) => all.filter((uri) => uri.endsWith(path)).length;

describe('the room', () => {
  test('a new traveller sees an egg, why it is theirs, and an empty shelf that says so', async () => {
    const ui = await open(changChangRoom(none, []));
    const said = ui.text();
    assert.match(said, /This egg is yours/);
    assert.match(said, /Still empty/);
    assert.match(said, /0 \/ 2/);
    assert.ok(ui.labels().some((l) => l === 'ChangChang, Egg'), JSON.stringify(ui.labels()));
    ui.unmount();
  });

  test('the whole climb is priced before anybody has climbed it, each number with its unit', async () => {
    const ui = await open(changChangRoom({ ...none, visitDays: 1 }, []));
    const said = ui.text();
    assert.match(said, /1 more day on the island and the egg hatches/);
    assert.match(said, /1 \/ 2 days/);
    assert.match(said, /1 approved quest.*4 kinds of place.*8 approved quests/s);
    assert.doesNotMatch(said, /Reached/, 'nothing has been climbed yet');
    ui.unmount();
  });

  test('knowing the island ticks off the kinds of place that are done, and only those', async () => {
    const ui = await open(changChangRoom({ ...none, visitDays: 3, questsVerified: 2, habitatsVerified: ['Green', 'Food'] }, []));
    const said = ui.text();
    assert.match(said, /2 \/ 4 kinds/);
    for (const place of ['Beach', 'Palace', 'Shops', 'Pier']) assert.ok(said.includes(place), place);
    assert.ok(ui.labels().some((l) => /Knows the island.*Done: Beach, Shops$/.test(l)), JSON.stringify(ui.labels()));
    assert.match(said, /2 \/ 8/, 'work already done towards the last rung is shown before it is the next one');
    ui.unmount();
  });

  test('a guardian has every rung behind it and is asked for nothing more', async () => {
    const ui = await open(changChangRoom({ visitDays: 9, walkedLegs: 4, questsVerified: 9, habitatsVerified: ['Green', 'Wellness', 'Food', 'Quest'] }, []));
    const said = ui.text();
    assert.equal(said.match(/Reached/g)?.length, 4);
    assert.match(said, /highest stage there is/);
    assert.doesNotMatch(said, / more /);
    ui.unmount();
  });

  test('an earned item carries its day, its place and who approved it', async () => {
    const ui = await open(changChangRoom({ ...none, visitDays: 1, questsVerified: 1, habitatsVerified: ['Green'] }, [
      beach, { id: 'first-visit', kind: 'postcard', on: '2026-12-19', what: { en: 'Pier', th: 'ท่าเรือ' }, approvedBy: null },
    ]));
    const said = ui.text();
    assert.match(said, /Grown/);
    assert.match(said, /Dec 24, 2026|24 Dec 2026/);
    assert.match(said, /Approved by ChivarGo team/);
    assert.match(said, /Measured by your phone/, 'a check-in must not read as if a person approved it');
    assert.match(said, /2 items/);
    ui.unmount();
  });

  test('the room is furnished, and an empty shelf is empty', async () => {
    const ui = await open(changChangRoom(none, []));
    const seen = pictures(ui);
    for (const part of ['sea', 'shell', 'near', 'front', 'nest', 'egg', 'rim'] as const) assert.equal(times(seen, ROOM_PICTURES[part]), 1, part);
    for (const path of Object.values(KEEPSAKE_PICTURES)) assert.equal(times(seen, path), 0, `${path} was never earned`);
    ui.unmount();
  });

  test('the shelf holds the newest nine, and the list under it holds them all', async () => {
    const eleven = Array.from({ length: 11 }, (_, i) => ({ ...beach, id: `q-${i}`, on: `2026-12-${24 - i}`, kind: i < 9 ? 'plate' as const : 'bottle' as const }));
    const ui = await open(changChangRoom({ ...none, visitDays: 1, questsVerified: 1 }, eleven));
    const seen = pictures(ui);
    assert.equal(times(seen, KEEPSAKE_PICTURES.plate), 18, 'nine on the shelf and nine in the list');
    assert.equal(times(seen, KEEPSAKE_PICTURES.bottle), 2, 'only in the list');
    assert.equal(times(seen, ROOM_PICTURES.egg), 0, 'it has hatched');
    ui.unmount();
  });

  test('it says the items are models, and that the record is real', async () => {
    const ui = await open(changChangRoom({ ...none, visitDays: 1 }, [beach]));
    assert.match(ui.text(), /items are models made for this room.*real record/s);
    ui.unmount();
  });

  test('it never says the pet suffers, and never offers to feed it for points', async () => {
    const ui = await open(changChangRoom(none, []));
    assert.match(ui.text(), /never gets hungry/);
    assert.match(ui.text(), /Money or points.*No effect at all/s);
    ui.unmount();
  });

  test('every way out of the room goes where it says', async () => {
    const went: string[] = [];
    const ui = await open(changChangRoom(none, []), went);
    for (const label of [/Find an island quest/, /Wardrobe/, /Friends in 77/, /^Back$/]) await ui.press(label);
    assert.deepEqual(went, ['quest', 'fashion', 'mascots', 'back']);
    ui.unmount();
  });

  test('with no signal it says so and offers to try again, and draws no egg it does not know about', async () => {
    const ui = await open(offline());
    assert.ok(!ui.labels().some((l) => /Egg/.test(l)));
    assert.ok(ui.labels().some((l) => /again|retry/i.test(l)), JSON.stringify(ui.labels()));
    ui.unmount();
  });
});

describe('the door on Home', () => {
  const hero = (area: string, onOpenChangChang?: () => void) => mount(h(Hero, {
    now: new Date('2026-12-25T05:00:00Z'), area: AREAS.find((a) => a.key === area)!, onOpenConcierge: () => {}, onOpenChangChang,
  }));

  test('the guide on Koh Sichang opens your own', async () => {
    let opened = 0;
    const ui = hero('koh-sichang', () => { opened += 1; });
    await ui.press(/Open your ChangChang/);
    assert.equal(opened, 1);
    ui.unmount();
  });

  test('an area without a guide has no door to a pet it does not have', () => {
    const ui = hero('rmutt', () => {});
    assert.ok(!ui.labels().some((l) => /ChangChang/.test(l)));
    ui.unmount();
  });
});
