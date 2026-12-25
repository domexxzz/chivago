/** The room of the traveller's own ChangChang, and the way in to it from Home. */

import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';
import { createElement as h } from 'react';
import { AREAS, changChangRoom, type ChangChangEvidence, type ChangChangKeepsake } from '@chivago/core';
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
