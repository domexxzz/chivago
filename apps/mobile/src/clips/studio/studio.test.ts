import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { EFFECTS, PLAIN, WARP_NUMBER, effectAt } from './effects.ts';
import { LAYOUTS, LAYOUT_KEYS, PHOTO_SIZE, ROWS, cellPixels, coverCrop, planPage } from './frame.ts';
import { EMPTY_METER, MODES, after, readMeter, runMeter, stopMeter } from './modes.ts';
import { scrolled } from './prompter.ts';
import { PAPERS, fitCard, inLines, pieces } from './text-card.ts';
import { TUNES, TUNE_RATE, playTune } from './tunes.ts';

describe('what the camera shows', () => {
  test('a sideways camera fills an upright screen from its middle, unstretched', () => {
    const crop = coverCrop({ w: 1920, h: 1080 }, { w: 720, h: 1280 });
    assert.equal(crop.h, 1);
    assert.ok(Math.abs((crop.w * 1920) / (crop.h * 1080) - 720 / 1280) < 1e-9, 'the picture would be stretched');
    assert.ok(Math.abs(crop.x * 2 + crop.w - 1) < 1e-9, 'it is off centre');
  });

  test('zooming goes further into the same middle and never shows past the edge', () => {
    const crop = coverCrop({ w: 1080, h: 1920 }, { w: 720, h: 1280 }, 2);
    assert.deepEqual(crop, { x: 0.25, y: 0.25, w: 0.5, h: 0.5 });
    assert.deepEqual(coverCrop({ w: 1080, h: 1920 }, { w: 720, h: 1280 }, 0.5), { x: 0, y: 0, w: 1, h: 1 });
  });

  test('the cells of every layout cover the picture once, with no seam', () => {
    for (const key of LAYOUT_KEYS) {
      const cells = LAYOUTS[key].map((cell) => cellPixels(cell, PHOTO_SIZE));
      const area = cells.reduce((sum, { w, h }) => sum + w * h, 0);
      assert.equal(area, PHOTO_SIZE.w * PHOTO_SIZE.h, key);
      for (const { x, y, w, h } of cells) assert.ok(x >= 0 && y >= 0 && x + w <= PHOTO_SIZE.w && y + h <= PHOTO_SIZE.h, key);
    }
  });
});

describe('where the picture goes on the page', () => {
  const PAGES = [[390, 844], [390, 797], [390, 664], [375, 548], [320, 568], [844, 390], [768, 1024], [1280, 720], [1440, 900]] as const;

  test('it is never stretched, never off the page, and at most a fifth of it is hidden', () => {
    for (const [w, h] of PAGES) {
      const { stage, picture } = planPage({ w, h });
      assert.ok(Math.abs(picture.w / picture.h - 720 / 1280) < 1e-6, `${w}x${h} is stretched`);
      assert.ok(stage.x >= 0 && stage.y >= 0 && stage.x + stage.w <= w && stage.y + stage.h <= h - ROWS.foot, `${w}x${h} is off the page`);
      assert.ok(picture.w >= stage.w - 1e-6 && picture.h >= stage.h - 1e-6, `${w}x${h} has an empty edge`);
      assert.ok((stage.w * stage.h) / (picture.w * picture.h) >= 0.8 - 1e-6, `${w}x${h} hides too much`);
    }
  });

  test('a tall phone has rows of their own, and a short one has them over the picture', () => {
    assert.equal(planPage({ w: 390, h: 844 }).over, false);
    assert.equal(planPage({ w: 390, h: 664 }).over, true);
    assert.equal(planPage({ w: 844, h: 390 }).over, true);
    assert.equal(planPage({ w: 1440, h: 900 }).over, true);
  });
});

describe('the clock', () => {
  test('stopping and starting adds up what was filmed and not the wait between', () => {
    const first = stopMeter(runMeter(EMPTY_METER, 1000), 5000);
    assert.equal(readMeter(first, 60_000), 4000);
    const second = runMeter(first, 60_000);
    assert.equal(readMeter(second, 62_500), 6500);
    assert.equal(runMeter(second, 70_000), second, 'starting twice threw away what was running');
  });

  test('the modes are the four in the picture, and none is longer than a clip may be', () => {
    assert.deepEqual(MODES.map((mode) => mode.label.th), ['60 วินาที', '15 วินาที', 'รูปภาพ', 'ข้อความ']);
    assert.deepEqual(MODES.map((mode) => mode.seconds), [60, 15, null, null]);
    assert.equal(after([0, 3, 10], 10), 0);
  });
});

describe('the effects', () => {
  test('the wheel starts at none and goes round both ways', () => {
    assert.deepEqual(effectAt(0).look, PLAIN);
    assert.equal(effectAt(-1), EFFECTS[EFFECTS.length - 1]);
    assert.equal(effectAt(EFFECTS.length * 3 + 2), EFFECTS[2]);
  });

  test('each is its own, named in three languages, and the painter knows its shape', () => {
    assert.equal(new Set(EFFECTS.map((e) => e.key)).size, EFFECTS.length);
    assert.equal(new Set(EFFECTS.map((e) => JSON.stringify(e.look))).size, EFFECTS.length);
    for (const { label, look } of EFFECTS) {
      assert.ok(label.en && label.th && label.zh);
      assert.ok(look.warp in WARP_NUMBER);
    }
  });
});

describe('the sounds that come with it', () => {
  for (const { key } of TUNES) {
    test(`${key} can be heard, does not clip, and runs from its end into its beginning`, () => {
      const sound = playTune(key);
      assert.ok(sound.length >= TUNE_RATE * 8);
      let peak = 0;
      let power = 0;
      let step = 0;
      sound.forEach((sample, i) => {
        peak = Math.max(peak, Math.abs(sample));
        power += sample * sample;
        if (i > 0) step = Math.max(step, Math.abs(sample - sound[i - 1]!));
      });
      assert.ok(peak <= 0.81, `it peaks at ${peak}`);
      assert.ok(Math.sqrt(power / sound.length) > 0.03, 'it is nearly silent');
      assert.ok(Math.abs(sound[0]! - sound[sound.length - 1]!) <= step, 'there is a click where it goes round');
      assert.deepEqual(playTune(key).slice(0, 2000), sound.slice(0, 2000), 'it is different every time');
    });
  }
});

describe('a card of words', () => {
  /** Every letter as wide as the next; a mark above or below takes no width. */
  const wide = (line: string, size = 10) => line.replace(/\p{M}/gu, '').length * size * 0.6;

  test('Thai is broken between words and never between a letter and its mark', () => {
    const words = 'วันนี้ไปเที่ยวเกาะสีชังกับเพื่อนแล้วช่วยกันเก็บขยะที่หาดถ้ำพัง';
    const lines = inLines(words, (line) => wide(line), 90);
    assert.ok(lines.length > 2);
    assert.equal(lines.join(''), words, 'something was lost');
    for (const line of lines) {
      assert.ok(wide(line) <= 90, `"${line}" runs over`);
      assert.doesNotMatch(line, /^\p{M}/u, `"${line}" begins with a mark that belongs to the line above`);
    }
  });

  test('a word wider than the card is broken, and a blank line is kept', () => {
    assert.deepEqual(inLines('aaaaaaaa', (line) => wide(line), 24), ['aaaa', 'aaaa']);
    assert.deepEqual(inLines('one\n\ntwo', (line) => wide(line), 90), ['one', '', 'two']);
  });

  test('a browser that cannot find words breaks at spaces, and loses none of them', () => {
    const Segmenter = Object.getOwnPropertyDescriptor(Intl, 'Segmenter')!;
    Object.defineProperty(Intl, 'Segmenter', { ...Segmenter, value: undefined });
    try {
      assert.deepEqual(pieces('one two'), ['one ', 'two']);
      assert.deepEqual(pieces('one  two '), ['one ', ' ', 'two ']);
      assert.deepEqual(pieces(' one'), [' ', 'one']);
      assert.deepEqual(pieces('ทะเลสวย มาก'), ['ทะเลสวย ', 'มาก']);
      assert.deepEqual(pieces(''), ['']);
    } finally {
      Object.defineProperty(Intl, 'Segmenter', Segmenter);
    }
  });

  test('a few words are large, and many are made small enough to fit', () => {
    const few = fitCard('ทะเลสวยมาก', wide);
    const many = fitCard('ทะเลสวยมาก '.repeat(20), wide);
    assert.equal(few.size, 128);
    assert.ok(many.size < few.size);
    assert.ok(many.lines.length * many.size * 1.5 <= 1160);
  });

  test('the words can be read on every paper, at both ends of it', () => {
    const light = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    for (const { key, from, to, ink } of PAPERS) {
      for (const side of [from, to]) {
        const [a, b] = [light(side), light(ink)].sort((x, y) => y - x) as [number, number];
        assert.ok((a + 0.05) / (b + 0.05) >= 4.5, `${key}: ${ink} on ${side}`);
      }
    }
  });
});

describe('the words to read out', () => {
  test('they go up at their own pace and stop with the last of them showing', () => {
    assert.equal(scrolled(2000, 'plain', 400, 160), 40);
    assert.ok(scrolled(2000, 'slow', 400, 160) < scrolled(2000, 'fast', 400, 160));
    assert.equal(scrolled(600_000, 'fast', 400, 160), 240);
    assert.equal(scrolled(600_000, 'fast', 100, 160), 0, 'a short script moved');
  });
});
