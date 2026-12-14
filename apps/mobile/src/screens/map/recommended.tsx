/** The places the concierge recommended, named over the map until cleared. */

import { Pressable, View } from 'react-native';
import type { ScoredPlace } from '@chivago/core';
import { color, gutter } from '../../theme/index.ts';
import { Body, Heading } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';

export function RecommendedPlaces({ recommendedPlaces, onClearRecommendations }: {
  recommendedPlaces: ScoredPlace[];
  onClearRecommendations?: () => void;
}) {
  return (
    <View style={{ marginHorizontal: gutter, marginBottom: 10, padding: 12, borderRadius: 16, backgroundColor: '#EAF9F7', borderWidth: 1, borderColor: '#8FD8D3' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Heading size={14}>{t({ en: 'AI-recommended places', th: 'สถานที่ที่ AI แนะนำ', zh: 'AI 推荐地点' })}</Heading>
          <Body size={13} colour={color.neutral600} style={{ marginTop: 3 }}>{recommendedPlaces.map((place) => t(place.name)).join(' · ')}</Body>
        </View>
        <Pressable onPress={onClearRecommendations} accessibilityRole="button" accessibilityLabel={t({ en: 'Clear recommended markers', th: 'ล้างหมุดแนะนำ', zh: '清除推荐标记' })} style={{ minHeight: 36, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' }}>
          <Body size={13} colour={color.brand}>{t({ en: 'Clear', th: 'ล้าง', zh: '清除' })}</Body>
        </Pressable>
      </View>
    </View>
  );
}
