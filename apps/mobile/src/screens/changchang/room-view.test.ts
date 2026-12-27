/**
 * The room on the phone has to be the room Blender photographed: one camera, written in two places.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ROOM } from './room-numbers.ts';
import { ROOM_PICTURES, KEEPSAKE_PICTURES } from './room-pictures.ts';
import {
  EYE_REACH, FADE_MS, REST_EYE, ROOM_ASPECT, clampEye, eyeAt, frustumFrom, onFrame, rockAt, slotBox, surfaceOf,
  type LayerName, type Vec3,
} from './room-view.ts';

const LAYERS = Object.keys(ROOM.layers) as LayerName[];
const CORNERS: Vec3[] = [-1, 1].flatMap((x) => [-1, 1].map((y): Vec3 => [REST_EYE[0] + x * EYE_REACH.x, REST_EYE[1] + y * EYE_REACH.y, REST_EYE[2]]));

/** Where the line from `eye` through a point of the frame meets an upright plane further back. */
const beyond = (eye: Vec3, [x, y]: readonly [number, number], z: number): [number, number] => {
  const k = (eye[2] - z) / eye[2];
  return [eye[0] + (x - eye[0]) * k, eye[1] + (y - eye[1]) * k];
};
const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`);

describe('the camera', () => {
  test('stands ChangChang on the rug, inside the picture', () => {
    const at = onFrame(ROOM.stand);
    assert.ok(at.x > 0.25 && at.x < 0.45, `across: ${at.x}`);
    assert.ok(at.y > 0.8 && at.y < 0.97, `down: ${at.y}`);
    near(ROOM_ASPECT, 2 / 1.86, 1e-9, 'the shape of the picture');
  });

  test('moving the eye slides the walls but leaves ChangChang where they stood', () => {
    for (const eye of CORNERS) {
      const f = frustumFrom(eye, 1);
      // Through the frustum by hand: the same sum the graphics card does.
      const seen = ([x, y, z]: readonly [number, number, number]) => {
        const away = eye[2] - z;
        return [((x - eye[0]) / away - f.left) / (f.right - f.left), (f.top - (y - eye[1]) / away) / (f.top - f.bottom)] as const;
      };
      const stand: Vec3 = [ROOM.stand[0], 0.6, 0];
      near(seen(stand)[0], onFrame(stand).x, 1e-9, 'ChangChang across');
      near(seen(stand)[1], onFrame(stand).y, 1e-9, 'ChangChang down');
      const wall: Vec3 = [0.5, 1.2, ROOM.back];
      assert.ok(Math.abs(seen(wall)[0] - onFrame(wall).x) > 0.03, 'the wall behind has to move, or there is no depth to see');
    }
  });

  test('never sees past the edge of what was photographed', () => {
    const [left, right, low, high] = ROOM.frame;
    const [l, r, b, t] = ROOM.spread;
    for (const eye of CORNERS) {
      for (const p of [[left, low], [right, low], [left, high], [right, high]] as const) {
        const [x, y] = beyond(eye, p, ROOM.back);
        const [px, py] = beyond(REST_EYE, [0, 0], ROOM.back);
        const k = (REST_EYE[2] - ROOM.back) / REST_EYE[2];
        const at = [(x - px) / k, (y - py) / k];
        assert.ok(at[0]! >= l && at[0]! <= r, `the wall runs out sideways: ${at[0]} outside ${l}..${r}`);
        assert.ok(at[1]! <= t && at[1]! >= b, `the wall runs out: ${at[1]} outside ${b}..${t}`);
      }
      for (const x of ROOM.window.x) {
        for (const y of ROOM.window.z) {
          const k = (eye[2] - ROOM.sea.z) / (eye[2] - ROOM.back);
          const at = [eye[0] + (x - eye[0]) * k, eye[1] + (y - eye[1]) * k];
          assert.ok(at[0]! > ROOM.sea.left && at[0]! < ROOM.sea.right, `the sea runs out sideways: ${at[0]}`);
          assert.ok(at[1]! > ROOM.sea.low && at[1]! < ROOM.sea.high, `the sea runs out: ${at[1]}`);
        }
      }
    }
  });
});

describe('a layer', () => {
  for (const name of LAYERS) {
    test(`${name} lines up with its own picture from where it was taken`, () => {
      const { positions, uvs, indices } = surfaceOf(name);
      const [left, right, low, high] = ROOM.layers[name].frame;
      const [fl, fr, fb, ft] = ROOM.frame;
      assert.ok(indices.length > 0, 'nothing to draw');
      for (let i = 0; i < positions.length / 3; i += 1) {
        const at = onFrame([positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!]);
        near(fl + at.x * (fr - fl), left + uvs[i * 2]! * (right - left), 1e-5, `across at ${i}`);
        near(ft - at.y * (ft - fb), low + uvs[i * 2 + 1]! * (high - low), 1e-5, `up at ${i}`);
      }
      assert.ok(Math.max(...indices) < positions.length / 3);
    });
  }

  test('the walls are behind the shelf, and the palm is nearer than both', () => {
    const deep = (name: LayerName) => ROOM.layers[name].depth;
    assert.ok(deep('near').near > 3.5 && deep('near').far < deep('shell').far);
    assert.ok(deep('front').near < deep('near').near);
  });
});

describe('the shelf', () => {
  test('has nine places, all in the picture and none on top of another', () => {
    const boxes = ROOM.slots.map((_, i) => slotBox(i));
    assert.equal(boxes.length, 9);
    for (const b of boxes) assert.ok(b.left > 0 && b.top > 0 && b.left + b.width < 1.03 && b.top + b.height < 0.6, JSON.stringify(b));
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        const across = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
        const down = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
        assert.ok(across < a.width * 0.16 || down < a.height * 0.1, 'two places share the same spot');
      }
    }
  });

  test('fills from the top left, as the list under it reads', () => {
    assert.ok(slotBox(1).left > slotBox(0).left && Math.abs(slotBox(1).top - slotBox(0).top) < 0.001);
    assert.ok(slotBox(3).top > slotBox(0).top);
  });
});

describe('the eye', () => {
  test('stays put while the flat room is still showing through', () => {
    for (const ms of [0, 200, FADE_MS]) assert.deepEqual(eyeAt(ms, 0, 0).map((v) => v + 0), [...REST_EYE], `at ${ms}`);
  });

  test('looks round once, without a jerk, settles in the middle, and only drifts after', () => {
    const across = Array.from({ length: 300 }, (_, i) => eyeAt(i * 16, 0, 0)[0]);
    assert.ok(Math.min(...across) < -0.25, 'the depth is never shown');
    for (const [i, x] of across.entries()) assert.ok(i === 0 || Math.abs(x - across[i - 1]!) < 0.008, `a jump at ${i * 16} ms`);
    for (const ms of [4000, 9000, 60000]) assert.ok(Math.abs(eyeAt(ms, 0, 0)[0]) < 0.08, `at ${ms}`);
  });

  test('a long drag stops where the picture does', () => {
    for (const pull of [-9, 9]) {
      const [x, y] = eyeAt(5000, pull, pull);
      assert.ok(Math.abs(x) <= EYE_REACH.x + 1e-9 && Math.abs(y - REST_EYE[1]) <= EYE_REACH.y + 1e-9);
    }
    assert.deepEqual(clampEye([0, REST_EYE[1], REST_EYE[2]]), [...REST_EYE]);
  });
});

describe('the egg', () => {
  test('rocks when tapped, less each time over, and comes to rest', () => {
    const most = (from: number, to: number) => {
      let top = 0;
      for (let ms = from; ms < to; ms += 10) top = Math.max(top, Math.abs(rockAt(500, ms)));
      return top;
    };
    assert.ok(most(0, 400) > 0.05);
    assert.ok(most(900, 1300) < most(0, 400));
    assert.ok(Math.abs(rockAt(500, 4000)) < 0.002);
  });

  test('stirs by itself now and then, and never far enough to leave the nest', () => {
    const seen = Array.from({ length: 1200 }, (_, i) => Math.abs(rockAt(i * 25, null)));
    assert.ok(Math.max(...seen) > 0.01 && Math.max(...seen) < 0.06);
    assert.ok(seen.filter((a) => a < 0.001).length > 600, 'mostly it is an egg, and an egg is still');
  });
});

describe('the pictures', () => {
  test('are all there, and all from the same version of the room', () => {
    for (const path of [...Object.values(ROOM_PICTURES), ...Object.values(KEEPSAKE_PICTURES)]) {
      assert.ok(path.endsWith(`-${ROOM.version}.webp`), `${path} is not ${ROOM.version}`);
      assert.ok(existsSync(fileURLToPath(new URL(`../../../public${path}`, import.meta.url))), `${path} is missing`);
    }
    for (const name of LAYERS) assert.ok(name in ROOM_PICTURES);
  });
});
