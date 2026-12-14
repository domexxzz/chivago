/** The Map tab as a list: this area's places by score, then its businesses. */

import { Pressable, View } from 'react-native';
import { Store } from 'lucide-react-native';
import { areaAverage, strings, weakestProvenance, type ScoredPlace } from '@chivago/core';
import type { Shop } from '../../api/shops.ts';
import { color, gutter, onFill, radius } from '../../theme/index.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { PlaceFeedRow } from '../../components/SamuiMap.tsx';
import { t } from '../../i18n/locale.ts';
import { mapShopCategory } from './shop-category.ts';

/**
 * The head of the list, and the one place an area average may be shown.
 *
 * WHY THE NUMBER IS HERE AND NOWHERE ELSE (docs/86 §9, answered in §11). Home
 * showed the island as a single 48/100 until the redesign took the card out.
 * Every per-place score renders the components and weights behind it, because
 * `healthy-score.ts` opens by saying a black-box wellness figure aimed at
 * travellers is a trust problem. A mean of those scores has no such breakdown:
 * there is no "how is this calculated?" for an island, only the list of places
 * that went into it. So the explanation of this number is the rows underneath
 * it, and it may only appear where those rows are.
 *
 * IT DESCRIBES WHAT IS ON SCREEN. `visible` is the filtered set, so filtering
 * the map changes the figure. A header that kept reporting the whole island
 * over a shortened list would be describing something the reader cannot see.
 *
 * AND IT CARRIES ITS WEAKEST INPUT, never "Live" borrowed from its best one.
 */
function AreaHeader({ visible }: { visible: ScoredPlace[] }) {
  const average = areaAverage(visible);
  return (
    <View style={{ paddingHorizontal: gutter, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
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
      {/*
        Nothing measured draws nothing at all. A dash or a 0 here would both
        read as a score, and `areaAverage` returns null rather than 0 for
        exactly that reason.
      */}
      {average === null ? null : (
        <Body size={13}>
          {t(strings.map.areaAverage(average))}
          {' · '}
          {t(strings.place.provenance[weakestProvenance(visible)])}
        </Body>
      )}
    </View>
  );
}

export function MapFeed({ visible, visibleShops, onOpenPlace, onOpenShop }: {
  visible: ScoredPlace[];
  visibleShops: Shop[];
  onOpenPlace: (id: string) => void;
  onOpenShop?: (id: string) => void;
}) {
  return (
    <View>
      <AreaHeader visible={visible} />
      {[...visible]
        .sort((a, b) => b.healthyScore - a.healthyScore)
        .map((p) => (
          <PlaceFeedRow key={p.id} place={p} onPress={() => onOpenPlace(p.id)} />
        ))}
      {visibleShops.map((shop) => <Pressable key={`shop-${shop.id}`} onPress={() => onOpenShop?.(shop.id)} style={{ marginHorizontal: gutter, marginBottom: 8, borderRadius: 14, backgroundColor: color.surface, padding: 12, flexDirection: 'row', gap: 10, alignItems: 'center' }}><Store color="#F77F00" /><View><Heading size={15}>{shop.name}</Heading><Body size={13}>{mapShopCategory(shop.category)} · {shop.rating === null ? t({ en: 'No reviews yet', th: 'ยังไม่มีรีวิว', zh: '还没有评价' }) : `★ ${shop.rating}`}</Body></View></Pressable>)}
    </View>
  );
}
