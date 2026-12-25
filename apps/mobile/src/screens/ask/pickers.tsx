/**
 * A sailing and a number of people, picked rather than typed. Shared by the
 * boat-and-stay form and by hiring a whole boat.
 */

import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Body, Heading } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';
import { color } from '../../theme/index.ts';
import { Stepper } from './ask-sheet.tsx';

export function TimeChips({ times, value, onPick }: { times: string[]; value: string; onPick: (at: string) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 8 }}>
        {times.map((at) => {
          const on = at === value;
          return (
            <Pressable
              key={at}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={t({ en: `The ${at} boat`, th: `เรือรอบ ${at}`, zh: `${at} 的船` })}
              onPress={() => onPick(at)}
              style={{
                minHeight: 44, minWidth: 66, borderRadius: 22, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center',
                backgroundColor: on ? color.brandSoft : color.bg, borderWidth: 1, borderColor: on ? color.brand : color.neutral300,
              }}
            >
              <Body size={14} colour={on ? color.brandDeep : color.neutral800}>{at}</Body>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

export function Count({ label, value, max, onChange, fewer, more }: {
  label: string; value: number; max: number; onChange: (n: number) => void; fewer: string; more: string;
}) {
  return (
    <View style={{ marginTop: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Body size={14} colour={color.text}>{label}</Body>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Stepper sign="−" label={fewer} onPress={() => onChange(Math.max(1, value - 1))} disabled={value <= 1} />
        <Heading size={20} style={{ minWidth: 28, textAlign: 'center' }}>{String(value)}</Heading>
        <Stepper sign="+" label={more} onPress={() => onChange(Math.min(max, value + 1))} disabled={value >= max} />
      </View>
    </View>
  );
}
