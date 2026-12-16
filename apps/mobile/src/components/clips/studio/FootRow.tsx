/** What is already on the phone, and the three pages of this one. */

import React from 'react';
import { Pressable, View } from 'react-native';
import { Image as Picture } from 'lucide-react-native';

import { ROWS } from '../../../clips/studio/frame.ts';
import { t } from '../../../i18n/locale.ts';
import { Heading } from '../../Type.tsx';

export type StudioTab = 'camera' | 'create' | 'live';

const TABS: { key: StudioTab; label: () => string }[] = [
  { key: 'camera', label: () => t({ en: 'Camera', th: 'กล้อง', zh: '相机' }) },
  { key: 'create', label: () => t({ en: 'Create', th: 'สร้างสรรค์', zh: '创作' }) },
  { key: 'live', label: () => 'LIVE' },
];
/** Roughly how wide the three are, so that the last is not pushed off a narrow phone. */
const TABS_W = 214;
const FIRST_HALF = 30;

export function FootRow({
  tab, wide, onTab, onLibrary,
}: { tab: StudioTab; wide: number; onTab: (tab: StudioTab) => void; onLibrary: () => void }) {
  return (
    <View style={{ height: ROWS.foot, width: wide, alignSelf: 'center' }}>
      <Pressable
        onPress={onLibrary} accessibilityRole="button" accessibilityLabel={t({ en: 'Choose a clip or photo', th: 'เลือกคลิปหรือรูปจากเครื่อง', zh: '从设备选择短片或照片' })}
        style={({ pressed }) => ({ position: 'absolute', left: 8, top: 2, width: 58, height: 52, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
      >
        {/* A pile of pictures. A browser may not show the last one taken, so this does not pretend to. */}
        <View style={{ position: 'absolute', right: 5, top: 11, width: 28, height: 30, borderRadius: 6, backgroundColor: '#4A4F52', transform: [{ rotate: '6deg' }] }} />
        <View style={{ width: 38, height: 38, marginRight: 8, borderRadius: 9, borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', backgroundColor: '#1B5E73' }}>
          <Picture size={20} color="#FFFFFF" strokeWidth={2} />
        </View>
      </Pressable>
      {/* The first stands under the big button, as it does on the cameras people already use. */}
      <View accessibilityRole="tablist" style={{ position: 'absolute', left: Math.min(wide / 2 - FIRST_HALF, wide - TABS_W), top: 6, flexDirection: 'row' }}>
        {TABS.map(({ key, label }) => (
          <Pressable key={key} onPress={() => onTab(key)} accessibilityRole="tab" aria-selected={key === tab} accessibilityLabel={label()} style={({ pressed }) => ({ height: 44, paddingHorizontal: 13, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <Heading size={15} colour={key === tab ? '#FFFFFF' : '#A3ABAF'}>{label()}</Heading>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
