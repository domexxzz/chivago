import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { createElement as h } from 'react';

import { StayDeskScreen } from '../src/screens/StayDeskScreen.tsx';
import { card } from '../src/screens/stay/ui.tsx';
import { radius } from '../src/theme/index.ts';
import { mountScreen, server } from './interact.ts';
import { __setLocaleForTests } from '../src/i18n/locale.ts';

/*
  THE TWO WAYS THIS DESK CAME OUT WRONG ON A WIDE WINDOW.

  Both were style slips rather than logic, which is exactly the kind nothing
  caught: every assertion about the words on the screen passed while the screen
  itself was unreadable - panels rounded into lozenges, and the section bar
  sliced through the middle. These two tests are cheap and they fail loudly if
  either comes back.
*/

const noop = () => {};
let restore = noop;
beforeEach(() => { __setLocaleForTests('th'); });
afterEach(() => { __setLocaleForTests('en'); restore(); restore = noop; });

const DESK = {
  property: {
    id: 'p-1', nameTh: 'บ้านสวนสีชัง', nameEn: 'Baan Suan Sichang',
    propertyType: 'resort', status: 'draft', province: 'ชลบุรี',
  },
  rooms: [], blockers: [], blockerStep: {},
  counts: { confirmed: 0, inHouse: 0, occupancy: null, roomsOnSale: 0, roomsTotal: 0, waitingNights: 0 },
  stays: [], today: '2026-12-18', suggestedName: '',
};

describe('the desk holds its shape on a wide screen', () => {
  /*
    radius.lg is 999 - a capsule, for buttons and chips. On a panel it rounds
    the corners into the content instead of clamping to anything sensible.
  */
  test('A PANEL USES THE CARD RADIUS, NEVER THE PILL ONE', () => {
    assert.equal(card.borderRadius, radius.md);
    assert.notEqual(card.borderRadius, radius.lg, 'radius.lg is a pill, not a card');
  });

  /*
    The bar is a flex child beside or below the page, so without a say in its
    own size it is handed the leftover space and squashed - which, when it was
    a row of chips across the top, cut them in half across the middle.

    It has been three shapes now: a sideways-scrolling row with a stated
    height of 60, then a wrapping row with none, and now five tabs across the
    bottom of a phone. Every shape needed the same one thing, which is why
    this test outlived all three: `flexShrink: 0`, so the page below cannot
    squeeze the bar into its own words.

    A stated height is NOT asserted. It was right only for the scrolling row;
    on tabs the height comes from the icon and the word under it, and pinning
    a number here would just be this test repeating the stylesheet.
  */
  test('THE BAR IS NOT SQUASHED BY THE PAGE BESIDE IT', async () => {
    restore = server({ '/stay': DESK, '/stay/calendar': { total: { days: [] } } }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));

    const tab = ui.find(/^ภาพรวม$/);
    assert.ok(tab, 'the bar is on screen to begin with');

    // Walk out of the tab until the band that lays the tabs out.
    let node = tab.parent;
    let band: Record<string, unknown> | null = null;
    while (node && !band) {
      const style = node.props.style as Record<string, unknown> | undefined;
      if (style && style.flexShrink === 0 && style.flexDirection === 'row') band = style;
      node = node.parent;
    }

    assert.ok(band, 'the tabs sit in a row that will not shrink');
    assert.equal(band.flexShrink, 0, 'the page below cannot squeeze the bar into its own words');
    ui.unmount();
  });
});
