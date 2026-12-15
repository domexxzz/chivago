import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import {
  MAX_CLIP_S, MAX_UPLOAD_BYTES, VIDEO_BITRATE, AUDIO_BITRATE,
  clock, firstTrim, isWhole, moveEnd, moveStart, outputSize, stripTimes,
} from './trim.ts';

describe('the part of a clip that is kept', () => {
  test('starts as the whole of a short clip and the first minute of a long one', () => {
    assert.deepEqual(firstTrim(12.4), { start: 0, end: 12.4 });
    assert.deepEqual(firstTrim(300), { start: 0, end: MAX_CLIP_S });
    assert.equal(isWhole(firstTrim(12.4), 12.4), true);
    assert.equal(isWhole(firstTrim(300), 300), false);
  });

  test('a handle cannot pass the other, or leave the film', () => {
    assert.deepEqual(moveStart({ start: 0, end: 10 }, 30, 20), { start: 9, end: 10 });
    assert.deepEqual(moveStart({ start: 4, end: 10 }, -5, 20), { start: 0, end: 10 });
    assert.deepEqual(moveEnd({ start: 5, end: 10 }, 1, 20), { start: 5, end: 6 });
    assert.deepEqual(moveEnd({ start: 5, end: 10 }, 99, 20.37), { start: 5, end: 20.37 });
  });

  test('never grows past a minute: the far handle is pulled along', () => {
    assert.deepEqual(moveEnd({ start: 0, end: 60 }, 90, 300), { start: 30, end: 90 });
    assert.deepEqual(moveStart({ start: 100, end: 160 }, 40, 300), { start: 40, end: 100 });
  });

  test('a clip shorter than a second can still be held whole', () => {
    assert.deepEqual(moveStart({ start: 0, end: 0.6 }, 0.4, 0.6), { start: 0, end: 0.6 });
    assert.deepEqual(moveEnd({ start: 0, end: 0.6 }, 0.1, 0.6), { start: 0, end: 0.6 });
  });

  test('the film strip looks at the middle of each share, never past the end', () => {
    assert.deepEqual(stripTimes(8, 4), [1, 3, 5, 7]);
  });
});

describe('what is sent', () => {
  test('fits inside 1280 by 720 either way up, even sided, and is never enlarged', () => {
    assert.deepEqual(outputSize(1080, 1920), { width: 720, height: 1280 });
    assert.deepEqual(outputSize(3840, 2160), { width: 1280, height: 720 });
    assert.deepEqual(outputSize(1080, 1080), { width: 720, height: 720 });
    assert.deepEqual(outputSize(360, 640), { width: 360, height: 640 });
    const odd = outputSize(1125, 2436);
    assert.ok(odd.width % 2 === 0 && odd.height % 2 === 0 && odd.height <= 1280);
  });

  test('a full minute fits under what the server accepts, with a fifth to spare', () => {
    assert.ok(((VIDEO_BITRATE + AUDIO_BITRATE) / 8) * MAX_CLIP_S < MAX_UPLOAD_BYTES * 0.8);
  });

  test('a clock counts down to the second', () => {
    assert.deepEqual([clock(0), clock(9.2), clock(59.9), clock(60), clock(65)], ['0:00', '0:09', '0:59', '1:00', '1:05']);
  });
});
