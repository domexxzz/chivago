/** A card of words: what somebody says when there is nothing to film. */

import type { Bilingual } from '@chivago/core';

import { PHOTO_SIZE } from './frame.ts';

export interface Paper { key: string; label: Bilingual; from: string; to: string; ink: string }

/** Each pair is dark or light enough for its ink to be read at arm's length (4.5:1 at both ends). */
export const PAPERS: readonly Paper[] = [
  { key: 'deep', label: { en: 'Deep sea', th: 'ทะเลลึก', zh: '深海' }, from: '#005BBB', to: '#04313F', ink: '#FFFFFF' },
  { key: 'sand', label: { en: 'Sand', th: 'ทราย', zh: '沙滩' }, from: '#FFF3D6', to: '#FFD166', ink: '#3A2A00' },
  { key: 'dusk', label: { en: 'Dusk', th: 'พลบค่ำ', zh: '黄昏' }, from: '#8A3412', to: '#3B1446', ink: '#FFFFFF' },
  { key: 'leaf', label: { en: 'Forest', th: 'ป่าเขา', zh: '森林' }, from: '#14532D', to: '#052E16', ink: '#FFFFFF' },
  { key: 'foam', label: { en: 'Foam', th: 'ฟองคลื่น', zh: '浪花' }, from: '#FFFFFF', to: '#BFE9F5', ink: '#04313F' },
  { key: 'coral', label: { en: 'Coral', th: 'ปะการัง', zh: '珊瑚' }, from: '#FFD9D2', to: '#FF9E8A', ink: '#4A1207' },
  { key: 'night', label: { en: 'Night', th: 'กลางคืน', zh: '夜晚' }, from: '#0B1B2B', to: '#000000', ink: '#FFFFFF' },
];
export const paperAt = (index: number): Paper => PAPERS[((index % PAPERS.length) + PAPERS.length) % PAPERS.length]!;

export const CARD_WORDS_MAX = 220;

/**
 * A sentence in the pieces it may be broken between.
 *
 * Thai and Chinese put no spaces between words, so a line is broken where the
 * browser says a word ends. One that cannot say breaks at spaces, and a Thai
 * sentence is then broken between letters further down.
 */
export function pieces(line: string): string[] {
  const Segmenter = (globalThis.Intl as { Segmenter?: typeof Intl.Segmenter } | undefined)?.Segmenter;
  // A word with the space after it, then whatever is left.
  if (!Segmenter) return line.match(/\S*\s|\S+/g) ?? [''];
  return Array.from(new Segmenter(undefined, { granularity: 'word' }).segment(line), (part) => part.segment);
}

/** Letters as they are read: a Thai vowel or tone mark stays on its consonant. */
const letters = (word: string): string[] => word.match(/\P{M}\p{M}*|\p{M}+/gu) ?? [];

/** The words in lines no wider than the room. A word wider than a whole line is broken between letters. */
export function inLines(words: string, width: (line: string) => number, room: number): string[] {
  const lines: string[] = [];
  for (const paragraph of words.split('\n')) {
    let line = '';
    const add = (part: string): void => {
      if (width((line + part).trimEnd()) <= room) { line += part; return; }
      if (line.trim()) lines.push(line.trimEnd());
      line = part.trimStart();
    };
    for (const part of pieces(paragraph)) {
      if (width(part.trim()) <= room) add(part);
      else for (const letter of letters(part)) add(letter);
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

const SIDE = 96;
const LARGEST = 128;
const SMALLEST = 48;
/** Thai stacks marks above and below, so it needs the taller line everywhere. */
const LEADING = 1.5;
/** The clip page puts a name and buttons over the foot, and tabs over the head. */
const TALLEST = 1160;
const MIDDLE = 860;

export const cardFont = (size: number): string => `700 ${size}px NotoSansThai_700Bold, system-ui, sans-serif`;

/** The largest letters that the words fit in, and the lines they make. */
export function fitCard(words: string, widthAt: (line: string, size: number) => number): { size: number; lines: string[] } {
  const room = PHOTO_SIZE.w - SIDE * 2;
  for (let size = LARGEST; ; size -= 8) {
    const lines = inLines(words, (line) => widthAt(line, size), room);
    if (size <= SMALLEST || lines.length * size * LEADING <= TALLEST) return { size, lines };
  }
}

export async function drawTextCard(words: string, paper: Paper): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = PHOTO_SIZE.w;
  canvas.height = PHOTO_SIZE.h;
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('this browser has no canvas to draw on');
  await document.fonts?.load(cardFont(LARGEST), words).catch(() => undefined);
  const wash = pen.createLinearGradient(0, 0, 0, canvas.height);
  wash.addColorStop(0, paper.from);
  wash.addColorStop(1, paper.to);
  pen.fillStyle = wash;
  pen.fillRect(0, 0, canvas.width, canvas.height);
  const { size, lines } = fitCard(words, (line, at) => { pen.font = cardFont(at); return pen.measureText(line).width; });
  pen.font = cardFont(size);
  pen.fillStyle = paper.ink;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  const top = MIDDLE - ((lines.length - 1) * size * LEADING) / 2;
  lines.forEach((line, i) => pen.fillText(line, canvas.width / 2, top + i * size * LEADING));
  return new Promise((done, failed) => {
    canvas.toBlob((blob) => (blob ? done(blob) : failed(new Error('the card could not be saved'))), 'image/jpeg', 0.92);
  });
}
