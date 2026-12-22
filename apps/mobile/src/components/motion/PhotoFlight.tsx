/**
 * Draws the photograph between the card and the page. See `flight.ts`.
 *
 * It lies over the whole app and takes no taps, so the page's own Back button
 * works from the first moment even while the photograph is passing over it.
 * A screen reader is told nothing: the page underneath already names it.
 */

import React from 'react';
import { Animated, Image, View, type ViewInstance } from 'react-native';
import { CURVE } from '../onboarding/entrance.ts';
import { useReduceMotion } from '../reduce-motion.ts';
import { FLIGHT, endFlight, flightArrived, launchFlight, rectOf, useFlight, type Flight } from './flight.ts';

export function PhotoFlight() {
  const flight = useFlight();
  return flight ? <Flying key={flight.id} flight={flight} /> : null;
}

function Flying({ flight }: { flight: Flight }) {
  const root = React.useRef<ViewInstance>(null);
  /** The window's numbers are not always this layer's: a status bar can sit between them. */
  const [origin, setOrigin] = React.useState({ x: 0, y: 0 });
  const go = React.useRef(new Animated.Value(0)).current;
  const seen = React.useRef(new Animated.Value(1)).current;
  const { id, from, to, ready, arrived } = flight;

  React.useLayoutEffect(() => { rectOf(root.current, ({ x, y }) => setOrigin({ x, y })); }, []);

  React.useEffect(() => {
    if (!to) {
      const timer = setTimeout(() => endFlight(id), FLIGHT.noLandingMs);
      return () => clearTimeout(timer);
    }
    /*
      Not the native driver: this moves a box's own size. Scaling it instead
      would squash the picture, because a card's thumbnail and a page's hero
      are not the same shape. It is one box with one image in it.
    */
    const run = Animated.timing(go, { toValue: 1, duration: FLIGHT.goMs, easing: CURVE.glide, useNativeDriver: false });
    run.start(({ finished }) => { if (finished) flightArrived(id); });
    return () => run.stop();
  }, [to, id, go]);

  React.useEffect(() => {
    if (!arrived) return;
    const leave = Animated.timing(seen, { toValue: 0, duration: FLIGHT.fadeMs, useNativeDriver: false });
    const start = () => leave.start(({ finished }) => { if (finished) endFlight(id); });
    // The page's copy may still be loading. Cover for it, but not forever.
    const timer = ready ? null : setTimeout(start, FLIGHT.coverMs);
    if (ready) start();
    return () => { if (timer) clearTimeout(timer); leave.stop(); };
  }, [arrived, ready, id, seen]);

  const end = to ?? from;
  const between = (a: number, b: number) => go.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
  return (
    <View
      ref={root}
      testID="photo-flight"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 900 }}
    >
      <Animated.View
        style={{
          position: 'absolute',
          left: between(from.x - origin.x, end.x - origin.x),
          top: between(from.y - origin.y, end.y - origin.y),
          width: between(from.width, end.width),
          height: between(from.height, end.height),
          borderRadius: between(flight.fromRadius, flight.toRadius),
          overflow: 'hidden',
          opacity: seen,
        }}
      >
        <Image source={{ uri: flight.uri }} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
      </Animated.View>
    </View>
  );
}

/**
 * For a card: put `ref` on its photograph and call `launch` before opening.
 *
 * `uri` is null for a card with no photograph, or one that is a fitted logo:
 * a logo is drawn whole on a field of its own colour, and flying it cropped
 * would cut the name off its own mark on the way.
 */
export function usePhotoLaunch(key: string, uri: string | null, radius: number) {
  const ref = React.useRef<ViewInstance>(null);
  const still = useReduceMotion();
  const launch = () => {
    if (still || !uri) return;
    rectOf(ref.current, (from) => launchFlight({ key, uri, from, fromRadius: radius }));
  };
  return { ref, launch };
}
