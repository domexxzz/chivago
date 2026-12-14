/**
 * The first view holds every place.
 *
 * Samui's island view is zoomed so the island crosses the frame, which on a
 * 390px phone left Thong Krut off the left edge and Chaweng and Fisherman's
 * Village under the zoom and locate buttons. The fit keeps the island's view
 * whenever every pin already lands in the clear part of the map, and moves
 * it the least it can when one does not.
 *
 * A flat stand-in camera is enough to hold the arithmetic: x and y move with
 * the centre and double with each zoom level, which is what MapLibre does
 * near the middle of the frame.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { PIN_BOX, fitPoseToPlaces, pinBoxes, type FitCamera, type ScreenBox } from './camera-fit.ts';
import type { Pose } from './terrain-style.ts';

const W = 390;
const H = 743;
/** Pixels per degree at zoom 0. */
const K = 2;

function flatCamera(): FitCamera & { pose: () => Pose } {
  let pose: Pose = { zoom: 10, pitch: 72, bearing: -18, center: [100, 9.5] };
  const scale = () => K * 2 ** pose.zoom;
  // Turning the camera turns the picture about the middle of the frame.
  const turn = () => ((pose.bearing + 18) * Math.PI) / 180;
  return {
    pose: () => pose,
    jumpTo: (p) => { pose = { ...p }; },
    project: ([lng, lat]) => {
      const u = (lng - pose.center[0]) * scale();
      const v = -(lat - pose.center[1]) * scale();
      const a = turn();
      return { x: W / 2 + u * Math.cos(a) + v * Math.sin(a), y: H / 2 - u * Math.sin(a) + v * Math.cos(a) };
    },
    unproject: ([x, y]) => {
      const a = turn();
      const dx = x - W / 2;
      const dy = y - H / 2;
      const u = dx * Math.cos(a) - dy * Math.sin(a);
      const v = dx * Math.sin(a) + dy * Math.cos(a);
      return { lng: pose.center[0] + u / scale(), lat: pose.center[1] - v / scale() };
    },
    size: () => ({ width: W, height: H }),
  };
}

/** Below the floating bar, above the sheet and legend, left of the buttons. */
const CLEAR: ScreenBox = { left: 12, top: 112, right: 76, bottom: 174 };

const hero: Pose = { zoom: 10, pitch: 72, bearing: -18, center: [100, 9.5] };
const scale = K * 2 ** hero.zoom;
/** A place this many pixels from the middle of the frame at the hero pose. */
const at = (dx: number, dy: number) => ({ lng: 100 + dx / scale, lat: 9.5 - dy / scale });

const allInside = (cam: ReturnType<typeof flatCamera>, places: { lng: number; lat: number }[]) => {
  return pinBoxes(cam, places).every((b) => b.left >= CLEAR.left - 1 && b.right <= W - CLEAR.right + 1
    && b.top >= CLEAR.top - 1 && b.bottom <= H - CLEAR.bottom + 1);
};

describe('the first view holds every place', () => {
  test('a pin box covers the pin, its tail and the score badge on its shoulder', () => {
    const cam = flatCamera();
    const [box] = pinBoxes(cam, [at(0, 0)]);
    assert.deepEqual(box, {
      left: W / 2 - PIN_BOX.left, right: W / 2 + PIN_BOX.right, top: H / 2 - PIN_BOX.above, bottom: H / 2,
    });
  });

  test('when every pin already fits, the island view is kept exactly', () => {
    const cam = flatCamera();
    const places = [at(-60, -40), at(40, 60)];
    const pose = fitPoseToPlaces(cam, hero, places, CLEAR);
    assert.deepEqual(pose, hero, 'a view that already worked was moved');
  });

  test('places wider than the clear area: it zooms out until all of them are in', () => {
    const cam = flatCamera();
    // Thong Krut off the left, Chaweng under the buttons: the Samui case.
    const places = [at(-370, 60), at(-110, 80), at(160, 0), at(170, -20)];
    const pose = fitPoseToPlaces(cam, hero, places, CLEAR);
    assert.ok(pose.zoom < hero.zoom, 'it did not zoom out');
    assert.ok(hero.zoom - pose.zoom < 1.2, `it zoomed out ${hero.zoom - pose.zoom} levels for a fit that needs under one`);
    cam.jumpTo(pose);
    assert.ok(allInside(cam, places), 'a pin is still outside the clear area');
    assert.equal(pose.pitch, hero.pitch, 'the tilt is the island’s and must not change');
    assert.equal(pose.bearing, hero.bearing);
  });

  test('places that fit but sit to one side: it slides without zooming', () => {
    const cam = flatCamera();
    const places = [at(130, 0), at(170, 20)];
    const pose = fitPoseToPlaces(cam, hero, places, CLEAR);
    assert.equal(pose.zoom, hero.zoom, 'it zoomed for a pan');
    cam.jumpTo(pose);
    assert.ok(allInside(cam, places));
  });

  test('it never zooms IN past the island view', () => {
    const cam = flatCamera();
    const pose = fitPoseToPlaces(cam, hero, [at(1, 1)], CLEAR);
    assert.equal(pose.zoom, hero.zoom);
  });

  test('one stray place far away cannot shrink the island to a dot', () => {
    const cam = flatCamera();
    const pose = fitPoseToPlaces(cam, hero, [at(0, 0), at(40000, 0)], CLEAR, { maxZoomOut: 1.5 });
    assert.ok(hero.zoom - pose.zoom <= 1.5 + 1e-9, `zoomed out ${hero.zoom - pose.zoom} levels`);
  });

  test('a pin that fits now but would turn out of view during the drift is kept in at both ends', () => {
    const cam = flatCamera();
    // Fits at the island's heading; a 16-degree turn swings it past the left edge.
    const places = [at(-150, -200), at(0, 0)];
    const atHero = fitPoseToPlaces(cam, hero, places, CLEAR);
    assert.deepEqual(atHero, hero, 'the case is wrong: it does not fit at the island heading');
    const pose = fitPoseToPlaces(cam, hero, places, CLEAR, { turns: [16] });
    for (const bearing of [pose.bearing, pose.bearing + 16]) {
      cam.jumpTo({ ...pose, bearing });
      assert.ok(allInside(cam, places), `a pin leaves the clear area at bearing ${bearing}`);
    }
    assert.equal(pose.bearing, hero.bearing, 'the fit turned the camera itself');
  });

  test('no places, no change', () => {
    assert.deepEqual(fitPoseToPlaces(flatCamera(), hero, [], CLEAR), hero);
  });
});
