/**
 * The phone's bar: two tabs, the way to the clips, two tabs.
 *
 * COLLECT HAS NO CELL HERE. It is a part of the Game tab, in the row at the
 * top of that page (`GameSections.tsx`), and Game stays lit while the reader
 * is in it. The wide rail had already moved it behind My Backpack. Local Picks
 * keeps a cell because nothing else on a phone leads to it.
 *
 * THE BUTTON IS ALWAYS IN THE MIDDLE, so no tab moves from one page to the
 * next. Where a page leaves room for it, it stands up in a dip with the page
 * showing through round it. Where something of the page's own would be under
 * it (the map's card, a live SOS) it sits down inside a straight bar.
 *
 * Only a phone draws this. From `WIDE_TABS_AT` the app draws `NavigationRail`.
 */

import React from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Gamepad2, House, Map as MapIcon, Store, type LucideIcon } from 'lucide-react-native';
import { strings } from '@chivago/core';

import { t } from '../i18n/locale.ts';
import type { TabKey } from '../state/store.tsx';
import { layout } from '../theme/index.ts';
import { ClipsDoor, type ClipsWay } from './ClipsDoor.tsx';
import { MenuIcon, type MenuIconKey } from './MenuIcon.tsx';
import { Label } from './Type.tsx';
import { DIP, GAP, RISE, topEdge } from './tab-bar-shape.ts';

const HEIGHT = layout.tabBarHeight + 8;
/** Over a straight bar, only what its soft edge needs. */
const EDGE = 6;
const LIT = '#005BBB';
const UNLIT = '#52749D';

interface Tab {
  key: string;
  label: string;
  /**
   * The drawing the tab wears, from the same pack as the rail and Home's
   * doors (owner's call, 21 December - the bar was outlines from 16 December).
   * The lit tab is told by the mark over it and its label, not by tinting a
   * drawing.
   */
  art?: MenuIconKey;
  /** The outline a tab falls back to without a drawing. */
  Icon: LucideIcon;
  selected: boolean;
  onPress: () => void;
}

export function TabBar({
  active, onChange, onOpenLocalPicks, localPicksActive = false, clips, raised,
}: {
  active: TabKey;
  onChange: (tab: TabKey) => void;
  onOpenLocalPicks: () => void;
  localPicksActive?: boolean;
  clips: ClipsWay;
  /** Whether the button stands up out of the bar. It does on every page; a live SOS sits it down. */
  raised: boolean;
}) {
  const { width } = useWindowDimensions();
  const over = raised ? RISE : EDGE;
  const edge = topEdge(width, raised);
  const on = (...tabs: TabKey[]) => !localPicksActive && tabs.includes(active);
  const left: Tab[] = [
    { key: 'home', label: t(strings.tabs.home), art: 'home', Icon: House, selected: on('home'), onPress: () => onChange('home') },
    { key: 'map', label: t(strings.tabs.map), art: 'map', Icon: MapIcon, selected: on('map'), onPress: () => onChange('map') },
  ];
  const right: Tab[] = [
    { key: 'game', label: t({ en: 'Game', th: 'เกม', zh: '游戏' }), art: 'game-and-quest', Icon: Gamepad2, selected: on('quests', 'game'), onPress: () => onChange('quests') },
    { key: 'local-picks', label: t({ en: 'Local Picks', th: 'ร้านเด็ด', zh: '本地精选' }), art: 'local-picks', Icon: Store, selected: localPicksActive, onPress: onOpenLocalPicks },
  ];
  const cell = ({ key, ...tab }: Tab) => <TabCell key={key} over={over} {...tab} />;
  return (
    /*
      As tall as the button standing up, and pulled up over the page by as much
      as the dip is deep, so it is the page that shows through the dip. All of
      the button is inside these bounds: Android hears no press outside them.
    */
    <View style={[styles.bar, { height: over + HEIGHT, marginTop: -(over + (raised ? DIP : 0)) }]}>
      <View style={styles.shape}>
        <Svg width={width} height={over + HEIGHT} viewBox={`0 ${-over} ${width} ${over + HEIGHT}`}>
          {/* The shadow, as strokes: a box shadow would be square across the dip. */}
          <Path d={edge} fill="none" stroke={LIT} strokeOpacity={0.04} strokeWidth={10} />
          <Path d={edge} fill="none" stroke={LIT} strokeOpacity={0.06} strokeWidth={5} />
          <Path d={`${edge}V${HEIGHT}H0Z`} fill="#FFFFFF" />
          <Path d={edge} fill="none" stroke="#D4E0EC" strokeWidth={layout.ruleHair} />
        </Svg>
      </View>
      {left.map(cell)}
      <View style={styles.middle}>
        <View style={styles.floor} />
        <ClipsDoor raised={raised} over={over} {...clips} />
      </View>
      {right.map(cell)}
    </View>
  );
}

function TabCell({ label, art, Icon, selected, onPress, over }: Omit<Tab, 'key'> & { over: number }) {
  const ink = selected ? LIT : UNLIT;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      // `aria-selected`, not `accessibilityState`: react-native-web no longer
      // turns the latter into anything, so the lit tab was only a colour to a
      // screen reader.
      aria-selected={selected}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.cell, { marginTop: over, opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={[styles.mark, { backgroundColor: selected ? LIT : 'transparent' }]} />
      {art
        ? <MenuIcon name={art} size={layout.tabIconSize} />
        : <Icon size={layout.tabIconSize} color={ink} strokeWidth={selected ? 2.3 : 1.8} />}
      <Label size={10} tracking={0.02} colour={ink} numberOfLines={1} style={{ width: '100%', textAlign: 'center', fontWeight: selected ? '700' : '500', textTransform: 'none' }}>
        {label}
      </Label>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', zIndex: 2, pointerEvents: 'box-none' },
  shape: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, pointerEvents: 'none' },
  middle: { width: GAP, alignItems: 'center', pointerEvents: 'box-none' },
  /** Takes a press that just misses the button. The page goes on under here, where nobody can see what they would open. */
  floor: { position: 'absolute', left: 0, right: 0, bottom: 0, height: HEIGHT },
  cell: { flex: 1, minWidth: 0, height: HEIGHT, alignItems: 'center', justifyContent: 'flex-end', gap: layout.tabLabelGap, paddingHorizontal: 1, paddingBottom: 13 },
  /** On the bar's own edge, over the lit tab. */
  mark: { position: 'absolute', top: 0, width: 28, height: 3, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
});
