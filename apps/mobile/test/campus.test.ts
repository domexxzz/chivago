/**
 * The campus on Home.
 *
 * Several areas, one screen. The API answers with every place; Home frames the
 * one chosen - by the chip, or by the QR code's `?area=`. A judge at the
 * campus who sees Chaweng Beach in "Conditions" has been shown the wrong
 * island, and that is what these hold shut.
 */
import { describe, test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';

import { HomeScreen } from '../src/screens/HomeScreen.tsx';
import { MapScreen } from '../src/screens/MapScreen.tsx';
import { mountScreen, server } from './interact.ts';
import * as fx from './fixtures.ts';
import { __setAreaForTests } from '../src/state/area.ts';
import { control, resetControl } from './stubs/native.mjs';

const noop = () => {};
const props = {
  onOpenMap: noop, onOpenQuests: noop, onOpenQuest: noop, onOpenWallet: noop,
  onOpenPassport: noop, onOpenImpact: noop, onOpenConcierge: noop, onOpenSafety: noop,
  onOpenParty: noop, onOpenProfile: noop,
  now: new Date('2026-09-02T02:00:00Z'),
};

const campusPark = () => fx.place({
  id: 'ku-park',
  name: { en: 'Campus park and lake', th: 'สวนและบึงในมหาวิทยาลัย' },
  short: 'Park',
  // A real layer: the Map tab shows a place only through its layer's chip,
  // and the fixture's default is a name no chip has.
  layer: 'Green',
  province: 'TH-20',
  lat: 13.12154,
  lng: 100.91812,
});

const bangkhenLibrary = () => fx.place({
  id: 'ku-bk-library',
  name: { en: 'Kasetsart University Library', th: 'สำนักหอสมุด มก.' },
  short: 'Library', layer: 'Safe', province: 'TH-10',
  lat: 13.8476433, lng: 100.5718353,
  meta: 'Library · Air modelled, not measured', photo: null,
});

const routes = () => ({
  '/places': [fx.place({ layer: 'Safe' }), campusPark(), bangkhenLibrary()],
  '/quests?filter=today': {
    quests: [
      fx.quest(),
      fx.quest({
        id: 'q7', code: 'KU-01',
        name: { en: 'Campus clean-up at Sapandao', th: 'เก็บขยะรอบจุดชมวิวสะพานดาว' },
        where: { en: 'Sapandao viewpoint, KU Sriracha', th: 'จุดชมวิวสะพานดาว มก. ศรีราชา' },
        host: { id: 'h-ku-chivago', name: 'ChivarGo team · KU Sriracha', type: 'community' },
        lat: 13.12189, lng: 100.92055,
      }),
      fx.quest({
        id: 'q-ku-bk-walk', code: 'BK-01',
        name: { en: 'Three Founders campus walk', th: 'เดินชมสามบูรพาจารย์' },
        where: { en: 'Grand Auditorium, KU Bangkhen', th: 'หอประชุมใหญ่ มก. บางเขน' },
        host: { id: 'h-ku-bangkhen-chivago', name: 'ChivarGo Team · KU Bangkhen', type: 'community' },
        duration: { en: '30 min', th: '30 นาที' }, rewardPoints: 60,
        rewardCurrency: 'trip', lat: 13.8413167, lng: 100.5747727,
      }),
    ],
    progress: {},
  },
  '/wallet': { balances: { green: 120, trip: 340 }, progression: null, ledger: [] },
  '/passport': { visited: ['TH-84'] },
  '/companions': { companions: [], summary: { found: 2, total: 5, grown: 1 }, speciesAsOf: '2026-09-01' },
});

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; __setAreaForTests('samui'); });

/*
  On a phone, Home keeps the areas behind one "Area: …" button (the compact
  header from #275): a list that opens downwards with every area in it and
  none in a sideways scroller. A wider screen shows the chips inline and has
  no such button. Either way an area is one tap from Home, which is the rule
  these tests hold; only how that tap is reached changed.
*/
const openAreaMenu = async (ui: { find: (l: RegExp) => unknown; press: (l: RegExp) => Promise<void> }) => {
  if (ui.find(/^Area: /)) await ui.press(/^Area: /);
};

describe('Home frames one area', () => {
  test('on the island it shows the island, and not the campus', async () => {
    __setAreaForTests('samui');
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    const said = ui.text();
    assert.match(said, /Koh Samui/);
    assert.match(said, /Chaweng/);
    assert.doesNotMatch(said, /Campus park/, 'a campus place on the island screen');
    assert.doesNotMatch(said, /Campus clean-up/, 'a campus quest on the island screen');
    ui.unmount();
  });

  test('on the campus it shows campus places without reviving retired campus quests', async () => {
    __setAreaForTests('ku-sriracha');
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    const said = ui.text();
    assert.match(said, /KU Sriracha/);
    assert.match(said, /Campus park/);
    assert.doesNotMatch(said, /Campus clean-up/, 'only the active Koh Sichang quest catalogue is published');
    assert.doesNotMatch(said, /Chaweng/, 'an island place on the campus screen');
    // The area average used to prove the framing here. It left Home with the
    // score card (docs/86); the places list above is what frames the area now.
    assert.doesNotMatch(said, /Average score across/, 'the area average came back to Home');
    ui.unmount();
  });

  test('the chip changes the area', async () => {
    __setAreaForTests('samui');
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    await openAreaMenu(ui);
    await ui.pressText(/KU Sriracha/);
    assert.match(ui.text(), /Campus park/);
    assert.doesNotMatch(ui.text(), /Chaweng/);
    ui.unmount();
  });

  test('Bangkhen shows its library, no retired quest, and honest score wording', async () => {
    __setAreaForTests('samui');
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    await openAreaMenu(ui);
    await ui.pressText(/KU Bangkhen/);
    const said = ui.text();
    assert.match(said, /Kasetsart University Library/);
    assert.doesNotMatch(said, /Three Founders campus walk/, 'retired campus quests stay out of the active catalogue');
    assert.doesNotMatch(said, /Average score across|Healthy Score · area average/, 'the score card came back to Home');
    assert.match(said, /Places in this area/);
    assert.doesNotMatch(said, /measured place|Measured places/, 'modeled campus data is not a ground measurement');
    assert.doesNotMatch(said, /Chaweng|Campus park|Campus clean-up/);
    ui.unmount();
  });
});

/*
  The Map tab. The one screen where the area is a frame in the literal
  sense: the web map is built with the area's box as the edge it cannot
  scroll past. A chip that changed the pins but left the frame on the island
  was what the screenshot of 7 September showed - "KU Sriracha" in the
  header over a map of Samui.

  Outside a browser the campus is its list (docs/43), which is what these
  read; the MapLibre frame itself is checked by hand in Chrome, because
  nothing here has a GL context.
*/
const mapProps = {
  layers: { Green: true, Wellness: true, Food: true, Safe: true, Quest: true },
  onToggleLayer: noop, onPlanDay: noop, onOpenPlace: noop, onOpenQuest: noop, onSeeAllQuests: noop,
  onAskConcierge: noop,
};

describe('the Map tab frames one area', () => {
  test('Bangkhen chip frames its own map, place and quest', async () => {
    __setAreaForTests('samui');
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(MapScreen, mapProps));
    await ui.pressText(/KU Bangkhen/);
    const said = ui.text();
    assert.match(said, /Kasetsart University Library/);
    assert.match(said, /Three Founders campus walk/);
    assert.doesNotMatch(said, /Chaweng|Campus park|Campus clean-up/);
    ui.unmount();
  });
  test('on the campus it shows the campus places, and not the island’s', async () => {
    __setAreaForTests('ku-sriracha');
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(MapScreen, mapProps));
    const said = ui.text();
    assert.match(said, /KU Sriracha/, 'the header names the campus');
    assert.match(said, /Campus park/, 'the campus place is on the map');
    assert.match(said, /Campus clean-up/, 'the campus quest is in the rail');
    assert.doesNotMatch(said, /Chaweng/, 'an island place on the campus map');
    assert.doesNotMatch(said, /No places/, 'five places are here; nothing is empty');
    ui.unmount();
  });

  test('the chip on the map changes the area, header, places and quests together', async () => {
    __setAreaForTests('samui');
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(MapScreen, mapProps));
    assert.match(ui.text(), /Koh Samui/);
    assert.match(ui.text(), /Beach clean-up|Beach Cleanup/i, 'an island quest before the switch');
    await ui.pressText(/KU Sriracha/);
    const said = ui.text();
    assert.match(said, /KU Sriracha/);
    assert.match(said, /Campus park/);
    assert.match(said, /Campus clean-up/);
    assert.doesNotMatch(said, /Chaweng/);
    assert.doesNotMatch(said, /No places/);
    ui.unmount();
  });

  test('an area the API has no places in says so, instead of blaming the layers', async () => {
    // The old message read "No places match the active layers" with every
    // layer on, which sent people to the chips to fix a list that was
    // simply empty.
    __setAreaForTests('ku-sriracha');
    const s = server({ ...routes(), '/places': [fx.place()] }); restore = s.restore;
    const ui = await mountScreen(h(MapScreen, mapProps));
    assert.match(ui.text(), /No places in this area yet/);
    assert.doesNotMatch(ui.text(), /active layers/);
    ui.unmount();
  });

  /*
    The dot itself is checked in Chrome, not here, and for a reason worth
    writing down: neither map draws in this harness. The web map needs a GL
    context, and the DRAWN island needs a window width - `useWindowDimensions`
    reports zero outside a browser, so `IslandMap` renders no pins at all and
    never has. What IS testable here is the part that leaks if it is wrong:
    the position watcher this screen opens, and closes.
  */
  test('the map screen watches the position, and closes the watcher after itself', async () => {
    // The one screen that draws the traveller, and so the one that WATCHES:
    // a dot that does not move while somebody walks is worse than no dot.
    // A watcher left running is the kind of leak nothing else notices.
    __setAreaForTests('samui');
    const s = server(routes()); restore = s.restore;
    try {
      const ui = await mountScreen(h(MapScreen, mapProps));
      assert.equal(control.watching, 1, 'the position is not being watched');
      ui.unmount();
      assert.equal(control.watching, 0, 'the watcher outlived the screen');
    } finally { resetControl(); }
  });

  test('no location permission opens no watcher, and costs the map nothing', async () => {
    // And raises no dialog to get one: the check-in is where that
    // conversation belongs.
    __setAreaForTests('samui');
    const s = server(routes()); restore = s.restore;
    try {
      control.permission = { granted: false, status: 'denied' };
      const ui = await mountScreen(h(MapScreen, mapProps));
      assert.equal(control.watching, 0, 'a watcher was opened without permission');
      assert.ok(!ui.labels().includes('You are here'));
      assert.match(ui.text(), /Chaweng/, 'the map itself is unaffected');
      ui.unmount();
    } finally { resetControl(); }
  });

  test('every layer off is the layers’ doing, and says so', async () => {
    __setAreaForTests('ku-sriracha');
    const s = server(routes()); restore = s.restore;
    const off = { Green: false, Wellness: false, Food: false, Safe: false, Quest: false };
    const ui = await mountScreen(h(MapScreen, { ...mapProps, layers: off }));
    assert.match(ui.text(), /No places match the active layers/);
    ui.unmount();
  });
});

describe('stays and tours from the Map tab', () => {
  test('THE MAP TAB HAS A DOOR TO STAYS & TOURS, UNDER THE PLANNER', async () => {
    __setAreaForTests('samui');
    let opened = 0;
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(MapScreen, { ...mapProps, onOpenStays: () => { opened++; } }));
    await ui.press(/^Ask a local operator\./);
    assert.equal(opened, 1);
    ui.unmount();
  });
});

/*
  Every area, on screen.

  The chips used to live in a sideways scroller. On Home that scroller sat in
  the title's column, 211 px on a phone, and cut off exactly between the
  second and third chips: RMUTT and KU Bangkhen were rendered and nobody could
  see them, and nothing said the row moved. There is no layout engine here to
  measure a width, so this holds the part a test can see - no chip sits
  inside anything that scrolls sideways - and the width was checked on a
  375 px screen by hand.
*/
describe('every area chip can be seen', () => {
  const noHiddenChip = (ui: { find: (l: string) => { parent: unknown; props: Record<string, unknown> } | undefined }) => {
    for (const name of ['Koh Samui', 'KU Sriracha', 'RMUTT', 'KU Bangkhen']) {
      const chip = ui.find(name);
      assert.ok(chip, `${name} has no chip`);
      for (let p = chip.parent as { parent: unknown; props: Record<string, unknown> } | null; p; p = p.parent as typeof p) {
        assert.notEqual(p.props?.horizontal, true, `${name} sits in a sideways scroller, off screen on a phone`);
      }
    }
  };

  test('ON HOME, NO AREA CHIP IS HIDDEN IN A SIDEWAYS SCROLLER', async () => {
    __setAreaForTests('samui');
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    await openAreaMenu(ui);
    noHiddenChip(ui as never);
    ui.unmount();
  });

  test('ON THE MAP TAB, NEITHER', async () => {
    __setAreaForTests('samui');
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(MapScreen, mapProps));
    noHiddenChip(ui as never);
    ui.unmount();
  });
});
