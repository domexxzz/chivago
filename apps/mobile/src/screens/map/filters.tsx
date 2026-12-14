/**
 * What narrows the map: the area, the layers, and the search with its
 * business chips.
 */

import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import type { AreaKey } from '@chivago/core';
import { setArea } from '../../state/area.ts';
import type { Async, LayerKey } from '../../state/store.tsx';
import type { Shop } from '../../api/shops.ts';
import { AreaSwitch } from '../../components/AreaSwitch.tsx';
import { LayerChips } from '../../components/SamuiMap.tsx';
import { color, gutter, onFill } from '../../theme/index.ts';
import { Body } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';
import { mapShopCategory } from './shop-category.ts';

export function MapFilters({
  area, layers, onToggleLayer, online, shops,
  shopSearch, setShopSearch, shopCategories, shopCategory, setShopCategory,
  shopMinRating, setShopMinRating, shopsOpenOnly, setShopsOpenOnly,
}: {
  area: { key: AreaKey };
  layers: Record<LayerKey, boolean>;
  onToggleLayer: (key: LayerKey) => void;
  online: boolean;
  shops: Async<Shop[]>;
  shopSearch: string;
  setShopSearch: (value: string) => void;
  shopCategories: string[];
  shopCategory: string;
  setShopCategory: (value: string) => void;
  shopMinRating: number;
  setShopMinRating: (value: number) => void;
  shopsOpenOnly: boolean;
  setShopsOpenOnly: (value: boolean) => void;
}) {
  return (
    <>
      <View
        style={{
          marginHorizontal: gutter,
          marginTop: 12,
          marginBottom: 4,
          padding: 8,
          backgroundColor: color.surface,
          borderRadius: 20,
          borderWidth: 1,
          borderColor: '#DCECEF',
          shadowColor: '#174B57',
          shadowOffset: { width: 0, height: 3 },
          shadowOpacity: 0.05,
          shadowRadius: 8,
          elevation: 1,
        }}
      >
        <AreaSwitch area={area.key} onChange={setArea} />
      </View>

      <View style={{ paddingTop: 4, paddingBottom: 8 }}>
        <LayerChips layers={layers} onToggle={(k) => onToggleLayer(k as LayerKey)} />
      </View>
      <View style={{ marginHorizontal: gutter, marginBottom: 10, backgroundColor: onFill.brand, borderRadius: 18, padding: 10 }}>
        <TextInput value={shopSearch} onChangeText={setShopSearch} placeholder={t({ en: 'Search places, services or categories', th: 'ค้นหาสถานที่ บริการ หรือประเภท', zh: '搜索地点、服务或类别' })} style={{ borderWidth: 1, borderColor: '#DCECEF', borderRadius: 12, padding: 9, color: '#123B64' }} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingTop: 8 }}>
          {['', ...shopCategories].map((category) => <Pressable key={category || 'all'} onPress={() => setShopCategory(category)} style={{ borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: shopCategory === category ? color.brand : '#EAF7FB' }}><Text style={{ color: shopCategory === category ? onFill.brand : '#123B64', fontSize: 12 }}>{category ? mapShopCategory(category) : t({ en: 'All businesses', th: 'ร้านค้าทั้งหมด', zh: '全部商家' })}</Text></Pressable>)}
          <Pressable onPress={() => setShopMinRating(shopMinRating ? 0 : 4)} style={{ padding: 6, backgroundColor: shopMinRating ? color.brand : '#EAF7FB', borderRadius: 14 }}><Text style={{ color: shopMinRating ? onFill.brand : '#123B64', fontSize: 12 }}>★ 4+</Text></Pressable>
          <Pressable onPress={() => setShopsOpenOnly(!shopsOpenOnly)} style={{ padding: 6, backgroundColor: shopsOpenOnly ? color.brand : '#EAF7FB', borderRadius: 14 }}><Text style={{ color: shopsOpenOnly ? onFill.brand : '#123B64', fontSize: 12 }}>{t({ en: 'Open now', th: 'เปิดอยู่', zh: '正在营业' })}</Text></Pressable>
        </ScrollView>
        {shops.loading && !shops.data ? <Body size={13}>{t({ en: 'Loading businesses…', th: 'กำลังโหลดร้านค้า...', zh: '正在加载商家…' })}</Body> : null}
        {/*
          Offline, "Try again" is a button that cannot work.

          The shop list is only cached for an area somebody has opened
          WITH a connection, so arriving at a new area offline leaves the
          fallback with no snapshot to return. The screen then said
          "Could not load businesses. Try again." in red, under a banner
          already explaining that the rest of the page came from cache -
          one failure described two ways, and the only offered action was
          a retry guaranteed to fail. Offline it now says what is
          actually true and what would fix it, and stays a flat note
          rather than an error: nothing is broken, the area was simply
          never saved.
        */}
        {shops.error ? (!online
          ? <Body size={13} colour="#684B12">{t({ en: 'No saved businesses for this area. Open it once with a connection to keep them offline.', th: 'ยังไม่ได้บันทึกร้านค้าของพื้นที่นี้ เปิดพื้นที่นี้ตอนมีสัญญาณหนึ่งครั้งเพื่อเก็บไว้ใช้ออฟไลน์', zh: '尚未保存此区域的商家。请在有网络时打开一次以离线保存。' })}</Body>
          : <Pressable onPress={shops.reload}><Body size={13} colour="#B91C1C">{t({ en: 'Could not load businesses. Try again.', th: 'โหลดร้านค้าไม่สำเร็จ · ลองใหม่', zh: '商家加载失败 · 请重试' })}</Body></Pressable>
        ) : null}
      </View>
    </>
  );
}
