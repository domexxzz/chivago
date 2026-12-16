import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { DIP, DISC, GAP, RISE, topEdge } from './tab-bar-shape.ts';

describe('the shape of the phone’s bar', () => {
  test('the dip is round the button with room to spare on every side', () => {
    assert.ok(DIP > DISC - RISE, 'the button touches the foot of its own dip');
    assert.ok(GAP > DISC, 'the button is wider than the gap the tabs leave for it');
  });

  test('raised, the edge goes down and round; flat, it runs straight across', () => {
    const arcs = (path: string) => path.match(/A/g)?.length ?? 0;
    assert.equal(arcs(topEdge(390, true)), 5, 'two corners, two shoulders and the dip');
    assert.equal(arcs(topEdge(390, false)), 2, 'two corners');
  });

  test('the dip is in the middle at any width', () => {
    for (const width of [320, 375, 390, 430, 768]) {
      const path = topEdge(width, true);
      const left = path.match(/H([\d.]+)A/)![1];
      const right = [...path.matchAll(/ ([\d.]+) 0H/g)].at(-1)![1];
      assert.ok(Math.abs(Number(left) + Number(right) - width) < 0.1, `off centre at ${width}`);
    }
  });

  test('a window nobody has measured yet still draws a path', () => {
    assert.doesNotMatch(topEdge(0, true), /NaN|Infinity/);
  });
});
