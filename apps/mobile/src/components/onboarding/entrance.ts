/**
 * One entrance: a value that runs from 0 to 1 once, after a delay, and runs
 * again whenever `replay` changes.
 *
 * The way in is a short story told in three questions, and each beat arrives
 * rather than appears: the sun comes up, the island rises out of the sea, the
 * question slides in on its sheet and the answers follow it one by one. Every
 * one of those is this hook with a different delay and a different curve.
 *
 * TRANSFORMS AND OPACITY ONLY, interpolated by the caller. A value from 0 to 1
 * says nothing about layout, so nothing that enters can push a word somebody
 * is already reading.
 *
 * REDUCE-MOTION MEANS STILL, not slower: the value is simply 1, the finished
 * pose, and nothing runs. See `reduce-motion.ts`.
 */

import React from 'react';
import { Animated, Easing, type EasingFunction } from 'react-native';
import { NATIVE_DRIVER } from '../GreeterIdle.tsx';

/** How an entrance moves. Named for what it looks like, not for its maths. */
export const CURVE = {
  /** Fast out, long settle: a sheet or a line of text arriving. */
  glide: Easing.bezier(0.2, 0.9, 0.3, 1),
  /** Overshoots and comes back: a button or a bubble landing with a bounce. */
  spring: Easing.bezier(0.2, 1.4, 0.4, 1),
  /** Slow and even: the sun coming up. */
  rise: Easing.bezier(0.2, 0.8, 0.2, 1),
  /** Eases in and out: the island lifting from the water. */
  lift: Easing.bezier(0.45, 0, 0.2, 1),
} as const;

export interface Entrance {
  delay?: number;
  duration?: number;
  easing?: EasingFunction;
}

export function useEntrance(
  still: boolean,
  { delay = 0, duration = 600, easing = CURVE.glide }: Entrance = {},
  replay: unknown = 0,
): Animated.Value {
  const value = React.useRef(new Animated.Value(still ? 1 : 0)).current;
  React.useEffect(() => {
    if (still) { value.setValue(1); return undefined; }
    value.setValue(0);
    const run = Animated.sequence([
      Animated.delay(delay),
      Animated.timing(value, { toValue: 1, duration, easing, useNativeDriver: NATIVE_DRIVER }),
    ]);
    run.start();
    return () => run.stop();
    // `replay` is the point of the dependency: a new step plays its way in again.
  }, [value, still, delay, duration, easing, replay]);
  return value;
}

/** A slide up from `distance` points below, fading in on the way. */
export const slideUp = (v: Animated.Value, distance: number) => ({
  opacity: v.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1, 1] }),
  transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }],
});

/** A pop from `from` scale to full size, fading in on the way. */
export const popIn = (v: Animated.Value, from = 0.4) => ({
  opacity: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
  transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [from, 1] }) }],
});
