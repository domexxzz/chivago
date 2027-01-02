import React from 'react';
import { Pressable, View } from 'react-native';
import {
  BedDouble, Building2, CalendarDays, LogIn, MessageSquare, Settings, Sparkles, TrendingUp, Users,
  Wallet,
} from 'lucide-react-native';
import type { StaySection } from '../../api/stay.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { color, gutter, radius, shadow } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';

/*
  THE EXTRANET'S SIDEBAR, ON A PHONE.

  The console draws its sections down the left-hand side of a wide screen. A
  phone has no left-hand side to spare, so they become a row that scrolls
  sideways under the header - same order, same icons, same words.

  THE ROW IS LONGER THAN THE CONSOLE'S, and on purpose. The console's sidebar
  ends at the things you set up: rooms, rates, policies. The things you do with
  a hotel once it is open - check somebody in, see which rooms are made up,
  take a payment, read the month - were only ever on the desk computer, and an
  owner on their feet could not reach them. Those are the four that follow:
  front desk, room board, guest book, reports.

  "Finance · soon" used to sit at the end of this row, drawn and dimmed. It is
  gone, because the thing it promised is here: a booking's bill is on its card
  at the front desk, and the month's money is under reports.
*/

export const card = {
  borderRadius: radius.md, backgroundColor: '#fff', padding: gutter,
  borderWidth: 1, borderColor: '#DCEAF4', ...shadow.card,
} as const;

const copy = {
  desk: { en: 'Dashboard', th: 'หน้าหลัก', zh: '首页' },
  bookings: { en: 'Reservations', th: 'การจอง', zh: '预订' },
  rooms: { en: 'Rooms', th: 'ห้องพัก', zh: '房型' },
  rates: { en: 'Rates & availability', th: 'ราคาและห้องว่าง', zh: '价格与房态' },
  messages: { en: 'Guest messages', th: 'ข้อความจากลูกค้า', zh: '住客消息' },
  settings: { en: 'Property settings', th: 'ตั้งค่าที่พัก', zh: '住宿设置' },
  frontdesk: { en: 'Front desk', th: 'แผนกต้อนรับ', zh: '前台' },
  /*
    Not "ผังห้องพัก". That reads well on its own, but it contains "ห้องพัก"
    whole - the word on the Rooms chip two places along - so the two chips
    stop being tellable apart at a glance in a row that scrolls.
  */
  board: { en: 'Room board', th: 'สถานะห้อง', zh: '房态板' },
  guests: { en: 'Guest book', th: 'ทะเบียนผู้เข้าพัก', zh: '住客名册' },
  reports: { en: 'Reports', th: 'รายงาน', zh: '报表' },
} as const;

const ITEMS: ReadonlyArray<{
  key: StaySection; icon: typeof BedDouble; label: { en: string; th: string; zh: string };
}> = [
  { key: 'desk', icon: Building2, label: copy.desk },
  // Running it today, before the things you set up once.
  { key: 'frontdesk', icon: LogIn, label: copy.frontdesk },
  { key: 'board', icon: Sparkles, label: copy.board },
  { key: 'bookings', icon: CalendarDays, label: copy.bookings },
  { key: 'rooms', icon: BedDouble, label: copy.rooms },
  { key: 'rates', icon: Wallet, label: copy.rates },
  { key: 'guests', icon: Users, label: copy.guests },
  { key: 'messages', icon: MessageSquare, label: copy.messages },
  { key: 'reports', icon: TrendingUp, label: copy.reports },
  { key: 'settings', icon: Settings, label: copy.settings },
];

/**
 * The section bar. `waiting` puts the unanswered count on guest messages.
 *
 * IT WRAPS NOW INSTEAD OF SCROLLING SIDEWAYS.
 *
 * Ten chips in a row that scrolls sideways means a phone shows about three of
 * them. The other seven are not hidden behind a menu an owner could learn -
 * they are simply off the edge, and the only way to find "ตั้งค่าที่พัก", which
 * is last, is to drag the row and read as it goes past. Somebody standing at
 * their own front desk with one hand free should not have to hunt.
 *
 * Wrapping costs nothing on a wide screen, where all ten still sit on one
 * line exactly as before, and on a narrow one it spends two more rows of
 * height to make every section visible at once. That trade is worth taking:
 * the height is paid once at the top of the screen, while the hunt was paid
 * every single time somebody wanted a section that was not the first three.
 *
 * The explicit height had to go with the ScrollView, since the row's height
 * now depends on how many lines the chips take. `flexShrink: 0` stays, and is
 * what keeps a tall wrapped bar from being squeezed by the page below it.
 */
export function StayNav({ section, waiting, onGo }: {
  section: StaySection;
  waiting: number;
  onGo: (next: StaySection) => void;
}) {
  return (
    <View
      style={{
        flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center',
        paddingHorizontal: gutter, gap: 8, paddingVertical: 10,
        flexShrink: 0,
        backgroundColor: '#F2F8FD', borderBottomWidth: 1, borderBottomColor: '#DCEAF4',
      }}
    >
      {ITEMS.map(({ key, icon: Icon, label }) => {
        const on = key === section;
        const count = key === 'messages' && waiting > 0 ? ` · ${waiting}` : '';
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${t(label)}${count}`}
            onPress={() => onGo(key)}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 6,
              minHeight: 40, paddingHorizontal: 14, borderRadius: 999,
              backgroundColor: on ? color.brand : '#fff',
              borderWidth: 1, borderColor: on ? color.brand : '#CFE3F1',
            }}
          >
            <Icon size={16} color={on ? '#fff' : color.brand} />
            <Label size={11} colour={on ? '#fff' : '#2B5876'}>{`${t(label)}${count}`}</Label>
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
