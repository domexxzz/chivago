/** What the colours of the weather strip mean: one scale a measure, the same colour for the same figure. */
import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { CATEGORY_COLOURS, ON_SURFACE, ON_WHITE, SCALES, colourAt, paled, type ScaleName } from '../src/components/weather-colours.ts';
import { SKY_COLOURS } from '../src/components/weather-icons.ts';

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const linear = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const light = (hex: string) => { const [r, g, b] = rgb(hex).map(linear) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [low, high] = [light(a), light(b)].sort((x, y) => x - y) as [number, number]; return (high + 0.05) / (low + 0.05); };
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

  test('only gets brighter as the sea, the wind or the rain get up: on a dark panel that is what draws the eye', () => {
    for (const name of ['waves', 'wind', 'rain', 'rainDepth'] as const) {
      const shades = SCALES[name].map(([, colour]) => light(colour));
      for (let i = 1; i < shades.length; i += 1) assert.ok(shades[i]! > shades[i - 1]!, `${name} at ${i}`);
    }
  });

  test('never turns the sea green for go or red for stop: a figure, not a verdict', () => {
    for (const name of ['waves', 'wind', 'rain', 'rainDepth'] as const) {
      for (const [, colour] of SCALES[name]) assert.ok(hue(colour) > 170 && hue(colour) < 275, `${name} ${colour}`);
    }
  });
});

describe('what stands out from what is behind it', () => {
  const surfaces = Object.values(CATEGORY_COLOURS);

  test('the four panels run from the green of the sea to the blue of the rain, and none is purple', () => {
    const hues = (['waves', 'temp', 'weather', 'rain'] as const).map((key) => hue(CATEGORY_COLOURS[key].surface));
    for (let i = 1; i < hues.length; i += 1) assert.ok(hues[i]! > hues[i - 1]! + 5, hues.join(' '));
    assert.ok(hues[0]! >= 190 && hues[3]! <= 230, hues.join(' '));
    for (const { tile } of Object.values(SKY_COLOURS)) assert.ok(hue(tile) < 235, tile);
    for (const [, colour] of [...SCALES.waves, ...SCALES.wind, ...SCALES.rain, ...SCALES.rainDepth]) assert.ok(hue(colour) < 235, colour);
  });

  test('the words, on every panel and on the hour that stands out in it', () => {
    for (const { surface } of surfaces) {
      assert.ok(contrast('#FFFFFF', surface) >= 10, surface);
      assert.ok(contrast(ON_SURFACE.soft, surface) >= 7, surface);
      for (const ink of ['#FFFFFF', ON_SURFACE.soft]) assert.ok(contrast(ink, paled(surface, ON_SURFACE.plate)) >= 4.5, `${ink} on the plate of ${surface}`);
    }
  });

  test('every bar, dot and tag: from its panel, and from the empty part of its own measure', () => {
    for (const [name, key] of [['waves', 'waves'], ['wind', 'waves'], ['rain', 'rain'], ['rainDepth', 'rain'], ['temp', 'temp']] as const) {
      const { surface } = CATEGORY_COLOURS[key];
      for (const [figure, colour] of SCALES[name]) {
        assert.ok(contrast(colour, surface) >= 4, `${name} ${figure} on its panel`);
        assert.ok(contrast(colour, paled(surface, ON_SURFACE.track)) >= 2.5, `${name} ${figure} in its measure`);
      }
    }
    for (const [, colour] of SCALES.wind) assert.ok(contrast(CATEGORY_COLOURS.waves.surface, colour) >= 4.5, `ink on the wind's ${colour}`);
  });

  test('a measure is a solid colour, so that a bar in the marked hour is as clear as its neighbours', () => {
    assert.equal(paled('#000000', 0.5), '#808080');
    assert.equal(paled('#053A50', 0), '#053a50');
  });

  test('a sky from its card, with its name on it', () => {
    for (const { tile, mark } of Object.values(SKY_COLOURS)) {
      assert.ok(contrast('#FFFFFF', tile) >= 4.5, tile);
      assert.ok(contrast(mark, tile) >= 3, `${mark} on ${tile}`);
      const panel = CATEGORY_COLOURS.weather.surface;
      const seen = Math.max(contrast(tile, panel), contrast(paled(tile, ON_SURFACE.edge), panel));
      assert.ok(seen >= 2.2, `the card ${tile}, or its edge, from the panel: ${seen}`);
      assert.ok(contrast(mark, CATEGORY_COLOURS.weather.surface) >= 4.5, `the panel's own mark, on ${mark}`);
    }
  });

  test('a button from the white it lies on', () => {
    for (const colour of Object.values(ON_WHITE)) assert.ok(contrast(colour, '#FFFFFF') >= 4.5, colour);
  });
});
