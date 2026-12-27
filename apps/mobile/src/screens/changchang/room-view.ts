/**
 * The sums that put ChangChang's room together: where the eye is, and where each picture hangs.
 *
 * THE ROOM IS PHOTOGRAPHS, AND IT HAS DEPTH. Blender took one picture of the
 * walls, one of what stands by them and one of what stands in front, all from
 * the same spot, and wrote down how far away each part was. Here every picture
 * is laid back over a surface at exactly that distance. From the spot it was
 * taken it is the photograph, light and all; move the eye and the shelf slides
 * over the wall behind it, because it really is nearer.
 *
 * No three.js in here, so the same numbers place the plain pictures that are
 * on screen before the 3D arrives, and the tests can check both.
 */

import { ROOM } from './room-numbers.ts';

export type Vec3 = readonly [number, number, number];
export type LayerName = keyof typeof ROOM.layers;

export const REST_EYE: Vec3 = ROOM.eye;
/** How far the eye may move before it would see past the edge of a photograph. */
export const EYE_REACH = { x: 0.42, y: 0.08 } as const;

const [LEFT, RIGHT, LOW, HIGH] = ROOM.frame;
/** The sky through the side windows, where nothing was photographed. Seen only from the far right. */
export const OUTSIDE = '#DDEBF0';
/** Height over width. */
export const ROOM_ASPECT = (HIGH - LOW) / (RIGHT - LEFT);

/**
 * The view from `eye` through a frame that never moves, at `near` in front of it.
 *
 * The frame stands where ChangChang does. That is why they stay put while the
 * room slides behind them, and why no upright ever leans: the eye moves, but
 * it never turns.
 */
export function frustumFrom(eye: Vec3, near: number) {
  const k = near / eye[2];
  return { left: (LEFT - eye[0]) * k, right: (RIGHT - eye[0]) * k, top: (HIGH - eye[1]) * k, bottom: (LOW - eye[1]) * k };
}

/** A point of the room on the resting picture: 0 to 1 from its left and from its top. */
export function onFrame([x, y, z]: Vec3): { x: number; y: number } {
  const k = REST_EYE[2] / (REST_EYE[2] - z);
  return {
    x: (REST_EYE[0] + (x - REST_EYE[0]) * k - LEFT) / (RIGHT - LEFT),
    y: (HIGH - (REST_EYE[1] + (y - REST_EYE[1]) * k)) / (HIGH - LOW),
  };
}

export interface Box { left: number; top: number; width: number; height: number }

const boxOf = (a: { x: number; y: number }, b: { x: number; y: number }): Box => ({ left: a.x, top: a.y, width: b.x - a.x, height: b.y - a.y });

/** Where a layer's picture lies on the resting picture. */
export function layerBox(name: LayerName): Box {
  const [left, right, low, high] = ROOM.layers[name].frame;
  return boxOf(onFrame([left, high, 0]), onFrame([right, low, 0]));
}

export const seaBox = (): Box => boxOf(onFrame([ROOM.sea.left, ROOM.sea.high, ROOM.sea.z]), onFrame([ROOM.sea.right, ROOM.sea.low, ROOM.sea.z]));

/** The corners of the i-th place on the shelf: left, right, low, high, and how far back. */
export function slotRect(i: number) {
  const [x, y, z] = ROOM.slots[i]!;
  const { wide, low, high } = ROOM.keepsake;
  return { left: x - wide / 2, right: x + wide / 2, low: y + low, high: y + high, z };
}

export function slotBox(i: number): Box {
  const r = slotRect(i);
  return boxOf(onFrame([r.left, r.high, r.z]), onFrame([r.right, r.low, r.z]));
}

/** A layer's picture, laid over what it is a picture of. */
export function surfaceOf(name: LayerName) {
  const { frame: [left, right, low, high], depth: { cols, rows, near, far, steps } } = ROOM.layers[name];
  const step = Uint8Array.from(atob(steps), (c) => c.charCodeAt(0));
  const wide = cols + 1;
  const count = wide * (rows + 1);
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  for (let i = 0; i < count; i += 1) {
    const u = (i % wide) / cols;
    const v = 1 - Math.floor(i / wide) / rows;
    const k = (near + ((Math.max(1, step[i]!) - 1) / 254) * (far - near)) / REST_EYE[2];
    const x = REST_EYE[0] + (left + u * (right - left) - REST_EYE[0]) * k;
    const y = REST_EYE[1] + (low + v * (high - low) - REST_EYE[1]) * k;
    positions.set([x, y, REST_EYE[2] * (1 - k)], i * 3);
    uvs.set([u, v], i * 2);
  }
  // A square with nothing in it is not drawn. Zero is how the packer says nothing is there.
  const indices = Array.from({ length: cols * rows }, (_, c) => c + Math.floor(c / cols))
    .filter((a) => step[a] && step[a + 1] && step[a + wide] && step[a + wide + 1])
    .flatMap((a) => [a, a + wide, a + 1, a + 1, a + wide, a + wide + 1]);
  return { positions, uvs, indices: Uint16Array.from(indices) };
}

const clamp = (v: number, most: number) => Math.max(-most, Math.min(most, v));

export const clampEye = ([x, y, z]: Vec3): Vec3 => [
  REST_EYE[0] + clamp(x - REST_EYE[0], EYE_REACH.x), REST_EYE[1] + clamp(y - REST_EYE[1], EYE_REACH.y), z,
];

/** How long the 3D room takes to appear over the flat one. */
export const FADE_MS = 420;
const LOOK_ROUND_MS = 3000;
const LOOK_ROUND = -0.32;
const DRIFT = { x: 0.045, y: 0.012, everyMs: 11000 } as const;

/**
 * Where the eye is, `ms` after the room appeared, with a finger pulling it by (`dx`, `dy`).
 *
 * It stays where the flat picture was taken from until that picture is gone,
 * or the shelf would be seen twice. Then it leans to the left and back once, so
 * the depth is seen before anybody thinks to look for it, and after that it only
 * sways the way a standing person does.
 */
export function eyeAt(ms: number, dx: number, dy: number): Vec3 {
  const since = Math.max(0, ms - FADE_MS);
  const settled = Math.min(1, since / LOOK_ROUND_MS);
  const turn = (since / DRIFT.everyMs) * 2 * Math.PI;
  return clampEye([
    REST_EYE[0] + LOOK_ROUND * Math.sin(Math.PI * settled) ** 2 + DRIFT.x * Math.sin(turn) * settled + dx,
    REST_EYE[1] + DRIFT.y * Math.sin(turn * 1.6) * settled + dy,
    REST_EYE[2],
  ]);
}

const STIR_EVERY_MS = 6400;
const STIR_MS = 1500;

/** One knock from the inside: a rock that dies away. */
const knock = (ms: number, far: number, lasts: number) => (ms < 0 ? 0 : far * Math.sin(ms / 62) * Math.exp(-ms / lasts));

/** How far over the egg leans, in radians. `tapped`: how long ago somebody touched it. */
export function rockAt(ms: number, tapped: number | null): number {
  if (tapped !== null && tapped < STIR_EVERY_MS) return knock(tapped, 0.095, 520);
  const into = (ms % STIR_EVERY_MS) - (STIR_EVERY_MS - STIR_MS);
  return into > 0 ? knock(into, 0.034, 260) : 0;
}
