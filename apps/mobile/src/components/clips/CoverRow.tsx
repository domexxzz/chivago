import React from 'react';
import { Image, Pressable, View } from 'react-native';

import type { Still } from '../../clips/prepare.ts';
import { clock } from '../../clips/trim.ts';
import { t } from '../../i18n/locale.ts';
import { color } from '../../theme/index.ts';
import { Label } from '../Type.tsx';

/** Six moments from the part that is kept. One of them is what people see before they press play. */
export function CoverRow({
  choices, chosen, onChoose,
}: { choices: readonly Still[]; chosen: number; onChoose: (index: number) => void }) {
  if (choices.length === 0) return null;
  return (
    <View>
      <Label size={11} tracking={0.04} colour={color.neutral700} style={{ marginBottom: 8 }}>{t({ en: 'Cover', th: 'หน้าปก', zh: '封面' })}</Label>
      <View accessibilityRole="radiogroup" accessibilityLabel={t({ en: 'Cover', th: 'หน้าปก', zh: '封面' })} style={{ flexDirection: 'row', gap: 6 }}>
        {choices.map((still, i) => (
          <CoverChoice key={i} uri={still.uri} at={still.at} on={i === chosen} onPress={() => onChoose(i)} />
        ))}
      </View>
    </View>
  );
}

function CoverChoice({ uri, at, on, onPress }: { uri: string; at: number; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      aria-checked={on}
      accessibilityLabel={t({ en: `Cover at ${clock(at)}`, th: `หน้าปกที่ ${clock(at)}`, zh: `${clock(at)} 处的封面` })}
      style={({ pressed }) => ({
        flex: 1, maxWidth: 64, aspectRatio: 9 / 14, borderRadius: 12, padding: 2,
        borderWidth: 3, borderColor: on ? '#005BBB' : 'transparent', opacity: pressed ? 0.75 : 1,
      })}
    >
      <Image accessible={false} source={{ uri }} resizeMode="cover" style={{ width: '100%', height: '100%', borderRadius: 7, backgroundColor: '#0B3342' }} />
    </Pressable>
  );
}
