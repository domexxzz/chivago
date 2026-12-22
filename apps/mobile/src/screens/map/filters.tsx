/**
 * What narrows the map: the area, the layers, and the search with its
 * business chips.
 *
 * IN A COLUMN IT FOLDS ITSELF AWAY. These three were written for a sheet
 * the width of a phone, where they are three rows. Dropped unchanged into
 * the 360-pixel column the wide layout gives the Map tab
 * (`side-panel.tsx`), they became a wall: a boxed area switcher, a row of
 * layer chips and a second search box with its own chip row, all of them
 * wider than the column, between the reader and the list of places they
 * came for. The second search box was the worst of it - the column already
 * has one at the top, over the same places and shops.
 *
 * So on a wide screen this is one row that says what it holds, and opens.
 * Nothing is removed and nothing moves: on a phone, where the sheet is the
 * full width and these are what the reader scrolls past on the way down,
 * it is exactly what it was.
 */

import React from 'react';
import { Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
/*
  `Settings`, not a sliders glyph. Three of lucide's filter icons -
  SlidersHorizontal among them - cannot be imported where the tests run;
  `test/lucide-names.test.ts` says why, and it caught this one.
*/
import { ChevronDown, ChevronRight, Settings } from 'lucide-react-native';
import type { AreaKey } from '@chivago/core';
import { setArea } from '../../state/area.ts';
import type { Async, LayerKey } from '../../state/store.tsx';
import type { Shop } from '../../api/shops.ts';
import { AreaSwitch } from '../../components/AreaSwitch.tsx';
import { LayerChips } from '../../components/SamuiMap.tsx';
import { color, gutter, onFill } from '../../theme/index.ts';
import { Label } from '../../components/Type.tsx';
import { usesSidePanel } from './side-panel.tsx';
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
  const { width } = useWindowDimensions();
  const folds = usesSidePanel(width);
  const [open, setOpen] = React.useState(false);

  const body = (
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

  if (!folds) return body;
  return (
    <View style={{ paddingTop: 10 }}>
      <Pressable
        onPress={() => setOpen((was) => !was)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={t({
          en: 'Area, layers and business search',
          th: 'พื้นที่ ชั้นข้อมูล และค้นหาร้านค้า',
          zh: '区域、图层与商家搜索',
        })}
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44,
          marginHorizontal: gutter, paddingHorizontal: 12, borderRadius: 14,
          borderWidth: 1, borderColor: color.neutral300, backgroundColor: color.surface,
        }}
      >
        <Settings size={16} color={color.brand} />
        <Label size={10} tracking={0.12} colour={color.neutral700} style={{ flex: 1 }}>
          {t({ en: 'AREA, LAYERS, BUSINESSES', th: 'พื้นที่ ชั้นข้อมูล ร้านค้า', zh: '区域 · 图层 · 商家' })}
        </Label>
        {open
          ? <ChevronDown size={16} color={color.neutral600} />
          : <ChevronRight size={16} color={color.neutral600} />}
      </Pressable>
      {open ? body : null}
    </View>
  );
}
