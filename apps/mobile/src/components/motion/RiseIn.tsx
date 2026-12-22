/**
 * The rows of a page, arriving one after another.
 *
 * Rows number themselves in the order they are drawn, top to bottom, so a page
 * wraps its sections and never counts them. The wait stops growing after a few
 * rows: past the fold nobody is watching, and somebody who scrolls straight
 * down must not find a page still putting itself together.
 *
 * The count starts again for each batch. Rows that turn up later - an answer
 * from the server, another category chosen - are the first rows of their own
 * arrival, and must not wait as if they were the twentieth of the page's.
 *
 * Reduce-motion means the rows are simply there.
 */

import React from 'react';
import { Animated } from 'react-native';
import { NATIVE_DRIVER } from '../GreeterIdle.tsx';
import { CURVE } from '../onboarding/entrance.ts';
import { useReduceMotion } from '../reduce-motion.ts';

export const RISE = { stepMs: 60, mostSteps: 6, forMs: 340, from: 18, afterPhotoMs: 160, batchMs: 120 } as const;

/** How long row `index` waits. `lead` holds every row back for a photograph. */
export const riseDelay = (index: number, lead = 0): number =>
  lead + Math.min(index, RISE.mostSteps) * RISE.stepMs;

/** Hands each row its wait, in the order rows are drawn. */
export function rowOrder(lead = 0, now: () => number = Date.now): () => number {
  const opened = now();
  let last = opened;
  let next = 0;
  return () => {
    const at = now();
    if (at - last > RISE.batchMs) next = 0;
    last = at;
    return riseDelay(next++, Math.max(0, lead - (at - opened)));
  };
}

const RowOrder = React.createContext<(() => number) | null>(null);

/** One per screen. `lead` holds the rows until a flying photograph is nearly in. */
export function RowOrderProvider({ lead = 0, children }: { lead?: number; children: React.ReactNode }) {
  const [order] = React.useState(() => rowOrder(lead));
  return <RowOrder.Provider value={order}>{children}</RowOrder.Provider>;
}

export function RiseIn({ children }: { children: React.ReactNode }) {
  const nextWait = React.useContext(RowOrder);
  const still = useReduceMotion();
  const [delay] = React.useState(() => nextWait?.() ?? 0);
  const come = React.useRef(new Animated.Value(still ? 1 : 0)).current;

  React.useEffect(() => {
    if (still) { come.setValue(1); return; }
    const run = Animated.timing(come, {
      toValue: 1, duration: RISE.forMs, delay, easing: CURVE.glide, useNativeDriver: NATIVE_DRIVER,
    });
    run.start();
    return () => run.stop();
  }, [still, come, delay]);

  return (
    <Animated.View
      style={{
        opacity: come,
        transform: [{ translateY: come.interpolate({ inputRange: [0, 1], outputRange: [RISE.from, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Every child its own row. Not for a container with a `gap`: a section that
 * decides to draw nothing would still leave its gap behind.
 */
export function RiseRows({ children }: { children: React.ReactNode }) {
  return <>{React.Children.toArray(children).map((row, i) => <RiseIn key={(row as { key?: string }).key ?? i}>{row}</RiseIn>)}</>;
}
