/** Small pieces the camera page is built from. White on black or on the picture, throughout. */

import React from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import type { X } from 'lucide-react-native';

import { Body, Heading } from '../../Type.tsx';
import { LIFT } from '../layers.ts';

export type Icon = typeof X;

/** Icons lie straight on the picture, which may be a white beach. */
export const ICON_LIFT = (Platform.OS === 'web' ? { filter: 'drop-shadow(0 1px 3px rgba(4,20,28,0.75))' } : {}) as ViewStyle;

export function RoundButton({
  label, onPress, children, size = 48, style,
}: { label: string; onPress: () => void; children: React.ReactNode; size?: number; style?: ViewStyle }) {
  return (
    <Pressable
      onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 }, style]}
    >
      {children}
    </Pressable>
  );
}

export function Pill({
  label, Icon: Mark, onPress, solid = false,
}: { label: string; Icon?: Icon; onPress: () => void; solid?: boolean }) {
  const ink = solid ? '#04141C' : '#FFFFFF';
  return (
    <Pressable
      onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({
        minHeight: 44, borderRadius: 22, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
        maxWidth: '100%', backgroundColor: solid ? '#FFFFFF' : 'rgba(255,255,255,0.16)', opacity: pressed ? 0.7 : 1,
      })}
    >
      {Mark ? <Mark size={18} color={ink} /> : null}
      <Heading size={14} colour={ink} numberOfLines={1} style={{ flexShrink: 1 }}>{label}</Heading>
    </Pressable>
  );
}

/** A few words over the picture that go away by themselves. Read out, because the change they speak of is only a colour. */
export function Hint({ words }: { words: string | null }) {
  return (
    <View aria-live="polite" style={{ alignItems: 'center', pointerEvents: 'none' }}>
      {words ? (
        <View style={{ maxWidth: 260, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: 'rgba(4,20,28,0.72)' }}>
          <Body size={14} colour="#FFFFFF" style={[{ textAlign: 'center' }, LIFT]}>{words}</Body>
        </View>
      ) : null}
    </View>
  );
}

/** One colour running into another down the whole of whatever it is in. `thick` is how solid each end is. */
export function Wash({ from, to, thick = [1, 1] }: { from: string; to: string; thick?: readonly [number, number] }) {
  const id = `wash${React.useId().replace(/[^a-z0-9]/gi, '')}`;
  return (
    <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
      <Svg width="100%" height="100%" viewBox="0 0 10 10" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={from} stopOpacity={thick[0]} />
            <Stop offset="1" stopColor={to} stopOpacity={thick[1]} />
          </LinearGradient>
        </Defs>
        <Rect width="10" height="10" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
