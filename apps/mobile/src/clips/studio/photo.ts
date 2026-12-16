/** One photo out of the shots that make it up. */

import { LAYOUTS, PHOTO_SIZE, cellPixels, type LayoutKey } from './frame.ts';

const QUALITY = 0.92;

export function composed(shots: readonly HTMLCanvasElement[], layout: LayoutKey): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = PHOTO_SIZE.w;
  canvas.height = PHOTO_SIZE.h;
  const pen = canvas.getContext('2d');
  if (!pen) return Promise.reject(new Error('this browser has no canvas to draw on'));
  LAYOUTS[layout].forEach((cell, i) => {
    const { x, y, w, h } = cellPixels(cell, PHOTO_SIZE);
    const shot = shots[i];
    if (shot) pen.drawImage(shot, x, y, w, h);
  });
  return new Promise((done, failed) => {
    canvas.toBlob((blob) => (blob ? done(blob) : failed(new Error('the photo could not be saved'))), 'image/jpeg', QUALITY);
  });
}
