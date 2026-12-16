/**
 * The big button with the effects going past on either side of it.
 *
 * The one in use sits inside the button. Drag the row, or press one, and it
 * comes to the middle. Each circle shows that effect on what this camera is
 * looking at now, not on a stranger's face.
 */

import React from 'react';
import { Animated, Image, PanResponder, Platform, Pressable, View } from 'react-native';
import { Check, Square } from 'lucide-react-native';
import Svg, { Circle } from 'react-native-svg';

import { effectAt, EFFECTS } from '../../../clips/studio/effects.ts';
import { ROWS } from '../../../clips/studio/frame.ts';
import { t } from '../../../i18n/locale.ts';
import { useReduceMotion } from '../../reduce-motion.ts';
import { THROUGH } from '../layers.ts';

const SMALL = 54;
const BIG = 82;
const RED = '#F0374B';
/** Far enough either side that one is already there when the row has been dragged a place. */
const REACH = [-3, -2, -1, 1, 2, 3] as const;
const SETTLE_MS = 160;

const thumbAt = (thumbs: readonly string[], index: number): string | undefined => thumbs[EFFECTS.indexOf(effectAt(index))];
const hueOf = ({ gain, saturation }: { gain: readonly number[]; saturation: number }): string => {
  const [r, g, b] = [96, 138, 152].map((c, i) => Math.round(Math.min(255, (saturation === 0 ? 130 : c) * gain[i]!)));
  return `rgb(${r},${g},${b})`;
};

export function EffectWheel({
  wide, at, thumbs, onTurn, children,
}: {
  wide: number; at: number; thumbs: readonly string[]; onTurn: (by: number) => void;
  /** The big button. */
  children: React.ReactNode;
}) {
  const gap = Math.min(86, (wide - 8) / 5);
  const still = useReduceMotion();
  const [slide] = React.useState(() => new Animated.Value(0));
  const now = React.useRef({ gap, still, onTurn });
  React.useEffect(() => { now.current = { gap, still, onTurn }; });
  // The row has moved on by whole places, so it starts again from the middle.
  React.useLayoutEffect(() => { slide.setValue(0); }, [at, slide]);

  const turn = (by: number) => {
    const { gap: place, still: at_once, onTurn: tell } = now.current;
    if (at_once) { if (by !== 0) tell(by); slide.setValue(0); return; }
    Animated.timing(slide, { toValue: -by * place, duration: SETTLE_MS, useNativeDriver: Platform.OS !== 'web' }).start(() => { if (by !== 0) tell(by); });
  };
  const latest = React.useRef(turn);
  latest.current = turn;
  const [pan] = React.useState(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_event, { dx, dy }) => Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy),
    onPanResponderMove: (_event, { dx }) => { const most = now.current.gap * 2; slide.setValue(Math.max(-most, Math.min(most, dx))); },
    onPanResponderRelease: (_event, { dx }) => latest.current(-Math.max(-2, Math.min(2, Math.round(dx / now.current.gap))) || 0),
    onPanResponderTerminate: () => latest.current(0),
  }));

  return (
    <View {...pan.panHandlers} style={[{ height: ROWS.wheel, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, Platform.OS === 'web' ? ({ touchAction: 'pan-y', userSelect: 'none' } as object) : null]}>
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, transform: [{ translateX: slide }] }, THROUGH]}>
        {REACH.map((by) => (
          <Thumb key={by} left={wide / 2 + by * gap - SMALL / 2} index={at + by} uri={thumbAt(thumbs, at + by)} hidden={Math.abs(by) > 2} onPress={() => turn(by)} />
        ))}
      </Animated.View>
      {children}
    </View>
  );
}

function Thumb({ left, index, uri, hidden, onPress }: { left: number; index: number; uri?: string; hidden: boolean; onPress: () => void }) {
  const { label, look } = effectAt(index);
  return (
    <Pressable
      onPress={onPress} accessibilityRole="button" accessibilityLabel={t({ en: `Effect: ${label.en}`, th: `เอฟเฟกต์ ${label.th}`, zh: `特效：${label.zh}` })}
      {...(hidden ? { 'aria-hidden': true, tabIndex: -1 } as object : {})}
      style={({ pressed }) => ({ position: 'absolute', left, top: (ROWS.wheel - SMALL) / 2, width: SMALL, height: SMALL, borderRadius: SMALL / 2, overflow: 'hidden', backgroundColor: hueOf(look), opacity: pressed ? 0.6 : 1 })}
    >
      {uri ? <Image accessible={false} source={{ uri }} resizeMode="cover" style={{ width: SMALL, height: SMALL }} /> : null}
    </Pressable>
  );
}

export type ShutterFace = 'photo' | 'film' | 'filming' | 'card' | 'counting';

export function Shutter({
  face, label, part, effect, busy, onPress,
}: {
  face: ShutterFace; label: string;
  /** How much of the time has been used, from 0 to 1. */
  part: number;
  /** The picture of the effect in use, when there is one. */
  effect?: string;
  busy: boolean; onPress: () => void;
}) {
  const inner = face === 'film' ? RED : face === 'filming' || face === 'counting' ? 'transparent' : '#FFFFFF';
  return (
    <Pressable
      onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel={label} aria-busy={busy}
      style={({ pressed }) => ({ width: BIG, height: BIG, borderRadius: BIG / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)', transform: [{ scale: pressed ? 0.94 : 1 }], opacity: busy ? 0.5 : 1 })}
    >
      <Ring part={part} />
      <View style={{ width: BIG - 14, height: BIG - 14, borderRadius: BIG / 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: inner }}>
        {effect && (face === 'photo' || face === 'film') ? (
          <Image accessible={false} source={{ uri: effect }} resizeMode="cover" style={{ width: BIG - 24, height: BIG - 24, borderRadius: BIG / 2 }} />
        ) : null}
        {face === 'filming' || face === 'counting' ? <Square size={30} color={RED} fill={RED} /> : null}
        {face === 'card' ? <Check size={34} color="#04141C" strokeWidth={2.6} /> : null}
      </View>
    </Pressable>
  );
}

const R = BIG / 2 - 2.5;
const ROUND = 2 * Math.PI * R;
function Ring({ part }: { part: number }) {
  return (
    <View style={{ position: 'absolute', left: 0, top: 0, width: BIG, height: BIG, transform: [{ rotate: '-90deg' }], pointerEvents: 'none' }}>
      <Svg width={BIG} height={BIG}>
        <Circle cx={BIG / 2} cy={BIG / 2} r={R} stroke={part > 0 ? 'rgba(255,255,255,0.4)' : '#FFFFFF'} strokeWidth={4} fill="none" />
        {part > 0 ? <Circle cx={BIG / 2} cy={BIG / 2} r={R} stroke={RED} strokeWidth={4} fill="none" strokeLinecap="round" strokeDasharray={[ROUND, ROUND]} strokeDashoffset={ROUND * (1 - Math.min(1, part))} /> : null}
      </Svg>
    </View>
  );
}
