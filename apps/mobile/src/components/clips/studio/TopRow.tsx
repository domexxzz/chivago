/** Out, the sound, and the other camera. */

import React from 'react';
import { Pressable, View } from 'react-native';
import { Music2, RefreshCw, X } from 'lucide-react-native';

import { ROWS } from '../../../clips/studio/frame.ts';
import type { Sound } from '../../../clips/studio/sounds.ts';
import { t } from '../../../i18n/locale.ts';
import { Body, Heading } from '../../Type.tsx';
import { THROUGH } from '../layers.ts';
import { ICON_LIFT, RoundButton } from './parts.tsx';
import { GETTING, UNSEEN } from './SoundSheet.tsx';

export function TopRow({
  sound, coming, onClose, onSound, onFlip,
}: {
  sound: Sound | null;
  /** A song is on its way, and is said to be. */
  coming: boolean;
  onClose: () => void;
  /** Left out once filming has begun: the sound cannot change in the middle of a clip. */
  onSound?: () => void;
  onFlip?: () => void;
}) {
  const name = coming ? t(GETTING) : sound ? t(sound.name) : t({ en: 'Add sound', th: 'เพิ่มเสียง', zh: '添加声音' });
  const spoken = sound && !coming ? t({ en: `Sound: ${name}`, th: `เสียง ${name}`, zh: `声音：${name}` }) : name;
  return (
    <View style={[{ height: ROWS.top, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, THROUGH]}>
      <RoundButton label={t({ en: 'Close the camera', th: 'ปิดกล้อง', zh: '关闭相机' })} onPress={onClose} style={ICON_LIFT}>
        <X size={28} color="#FFFFFF" strokeWidth={2.4} />
      </RoundButton>
      {onSound ? (
        <Pressable
          onPress={onSound} accessibilityRole="button"
          accessibilityLabel={spoken}
          style={({ pressed }) => ({ height: 42, maxWidth: 190, borderRadius: 21, paddingHorizontal: 17, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: pressed ? 'rgba(60,60,60,0.9)' : 'rgba(32,32,32,0.86)' })}
        >
          <Music2 size={17} color="#FFFFFF" fill="#FFFFFF" />
          <Heading size={15} colour="#FFFFFF" numberOfLines={1} style={{ flexShrink: 1 }}>{name}</Heading>
        </Pressable>
      ) : null}
      {/* A song comes by itself, some time after it was asked for, and is read out when it does. */}
      <View aria-live="polite" style={UNSEEN}>{coming || sound ? <Body size={13}>{spoken}</Body> : null}</View>
      {onFlip ? (
        <RoundButton label={t({ en: 'Switch camera', th: 'สลับกล้องหน้า–หลัง', zh: '切换摄像头' })} onPress={onFlip} style={ICON_LIFT}>
          <RefreshCw size={26} color="#FFFFFF" strokeWidth={2.2} />
        </RoundButton>
      ) : <View style={{ width: 48 }} />}
    </View>
  );
}
