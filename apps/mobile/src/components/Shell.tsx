/**
 * App shell: tab bar, push-screen header, toast, and the global SOS banner.
 */

import React from 'react';
import { Animated, Image, PanResponder, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { Backpack, ChevronLeft, CirclePlus, ClipboardList, House, Leaf, Map as MapIcon, PawPrint, ShieldCheck, Sparkles, UserRound, Users } from 'lucide-react-native';
import { strings } from '@chivago/core';
import { IS_CIVICLINK } from '../config/civiclink.ts';
import { color, gutter, headerGutter, layout, motion, onFill, platformShadow, radius, ruleStrong, ruleStrongTop, shadow } from '../theme/index.ts';
import { Body, Heading, Label, Thai } from './Type.tsx';
import { IconButton } from './Button.tsx';
import { LAUNCHER_WIDTH, dockedLauncherPoint, restingLauncherPoint, snapLauncherPoint } from './launcher-position.ts';
import { useKeepClear } from '../state/keep-clear.ts';

/**
 * Declared in state/store.tsx and re-exported here rather than written twice.
 *
 * It WAS written twice - the same union in both files, with nothing keeping
 * them equal. Adding Home meant editing both, which is exactly the moment two
 * copies of one fact start to disagree.
 */
export type { TabKey } from '../state/store.tsx';
import type { TabKey } from '../state/store.tsx';
import { t } from '../i18n/locale.ts';
import { useArea } from '../state/area.ts';
import travelHero from '../../assets/chivago-travel-hero-v2.png';
import aiGuideRobot from '../../assets/chivargo-ai-robot-v1.png';
/*
  ONE SET OF SEVEN, not six renders and a line icon.

  These replace `menu-*-3d-v1.png`. Six of the menu's cells wore a 3D
  render and Games & Quests wore a leaf outline, because no quest art had
  ever been drawn - and on a wide rail, where all seven are seen together,
  the odd one out was the first thing the eye found. See `MenuIcon.tsx`.
*/
import { MenuIcon, type MenuIconKey } from './MenuIcon.tsx';

const TAB_ICONS = {
  home: House, map: MapIcon, quests: Leaf, game: PawPrint,
} as const;

type PrimaryTabKey = Exclude<TabKey, 'safety'>;
const RAIL_TAB_ORDER: PrimaryTabKey[] = ['home', 'map', 'quests', 'game'];

/** Which drawn icon each primary cell wears. See `MenuIcon.tsx`. */
const RAIL_MENU_ICONS: Record<PrimaryTabKey, MenuIconKey> = {
  home: 'home', map: 'map', quests: 'game-and-quest', game: 'my-backpack',
};

/**
 * Global door to Chivar Bot. It floats above, never inside, the
 * five-tab contract.
 *
 * FLOATING ABOVE THE TAB BAR IS NOT THE SAME AS FLOATING ABOVE NOTHING.
 *
 * At `bottom: 82` this sat on top of the rightmost door in Home's door row
 * and swallowed every tap meant for it. Measured on production at 375x812,
 * scrolled to the top, which is where somebody opening the app lands:
 *
 *   Chivar Bot x 289-359   y 652-730
 *   door row               y 700-796, six doors of 59
 *   last door  x 306-365 - inside the guide's x range from edge to edge
 *
 *   elementFromPoint on that door's icon returned "Open Chivar Bot".
 *   Scrolled down 120 it returned "Summon", so the door was never broken;
 *   it was covered, on the one screen position nobody has to scroll to.
 *
 * This is older than the door it was found on. With five doors they were 71
 * wide, which put the last one at x 294-365 and its centre at 329 - inside
 * 289-359 as well. `Deals` was unreachable there in the same way and nobody
 * noticed, because the same marketplace has a card lower down the screen.
 *
 * `bottom: 120` lifts it to y 614-692, clear of the row by 8. It then covers
 * 48 of the 212 points of the "see every place" link below the score, which
 * leaves 164 of that link tappable: a wide control losing its right quarter,
 * in exchange for a 59-wide door that had nothing left at all.
 *
 * THE NUMBER DID NOT HOLD, and could not. It counts up from the bottom of the
 * window while the doors are laid out down from the top, so a taller phone
 * put the button back on them: Deals at 412x915 and 430x932, Community at
 * 628x915. The number is now only where it rests when nothing is in the
 * way. A screen with something it must not cover names those bands
 * (`state/keep-clear.ts`; Home names its doors and the link over them), and
 * the button rests just above or below them - see `restingLauncherPoint`.
 * A place the traveller dragged it to is theirs, and is never moved for them.
 *
 * AND ON A PHONE IT RESTS AGAINST THE EDGE (UX review item 2). Kept off the
 * bands it still covered something on four of five tabs at 390x844: the
 * conditions card on Home, the score box and the map credit on Map, two quest
 * cards on Game, a shop's Details on Local Picks. Game and Local Picks are
 * stacked cards with no gap 78 tall, so no band could have helped. Docked,
 * DOCK_PEEK of it shows and it covers the outer edge of a card, not its text.
 * The first tap brings it out, the second opens Chivar Bot, and left alone it
 * tucks back in. The bands still choose its height. A wide screen has room
 * beside the content and never docks.
 */
/** How long it stays out after a tap brings it from the edge, before it tucks back in. */
const REDOCK_AFTER_MS = 4000;

export function AiGuideButton({ onPress, wide = false }: { onPress: () => void; wide?: boolean }) {
  const { width, height } = useWindowDimensions();
  const position = React.useRef(new Animated.ValueXY()).current;
  /** Where it sits when it is out. Docked, it is drawn past this point's side. */
  const point = React.useRef({ x: 0, y: 0 });
  const dragged = React.useRef(false);
  const grabbedAt = React.useRef({ x: 0, y: 0 });
  // Phones only: a wide screen has room beside the content, and nothing to dock away from.
  const [docked, setDocked] = React.useState(!wide);
  const redock = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const drawnAt = React.useCallback((isDocked: boolean) => (
    isDocked ? dockedLauncherPoint(point.current, width) : point.current
  ), [width]);
  const slide = React.useCallback((isDocked: boolean) => {
    Animated.spring(position, { toValue: drawnAt(isDocked), useNativeDriver: false, damping: 18, stiffness: 180 }).start();
  }, [drawnAt, position]);
  const dock = React.useCallback(() => {
    if (redock.current) clearTimeout(redock.current);
    redock.current = null;
    if (wide) return;
    setDocked(true);
    slide(true);
  }, [slide, wide]);
  const bringOut = React.useCallback(() => {
    setDocked(false);
    slide(false);
    if (redock.current) clearTimeout(redock.current);
    redock.current = setTimeout(dock, REDOCK_AFTER_MS);
  }, [dock, slide]);
  React.useEffect(() => () => { if (redock.current) clearTimeout(redock.current); }, []);
  React.useEffect(() => { if (wide) setDocked(false); }, [wide]);
  const storageKey = 'chivago.chivarBotLauncherPosition';
  const keepClear = useKeepClear();
  const persist = React.useCallback(async (p: { x: number; y: number }) => {
    try {
      if (Platform.OS === 'web') globalThis.localStorage?.setItem(storageKey, JSON.stringify(p));
      else await SecureStore.setItemAsync(storageKey, JSON.stringify(p));
    } catch {}
  }, []);
  React.useEffect(() => {
    let live = true;
    void (async () => {
      let raw: string | null = null;
      try { raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(storageKey) ?? null : await SecureStore.getItemAsync(storageKey); } catch {}
      let saved: { x: number; y: number } | null = null;
      if (raw) { try { const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown }; if (typeof parsed.x === 'number' && typeof parsed.y === 'number') saved = { x: parsed.x, y: parsed.y }; } catch {} }
      // Not mid-drag: a band measured while a finger is on the button must not pull it away.
      if (!live || dragged.current) return;
      point.current = restingLauncherPoint(width, height, { wide, keepClear, saved });
      position.setValue(drawnAt(docked));
    })();
    return () => { live = false; };
    // `docked` is read for where to draw it now; a change of it slides on its own.
  }, [width, height, wide, keepClear, position, drawnAt]);
  const responder = React.useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) + Math.abs(gesture.dy) > 6,
    onPanResponderGrant: () => {
      dragged.current = true;
      if (redock.current) clearTimeout(redock.current);
      // Picked up from wherever it is drawn, docked or out.
      const from = drawnAt(docked);
      position.stopAnimation();
      position.setOffset(from);
      position.setValue({ x: 0, y: 0 });
      grabbedAt.current = from;
    },
    onPanResponderMove: Animated.event([null, { dx: position.x, dy: position.y }], { useNativeDriver: false }),
    onPanResponderRelease: (_event, gesture) => {
      position.flattenOffset();
      const snapped = snapLauncherPoint(
        { x: grabbedAt.current.x + gesture.dx, y: grabbedAt.current.y + gesture.dy },
        width,
        height,
      );
      point.current = snapped;
      // Put down, it goes back against the edge it was dropped nearest.
      if (wide) slide(false);
      else dock();
      void persist(snapped);
      setTimeout(() => { dragged.current = false; }, 80);
    },
    onPanResponderTerminate: () => { position.flattenOffset(); dragged.current = false; },
  }), [persist, position, width, height, wide, docked, drawnAt, dock, slide]);
  return (
    // A frame the size of the window that clips: docked, half of the launcher
    // is past the edge, and on the web that half widened the page by 36.
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { overflow: 'hidden', zIndex: 50 }]}>
    <Animated.View
      {...responder.panHandlers}
      testID="chivar-bot-launcher"
      style={[shadow.md, { position: 'absolute', left: position.x, top: position.y, zIndex: 50, width: LAUNCHER_WIDTH, height: 78, borderRadius: 35 }]}
    >
    <Pressable
      onPress={() => {
        if (dragged.current) return;
        if (docked) bringOut();
        else { dock(); onPress(); }
      }}
      accessibilityRole="button"
      accessibilityLabel={docked
        ? t({ en: 'Show Chivar Bot', th: 'แสดง Chivar Bot', zh: '显示 Chivar Bot' })
        : t({ en: 'Open or drag Chivar Bot', th: 'เปิดหรือลาก Chivar Bot', zh: '打开或拖动 Chivar Bot' })}
      style={({ pressed }) => [
        {
          width: 70,
          height: 78,
          borderRadius: 35,
          alignItems: 'center',
          justifyContent: 'flex-end',
          transform: [{ scale: pressed ? 0.96 : 1 }],
        },
      ]}
    >
      <View
        style={{
          width: 60,
          height: 60,
          borderRadius: 30,
          alignItems: 'center',
          justifyContent: 'flex-end',
          paddingBottom: 6,
          backgroundColor: '#009FA3',
          borderWidth: 3,
          borderColor: '#FFFFFF',
          overflow: 'visible',
        }}
      >
        <Image
          source={aiGuideRobot}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
          style={{
            position: 'absolute',
            width: 62,
            height: 66,
            top: -22,
            left: -1,
          }}
        />
        <View style={{ position: 'absolute', right: 1, top: 3 }}>
          <Sparkles size={11} color="#FFE28A" fill="#FFE28A" strokeWidth={2} />
        </View>
        <View style={{ width: 56, alignItems: 'center', justifyContent: 'center' }}>
          <Label size={9} tracking={0} colour="#FFFFFF" numberOfLines={1} style={{ width: '100%', textAlign: 'center', textTransform: 'none' }}>Chivar Bot</Label>
        </View>
      </View>
    </Pressable>
    </Animated.View>
    </View>
  );
}

/**
 * Shared Ocean Wave SVG backdrop used across headers, hero banners, and elevated cards.
 */
export function OceanBackdrop({
  subtle = false, compact = false,
}: { subtle?: boolean; compact?: boolean }) {
  const gradId = subtle ? 'sand' : compact ? 'oceanCompact' : 'ocean';
  return (
    <View accessible={false} style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
      <Svg width="100%" height="100%" viewBox="0 0 480 340" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="80%">
            <Stop offset="0" stopColor={subtle ? '#FFFFFF' : '#00B4D8'} />
            <Stop offset="1" stopColor={subtle ? '#EDF6F9' : '#004E64'} />
          </LinearGradient>
        </Defs>
        <Rect width="480" height="340" fill={`url(#${gradId})`} />
        <Path
          d="M0 250 Q100 200 220 270 T480 240 V340 H0Z"
          fill="#48CAE4"
          opacity={subtle ? 0.1 : compact ? 0.22 : 0.3}
        />
        <Path
          d="M0 285 Q120 225 260 290 T480 270 V340 H0Z"
          fill={compact ? '#90E0EF' : '#FFFFFF'}
          opacity={subtle ? 0.6 : compact ? 0.18 : 0.55}
        />
        <Path
          d="M0 307 Q120 265 260 310 T480 296 V340 H0Z"
          fill={compact ? '#CAF0F8' : '#EDF6F9'}
          opacity={subtle ? 0.8 : compact ? 0.16 : 1}
        />
      </Svg>
    </View>
  );
}

/**
 * The photographic layer shared by the app's primary headers.
 *
 * The image is bundled with the app, so a weak or offline connection never
 * turns the first impression into an empty grey box. The navy/teal veil is a
 * real accessibility layer rather than text shadow: every crop keeps white
 * labels readable, from a narrow phone to an ultrawide browser.
 */
export function TravelHeroBackdrop({
  compact = false,
  focalPoint = 'center',
}: {
  compact?: boolean;
  focalPoint?: 'left' | 'center' | 'right';
}) {
  // The photograph is a bay. A campus is not told it is one; until somebody has
  // taken a picture there, it gets the colour and no picture.
  const campus = useArea().university === true;
  const position = focalPoint === 'left' ? '20% center' : focalPoint === 'right' ? '80% center' : 'center';
  return (
    <View accessible={false} style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
      {campus ? null : (
        <Image
          source={travelHero}
          resizeMode="cover"
          style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', objectPosition: position } as never]}
        />
      )}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: compact ? 'rgba(0,55,73,0.66)' : 'rgba(0,48,70,0.52)' }]} />
      <Svg width="100%" height="100%" viewBox="0 0 480 260" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="travelVeil" x1="0%" y1="15%" x2="100%" y2="90%">
            <Stop offset="0" stopColor="#003B52" stopOpacity={compact ? 0.78 : 0.7} />
            <Stop offset="0.58" stopColor="#006B7D" stopOpacity={compact ? 0.42 : 0.24} />
            <Stop offset="1" stopColor="#00A9C6" stopOpacity={compact ? 0.28 : 0.08} />
          </LinearGradient>
        </Defs>
        <Rect width="480" height="260" fill="url(#travelVeil)" />
        {campus ? null : <Path d="M0 224 Q92 188 205 226 T480 214 V260 H0Z" fill="#48CAE4" opacity="0.25" />}
        {campus ? null : <Path d="M0 242 Q110 215 250 245 T480 232 V260 H0Z" fill="#EDF6F9" opacity="0.18" />}
      </Svg>
    </View>
  );
}

/**
 * Five phone destinations on a soft white surface. Ocean blue and a dot mark the active tab.
 *
 * TWO SHAPES, ONE BAR. On a phone it is the full-width bar wedged against the
 * bottom edge, which is where a thumb is. A wide window has no thumb and no
 * bottom edge worth filling. The wide shell replaces this with the application
 * rail, where My Backpack and the additional desktop destinations still live.
 */
export const WIDE_TABS_AT = 940;

export function TabBar({
  active, onChange, onOpenLocalPicks, localPicksActive = false,
  onOpenCampusReport, campusReportActive = false, onOpenCampusCases, campusCasesActive = false,
  onOpenProfile, profileActive = false,
}: {
  active: TabKey;
  onChange: (tab: TabKey) => void;
  onOpenLocalPicks: () => void;
  localPicksActive?: boolean;
  onOpenCampusReport?: () => void;
  campusReportActive?: boolean;
  onOpenCampusCases?: () => void;
  campusCasesActive?: boolean;
  onOpenProfile?: () => void;
  profileActive?: boolean;
}) {
  const { width } = useWindowDimensions();
  const floating = width >= WIDE_TABS_AT;
  const civicSubscreen = campusReportActive || campusCasesActive || profileActive;
  const entries = IS_CIVICLINK
    ? [
      { key: 'home', label: t(strings.tabs.home), menuIcon: 'home' as MenuIconKey, selected: active === 'home' && !localPicksActive && !civicSubscreen, onPress: () => onChange('home') },
      { key: 'map', label: t(strings.tabs.map), menuIcon: 'map' as MenuIconKey, selected: active === 'map' && !localPicksActive, onPress: () => onChange('map') },
      { key: 'campus-report', label: t({ en: 'Report', th: 'แจ้ง', zh: '报告' }), menuIcon: undefined, Icon: CirclePlus, selected: campusReportActive, onPress: () => onOpenCampusReport?.() },
      { key: 'campus-cases', label: t({ en: 'My cases', th: 'เรื่องของฉัน', zh: '我的案件' }), menuIcon: undefined, Icon: ClipboardList, selected: campusCasesActive, onPress: () => onOpenCampusCases?.() },
      { key: 'profile', label: t({ en: 'Me', th: 'ฉัน', zh: '我的' }), menuIcon: undefined, Icon: UserRound, selected: profileActive, onPress: () => onOpenProfile?.() },
    ]
    : [
      { key: 'home', label: t(strings.tabs.home), menuIcon: 'home' as MenuIconKey, selected: active === 'home' && !localPicksActive, onPress: () => onChange('home') },
      { key: 'map', label: t(strings.tabs.map), menuIcon: 'map' as MenuIconKey, selected: active === 'map' && !localPicksActive, onPress: () => onChange('map') },
      { key: 'game', label: t({ en: 'Game', th: 'เกม', zh: '游戏' }), menuIcon: 'game-and-quest' as MenuIconKey, selected: active === 'quests' && !localPicksActive, onPress: () => onChange('quests') },
      { key: 'collect', label: t(strings.tabs.game), menuIcon: 'my-backpack' as MenuIconKey, selected: active === 'game' && !localPicksActive, onPress: () => onChange('game') },
      { key: 'local-picks', label: t({ en: 'Local Picks', th: 'ร้านเด็ด', zh: '本地精选' }), menuIcon: 'local-picks' as MenuIconKey, selected: localPicksActive, onPress: onOpenLocalPicks },
    ];
  return (
    <View
      style={floating ? {
        flexDirection: 'row', height: layout.tabBarHeight + 6,
        backgroundColor: '#FFFFFF',
        alignSelf: 'center', width: 540, maxWidth: '94%',
        marginBottom: 18, borderRadius: 28,
        borderWidth: layout.ruleHair, borderColor: '#D4E0EC',
        ...platformShadow('0 6px 20px rgba(0, 91, 187, 0.12)', { shadowColor: '#005BBB', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.12, shadowRadius: 20, elevation: 8 }),
      } : {
        flexDirection: 'row', height: layout.tabBarHeight + 8, backgroundColor: '#FFFFFF',
        borderTopWidth: layout.ruleHair, borderTopColor: '#D4E0EC',
        borderTopLeftRadius: 27, borderTopRightRadius: 27,
        ...platformShadow('0 -3px 12px rgba(0, 91, 187, 0.08)', { shadowColor: '#005BBB', shadowOffset: { width: 0, height: -3 }, shadowOpacity: 0.08, shadowRadius: 12, elevation: 6 }),
      }}
    >
      {entries.map(({ key, label, menuIcon, Icon, selected: isActive, onPress }: {
        key: string;
        label: string;
        menuIcon?: MenuIconKey;
        Icon?: typeof House;
        selected: boolean;
        onPress: () => void;
      }) => {
        const fg = isActive ? '#005BBB' : '#52749D';
        return (
          <Pressable
            key={key}
            onPress={onPress}
            accessibilityRole="tab"
            // `aria-selected`, not `accessibilityState`: react-native-web no
            // longer turns the latter into anything, so the lit tab was only
            // a colour to a screen reader.
            aria-selected={isActive}
            accessibilityLabel={label}
            style={{
              flex: 1,
              minWidth: 0,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 2,
              paddingTop: 5,
              gap: layout.tabLabelGap,
            }}
          >
            {/*
              The row is 3px shorter than the icon in it, as it always was: the
              icon overhangs it a little, and a row the icon's full height would
              push every label 3px down the bar.
            */}
            <View style={{ height: layout.tabIconSize - 3, alignItems: 'center', justifyContent: 'center' }}>
              {menuIcon ? <MenuIcon name={menuIcon} size={layout.tabIconSize} /> : Icon ? (
                key === 'campus-report'
                  ? <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: color.accent2 }}><Icon size={23} color="#FFFFFF" strokeWidth={2.5} /></View>
                  : <Icon size={22} color={fg} strokeWidth={2.2} />
              ) : null}
            </View>
            <Label
              size={key === 'local-picks' || key === 'collect' ? 9 : 10}
              tracking={key === 'local-picks' || key === 'collect' ? 0.02 : 0.05}
              colour={fg}
              numberOfLines={1}
              style={{ width: '100%', textAlign: 'center', fontWeight: isActive ? '700' : '500' }}
            >
              {label}
            </Label>
            <View style={{ width: 30, height: 3.5, borderRadius: 2, backgroundColor: isActive ? '#005EB9' : 'transparent', marginTop: 1 }} />
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * The same five destinations become a rail once a screen is wide enough to
 * keep them visible beside the content. This is not a second navigation
 * model: order, labels, state and callbacks all come from the mobile bar.
 *
 * THE FOURTH CELL IS NOT COLLECT, on a wide screen. It is My Backpack, in
 * Collect's place and at Collect's position, and that is a deliberate split
 * between the two shapes of the app rather than an accident of width.
 *
 * On a phone the bar still reads Collect, because five cells is all a 375px
 * bar holds and the wallet has a door on Home (`store.tsx` carries the whole
 * argument). On a rail the collection itself has MOVED into the backpack -
 * the habitat rail, the seventy-seven, the Summoning - so the backpack is
 * now where that layer is entered, and a cell for the lobby in front of it
 * would be a door standing beside the room it opens onto.
 *
 * So the backpack cell reads selected for everything the Collect tab owns,
 * not only the wallet, and the Collect lobby keeps a door of its own from
 * "View all" on the collection rail inside the backpack. Nothing became
 * unreachable; one destination moved behind another.
 *
 * THE RAIL DOES NOT CHANGE SKIN. It wore canvas, leather straps and brass
 * while My Backpack was open, and that was one chrome too many: navigation
 * that restyles itself per destination makes the reader check, every time,
 * whether they are still looking at the same five things. The adventure
 * surface belongs to the content beside it, which is what the traveller came
 * to look at. The rail stays white, quiet and identical everywhere.
 */
export function NavigationRail({
  active, onChange, onOpenBackpack, backpackActive = false,
  onOpenConnectApp, connectAppActive = false,
  onOpenCommunity, communityActive = false,
  onOpenProfile, profileActive = false,
  onOpenCampusReport, campusReportActive = false, onOpenCampusCases, campusCasesActive = false,
}: {
  active: TabKey;
  onChange: (tab: TabKey) => void;
  /**
   * Opens the wallet — My Backpack. Given, it takes Collect's cell on the
   * rail. Omitted, the rail is the mobile bar's five destinations exactly.
   */
  onOpenBackpack?: () => void;
  backpackActive?: boolean;
  onOpenConnectApp?: () => void;
  connectAppActive?: boolean;
  onOpenCommunity?: () => void;
  communityActive?: boolean;
  /** Public guest profile for visitors; personal actions remain account-gated. */
  onOpenProfile?: () => void;
  profileActive?: boolean;
  onOpenCampusReport?: () => void;
  campusReportActive?: boolean;
  onOpenCampusCases?: () => void;
  campusCasesActive?: boolean;
}) {
  const { width } = useWindowDimensions();
  const expanded = width >= 1200;
  const cell = {
    minHeight: 52,
    paddingHorizontal: expanded ? 14 : 0,
    borderRadius: 18,
    flexDirection: (expanded ? 'row' : 'column') as 'row' | 'column',
    alignItems: 'center' as const,
    justifyContent: (expanded ? 'flex-start' : 'center') as 'flex-start' | 'center',
    gap: expanded ? 12 : 4,
  };
  const fill = (selected: boolean, pressed: boolean) => (selected
    ? color.brand
    : pressed ? color.brandSoft : 'transparent');
  const ink = (selected: boolean) => (selected ? onFill.brand : color.neutral700);
  const pushedActive = backpackActive || connectAppActive || communityActive || profileActive || campusReportActive || campusCasesActive;
  const railOrder: PrimaryTabKey[] = IS_CIVICLINK ? ['home', 'map'] : RAIL_TAB_ORDER;
  const entries: {
    key: string;
    Icon: typeof House;
    menuIcon?: MenuIconKey;
    label: string;
    selected: boolean;
    onPress: () => void;
  }[] = railOrder.map((key) => {
    const backpack = key === 'game' && onOpenBackpack !== undefined;
    return {
      key,
      Icon: backpack ? Backpack : TAB_ICONS[key],
      menuIcon: backpack ? 'my-backpack' : RAIL_MENU_ICONS[key],
      label: t(backpack ? strings.tabs.backpack : strings.tabs[key]),
      selected: backpack ? backpackActive : key === active && !pushedActive,
      onPress: () => {
        if (!backpack) { onChange(key); return; }
        if (!backpackActive) onOpenBackpack!();
      },
    };
  });
  const extraEntries: typeof entries = [
    ...(IS_CIVICLINK ? [
      { key: 'campus-report', Icon: CirclePlus, label: t({ en: 'Report', th: 'แจ้ง', zh: '报告' }), selected: campusReportActive, onPress: () => onOpenCampusReport?.() },
      { key: 'campus-cases', Icon: ClipboardList, label: t({ en: 'My cases', th: 'เรื่องของฉัน', zh: '我的案件' }), selected: campusCasesActive, onPress: () => onOpenCampusCases?.() },
    ] : []),
    ...(!IS_CIVICLINK && onOpenCommunity ? [{
      key: 'community', Icon: Users, menuIcon: 'community' as MenuIconKey,
      label: t({ en: 'Community', th: 'คอมมูนิตี้', zh: '社区' }),
      selected: communityActive,
      onPress: () => { if (!communityActive) onOpenCommunity(); },
    }] : []),
    ...(onOpenConnectApp && !IS_CIVICLINK ? [{
      key: 'local-picks', Icon: Sparkles, menuIcon: 'local-picks' as MenuIconKey,
      label: t({ en: 'Local Picks', th: 'ร้านเด็ดในพื้นที่', zh: '本地精选' }),
      selected: connectAppActive,
      onPress: () => { if (!connectAppActive) onOpenConnectApp(); },
    }] : []),
    ...(onOpenProfile ? [{
      key: 'profile', Icon: UserRound, menuIcon: 'profile' as MenuIconKey,
      label: t({ en: 'Profile', th: 'โปรไฟล์', zh: '个人资料' }),
      selected: profileActive,
      onPress: () => { if (!profileActive) onOpenProfile(); },
    }] : []),
  ];
  entries.push(...extraEntries);
  return (
    <View
      accessibilityRole="tablist"
      style={{
        width: expanded ? 220 : 88,
        marginVertical: 18,
        marginLeft: 18,
        paddingHorizontal: expanded ? 12 : 10,
        paddingVertical: 16,
        backgroundColor: 'rgba(255,255,255,0.96)',
        borderRadius: 28,
        borderWidth: 1,
        borderColor: '#D7E8EF',
        ...shadow.card,
      }}
    >
      <View style={{ paddingHorizontal: expanded ? 10 : 0, paddingBottom: 22, alignItems: expanded ? 'flex-start' : 'center' }}>
        <Heading size={expanded ? (IS_CIVICLINK ? 18 : 20) : 13} colour={color.brandDeep}>{IS_CIVICLINK ? 'Chivar CivicLink' : 'ChivarGo'}</Heading>
        {expanded ? <Label size={9} tracking={0.14} colour={color.neutral600} style={{ marginTop: 3 }}>{IS_CIVICLINK ? t({ en: 'RMUTT CAMPUS', th: 'ระบบบริการแคมปัส', zh: '校园服务' }) : t({ en: 'EXPLORE TOGETHER', th: 'ออกเดินทางไปด้วยกัน', zh: '一起探索' })}</Label> : null}
      </View>
      <View style={{ gap: 8 }}>
        {entries.map(({ key, Icon, menuIcon, label, selected, onPress }) => {
          return (
            <Pressable
              key={key}
              onPress={onPress}
              accessibilityRole="tab"
              aria-selected={selected}
              accessibilityLabel={label}
              style={({ pressed }) => ({ ...cell, backgroundColor: fill(selected, pressed) })}
            >
              {menuIcon
                ? <MenuIcon name={menuIcon} size={expanded ? layout.railIconSizeWide : layout.railIconSize} />
                : <Icon size={21} color={ink(selected)} strokeWidth={selected ? 2.4 : 1.9} />}
              <Label size={10} tracking={0.05} colour={ink(selected)}>{label}</Label>
            </Pressable>
          );
        })}
      </View>
      {expanded ? (
        <View style={{ marginTop: 'auto', padding: 12, borderRadius: 16, backgroundColor: color.brandSoft }}>
          <Label size={9} tracking={0.1} colour={color.brand}>{IS_CIVICLINK ? 'Chivar CivicLink' : 'ChivarGo'}</Label>
          <Body size={13} colour={color.neutral700} style={{ marginTop: 4 }}>
            {IS_CIVICLINK
              ? t({ en: 'Campus map · Services · SOS', th: 'แผนที่ · บริการมหาวิทยาลัย · SOS', zh: '校园地图 · 校园服务 · SOS' })
              : t({ en: 'Explore local. Travel safely.', th: 'เที่ยวท้องถิ่น เดินทางปลอดภัย', zh: '探索本地，安心旅行。' })}
          </Body>
        </View>
      ) : null}
    </View>
  );
}

/**
 * The header on a pushed screen: back control, uppercase context label.
 * Tab screens do not use this - they carry their own 18px header block.
 */
export function PushHeader({
  context, onBack, right,
}: { context: string; onBack: () => void; right?: React.ReactNode }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: headerGutter,
        paddingVertical: 16,
        backgroundColor: '#028090',
        borderBottomLeftRadius: 24,
        borderBottomRightRadius: 24,
        overflow: 'hidden',
        ...platformShadow('0 4px 10px rgba(0, 78, 100, 0.12)', { shadowColor: '#004E64', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.12, shadowRadius: 10, elevation: 3 }),
      }}
    >
      <TravelHeroBackdrop compact focalPoint="right" />
      <IconButton inverted onPress={onBack} accessibilityLabel={t(strings.common.back)}>
        <ChevronLeft size={18} color="#FFFFFF" strokeWidth={2} />
      </IconButton>
      <Label size={10} tracking={0.16} colour="#E8FBFF" style={{ flex: 1 }}>{context}</Label>
      {right}
    </View>
  );
}

/**
 * Toast. Ink fill, bg text, clears the tab bar, auto-dismisses at 2200ms.
 * Announced to screen readers, since a toast that only exists visually is
 * invisible to anyone using VoiceOver.
 */
export function Toast({ message }: { message: string | null }) {
  const opacity = React.useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    Animated.timing(opacity, {
      toValue: message ? 1 : 0,
      duration: 160,
      // React Native Web has no native animation module; asking for it emits
      // a warning and falls back to this exact JS animation anyway.
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [message, opacity]);

  if (!message) return null;

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      style={[
        shadow.md,
        {
          position: 'absolute',
          left: layout.toastInset,
          right: layout.toastInset,
          bottom: layout.toastBottom,
          backgroundColor: color.text,
          paddingVertical: 12,
          paddingHorizontal: 14,
          borderRadius: radius.md,
          opacity,
        },
      ]}
    >
      <Body size={13} colour={onFill.text}>{message}</Body>
    </Animated.View>
  );
}

/**
 * The global SOS banner.
 *
 * Handoff open question 5, resolved AGAINST the prototype: a live alert must
 * follow the user everywhere, not vanish when they navigate. This sits above
 * the tab bar on every screen while an alert is dispatching.
 */
export function SosBanner({ onPress }: { onPress: () => void }) {
  const pulse = React.useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: motion.sosPulseMs / 2, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(pulse, { toValue: 0, duration: motion.sosPulseMs / 2, useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="alert"
      accessibilityLabel={`${strings.safety.activeBanner.en}. ${strings.safety.activeBanner.th}`}
      /*
       * Coral, and this was the palette's worst bug. The banner reads "SOS
       * active - your location is being shared" and it was painted in the
       * same green that means a host verified something: the success colour,
       * on a live emergency, pulsing. Whatever else red means to a traveller
       * in trouble, it does not mean everything is fine.
       */
      style={{ backgroundColor: color.accent2, paddingVertical: 10, paddingHorizontal: gutter }}
    >
      <Animated.View style={{ opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.72] }) }}>
        {/* Both languages, always: a responder may be reading this phone. */}
        <Heading size={13} colour={onFill.accent2}>{strings.safety.activeBanner.en}</Heading>
        <Thai always size={11} colour={onFill.accent2} style={{ opacity: 0.9, marginTop: 2 }}>
          {strings.safety.activeBanner.th}
        </Thai>
      </Animated.View>
    </Pressable>
  );
}

/** Permanent emergency entrance for CivicLink, visible before an alert exists. */
export function GlobalSosButton({ onPress, wide = false }: { onPress: () => void; wide?: boolean }) {
  return <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={`${strings.safety.title.en}. ${strings.safety.title.th}`}
    style={({ pressed }) => ({
      position: 'absolute', right: wide ? 28 : 16, bottom: wide ? 28 : layout.tabBarHeight + 22,
      minWidth: wide ? 112 : 62, height: 54, paddingHorizontal: wide ? 16 : 12, borderRadius: 27,
      flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
      backgroundColor: pressed ? '#A52A23' : color.accent2,
      ...platformShadow('0 5px 16px rgba(180, 48, 40, 0.28)', { shadowColor: '#B43028', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.28, shadowRadius: 16, elevation: 8 }),
    })}
  >
    <ShieldCheck size={22} color="#FFFFFF" strokeWidth={2.4} />
    <Label size={10} colour="#FFFFFF">SOS</Label>
  </Pressable>;
}

/**
 * Screen entry animation: opacity 0->1 with a 10px rise, 220ms.
 * Respects reduce-motion by skipping straight to the settled state.
 */
export function ScreenTransition({
  screenKey, children, reduceMotion = false,
}: { screenKey: string; children: React.ReactNode; reduceMotion?: boolean }) {
  const progress = React.useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  React.useEffect(() => {
    if (reduceMotion) { progress.setValue(1); return; }
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: motion.screenEnterMs,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [screenKey, progress, reduceMotion]);

  return (
    <Animated.View
      style={{
        flex: 1,
        opacity: progress,
        transform: [
          { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [motion.screenEnterTranslate, 0] }) },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

export { ruleStrong };
