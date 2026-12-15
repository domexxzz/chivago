import React from 'react';
import { Pressable, View } from 'react-native';
import { Volume2, VolumeX } from 'lucide-react-native';

import { t } from '../../i18n/locale.ts';
import { color } from '../../theme/index.ts';
import { Body } from '../Type.tsx';

export function SoundSwitch({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const Icon = on ? Volume2 : VolumeX;
  return (
    <Pressable
      onPress={() => onChange(!on)}
      accessibilityRole="switch"
      aria-checked={on}
      accessibilityLabel={t({ en: 'Sound in the clip', th: 'เสียงในคลิป', zh: '短片声音' })}
      style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12 }}
    >
      <Icon size={21} color={on ? '#005BBB' : color.neutral600} />
      <Body size={14} colour={color.text} style={{ flex: 1 }}>
        {on ? t({ en: 'Keep the sound', th: 'ลงพร้อมเสียงในคลิป', zh: '保留声音' }) : t({ en: 'Posted without sound', th: 'ลงแบบไม่มีเสียง', zh: '无声发布' })}
      </Body>
      <View style={{ width: 48, height: 28, borderRadius: 14, padding: 3, backgroundColor: on ? '#005BBB' : '#9DB6BF', alignItems: on ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' }} />
      </View>
    </Pressable>
  );
}
