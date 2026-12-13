/**
 * The bar across the top of every tab: the area, then whatever that tab alone
 * needs, then the language, then the profile (UX review item 9).
 *
 * FOUR TABS HAD FOUR HEADERS. Home had a menu, the logo, the area, a flag and
 * the profile; the Map had the area as a heading nobody could press, a switch
 * and the profile; Game and Collect had the logo and the profile inside a
 * blue band. Whatever a traveller learnt about where things were on one tab
 * was wrong on the next. Now there is one row, in one order, everywhere -
 * and a tab that needs a control of its own (the Map's map-or-list switch)
 * puts it in `action`, between the area and the language, and nowhere else.
 *
 * THE LANGUAGE IS A WORD, NOT A FLAG. A flag names a country. English is not
 * England's, 中文 is read far beyond China, and plenty of Thai speakers live
 * somewhere else - so the button writes the language in its own script, with
 * a globe in front of it for anyone who cannot read the one it is in now.
 *
 * WHICH LIST IS OPEN can belong to the screen. A screen that scrolls passes
 * `panel` and `onPanel` (see `useTopBarPanel`), because a list hanging under
 * the bar has to close when the page moves under it and only the ScrollView
 * knows that it did. A screen that passes nothing gets a bar that keeps it.
 */

import React from 'react';
import { Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { AREAS } from '@chivago/core';
import { Check, ChevronDown, Globe, MapPin } from 'lucide-react-native';
import { setArea, useArea } from '../state/area.ts';
import { LOCALES, LOCALE_NAMES, setLocale, t, useLocale, type Locale } from '../i18n/locale.ts';
import { color, gutter, platformShadow, shadow } from '../theme/index.ts';
import { WEATHER_PILL_ICON_WIDTH, WEATHER_PILL_WIDTH } from './WeatherAction.tsx';
import { BAR_GAP, NARROW_PHONE, topBarGap, topBarShowsLanguageWord, topBarShowsMarkFace } from './bar-fit.ts';
import { ProfileButton } from './ProfileButton.tsx';

export type TopBarPanel = 'area' | 'language' | null;

/**
 * What the button says. The language's own name, except English, which is
 * "EN": "English" alone took 32px from the area's name on a 390px phone, and
 * the Map - which has a switch of its own in the row - was cutting four of
 * the five area names short. ไทย and 中文 are already as short as EN. The
 * screen reader hears the full name either way, and the list spells it out.
 */
const ON_BUTTON: Record<Locale, string> = { en: 'EN', th: LOCALE_NAMES.th, zh: LOCALE_NAMES.zh };

/** The bar's own height. Its lists hang from just under it. */
export const TOP_BAR_HEIGHT = 60;
const CONTROL = 44;

/*
  THE BAR HAS A WIDTH BUDGET, AND THE AREA NAME WAS PAYING ALL OF IT.

  Four controls sit in this row and only one of them has text of unbounded
  length. In React Native `flexShrink` defaults to 0, so the three on the
  right never give a pixel - which means every pixel the row is over goes out
  of the area's name, silently, however far that has to go. On a 375px phone
  with the weather mark added it went to "Koh Sic…", and with a temperature
  showing rather than "—" it went further still.

  That is not a cosmetic bug so much as a missing rule: the row had no
  statement of who yields when it does not fit. These numbers are that
  statement, `topBarNameWidth` computes what is left for the name, and
  `top-bar.test.ts` fails if a fifth control, a re-added icon or a roomier
  pill ever pushes the name back under `NAME_FLOOR`. The fix is one thing;
  the ratchet is what keeps it fixed.

  WHAT WAS CUT, and why each is a loss worth taking:
  - The MapPin in front of the name. The chevron already says this opens a
    list, the spoken label already says "Area:", and every row of the list
    that opens still carries a pin - so the pin still does its work where it
    has room to.
  - The gap between controls, 6 to 4. They are pill-shaped and bordered;
    they do not need six points of air to read as separate.
  - Two points of padding inside the area button.
*/
export {
  BAR_GAP, NARROW_PHONE, TIGHT_PHONE, TIGHT_BAR_GAP,
  topBarGap, topBarShowsLanguageWord, topBarShowsMarkFace,
} from './bar-fit.ts';
/** What the area control costs before its name: padding, chevron, and the gap to it. */
export const AREA_CHROME = 8 * 2 + 6 + 14;
/**
 * The language control, measured at its widest word.
 *
 * Its padding is the mark's padding, which is not tidiness: they are the two
 * bordered pills in this row, and a row whose controls each picked their own
 * number is how the budget got spent without anyone deciding to spend it.
 */
export const PILL_PAD = 9;
export const LANGUAGE_WIDTH = PILL_PAD * 2 + 2 + 16 + 5 + 20 + 14;
/** The same pill with the globe and the chevron and no word between them. */
export const LANGUAGE_WIDTH_WORDLESS = PILL_PAD * 2 + 2 + 16 + 5 + 14;
/** What the language control costs on a phone this wide. */
export const topBarLanguageWidth = (width: number): number =>
  (topBarShowsLanguageWord(width) ? LANGUAGE_WIDTH : LANGUAGE_WIDTH_WORDLESS);
/**
 * What the longest area name needs at 14px/800. "Koh Sichang" is the longest
 * the five areas have in any of the three languages; the floor is that plus a
 * little, so the next area added does not land exactly on the line.
 */
export const NAME_FLOOR = 96;

/** What is left for the area's name on a phone this wide, given the mark's width. */
export const topBarNameWidth = (width: number, markWidth: number): number =>
  width - gutter * 2 - topBarGap(width) * 4 - AREA_CHROME
  - markWidth - topBarLanguageWidth(width) - CONTROL;

/** What the weather mark costs on a phone this wide. */
export const topBarMarkWidth = (width: number): number =>
  (topBarShowsMarkFace(width) ? WEATHER_PILL_WIDTH : WEATHER_PILL_ICON_WIDTH);

const words = {
  area: (name: string) => t({ en: `Area: ${name}`, th: `พื้นที่: ${name}`, zh: `区域：${name}` }),
  language: (name: string) => t({ en: `Language: ${name}`, th: `ภาษา: ${name}`, zh: `语言：${name}` }),
  areas: () => t({ en: 'Areas', th: 'พื้นที่', zh: '区域' }),
  languages: () => t({ en: 'Languages', th: 'ภาษา', zh: '语言' }),
  close: () => t({ en: 'Close menu', th: 'ปิดเมนู', zh: '关闭菜单' }),
};

/**
 * The open list as a screen's state, and the ScrollView props that close it.
 *
 * Spread `scroll` on a ScrollView whose first child is the bar: that row
 * stays put while the page moves, and any movement - a finger (`onScrollBeginDrag`)
 * or a wheel, a trackpad, a key (`onScroll`) - closes an open list. The
 * scroll listener is attached only while a list is open, so the usual case
 * costs nothing.
 */
export function useTopBarPanel() {
  const [panel, setPanel] = React.useState<TopBarPanel>(null);
  const close = React.useCallback(() => setPanel(null), []);
  return {
    panel,
    setPanel,
    scroll: {
      stickyHeaderIndices: [0],
      onScrollBeginDrag: close,
      onScroll: panel === null ? undefined : close,
      scrollEventThrottle: 16,
    },
  };
}

export function TopBar({
  panel, onPanel, onOpenProfile, action, floating = false,
}: {
  /** The open list, when the screen holds it. */
  panel?: TopBarPanel;
  onPanel?: (next: TopBarPanel) => void;
  onOpenProfile?: () => void;
  /** The one control a tab may add. It sits between the area and the language. */
  action?: React.ReactNode;
  /** Over a map: no band of its own, and each control carries its own surface. */
  floating?: boolean;
}) {
  const area = useArea();
  const locale = useLocale();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [own, setOwn] = React.useState<TopBarPanel>(null);
  const held = onPanel !== undefined;
  const open = held ? (panel ?? null) : own;
  const setOpen = (next: TopBarPanel) => (held ? onPanel(next) : setOwn(next));
  const toggle = (which: Exclude<TopBarPanel, null>) => setOpen(open === which ? null : which);
  const choose = (act: () => void) => { setOpen(null); act(); };

  /*
    ESCAPE CLOSES IT, on the web build - which is what chivargo.com serves.
    React Native has no key events to listen for, so this is guarded rather
    than shimmed; the tap away and the scroll close it everywhere.
  */
  React.useEffect(() => {
    if (Platform.OS !== 'web' || open === null || typeof document === 'undefined') return undefined;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(null); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const surface = floating ? { backgroundColor: color.surface, ...shadow.sm } : null;

  return (
    <View
      testID="top-bar"
      collapsable={false}
      pointerEvents="box-none"
      style={{
        height: TOP_BAR_HEIGHT,
        paddingHorizontal: gutter,
        flexDirection: 'row',
        alignItems: 'center',
        gap: topBarGap(windowWidth),
        zIndex: 1000,
        elevation: 18,
        ...(floating ? null : {
          backgroundColor: color.surface,
          borderBottomWidth: 1,
          borderBottomColor: color.neutral300,
          ...platformShadow('0 4px 14px rgba(8, 46, 83, 0.10)', {
            shadowColor: color.text, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 14,
          }),
        }),
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={words.area(t(area.name))}
        aria-expanded={open === 'area'}
        onPress={() => toggle('area')}
        style={({ pressed }) => ({
          flexShrink: 1, minWidth: 0, minHeight: CONTROL, borderRadius: CONTROL / 2,
          paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 6,
          ...surface,
          ...(pressed ? { backgroundColor: color.bg } : null),
        })}
      >
        <Text numberOfLines={1} style={{ flexShrink: 1, color: color.text, fontSize: 14, fontWeight: '800' }}>
          {t(area.name)}
        </Text>
        <Turned open={open === 'area'} />
      </Pressable>

      <View style={{ flex: 1 }} pointerEvents="none" />

      {action}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={words.language(LOCALE_NAMES[locale])}
        aria-expanded={open === 'language'}
        onPress={() => toggle('language')}
        style={({ pressed }) => ({
          height: CONTROL, borderRadius: CONTROL / 2, paddingHorizontal: PILL_PAD,
          flexDirection: 'row', alignItems: 'center', gap: 5,
          backgroundColor: pressed ? color.bg : color.surface,
          borderWidth: 1, borderColor: color.neutral300,
          ...(floating ? shadow.sm : null),
        })}
      >
        <Globe size={16} color={color.neutral700} strokeWidth={2} />
        {/*
          The second rung of the ladder in `bar-fit.ts`. The spoken label above
          still says the language in full at every width, and so does the list
          this opens; what a narrow phone loses is the glance, not the answer.
        */}
        {topBarShowsLanguageWord(windowWidth) ? (
          <Text style={{ color: color.text, fontSize: 13, fontWeight: '700' }}>{ON_BUTTON[locale]}</Text>
        ) : null}
        <Turned open={open === 'language'} />
      </Pressable>

      <View style={{ borderRadius: CONTROL / 2, ...(floating ? shadow.sm : null) }}>
        <ProfileButton onPress={onOpenProfile} tone="light" />
      </View>

      {/*
        THE TAP THAT CLOSES IT. Nobody presses the same button a second time
        to shut a list; they tap the page. Sized from the window and hung below
        the bar so the bar's own buttons still answer, and under the lists
        (1001 against their 1002) so their rows still do. It overshoots sideways
        because an absolutely positioned child is laid out against the bar's
        padding box, and it has to reach the screen's edges whatever that is.
      */}
      {open !== null ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={words.close()}
          onPress={() => setOpen(null)}
          style={{
            position: 'absolute', top: TOP_BAR_HEIGHT, left: -windowWidth,
            width: windowWidth * 3, height: windowHeight, zIndex: 1001,
          }}
        />
      ) : null}

      {open === 'area' ? (
        <Choices label={words.areas()} side={{ left: gutter }} width={Math.min(280, windowWidth - gutter * 2)}>
          {AREAS.map((option) => (
            <Choice
              key={option.key}
              label={t(option.name)}
              chosen={option.key === area.key}
              icon={<MapPin size={16} color={option.key === area.key ? color.brand : color.neutral600} />}
              onPress={() => choose(() => setArea(option.key))}
            />
          ))}
        </Choices>
      ) : null}

      {open === 'language' ? (
        <Choices label={words.languages()} side={{ right: gutter }} width={190}>
          {LOCALES.map((option) => (
            <Choice
              key={option}
              label={LOCALE_NAMES[option]}
              chosen={option === locale}
              onPress={() => choose(() => { void setLocale(option); })}
            />
          ))}
        </Choices>
      ) : null}
    </View>
  );
}

/**
 * The chevron, which turns over while its list is open. The view turns, not
 * the icon: on the web an SVG's own transform turns about its corner, which
 * swung the chevron out of its box and left the open button without one.
 */
function Turned({ open }: { open: boolean }) {
  return (
    <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
      <ChevronDown size={14} color={color.neutral700} />
    </View>
  );
}

/** A list under the bar, from which exactly one thing is chosen. */
function Choices({
  label, side, width, children,
}: { label: string; side: { left: number } | { right: number }; width: number; children: React.ReactNode }) {
  return (
    <View
      role="radiogroup"
      accessibilityLabel={label}
      style={[shadow.card, {
        position: 'absolute', top: TOP_BAR_HEIGHT - 6, ...side, width,
        padding: 6, gap: 2, borderRadius: 18,
        backgroundColor: color.surface, borderWidth: 1, borderColor: color.neutral300,
        zIndex: 1002, elevation: 22,
      }]}
    >
      {children}
    </View>
  );
}

/**
 * One row of a list. A radio, because choosing one unchooses the rest - and
 * `aria-checked`, not `accessibilityState`, because react-native-web drops the
 * latter, which left the chosen row a colour and nothing else to a screen reader.
 */
function Choice({
  label, chosen, icon, onPress,
}: { label: string; chosen: boolean; icon?: React.ReactNode; onPress: () => void }) {
  return (
    <Pressable
      role="radio"
      aria-checked={chosen}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: CONTROL, paddingHorizontal: 11, borderRadius: 12,
        flexDirection: 'row', alignItems: 'center', gap: 9,
        backgroundColor: chosen ? color.brandSoft : pressed ? color.neutral100 : 'transparent',
      })}
    >
      {icon}
      <Text style={{ flex: 1, color: chosen ? color.brand : color.text, fontSize: 14, fontWeight: '700' }}>{label}</Text>
      {chosen ? <Check size={16} color={color.brand} strokeWidth={2.4} /> : null}
    </Pressable>
  );
}
