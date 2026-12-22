/**
 * The face of a button that draws itself into a circle while it works.
 *
 * ONLY THE FACE SHRINKS. The button keeps its place and its size, so nothing
 * beside it moves and the page does not jump when the answer comes back. The
 * words stay in the button, faded out, for the screen reader that is told it
 * is busy.
 */

import React from 'react';
import { ActivityIndicator, Animated, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import { CURVE } from '../onboarding/entrance.ts';
import { useReduceMotion } from '../reduce-motion.ts';

export const SHRINK_MS = 280;

/** Last in the button's own style while the face stands in: its shadow goes too, or a full-width outline of it is left behind. */
export const CLEAR_BUTTON: ViewStyle = {
  backgroundColor: 'transparent', borderColor: 'transparent', boxShadow: 'none', shadowOpacity: 0, elevation: 0,
};

/** How far in from each side the face comes to be a circle in the middle. */
export const circleInset = (width: number, height: number): number => Math.max(0, (width - height) / 2);

/**
 * `drawn` is true while the face stands in for the button's own background,
 * which has to be clear for it to be seen.
 */
export function useShrink(busy: boolean) {
  const still = useReduceMotion();
  const small = React.useRef(new Animated.Value(busy ? 1 : 0)).current;
  const [opening, setOpening] = React.useState(false);
  const [size, setSize] = React.useState({ width: 0, height: 0 });
  const was = React.useRef(busy);

  React.useEffect(() => {
    if (was.current === busy) return;
    was.current = busy;
    if (still) { small.setValue(busy ? 1 : 0); return; }
    if (!busy) setOpening(true);
    // Not the native driver: it moves the face's sides, so its ends stay round.
    const run = Animated.timing(small, { toValue: busy ? 1 : 0, duration: SHRINK_MS, easing: CURVE.glide, useNativeDriver: false });
    run.start(() => setOpening(false));
    return () => run.stop();
  }, [busy, still, small]);

  const onLayout = React.useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((old) => (old.width === width && old.height === height ? old : { width, height }));
  }, []);

  return {
    drawn: busy || opening,
    inset: small.interpolate({ inputRange: [0, 1], outputRange: [0, circleInset(size.width, size.height)] }),
    wordsOpacity: small.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 0, 0] }),
    wheelOpacity: small.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0, 1] }),
    onLayout,
  };
}

export function ShrinkFace({
  shrink, face, wheel, backdrop,
}: {
  shrink: ReturnType<typeof useShrink>;
  face: ViewStyle;
  /** The spinner's colour. */
  wheel: string;
  /** What the button paints behind its words, if that is more than a colour. */
  backdrop?: React.ReactNode;
}) {
  if (!shrink.drawn) return null;
  return (
    <Animated.View
      testID="shrink-face"
      style={[
        { position: 'absolute', top: 0, bottom: 0, left: shrink.inset, right: shrink.inset, borderRadius: 999, overflow: 'hidden', pointerEvents: 'none' },
        face,
      ]}
    >
      {backdrop}
      <Animated.View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', opacity: shrink.wheelOpacity }}>
        <ActivityIndicator size="small" color={wheel} />
      </Animated.View>
    </Animated.View>
  );
}
