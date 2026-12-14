import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  DOCK_PEEK, LAUNCHER_WIDTH, constrainLauncherPoint, dockedLauncherPoint, restingLauncherPoint, snapLauncherPoint,
} from './launcher-position.ts';

describe('the movable Chivar Bot launcher', () => {
  test('cannot be dragged outside the visible frame', () => {
    assert.deepEqual(constrainLauncherPoint({ x: -200, y: -100 }, 390, 844), { x: 8, y: 48 });
    assert.deepEqual(constrainLauncherPoint({ x: 900, y: 1200 }, 390, 844), { x: 312, y: 702 });
  });

  test('snaps to the closest side and keeps the chosen height', () => {
    assert.deepEqual(snapLauncherPoint({ x: 40, y: 300 }, 390, 844), { x: 8, y: 300 });
    assert.deepEqual(snapLauncherPoint({ x: 280, y: 300 }, 390, 844), { x: 312, y: 300 });
  });

  test('still behaves on a very small viewport', () => {
    assert.deepEqual(snapLauncherPoint({ x: 100, y: 100 }, 70, 120), { x: 8, y: 48 });
  });
});

/**
 * Where the launcher comes to rest when nobody has moved it.
 *
 * It used to be one number: 206 above the bottom of the window. Home's door
 * row sits a fixed distance from the TOP (y 703 on a phone, 685 on a narrow
 * tablet), so every extra point of screen height walked the launcher further
 * down onto it. Measured at the landing scroll position before this rule:
 *
 *   412x915  launcher y 709-787 over Deals, 73% of the door
 *   430x932  launcher y 726-804 over Deals, 65%
 *   628x915  launcher y 709-787 over Community, 69%
 *
 * It had been moved by hand twice before for the same reason. Now a screen
 * names the band it needs kept clear and the launcher rests off it.
 *
 * Kept off the doors alone, it came to rest on "See every place", the link
 * 34 above them (10-21% of it from 390 to 628 wide). So Home names that link
 * as a second band.
 */
describe('where the Chivar Bot launcher rests', () => {
  test('rests where it always has when nothing needs keeping clear', () => {
    assert.deepEqual(restingLauncherPoint(412, 915), { x: 326, y: 709 });
    // The wide spot, 110 up, is below the lowest the launcher may go; it is clamped, as it always was.
    assert.deepEqual(restingLauncherPoint(1280, 800, { wide: true }), { x: 1194, y: 658 });
  });

  /*
    The bands below are the ones Home measured in a browser. A door row's band
    starts 22 above its first door, at the row's own top padding.
  */
  test("COMES TO REST ABOVE HOME'S DOORS, NOT ON THEM", () => {
    // Both door rows on a 412-wide phone: 681 to 901. Above them by 8.
    assert.deepEqual(restingLauncherPoint(412, 915, { keepClear: [{ top: 681, bottom: 901 }] }), { x: 326, y: 595 });
    // One row on a 628-wide window. There is no room below it above the tab bar.
    assert.deepEqual(restingLauncherPoint(628, 915, { keepClear: [{ top: 663, bottom: 781 }] }), { x: 542, y: 577 });
  });

  test("AND ABOVE THE LINK OVER THEM, WHICH LEAVES IT NO ROOM IN BETWEEN", () => {
    // "See every place" ends 34 above the door row, and the launcher is 78
    // tall, so the first clear spot is above the link.
    const phone = [{ top: 603, bottom: 647 }, { top: 681, bottom: 901 }];
    assert.deepEqual(restingLauncherPoint(412, 915, { keepClear: phone }), { x: 326, y: 517 });
    assert.deepEqual(restingLauncherPoint(430, 932, { keepClear: phone }), { x: 344, y: 517 });
    // On a 360x800 phone its usual spot was on the link before it was ever on a door.
    assert.deepEqual(restingLauncherPoint(360, 800, { keepClear: phone }), { x: 274, y: 517 });
    const tablet = [{ top: 585, bottom: 629 }, { top: 663, bottom: 781 }];
    assert.deepEqual(restingLauncherPoint(628, 915, { keepClear: tablet }), { x: 542, y: 499 });
    // Taller, and there is room under the doors nearer than over the link.
    assert.deepEqual(restingLauncherPoint(600, 960, { keepClear: tablet }), { x: 514, y: 789 });
  });

  test('does not move for a band it was never on', () => {
    // A short phone: the doors are below the fold and the launcher is far above them.
    assert.deepEqual(restingLauncherPoint(375, 667, { keepClear: [{ top: 603, bottom: 647 }, { top: 681, bottom: 901 }] }), { x: 289, y: 461 });
  });

  test('goes below the band instead when that is nearer and there is room', () => {
    assert.deepEqual(restingLauncherPoint(412, 1200, { keepClear: [{ top: 950, bottom: 1000 }] }), { x: 326, y: 1008 });
  });

  test('a spot that clears one band must not land on another', () => {
    const keepClear = [{ top: 703, bottom: 901 }, { top: 560, bottom: 640 }];
    assert.deepEqual(restingLauncherPoint(412, 915, { keepClear }), { x: 326, y: 474 });
  });

  test('stays where it always rests when no clear spot fits on screen', () => {
    assert.deepEqual(restingLauncherPoint(412, 915, { keepClear: [{ top: 0, bottom: 2000 }] }), { x: 326, y: 709 });
  });

  test('A PLACE THE TRAVELLER DRAGGED IT TO IS THEIRS', () => {
    // Even on the doors: they put it there, and they can see what it covers.
    const keepClear = [{ top: 681, bottom: 901 }];
    assert.deepEqual(restingLauncherPoint(412, 915, { keepClear, saved: { x: 8, y: 720 } }), { x: 8, y: 720 });
    // Still kept inside the window, as a drag is.
    assert.deepEqual(restingLauncherPoint(412, 915, { saved: { x: -50, y: 5000 } }), { x: 8, y: 773 });
  });
});

/**
 * Resting against the edge, half of it showing.
 *
 * Kept off named bands it still covered something on four of five tabs at
 * 390x844: the conditions card on Home, the score box and the map credit on
 * Map, two quest cards on Game, a shop's Details on Local Picks. On a list of
 * stacked cards there is no 78-tall gap for it to rest in, so no band could
 * help. Tucked into the edge it covers the outer DOCK_PEEK points of a card
 * instead of a card's middle.
 */
describe('the Chivar Bot launcher docked at the edge', () => {
  test('on the right it shows DOCK_PEEK of itself and keeps its height', () => {
    const docked = dockedLauncherPoint({ x: 312, y: 600 }, 390);
    assert.deepEqual(docked, { x: 390 - DOCK_PEEK, y: 600 });
  });

  test('on the left it shows the same amount, from the other side', () => {
    const docked = dockedLauncherPoint({ x: 8, y: 420 }, 390);
    assert.deepEqual(docked, { x: DOCK_PEEK - LAUNCHER_WIDTH, y: 420 });
    assert.equal(docked.x + LAUNCHER_WIDTH, DOCK_PEEK);
  });

  test('the side is the one it was snapped to, not a guess from where it is drawn', () => {
    // Every point `snapLauncherPoint` can return docks back to its own side.
    for (const x of [0, 100, 194, 196, 300, 390]) {
      const snapped = snapLauncherPoint({ x, y: 300 }, 390, 844);
      const docked = dockedLauncherPoint(snapped, 390);
      assert.equal(docked.x < 0, snapped.x === 8, `x ${x} docked to the wrong side`);
    }
  });

  test('shows less than half of itself, and enough to be seen and tapped', () => {
    assert.ok(DOCK_PEEK < LAUNCHER_WIDTH / 2 + 1);
    assert.ok(DOCK_PEEK >= 24, 'too little left on screen to find or tap');
  });
});
