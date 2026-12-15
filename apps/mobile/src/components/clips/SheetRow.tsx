/** One line to press in a panel: an icon, what it does, and a note where that needs one. */

import React from 'react';
import { Pressable, View } from 'react-native';
import type { Flag } from 'lucide-react-native';

import { color, gutter } from '../../theme/index.ts';
import { Body } from '../Type.tsx';

export function SheetRow({
  Icon, label, note, onPress, danger = false, disabled = false,
}: { Icon?: typeof Flag; label: string; note?: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  const ink = danger ? '#B3261E' : color.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ minHeight: 54, paddingHorizontal: gutter, paddingVertical: note ? 8 : 0, flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: pressed ? '#EDF6F9' : 'transparent', opacity: disabled ? 0.5 : 1 })}
    >
      {Icon ? <Icon size={21} color={ink} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Body size={14} colour={ink}>{label}</Body>
        {note ? <Body size={13} colour={color.neutral600}>{note}</Body> : null}
      </View>
    </Pressable>
  );
}
