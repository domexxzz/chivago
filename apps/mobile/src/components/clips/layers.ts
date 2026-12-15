import React from 'react';
import { Platform, StyleSheet, type View } from 'react-native';

/**
 * A layer that lies over the clip and lets a tap through everywhere except on
 * its own buttons.
 *
 * FROM `StyleSheet.create` AND NOWHERE ELSE. Written straight into a `style`
 * prop, react-native-web hands `box-none` to the browser as it is, CSS has no
 * such value, and the layer swallows every tap: pausing and the double-tap
 * like both stopped working that way and nothing said so.
 */
export const { through: THROUGH } = StyleSheet.create({ through: { pointerEvents: 'box-none' } });

/** A soft dark edge on white words that lie straight on the picture. */
export const LIFT = (Platform.OS === 'web' ? { textShadow: '0 1px 6px rgba(4,20,28,0.65)' } : {}) as object;

/**
 * A part of the page that is drawn and cannot be used: the clip above and the
 * clip below the one playing, and the composer under its own progress. Without
 * this the Tab key and a screen reader walk straight into its buttons.
 *
 * Web only. On a phone these are covered by what is in front of them.
 */
export function useInert(off: boolean): React.RefObject<React.ComponentRef<typeof View> | null> {
  const ref = React.useRef<React.ComponentRef<typeof View> | null>(null);
  React.useEffect(() => {
    const el = Platform.OS === 'web' ? ref.current as unknown as HTMLElement | null : null;
    if (el && 'inert' in el) el.inert = off;
  }, [off]);
  return ref;
}
