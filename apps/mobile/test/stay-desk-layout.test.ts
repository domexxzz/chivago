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
    The section bar is a flex child between the header and the body. Without a
    height of its own it is handed the leftover space and squashed, which cut
    the chips in half across the middle.
  */
  test('THE SECTION BAR HAS A HEIGHT OF ITS OWN AND WILL NOT BE SQUASHED', async () => {
    restore = server({ '/stay': DESK, '/stay/calendar': { total: { days: [] } } }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));

    const chip = ui.find(/หน้าหลัก/);
    assert.ok(chip, 'the bar is on screen to begin with');

    // Walk out of the chip until the scrolling band that holds it.
    let node = chip.parent;
    let band: Record<string, unknown> | null = null;
    while (node && !band) {
      const style = node.props.style as Record<string, unknown> | undefined;
      if (style && typeof style.height === 'number') band = style;
      node = node.parent;
    }

    assert.ok(band, 'the bar sets its own height rather than taking what is left');
    assert.equal(band.flexGrow, 0, 'and does not grow');
    assert.equal(band.flexShrink, 0, 'and is not allowed to shrink into its own chips');
    ui.unmount();
  });
});
