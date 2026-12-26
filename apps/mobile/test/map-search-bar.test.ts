/**
 * THE SEARCH BOX THAT SITS ON THE MAP.
 *
 * `map-search.test.ts` holds the ranking honest; this holds the BOX honest,
 * and the two tests that matter most here are about what it refuses to do:
 *
 *   - it never shows an empty panel. A query that matched nothing says so,
 *     in the words that were typed, AND says the one thing a traveller would
 *     otherwise conclude wrongly - that this app can look up a street
 *     address. It cannot, and silence here is how somebody decides it can;
 *
 *   - a coordinate pasted in GeoJSON order says that it was read that way.
 *     Reordering somebody's numbers without telling them is the one thing a
 *     coordinate search must never do.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { Pressable, TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { ScoredPlace } from '@chivago/core';
import type { Shop } from '../src/api/shops.ts';
import { MapSearchBar } from '../src/screens/map/search-bar.tsx';
import type { MapHit } from '../src/screens/map/search.ts';
import { PlaceFeedRow } from '../src/components/map-parts.tsx';
import { __setLocaleForTests } from '../src/i18n/locale.ts';

const noop = () => {};

const place = (id: string, en: string, th: string): ScoredPlace => ({
  id, name: { en, th }, short: en, layer: 'green', lat: 13.15, lng: 100.81,
  meta: 'Beach', blurb: { en: '', th: '' }, tags: [], province: 'TH-20', photo: null,
  metrics: { crowdDensity: 0, aqi: 0, safetyIndex: 0, walkability: 0 },
  healthyScore: 0, breakdown: {} as ScoredPlace['breakdown'],
} as ScoredPlace);

const shop = (id: string, name: string, over: Partial<Shop> = {}): Shop => ({
  id, name, category: 'ร้านอาหาร', areaKey: 'koh-sichang', description: '', address: '',
  lat: 13.15, lng: 100.81, phone: '', email: '', openingHours: '', amenities: [], active: true,
  rating: null, reviewCount: 0, coverUrl: null, guideProfilePhotoUrl: null, owner: false,
  createdAt: '', updatedAt: '', serviceType: 'business', guideLanguages: [], guideSkills: [],
  guideTourStyles: [], lineId: '', guideStatus: 'not_required', hasGuideDocument: false,
  ...over,
} as Shop);

const PLACES = [place('tham-phang', 'Tham Phang', 'หาดถ้ำพัง'), place('khao-khat', 'Khao Khat', 'เขาขาด')];
const SHOPS = [shop('kafae', 'Baan Kafae', { address: '12 Atsadang Road' })];

function texts(tree: ReactTestRenderer): string {
  const out: string[] = [];
  const walk = (node: unknown): void => {
    if (typeof node === 'string') { out.push(node); return; }
    if (Array.isArray(node)) { node.forEach(walk); return; }
    const n = node as { children?: unknown } | null;
    if (n && n.children) walk(n.children);
  };
  walk(tree.toJSON());
  return out.join(' | ');
}

const items = (tree: ReactTestRenderer) =>
  tree.root.findAllByType(Pressable).filter((p) => p.props.accessibilityRole === 'menuitem');

function mount(over: Partial<Parameters<typeof MapSearchBar>[0]> = {}) {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(h(MapSearchBar, {
      places: PLACES, shops: SHOPS, here: null, history: [],
      onSubmitted: noop, onClearHistory: noop, onPick: noop,
      ...over,
    }));
  });
  return tree;
}

function mountRow(shown: ScoredPlace) {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(h(PlaceFeedRow, { place: shown, onPress: noop })); });
  return tree;
}

/** Type into the box, the way the keyboard does. */
function type(tree: ReactTestRenderer, value: string) {
  act(() => { tree.root.findByType(TextInput).props.onChangeText(value); });
}

describe('before anybody touches it', () => {
  test('it is a box and some chips, and nothing is hanging over the map', () => {
    const tree = mount();
    assert.match(texts(tree), /ค้นหาสถานที่|Search a place/, 'the box must say what it searches');
    assert.match(texts(tree), /ที่พัก|Stays/, 'the chips are the shortcut into it');
    assert.equal(items(tree).length, 0, 'nothing is open until it is asked for');
  });

  test('the chips are searches, not filters', () => {
    // Pressing one types its term in. There is no "on" state, so there is no
    // way for a chip to disagree with what the box says it is showing.
    const tree = mount();
    act(() => { tree.root.findAllByType(Pressable).find((p) => /ที่พัก|Stays/.test(String(p.props.accessibilityLabel)))!.props.onPress(); });
    assert.equal(tree.root.findByType(TextInput).props.value, 'ที่พัก');
  });
});

describe('what it suggests', () => {
  test('a name typed in finds the place, with its line underneath', () => {
    const tree = mount();
    type(tree, 'tham');
    assert.equal(items(tree).length, 1);
    assert.match(String(items(tree)[0]!.props.accessibilityLabel), /Tham Phang|หาดถ้ำพัง/);
  });

  test('the line under a place is in the language the app is in, here and in the list', () => {
    const pier = { ...place('pier', 'Tha Lang pier', 'ท่าล่าง'), meta: 'Ferry pier · Outdoor · Air modelled' };
    __setLocaleForTests('th');
    try {
      const tree = mount({ places: [pier] });
      type(tree, 'ท่าล่าง');
      const row = mountRow(pier);
      for (const [where, drawn] of [['search', texts(tree)], ['list', texts(row)], ['list, read aloud', String(row.root.findByType(Pressable).props.accessibilityLabel)]] as const) {
        assert.match(drawn, /ท่าเรือเฟอร์รี · กลางแจ้ง · อากาศจากแบบจำลอง/, where);
        assert.doesNotMatch(drawn, /Ferry|Outdoor|modelled/, where);
      }
    } finally { __setLocaleForTests('en'); }
  });

  test('businesses are suggested beside places, and say what they are', () => {
    const tree = mount();
    type(tree, 'atsadang');
    assert.equal(items(tree).length, 1);
    assert.match(String(items(tree)[0]!.props.accessibilityLabel), /Atsadang/, 'the address it matched on is shown');
  });

  test('PICKING ONE REPORTS IT AND SHUTS THE PANEL', () => {
    const picked: MapHit[] = [];
    const submitted: string[] = [];
    const tree = mount({ onPick: (hit: MapHit) => picked.push(hit), onSubmitted: (q: string) => submitted.push(q) });
    type(tree, 'tham');
    act(() => { items(tree)[0]!.props.onPress(); });
    assert.equal(picked.length, 1);
    assert.equal(picked[0]!.kind === 'place' ? picked[0]!.place.id : null, 'tham-phang');
    assert.deepEqual(submitted, ['tham'], 'and it is remembered, so it can be run again');
    assert.equal(items(tree).length, 0);
  });

  test('it says when its list is open and when it has shut, so the map can keep clear of it', () => {
    const open: boolean[] = [];
    const tree = mount({ onShowing: (showing: boolean) => open.push(showing) });
    type(tree, 'tham');
    assert.equal(open.at(-1), true);
    act(() => { items(tree)[0]!.props.onPress(); });
    assert.equal(open.at(-1), false);
    type(tree, 'tham');
    act(() => { tree.unmount(); });
    assert.equal(open.at(-1), false, 'a box taken off the screen left the map waiting for it');
  });

  test('ENTER TAKES THE BEST ANSWER, it does not merely close the list', () => {
    const picked: MapHit[] = [];
    const tree = mount({ onPick: (hit: MapHit) => picked.push(hit) });
    type(tree, 'tham');
    act(() => { tree.root.findByType(TextInput).props.onSubmitEditing(); });
    assert.equal(picked[0]?.kind === 'place' ? picked[0].place.id : null, 'tham-phang');
  });

  test('enter on a query that found nothing does nothing at all', () => {
    const picked: MapHit[] = [];
    const tree = mount({ onPick: (hit: MapHit) => picked.push(hit) });
    type(tree, 'zzzz');
    act(() => { tree.root.findByType(TextInput).props.onSubmitEditing(); });
    assert.deepEqual(picked, []);
  });
});

describe('what it says when it has nothing', () => {
  test('IT NEVER SHOWS AN EMPTY PANEL; IT SAYS WHAT WAS NOT FOUND', () => {
    const tree = mount();
    type(tree, 'helipad');
    assert.equal(items(tree).length, 0);
    assert.match(texts(tree), /helipad/, 'the word that found nothing has to be in the answer');
  });

  test('AND SAYS THAT STREET ADDRESSES ARE NOT LOOKED UP', () => {
    /*
      The app has no geocoder (see `search.ts`). "No results" and "we cannot
      look up addresses" are two different answers, and this is the exact
      moment somebody would take the first for the second.
    */
    const tree = mount();
    type(tree, 'helipad');
    assert.match(texts(tree), /ที่อยู่ตามถนน|street addresses are not looked up/i);
  });
});

describe('a coordinate', () => {
  test('is offered as one suggestion, and picking it reports the point', () => {
    const picked: MapHit[] = [];
    const tree = mount({ onPick: (hit: MapHit) => picked.push(hit) });
    type(tree, '13.149, 100.818');
    assert.equal(items(tree).length, 1);
    act(() => { items(tree)[0]!.props.onPress(); });
    assert.equal(picked[0]?.kind, 'point');
    assert.deepEqual([picked[0]!.lat, picked[0]!.lng], [13.149, 100.818]);
  });

  test('PASTED IN GEOJSON ORDER, THE ROW SAYS IT WAS READ THAT WAY', () => {
    const tree = mount();
    type(tree, '100.818, 13.149');
    assert.match(
      String(items(tree)[0]!.props.accessibilityLabel),
      /ลองจิจูดขึ้นก่อน|longitude first/i,
      'reordering somebody\u2019s numbers in silence is the one thing this must not do',
    );
  });
});

describe('what was searched for before', () => {
  test('an empty box offers the history', () => {
    const tree = mount({ history: ['pier', 'tham phang'] });
    act(() => { tree.root.findByType(TextInput).props.onFocus(); });
    assert.deepEqual(items(tree).map((i) => String(i.props.accessibilityLabel)), ['pier', 'tham phang']);
  });

  test('pressing one runs it again rather than only filling the box', () => {
    const tree = mount({ history: ['tham'] });
    act(() => { tree.root.findByType(TextInput).props.onFocus(); });
    act(() => { items(tree)[0]!.props.onPress(); });
    assert.equal(tree.root.findByType(TextInput).props.value, 'tham');
    assert.match(String(items(tree)[0]!.props.accessibilityLabel), /Tham Phang|หาดถ้ำพัง/, 'its results are what it is for');
  });

  test('it can be cleared, and with no history there is no panel to clear', () => {
    let cleared = 0;
    const tree = mount({ history: ['pier'], onClearHistory: () => { cleared += 1; } });
    act(() => { tree.root.findByType(TextInput).props.onFocus(); });
    act(() => {
      tree.root.findAllByType(Pressable)
        .find((p) => /ล้างประวัติ|Clear recent/.test(String(p.props.accessibilityLabel)))!.props.onPress();
    });
    assert.equal(cleared, 1);

    const empty = mount({ history: [] });
    act(() => { empty.root.findByType(TextInput).props.onFocus(); });
    assert.equal(items(empty).length, 0);
  });
});
