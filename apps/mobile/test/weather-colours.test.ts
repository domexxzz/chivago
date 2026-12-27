/** What the colours of the weather strip mean: one scale a measure, the same colour for the same figure. */
import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { SCALES, colourAt, type ScaleName } from '../src/components/weather-colours.ts';
import { curvePath, curvePoints } from '../src/components/WeatherTempCurve.tsx';

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const linear = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const light = (hex: string) => { const [r, g, b] = rgb(hex).map(linear) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const apart = (a: string, b: string) => Math.hypot(...rgb(a).map((c, i) => c - rgb(b)[i]!));
const hue = (hex: string) => {
  const [r, g, b] = rgb(hex); const top = Math.max(r, g, b); const span = top - Math.min(r, g, b);
  const sixth = top === r ? ((g - b) / span) % 6 : top === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return (sixth * 60 + 360) % 360;
};

describe('the colour of a figure', () => {
  test('is a colour for every figure, and stops at the ends of its scale', () => {
    for (const name of Object.keys(SCALES) as ScaleName[]) {
      const stops = SCALES[name];
      const [first, last] = [stops[0]!, stops[stops.length - 1]!];
      for (let v = first[0] - 5; v <= last[0] + 5; v += 0.1) assert.match(colourAt(name, v), /^#[0-9a-f]{6}$/, `${name} at ${v}`);
      assert.equal(colourAt(name, first[0] - 50), first[1].toLowerCase());
      assert.equal(colourAt(name, last[0] + 50), last[1].toLowerCase());
      for (const [value, colour] of stops) assert.equal(colourAt(name, value), colour.toLowerCase());
    }
  });

  test('goes from blue through green and yellow to red as the air warms', () => {
    const family = (c: number) => { const h = hue(colourAt('temp', c)); return h < 15 || h > 330 ? 'red' : h < 40 ? 'orange' : h < 60 ? 'yellow' : h < 170 ? 'green' : 'blue'; };
    assert.deepEqual([8, 14, 17.5, 22.5, 27.5, 33].map(family), ['blue', 'blue', 'green', 'yellow', 'orange', 'red']);
  });

  test('sets the cool end of a night on the island apart from its noon', () => {
    assert.ok(apart(colourAt('temp', 21), colourAt('temp', 28)) > 60);
    assert.ok(apart(colourAt('waves', 0.3), colourAt('waves', 0.9)) > 60);
    assert.ok(apart(colourAt('rain', 10), colourAt('rain', 65)) > 60);
  });

  test('only gets darker as the sea, the wind or the rain get up', () => {
    for (const name of ['waves', 'wind', 'rain', 'rainDepth'] as const) {
      const shades = SCALES[name].map(([, colour]) => light(colour));
      for (let i = 1; i < shades.length; i += 1) assert.ok(shades[i]! < shades[i - 1]!, `${name} at ${i}`);
    }
  });

  test('never turns the sea green for go or red for stop: a figure, not a verdict', () => {
    for (const name of ['waves', 'wind', 'rain', 'rainDepth'] as const) {
      for (const [, colour] of SCALES[name]) assert.ok(hue(colour) > 170 && hue(colour) < 275, `${name} ${colour}`);
    }
  });
});

describe('the line of the temperature', () => {
  const room = { column: 48, height: 56 };

  test('goes through every hour, warmer higher', () => {
    const points = curvePoints([22, 21, 24, 28], room);
    assert.deepEqual(points.map((p) => p.x), [24, 72, 120, 168]);
    assert.ok(points[3]!.y < points[2]!.y && points[2]!.y < points[0]!.y && points[0]!.y < points[1]!.y);
    for (const { x, y } of points) assert.ok(curvePath(points).includes(`${x},${y}`), `${x},${y}`);
  });

  test('is level for a night of one temperature, and a single point for a single hour', () => {
    assert.equal(new Set(curvePoints([24, 24, 24], room).map((p) => p.y)).size, 1);
    assert.deepEqual(curvePoints([24], room), [{ x: 24, y: 28 }]);
    assert.doesNotMatch(curvePath(curvePoints([24, 24, 24], room)), /NaN/);
  });

  test('stays in its room, and does not make a cliff of one degree', () => {
    for (const { y } of curvePoints([15, 40, 22], room)) assert.ok(y >= 6 && y <= 50);
    const [cool, warm] = curvePoints([24, 25], room);
    assert.ok(cool!.y - warm!.y < 15);
  });

  test('never rises above its warmest hour or dips below its coolest between two hours', () => {
    const points = curvePoints([22, 21, 21, 21, 23, 28, 28], room);
    const [low, high] = [Math.max(...points.map((p) => p.y)), Math.min(...points.map((p) => p.y))];
    const ys = [...curvePath(points).matchAll(/-?[\d.]+,(-?[\d.]+)/g)].map((m) => Number(m[1]));
    for (const y of ys) assert.ok(y <= low + 0.01 && y >= high - 0.01, String(y));
  });
});
