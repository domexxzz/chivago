/**
 * The Chivar Bot keeps off the Map's score box.
 *
 * Docked at the edge (#357), it still covered the end of the score box and
 * the OpenStreetMap credit under it, measured on chivargo.com at 390x844:
 *
 *   score box    x 150-378  y 604-670, its text reaching x 368
 *   credit       x 278-362  y 653-667
 *   docked bot   x 356-390  y 596-674
 *
 * The box sits flush against the right edge, so no amount of docking clears
 * it. It names itself as a band now, the way Home's doors and the Map's sheet
 * do, and the bot rests above it, on open map.
 */

import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';
import { createElement as h } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { MapLegend } from '../src/components/map-parts.tsx';
import { getKeepClear } from '../src/state/keep-clear.ts';
import { restingLauncherPoint } from '../src/components/launcher-position.ts';

const place = (id: string, healthyScore: number) => ({
  id, name: { en: id, th: id }, short: id, province: 'TH-20', layer: 'culture',
  lat: 13.15, lng: 100.82, healthyScore, crowd: 'quiet', signals: [], address: '', openNow: true,
});
const places = [place('a', 70), place('b', 64)] as never[];

/** Where the box measures itself in the window, as the live page put it. */
const AT = { y: 604, height: 66 };
/**
 * A node that answers where it is. react-native-web puts its own
 * `measureInWindow` on the node, which reads `getBoundingClientRect` on the
 * next tick, so the mock answers that, and each step waits a tick.
 */
const node = () => ({ nodeType: 1, getBoundingClientRect: () => ({ left: 150, top: AT.y, width: 228, height: AT.height }) });
const tick = () => act(async () => { await new Promise((done) => setTimeout(done, 0)); });
const mountAt = async (props: Record<string, unknown> = {}): Promise<ReactTestRenderer> => {
  let r!: ReactTestRenderer;
  act(() => { r = create(h(MapLegend, { places, ...props }), { createNodeMock: node }); });
  await tick();
  return r;
};

let mounted: ReactTestRenderer | null = null;
afterEach(() => { if (mounted) act(() => mounted!.unmount()); mounted = null; });

describe('the Map score box names the band the bot must keep off', () => {
  test('mounted, it holds the band it covers in the window', async () => {
    mounted = await mountAt();
    assert.deepEqual(getKeepClear(), [{ top: 604, bottom: 670 }]);
  });

  test('gone, it lets go, so no other screen inherits it', async () => {
    mounted = await mountAt();
    act(() => mounted!.unmount());
    mounted = null;
    assert.deepEqual(getKeepClear(), []);
  });

  test('with no places there is no box, and no band', async () => {
    mounted = await mountAt({ places: [] });
    assert.deepEqual(getKeepClear(), []);
  });

  test('moved up by the sheet, it measures again', async () => {
    mounted = await mountAt();
    AT.y = 500;
    try {
      act(() => mounted!.update(h(MapLegend, { places, bottom: 116 })));
      await tick();
      assert.deepEqual(getKeepClear(), [{ top: 500, bottom: 566 }]);
    } finally {
      AT.y = 604;
    }
  });
});

describe('with that band, the bot rests above the box on the live layout', () => {
  test('clear of the box and the credit, and clear of the sheet', () => {
    const sheet = { top: 682, bottom: 770 };
    const box = { top: 604, bottom: 672 };
    const { y } = restingLauncherPoint(390, 844, { keepClear: [sheet, box] });
    assert.ok(y + 78 <= box.top, `the bot at y ${y}-${y + 78} still lands on the box at ${box.top}`);
  });
});
