/** Out, the sound, and the other camera. */

import React from 'react';
import { Pressable, View } from 'react-native';
import { Music2, RefreshCw, X } from 'lucide-react-native';

import { ROWS } from '../../../clips/studio/frame.ts';
import type { Sound } from '../../../clips/studio/sounds.ts';
import { t } from '../../../i18n/locale.ts';
import { Heading } from '../../Type.tsx';
import { THROUGH } from '../layers.ts';
import { ICON_LIFT, RoundButton } from './parts.tsx';

export function TopRow({
  sound, onClose, onSound, onFlip,
}: {
  sound: Sound | null;
  onClose: () => void;
  /** Left out once filming has begun: the sound cannot change in the middle of a clip. */
  onSound?: () => void;
  onFlip?: () => void;
}) {
  const add = t({ en: 'Add sound', th: 'เพิ่มเสียง', zh: '添加声音' });
  return (
    <View style={[{ height: ROWS.top, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, THROUGH]}>
      <RoundButton label={t({ en: 'Close the camera', th: 'ปิดกล้อง', zh: '关闭相机' })} onPress={onClose} style={ICON_LIFT}>
        <X size={28} color="#FFFFFF" strokeWidth={2.4} />
      </RoundButton>
      {onSound ? (
        <Pressable
          onPress={onSound} accessibilityRole="button"
          accessibilityLabel={sound ? t({ en: `Sound: ${t(sound.name)}`, th: `เสียง ${t(sound.name)}`, zh: `声音：${t(sound.name)}` }) : add}
          style={({ pressed }) => ({ height: 42, maxWidth: 190, borderRadius: 21, paddingHorizontal: 17, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: pressed ? 'rgba(60,60,60,0.9)' : 'rgba(32,32,32,0.86)' })}
        >
          <Music2 size={17} color="#FFFFFF" fill="#FFFFFF" />
          <Heading size={15} colour="#FFFFFF" numberOfLines={1} style={{ flexShrink: 1 }}>{sound ? t(sound.name) : add}</Heading>
        </Pressable>
      ) : null}
      {onFlip ? (
        <RoundButton label={t({ en: 'Switch camera', th: 'สลับกล้องหน้า–หลัง', zh: '切换摄像头' })} onPress={onFlip} style={ICON_LIFT}>
          <RefreshCw size={26} color="#FFFFFF" strokeWidth={2.2} />
        </RoundButton>
      ) : <View style={{ width: 48 }} />}
    </View>
  );
}
