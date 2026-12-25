/**
 * The map an operator puts a pin on is a plan, not a view.
 *
 * The hero map looks at the island from 72 degrees, turned 18 off north, and
 * goes on turning until it is touched. That is right for a traveller deciding
 * where to go and wrong for somebody marking their own shop: tilted, the
 * ground under the cursor is not the ground the click lands on; turned, north
 * is not up; drifting, the target moves while they aim.
 *
 * `cameraLimits` is the whole decision, pulled out of the MapLibre effect so
 * it can be asked rather than read. The source checks below cover the two
 * parts that cannot leave that effect - the pose it settles at, and the
 * gesture MapLibre refuses to separate.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { cameraLimits, HERO, MAX_PITCH } from '../src/components/terrain-style.ts';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
/* Prose about a rule is not the rule. Comments come off before a check. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');

describe('what the camera may do', () => {
  test('a map taking a pin is flat and north-up', () => {
    const picking = cameraLimits({ interactive: true, plan: true });
    assert.equal(picking.maxPitch, 0, 'the pin map can still be tilted');
    assert.equal(picking.bearing, 0, 'the pin map does not start north-up');
  });

  test('a map taking a pin cannot be tilted or turned by hand either', () => {
    const picking = cameraLimits({ interactive: true, plan: true });
    assert.equal(picking.dragRotate, false);
    assert.equal(picking.touchPitch, false);
  });

  test('the ordinary map keeps the hero pose, which is the point of it', () => {
    const hero = cameraLimits({ interactive: true, plan: false });
    assert.equal(hero.maxPitch, MAX_PITCH);
    assert.equal(hero.bearing, HERO.bearing);
    assert.equal(hero.dragRotate, true);
    assert.equal(hero.touchPitch, true);
    assert.notEqual(HERO.bearing, 0, 'the hero is meant to be off north - this test proves nothing if it is not');
  });

  test('a map nobody may move is not thereby a plan', () => {
    /*
      `interactive: false` is a thumbnail. It is still a VIEW of the island,
      drawn at the hero's angle, and flattening it would quietly change every
      small map in the app.
    */
    const thumb = cameraLimits({ interactive: false, plan: false });
    assert.equal(thumb.maxPitch, MAX_PITCH);
    assert.equal(thumb.bearing, HERO.bearing);
    assert.equal(thumb.dragRotate, false, 'a thumbnail is not dragged');
  });
});

describe('what the map effect does with it', () => {
  const terrain = code(read('../src/components/TerrainMap.tsx'));

  test('picking is what makes it a plan', () => {
    assert.match(terrain, /const plan = Boolean\(onPickCoordinate\)/);
    assert.match(terrain, /cameraLimits\(\{ interactive, plan \}\)/);
  });

  test('the drift and the intro are off while a pin is being placed', () => {
    /*
      `still` already meant "play nothing" for reduced motion and for a
      thumbnail. The plan joins it rather than growing a second flag, so a
      future animation that checks `still` is covered without being told.
    */
    assert.match(terrain, /const still = prefersReducedMotion\(\) \|\| !interactive \|\| plan;/);
  });

  test('it settles flat, so a refit does not tilt it back', () => {
    assert.match(terrain, /let settled: Pose = plan[\s\S]{0,200}pitch: 0, bearing: 0/);
  });

  test('pinch still zooms, but no longer spins', () => {
    /*
      MapLibre puts zoom and rotate in one touch handler, so the rotate half
      is switched off by name. Disabling the handler itself would take the
      zoom with it, and a pin map that cannot be zoomed in on is worse than
      one that can be turned.
    */
    assert.match(terrain, /if \(plan\) m\.touchZoomRotate\?\.disableRotation\?\.\(\);/);
    assert.match(terrain, /touchZoomRotate: interactive,/);
  });
});

describe('the photograph, which is what an operator actually points at', () => {
  const flat = code(read('../src/components/FlatSatelliteMap.tsx'));
  const chooser = code(read('../src/components/SamuiMap.tsx'));

  test('the satellite map takes the pin', () => {
    assert.match(flat, /const picking = Boolean\(latest\.current\.onPickCoordinate\)/);
    assert.match(flat, /latest\.current\.onPickCoordinate\?\.\(point\)/);
  });

  test('taps on the zoom buttons and the credit are not ground', () => {
    /*
      Without this, pressing (+) to look closer at the roof ALSO moves the
      pin to whatever sits under the button - the one fault that makes a
      picker feel broken rather than imprecise.
    */
    assert.match(flat, /closest\('\.maplibregl-ctrl, \.maplibregl-marker, \.maplibregl-popup'\)\) return;/);
  });

  test('it still allows rotation normally, and not while taking a pin', () => {
    /*
      Turning the sheet to face the way you walk is right when you are
      reading it and wrong when you are aiming at it. Both halves are
      checked: a `dragRotate: false` that forgot the reading case would be
      just as wrong, and would pass a one-sided test.
    */
    assert.match(flat, /dragRotate: !picking,/);
    assert.doesNotMatch(flat, /dragRotate: (true|false),/);
  });

  test('one pin, moved - not a trail of every place they nearly chose', () => {
    assert.match(flat, /pin\.setLngLat\(\[point\.lng, point\.lat\]\); return;/);
  });

  test('re-opening the picker keeps the pin that was already placed', () => {
    assert.match(flat, /const already = latest\.current\.selectedCoordinate;\s*if \(already\) standAt\(already\);/);
  });

  test('the map chooser hands the pin to it', () => {
    assert.match(chooser, /onPickCoordinate=\{props\.onPickCoordinate\}/);
    assert.match(chooser, /selectedCoordinate=\{props\.selectedCoordinate \?\? null\}/);
  });
});

describe('who asks for one', () => {
  const shop = code(read('../src/screens/ShopManageScreen.tsx'));

  test('the shop desk is the screen that takes a pin', () => {
    assert.match(shop, /onPickCoordinate=\{setPickedCoordinates\}/);
  });

  test('it asks for the photograph by name, not whichever map resolves', () => {
    /*
      `satellite2D` is checked before every platform branch in SamuiMap, so
      asking for it is what makes the picker the imagery rather than the
      drawing. Off the web it falls through to the flat SVG island, which is
      already top-down - hence the TerrainMap rules above still matter.
    */
    assert.match(shop, /satellite2D\s*$/m);
  });

  test('the pin it hands back is the one it writes into the form', () => {
    assert.match(shop, /setLat\(pickedCoordinates\.lat\.toFixed\(6\)\)/);
    assert.match(shop, /setLng\(pickedCoordinates\.lng\.toFixed\(6\)\)/);
  });
});
