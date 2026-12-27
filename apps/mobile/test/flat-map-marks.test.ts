/**
 * The 2D photograph stands on the ground everything the 3D island map does.
 *
 * It did not: switching Ko Sichang from "Map 3D" to "Map 2D" kept the places
 * and the shops and lost every quest and both piers, because the flat map was
 * only ever handed those two. Both maps now build their marks in
 * `map-marks.ts`, and these tests fail if either map stops using it or the
 * flat map stops being handed what to draw.
 *
 * Read from the source, like `flat-map-layout.test.ts` and for the same
 * reason: both components import `maplibre-gl`, which wants a browser.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tagsToKeep } from '../src/components/map-marks.ts';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const flat = read('../src/components/FlatSatelliteMap.tsx');
const island = read('../src/components/TerrainMap.tsx');
const samui = read('../src/components/SamuiMap.tsx');

/** The props `SamuiMap` hands the flat map, from its JSX. */
const handed = samui.slice(samui.indexOf('<FlatSatelliteMap'), samui.indexOf('/>', samui.indexOf('<FlatSatelliteMap')));

describe('the 2D map draws what the 3D map draws', () => {
  test('it is handed the quests, their progress, the stops and a fair\'s lots', () => {
    for (const prop of ['quests', 'progress', 'onOpenQuest', 'stops', 'fairLots', 'fairFocus', 'highlightedPlaceIds', 'storied']) {
      assert.match(handed, new RegExp(`\\b${prop}=\\{props\\.${prop}\\}`), `SamuiMap does not hand the flat map ${prop}`);
    }
  });

  test('both maps build every ground mark from the one shared file', () => {
    for (const [name, text] of [['the 2D map', flat], ['the 3D map', island]] as const) {
      for (const builder of ['questMarkEl', 'stopMarkEl', 'pierMarkEl', 'trapMarkEl', 'lotMarkEl']) {
        assert.match(text, new RegExp(`${builder}\\(`), `${name} no longer builds its marks with ${builder}`);
      }
      assert.match(text, /MAP_MARKS_CSS/, `${name} draws the marks without their look`);
    }
  });

  test('a place with a story and a concierge pick keep their rings, as on the island map', () => {
    // A merge once dropped all three lines, and nothing failed: the pins still drew, only plain.
    for (const ring of ['cg-storied', 'cg-recommended']) {
      assert.match(flat, new RegExp(`\\.cg-flat-pin\\.${ring}\\{`), `${ring} has no look`);
    }
    assert.match(flat, /highlightedPlaceIds\?\.has\(place\.id\) \? ' cg-recommended' : props\.storied\?\.has\(place\.id\) \? ' cg-storied'/);
    assert.match(flat, /`cg-flat-pin\$\{ring\}`/);
  });

  test('the picture in a pin is as easy to see as on the island map', () => {
    // The icon files are four fifths empty edge. Drawn at 18 px, the picture came out as a dot of 4.
    const px = (css: string, rule: string) => Number(css.match(new RegExp(`\\.${rule}\\{[^}]*?width:(\\d+)px`))?.[1]);
    const share = px(flat, 'cg-flat-pin img') / px(flat, 'cg-flat-pin');
    const onTheIsland = px(island, 'cg-place-pin-core img') / px(island, 'cg-place-pin-core');
    assert.ok(Math.abs(share - onTheIsland) < 0.1, `the 2D pin draws its picture at ${share.toFixed(2)} of the disc, the island map at ${onTheIsland.toFixed(2)}`);
    // Bigger than its disc now, so its empty edge must not take a tap meant for the pin beside it.
    assert.match(flat, /\.cg-flat-pin img\{[^}]*max-width:none[^}]*pointer-events:none/);
  });

  test('the piers come from the area, as on the island map', () => {
    assert.match(flat, /piersIn\(props\.area\.key\)/);
  });

  test('a quest X still hangs beside the place it is at, fanned like the island map\'s', () => {
    assert.match(flat, /questOffsets\(quests\)/);
    assert.match(flat, /anchor: 'top', offset: fan\.get\(quest\.id\) \?\? QUEST_MARK_OFFSET/);
  });

  test('the marks are redrawn when the quests or their progress change, without rebuilding the map', () => {
    const deps = flat.slice(flat.indexOf('if (m && ready.current) { drawPins(m, markers, latest.current); thinQuestTags(m); }'));
    for (const prop of ['props.quests', 'props.progress', 'props.stops', 'props.fairLots']) {
      assert.ok(deps.slice(0, 400).includes(prop), `the pins are not redrawn when ${prop} changes`);
    }
  });
});

describe('quest tags that would print over each other', () => {
  const frame = { left: 0, top: 0, right: 375, bottom: 600 };
  const tag = (left: number, top: number) => ({ left, top, right: left + 80, bottom: top + 16 });

  test('the first, best-paying tag keeps its words and the one on top of it loses them', () => {
    assert.deepEqual(tagsToKeep([tag(100, 100), tag(140, 104)], frame), [true, false]);
  });

  test('tags apart from each other all stay', () => {
    assert.deepEqual(tagsToKeep([tag(10, 100), tag(200, 100), tag(10, 300)], frame), [true, true, true]);
  });

  test('a tag that lost does not block the next one', () => {
    // b loses to a; c overlaps only b, so it stays.
    assert.deepEqual(tagsToKeep([tag(100, 100), tag(150, 100), tag(215, 100)], frame), [true, false, true]);
  });

  test('a tag hanging off the frame is dropped rather than half-shown', () => {
    assert.deepEqual(tagsToKeep([tag(330, 100)], frame), [false]);
  });

  test('the 2D map thins them when the camera stops, best-paying first', () => {
    assert.match(flat, /m\.on\('moveend', onMoveEnd\)/);
    // A redraw brings every tag back, so each one is followed by a thinning.
    const draws = flat.match(/ drawPins\(m, markers, latest\.current\);\s*(thinQuestTags\(m\);)?/g) ?? [];
    assert.ok(draws.length >= 5, `only ${draws.length} redraws found`);
    assert.deepEqual(draws.filter((d) => !d.includes('thinQuestTags')), [], 'a redraw leaves the tags printed over each other');
    assert.match(flat, /sort\(\(a, b\) => b\.pays - a\.pays\)/);
  });
});
