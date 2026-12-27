/**
 * What ChangChang is doing at this moment, as numbers.
 *
 * No three.js in here: a clock goes in and angles come out, so the way a tap
 * hands over to a performance and back to breathing can be tested on its own.
 */

import {
  CLIP_MS, REST, blend, blinkAt, nextPerformance, poseAt,
  type ClipName, type Pose,
} from './choreography.ts';
import { atRest, stepBone, type SpringState } from './spring.ts';

/** How far the head-and-body turn follows the pointer, in radians. */
export const LOOK_YAW = 0.38;
/** How long a finished performance takes to melt back into breathing. */
const SETTLE_MS = 260;

export interface Moment {
  pose: Pose;
  arm: number; armOut: number; tail: number; spine: number;
  yaw: number; pitch: number; roll: number;
  blink: number;
}

export interface Performer {
  play(clip: ClipName, now: number): void;
  /**
   * A tap plays the NEXT performance rather than the same one again. One
   * reply repeated is a button; three in turn is a character with more than
   * one thing to show you, and it is what makes somebody tap twice.
   */
  tap(now: number): ClipName | null;
  /** `watch`: how far round the one looking is, in radians. */
  at(now: number, watch: number): Moment;
}

export function performer(still: boolean, started: number): Performer {
  /*
    What it is doing now. `performing` is null while it is only breathing;
    a tap sets it, and the clip hands itself back when it runs out.
  */
  let performing: ClipName | null = null;
  let performingSince = 0;
  let lastPerformance: ClipName | null = null;
  let lastFrameAt = 0;

  /*
    Every bone chases the clip through a spring rather than being set to
    it. That is where lag, overshoot and follow-through come from, and
    they are most of the difference between a skeleton and a puppet on
    rods - see spring.ts for what each bone is made of.
  */
  const bones: Record<'arm' | 'armOut' | 'tail' | 'yaw' | 'pitch' | 'roll' | 'spine', SpringState> = {
    arm: atRest(), armOut: atRest(), tail: atRest(), yaw: atRest(), pitch: atRest(), roll: atRest(), spine: atRest(),
  };

  const poseNow = (now: number): Pose => {
    // Reduce-motion means still, not slower. The pose holds.
    if (still) return REST;
    const idle = poseAt('idle', now - started);
    if (performing === null) return idle;
    const into = now - performingSince;
    const length = CLIP_MS[performing];
    if (into >= length + SETTLE_MS) {
      performing = null;
      return idle;
    }
    // Melt back into breathing rather than snapping to it.
    if (into >= length) return blend(poseAt(performing, length), idle, (into - length) / SETTLE_MS);
    return poseAt(performing, into);
  };

  const play = (clip: ClipName, now: number) => {
    performing = clip;
    performingSince = now;
    lastPerformance = clip;
  };

  return {
    play,
    tap(now) {
      if (still) return null;
      const clip = nextPerformance(lastPerformance);
      play(clip, now);
      return clip;
    },
    at(now, watching) {
      const pose = poseNow(now);
      // Seconds since the last frame, which the springs integrate over.
      // The first frame has no previous one; spring.ts clamps the rest.
      const deltaS = lastFrameAt === 0 ? 1 / 60 : (now - lastFrameAt) / 1000;
      lastFrameAt = now;
      const watch = still ? 0 : watching;

      bones.arm = stepBone(bones.arm, pose.wave, deltaS, 'arm');
      bones.armOut = stepBone(bones.armOut, pose.waveOut, deltaS, 'arm');
      bones.tail = stepBone(bones.tail, pose.wag, deltaS, 'tail');
      bones.spine = stepBone(bones.spine, pose.torso, deltaS, 'spine');
      /*
        THE HEAD DOES THE LOOKING, NOT THE BODY.

        Following the pointer by turning the whole figure is what this did
        before, and it is what a turntable does. A creature tracks you with
        its head first and brings its body round only if it has to - so the
        head takes most of the pointer, the body a quarter of it, and the
        two together read as attention rather than as rotation.
      */
      bones.yaw = stepBone(bones.yaw, pose.glance + watch * 0.75, deltaS, 'headYaw');
      bones.pitch = stepBone(bones.pitch, pose.nod, deltaS, 'headPitch');
      bones.roll = stepBone(bones.roll, pose.tilt, deltaS, 'headRoll');
      return {
        pose,
        arm: bones.arm.value, armOut: bones.armOut.value, tail: bones.tail.value, spine: bones.spine.value,
        yaw: bones.yaw.value, pitch: bones.pitch.value, roll: bones.roll.value,
        /*
          Off the ROOM's clock, not the clip's. Blinking belongs to the
          animal rather than to any performance: it carries on while it
          waves, while it jumps, while it stands there, and it does not
          start over because somebody tapped.
        */
        blink: still ? 0 : blinkAt(now - started),
      };
    },
  };
}
