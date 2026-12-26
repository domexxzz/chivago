/**
 * THE SEARCH BOX THAT SITS ON THE MAP, TOP LEFT.
 *
 * It was already possible to search this map - the box lived in the sheet
 * below it, under the layer chips, and filtered the pins in place. Two things
 * were wrong with that and neither was the filtering. It was BELOW the map,
 * so on a phone it was behind a drag; and it answered by changing what the
 * map showed rather than by saying what it found, so a search that matched
 * nothing looked exactly like a map with its layers off.
 *
 * This box answers with a LIST, over the map, and takes you to one thing.
 * `map/filters.tsx` keeps the filtering it always did; the two are different
 * questions and now look different.
 *
 * WHAT IT DOES NOT DO, and does not pretend to:
 *
 *   - no geocoder. Typing a street finds the businesses whose own address
 *     field contains it. See `search.ts` for why there is no Nominatim call
 *     in this app yet;
 *   - no saved places. That needs a record on the server tied to an account,
 *     and a star that silently forgets itself when somebody signs in on
 *     another phone is worse than no star;
 *   - no results for a query that found nothing. It says so, with the word
 *     that was typed, rather than showing an empty map.
 *
 * IT GETS ITS OWN ROW, above the style menu rather than beside it. The row
 * below holds the expand button, pinned right at a fixed offset so that it
 * hangs UNDER the style chip rather than next to it, and the maps are given
 * a matching clearance for it (`EXPAND_BUTTON_CLEAR_PX`). A box wide enough
 * to type into would have collided with that button on a phone, and widening
 * the row would have moved the button out from under the clearance. One row
 * each, and neither has to know about the other.
 */

import React from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { Clock, MapPin, Search, Store, X } from 'lucide-react-native';
import { placeLine, type ScoredPlace } from '@chivago/core';
import type { Shop } from '../../api/shops.ts';
import { color, gutter, onFill, shadow } from '../../theme/index.ts';
import { Body, Label } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';
import { mapShopCategory } from './shop-category.ts';
import { type HitPoint, type MapHit, searchMap } from './search.ts';

/**
 * The chips under the box.
 *
 * Each one is a SEARCH, not a filter: pressing it types its own term into the
 * box, which is why there is no "on" state to get out of sync with the pins.
 * `query` is matched against a business's category and a place's layer by the
 * same ranking every other search uses, so a chip can never find something
 * the typed word would not.
 */
const CHIPS: { key: string; query: string; label: { en: string; th: string; zh: string } }[] = [
  { key: 'stay', query: 'ที่พัก', label: { en: 'Stays', th: 'ที่พัก', zh: '住宿' } },
  { key: 'food', query: 'ร้านอาหาร', label: { en: 'Food', th: 'ร้านอาหาร', zh: '餐厅' } },
  { key: 'shop', query: 'ร้านขายของ', label: { en: 'Shopping', th: 'ของฝาก', zh: '购物' } },
  { key: 'guide', query: 'ไกด์นำเที่ยว', label: { en: 'Guides', th: 'ไกด์', zh: '导游' } },
  { key: 'rental', query: 'เช่ารถ', label: { en: 'Rentals', th: 'เช่ารถ', zh: '租车' } },
];

/** The box. */
const BOX_HEIGHT = 46;
/** The chip row under it: its own height, plus the gap above it. */
const CHIP_ROW_HEIGHT = 32 + 7;
/** Where the suggestions panel starts, measured from the top of the box. */
const PANEL_TOP = BOX_HEIGHT + CHIP_ROW_HEIGHT + 8;

const PLACEHOLDER = {
  en: 'Search a place, business or coordinates',
  th: 'ค้นหาสถานที่ ร้านค้า หรือพิกัด',
  zh: '搜索地点、商家或坐标',
};

/** What a hit calls itself, and the quieter line under it. */
export function hitTitle(hit: MapHit): string {
  if (hit.kind === 'place') return t(hit.place.name) || hit.place.short;
  if (hit.kind === 'shop') return hit.shop.name;
  return `${hit.lat.toFixed(5)}, ${hit.lng.toFixed(5)}`;
}

export function hitSubtitle(hit: MapHit): string {
  if (hit.kind === 'place') return t(placeLine(hit.place.meta)) || t(hit.place.blurb).slice(0, 60);
  if (hit.kind === 'shop') {
    const what = mapShopCategory(hit.shop.category);
    return hit.shop.address ? `${what} · ${hit.shop.address}` : what;
  }
  /*
    A pasted pair in GeoJSON order was read the only way it COULD be read,
    and the row says so. Moving somebody's pin silently is the one thing a
    coordinate search must never do - see `parseLatLng`.
  */
  return hit.swapped
    ? t({ en: 'Coordinates, read as longitude first', th: 'พิกัด อ่านแบบลองจิจูดขึ้นก่อน', zh: '坐标，按经度在前读取' })
    : t({ en: 'Coordinates', th: 'พิกัด', zh: '坐标' });
}

export interface MapSearchBarProps {
  places: readonly ScoredPlace[];
  shops: readonly Shop[];
  /** Only breaks ties between equally good matches. See `searchMap`. */
  here?: HitPoint | null;
  /** Past searches for THIS area, newest first. Owned by the screen. */
  history: readonly string[];
  onSubmitted: (query: string) => void;
  onClearHistory: () => void;
  onPick: (hit: MapHit) => void;
  /** Whether the list under the box is open, each time that changes. */
  onShowing?: (showing: boolean) => void;
}

export function MapSearchBar({
  places, shops, here, history, onSubmitted, onClearHistory, onPick, onShowing,
}: MapSearchBarProps) {
  const [query, setQuery] = React.useState('');
  const [open, setOpen] = React.useState(false);

  const hits = React.useMemo(
    () => searchMap(query, { places, shops, here }),
    [query, places, shops, here],
  );

  const typed = query.trim().length > 0;
  /*
    An empty box offers the history; a typed one offers results. Both hang
    off the same panel so the box never jumps as it changes between them.
  */
  const showing: 'hits' | 'history' | 'empty' | null = !open
    ? null
    : typed
      ? (hits.length > 0 ? 'hits' : 'empty')
      : (history.length > 0 ? 'history' : null);

  const isShowing = showing !== null;
  React.useEffect(() => {
    onShowing?.(isShowing);
    return () => onShowing?.(false);
  }, [isShowing, onShowing]);

  const take = (hit: MapHit) => {
    onSubmitted(query);
    setOpen(false);
    onPick(hit);
  };

  const rerun = (text: string) => {
    setQuery(text);
    // Stays open: a remembered query is a starting point, and its results
    // are what the person came back for.
    setOpen(true);
  };

  const clear = () => {
    setQuery('');
    setOpen(true);
  };

  return (
    <View style={{ marginHorizontal: gutter, marginBottom: 8, zIndex: 40, maxWidth: 420 }}>
      <View
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 8, height: BOX_HEIGHT,
          paddingLeft: 13, paddingRight: 6, borderRadius: 999,
          borderWidth: 1, borderColor: '#D1E8EE', backgroundColor: color.surface,
          ...shadow.sm,
        }}
      >
        <Search size={17} color={color.brand} />
        <TextInput
          value={query}
          onChangeText={(text) => { setQuery(text); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onSubmitEditing={() => {
            // Enter takes the best answer, which is the first row - the same
            // thing tapping it does. It must not merely close the list.
            if (hits[0]) take(hits[0]);
          }}
          placeholder={t(PLACEHOLDER)}
          placeholderTextColor={color.neutral600}
          accessibilityLabel={t(PLACEHOLDER)}
          returnKeyType="search"
          style={{
            flex: 1, paddingVertical: 10, fontSize: 14, color: color.neutral800,
            // react-native-web draws a focus ring on the input AND on the row
            // around it; one of them has to go and the row's is the visible one.
            ...(({ outlineStyle: 'none' }) as object),
          }}
        />
        {typed ? (
          <Pressable
            onPress={clear}
            accessibilityRole="button"
            accessibilityLabel={t({ en: 'Clear search', th: 'ล้างคำค้นหา', zh: '清除搜索' })}
            style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' }}
          ><X size={16} color={color.neutral600} /></Pressable>
        ) : null}
      </View>

      {/*
        The chips type into the box rather than toggling a filter, so they
        are always offered - including while a search is open, where they are
        the fastest way to start a different one.
      */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ height: CHIP_ROW_HEIGHT, flexGrow: 0 }}
        contentContainerStyle={{ gap: 6, paddingTop: 7, paddingRight: 8 }}
      >
        {CHIPS.map((chip) => (
          <Pressable
            key={chip.key}
            onPress={() => rerun(chip.query)}
            accessibilityRole="button"
            accessibilityLabel={t(chip.label)}
            style={{
              minHeight: 32, justifyContent: 'center',
              paddingHorizontal: 12, borderRadius: 999,
              borderWidth: 1, borderColor: '#D1E8EE',
              backgroundColor: color.surface, ...shadow.sm,
            }}
          >
            <Body size={13} colour={color.neutral800} style={{ fontWeight: '600' }}>{t(chip.label)}</Body>
          </Pressable>
        ))}
      </ScrollView>

      {showing ? (
        <View
          accessibilityRole="menu"
          /*
            ABSOLUTE, AND THAT IS NOT A STYLING CHOICE.

            This panel hangs over the map, and the map's own controls are
            pushed clear of the app's chrome by measuring how tall that
            chrome is (`barHeight` in MapScreen, which becomes
            `--cg-inset-top`). A panel that took part in the layout would
            make the chrome 300 pixels taller the moment somebody typed, and
            MapLibre's zoom buttons would walk down the screen and back up
            again on every keystroke.

            `PANEL_TOP` is the box plus the chip row beneath it. Both have
            fixed heights a few lines above, which is what lets this be a
            constant instead of a measurement.
          */
          style={{
            position: 'absolute', top: PANEL_TOP, left: 0, right: 0,
            borderRadius: 18, overflow: 'hidden',
            borderWidth: 1, borderColor: '#D1E8EE',
            backgroundColor: color.surface, ...shadow.card,
          }}
        >
          {showing === 'empty' ? (
            <View style={{ padding: 14 }}>
              <Body size={13} colour={color.neutral700}>
                {t({
                  en: `Nothing here matches “${query.trim()}”.`,
                  th: `ไม่พบ “${query.trim()}” ในพื้นที่นี้`,
                  zh: `这一带没有符合“${query.trim()}”的结果。`,
                })}
              </Body>
              {/*
                Said once, where it matters, rather than in a help page: the
                app has no address database, so "no results" and "we cannot
                look up addresses" are two different answers and this is the
                moment they get confused.
              */}
              <Body size={13} colour={color.neutral600} style={{ marginTop: 4 }}>
                {t({
                  en: 'Places and businesses on this island only — street addresses are not looked up.',
                  th: 'ค้นเฉพาะสถานที่และร้านค้าบนเกาะนี้ · ยังค้นหาที่อยู่ตามถนนไม่ได้',
                  zh: '仅搜索本岛的地点与商家 · 暂不支持按街道地址查找。',
                })}
              </Body>
            </View>
          ) : null}

          {showing === 'history' ? (
            <>
              <View style={{
                flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                paddingHorizontal: 14, paddingTop: 11, paddingBottom: 3,
              }}>
                <Label size={9} tracking={0.06} colour="#6B7F89">
                  {t({ en: 'Recent', th: 'ค้นหาล่าสุด', zh: '最近搜索' })}
                </Label>
                <Pressable
                  onPress={onClearHistory}
                  accessibilityRole="button"
                  accessibilityLabel={t({ en: 'Clear recent searches', th: 'ล้างประวัติการค้นหา', zh: '清除最近搜索' })}
                  style={{ minHeight: 28, justifyContent: 'center', paddingHorizontal: 4 }}
                >
                  <Body size={13} colour={color.brand}>{t({ en: 'Clear', th: 'ล้าง', zh: '清除' })}</Body>
                </Pressable>
              </View>
              {history.map((text) => (
                <Pressable
                  key={text}
                  onPress={() => rerun(text)}
                  accessibilityRole="menuitem"
                  accessibilityLabel={text}
                  style={{
                    minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10,
                    paddingHorizontal: 14, paddingVertical: 8,
                  }}
                >
                  <Clock size={15} color={color.neutral600} />
                  <Body size={14} colour={color.neutral800} numberOfLines={1}>{text}</Body>
                </Pressable>
              ))}
            </>
          ) : null}

          {showing === 'hits' ? hits.map((hit) => {
            const Icon = hit.kind === 'shop' ? Store : MapPin;
            return (
              <Pressable
                key={hit.id}
                onPress={() => take(hit)}
                accessibilityRole="menuitem"
                accessibilityLabel={`${hitTitle(hit)}, ${hitSubtitle(hit)}`}
                style={{
                  minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 11,
                  paddingHorizontal: 14, paddingVertical: 9,
                }}
              >
                <View style={{
                  width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: hit.kind === 'shop' ? '#EAF7FB' : onFill.brand,
                }}>
                  <Icon size={15} color={color.brandDeep} />
                </View>
                <View style={{ flex: 1 }}>
                  <Body size={14} colour={color.neutral800} style={{ fontWeight: '700' }} numberOfLines={1}>{hitTitle(hit)}</Body>
                  <Body size={13} colour={color.neutral600} numberOfLines={1}>{hitSubtitle(hit)}</Body>
                </View>
              </Pressable>
            );
          }) : null}
        </View>
      ) : null}
    </View>
  );
}
