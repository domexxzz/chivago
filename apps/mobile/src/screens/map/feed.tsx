/** The Map tab as a list: this area's places by score, then its businesses. */

import { Pressable, View } from 'react-native';
import { Store } from 'lucide-react-native';
import { strings, type ScoredPlace } from '@chivago/core';
import type { Shop } from '../../api/shops.ts';
import { color, gutter, onFill, radius } from '../../theme/index.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { PlaceFeedRow } from '../../components/SamuiMap.tsx';
import { t } from '../../i18n/locale.ts';
import { mapShopCategory } from './shop-category.ts';

export function MapFeed({ visible, visibleShops, onOpenPlace, onOpenShop }: {
  visible: ScoredPlace[];
  visibleShops: Shop[];
  onOpenPlace: (id: string) => void;
  onOpenShop?: (id: string) => void;
}) {
  return (
    <View>
      <View style={{ paddingHorizontal: gutter, paddingVertical: 10 }}>
        <View
          style={{
            alignSelf: 'flex-start',
            backgroundColor: color.text,
            paddingVertical: 4,
            paddingHorizontal: 8,
            borderRadius: radius.sm,
          }}
        >
          <Label size={10} tracking={0.14} colour={onFill.text}>
            {t(strings.map.placesInArea(visible.length))}
          </Label>
        </View>
      </View>
      {[...visible]
        .sort((a, b) => b.healthyScore - a.healthyScore)
        .map((p) => (
          <PlaceFeedRow key={p.id} place={p} onPress={() => onOpenPlace(p.id)} />
        ))}
      {visibleShops.map((shop) => <Pressable key={`shop-${shop.id}`} onPress={() => onOpenShop?.(shop.id)} style={{ marginHorizontal: gutter, marginBottom: 8, borderRadius: 14, backgroundColor: color.surface, padding: 12, flexDirection: 'row', gap: 10, alignItems: 'center' }}><Store color="#F77F00" /><View><Heading size={15}>{shop.name}</Heading><Body size={13}>{mapShopCategory(shop.category)} · {shop.rating === null ? t({ en: 'No reviews yet', th: 'ยังไม่มีรีวิว', zh: '还没有评价' }) : `★ ${shop.rating}`}</Body></View></Pressable>)}
    </View>
  );
}
