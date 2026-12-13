import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { createElement as h, type ReactElement } from 'react';
import { Dimensions } from 'react-native';
import { act, type ReactTestInstance } from 'react-test-renderer';

import {
  BAR_GAP, NAME_FLOOR, NARROW_PHONE, TIGHT_PHONE, TopBar,
  topBarGap, topBarMarkWidth, topBarNameWidth, topBarShowsLanguageWord, topBarShowsMarkFace,
} from '../src/components/TopBar.tsx';
import { WEATHER_PILL_WIDTH } from '../src/components/WeatherAction.tsx';
import { AREAS } from '@chivago/core';
import { HomeScreen } from '../src/screens/HomeScreen.tsx';
import { MapScreen } from '../src/screens/MapScreen.tsx';
import { MissionsScreen } from '../src/screens/MissionsScreen.tsx';
import { GameScreen } from '../src/screens/GameScreen.tsx';
import { mountScreen, server } from './interact.ts';
import { __setAreaForTests, getArea } from '../src/state/area.ts';
import { __setLocaleForTests, getLocale } from '../src/i18n/locale.ts';

/**
 * One top bar on every tab (UX review item 9).
 *
 * Home had five things across its top - a menu, the logo, the area, a flag
 * for the language and the profile. The Map had three, with the area on the
 * left as a heading you could not press. Game and Collect had the logo and
 * the profile inside a blue band. Four tabs, four headers, and a traveller
 * who learnt where the language was on one tab had to look for it again on
 * the next.
 *
 * Now the same row sits at the top of all four, in the same order: the area,
 * then whatever that tab alone needs, then the language, then the profile.
 *
 * And the language is a word, not a flag. A flag names a country. English is
 * not England's, 中文 is read well beyond China, and Thai speakers are not all
 * in Thailand - so the button says the language in its own script.
 */

const noop = () => {};

let restore: (() => void) | null = null;
beforeEach(() => { __setAreaForTests('samui'); __setLocaleForTests('en'); });
afterEach(() => {
  restore?.(); restore = null;
  __setAreaForTests('samui');
  __setLocaleForTests('en');
});

/** The bar's controls, in the order a screen reader reaches them. */
function barLabels(root: ReactTestInstance): string[] {
  const bar = root.findAll((n) => n.props.testID === 'top-bar')[0];
  assert.ok(bar, 'this screen has no top bar');
  const seen = new Set<string>();
  for (const node of bar.findAll((n) => typeof n.props.accessibilityLabel === 'string')) {
    seen.add(node.props.accessibilityLabel as string);
  }
  return [...seen];
}

/** Whichever node carries this label and a press handler. */
function control(root: ReactTestInstance, label: string | RegExp): ReactTestInstance {
  const hit = root.findAll((n) => {
    const said = n.props.accessibilityLabel;
    return typeof said === 'string'
      && (typeof label === 'string' ? said === label : label.test(said))
      && typeof n.props.onPress === 'function';
  })[0];
  assert.ok(hit, `nothing pressable is labelled ${String(label)}`);
  return hit;
}

/** The rows of the open list, once each (a Pressable and the view it draws both carry the props). */
function radios(root: ReactTestInstance): ReactTestInstance[] {
  const byLabel = new Map<string, ReactTestInstance>();
  for (const node of root.findAll((n) => n.props.role === 'radio' && typeof n.props.onPress === 'function')) {
    const label = node.props.accessibilityLabel as string;
    if (!byLabel.has(label)) byLabel.set(label, node);
  }
  return [...byLabel.values()];
}

const SAME_BAR = ['Area: Koh Samui', 'Language: English', 'Profile'];

/** The expected bar, where one slot may be matched by shape rather than by text. */
function assertBar(root: ReactTestInstance, expected: Array<string | RegExp>) {
  const found = barLabels(root);
  assert.equal(found.length, expected.length, `the bar wears ${found.join(' | ')}`);
  for (const [i, want] of expected.entries()) {
    const got = found[i] ?? '';
    if (typeof want === 'string') assert.equal(got, want);
    else assert.match(got, want, `slot ${i} of the bar`);
  }
}

describe('every tab wears the same top bar', () => {
  const tabs: Array<[string, () => ReactElement, Array<string | RegExp>]> = [
    ['Home', () => h(HomeScreen, {
      onOpenMap: noop, onOpenQuests: noop, onOpenQuest: noop, onOpenWallet: noop,
      onOpenPassport: noop, onOpenImpact: noop, onOpenConcierge: noop, onOpenSafety: noop,
      onOpenParty: noop, onOpenProfile: noop, now: new Date('2026-09-02T02:00:00Z'),
    /*
      Home's own control is the weather mark (docs/86), in the same slot the
      Map puts its switch: one control, in the one place a tab may add one.
      Matched by shape, because WHAT it says is four states' worth of text
      and `home-answers-now.test.ts` is where each of those is pinned. With
      no routes answering, it is the state that could read nothing.
    */
    } as Parameters<typeof HomeScreen>[0]), ['Area: Koh Samui', /^Today’s weather & sea · /, 'Language: English', 'Profile']],
    // The Map's own switch sits between the area and the language: the one
    // control a tab may add, in the one place it may add it.
    ['Map', () => h(MapScreen, {
      layers: { Green: true, Wellness: true, Food: true, Safe: true, Quest: true },
      onToggleLayer: noop, onPlanDay: noop, onOpenPlace: noop, onOpenQuest: noop, onSeeAllQuests: noop,
      onAskConcierge: noop, onOpenProfile: noop,
    } as Parameters<typeof MapScreen>[0]), ['Area: Koh Samui', 'Switch to list view', 'Language: English', 'Profile']],
    ['Game', () => h(MissionsScreen, { onOpen: noop, onOpenMarket: noop, onOpenProfile: noop } as Parameters<typeof MissionsScreen>[0]), SAME_BAR],
    ['Collect', () => h(GameScreen, {
      onOpenCompanion: noop, onOpenMascots: noop, onOpenParty: noop, onOpenWallet: noop, onOpenFashion: noop,
      onOpenProfile: noop,
    } as Parameters<typeof GameScreen>[0]), SAME_BAR],
  ];

  for (const [name, element, expected] of tabs) {
    test(`${name}: the area, then the language, then the profile`, async () => {
      restore = server({}).restore;
      const ui = await mountScreen(element());
      assertBar(ui.root, expected);
      ui.unmount();
    });
  }

  test('Home has no menu of its own any more', async () => {
    // Everything that menu held is a tab or one of Home's doors: Map, Game &
    // Quest, Wallet, Party, Community. A second way to the same five places
    // was a second thing to read before reaching the page.
    restore = server({}).restore;
    const ui = await mountScreen(h(HomeScreen, {
      onOpenMap: noop, onOpenQuests: noop, onOpenQuest: noop, onOpenWallet: noop,
      onOpenPassport: noop, onOpenImpact: noop, onOpenConcierge: noop, onOpenSafety: noop,
      onOpenParty: noop, onOpenProfile: noop,
    } as Parameters<typeof HomeScreen>[0]));
    assert.equal(ui.labels().includes('Open main menu'), false);
    ui.unmount();
  });
});

describe('on the Map', () => {
  const mapProps = {
    layers: { Green: true, Wellness: true, Food: true, Safe: true, Quest: true },
    onToggleLayer: noop, onPlanDay: noop, onOpenPlace: noop, onOpenQuest: noop, onSeeAllQuests: noop,
    onAskConcierge: noop, onOpenProfile: noop,
  } as Parameters<typeof MapScreen>[0];

  /** The nearest ancestor of the bar that sets a stacking order, if any does. */
  const raisedBy = (root: ReactTestInstance): number | null => {
    let node: ReactTestInstance | null = root.findAll((n) => n.props.testID === 'top-bar')[0] ?? null;
    for (node = node?.parent ?? null; node; node = node.parent) {
      const style = node.props.style;
      if (style && typeof style === 'object' && !Array.isArray(style) && typeof style.zIndex === 'number') return style.zIndex;
    }
    return null;
  };

  test('an open list rises above the sheet, and only while it is open', async () => {
    // The sheet comes after the bar, so it paints over it. With the sheet at
    // half, the area list it was opened to read was under it, rows and all.
    restore = server({}).restore;
    const ui = await mountScreen(h(MapScreen, mapProps));
    assert.equal(raisedBy(ui.root), null, 'a closed bar should not sit over the sheet');
    await ui.press('Area: Koh Samui');
    assert.ok((raisedBy(ui.root) ?? 0) > 0, 'the open list is still under the sheet');
    await ui.press('Close menu');
    assert.equal(raisedBy(ui.root), null);
    ui.unmount();
  });

  test('in the list view, scrolling closes an open list', async () => {
    restore = server({}).restore;
    const ui = await mountScreen(h(MapScreen, mapProps));
    await ui.press('Switch to list view');
    await ui.press('Language: English');
    assert.ok(ui.labels().includes('Close menu'));
    const scroller = ui.root.findAll((n) => typeof n.props.onScroll === 'function' && Array.isArray(n.props.stickyHeaderIndices))[0];
    assert.ok(scroller, 'the list view does not report a scroll while a list is open');
    await act(async () => { scroller.props.onScroll(); });
    assert.equal(ui.labels().includes('Close menu'), false, 'the list rode the scroll');
    ui.unmount();
  });
});

describe('the language is said in words', () => {
  test('the button says the language in its own script', async () => {
    // English is "EN" on the button, to leave the area its name on a phone;
    // the screen reader hears the whole word.
    const ui = await mountScreen(h(TopBar, {}));
    const button = control(ui.root, 'Language: English');
    assert.match(ui.text(), /\bEN\b/, 'the language is not written on the bar');
    assert.equal(button.props['aria-expanded'], false);

    __setLocaleForTests('th');
    ui.unmount();
    const thai = await mountScreen(h(TopBar, {}));
    control(thai.root, 'ภาษา: ไทย');
    assert.match(thai.text(), /ไทย/);
    thai.unmount();
  });

  test('its list names every language in that language, and marks the one in use', async () => {
    const ui = await mountScreen(h(TopBar, {}));
    await ui.press('Language: English');
    assert.equal(control(ui.root, 'Language: English').props['aria-expanded'], true, 'an open list should say it is open');

    const options = radios(ui.root);
    assert.deepEqual(options.map((n) => n.props.accessibilityLabel), ['English', 'ไทย', '中文']);
    assert.deepEqual(options.map((n) => n.props['aria-checked']), [true, false, false]);
    ui.unmount();
  });

  test('choosing ไทย switches the app and closes the list', async () => {
    const ui = await mountScreen(h(TopBar, {}));
    await ui.press('Language: English');
    await ui.press('ไทย');
    assert.equal(getLocale(), 'th');
    assert.ok(ui.labels().includes('ภาษา: ไทย'), 'the bar still names the old language');
    assert.equal(ui.labels().includes('ปิดเมนู'), false, 'choosing left the list open');
    ui.unmount();
  });
});

describe('the area is a button on every tab', () => {
  test('choosing another area moves the app there and closes the list', async () => {
    const ui = await mountScreen(h(TopBar, {}));
    assert.equal(control(ui.root, 'Area: Koh Samui').props['aria-expanded'], false);
    await ui.press('Area: Koh Samui');
    assert.equal(control(ui.root, 'Area: Koh Samui').props['aria-expanded'], true);

    const options = radios(ui.root);
    assert.ok(options.length >= 2, 'the list should offer every area');
    assert.equal(options.find((n) => n.props.accessibilityLabel === 'Koh Samui')?.props['aria-checked'], true);

    await ui.press('Koh Sichang');
    assert.equal(getArea(), 'koh-sichang');
    assert.ok(ui.labels().includes('Area: Koh Sichang'));
    assert.equal(ui.labels().includes('Close menu'), false);
    ui.unmount();
  });

  test('a tap away closes an open list without choosing anything', async () => {
    const ui = await mountScreen(h(TopBar, {}));
    assert.equal(ui.labels().includes('Close menu'), false, 'nothing should cover the page before a list opens');
    await ui.press('Area: Koh Samui');
    assert.ok(ui.labels().includes('Close menu'), 'an open list left no way to tap away');
    await ui.press('Close menu');
    assert.equal(ui.labels().includes('Close menu'), false);
    assert.equal(getArea(), 'samui');
    ui.unmount();
  });

  test('only one list is open at a time', async () => {
    const ui = await mountScreen(h(TopBar, {}));
    await ui.press('Area: Koh Samui');
    await ui.press('Language: English');
    assert.equal(control(ui.root, 'Area: Koh Samui').props['aria-expanded'], false);
    assert.equal(control(ui.root, 'Language: English').props['aria-expanded'], true);
    ui.unmount();
  });

  test('a screen that owns the open list decides when it closes', async () => {
    // Home and the tabs that scroll hold it themselves, because only the
    // ScrollView knows the page moved under an open list.
    const asked: Array<string | null> = [];
    const ui = await mountScreen(h(TopBar, { panel: null, onPanel: (next) => { asked.push(next); } }));
    await ui.press('Language: English');
    assert.deepEqual(asked, ['language']);
    assert.equal(ui.labels().includes('Close menu'), false, 'the bar opened a list its screen did not');
    ui.unmount();
  });
});

describe('THE AREA NAME IS NOT WHAT PAYS WHEN THE ROW RUNS OUT OF WIDTH', () => {
  /*
    The bug this pins, found by looking at the live site on a phone rather
    than by any test here: `flexShrink` defaults to 0 in React Native, so the
    mark, the language and the profile never yield a pixel and the area's
    name absorbs the whole overflow on its own. It had gone to "Koh Sic…",
    and a temperature in the mark instead of "—" took it further.

    These are arithmetic, not rendering - the test renderer does not lay
    flexbox out, so there is no width to read off a mounted bar. That is the
    point: the numbers are the contract, and a fifth control or a roomier
    mark fails here rather than on somebody's phone.
  */

  test('the longest area name fits on the narrowest phone, with the mark showing a temperature', () => {
    const left = topBarNameWidth(NARROW_PHONE, WEATHER_PILL_WIDTH);
    assert.ok(
      left >= NAME_FLOOR,
      `the area name gets ${left}px on a ${NARROW_PHONE}px phone, under the ${NAME_FLOOR}px floor. `
      + 'Something was added to the bar or given more room; take it back out of that control, not the name.',
    );
  });

  test('and the floor is enough for every area this app ships', () => {
    // 14px at weight 800 runs about 8px a character across the three scripts.
    // Deliberately generous: a floor that only just clears today's longest
    // name is a floor the next area walks through.
    const longest = AREAS.flatMap((a) => [a.name.en, a.name.th, a.name.zh ?? ''])
      .reduce((worst, name) => (name.length > worst.length ? name : worst), '');
    assert.ok(
      longest.length * 8 <= NAME_FLOOR,
      `"${longest}" needs about ${longest.length * 8}px and the floor is ${NAME_FLOOR}px`,
    );
  });

  /*
    AND THE SAME PROMISE ON A PHONE NARROWER THAN THAT.

    `NARROW_PHONE` is 375 and the budget lands exactly on the floor there, so
    every width below it was over - silently, out of the name, which is what
    the row's own rule says must not happen. A 360pt Android is the common
    case, not an edge one, and the name was going to "Koh Sic…" on it.

    One width is a number; every width is a rule. This walks the range rather
    than picking a second number to pin, because a ladder that holds at 320
    and 360 but not at 344 is not a ladder.
  */
  test('the name clears the floor at every width this app is opened at', () => {
    const short: number[] = [];
    for (let width = 320; width <= 430; width += 1) {
      if (topBarNameWidth(width, topBarMarkWidth(width)) < NAME_FLOOR) short.push(width);
    }
    assert.deepEqual(short, [],
      `the area name is under the ${NAME_FLOOR}px floor at these widths, so it is being `
      + 'cut to pay for the row. Something in the bar has to yield there instead - see the ladder in TopBar.tsx');
  });

  /*
    The rungs are "narrower than", and `useWindowDimensions` says 0 before the
    first layout. A bare comparison therefore puts an unmeasured bar on the
    bottom rung, and the language word would be missing for a frame on every
    phone and then appear - a glitch, not a layout. Caught by the whole suite
    going red at once, because the test renderer reports a window of 0.
  */
  test('a width nobody has measured yet gets the roomy row, not the narrowest', () => {
    for (const unknown of [0, Number.NaN, -1]) {
      assert.equal(topBarShowsMarkFace(unknown), true, `${unknown} was read as a narrow phone`);
      assert.equal(topBarShowsLanguageWord(unknown), true, `${unknown} was read as a narrow phone`);
      assert.equal(topBarGap(unknown), BAR_GAP, `${unknown} was read as a narrow phone`);
    }
  });

  /*
    A ladder is only a ladder if each rung is reached in turn. These pin the
    order itself, so a later change cannot quietly make the language the first
    thing to go: the face is cheaper to lose and goes first.
  */
  test('the rungs come in order, cheapest first', () => {
    assert.equal(topBarShowsMarkFace(NARROW_PHONE), true, 'the face goes at the width it is meant to survive');
    assert.equal(topBarShowsMarkFace(NARROW_PHONE - 1), false, 'the face is still there below the narrow phone');
    assert.equal(topBarShowsLanguageWord(NARROW_PHONE - 1), true,
      'the language word went at the same rung as the mark face; it is the dearer of the two and goes second');
    assert.equal(topBarShowsLanguageWord(TIGHT_PHONE), true);
    assert.equal(topBarShowsLanguageWord(TIGHT_PHONE - 1), false);
  });

  /*
    Nothing on the ladder may take a fact away, only move it off the bar. The
    spoken labels are what a screen reader has at any width, so they are the
    place that has to stay whole.
  */
  test('what the bar stops drawing, it still says', async () => {
    const original = Dimensions.get('window');
    try {
      Dimensions.set({ window: { ...original, width: 320, height: 568 }, screen: { ...original, width: 320, height: 568 } });
      const ui = await mountScreen(h(TopBar, {}));
      const labels = ui.labels();
      assert.ok(labels.includes('Language: English'),
        'the language pill lost its word AND its spoken name on a narrow phone');
      assert.ok(labels.some((l) => /^Area: /.test(l)), 'the area lost its spoken name');
      assert.doesNotMatch(ui.text(), /\bEN\b/, 'the word is still drawn at 320, so the row is still over budget');
      ui.unmount();
    } finally {
      Dimensions.set({ window: original, screen: Dimensions.get('screen') });
    }
  });

  test('a mark that grew would be caught, not absorbed', () => {
    // The guard is only a guard if it can fail. 24px wider is one more
    // character and a little padding - the size of change that used to go in
    // unnoticed.
    assert.ok(
      topBarNameWidth(NARROW_PHONE, WEATHER_PILL_WIDTH + 24) < NAME_FLOOR,
      'the budget has so much slack that growing the mark would not trip it',
    );
  });
});
