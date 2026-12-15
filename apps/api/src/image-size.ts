/**
 * How wide and tall a JPEG or PNG is, from its first bytes.
 *
 * Null for anything else and for a file cut short, because a wrong size is
 * worse than none: the one caller passes it on to Facebook as a fact.
 */

export interface ImageSize { width: number; height: number }

const PNG = [137, 80, 78, 71, 13, 10, 26, 10];

/** The frame headers that carry a size: C0 to CF, less the three that are tables. */
const isFrame = (marker: number): boolean =>
  marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

const sized = (width: number, height: number): ImageSize | null =>
  (width > 0 && height > 0 ? { width, height } : null);

export function imageSize(bytes: Uint8Array): ImageSize | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 24 && PNG.every((b, i) => bytes[i] === b)) return sized(view.getUint32(16), view.getUint32(20));
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  for (let at = 2; at + 9 <= bytes.length && bytes[at] === 0xff;) {
    if (isFrame(bytes[at + 1]!)) return sized(view.getUint16(at + 7), view.getUint16(at + 5));
    const length = view.getUint16(at + 2);
    if (length < 2) return null;
    at += 2 + length;
  }
  return null;
}
