/**
 * The places and services in this area, as one sideways rail with a filter
 * above it, nearest first once there is a position.
 */

import React from 'react';
import { Image, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { featuredFirst, hasFeatured, nearestFirst, strings, type ScoredPlace } from '@chivago/core';
import { photoUri } from '../../api/photos.ts';
import { SHOP_CATEGORIES, type Shop } from '../../api/shops.ts';
import { shopCategoryLabel } from '../../components/ShopCategory.tsx';
import { useHere } from '../../state/here.ts';
import { color, gutter, onFill } from '../../theme/index.ts';
import { Body, Label } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';
import { type Async } from './summary.ts';
import { ShopCard, PlaceCard } from './cards.tsx';
import { SectionHead } from './sections.tsx';

/**
 * What the row is actually ordered by, said plainly.
 *
 * A pinned place sits ahead of the distance order (featured.ts), so once one
 * is in the row the head must stop claiming the row is simply nearest-first.
 * Without a position there is no distance order to name at all, so only the
 * pin is worth saying; with neither, the head says nothing rather than
 * naming an order it cannot vouch for.
 */
function noteForOrder(pinned: boolean, located: boolean): string | undefined {
  if (pinned) return t(located ? strings.place.featuredThenNearest : strings.place.featuredFirstOnly);
  return located ? t(strings.place.nearestFirst) : undefined;
}

export function Places({
  places, shops, onOpenMap, onOpenPlace, onOpenShop, onOpenLocalPicks,
}: { places: Async<ScoredPlace[]>; shops: Async<Shop[]>; onOpenMap: () => void; onOpenPlace: (id: string) => void; onOpenShop: (id: string) => void; onOpenLocalPicks?: () => void }) {
  const { width } = useWindowDimensions();
  // This is a rail, never a grid. Fixed, readable cards keep every result on
  // one horizontal line and let touch and trackpad users keep
  // moving right through the complete list without a second row appearing.
  const cardWidth = width < 420 ? Math.min(280, width - gutter * 2 - 24) : width < 900 ? 280 : 300;
  const categories = [...new Set([...SHOP_CATEGORIES, 'กีฬาและนันทนาการ', ...(shops.data ?? []).map(shop => shop.category)])];
  const served = places.data ?? [];
  const [kind, setKind] = React.useState<'all' | 'places' | 'shops'>('all');
  const [shopCategory, setShopCategory] = React.useState<string>('');
  // ONE position for the whole row. A card that asked for its own would take
  // a fix per place, and the row would answer the same question five times.
  const here = useHere();
  // Nearest first once there is a position, and the server's order until
  // then. The head says which of the two you are looking at, because an
  // order that changes when somebody walks two streets is a claim, and every
  // other number on this screen names itself.
  // Nearest first, then the pinned place lifted to the front of that order
  // (featured.ts). The head below stops saying "nearest first" when one is
  // pinned, because by then it would not be true.
  const list = React.useMemo(() => featuredFirst(nearestFirst(served, here)), [served, here]);
  const pinned = React.useMemo(() => hasFeatured(list), [list]);

  // Warm the photographs while there is signal: the place screen at the
  // mangrove opens off the cache, not off a stalled request. Keyed to the
  // SERVED list, not the sorted one - the set to warm is the same set whichever
  // end of it is on the left, and keying it to the sorted array would fetch
  // them all again the moment a position arrived.
  React.useEffect(() => {
    for (const p of served) if (p.photo) void Image.prefetch(photoUri(p.photo.url)).catch(() => {});
  }, [served]);

  const shownPlaces = kind === 'shops' ? [] : list;
  const shownShops = kind === 'places' ? [] : (shops.data ?? []).filter((shop) => !shopCategory || shop.category === shopCategory);
  const loading = (kind !== 'shops' && places.loading) || (kind !== 'places' && shops.loading);
  return (
    <View style={{ paddingTop: 26 }}>
      <SectionHead
        en="Places in this area"
        th="สถานที่ในพื้นที่นี้"
        zh="这一带的地点"
        note={noteForOrder(pinned, here !== null)}
        /*
          Services has a screen of its own now; places still belong to the
          map. One head, two destinations, because "see all" over a list of
          shops that lands on a map answers a different question.
        */
        onSeeAll={kind === 'shops' && onOpenLocalPicks ? onOpenLocalPicks : onOpenMap}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: gutter, gap: 8, paddingBottom: 4 }}>
        {([['all', { en: 'All', th: 'ทั้งหมด', zh: '全部' }], ['places', { en: 'Places', th: 'สถานที่', zh: '地点' }], ['shops', { en: 'Services', th: 'สถานบริการ', zh: '服务' }]] as const).map(([value, label]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: kind === value }} onPress={() => setKind(value)} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: kind === value ? color.brand : color.bg }}><Text style={{ color: kind === value ? onFill.brand : color.text, fontSize: 12, fontWeight: '700' }}>{t(label)}</Text></Pressable>)}
      </ScrollView>
      {kind === 'shops' ? <View style={{ paddingTop: 10 }}>
        <Label size={11} colour={color.text} style={{ paddingHorizontal: gutter, paddingBottom: 6 }}>{t({ en: 'Service category', th: 'ประเภทบริการ', zh: '服务类别' })}</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: gutter, gap: 8 }}>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: !shopCategory }} onPress={() => setShopCategory('')} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: !shopCategory ? color.brand : color.bg }}><Text style={{ color: !shopCategory ? onFill.brand : color.text, fontSize: 12, fontWeight: '700' }}>{t({ en: 'All', th: 'ทั้งหมด', zh: '全部' })}</Text></Pressable>
          {categories.map((category) => <Pressable key={category} accessibilityRole="button" accessibilityState={{ selected: shopCategory === category }} onPress={() => setShopCategory(category)} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: shopCategory === category ? color.brand : color.bg }}><Text style={{ color: shopCategory === category ? onFill.brand : color.text, fontSize: 12, fontWeight: '700' }}>{shopCategoryLabel(category)}</Text></Pressable>)}
        </ScrollView>
      </View> : null}
      {places.error && kind !== 'shops' ? <Pressable onPress={places.reload} style={{ paddingHorizontal: gutter, paddingTop: 8 }}><Body size={13} colour={color.coral}>{t({ en: 'Could not load places. Try again.', th: 'โหลดสถานที่ไม่สำเร็จ · ลองใหม่', zh: '地点加载失败 · 请重试' })}</Body></Pressable> : null}
      {shops.error && kind !== 'places' ? <Pressable onPress={shops.reload} style={{ paddingHorizontal: gutter, paddingTop: 8 }}><Body size={13} colour={color.coral}>{t({ en: 'Could not load services. Try again.', th: 'โหลดบริการไม่สำเร็จ · ลองใหม่', zh: '服务加载失败 · 请重试' })}</Body></Pressable> : null}
      {loading ? <Body size={13} style={{ paddingHorizontal: gutter, paddingTop: 8 }}>{t({ en: 'Loading this area…', th: 'กำลังโหลดข้อมูลในพื้นที่...', zh: '正在加载这一带的信息…' })}</Body> : null}
      {shownPlaces.length || shownShops.length ? (
      <ScrollView
        testID="places-horizontal-list"
        horizontal
        directionalLockEnabled
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: gutter, gap: 16, paddingVertical: 16, alignItems: 'stretch' }}
      >
        {shownPlaces.map((p) => (
          <PlaceCard key={p.id} width={cardWidth} place={p} here={here} onPress={() => onOpenPlace(p.id)} />
        ))}
        {shownShops.map((shop) => <ShopCard key={shop.id} width={cardWidth} shop={shop} onPress={() => onOpenShop(shop.id)} />)}
      </ScrollView>
      ) : !loading && !places.error && !shops.error ? <Body style={{ padding: 24, marginHorizontal: gutter, marginTop: 16, borderRadius: 20, backgroundColor: color.surface, borderWidth: 1, borderColor: color.neutral200, textAlign: 'center' }} colour={color.neutral700}>{kind === 'shops' ? (shopCategory ? t({ en: `No ${shopCategoryLabel(shopCategory)} services in this area yet.`, th: `ยังไม่มีบริการประเภท${shopCategoryLabel(shopCategory)}ในพื้นที่นี้`, zh: `这一带还没有${shopCategoryLabel(shopCategory)}服务。` }) : t({ en: 'No services in this area yet.', th: 'ยังไม่มีสถานบริการในพื้นที่นี้', zh: '这一带还没有服务。' })) : kind === 'places' ? t({ en: 'No places in this area yet.', th: 'ยังไม่มีสถานที่ในพื้นที่นี้', zh: '这一带还没有地点。' }) : t({ en: 'No places or services in this area yet.', th: 'ยังไม่มีสถานที่หรือบริการในพื้นที่นี้', zh: '这一带还没有地点或服务。' })}</Body> : null}
    </View>
  );
}
