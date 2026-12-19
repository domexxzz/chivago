/** The small pieces the trip form and the trip list share. */
import React from 'react';
import { Pressable, View } from 'react-native';
import { Circle, CircleDot } from 'lucide-react-native';
import { Body, Heading } from '../../components/Type.tsx';
import { color, shadow } from '../../theme/index.ts';

export const CARD = 24;

/** One of several, the whole row pressable, with the dot that says which. */
export function Choice({ title, lines, on, onPress, children }: {
  title: string; lines: string[]; on: boolean; onPress: () => void; children?: React.ReactNode;
}) {
  const Dot = on ? CircleDot : Circle;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={[title, ...lines].join('. ')}
      onPress={onPress}
      style={({ pressed }) => ({
        marginTop: 8, minHeight: 52, borderRadius: 16, padding: 14, flexDirection: 'row', gap: 10,
        backgroundColor: on ? color.brandSoft : pressed ? color.neutral100 : color.bg,
        borderWidth: 1, borderColor: on ? color.brand : color.neutral300,
      })}
    >
      <Dot size={20} color={on ? color.brand : color.neutral500} strokeWidth={2.2} style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}>
        <Body size={14} colour={color.text}>{title}</Body>
        {lines.map((line) => <Body key={line} size={13} colour={color.neutral700}>{line}</Body>)}
        {children}
      </View>
    </Pressable>
  );
}

/** A white card with an icon and a heading: one part of the trip. */
export function Part({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: 16, backgroundColor: color.surface, borderRadius: CARD, padding: 18, ...shadow.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {icon}
        <Heading size={18} style={{ flex: 1 }}>{title}</Heading>
      </View>
      {children}
    </View>
  );
}
