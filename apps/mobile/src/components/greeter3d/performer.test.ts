/** What a tap does to ChangChang, without a graphics card in the room. */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CLIP_MS, PERFORMANCES, REST } from './choreography.ts';
import { performer } from './performer.ts';

describe('the performer', () => {
  test('answers three taps with three different things', () => {
    const p = performer(false, 0);
    const seen = [100, 200, 300].map((now) => p.tap(now));
    assert.deepEqual(new Set(seen), new Set(PERFORMANCES));
  });

  test('goes back to breathing when a performance is over', () => {
    const p = performer(false, 0);
    const quiet = performer(false, 0);
    p.play('jump', 1000);
    let lifted = 0;
    let at = 1000;
    for (; at < 1000 + CLIP_MS.jump; at += 16) lifted = Math.max(lifted, p.at(at, 0).pose.lift);
    assert.ok(lifted > 0.05, `it never left the ground: ${lifted}`);
    at += 2000;
    assert.deepEqual(p.at(at, 0).pose, quiet.at(at, 0).pose);
  });

  test('looks toward whoever is there, and only so fast', () => {
    // Against one nobody is looking at, so its own idle glances cancel out.
    const p = performer(false, 0);
    const alone = performer(false, 0);
    const turned = (now: number) => p.at(now, 0.38).yaw - alone.at(now, 0).yaw;
    const first = turned(16);
    let last = first;
    for (let now = 32; now < 900; now += 16) last = turned(now);
    assert.ok(Math.abs(first) < 0.05, 'a head does not snap round');
    assert.ok(last > 0.2, `it never looked: ${last}`);
  });

  test('with motion reduced it holds still, does not blink, and takes no tap', () => {
    const p = performer(true, 0);
    assert.equal(p.tap(100), null);
    for (let now = 0; now < 9000; now += 90) {
      const m = p.at(now, 0.38);
      assert.deepEqual(m.pose, REST);
      assert.equal(m.blink, 0);
      assert.ok(Math.abs(m.yaw) < 1e-6);
    }
  });
});
