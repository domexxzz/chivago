import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { createElement as h, type ReactElement } from 'react';
import { act, type ReactTestInstance } from 'react-test-renderer';

import { TopBar } from '../src/components/TopBar.tsx';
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
