/** A row of the sound panel, and the heading over a group of them. */

import React from 'react';
import { Pressable, View } from 'react-native';
import { Check } from 'lucide-react-native';

import { color, gutter } from '../../../theme/index.ts';
import { Body, Heading } from '../../Type.tsx';
import type { Icon } from './parts.tsx';

export const GETTING = { en: 'Getting the sound…', th: 'กำลังโหลดเสียง…', zh: '正在加载声音…' };

export const Group = ({ children }: { children: string }) => (
  <Heading size={14} style={{ paddingHorizontal: gutter, paddingTop: 16, paddingBottom: 4 }}>{children}</Heading>
);

export function Choice({ Icon: Mark, label, note, on, onPress }: { Icon: Icon; label: string; note?: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress} accessibilityRole="radio" aria-checked={on} accessibilityLabel={label}
      style={({ pressed }) => ({ minHeight: 56, paddingHorizontal: gutter, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: pressed || on ? '#EDF6F9' : 'transparent' })}
    >
      <Mark size={21} color={on ? '#005BBB' : color.text} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Body size={14} colour={color.text} numberOfLines={1}>{label}</Body>
        {note ? <Body size={13} colour={color.neutral600}>{note}</Body> : null}
      </View>
      {on ? <Check size={20} color="#005BBB" strokeWidth={2.6} /> : null}
    </Pressable>
  );
}
