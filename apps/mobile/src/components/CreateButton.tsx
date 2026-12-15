/**
 * The way to post a clip, on both shapes of the navigation.
 *
 * IT IS NOT A TAB. It opens the composer and the composer is left again, so
 * nothing stays lit behind it, and a screen reader is told "button" where its
 * neighbours are "tab". It is also the only filled shape on the bar, because
 * it is the only thing there that makes something rather than going somewhere.
 *
 * The bar's own note says six cells are one too many for a 375 point phone. It
 * holds here because this one needs no words to be understood: it keeps a
 * short label for whoever wants it, and the plus carries the meaning.
 */

import React from 'react';
import { Pressable, View } from 'react-native';
import { Plus } from 'lucide-react-native';

import { t } from '../i18n/locale.ts';
import { color, layout } from '../theme/index.ts';
import { Label } from './Type.tsx';

const BLUE = '#005BBB';
const name = () => t({ en: 'Post a clip', th: 'ลงคลิป', zh: '发布短片' });

export function CreateCell({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={name()}
      style={{ flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2, paddingTop: 5, gap: layout.tabLabelGap }}
    >
      {({ pressed }) => (
        <>
          <View style={{ height: layout.tabIconSize - 3, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 42, height: 28, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? '#004A99' : BLUE, transform: [{ scale: pressed ? 0.94 : 1 }] }}>
              <Plus size={20} color="#FFFFFF" strokeWidth={3} />
            </View>
          </View>
          <Label size={10} tracking={0.02} colour={BLUE} numberOfLines={1} style={{ width: '100%', textAlign: 'center', fontWeight: '700' }}>
            {t({ en: 'Post', th: 'ลงคลิป', zh: '发布' })}
          </Label>
          {/* The tabs keep a line here for the lit one. Without it this label sits lower than its neighbours. */}
          <View style={{ height: 3.5, marginTop: 1 }} />
        </>
      )}
    </Pressable>
  );
}

export function CreateOnRail({ expanded, onPress }: { expanded: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={name()}
      style={({ pressed }) => ({
        minHeight: 48, marginBottom: 14, borderRadius: 18, paddingHorizontal: expanded ? 14 : 0,
        flexDirection: expanded ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: expanded ? 8 : 2,
        borderWidth: 1.5, borderColor: BLUE, backgroundColor: pressed ? color.brandSoft : '#FFFFFF',
      })}
    >
      <Plus size={20} color={BLUE} strokeWidth={2.8} />
      <Label size={expanded ? 11 : 10} tracking={0.02} colour={BLUE} style={{ fontWeight: '700' }}>
        {expanded ? name() : t({ en: 'Post', th: 'ลงคลิป', zh: '发布' })}
      </Label>
    </Pressable>
  );
}
