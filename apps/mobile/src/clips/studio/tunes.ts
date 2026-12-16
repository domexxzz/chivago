/**
 * The sounds that come with the studio, worked out note by note.
 *
 * NOBODY OWNS THESE, WHICH IS THE POINT. A song off the charts needs a licence
 * per country and per use, and a clip carrying one is taken down from Facebook
 * the day it is shared there. These are noise, plucked strings and drums made
 * by the functions below, so a clip that uses one can go anywhere.
 *
 * EACH ONE LOOPS WITHOUT A SEAM. A note that rings past the end goes on from
 * the beginning, so the last second runs into the first.
 */

import type { Bilingual } from '@chivago/core';

export const TUNE_RATE = 44_100;

export type TuneKey = 'waves' | 'strings' | 'stroll' | 'dusk';

export interface Tune { key: TuneKey; name: Bilingual; about: Bilingual }

export const TUNES: readonly Tune[] = [
  { key: 'waves', name: { en: 'Waves on the beach', th: 'คลื่นซัดหาด', zh: '海浪拍岸' }, about: { en: 'Sea only, no music', th: 'เสียงทะเลล้วน ไม่มีดนตรี', zh: '只有海声，没有音乐' } },
  { key: 'strings', name: { en: 'Strings by the sea', th: 'สายกีตาร์ริมเล', zh: '海边弦音' }, about: { en: 'Slow and clear', th: 'ช้า ๆ ฟังสบาย', zh: '舒缓清澈' } },
  { key: 'stroll', name: { en: 'Walking the island', th: 'เดินเล่นรอบเกาะ', zh: '环岛漫步' }, about: { en: 'A beat to walk to', th: 'มีจังหวะ เดินตามได้', zh: '适合散步的节奏' } },
  { key: 'dusk', name: { en: 'Last light', th: 'แสงสุดท้าย', zh: '最后的光' }, about: { en: 'Wide and quiet', th: 'กว้าง ๆ นิ่ง ๆ', zh: '宽广而安静' } },
];

/** The same noise every time, so a tune can be tested and two phones hear one thing. */
function noise(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 0x80000000 - 1;
  };
}

/** Semitones from A at 440. */
const pitch = (semitones: number): number => 440 * 2 ** (semitones / 12);

/** Add a voice at a moment, going round the end. `voice` is given the sample it is at. */
function lay(out: Float32Array, at: number, seconds: number, voice: (i: number) => number): void {
  const from = Math.round(at * TUNE_RATE);
  const length = Math.round(seconds * TUNE_RATE);
  for (let i = 0; i < length; i += 1) {
    const to = (from + i) % out.length;
    out[to] = out[to]! + voice(i);
  }
}

/** A plucked string: a burst of noise going round a loop as long as the note, losing its edge each time. */
function pluck(out: Float32Array, at: number, hz: number, loud: number, seed: number, seconds = 2.4): void {
  const rnd = noise(seed);
  const loop = Float32Array.from({ length: Math.max(2, Math.round(TUNE_RATE / hz)) }, rnd);
  let place = 0;
  // Let go rather than cut off: a string stopped dead is a click.
  const rest = (seconds - 0.15) * TUNE_RATE;
  lay(out, at, seconds, (i) => {
    const next = (place + 1) % loop.length;
    const now = loop[place]!;
    loop[place] = (now + loop[next]!) * 0.4985;
    place = next;
    return now * loud * Math.min(1, 1 - (i - rest) / (0.15 * TUNE_RATE));
  });
}

function kick(out: Float32Array, at: number, loud: number): void {
  let turn = 0;
  lay(out, at, 0.32, (i) => {
    const t = i / TUNE_RATE;
    turn += (2 * Math.PI * (48 + 90 * Math.exp(-t * 34))) / TUNE_RATE;
    return Math.sin(turn) * Math.exp(-t * 12) * loud;
  });
}

/** Noise with its low end taken out: a shaker when short, a clap when long. */
function brush(out: Float32Array, at: number, loud: number, fade: number, seed: number): void {
  const rnd = noise(seed);
  let last = 0;
  lay(out, at, 0.2, (i) => {
    const now = rnd();
    const high = now - last;
    last = now;
    return high * 0.5 * Math.exp((-i / TUNE_RATE) * fade) * loud;
  });
}

function pad(out: Float32Array, at: number, seconds: number, hz: number, loud: number): void {
  const length = seconds * TUNE_RATE;
  lay(out, at, seconds, (i) => {
    const t = i / TUNE_RATE;
    const swell = Math.sin((Math.PI * i) / length) ** 1.4;
    return (Math.sin(2 * Math.PI * hz * t) + 0.35 * Math.sin(4 * Math.PI * hz * 1.002 * t)) * swell * loud;
  });
}

/** C, A minor, F, G: the four chords of every beach guitar, low note first. */
const CHORDS: readonly (readonly number[])[] = [[-21, -9, -5, -2], [-24, -12, -9, -5], [-28, -16, -12, -9], [-26, -14, -10, -7]];

function waves(out: Float32Array): void {
  const rnd = noise(11);
  const swell = 8;
  // A second more than is needed, laid over the beginning, so that the end runs into it.
  const over = TUNE_RATE;
  let low = 0;
  let high = 0;
  for (let i = 0; i < out.length + over; i += 1) {
    const rise = (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / TUNE_RATE / swell)) ** 2.2;
    const white = rnd();
    low += (white - low) * 0.035;
    high += (white - high) * (0.08 + 0.4 * rise);
    const now = low * (1.6 + rise) + high * (0.08 + 0.5 * rise);
    if (i < out.length) out[i] = now * Math.min(1, i / over);
    else out[i - out.length] = out[i - out.length]! + now * (1 - (i - out.length) / over);
  }
}

function strings(out: Float32Array): void {
  const beat = 16 / 32;
  const order = [0, 2, 3, 1, 2, 3, 1, 2];
  for (let i = 0; i < 32; i += 1) {
    const chord = CHORDS[Math.floor(i / 8)]!;
    pluck(out, i * beat, pitch(chord[order[i % 8]!]!), i % 8 === 0 ? 0.5 : 0.34, 100 + i, 3);
  }
}

function stroll(out: Float32Array): void {
  const beat = 8 / 16;
  for (let i = 0; i < 16; i += 1) {
    const chord = CHORDS[Math.floor(i / 4)]!;
    kick(out, i * beat, i % 2 === 0 ? 0.75 : 0.35);
    if (i % 2 === 1) brush(out, i * beat, 0.5, 26, 300 + i);
    brush(out, i * beat, 0.16, 70, 400 + i);
    brush(out, (i + 0.5) * beat, 0.24, 60, 500 + i);
    pluck(out, i * beat, pitch(chord[i % 2 === 0 ? 0 : 1]!), 0.34, 600 + i, 0.6);
    pluck(out, (i + 0.5) * beat, pitch(chord[2 + (i % 2)]! + 12), 0.26, 700 + i, 0.9);
  }
}

function dusk(out: Float32Array): void {
  CHORDS.forEach((chord, i) => {
    for (const note of chord) pad(out, i * 4, 6, pitch(note), 0.1);
    pluck(out, i * 4 + 2, pitch(chord[3]! + 12), 0.16, 800 + i, 3);
  });
}

const PLAY: Record<TuneKey, { seconds: number; write: (out: Float32Array) => void }> = {
  waves: { seconds: 16, write: waves },
  strings: { seconds: 16, write: strings },
  stroll: { seconds: 8, write: stroll },
  dusk: { seconds: 16, write: dusk },
};

/** One turn of a tune, evened out so that they are all as loud as each other. */
export function playTune(key: TuneKey): Float32Array<ArrayBuffer> {
  const { seconds, write } = PLAY[key];
  const out = new Float32Array(seconds * TUNE_RATE);
  write(out);
  let peak = 0;
  for (const sample of out) peak = Math.max(peak, Math.abs(sample));
  return peak > 0 ? out.map((sample) => (sample / peak) * 0.8) : out;
}
