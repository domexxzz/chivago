/**
 * PINS DRAWN AS ONE, AND THE BASEMAPS UNDER THEM.
 *
 * `FlatSatelliteMap` itself cannot be mounted here: it needs a DOM and a
 * WebGL context and node has neither. So this file tests the two things that
 * were deliberately written OUTSIDE it for exactly that reason - the data a
 * clustering source is given, and the style a basemap resolves to - plus the
 * control stack, which is ordinary React.
 *
 * The test that matters most is the last one in the first group: a NaN
 * coordinate must never reach MapLibre, because MapLibre answers one with a
 * blank map and no error at all.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  CLUSTER, CLUSTER_MAX_ZOOM, CLUSTER_MIN_POINTS, CLUSTER_RADIUS_PX,
  type ClusterPoint, clusterLabel, clusterRadius, clusterSourceData, fillClusterSource,
} from '../src/components/marker-clusters.ts';
import { type FlatBasemap, flatBasemapStyle } from '../src/components/terrain-style.ts';
import { restingLauncherPoint } from '../src/components/launcher-position.ts';
import { buttonsThatFit, ExpandMapButton, LAYERS_MENU, MapControls, MASCOT_CLEAR_PX } from '../src/screens/map/map-controls.tsx';

const at = (id: string, lat: number, lng: number): ClusterPoint => ({ id, kind: 'place', lat, lng });

describe('what the clustering source is given', () => {
  test('THE SAME PINS ARE NOT GIVEN TWICE, or the map redraws itself for ever', () => {
    /*
      The source says it settled, the map draws its pins, and drawing them
      fills the source. Filled every time, that ran about 200 times a second
      on a map nobody was touching.
    */
    let filled = 0;
    const source = { setData: () => { filled += 1; } };
    fillClusterSource(source, [at('pier', 13.15, 100.81)]);
    fillClusterSource(source, [at('pier', 13.15, 100.81)]);
    assert.equal(filled, 1);

    fillClusterSource(source, [at('pier', 13.16, 100.81)]);
    assert.equal(filled, 2, 'a pin that moved is new data');
    fillClusterSource(source, []);
    assert.equal(filled, 3, 'and so is a filter that took them all away');

    // Another basemap is another style, and its source starts out empty.
    const next = { setData: () => { filled += 1; } };
    fillClusterSource(next, []);
    assert.equal(filled, 4);
  });

  test('a point becomes a GeoJSON feature in lng,lat order', () => {
    const data = clusterSourceData([at('pier', 13.15, 100.81)]);
    assert.equal(data.type, 'FeatureCollection');
    assert.deepEqual(data.features[0]!.geometry.coordinates, [100.81, 13.15]);
  });

  test("the app's own id travels in the properties, not as the feature id", () => {
    /*
      `querySourceFeatures` hands back tile features whose numeric ids the
      tiler assigned. The string id is the only thing that can be matched
      back to a place or a shop, so it has to be a property.
    */
    const data = clusterSourceData([at('tham-phang', 13.15, 100.81)]);
    assert.equal(data.features[0]!.properties.cgId, 'tham-phang');
    assert.equal(data.features[0]!.properties.cgKind, 'place');
  });

  test('A COORDINATE THAT IS NOT A NUMBER NEVER REACHES THE MAP', () => {
    // MapLibre answers a NaN coordinate with a blank map and no error.
    const data = clusterSourceData([
      at('ok', 13.15, 100.81),
      at('nan', Number.NaN, 100.81),
      at('inf', 13.15, Number.POSITIVE_INFINITY),
      { id: 'undef', kind: 'shop', lat: undefined as unknown as number, lng: 100.8 },
    ]);
    assert.deepEqual(data.features.map((f) => f.properties.cgId), ['ok']);
  });
});

describe('how a group is drawn and described', () => {
  test('the disc grows in steps, and only up to a point', () => {
    assert.equal(clusterRadius(3), 18);
    assert.equal(clusterRadius(12), 22);
    assert.equal(clusterRadius(400), 26, 'a group of 400 is not twenty times the disc of a group of 20');
  });

  test('IT SAYS HOW MANY AND THAT PRESSING IT OPENS THEM', () => {
    // A screen reader user needs both facts a sighted one reads off the disc.
    const said = clusterLabel(9, (v) => v.en);
    assert.match(said, /\b9\b/);
    assert.match(said, /open/i, 'a count alone does not say it can be pressed');
    assert.match(clusterLabel(9, (v) => v.th), /กด/, 'and the same in Thai');
  });

  test('TWO OVERLAPPING PINS ARE NOT A GROUP', () => {
    /*
      `crowdOffsets` already nudges a pair apart by half a pin. Replacing two
      recognisable category markers with an anonymous disc reading "2" takes
      information away.
    */
    assert.equal(CLUSTER_MIN_POINTS, 3);
  });

  test('grouping stops at the zoom where a street is legible', () => {
    assert.equal(CLUSTER_MAX_ZOOM, 16);
    assert.equal(CLUSTER_RADIUS_PX, 44, 'the radius is a finger, not a guess');
  });

  test('the source and its ids are namespaced, so no style can collide with them', () => {
    for (const id of Object.values(CLUSTER)) assert.match(id, /^cg-/);
  });
});

describe('the four basemaps', () => {
  const style = (basemap: FlatBasemap) => flatBasemapStyle(basemap, 12);
  const ids = (basemap: FlatBasemap) => style(basemap).layers.map((l) => l.id);

  test('hybrid is the photograph with the roads and the names on it', () => {
    const on = ids('hybrid');
    assert.ok(on.includes('satellite'), 'the photograph');
    assert.ok(on.includes('roads'), 'the roads');
    assert.ok(on.includes('place-labels'), 'the names');
  });

  test('SATELLITE DRAWS NOTHING OVER THE PHOTOGRAPH', () => {
    const on = ids('satellite');
    assert.ok(on.includes('satellite'));
    for (const drawn of ['roads', 'lanes', 'paths', 'place-labels']) {
      assert.ok(!on.includes(drawn), `${drawn} is still drawn over the imagery`);
    }
  });

  test('the road map has no imagery at all, and does not fetch any', () => {
    const standard = style('standard');
    assert.ok(!ids('standard').includes('satellite'));
    assert.ok(!('satellite' in standard.sources), 'an unused source is still a tile download');
    assert.ok(ids('standard').includes('roads'), 'it is still a road map');
  });

  test('TERRAIN SHADES THE ISLAND; THE OTHER DRAWN MAP DOES NOT', () => {
    assert.ok(ids('terrain').includes('hillshade'), 'terrain without the shading is just the road map');
    assert.ok(!ids('standard').includes('hillshade'));
  });

  test('NO FLAT BASEMAP CARRIES A 3D MESH OR A SKY', () => {
    /*
      A terrain mesh is not rendered without a pitch, and a source that is
      never drawn is still tiles over somebody's data. The tilted map is its
      own choice in the style menu; this is not a second one.
    */
    for (const basemap of ['hybrid', 'satellite', 'standard', 'terrain'] as const) {
      const s = style(basemap);
      assert.equal(s.terrain, undefined, basemap);
      assert.ok(!s.layers.some((l) => l.type === 'sky'), `${basemap} has a sky`);
      assert.ok(!s.layers.some((l) => l.type === 'fill-extrusion'), `${basemap} has extruded buildings`);
      assert.ok(!('deep' in s.sources), `${basemap} still downloads the sea floor`);
    }
  });

  test('every basemap still credits whoever the tiles came from', () => {
    for (const basemap of ['hybrid', 'satellite'] as const) {
      const credit = (style(basemap).sources.satellite as { attribution?: string }).attribution ?? '';
      assert.match(credit, /Esri/, basemap);
      assert.match(credit, /OpenStreetMap/, basemap);
    }
  });
});

describe('the control stack', () => {
  const noop = () => {};
  const base = {
    basemap: 'hybrid' as FlatBasemap, onBasemap: noop, onZoomIn: noop, onZoomOut: noop,
    onRecentre: noop, bottom: 0,
  };
  const mount = (over: Partial<typeof base> & { onHere?: () => void; gap?: number; wide?: boolean; behindSearch?: boolean } = {}) => {
    let tree!: ReactTestRenderer;
    act(() => { tree = create(h(MapControls, { ...base, ...over })); });
    return tree;
  };
  const labels = (tree: ReactTestRenderer) => tree.root.findAllByType(Pressable)
    .map((p) => String(p.props.accessibilityLabel));
  const press = (tree: ReactTestRenderer, label: RegExp) => {
    act(() => { tree.root.findAllByType(Pressable).find((p) => label.test(String(p.props.accessibilityLabel)))!.props.onPress(); });
  };

  test('THE LAYERS MENU OPENS BESIDE THE BUTTONS, so its first row is not off the top of a phone', () => {
    const tree = mount();
    press(tree, /^(ชั้นแผนที่|Map layers)/);
    const menu = tree.root.findAll((n) => n.props.accessibilityRole === 'menu')[0]!;
    const style = StyleSheet.flatten(menu.props.style as never) as Record<string, unknown>;
    assert.equal(style.position, 'absolute', 'in the column with the buttons it is pushed up past the screen');
    assert.equal(style.bottom, LAYERS_MENU.bottom);
    // 12 from the edge, then the menu: it has to fit the narrowest phone.
    assert.ok(12 + LAYERS_MENU.right + LAYERS_MENU.width <= 320);
  });

  test('A STACK WITH NO ROOM GIVES BUTTONS UP, rather than climbing over the bar', () => {
    const all = ['layers', 'here', 'route', 'north', 'zoom'] as const;
    for (let gap = 0; gap <= 500; gap += 1) {
      const kept = buttonsThatFit(gap, all);
      const tall = kept.reduce((sum, b) => sum + (b === 'zoom' ? 88 : 44), 0);
      if (kept.length > 0) assert.ok(tall + MASCOT_CLEAR_PX + 24 <= gap, `${gap}px of map cannot hold ${kept.join(', ')}`);
    }
    assert.deepEqual(buttonsThatFit(500, all), [...all]);
    assert.deepEqual(buttonsThatFit(260, all), ['layers', 'here', 'route'], 'zoom goes first, a phone pinches');
    assert.deepEqual(buttonsThatFit(100, all), []);
  });

  test('a card open on a short phone leaves the layers button and drops zoom', () => {
    const said = labels(mount({ gap: 180 })).join(' | ');
    assert.match(said, /ชั้นแผนที่|Map layers/);
    assert.doesNotMatch(said, /Zoom in|Zoom out|ย่อแผนที่/);
  });

  test('ON A WIDE SCREEN the whole stack, and its menu, stands above the resting Chivar Bot', () => {
    const tree = mount({ wide: true, bottom: 0 });
    const flat = (style: unknown) => StyleSheet.flatten(style as never) as Record<string, number>;
    const stack = tree.root.findAll((n) => n.props.pointerEvents === 'box-none')[0]!;
    for (const [w, tall] of [[1000, 700], [1280, 800], [1920, 1080]] as const) {
      const bot = restingLauncherPoint(w, tall, { wide: true });
      assert.ok(tall - flat(stack.props.style).bottom! < bot.y, `the bot at ${bot.y} stands on the last button at ${w}x${tall}`);
    }
    press(tree, /^(ชั้นแผนที่|Map layers)/);
    const menu = tree.root.findAll((n) => n.props.accessibilityRole === 'menu')[0]!;
    assert.equal(flat(menu.props.style).bottom, 0);
  });

  test('THE FULL-SCREEN BUTTON STAYS IN THE BAR, where the stack cannot cover it', () => {
    let tree!: ReactTestRenderer;
    act(() => { tree = create(h(ExpandMapButton, { onPress: noop })); });
    const style = StyleSheet.flatten(tree.root.findByType(Pressable).props.style as never) as Record<string, unknown>;
    assert.notEqual(style.position, 'absolute');
  });

  test('zoom, compass and layers are in one stack', () => {
    const said = labels(mount()).join(' | ');
    assert.match(said, /ขยายแผนที่|Zoom in/);
    assert.match(said, /ย่อแผนที่|Zoom out/);
    assert.match(said, /ทิศเหนือ|Back to north/);
    assert.match(said, /ชั้นแผนที่|Map layers/);
  });

  test('an open search is not covered by the stack, and the stack\'s own menu still comes out on top', () => {
    const order = (tree: ReturnType<typeof mount>) =>
      (StyleSheet.flatten(tree.root.findAll((n) => n.props.pointerEvents === 'box-none')[0]!.props.style as never) as { zIndex: number }).zIndex;
    assert.ok(order(mount()) > 0);
    const searching = mount({ behindSearch: true });
    assert.equal(order(searching), 0, 'the buttons stand on the third result and cut it short');
    press(searching, /^(ชั้นแผนที่|Map layers)/);
    assert.ok(order(searching) > 0);
  });

  test('MY LOCATION IS NOT OFFERED WITHOUT A FIX TO GO TO', () => {
    // A button that does nothing is worse than no button.
    assert.doesNotMatch(labels(mount()).join(' | '), /ตำแหน่งของฉัน|My location/);
    assert.match(labels(mount({ onHere: noop })).join(' | '), /ตำแหน่งของฉัน|My location/);
  });

  test('the layers button names the basemap that is on', () => {
    assert.match(labels(mount()).join(' | '), /ดาวเทียม \+ ถนน|Satellite \+ roads/);
    assert.match(labels(mount({ basemap: 'terrain' })).join(' | '), /ภูมิประเทศ|Terrain/);
  });

  test('CHOOSING A BASEMAP REPORTS IT AND SHUTS THE MENU', () => {
    const chosen: FlatBasemap[] = [];
    const tree = mount({ onBasemap: (b: FlatBasemap) => chosen.push(b) });
    press(tree, /ชั้นแผนที่|Map layers/);
    assert.equal(tree.root.findAll((n) => n.props.accessibilityRole === 'menuitem').length > 0, true);
    press(tree, /แผนที่ถนน|Road map/);
    assert.deepEqual(chosen, ['standard']);
    assert.equal(tree.root.findAll((n) => n.props.accessibilityRole === 'menuitem').length, 0);
  });

  test('EACH BASEMAP SAYS WHAT IT IS FOR, NOT JUST WHAT IT IS CALLED', () => {
    const tree = mount();
    press(tree, /ชั้นแผนที่|Map layers/);
    const said = labels(tree).join(' | ');
    assert.match(said, /สัญญาณอ่อน|thin signal/i, 'the road map has a reason to exist');
    assert.match(said, /ชัน|steep/i, 'and so does terrain');
  });

  test('NOTHING OFFERS STREET VIEW', () => {
    // Nobody has photographed Ko Sichang's streets from them, and there is
    // no provider this project can reach that has.
    const tree = mount({ onHere: noop });
    press(tree, /ชั้นแผนที่|Map layers/);
    assert.doesNotMatch(labels(tree).join(' | '), /street view/i);
  });
});
