import React from 'react';
import { Pressable, View } from 'react-native';
import { BedDouble, CalendarCheck, CalendarDays, House, Users } from 'lucide-react-native';
import type { StayPage } from './pages.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { color, gutter, radius, shadow } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';

export const card = {
  borderRadius: radius.md, backgroundColor: '#fff', padding: gutter,
  borderWidth: 1, borderColor: '#DCEAF4', ...shadow.card,
} as const;

/*
  THE BAR, IN THE TWO SHAPES THE SAME FIVE DESTINATIONS NEED.

  A hotel's back office is read on two very different things. On a laptop at
  the desk it is a console, and a console puts its sections down the left-hand
  side where they stay put while the page scrolls. On a phone in somebody's
  hand it is an app, and an app puts them along the bottom, within a thumb.

  Both are the same five from `pages.ts`, in the same order, with the same
  words and the same icons - only the edge they live on changes.

  IT USED TO BE TEN CHIPS IN A ROW. The row was already the compromise between
  those two shapes and was neither: too long to read on a phone, too flimsy to
  be a console. Five destinations is what made both shapes possible, because
  five fits across the bottom of a 375pt screen and ten never could.
*/

const copy = {
  overview: { en: 'Overview', th: 'ภาพรวม', zh: '总览' },
  bookings: { en: 'Reservations', th: 'การจอง', zh: '预订' },
  rooms: { en: 'Rooms', th: 'ห้องพัก', zh: '房型' },
  calendar: { en: 'Rates & calendar', th: 'ราคาและปฏิทิน', zh: '价格与日历' },
  guests: { en: 'Guests', th: 'ผู้เข้าพัก', zh: '住客' },
} as const;

const ITEMS: ReadonlyArray<{
  key: StayPage; icon: typeof BedDouble; label: { en: string; th: string; zh: string };
}> = [
  { key: 'overview', icon: House, label: copy.overview },
  { key: 'bookings', icon: CalendarDays, label: copy.bookings },
  { key: 'rooms', icon: BedDouble, label: copy.rooms },
  { key: 'calendar', icon: CalendarCheck, label: copy.calendar },
  { key: 'guests', icon: Users, label: copy.guests },
];

/** Below this the bar goes to the bottom of the screen; above it, down the side. */
export const RAIL_FROM = 840;

/** Wide enough for the longest label, "ราคาและปฏิทิน", without wrapping it. */
const RAIL_WIDTH = 188;
/* The console's own palette: Deep Navy for the rail, Ocean Blue for the row that is open. */
const RAIL_NAVY = '#102D59';
const RAIL_EDGE = '#0B2142';
const RAIL_ON = '#0876B9';

type BarProps = {
  /*
    Null while one of the off-bar screens is open. A tab must not stay lit
    for a page that is no longer on screen: the bar would be telling the
    operator they are somewhere they are not.
  */
  page: StayPage | null;
  onGo: (next: StayPage) => void;
};

/**
 * The console's sidebar: five rows down the left, fixed while the page scrolls.
 */
export function StayRail({ page, onGo }: BarProps) {
  return (
    <View style={{
      width: RAIL_WIDTH, flexShrink: 0, paddingVertical: 14, paddingHorizontal: 10, gap: 6,
      backgroundColor: RAIL_NAVY, borderRightWidth: 1, borderRightColor: RAIL_EDGE,
    }}
    >
      {ITEMS.map(({ key, icon: Icon, label }) => {
        const on = key === page;
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t(label)}
            onPress={() => onGo(key)}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 10,
              minHeight: 44, paddingHorizontal: 12, borderRadius: radius.md,
              backgroundColor: on ? RAIL_ON : 'transparent',
            }}
          >
            <Icon size={18} color="#fff" />
            <Label size={11} colour="#fff">{t(label)}</Label>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * The phone's tab bar: the same five across the bottom, inside a thumb's reach.
 *
 * Each tab is its own 44pt-tall target and they share the width equally, so
 * the fifth is as easy to hit as the first - which was the whole problem with
 * a row that ran off the edge.
 */
export function StayTabs({ page, onGo }: BarProps) {
  return (
    <View style={{
      flexDirection: 'row', flexShrink: 0,
      borderTopWidth: 1, borderTopColor: '#DCEAF4', backgroundColor: '#fff',
    }}
    >
      {ITEMS.map(({ key, icon: Icon, label }) => {
        const on = key === page;
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t(label)}
            onPress={() => onGo(key)}
            style={{
              flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3,
              minHeight: 56, paddingVertical: 7, paddingHorizontal: 2,
            }}
          >
            <Icon size={19} color={on ? color.brand : '#7B8FA3'} />
            <Label size={9} colour={on ? color.brand : '#7B8FA3'}>{t(label)}</Label>
          </Pressable>
        );
      })}
    </View>
  );
}

/** One titled block, the console's `hotel-panel`. `action` is its corner link. */
export function Panel({ title, icon: Icon, action, children }: {
  title: string;
  icon?: typeof BedDouble;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <View style={{ ...card, gap: 12 }}>
      <View style={{
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        gap: 10, borderBottomWidth: 1, borderBottomColor: '#E6F0F7', paddingBottom: 10,
      }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
          {Icon ? <Icon size={18} color={color.brand} /> : null}
          <Heading size={16}>{title}</Heading>
        </View>
        {action}
      </View>
      {children}
    </View>
  );
}

/** Nothing here yet, said as a fact rather than as a failure. */
export function Empty({ title, note }: { title: string; note?: string }) {
  return (
    <View style={{
      alignItems: 'center', gap: 6, paddingVertical: 26, paddingHorizontal: gutter,
      borderWidth: 1, borderColor: '#CFE3F1', borderStyle: 'dashed', borderRadius: radius.md,
      backgroundColor: '#F8FCFF',
    }}
    >
      <Body size={14}>{title}</Body>
      {note ? <Label size={11} colour="#7B8FA3">{note}</Label> : null}
    </View>
  );
}

/** A status pill. `tone` picks the console's own three colourings. */
export function Pill({ text: label, tone }: { text: string; tone: 'good' | 'wait' | 'bad' | 'mute' }) {
  const skin = tone === 'good' ? { bg: '#DBF7E7', fg: '#166A43' }
    : tone === 'wait' ? { bg: '#FFF0C9', fg: '#775300' }
      : tone === 'bad' ? { bg: '#FFE6E8', fg: '#A52C3C' }
        : { bg: '#EDF3F8', fg: '#5E7A92' };
  return (
    <View style={{
      paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, backgroundColor: skin.bg,
    }}
    >
      <Label size={10} colour={skin.fg}>{label}</Label>
    </View>
  );
}
