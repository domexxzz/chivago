/**
 * MAP STYLE: the ways to look at an island that has a drawing - its places,
 * its quests, the road map in 3D and in 2D, and the wind and current. One at
 * a time; places and quests on one map covered each other.
 *
 * IT WAS A ROW OF CHIPS AND IS NOW ONE BUTTON. Five styles is more than a row
 * can hold on a phone without wrapping onto a second line, and this sits on
 * top of the map: every line it takes is a line of island nobody can see. A
 * closed menu costs one line and says which style is on; the row cost two and
 * said the same thing.
 *
 * TWO OF THE FIVE ARE OFFERED. See `HIDDEN` below for which three are not and
 * why they are still written down here.
 */

import React from 'react';
import { Pressable, View } from 'react-native';
import { Check, ChevronDown, Flag, Layers, Map, MapPin, Rotate3d, Waves } from 'lucide-react-native';
import { color, gutter, shadow } from '../../theme/index.ts';
import { Body, Label } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';
import type { CoastalDriftPoint } from '../../components/coastal-drift.ts';

export type MapChoice = 'island' | 'quests' | 'map' | 'map2d' | 'drift';

/**
 * THE 2D MAP IS BUILT, and this is what is left of the promise that it would
 * be.
 *
 * It went into the menu first as a button to press, with the map to follow.
 * That left a gap between what the menu said and what the screen drew, and
 * the gap was the danger: a traveller who picked 2D and was handed the 3D map
 * without a word had been told something untrue by the app. So the menu said
 * so on screen, in a strip under itself, for exactly as long as the gap
 * lasted.
 *
 * `FlatSatelliteMap` closed it. The flag stays as a single switch, because
 * the honest thing to do if the flat map ever has to be pulled - a provider
 * that stops answering, a licence that changes - is to set this to false and
 * have the strip come back, rather than to quietly serve the 3D map under the
 * 2D name again.
 */
export const MAP_2D_READY = true;

const STYLES = [
  {
    value: 'island' as const,
    Icon: MapPin,
    label: { en: 'Places', th: 'สถานที่', zh: '地点' },
    spoken: { en: 'Places on the island', th: 'สถานที่บนเกาะ', zh: '岛上地点' },
  },
  {
    value: 'quests' as const,
    Icon: Flag,
    label: { en: 'Quests', th: 'เควสต์', zh: '任务' },
    spoken: { en: 'Quests on the island', th: 'เควสต์บนเกาะ', zh: '岛上任务' },
  },
  {
    value: 'map' as const,
    Icon: Rotate3d,
    label: { en: 'Map 3D', th: 'แผนที่ 3D', zh: '3D 地图' },
    spoken: { en: 'The island in three dimensions', th: 'แผนที่เกาะแบบสามมิติ', zh: '三维岛屿地图' },
  },
  {
    value: 'map2d' as const,
    Icon: Map,
    label: { en: 'Map 2D', th: 'แผนที่ 2D', zh: '2D 地图' },
    spoken: { en: 'Road map, flat, over satellite imagery', th: 'แผนที่ถนนแบบสองมิติ บนภาพถ่ายดาวเทียม', zh: '平面道路地图，卫星影像底图' },
  },
  {
    /*
      IT WAS CALLED "พยากรณ์ขยะลอย" - a forecast of floating rubbish - and
      that is not what the run computes. Its own `seeding` field says so:
      "uniform offshore grid; no observed debris mass". The particles start on
      an even grid offshore, not from rubbish anybody saw, so the answer is
      about where the current puts floating things ashore. That is a question
      about the sea, and it is one this model can honestly answer.
    */
    value: 'drift' as const,
    Icon: Waves,
    label: { en: 'Current', th: 'กระแสน้ำ', zh: '洋流' },
    spoken: { en: 'Wind & current', th: 'ลมและกระแสน้ำ', zh: '风与洋流' },
  },
];

/**
 * TAKEN OFF THE MENU, NOT OUT OF THE CODE.
 *
 * The map was asked to offer the two road maps and nothing else. The three
 * styles named here still work in full - `use-island.ts` still answers for
 * them, the island still draws, the drift still runs, and every test that
 * holds them honest still passes. They are simply not offered. Deleting them
 * would have thrown all of that away to arrive at the same screen, and the
 * screen is the only thing that was asked to change.
 *
 * To put one back: take its value out of this set. Nothing else moves. That
 * is the whole reason it is a set of values and not three deletions.
 */
const HIDDEN: ReadonlySet<MapChoice> = new Set<MapChoice>(['island', 'quests', 'drift']);

/** What the menu lists. `STYLES` stays whole, because it is what NAMES a style. */
const OFFERED = STYLES.filter((style) => !HIDDEN.has(style.value));

const MENU_TITLE = { en: 'Map style', th: 'สไตล์แผนที่', zh: '地图样式' };
const SOON = { en: 'Soon', th: 'เร็วๆ นี้', zh: '即将推出' };

export function ViewChoice({ activeMapChoice, setMapChoice, setSelectedDriftPoint }: {
  activeMapChoice: MapChoice;
  setMapChoice: (choice: MapChoice) => void;
  setSelectedDriftPoint: (point: CoastalDriftPoint | null) => void;
}) {
  const [open, setOpen] = React.useState(false);
  /*
    Looked up in STYLES, not in OFFERED: a style that is not on the menu can
    still be the one being drawn (`use-island.ts` falls back to 3D where there
    is no island), and the button has to name whatever that is. Naming it from
    the shortened list would have had the button lie about the screen.
  */
  const current = STYLES.find((style) => style.value === activeMapChoice) ?? OFFERED[0];
  const CurrentIcon = current.Icon;

  const choose = (value: MapChoice) => {
    setMapChoice(value);
    setSelectedDriftPoint(null);
    setOpen(false);
  };

  return (
    <View style={{ marginHorizontal: gutter, marginBottom: 8, zIndex: 30 }}>
      <Pressable
        onPress={() => setOpen((was) => !was)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        // The menu names itself out loud. Sighted eyes get the caption inside
        // the button; a screen reader would otherwise hear only the style.
        accessibilityLabel={`${t(MENU_TITLE)}: ${t(current.label)}`}
        style={{
          alignSelf: 'flex-start', maxWidth: 260, minHeight: 44,
          flexDirection: 'row', alignItems: 'center', gap: 9,
          paddingVertical: 6, paddingHorizontal: 13, borderRadius: 999,
          borderWidth: 1, borderColor: '#D1E8EE', backgroundColor: color.surface,
          ...shadow.sm,
        }}
      >
        <Layers size={16} color={color.brand} />
        <View style={{ flexShrink: 1 }}>
          <Label size={9} tracking={0.06} colour="#6B7F89">{t(MENU_TITLE)}</Label>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <CurrentIcon size={13} color={color.brandDeep} />
            <Body size={14} style={{ fontWeight: '700' }} colour={color.neutral800} numberOfLines={1}>{t(current.label)}</Body>
          </View>
        </View>
        <ChevronDown size={17} color={color.brand} style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }} />
      </Pressable>

      {activeMapChoice === 'map2d' && !MAP_2D_READY ? (
        <View style={{
          marginTop: 6, alignSelf: 'flex-start', maxWidth: 340,
          paddingVertical: 7, paddingHorizontal: 12, borderRadius: 13,
          borderWidth: 1, borderColor: '#F9E5A9', backgroundColor: '#FFF3D6',
        }}>
          <Body size={13} colour="#684B12">{t({
            en: 'The 2D map is not built yet. What you are looking at is still the 3D map.',
            th: 'แผนที่ 2D ยังไม่ได้ทำ ตอนนี้ที่เห็นอยู่ยังเป็นแผนที่ 3D',
            zh: '2D 地图尚未完成。您现在看到的仍是 3D 地图。',
          })}</Body>
        </View>
      ) : null}

      {open ? (
        <View
          accessibilityRole="menu"
          style={{
            position: 'absolute', top: 52, left: 0, minWidth: 234,
            padding: 6, borderRadius: 18, borderWidth: 1, borderColor: '#D1E8EE',
            backgroundColor: color.surface, ...shadow.card,
          }}
        >
          {OFFERED.map(({ value, Icon, label, spoken }) => {
            const on = value === activeMapChoice;
            const notReady = value === 'map2d' && !MAP_2D_READY;
            return (
              <Pressable
                key={value}
                onPress={() => choose(value)}
                accessibilityRole="menuitem"
                accessibilityState={{ selected: on }}
                accessibilityLabel={t(spoken)}
                style={{
                  minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10,
                  paddingVertical: 9, paddingHorizontal: 11, borderRadius: 13,
                  backgroundColor: on ? color.brandDeep : 'transparent',
                }}
              >
                <Icon size={16} color={on ? color.surface : color.brand} />
                <Body size={14} style={{ fontWeight: on ? '700' : '500', flex: 1 }} colour={on ? color.surface : color.neutral800}>{t(label)}</Body>
                {notReady ? (
                  <View style={{ paddingVertical: 2, paddingHorizontal: 7, borderRadius: 999, backgroundColor: on ? 'rgba(255,255,255,0.22)' : '#FFF3D6' }}>
                    <Label size={9} tracking={0.04} colour={on ? color.surface : '#684B12'}>{t(SOON)}</Label>
                  </View>
                ) : null}
                {on ? <Check size={15} color={color.surface} /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}
