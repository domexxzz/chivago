import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import { imageSize } from './image-size.ts';

const PUBLIC = new URL('../../mobile/public/', import.meta.url);
const file = (path: string) => new Uint8Array(readFileSync(new URL(path, PUBLIC)));

/** A JPEG's first bytes: some segments, then the one that carries the size. */
const jpeg = (marker: number, width: number, height: number, before: number[] = []) => Uint8Array.from([
  0xff, 0xd8, ...before,
  0xff, marker, 0x00, 0x0b, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0,
]);

describe('the size of a picture, from its first bytes', () => {
  test('reads a real JPEG and a real PNG', () => {
    assert.deepEqual(imageSize(file('th/img/og.jpg')), { width: 1200, height: 630 });
    assert.deepEqual(imageSize(file('icons/icon-192.png')), { width: 192, height: 192 });
  });

  test('reads baseline and progressive, past the segments in front', () => {
    const app0 = [0xff, 0xe0, 0x00, 0x04, 0xaa, 0xbb];
    assert.deepEqual(imageSize(jpeg(0xc0, 720, 1280, app0)), { width: 720, height: 1280 });
    assert.deepEqual(imageSize(jpeg(0xc2, 720, 1280, app0)), { width: 720, height: 1280 });
  });

  test('does not take a Huffman table for a size', () => {
    const table = [0xff, 0xc4, 0x00, 0x09, 1, 2, 3, 4, 5, 6, 7];
    assert.deepEqual(imageSize(jpeg(0xc0, 640, 480, table)), { width: 640, height: 480 });
  });

  test('says nothing about a file that is cut short, broken or another kind', () => {
    const whole = jpeg(0xc0, 720, 1280);
    for (let end = 0; end < whole.length - 4; end++) assert.equal(imageSize(whole.slice(0, end)), null, `cut at ${end}`);
    assert.equal(imageSize(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x00, 0xff, 0xc0])), null, 'a segment of no length');
    assert.equal(imageSize(new TextEncoder().encode('RIFF....WEBPVP8 ')), null);
    assert.equal(imageSize(jpeg(0xc0, 0, 0)), null, 'no picture is nothing wide');
  });
});
