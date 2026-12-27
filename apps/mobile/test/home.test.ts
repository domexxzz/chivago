import { strict as assert } from 'node:assert';
import { test, describe, afterEach, beforeEach } from 'node:test';
import { createElement as h } from 'react';
import { Dimensions, View } from 'react-native';

import {
  DOOR_MIN, HomeScreen, questOrder,
} from '../src/screens/HomeScreen.tsx';
import { act, type ReactTestInstance } from 'react-test-renderer';
import { mountScreen, server, offline } from './interact.ts';
import { control, resetControl } from './stubs/native.mjs';
import * as fx from './fixtures.ts';
import { __setAreaForTests } from '../src/state/area.ts';
import { getKeepClear, setKeepClear } from '../src/state/keep-clear.ts';
import { HOME_DOORS, useKeepClearBands } from '../src/screens/home/keep-clear-bands.ts';

/**
 * Home.
 *
 * The screen a judge opens first and the screen a lost traveller opens at 2am,
 * which are different jobs with the same answer: say what is true, then say
 * what can be done about it.
 *
 * The three exported functions below are the ones that could quietly start
 * lying — an average that hides a stale reading, a "recommendation" with no
 * basis, a zero where a missing number should be.
 */

const noop = () => {};
const props = {
  onOpenMap: noop, onOpenQuests: noop, onOpenQuest: noop, onOpenWallet: noop,
  onOpenPassport: noop, onOpenImpact: noop, onOpenConcierge: noop, onOpenSafety: noop,
  onOpenProfile: noop,
  // Fixed, so the greeting is a fact about this test and not about the clock.
  now: new Date('2026-09-02T02:00:00Z'), // 09:00 on the island
};

/** Everything Home fetches on mount. Override one key per test. */
const routes = (over: Record<string, unknown> = {}) => ({
  '/places': [fx.place()],
  '/quests?filter=today': { quests: [fx.quest()], progress: {} },
  '/wallet': { balances: { green: 120, trip: 340 }, progression: null, ledger: [] },
  '/passport': { visited: ['TH-84'] },
  '/companions': { companions: [], summary: { found: 2, total: 5, grown: 1 }, speciesAsOf: '2026-09-01' },
  ...over,
});

let restore: (() => void) | null = null;
/*
 * Home filters its places to the current area, and these fixtures are Samui
 * places on Samui routes - so the area has to be said out loud rather than
 * inherited from DEFAULT_AREA. It was inherited until the default moved to
 * Koh Sichang, at which point every place in this file was filtered out and
 * Home rendered "no places in this area yet" into a dozen assertions.
 */
beforeEach(() => { __setAreaForTests('samui'); });
afterEach(() => { restore?.(); restore = null; });

/**
 * The place cards, in the order they are rendered.
 *
 * De-duplicated: one Pressable renders as several nested nodes and the
 * accessibility label rides on more than one of them, so the raw list has
 * each card three times and `cards[1]` is the same card as `cards[0]`. That
 * cost one confusing failure; the Set is here so it costs no more.
 */
const cardLabels = (ui: { labels: () => string[] }): string[] =>
  [...new Set(ui.labels().filter((l) => /Healthy Score/.test(l)))];

describe('the quest order claims nothing it cannot support', () => {
  const a = fx.quest({ id: 'a' });
  const b = fx.quest({ id: 'b' });
  const c = fx.quest({ id: 'c' });

  test('a quest already under way comes first', () => {
    const order = questOrder([a, b, c], { c: fx.progress({ questId: 'c', stage: 'arrived' }) });
    assert.deepEqual(order.map((q) => q.id), ['c', 'a', 'b']);
  });

  test('a finished quest is not "under way" and does not jump the queue', () => {
    const order = questOrder([a, b], { b: fx.progress({ questId: 'b', stage: 'complete' }) });
    assert.deepEqual(order.map((q) => q.id), ['a', 'b']);
  });

  test('with no progress at all the server order is left alone', () => {
    // Deliberately NOT sorted by reward. Ranking by payout would be the app
    // recommending whatever it most wants done and calling it a suggestion.
    //
    // These two lines were the only place that rule was written down, which is
    // how long it would have lasted on a screen nobody was testing. `docs/73`
    // now carries it, and extends it to paid placement, where the money comes
    // from a partner instead of a sponsor and the temptation is larger.
    assert.deepEqual(questOrder([a, b, c], {}).map((q) => q.id), ['a', 'b', 'c']);
  });
});

describe('what Home says', () => {
  test('the top bar remains the sticky first row while Home scrolls', async () => {
    const originalWindow = Dimensions.get('window');
    const originalScreen = Dimensions.get('screen');
    Dimensions.set({
      window: { ...originalWindow, width: 390, height: 844 },
      screen: { ...originalScreen, width: 390, height: 844 },
    });
    const s = server(routes()); restore = s.restore;
    try {
      const ui = await mountScreen(h(HomeScreen, props));
      assert.ok(ui.root.findAll((node) => node.props.testID === 'top-bar').length > 0, 'the top bar is missing');
      const scroller = ui.root.findAll((node) => Array.isArray(node.props.stickyHeaderIndices) && node.props.stickyHeaderIndices.includes(0))[0];
      assert.ok(scroller, 'Home does not keep its first row sticky');
      assert.ok(ui.labels().includes('Area: Koh Samui'));
      assert.ok(ui.labels().includes('Language: English'));
      ui.unmount();
    } finally {
      Dimensions.set({ window: originalWindow, screen: originalScreen });
    }
  });

  /*
    AN OPEN MENU HAS TO BE CLOSEABLE BY THE THINGS PEOPLE ACTUALLY DO.

    The sticky header shipped able to open three panels and able to close them
    exactly one way: press the same button again. Nobody does that. They tap
    the page, or they carry on scrolling - and the panel stayed open through
    both, sitting over the top third of a phone for as long as the reader kept
    reading, hiding what was under it and taking the taps meant for it.

    These are the two ways out, held as tests because the bug was invisible to
    the one that existed: it only ever checked that the header was there.
  */
  describe('the sticky header panels close', () => {
    const onPhone = async (body: (ui: Awaited<ReturnType<typeof mountScreen>>) => Promise<void>) => {
      const originalWindow = Dimensions.get('window');
      const originalScreen = Dimensions.get('screen');
      Dimensions.set({
        window: { ...originalWindow, width: 390, height: 844 },
        screen: { ...originalScreen, width: 390, height: 844 },
      });
      const s = server(routes()); restore = s.restore;
      try {
        const ui = await mountScreen(h(HomeScreen, props));
        await body(ui);
        ui.unmount();
      } finally {
        Dimensions.set({ window: originalWindow, screen: originalScreen });
      }
    };

    /** The sheet behind an open panel exists only while one is open. */
    const closer = (ui: { labels(): string[] }) => ui.labels().includes('Close menu');

    test('a tap on the page closes the language list', async () => {
      await onPhone(async (ui) => {
        assert.equal(closer(ui), false, 'nothing should cover the page before a list opens');
        await ui.press(/^Language: /);
        assert.ok(ui.text().includes('中文'), 'the language list did not open');
        assert.equal(closer(ui), true, 'an open list left no way to dismiss it by tapping away');
        await ui.press('Close menu');
        assert.equal(ui.text().includes('中文'), false, 'the list survived a tap on the page');
      });
    });

    test('so does a tap on the page with the area list open', async () => {
      await onPhone(async (ui) => {
        await ui.press(/^Area: /);
        assert.equal(closer(ui), true, 'the area list left no way to dismiss it by tapping away');
        await ui.press('Close menu');
        assert.equal(closer(ui), false);
      });
    });

    /*
      THE ONE THAT MATTERED MOST. The panel is a child of the sticky header, so
      it rode the scroll and stayed put over the page. Only the ScrollView
      knows a drag began, which is why the open panel is the screen's state now
      and not the header's.
    */
    test('starting to scroll closes it', async () => {
      await onPhone(async (ui) => {
        await ui.press(/^Language: /);
        assert.ok(ui.text().includes('中文'));
        const scroller = ui.root.findAll(
          (node) => typeof node.props.onScrollBeginDrag === 'function'
            && Array.isArray(node.props.stickyHeaderIndices),
        )[0];
        assert.ok(scroller, 'Home does not tell anything that a scroll began');
        /*
          BOTH HANDLERS, because they do not cover the same ways of scrolling.
          `onScrollBeginDrag` is a finger; a wheel and a trackpad only ever
          reach `onScroll`, which is how the menu still rode the scroll on a
          laptop after the first fix.
        */
        assert.equal(typeof scroller.props.onScroll, 'function', 'a wheel would not close it');
        await act(async () => { scroller.props.onScroll(); });
        assert.equal(ui.text().includes('中文'), false, 'the list rode the scroll');
        assert.equal(closer(ui), false);

        await ui.press(/^Area: /);
        await act(async () => { scroller.props.onScrollBeginDrag(); });
        assert.equal(closer(ui), false, 'a finger drag left it open');
      });
    });

    /*
      THE SAME BUG, THE WIDE WAY ROUND. At 700px and over the hero used to
      carry its own language flag, with the same single exit. There is one
      bar at every width now, so the wide Home is held to the same two ways out.
    */
    test('at 1024 wide it is the same bar, and its list closes on a tap and on a scroll', async () => {
      const originalWindow = Dimensions.get('window');
      const originalScreen = Dimensions.get('screen');
      Dimensions.set({
        window: { ...originalWindow, width: 1024, height: 800 },
        screen: { ...originalScreen, width: 1024, height: 800 },
      });
      const s = server(routes()); restore = s.restore;
      try {
        const ui = await mountScreen(h(HomeScreen, props));
        assert.ok(ui.root.findAll((node) => node.props.testID === 'top-bar').length > 0, 'the wide Home has no top bar');
        assert.equal(closer(ui), false);

        await ui.press(/^Language: /);
        assert.equal(closer(ui), true, 'the open language list left no way to dismiss it by clicking away');
        await ui.press('Close menu');
        assert.equal(closer(ui), false, 'a click on the page left it open');

        await ui.press(/^Language: /);
        // Attached only while a list is open, which is the point of finding it.
        const scroller = ui.root.findAll((node) => typeof node.props.onScroll === 'function')[0];
        assert.ok(scroller, 'Home does not report a scroll while the language list is open');
        await act(async () => { scroller.props.onScroll(); });
        assert.equal(closer(ui), false, 'the language list rode the scroll');
        ui.unmount();
      } finally {
        Dimensions.set({ window: originalWindow, screen: originalScreen });
      }
    });

    test('and choosing something closes it, as it always did', async () => {
      await onPhone(async (ui) => {
        await ui.press(/^Area: /);
        await ui.press('Koh Sichang');
        assert.equal(closer(ui), false, 'choosing an area left the list open');
        assert.ok(ui.labels().includes('Area: Koh Sichang'));
      });
    });
  });

  test('the area average has left Home, and each place still carries its own score', async () => {
    /*
      It used to lead with the average of every measured place, out of 100,
      under the provenance of the stalest reading in it. The owner cut it
      (docs/86): an aggregate with no breakdown behind it was the weakest
      version of this product's best argument, and 240pt of the first screen.
      The numbers that CAN be interrogated did not move - they are on each
      place row here, and on the map and the place screen behind them.
    */
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    const said = ui.text();

    assert.match(said, /82/, "the place's own score went with the average");
    assert.doesNotMatch(said, /Average score across/, 'the area average is back on Home');
    assert.doesNotMatch(said, /Healthy Score · area average/, 'the score card is back on Home');
    assert.doesNotMatch(said, /\/100/, 'the ring is back on Home');
    ui.unmount();
  });

  test('a place with no photograph says so, and wears its habitat rather than a grey box', async () => {
    const s = server(routes({ '/places': [fx.place({ photo: null })] })); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    assert.ok(ui.labels().includes('Chaweng Beach, no photograph yet'), 'the card announces the missing photograph');
    ui.unmount();
  });

  test('a card carries how far away the place is, not just how good it is', async () => {
    // The row is scanned to choose WHERE to go, so the distance belongs on
    // the card and not only on the screen you reach by tapping one.
    const s = server(routes()); restore = s.restore;
    try {
      control.position = { coords: { latitude: 9.5262, longitude: 100.0518, accuracy: 12 } };
      const ui = await mountScreen(h(HomeScreen, props));
      assert.match(ui.text(), /1\.5 km/, 'the card shows no distance');
      // And a screen reader gets the same fact, with the direction.
      assert.ok(
        ui.labels().some((l) => /Chaweng Beach.*1\.5 km north-east of you/i.test(l)),
        'the distance is not spoken',
      );
      ui.unmount();
    } finally { resetControl(); }
  });

  test('the row is ordered nearest first, and says that it is', async () => {
    // The row is scanned to choose where to go now, so proximity leads it.
    // Served deliberately farthest-first, so passing means the sort ran and
    // not that the fixture happened to arrive in the right order.
    const far = fx.place({ id: 'namuang', name: { en: 'Na Muang Waterfall', th: 'น้ำตกหน้าเมือง' }, lat: 9.4682, lng: 99.9856 });
    const near = fx.place();
    const s = server(routes({ '/places': [far, near] })); restore = s.restore;
    try {
      control.position = { coords: { latitude: 9.5262, longitude: 100.0518, accuracy: 12 } };
      const ui = await mountScreen(h(HomeScreen, props));
      const cards = cardLabels(ui);
      assert.match(cards[0] ?? '', /Chaweng Beach/, 'the nearer place is not first');
      assert.match(cards[1] ?? '', /Na Muang/, 'the farther place is not second');
      // And the head says why the order is what it is, like every other
      // number on this screen names where it came from.
      assert.match(ui.text(), /Nearest first/);
      ui.unmount();
    } finally { resetControl(); }
  });

  test('the sea and sky are the feed\'s own figures, and inland has no waves tab', async () => {
    const sky = {
      provenance: 'live', observedAt: '2026-10-24T15:45:00.000Z', source: 'Open-Meteo · forecast and marine',
      waveHeightM: 0.1, wavePeriodS: 2.35, tempC: 24.4, rainMm: 0, windKn: 3, weatherCode: 3,
    };
    const s = server(routes({ '/areas/samui/weather': sky })); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    // Folded to one line on Home; every figure is behind one tap.
    await ui.press(/^Today’s weather & sea/);
    const said = ui.text();
    // The figure on screen is the one the service gave - 0.1 m, not the 1.2-2.0 m
    // that used to be written into the old marine card.
    assert.match(said, /Waves 0\.1 m/, 'the wave height is not the feed\'s');
    assert.match(said, /3 kn/, 'the wind is missing');
    assert.doesNotMatch(said, /1\.2 - 2\.0/, 'the invented figures are back');
    assert.match(said, /Today’s weather & sea/);
    assert.match(said, /Rainfall now/);
    assert.match(said, /Wave period/);
    assert.match(said, /Alerts & ferry status/);
    // Every supported category remains available behind the detail control.
    await ui.pressText(/View data details/);
    const detailed = ui.text();
    for (const tab of ['Waves', 'Temp', 'Weather', 'Rain']) assert.match(detailed, new RegExp(tab));
    assert.doesNotMatch(detailed, /Port/, 'a port tab with no feed behind it');
    ui.unmount();
  });

  test('Ko Sichang names an observed TMD reading and its official warning plainly', async () => {
    const sky = {
      provenance: 'live', observedAt: '2026-10-24T15:00:00.000Z',
      source: 'กรมอุตุนิยมวิทยา · สถานีเกาะสีชัง (WMO 48460) · คลื่น Open-Meteo Marine', provider: 'tmd-station',
      readingKind: 'observation', officialAlertStatus: 'active',
      officialAlerts: [{
        title: 'คลื่นลมแรงบริเวณอ่าวไทย', headline: 'เดินเรือด้วยความระมัดระวัง',
        announcedAt: '2026-10-24T09:00:00.000Z', effectiveFrom: null, effectiveUntil: null,
        url: 'https://www.tmd.go.th/warning/8', source: 'TMD',
      }],
      waveHeightM: 0.6, wavePeriodS: 4.1, tempC: 28.2, rainMm: 0.4, windKn: 9.7,
      windDirectionDeg: 225, relativeHumidityPct: 81, weatherCode: 3,
    };
    const s = server(routes({ '/areas/samui/weather': sky })); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    /*
      The warning is on the page without anybody pressing anything; the
      figures are behind the mark in the bar (docs/86). The reading KIND
      moved behind the press with them: a corner mark saying OBSERVED would
      be four more characters in a 44pt target, and nobody boards a boat on
      whether a number was measured or modelled - they board it on the
      warning, which is why that is the part that stayed on the page.
    */
    assert.match(ui.text(), /Rough seas in the Gulf of Thailand/, 'the warning hid behind the mark');
    await ui.press(/^Today’s weather & sea/);
    const said = ui.text();
    assert.match(said, /OBSERVED/, 'an instrument reading is not labelled as a forecast');
    assert.match(said, /Humidity 81%/);
    assert.match(said, /9\.7 kn Direction 225°/);
    assert.match(said, /TMD: คลื่นลมแรงบริเวณอ่าวไทย/);
    assert.match(said, /Land conditions are observed by TMD; waves remain model data/);
    assert.match(said, /Ko Sichang station \(WMO 48460\)/, 'the source station is not localised');
    ui.unmount();
  });

  test('an Open-Meteo reading says when TMD agreed, and when it did not', async () => {
    const base = {
      provenance: 'live', observedAt: '2026-10-24T15:00:00.000Z', source: 'Open-Meteo · forecast and marine',
      provider: 'open-meteo', readingKind: 'forecast', officialAlertStatus: 'unavailable', officialAlerts: [],
      waveHeightM: 0.3, wavePeriodS: 3, tempC: 27, rainMm: 0, windKn: 6, weatherCode: 1,
    };
    for (const [sky, expect, refuse] of [
      [{ ...base, tmdCheck: 'agrees' }, /checked against TMD/, /forecasts differently/],
      [{ ...base, provenance: 'estimated', tmdCheck: 'differs' }, /forecasts differently for this hour/, /checked against TMD/],
    ] as const) {
      const s = server(routes({ '/areas/samui/weather': sky })); restore = s.restore;
      const ui = await mountScreen(h(HomeScreen, props));
      await ui.press(/^Today’s weather & sea/);
      const said = ui.text();
      assert.match(said, expect);
      assert.doesNotMatch(said, refuse);
      assert.match(said, /FORECAST/, 'a disagreement is still a reading for this hour, not an outage');
      ui.unmount();
      restore();
    }
  });

  test('when the forecast cannot be reached it says so, and claims no calm sea', async () => {
    const s = server(routes()); restore = s.restore; // no weather route: the request fails
    const ui = await mountScreen(h(HomeScreen, props));
    const said = ui.text();
    assert.doesNotMatch(said, /Waves 0(\.0)? m/, 'a nought wave reads as a flat calm');
    assert.match(said, /Cannot check the weather or warnings right now/);
    ui.unmount();
  });

  test('a pinned place leads the row, and the head stops claiming nearest-first', async () => {
    // Sinthani is pinned (featured.ts) and served LAST, from farther away
    // than the other two, so passing means the pin ran - not the sort.
    const near = fx.place();
    const far = fx.place({ id: 'namuang', name: { en: 'Na Muang Waterfall', th: 'น้ำตกหน้าเมือง' }, lat: 9.4682, lng: 99.9856 });
    const pinned = fx.place({
      id: 'sinthani-badminton', name: { en: 'Badminton@Sinthani', th: 'แบดมินตัน@สินธานี' },
      lat: 9.4000, lng: 99.9000,
    });
    const s = server(routes({ '/places': [near, far, pinned] })); restore = s.restore;
    try {
      control.position = { coords: { latitude: 9.5262, longitude: 100.0518, accuracy: 12 } };
      const ui = await mountScreen(h(HomeScreen, props));
      const cards = cardLabels(ui);
      assert.match(cards[0] ?? '', /Sinthani/, 'the pinned place is not first');
      // The others keep the distance order behind it, which is what lets the
      // head still say "then nearest" truthfully.
      assert.match(cards[1] ?? '', /Chaweng Beach/, 'the nearer of the rest is not second');
      assert.match(cards[2] ?? '', /Na Muang/, 'the farther of the rest is not third');
      const said = ui.text();
      assert.match(said, /Featured first, then nearest/, 'the head does not say the row is pinned');
      assert.doesNotMatch(said, /^Nearest first$/m, 'the head still claims a plain nearest-first order');
      // And the card itself says why it is at the front, rather than leaving
      // a reader to read the position as "nearest" or "best".
      assert.match(said, /Featured/);
      ui.unmount();
    } finally { resetControl(); }
  });

  test('with no position the server order stands, and nothing claims otherwise', async () => {
    const far = fx.place({ id: 'namuang', name: { en: 'Na Muang Waterfall', th: 'น้ำตกหน้าเมือง' }, lat: 9.4682, lng: 99.9856 });
    const near = fx.place();
    const s = server(routes({ '/places': [far, near] })); restore = s.restore;
    try {
      control.permission = { granted: false, status: 'denied' };
      const ui = await mountScreen(h(HomeScreen, props));
      const cards = cardLabels(ui);
      assert.match(cards[0] ?? '', /Na Muang/, 'the server order was changed with no position to change it by');
      assert.doesNotMatch(ui.text(), /Nearest first/, 'it claimed an order it had no basis for');
      ui.unmount();
    } finally { resetControl(); }
  });

  test('standing on the place, the card says Here rather than a distance', async () => {
    // The default stub position IS Chaweng. "250 m" on a card for the beach
    // you are standing on is a worse answer than the word.
    const s = server(routes()); restore = s.restore;
    try {
      const ui = await mountScreen(h(HomeScreen, props));
      const said = ui.text();
      assert.match(said, /Here/);
      assert.doesNotMatch(said, /\d+ m\b/, 'a distance was shown from inside the fence');
      ui.unmount();
    } finally { resetControl(); }
  });

  test('with no location permission the cards simply carry no distance', async () => {
    // No dialog, no empty chip, no "unknown". The row is complete without it.
    const s = server(routes()); restore = s.restore;
    try {
      control.permission = { granted: false, status: 'denied' };
      const ui = await mountScreen(h(HomeScreen, props));
      const said = ui.text();
      assert.match(said, /Chaweng Beach/, 'the row is still there');
      // The row carries no meta line, so "km" anywhere would be a distance.
      assert.doesNotMatch(said, /\bkm\b/, 'a distance was drawn with no position');
      assert.ok(
        !ui.labels().some((l) => /of you|You're here/.test(l)),
        'a distance was spoken with no position',
      );
      ui.unmount();
    } finally { resetControl(); }
  });

  test('the profile is one tap from the top of Home', async () => {
    let opened = 0;
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, { ...props, onOpenProfile: () => { opened += 1; } }));
    await ui.press('Profile');
    assert.equal(opened, 1, 'the button at the top right opens the profile');
    ui.unmount();
  });

  test('the deals door opens the marketplace', async () => {
    // The marketplace card under the places left Home (UX review item 5):
    // it opened the same screen as this door, one scroll further down.
    let marketOpened = 0;
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, { ...props, onOpenMarket: () => { marketOpened += 1; } }));
    assert.match(ui.text(), /Deals/);
    await ui.press('Deals');
    assert.equal(marketOpened, 1, 'the Deals door opens the marketplace');
    ui.unmount();
  });

  test('the greeting follows island time, not the phone', async () => {
    const s = server(routes()); restore = s.restore;
    // 02:00 UTC is 09:00 on Samui: morning, on a phone that thinks it is night.
    const ui = await mountScreen(h(HomeScreen, props));
    assert.match(ui.text(), /Good morning/);
    ui.unmount();
  });
});

describe('one endpoint dying does not take the screen with it', () => {
  test('places is down, and everything else still renders', async () => {
    // The worst screen in the app to lose, because it is the one somebody
    // opens when they are lost. Independent loads stay independent
    // failures.
    const s = server(routes({ '/places': offline() })); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    const said = ui.text();

    assert.ok(ui.find('Wallet'), 'a dead /places took the doors with it');
    assert.match(said, /Could not load places/, 'the places list did not say it failed');
    ui.unmount();
  });
});

describe('stays and tours has a door on Home', () => {
  test('STAYS & TOURS IS THE SECOND DOOR, ON SCREEN WITHOUT SCROLLING THE ROW', async () => {
    // It used to be reachable only from the bottom of the trip planner, three
    // screens deep, and the owner could not find it.
    let opened = 0;
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, { ...props, onOpenStays: () => { opened++; } }));
    const doors = [...new Set(ui.labels())].filter((l) => ['Map', 'Stays & tours', 'Game&Quest'].includes(l));
    assert.deepEqual(doors, ['Map', 'Stays & tours', 'Game&Quest']);
    await ui.press('Stays & tours');
    assert.equal(opened, 1);
    ui.unmount();
  });
});

describe('the travel party is reachable from Home', () => {
  test('the Party door opens the Party hub entry callback', async () => {
    const s = server(routes()); restore = s.restore;
    let opened = 0;
    const ui = await mountScreen(h(HomeScreen, {
      ...props,
      onOpenParty: () => { opened += 1; },
    }));

    assert.ok(ui.labels().includes('Party'));
    await ui.press('Party');
    assert.equal(opened, 1);
    ui.unmount();
  });
});

/**
 * The summoning's door (docs/68).
 *
 * It was three taps inside the game tab. docs/61 has already paid this bill
 * once - the owner could not find Stays & tours, and the line it wrote then
 * was that a feature nobody can find is a feature nobody has.
 *
 * Two tests, because the door's ABSENCE is the half that breaks quietly: a
 * sixth door drawn for a caller that passes no handler is a button that eats
 * the tap and says nothing, which is worse than no door at all.
 */
describe('the summoning is reachable from Home', () => {
  test('the door is there, and it opens the summoning', async () => {
    const s = server(routes()); restore = s.restore;
    let opened = 0;
    const ui = await mountScreen(h(HomeScreen, { ...props, onOpenSummon: () => { opened += 1; } }));

    assert.ok(ui.labels().includes('Gashapon'), 'Home has no door to the summoning');
    await ui.press('Gashapon');
    assert.equal(opened, 1, 'the door did not open the summoning');
    ui.unmount();
  });

  test('with nowhere to go, the door is not drawn at all', async () => {
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));

    assert.ok(!ui.labels().includes('Gashapon'), 'a door was drawn with nothing behind it');
    ui.unmount();
  });
});

/**
 * Getting to the island, from Home.
 *
 * Asked for on 25 December: a boat door beside the stays door. The reason it
 * belongs on the surface is the one docs/61 already recorded about Stays - a
 * screen nobody can find is a screen nobody uses - and getting here is the
 * thing a traveller settles BEFORE where they sleep.
 *
 * Two tests again, and the second is the one that breaks quietly: a door
 * drawn for a caller that passes no handler eats the tap and says nothing.
 */
describe('the boats are reachable from Home', () => {
  test('THE DOOR IS THERE, BESIDE THE STAYS DOOR, AND IT OPENS THE BOATS', async () => {
    const s = server(routes()); restore = s.restore;
    let opened = 0;
    const ui = await mountScreen(h(HomeScreen, {
      ...props, onOpenStays: noop, onOpenBoats: () => { opened += 1; },
    }));

    const labels = ui.labels();
    assert.ok(labels.includes('Boats to the island'), 'Home has no door to the boats');
    /*
      Beside stays, not at the end of the row: the two are the same errand,
      and the owner asked for it there. Position is part of the request.
    */
    const stays = labels.findIndex((l) => /stay|Stays|ask/i.test(l));
    const boats = labels.indexOf('Boats to the island');
    assert.ok(boats > stays, `the boat door landed at ${boats}, stays at ${stays}`);

    await ui.press('Boats to the island');
    assert.equal(opened, 1, 'the door did not open the boats');
    ui.unmount();
  });

  test('with nowhere to go, the door is not drawn at all', async () => {
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));

    assert.ok(!ui.labels().includes('Boats to the island'), 'a door was drawn with nothing behind it');
    ui.unmount();
  });
});

/**
 * The door row, on a phone.
 *
 * Eight doors in one row would be too narrow at 375px. Below `DOOR_MIN` the
 * row wraps instead: every door stays on screen and none hides behind a swipe.
 */
describe('the door row fits the width it is given', () => {
  const sizes = (ui: Awaited<ReturnType<typeof mountScreen>>) => {
    const row = ui.root.findAll(
      (n) => typeof n.props.onLayout === 'function' && n.props.style?.paddingTop === 22,
      { deep: true },
    )[0]!;
    return {
      row,
      layout: async (width: number) => {
        await act(async () => { row.props.onLayout({ nativeEvent: { layout: { width, height: 100 } } }); });
      },
      doorWidths: () => ['Map', 'Wallet', 'Party', 'Community', 'Gashapon'].map(
        (label) => ui.find(label)?.props.style?.width ?? ui.find(label)?.props.style?.flex,
      ),
    };
  };

  test('on a phone the row wraps, and no door is narrower than the floor', async () => {
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, {
      ...props, onOpenSummon: noop, onOpenCommunity: noop, onOpenStays: noop,
    }));
    const row = sizes(ui);
    await row.layout(375);

    const style = row.row.props.style;
    assert.equal(style.flexWrap, 'wrap', 'eight doors at 375px should wrap');
    const inner = 375 - 2 * style.paddingHorizontal;
    for (const w of row.doorWidths()) {
      assert.equal(typeof w, 'string', 'a wrapped door should take a share of the row');
      const px = (parseFloat(String(w)) / 100) * inner;
      assert.ok(px >= DOOR_MIN, `a door is ${Math.round(px)}px, under the ${DOOR_MIN}px floor`);
    }
    // Every door is still there. Wrapping must not drop or hide one.
    for (const label of ['Map', 'Wallet', 'Deals', 'Party', 'Gashapon', 'Community']) {
      assert.ok(ui.find(label), `${label} is missing from the wrapped row`);
    }
    ui.unmount();
  });

  test('on a wide screen the row stays one row', async () => {
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, {
      ...props, onOpenSummon: noop, onOpenCommunity: noop, onOpenStays: noop,
    }));
    const row = sizes(ui);
    await row.layout(1100);

    assert.equal(row.row.props.style.flexWrap, 'nowrap');
    assert.ok(row.doorWidths().every((w) => w === 1), 'each door should share one row equally');
    ui.unmount();
  });
});

/**
 * Every door is a drawing, and its own drawing.
 *
 * The doors were lucide glyphs until 15 November, when they became seven
 * pieces of artwork (PR #236); line icons on tinted discs again from 16
 * December; and drawings again from 21 December, at the owner's request. A
 * glyph that went missing was a TypeScript error; a drawing that goes missing
 * is an empty 52px box and a label, which looks like a door that has not
 * loaded yet and says nothing to anybody.
 *
 * The second half - that no two doors share a drawing - is not hypothetical
 * either. `test/register.mjs` resolves an image import to its own FILE NAME
 * precisely because every mini-game card once showed the waste game's badge
 * and no test could see it. The same copy-paste reaches a row of eight
 * near-identical imports more easily than it reached that one.
 */
describe('the doors carry their drawings', () => {
  const doorRow = (ui: Awaited<ReturnType<typeof mountScreen>>) => ui.root.findAll(
    (n) => typeof n.props.onLayout === 'function' && n.props.style?.paddingTop === 22,
    { deep: true },
  )[0]!;

  /*
    BY LABEL, NOT BY NODE. A Pressable appears three times in a
    react-test-renderer tree - the component and the host views it renders -
    so counting matching nodes counts each door three times and counting
    images would have passed on a row that drew one icon eight times. The
    door is the distinct LABEL, and the drawing is the distinct file name
    under it.
  */
  const doorLabels = (ui: Awaited<ReturnType<typeof mountScreen>>): string[] => [...new Set(
    doorRow(ui)
      .findAll((n) => typeof n.props.accessibilityLabel === 'string', { deep: true })
      .map((n) => String(n.props.accessibilityLabel)),
  )];

  const drawingsUnder = (node: ReactTestInstance): string[] => [...new Set(
    node
      .findAll((n) => typeof n.props.source === 'string', { deep: true })
      .map((n) => String(n.props.source)),
  )];

  /** The fallback's tinted disc. A door with a drawing carries none. */
  const discsUnder = (node: ReactTestInstance): string[] => [...new Set(
    node
      .findAll((n) => n.props.style?.borderRadius === 26 && typeof n.props.style?.backgroundColor === 'string', { deep: true })
      .map((n) => String(n.props.style.backgroundColor)),
  )];

  test('each door carries exactly one menu drawing, and no two carry the same one', async () => {
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, {
      ...props, onOpenSummon: noop, onOpenCommunity: noop, onOpenStays: noop,
    }));

    const labels = doorLabels(ui);
    assert.equal(labels.length, 8, `the row should hold eight doors, not ${labels.join(', ')}`);

    const art = new Map<string, string>();
    for (const label of labels) {
      // The harness gives an image import its file name, so this asks WHICH
      // drawing rather than merely whether something was passed.
      const drawings = drawingsUnder(ui.find(label)!);
      assert.equal(drawings.length, 1, `${label} should carry exactly one drawing, not ${drawings.length}`);
      const file = String(drawings[0]);
      assert.match(file, /^menu-[a-z0-9-]+\.png$/, `${label} is drawn by ${file}, which is not a menu drawing`);
      art.set(label, file);
      assert.deepEqual(discsUnder(ui.find(label)!), [], `${label} still sits on the line-icon disc`);
    }

    assert.equal(
      new Set(art.values()).size,
      labels.length,
      `two doors share a drawing: ${[...art].map(([l, f]) => `${l}=${f}`).join(', ')}`,
    );
    ui.unmount();
  });

  test('a door that is not offered takes its drawing with it', async () => {
    /*
      The summoning and Community are conditional - `onOpenSummon` and
      `onOpenCommunity` are optional props. No orphan drawing is left in the
      row where the door used to be.
    */
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, { ...props, onOpenStays: noop }));

    const labels = doorLabels(ui);
    assert.equal(labels.length, 6, `without the summoning and Community there are six doors, not ${labels.join(', ')}`);
    assert.deepEqual(
      drawingsUnder(doorRow(ui)).sort(),
      labels.map((label) => drawingsUnder(ui.find(label)!)[0]!).sort(),
      'a drawing is left in the row without a door around it',
    );
    ui.unmount();
  });
});

/**
 * The one way in.
 *
 * Local Picks is not a door - the door row is full, and the last thing added
 * to it had to be rescued from under a floating button. It is reached from
 * "see all" over the service cards, which means that one control now has two
 * destinations depending on what the reader is looking at. A head that sends
 * somebody to a map when they asked to see all the shops is the kind of wrong
 * that reads as the app being broken, so both directions are pinned here.
 */
describe('the floating Chivar Bot and Home', () => {
  test('HOME LETS GO OF ITS DOOR ROW WHEN IT LEAVES', async () => {
    /*
      Home tells the launcher where its door row is, so the launcher does not
      come to rest on it. That band means nothing on any other screen, and a
      launcher still dodging it there would be sitting somewhere chosen for a
      page no longer on screen.

      IT USED TO BE TWO BANDS. The other was "See every place" in the score
      card, which the launcher came to rest on once it was kept off the doors
      alone. The card left Home (docs/86) and took that band with it; the
      band itself is still wired for whatever shows the card next, and the
      test below holds its release.
    */
    const s = server(routes()); restore = s.restore;
    const ui = await mountScreen(h(HomeScreen, props));
    setKeepClear(HOME_DOORS, { top: 681, bottom: 901 });
    assert.equal(getKeepClear().length, 1);
    ui.unmount();
    assert.deepEqual(getKeepClear(), []);
  });

  test('A CONTROL THAT GOES TAKES ITS BAND WITH IT, WHILE THE SCREEN STAYS', async () => {
    /*
      A band is released by the control's OWN ref hearing it go, not by the
      screen unmounting. That is what lets a row disappear mid-screen - a
      reload that failed, a card this area does not have - without leaving
      the launcher dodging something nobody can see.

      It used to be proved on "See every place" in the score card, which has
      left Home (docs/86). The door row is Home's one measured control now,
      so the same machinery is proved on that instead of on nothing.
    */
    function Row({ shown }: { shown: boolean }) {
      const kept = useKeepClearBands();
      return shown ? h(View, { ref: kept.doors.ref, onLayout: kept.doors.onLayout }) : null;
    }
    const ui = await mountScreen(h(Row, { shown: true }));
    setKeepClear(HOME_DOORS, { top: 603, bottom: 647 });
    assert.equal(getKeepClear().length, 1);
    act(() => { ui.renderer.update(h(Row, { shown: false })); });
    assert.deepEqual(getKeepClear(), [], 'the band outlived the control it was measured from');
    ui.unmount();
  });
});
