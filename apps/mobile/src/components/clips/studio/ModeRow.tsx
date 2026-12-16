/** Sixty seconds, fifteen, a photo, or words. */

import React from 'react';
import { Pressable, View } from 'react-native';

import { MODES, type ModeKey } from '../../../clips/studio/modes.ts';
import { t } from '../../../i18n/locale.ts';
import { Heading } from '../../Type.tsx';
import { LIFT, THROUGH } from '../layers.ts';

export function ModeRow({ mode, words, onMode }: {
  mode: ModeKey;
  /** A card of words can be drawn here. */
  words: boolean;
  onMode: (mode: ModeKey) => void;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t({ en: 'What to make', th: 'จะทำแบบไหน', zh: '拍摄类型' })} style={[{ flexDirection: 'row', justifyContent: 'center' }, THROUGH]}>
      {MODES.filter(({ key }) => words || key !== 'text').map(({ key, label }) => {
        const on = key === mode;
        return (
          <Pressable key={key} onPress={() => onMode(key)} accessibilityRole="radio" aria-checked={on} accessibilityLabel={t(label)} style={({ pressed }) => ({ height: 44, justifyContent: 'center', paddingHorizontal: 3, opacity: pressed ? 0.7 : 1 })}>
            <View style={{ height: 30, borderRadius: 15, paddingHorizontal: 11, justifyContent: 'center', backgroundColor: on ? '#FFFFFF' : 'transparent' }}>
              <Heading size={14} colour={on ? '#04141C' : '#FFFFFF'} style={on ? {} : LIFT}>{t(label)}</Heading>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
