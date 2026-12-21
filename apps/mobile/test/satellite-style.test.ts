/**
 * The flat satellite map's style.
 *
 * What this holds is the difference between a PICTURE of the island and a
 * MAP of it. Esri's imagery alone is a photograph: beautiful, truthful, and
 * useless for deciding which of those lines you are allowed to ride down.
 * The roads and the names drawn over it are what make it a map, and they are
 * the thing most easily lost - a style refactor that drops a layer leaves a
 * screen that still looks right and can no longer be navigated by.
 *
 * It also holds the two promises that are not ours to break: the credit on
 * the imagery, and no key on any URL.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  SATELLITE_IMAGERY, chivagoStyle, satelliteStyle,
} from '../src/components/terrain-style.ts';

type AnyLayer = { id: string; type: string; source?: string; paint?: Record<string, unknown> };
const layers = (hour = 12) => satelliteStyle(hour).layers as unknown as AnyLayer[];
const ids = (hour = 12) => layers(hour).map((l) => l.id);

describe('the photograph underneath', () => {
  test('is Esri World Imagery, and it is the bottom of the map', () => {
    const drawn = ids();
    const sat = drawn.indexOf('satellite');
    assert.ok(sat >= 0, 'there is no imagery layer at all');
    /*
      Everything that is not the backdrop is drawn OVER it. A road under the
      photograph is a road nobody can see, which is the one failure that
      still looks fine in a screenshot.
    */
    for (const [index, id] of drawn.entries()) {
      if (id === 'satellite' || id === 'land') continue;
      assert.ok(index > sat, `${id} is drawn under the imagery`);
    }
  });

  test('the tiles come from the provider the credit names', () => {
    const source = satelliteStyle().sources.satellite as { tiles: string[]; attribution: string };
    assert.match(source.tiles[0]!, /arcgisonline\.com/);
    assert.match(source.attribution, /Esri/, 'imagery credited to whoever took it');
    assert.match(source.attribution, /OpenStreetMap/, 'and the road data to whoever surveyed it');
    assert.equal(source.tiles[0], SATELLITE_IMAGERY.tiles, 'one definition of where pictures come from');
  });

  test('ATTRIBUTION IS NOT OPTIONAL, and it rides on the source', () => {
    /*
      Esri's terms and the ODbL both require the credit to be shown. Putting
      it on the SOURCE rather than in a caption somewhere is what makes it
      impossible to swap the provider and keep the old credit: the two
      strings travel together in `SATELLITE_IMAGERY`.
    */
    const source = satelliteStyle().sources.satellite as { attribution?: string };
    assert.ok(source.attribution && source.attribution.length > 10, 'the source carries no credit');
  });

  test('it asks for no tile the provider does not have', () => {
    const source = satelliteStyle().sources.satellite as { maxzoom: number };
    assert.equal(source.maxzoom, SATELLITE_IMAGERY.maxzoom);
    assert.ok(source.maxzoom <= 19, 'past 19 Esri has nothing and MapLibre would stretch the last tile');
  });

  test('free, and stays free: no key or token on any source', () => {
    const urls = Object.values(satelliteStyle().sources).flatMap((s) => {
      const src = s as { url?: string; tiles?: string[] };
      return [src.url, ...(src.tiles ?? [])].filter((u): u is string => !!u);
    });
    assert.ok(urls.length >= 2);
    for (const url of urls) assert.doesNotMatch(url, /key=|token=|access_token|apikey/i, url);
  });
});

describe('what makes it a map and not a picture', () => {
  test('THE ROADS AND THE NAMES SURVIVE', () => {
    const drawn = ids();
    for (const needed of ['roads', 'roads-edge', 'lanes', 'paths', 'place-labels']) {
      assert.ok(drawn.includes(needed), `${needed} is gone, so the imagery is just a photograph`);
    }
  });

  test('the ferry is kept, because open water hides its own route', () => {
    assert.ok(ids().includes('ferry'), 'a crossing is invisible in imagery; the line is the only sign of it');
  });

  test('the road layers are the island\'s own, not a second set to maintain', () => {
    /*
      Same ids, same source, same filters - `satelliteStyle` selects from the
      style `chivagoStyle` builds rather than redefining roads. A fix to what
      counts as a road therefore reaches both maps, which is the only reason
      the two can be trusted to show the same island.
    */
    const island = chivagoStyle(12).layers as unknown as AnyLayer[];
    for (const flat of layers()) {
      if (flat.id === 'satellite' || flat.id === 'land') continue;
      const same = island.find((l) => l.id === flat.id);
      assert.ok(same, `${flat.id} exists only on the flat map`);
      assert.equal(flat.type, same.type, flat.id);
      assert.equal(flat.source, same.source, flat.id);
    }
  });

  test('place-labels keeps its id, because turn-by-turn inserts beneath it', () => {
    /*
      `navigation-layers.ts` sets NAV_BEFORE = 'place-labels' and every route
      layer is added before it. Rename this layer and a route followed on the
      flat map silently stops drawing - no error, no crash, just no line.
    */
    assert.ok(ids().includes('place-labels'));
  });
});

describe('what a photograph already shows, the style does not draw again', () => {
  test('no painted ground, sea or hillshade over real imagery', () => {
    const drawn = ids();
    for (const painted of ['relief', 'hillshade', 'wood', 'grass', 'beach', 'sea', 'sea-depth', 'surf', 'wetland']) {
      assert.ok(!drawn.includes(painted), `${painted} is a drawing of ground laid over a photograph of it`);
    }
  });

  test('NO ELEVATION IS FETCHED FOR A MAP THAT CANNOT TILT', () => {
    /*
      The terrain tiles are a real download over somebody's phone data. With
      no pitch there is no mesh to render and no second sun to shade with, so
      asking for them would be paying for nothing.
    */
    const sources = Object.keys(satelliteStyle().sources);
    assert.deepEqual(sources.sort(), ['osm', 'satellite']);
    assert.equal((satelliteStyle() as { terrain?: unknown }).terrain, undefined, 'no terrain mesh');
    assert.equal((satelliteStyle() as { sky?: unknown }).sky, undefined, 'a flat map has no horizon to put a sky on');
  });

  test('there is something under the imagery for the second before it lands', () => {
    const first = layers()[0]!;
    assert.equal(first.type, 'background', 'a white flash between tiles reads as a broken map');
  });
});

describe('legible over anything the camera flew over', () => {
  test('roads are opaque over imagery, where the island map could afford not to be', () => {
    /*
      The island's roads are tuned for pale sand, where a half-opacity line
      still reads. Imagery is dark forest in one place and bright sand in the
      next; a road at half opacity disappears into the trees.
    */
    const by = (id: string) => layers().find((l) => l.id === id)!;
    for (const id of ['roads', 'roads-edge', 'lanes-edge']) {
      assert.equal(by(id).paint?.['line-opacity'], 1, `${id} must carry its own contrast`);
    }
  });

  test('and the widths are left alone, because the roads did not change', () => {
    const island = chivagoStyle(12).layers as unknown as AnyLayer[];
    for (const id of ['roads', 'lanes', 'paths']) {
      assert.deepEqual(
        layers().find((l) => l.id === id)?.paint?.['line-width'],
        island.find((l) => l.id === id)?.paint?.['line-width'],
        `${id} changed width with the backdrop, which tells the eye something untrue`,
      );
    }
  });

  test('the names are still lit by the island clock', () => {
    const label = (hour: number) => layers(hour).find((l) => l.id === 'place-labels')!.paint?.['text-color'];
    assert.notEqual(label(1), label(13), 'a night map and a noon map label differently');
  });
});

describe('the licence question the code cannot answer', () => {
  test('IT IS WRITTEN DOWN WHERE THE PROVIDER IS CHOSEN', () => {
    /*
      Esri's World Imagery is free to use with attribution; that is not the
      same as free to use commercially at volume, and there is no published
      rate limit to design against. A tourism app selling bookings over this
      imagery is a different question from a demo, and it is a licensing
      decision rather than an engineering one - so the most the code can do
      is refuse to let it be forgotten.
    */
    const source = readFileSync(
      fileURLToPath(new URL('../src/components/terrain-style.ts', import.meta.url)), 'utf8',
    );
    const where = source.slice(source.indexOf('SATELLITE_IMAGERY') - 1600, source.indexOf('SATELLITE_IMAGERY'));
    assert.match(where, /terms|licen[cs]/i, 'the provider is chosen with no note about its terms');
  });
});
