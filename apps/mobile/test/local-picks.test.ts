import { strict as assert } from 'node:assert';
import { existsSync } from 'node:fs';
import { test, describe, mock, afterEach, beforeEach } from 'node:test';
import { createElement as h } from 'react';
import { Linking } from 'react-native';

import { LocalPicksScreen } from '../src/screens/LocalPicksScreen.tsx';
import { mountScreen, server, offline } from './interact.ts';
import * as fx from './fixtures.ts';
import { __setAreaForTests } from '../src/state/area.ts';
import { KONIIX_PICK_ID, pickName, SICHANG_PICKS, SINRANI_PICK_ID } from '@chivago/core';
import { pickMatches } from '../src/screens/local-picks/PickList.tsx';

/**
 * Local Picks - the island's own businesses, by category.
 *
 * The categories are not new. `/shops` has filtered on `category` since the
 * directory shipped, Home has carried the same chips inside its "places in
 * this area" section, and `SHOP_CATEGORIES` has listed all eight - including
 * `เช่ารถ`, which is how a rental shop gets a place to stand without anybody
 * building a rental feature.
 *
 * What was missing is a screen: on Home the chips are two taps down, behind a
 * `Services` switch, in a row that scrolls sideways off a screen somebody is
 * already scrolling. These tests are about the screen, and the thing they
 * guard hardest is the EMPTY category - a filter that silently shows nothing
 * reads as a broken app, and this island will have empty categories for
 * months.
 */

const noop = () => {};
const props = { onBack: noop, onOpenShop: noop };

describe('Local Picks category shell', () => {
  test('uses the new island directory heading and exposes the six category chips', async () => {
    const ui = await mountScreen(h(LocalPicksScreen, props));

    assert.match(ui.text(), /Local Picks/i);
    assert.match(ui.text(), /Find shops and experiences from the community/i);
    assert.match(ui.text(), /Sinrani Badminton/);
    const said = ui.text();

    for (const label of ['All', 'Food', 'Accommodation', 'Activities', 'Community goods', 'Getting around']) {
      assert.match(said, new RegExp(label), `the ${label} category is missing`);
    }
    ui.unmount();
  });

  test('the Activities category shows Sinrani Badminton and opens its booking page', async () => {
    const opened = mock.method(Linking, 'openURL', async () => true);
    const ui = await mountScreen(h(LocalPicksScreen, props));

    await ui.press('Category: Activities');
    assert.match(ui.text(), /Sports & activities/);
    assert.match(ui.text(), /Sinrani Badminton/);
    assert.doesNotMatch(ui.text(), /No recommendations yet/);
    await ui.press('Sinrani Badminton');
    assert.deepEqual(opened.mock.calls.map((call) => call.arguments[0]), ['https://badminton-booking-ihw1.onrender.com/']);
    ui.unmount();
    opened.mock.restore();
  });

  test('search filters the verified cards and the map action reuses the app map', async () => {
    let maps = 0;
    const ui = await mountScreen(h(LocalPicksScreen, { ...props, onOpenMap: () => { maps += 1; } }));

    await ui.type('Koniix', 'Search local picks');
    assert.match(ui.text(), /Koniix Garden Cottage/);
    assert.doesNotMatch(ui.text(), /Sinrani Badminton/);
    await ui.press('Map');
    assert.equal(maps, 1);
    ui.unmount();
  });
});

/**
 * Koniix Garden Cottage — a stay carried by its coordinate.
 *
 * The owner gave a name and a point on 15 November, and that is ALL this app
 * knows about it: no licensed photograph, no confirmed telephone number, no
 * rooms, no price. It is also not in OpenStreetMap, checked 250 m around the
 * point, which is why it is a pick and not a map place - `sichang.test.ts`
 * requires every island place to be a mapped feature with a team photograph,
 * and refuses a named business on the map besides.
 *
 * So these tests guard the SHAPE OF THE CLAIM: the card offers the one thing
 * that is true, which is where it is, and nothing that would read as a
 * listing nobody confirmed.
 */
describe('the stay on the island', () => {
  test('appears under Accommodation, which was an empty category before it', async () => {
    const ui = await mountScreen(h(LocalPicksScreen, props));

    await ui.press('Category: Accommodation');
    const said = ui.text();

    assert.match(said, /Koniix Garden Cottage/);
    assert.doesNotMatch(said, /No recommendations yet/, 'the category is no longer empty');
    ui.unmount();
  });

  test('navigates with the app’s own navigator, carrying the coordinate', async () => {
    /*
      Not a Google link and not a map of its own: `navigationProviderFor`
      keeps a Koh Sichang destination in the island's router, and a third
      answer to "how do I get there" on a screen that already has two would
      be the one that is wrong on the day.
    */
    const seen: { id: string; lat: number; lng: number }[] = [];
    const ui = await mountScreen(h(LocalPicksScreen, {
      ...props,
      onNavigate: (d: { id: string; lat: number; lng: number }) => { seen.push(d); },
    }));

    await ui.press('Koniix Garden Cottage');
    assert.equal(seen.length, 1);
    assert.equal(seen[0]?.id, 'koniix-garden-cottage');
    assert.deepEqual([seen[0]?.lat, seen[0]?.lng], [13.156753, 100.808781], 'the point the owner gave');
    ui.unmount();
  });

  test('claims nothing it was not told: no price, no phone, no rating, no stars', async () => {
    /*
      THE RULE, not the layout. docs/61: a listing is the business's own
      claim, and this app invents none on their behalf. A card that filled
      the empty fields of a listing - "from ฿1,200", "4.8", "open daily" -
      would be ChivarGo making those claims about a real business that never
      made them.
    */
    // Its own card only: the surveyed stays beside it carry what they published.
    const ui = await mountScreen(h(LocalPicksScreen, props));
    await ui.press('Category: Accommodation');
    await ui.type('Koniix', 'Search local picks');
    const said = ui.text();

    assert.doesNotMatch(said, /฿|THB|\bbaht\b/i, 'no price was given, so none is shown');
    assert.doesNotMatch(said, /\b0[0-9][- ]?[0-9]{3}[- ]?[0-9]{4}\b/, 'no telephone number was given');
    assert.doesNotMatch(said, /★|⭐|\b[0-5]\.[0-9]\s*\/\s*5\b/, 'nobody has reviewed it here');
    ui.unmount();
  });
});

/**
 * Solution Connect — the paid surface, next to the unpaid one.
 *
 * These are not layout tests. Connect is where a partner PAYS to appear, on a
 * screen whose other half is "the island's own businesses" - and the one way
 * that arrangement goes wrong is silently, by a traveller reading a placement
 * as a recommendation. The disclosure is therefore a behaviour, tested like
 * any other, and the two assertions that matter are that it is always said
 * and that a partner never appears as a result of a category.
 */
describe('Solution Connect', () => {
  test('names the partner in their own words, and says the place is paid for', async () => {
    const ui = await mountScreen(h(LocalPicksScreen, props));
    await ui.press('Technology for the community');
    const said = ui.text();

    assert.match(said, /Solution Connect/i);
    assert.match(said, /Sentiara AI/);
    assert.match(said, /Connects camera data and incident reports/i);
    assert.match(said, /Smart island management/i);
    assert.match(said, /Opens an external website/i);
    // And the sentence the whole arrangement depends on.
    assert.match(said, /not a ChivarGo recommendation/i);
    ui.unmount();
  });

  test('opens the partner’s own site, not a page inside ChivarGo', async () => {
    /*
      The revenue model's own wording: a link straight to the partner's site.
      An in-app surface built around their product would be ChivarGo hosting
      a claim it cannot check.
    */
    const opened = mock.method(Linking, 'openURL', async () => true);
    const ui = await mountScreen(h(LocalPicksScreen, props));

    await ui.press('Technology for the community');
    await ui.press('Sentiara AI');
    assert.deepEqual(
      opened.mock.calls.map((call) => call.arguments[0]),
      ['https://sentiaratech.com/'],
    );
    ui.unmount();
    opened.mock.restore();
  });

  test('a partner is never a category result, and never fills an empty category', async () => {
    /*
      THE RULE WORTH GUARDING. A category with nothing in it says so. If a
      paid card could be drawn into that gap - or into the category list at
      all - the empty state would quietly become an advert, and the traveller
      would have asked for restaurants and been sold something else. Since 22
      December the partner lives on its own tab, so the shops side never
      shows it at all.
    */
    const ui = await mountScreen(h(LocalPicksScreen, props));

    assert.doesNotMatch(ui.text(), /Sentiara AI|Solution Connect/, 'the shops tab carries no paid placement');
    await ui.press('Category: Food');
    await ui.type('Sentiara', 'Search local picks');
    const said = ui.text();
    assert.match(said, /No verified recommendations are available here yet/, 'the empty category still admits it is empty');
    assert.doesNotMatch(said, /Sentiara AI|Solution Connect/, 'and a search for the partner does not find it among the shops');
    ui.unmount();
  });

  test('the technology tab shows the partner and none of the shops', async () => {
    const ui = await mountScreen(h(LocalPicksScreen, props));
    await ui.press('Technology for the community');
    const said = ui.text();
    assert.match(said, /Sentiara AI/);
    assert.match(said, /not a ChivarGo recommendation/i, 'still disclosed on its own tab');
    assert.doesNotMatch(said, /Category: |Koniix|Sinrani/, 'no category chips and no businesses here');
    await ui.press('Local shops');
    assert.match(ui.text(), /Koniix/);
    ui.unmount();
  });
});

/**
 * The island's surveyed businesses, by category (owner's call, 22 December).
 *
 * The data is generated from the team's survey and the repository is public,
 * so the test that matters most is what is NOT in it: nothing from the
 * island's LINE group.
 */
describe('the island\'s businesses in Local Picks', () => {
  test('every category has places, and every place has a name and a category', () => {
    const by = new Map<string, number>();
    for (const pick of SICHANG_PICKS) {
      assert.ok(['food', 'stay', 'activity', 'community', 'transport'].includes(pick.category), pick.id);
      assert.ok(pickName(pick).th && pickName(pick).en, `${pick.id} has no name`);
      by.set(pick.category, (by.get(pick.category) ?? 0) + 1);
    }
    for (const key of ['food', 'stay', 'activity', 'community', 'transport']) assert.ok((by.get(key) ?? 0) > 0, `${key} is empty`);
    assert.equal(new Set(SICHANG_PICKS.map((p) => p.id)).size, SICHANG_PICKS.length, 'ids repeat');
  });

  test('carries nothing from the LINE group: no codes, no group, no profile pictures, no unnamed shops', () => {
    const all = JSON.stringify(SICHANG_PICKS);
    assert.doesNotMatch(all, /ไลน์|\bLINE\b|โปรไฟล์|รหัสกลุ่ม|แยกขยะ|ไม่ทราบชื่อ/);
    assert.doesNotMatch(all, /line_|notes|sources|confidence/);
  });

  test('a photograph is a file the app ships, with its credit, and a licence when it is not ours', () => {
    const withPhoto = SICHANG_PICKS.filter((p) => p.photo);
    assert.ok(withPhoto.length > 0);
    for (const pick of withPhoto) {
      const photo = pick.photo!;
      assert.match(photo.url, /^\/media\/(picks|places)\/[a-z0-9-]+\.jpg$/, pick.id);
      assert.ok(existsSync(new URL(`../public${photo.url}`, import.meta.url)), `${photo.url} is not in public/`);
      assert.ok(photo.credit.trim(), `${pick.id} has no credit`);
      if (/ChivarGo/.test(photo.credit)) continue;
      if (photo.credit === 'เทศบาลตำบลเกาะสีชัง') {
        // The municipality's own pictures, approved for the app: each names the page it came from.
        assert.match(photo.source ?? '', /^https:\/\/www\.kohsichang\.go\.th\/(food|otop|travel)\/detail\/\d+$/, pick.id);
      } else {
        assert.match(photo.credit, /CC BY/, `${pick.id}: a picture that is not ours names its licence`);
      }
    }
  });

  test('under All each category is its own section, and a chip shows only its own', async () => {
    const ui = await mountScreen(h(LocalPicksScreen, props));
    const boat = SICHANG_PICKS.find((p) => p.category === 'transport');
    const meal = SICHANG_PICKS.find((p) => p.category === 'food');
    assert.ok(boat && meal);
    assert.match(ui.text(), new RegExp(escape(pickName(boat).en)));
    assert.match(ui.text(), new RegExp(escape(pickName(meal).en)));

    await ui.press('Category: Getting around');
    assert.match(ui.text(), new RegExp(escape(pickName(boat).en)));
    assert.doesNotMatch(ui.text(), new RegExp(escape(pickName(meal).en)));
    ui.unmount();
  });

  test('a place with a point opens the island navigator, and a published number can be called', async () => {
    const pick = SICHANG_PICKS.find((p) => p.lat !== undefined && p.phone);
    assert.ok(pick);
    const seen: { lat: number; lng: number }[] = [];
    const opened = mock.method(Linking, 'openURL', async () => true);
    const ui = await mountScreen(h(LocalPicksScreen, { ...props, onNavigate: (d: { lat: number; lng: number }) => { seen.push(d); } }));
    await ui.type(pickName(pick).en, 'Search local picks');
    await ui.press(pickName(pick).en);
    assert.deepEqual([seen[0]?.lat, seen[0]?.lng], [pick.lat, pick.lng]);
    await ui.press(pick.phone ?? '');
    assert.match(String(opened.mock.calls.at(-1)?.arguments[0]), /^tel:\+?\d{9,12}$/);
    ui.unmount();
    opened.mock.restore();
  });
});

/**
 * Every button on a card is counted, once, as what it did.
 *
 * The plan sells a shop its numbers and this list is where most people meet
 * the shop, so a tap that is not reported here is a tap the shop is told never
 * happened. The other half is that counting may never get in the way: these
 * are phone calls and directions, on an island with patchy signal.
 */
describe('taps on a Local Picks card are counted', () => {
  const tapped = (net: { calls: { method: string; path: string; body: unknown }[] }) => net.calls
    .filter((call) => call.method === 'POST' && call.path.startsWith('/shops/picks/'))
    .map((call) => [call.path, (call.body as { kind: string }).kind]);
  const routesFor = (...ids: string[]) => Object.fromEntries(ids.map((id) => [`POST /shops/picks/${id}/tap`, { counted: true }]));

  test('directions, the call button and the page each report their own kind, once', async () => {
    // One whose name finds it alone: "Directions" and "Page" are on every card in the results.
    const alone = (p: typeof SICHANG_PICKS[number]) =>
      SICHANG_PICKS.filter((other) => pickMatches(other, pickName(p).en.toLocaleLowerCase())).length === 1;
    const pick = SICHANG_PICKS.find((p) => p.lat !== undefined && p.phone && p.link && alone(p));
    assert.ok(pick?.phone);
    const opened = mock.method(Linking, 'openURL', async () => true);
    const net = server(routesFor(pick.id));
    const ui = await mountScreen(h(LocalPicksScreen, { ...props, onNavigate: noop }));
    await ui.type(pickName(pick).en, 'Search local picks');
    assert.deepEqual(tapped(net), [], 'drawing the card is not a tap');

    await ui.press(pickName(pick).en);
    await ui.press('Directions');
    await ui.press(pick.phone);
    await ui.press('Page');
    const path = `/shops/picks/${pick.id}/tap`;
    assert.deepEqual(tapped(net), [[path, 'route'], [path, 'route'], [path, 'phone'], [path, 'page']]);
    ui.unmount(); net.restore(); opened.mock.restore();
  });

  test('a card with no point counts where it really sent the person', async () => {
    const pageOnly = SICHANG_PICKS.find((p) => p.lat === undefined && p.link);
    const mapOnly = SICHANG_PICKS.find((p) => p.lat === undefined && !p.link && p.maps);
    const opened = mock.method(Linking, 'openURL', async () => true);
    for (const [pick, kind] of [[pageOnly, 'page'], [mapOnly, 'route']] as const) {
      if (!pick) continue;
      const net = server(routesFor(pick.id));
      const ui = await mountScreen(h(LocalPicksScreen, { ...props, onNavigate: noop }));
      await ui.type(pickName(pick).en, 'Search local picks');
      await ui.press(pickName(pick).en);
      assert.deepEqual(tapped(net), [[`/shops/picks/${pick.id}/tap`, kind]], pick.id);
      ui.unmount(); net.restore();
    }
    assert.ok(pageOnly ?? mapOnly, 'the list has at least one card without a point');
    opened.mock.restore();
  });

  test('the two fixed cards are counted too', async () => {
    const opened = mock.method(Linking, 'openURL', async () => true);
    const net = server(routesFor(KONIIX_PICK_ID, SINRANI_PICK_ID));
    const ui = await mountScreen(h(LocalPicksScreen, { ...props, onNavigate: noop }));
    await ui.press('Koniix Garden Cottage');
    await ui.press('Sinrani Badminton');
    assert.deepEqual(tapped(net), [
      [`/shops/picks/${KONIIX_PICK_ID}/tap`, 'route'],
      [`/shops/picks/${SINRANI_PICK_ID}/tap`, 'page'],
    ]);
    ui.unmount(); net.restore(); opened.mock.restore();
  });

  test('a count that cannot be sent never stops the call', async () => {
    const pick = SICHANG_PICKS.find((p) => p.phone);
    assert.ok(pick?.phone);
    const opened = mock.method(Linking, 'openURL', async () => true);
    const net = server({ [`POST /shops/picks/${pick.id}/tap`]: offline() });
    const ui = await mountScreen(h(LocalPicksScreen, { ...props, onNavigate: noop }));
    await ui.type(pickName(pick).en, 'Search local picks');
    await ui.press(pick.phone);
    assert.match(String(opened.mock.calls.at(-1)?.arguments[0]), /^tel:/);
    assert.doesNotMatch(ui.text(), /offline|connection|try again/i, 'and nobody is told about it');
    ui.unmount(); net.restore(); opened.mock.restore();
  });
});

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/*
  Moved here from Home on 24 December, the owner's call. It is still the only
  way on or off the island, so it stands near the top and not at the end of a
  list of ninety-six places.
*/
describe('the boats', () => {
  beforeEach(() => { __setAreaForTests('koh-sichang'); });
  const boats = /^Boats and piers$/;
  const back = /^Do not miss the boat back$/;
  const screen = (opened: string[] = []) => mountScreen(h(LocalPicksScreen, {
    ...props, onOpenBoats: () => opened.push('boats'), onOpenBoatBack: () => opened.push('back'),
  }));

  test('are under All, before the list of shops, and open their pages', async () => {
    const opened: string[] = [];
    const ui = await screen(opened);
    const said = ui.text();
    assert.ok(said.indexOf('Boats and piers') > 0 && said.indexOf('Boats and piers') < said.indexOf('Sinrani Badminton'));
    await ui.press(boats);
    await ui.press(back);
    assert.deepEqual(opened, ['boats', 'back']);
    ui.unmount();
  });

  test('are under Getting around, and not under Food', async () => {
    const ui = await screen();
    await ui.press('Category: Getting around');
    assert.ok(ui.find(boats));
    await ui.press('Category: Food');
    assert.ok(!ui.find(boats));
    ui.unmount();
  });

  test('a search finds them by name and does not carry them into every other search', async () => {
    const ui = await screen();
    await ui.type('boat');
    assert.ok(ui.find(boats));
    await ui.type('badminton');
    assert.ok(!ui.find(boats));
    ui.unmount();
  });

  test('a search only the boats answer does not also say nothing was found', async () => {
    const ui = await screen();
    await ui.type('boats');
    assert.ok(ui.find(boats));
    assert.doesNotMatch(ui.text(), /No matching local picks/);
    ui.unmount();

    __setAreaForTests('rmutt');
    const elsewhere = await screen();
    await elsewhere.type('boats');
    assert.match(elsewhere.text(), /No matching local picks/);
    elsewhere.unmount();
  });

  test('an area nobody has surveyed a pier in has no boat card', async () => {
    __setAreaForTests('rmutt');
    const ui = await screen();
    assert.ok(!ui.find(boats));
    ui.unmount();
  });
});
