/**
 * The sheet that holds everything on the Map tab that is not the map.
 *
 * THE MAP WAS UNDER FIVE LAYERS. Header, points card, area switch, layer
 * chips and the business search all came first, so on a 390x844 phone the
 * map began at about 52% of the screen and stopped at a 320px frame. The
 * UX review measured that (item 3 of its plan). Now
 * the map is the screen and the rest rides on this sheet over it.
 *
 * HAND-ROLLED, not a library: Animated and PanResponder are already in
 * react-native-web, the Chivar Bot launcher drags the same way, and a sheet
 * library would bring reanimated and gesture-handler configuration for one
 * component that has three positions.
 *
 * THREE POSITIONS. `peek` shows the handle and the header (a summary line, or
 * the card for the pin somebody tapped, measured rather than guessed so a
 * long Thai name does not get cut), `half` the first of the list, `full`
 * everything up to the floating bar. Dragged by its header; the handle is
 * also a button that steps through them, so it works without a gesture and a
 * screen reader can say where it is.
 */

import React from 'react';
import { Animated, PanResponder, Pressable, ScrollView, View, type ViewInstance } from 'react-native';
import { color, platformShadow } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';
import { setKeepClear } from '../../state/keep-clear.ts';
import { CLIPS_DOOR_RISE } from '../../components/ClipsDoor.tsx';

export type SheetStop = 'peek' | 'half' | 'full';

const STOPS: readonly SheetStop[] = ['peek', 'half', 'full'];
/** A flick faster than this (px per ms) carries on to the next stop. */
const FLICK = 0.5;
/** Movement under this many pixels is a tap, not a drag. */
const DRAG_SLOP = 4;
const HANDLE = 22;
/** What the phone's raised Sparks button and the bar under it cover at the foot of the map. */
export const SPARKS_FOOT = CLIPS_DOOR_RISE;
const MIN_PEEK = 88;
/** The name the peeking sheet's band is held under for the Chivar Bot to keep off. */
const KEEP_CLEAR = 'map-sheet';
/** Cast upward, onto the map: the sheet sits over it, not beside it. */
const SHEET_SHADOW = platformShadow('0 -8px 24px rgba(0, 78, 100, 0.18)', {
  shadowColor: color.brandDeep, shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: { width: 0, height: -6 }, elevation: 12,
});

/**
 * Visible heights for each stop, given the frame and what the header needs.
 * `foot` is the strip at the bottom that the tab bar and its Sparks button
 * stand over: the peek grows by it, so the header (a tapped pin's card) is
 * still all above them.
 */
export function sheetHeights(frame: number, header: number, topClear: number, foot = 0): Record<SheetStop, number> {
  const full = Math.max(MIN_PEEK, frame - topClear);
  const peek = Math.min(full, Math.max(MIN_PEEK, HANDLE + header) + foot);
  const half = Math.min(full, Math.max(peek, Math.round(frame * 0.45)));
  return { peek, half, full };
}

/** Where a released drag settles: the nearest stop, or the next one after a flick. */
export function settleStop(visible: number, velocityDown: number, heights: Record<SheetStop, number>): SheetStop {
  const nearest = STOPS.reduce((best, stop) => (
    Math.abs(heights[stop] - visible) < Math.abs(heights[best] - visible) ? stop : best
  ), 'peek' as SheetStop);
  if (Math.abs(velocityDown) < FLICK) return nearest;
  const ordered = [...STOPS].sort((a, b) => heights[a] - heights[b]);
  if (velocityDown > 0) return ordered.filter((s) => heights[s] < visible).pop() ?? 'peek';
  return ordered.find((s) => heights[s] > visible) ?? 'full';
}

export function MapSheet({
  frame, topClear, header, children, stop, onStop, onPeek, foot = 0,
}: {
  /** Height of the space the map fills. */
  frame: number;
  /** How much of the top stays clear for the floating bar at `full`. */
  topClear: number;
  header: React.ReactNode;
  children: React.ReactNode;
  stop: SheetStop;
  onStop: (stop: SheetStop) => void;
  /** How tall the sheet is at `peek`, for the map to keep its legend above. */
  onPeek?: (height: number) => void;
  /** What the tab bar's button covers at the foot of the frame. See `sheetHeights`. */
  foot?: number;
}) {
  const [headerHeight, setHeaderHeight] = React.useState(0);
  const heights = sheetHeights(frame, headerHeight, topClear, foot);
  /*
    The sheet is laid out at full height and slid down; `offset` is how far.

    A transform does not shrink a box, so at `peek` some 500px of this sheet
    sits below the frame it is in. Whatever holds it has to clip: unclipped,
    on the web that grows the document past the viewport (measured on a phone
    at chivargo.com: 1289px against an 852px screen) and the whole app
    scrolls, carrying the tab bar - an ordinary row at the foot of the shell,
    not a pinned one - up into the middle of this list. MapScreen's frame
    does the clipping, and map-sheet.test.ts holds it there.
  */
  const offsetFor = (s: SheetStop) => heights.full - heights[s];
  const offset = React.useRef(new Animated.Value(offsetFor(stop))).current;
  const dragStart = React.useRef(0);
  const live = React.useRef({ heights, stop, onStop });
  live.current = { heights, stop, onStop };

  /*
    THE BOT KEEPS OFF THE PEEK. At `peek` the sheet's header is where a
    tapped pin's card lands, and the launcher's resting corner is on top of
    it. Measured once the sheet has settled, in the window, and let go at the
    other stops (the list scrolls out from under it) and when the tab goes.
  */
  const top = React.useRef<ViewInstance>(null);
  const holdClear = () => {
    if (live.current.stop !== 'peek') { setKeepClear(KEEP_CLEAR, null); return; }
    top.current?.measureInWindow((_x, y) => setKeepClear(KEEP_CLEAR, { top: y, bottom: y + live.current.heights.peek }));
  };
  React.useEffect(() => () => setKeepClear(KEEP_CLEAR, null), []);

  React.useEffect(() => {
    Animated.spring(offset, { toValue: offsetFor(stop), useNativeDriver: false, bounciness: 2 }).start(holdClear);
    // offsetFor reads `heights`, which this already depends on through its parts.
  }, [stop, heights.full, heights.half, heights.peek]);

  React.useEffect(() => { onPeek?.(heights.peek); }, [heights.peek, onPeek]);

  const pan = React.useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > DRAG_SLOP && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderGrant: () => {
      offset.stopAnimation((value) => { dragStart.current = value; });
    },
    onPanResponderMove: (_e, g) => {
      const { heights: h } = live.current;
      offset.setValue(Math.min(h.full - h.peek, Math.max(0, dragStart.current + g.dy)));
    },
    onPanResponderRelease: (_e, g) => {
      const { heights: h, stop: current, onStop: settle } = live.current;
      const visible = h.full - Math.min(h.full - h.peek, Math.max(0, dragStart.current + g.dy));
      const next = settleStop(visible, g.vy, h);
      if (next === current) {
        Animated.spring(offset, { toValue: h.full - h[next], useNativeDriver: false, bounciness: 2 }).start(holdClear);
      }
      settle(next);
    },
  }), [offset]);

  const nextStop: SheetStop = stop === 'peek' ? 'half' : stop === 'half' ? 'full' : 'peek';
  return (
    <Animated.View
      style={{
        position: 'absolute', left: 0, right: 0, bottom: 0, height: heights.full,
        transform: [{ translateY: offset }],
        backgroundColor: color.surface,
        borderTopLeftRadius: 22, borderTopRightRadius: 22,
        ...SHEET_SHADOW,
      }}
    >
      <View ref={top} {...pan.panHandlers}>
        <Pressable
          onPress={() => onStop(nextStop)}
          accessibilityRole="button"
          accessibilityLabel={stop === 'full'
            ? t({ en: 'Show the map', th: 'แสดงแผนที่', zh: '显示地图' })
            : t({ en: 'Show more of the list', th: 'แสดงรายการเพิ่ม', zh: '显示更多列表' })}
          style={{ height: HANDLE, alignItems: 'center', justifyContent: 'center' }}
        >
          <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: color.neutral300 }} />
        </Pressable>
        <View onLayout={(e) => setHeaderHeight(Math.ceil(e.nativeEvent.layout.height))}>
          {header}
        </View>
      </View>
      {/* At peek the strip under the header is the button's, left blank so no list row shows round it. */}
      {stop === 'peek' && foot > 0 ? <View style={{ height: foot }} /> : null}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 24 + foot }}
        showsVerticalScrollIndicator={false}
        scrollEnabled={stop !== 'peek'}
      >
        {children}
      </ScrollView>
    </Animated.View>
  );
}
