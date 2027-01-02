import React from 'react';
import { Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import {
  AlertCircle, BedDouble, Building2, CalendarDays, CheckCircle2, ChevronRight, MessageSquare,
  Settings, Sparkles, TrendingUp,
  UserRound, Users,
} from 'lucide-react-native';
import { api } from '../api/client.ts';
import type { Shop } from '../api/shops.ts';
import {
  STAY_TYPES,
  type StayBlocker, type StayDeskView, type StayRoomLine, type StaySection, type StayType,
} from '../api/stay.ts';
import { RAIL_FROM, StayRail, StayTabs } from './stay/ui.tsx';
import { ASIDE, PAGES, PAGE_OF, type StayPage } from './stay/pages.ts';
import {
  BookingsSection, MessagesSection, RatesSection, RoomsSection, SettingsSection,
} from './stay/sections.tsx';
import {
  BoardSection, FrontDeskSection, GuestsSection, ReportsSection,
} from './stay/operations.tsx';

/*
  Every section but the overview, which needs the desk's own data and so stays
  spelled out where it is rendered. A map rather than a chain of ternaries:
  there are nine of them now, and a chain that long hides a missing one.
*/
/* The editor is left out on purpose: it is rendered below with a prop. */
const SECTIONS: Record<Exclude<StaySection, 'desk' | 'editor'>, () => React.ReactElement | null> = {
  frontdesk: FrontDeskSection,
  board: BoardSection,
  bookings: BookingsSection,
  rooms: RoomsSection,
  rates: RatesSection,
  guests: GuestsSection,
  messages: MessagesSection,
  reports: ReportsSection,
  settings: SettingsSection,
};
import { StayWizard } from './stay/wizard.tsx';
import { CLIPS_DOOR_CLEAR } from '../components/ClipsDoor.tsx';
import { PromoteChecklist } from '../components/PromoteChecklist.tsx';
import type { PromoteProfile } from '@chivago/core';
import { PushHeader } from '../components/Shell.tsx';
import { Button } from '../components/Button.tsx';
import { Body, Heading, Label } from '../components/Type.tsx';
import { ErrorState, LoadingState } from '../components/States.tsx';
import { useAsync } from '../state/store.tsx';
import { color, gutter, radius, shadow } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';
import { formatInteger } from '../i18n/format.ts';

/*
  THE HOTEL DESK, IN THE APP.

  This screen is where an operator who signed up as a place to stay lands,
  instead of the shop profile form they used to get - a form that asks for a
  map pin and a shop category and has nothing to say about rooms, rates or
  tonight's arrivals.

  WHAT IT IS FOR. Not editing: the console still owns the long setup forms, and
  duplicating them here would mean two places to change a room's price and two
  chances to disagree about it. What a phone is for is the question the console
  could never answer for somebody standing at their own front desk - what is
  true right now, and what is stopping the rooms from selling.

  So the order of this screen is the order of that worry:
    1. is my property live, and how many rooms can actually be sold
    2. who is here and who is coming
    3. exactly what is blocking the rest, named one by one

  THE BLOCKERS ARE THE POINT. "ตั้งหมดแล้วก็ยังจองไม่ได้" - set everything up and
  still cannot be booked - is what sent us looking in the first place, and the
  answer was always knowable: no rate plan on three of four rooms, no policies,
  property still a draft. The server computes that list; this screen says it in
  the operator's own language and points at the step that fixes it.
*/

const copy = {
  context: { en: 'Property desk', th: 'แผงจัดการที่พัก', zh: '住宿管理台' },
  account: { en: 'My account', th: 'บัญชีของฉัน', zh: '我的账户' },
  boardTitle: { en: '14-day availability', th: 'ปฏิทินห้องว่าง 14 วัน', zh: '14天房态' },
  manage: { en: 'Manage', th: 'จัดการ', zh: '管理' },
  /* On the line itself, so the press is visible without having to try it. */
  fixHere: { en: 'Tap to fix', th: 'กดเพื่อไปแก้', zh: '点击前往处理' },
  manageRooms: { en: 'Manage rooms', th: 'จัดการห้อง', zh: '管理房型' },
  seeAll: { en: 'See all', th: 'ดูทั้งหมด', zh: '查看全部' },
  lead: {
    en: 'Reservations, guests and what is holding your rooms back - in one screen.',
    th: 'การจอง ผู้เข้าพัก และสิ่งที่ยังติดอยู่ ดูได้ครบในหน้าจอเดียว',
    zh: '预订、住客，以及还缺什么 — 一屏看全。',
  },
  published: { en: 'Open for booking', th: 'จองได้แล้ว', zh: '可预订' },
  draft: { en: 'Not bookable yet', th: 'ยังจองไม่ได้', zh: '尚不可预订' },
  confirmed: { en: 'Confirmed bookings', th: 'การจองยืนยันแล้ว', zh: '已确认预订' },
  inHouse: { en: 'Guests in house', th: 'กำลังเข้าพัก', zh: '在住' },
  occupancy: { en: 'Occupancy today', th: 'อัตราเข้าพักวันนี้', zh: '今日入住率' },
  onSale: { en: 'Rooms on sale', th: 'ห้องที่ขายได้', zh: '可售房型' },
  /*
    An em dash, not "0%". Occupancy is blank when no room count is confirmed,
    because a percentage divided by a guess is a number nobody should act on.
  */
  noOccupancy: { en: 'Confirm your room count first', th: 'ยืนยันจำนวนห้องก่อน', zh: '请先确认房量' },
  roomsTitle: { en: 'Rooms', th: 'ห้องพัก', zh: '房型' },
  staysTitle: { en: 'Arrivals and guests', th: 'การจองและผู้เข้าพัก', zh: '预订与住客' },
  noStays: { en: 'No bookings yet.', th: 'ยังไม่มีการจอง', zh: '暂无预订。' },
  noRooms: { en: 'No rooms added yet.', th: 'ยังไม่ได้เพิ่มห้องพัก', zh: '尚未添加房型。' },
  blockersTitle: { en: 'What is left to do before taking bookings', th: 'สิ่งที่ยังต้องทำก่อนเริ่มรับจอง', zh: '开始接受预订前还需完成' },
  /*
    Said under the heading, because the list underneath it is long and reads
    like a gate on everything. It is a gate on one thing.
  */
  blockersAreBooking: {
    en: 'None of this stops travellers finding you. It is what the booking system needs.',
    th: 'รายการเหล่านี้ไม่ได้ทำให้นักท่องเที่ยวหาคุณไม่เจอ แต่เป็นสิ่งที่ระบบจองต้องใช้',
    zh: '这些并不影响旅客找到你，只是预订系统所需要的。',
  },
  promoteTitle: { en: 'Your listing in the app', th: 'หน้าร้านของคุณในแอป', zh: '你在应用中的展示页' },
  promoteNone: {
    en: 'You have no listing yet, so travellers cannot find this property in the app. It takes a photo, a few lines and a phone number or LINE ID.',
    th: 'คุณยังไม่มีหน้าร้านในแอป นักท่องเที่ยวจึงยังหาที่พักนี้ไม่เจอ ใช้แค่รูป 1 รูป ข้อความสั้นๆ และเบอร์โทรหรือ LINE',
    zh: '你还没有展示页，旅客在应用中找不到这家住宿。只需一张照片、几句介绍，以及电话或 LINE。',
  },
  promoteCreate: { en: 'Create my listing', th: 'สร้างหน้าร้านของฉัน', zh: '创建我的展示页' },
  promoteEdit: { en: 'Edit my listing', th: 'แก้ไขหน้าร้านของฉัน', zh: '编辑我的展示页' },
  allDone: {
    en: 'Everything is filled in. Publish to start taking bookings.',
    th: 'ข้อมูลครบแล้ว กดเผยแพร่เพื่อเริ่มรับจอง',
    zh: '资料已齐全，发布后即可接受预订。',
  },
  roomOnSale: { en: 'On sale', th: 'เปิดขายอยู่', zh: '在售' },
  roomNeedsRate: { en: 'No price set', th: 'ยังไม่ได้ตั้งราคา', zh: '未设价格' },
  roomNeedsNights: { en: 'No nights opened', th: 'ยังไม่ได้เปิดคืนขาย', zh: '未开放日期' },
  roomNeedsPublish: { en: 'Waiting for the property to be published', th: 'รอเผยแพร่ที่พักก่อน', zh: '等待住宿发布' },
  roomUnverified: { en: 'Room count not confirmed', th: 'ยังไม่ได้ยืนยันจำนวนห้อง', zh: '房量未确认' },
  openNights: (n: number) => ({ en: `${n} nights open`, th: `เปิดไว้ ${n} คืน`, zh: `已开放 ${n} 晚` }),
  step: (n: number) => ({ en: `Step ${n}`, th: `ขั้นตอนที่ ${n}`, zh: `第 ${n} 步` }),
  // The opener, for an operator whose first day this is.
  openTitle: { en: 'Open your property', th: 'เปิดที่พักของคุณ', zh: '创建您的住宿' },
  openLead: {
    en: 'Just pick what kind of place it is. Everything else can wait.',
    th: 'เลือกแค่ว่าเป็นที่พักแบบไหน ที่เหลือค่อยทำทีหลังได้',
    zh: '只需选择住宿类型，其余稍后再填。',
  },
  /* Shown under a name we filled in, so it does not read as something they must retype. */
  nameFromSignup: {
    en: 'From your sign-up. Change it if the property goes by another name.',
    th: 'ชื่อจากตอนสมัคร แก้ได้ถ้าที่พักใช้ชื่ออื่น',
    zh: '来自注册信息，若住宿另有名称可修改。',
  },
  nameLabel: { en: 'Property name', th: 'ชื่อที่พัก', zh: '住宿名称' },
  namePlaceholder: { en: 'e.g. Baan Suan Sichang', th: 'เช่น บ้านสวนสีชัง', zh: '例如：Baan Suan Sichang' },
  typeLabel: { en: 'What kind of place is it?', th: 'เป็นที่พักแบบไหน', zh: '属于哪一类' },
  openAction: { en: 'Open property', th: 'เปิดที่พัก', zh: '创建住宿' },
  opening: { en: 'Opening…', th: 'กำลังเปิด…', zh: '创建中…' },
  nameRequired: { en: 'Enter a name for your property.', th: 'กรุณากรอกชื่อที่พัก', zh: '请填写住宿名称。' },
  nights: (n: number) => ({ en: n === 1 ? '1 night' : `${n} nights`, th: `${n} คืน`, zh: `${n} 晚` }),
  roomsWord: (n: number) => ({ en: n === 1 ? '1 room' : `${n} rooms`, th: `${n} ห้อง`, zh: `${n} 间` }),
  status: {
    confirmed: { en: 'Confirmed', th: 'ยืนยันแล้ว', zh: '已确认' },
    checked_in: { en: 'Checked in', th: 'เช็กอินแล้ว', zh: '已入住' },
    checked_out: { en: 'Stay finished', th: 'เข้าพักเสร็จสิ้น', zh: '已完成' },
    cancelled: { en: 'Cancelled', th: 'ยกเลิกแล้ว', zh: '已取消' },
  },
} as const;

/*
  One sentence per blocker, in all three languages. These are the same eleven
  codes the console translates in accommodation-ops.ts; the wording is the app's
  own because the reader here is the owner on their phone, not a member of staff
  working a queue.
*/
const BLOCKER_TEXT: Record<StayBlocker, { en: string; th: string; zh: string }> = {
  description: { en: 'Write a description of the property.', th: 'เขียนคำอธิบายที่พัก', zh: '填写住宿介绍。' },
  location: { en: 'Add the address and map location.', th: 'กรอกที่อยู่และพิกัดบนแผนที่', zh: '填写地址与地图位置。' },
  property_photo: { en: 'Add at least one photo of the property.', th: 'เพิ่มรูปที่พักอย่างน้อย 1 รูป', zh: '至少添加一张住宿照片。' },
  no_room_type: { en: 'Add at least one room type.', th: 'เพิ่มห้องพักอย่างน้อย 1 แบบ', zh: '至少添加一种房型。' },
  room_count: { en: 'Confirm how many physical rooms you have.', th: 'ยืนยันจำนวนห้องจริงที่มี', zh: '确认实际房间数量。' },
  room_photo: { en: 'Add a photo to every room type.', th: 'เพิ่มรูปให้ห้องพักทุกแบบ', zh: '为每种房型添加照片。' },
  rate_plan: { en: 'Add a rate plan so rooms have a price.', th: 'เพิ่มแพ็กเกจราคาให้ห้องมีราคาขาย', zh: '添加价格方案。' },
  no_availability: { en: 'Open nights for sale on the calendar.', th: 'เปิดคืนขายในปฏิทิน', zh: '在日历上开放可售日期。' },
  room_availability: { en: 'Some rooms still have no nights open.', th: 'บางห้องยังไม่ได้เปิดคืนขาย', zh: '部分房型尚未开放日期。' },
  rate_price: { en: 'Some open nights still have no price.', th: 'บางคืนที่เปิดขายยังไม่มีราคา', zh: '部分已开放日期尚未定价。' },
  policies: { en: 'Fill in your property policies.', th: 'กรอกนโยบายของที่พัก', zh: '填写住宿政策。' },
};

/*
  WHERE EACH BLOCKER IS FIXED.

  The list on the dashboard has always named the problem correctly. What it
  never did was say where to go, so an owner read "บางคืนที่เปิดขายยังไม่มีราคา",
  agreed, and then had to guess which of ten sections held the prices. Naming
  the fault and hiding the remedy is the shape of the original complaint -
  "ตั้งหมดแล้วก็ยังจองไม่ได้" - repeated one level up.

  Every blocker now carries the section that answers it, so the line is a
  press rather than a sentence.

  THREE OF THEM LAND ON A SECTION THAT CANNOT YET EDIT: description, location
  and property_photo are console-only, and the settings page says so in those
  words. Sending them there is still better than leaving them nowhere, because
  the page tells the operator what the dashboard cannot - that this one is not
  theirs to fix on a phone yet. When those become editable in the app, the map
  does not change; only the page it points at does.
*/
const BLOCKER_SECTION: Record<StayBlocker, StaySection> = {
  description: 'settings',
  location: 'settings',
  property_photo: 'settings',
  policies: 'settings',
  no_room_type: 'rooms',
  room_count: 'rooms',
  room_photo: 'rooms',
  rate_plan: 'rates',
  no_availability: 'rates',
  room_availability: 'rates',
  rate_price: 'rates',
};

/** The ones that have a screen but no tab. See the comment where they are drawn. */
const ASIDE_TEXT: Record<string, { en: string; th: string; zh: string }> = {
  editor: { en: 'Edit property', th: 'แก้ไขข้อมูลที่พัก', zh: '编辑住宿信息' },
  guests: { en: 'Guest book', th: 'ทะเบียนผู้เข้าพัก', zh: '住客名册' },
  board: { en: 'Room board', th: 'สถานะห้อง', zh: '房态板' },
  messages: { en: 'Guest messages', th: 'ข้อความจากลูกค้า', zh: '住客消息' },
  reports: { en: 'Reports', th: 'รายงาน', zh: '报表' },
  settings: { en: 'Property settings', th: 'ตั้งค่าที่พัก', zh: '住宿设置' },
};
/** The count rides on the words, so a screen reader hears it too. */
const asideLabel = (key: string, waiting: number): string =>
  `${t(ASIDE_TEXT[key]!)}${key === 'messages' && waiting > 0 ? ` · ${formatInteger(waiting)}` : ''}`;

const ASIDE_ICON: Record<string, typeof BedDouble> = {
  editor: Building2,
  guests: Users,
  board: Sparkles,
  messages: MessageSquare,
  reports: TrendingUp,
  settings: Settings,
};

/** The first unmet gate, said plainly. Order matches how an operator fixes them. */
function roomStatus(room: StayRoomLine): { text: string; good: boolean } {
  if (room.sellable) return { text: t(copy.roomOnSale), good: true };
  if (!room.roomCountVerified) return { text: t(copy.roomUnverified), good: false };
  if (room.needsRatePlan) return { text: t(copy.roomNeedsRate), good: false };
  if (room.needsOpenNights) return { text: t(copy.roomNeedsNights), good: false };
  if (room.needsPublish) return { text: t(copy.roomNeedsPublish), good: false };
  return { text: t(copy.roomOnSale), good: true };
}

/** How wide the desk is allowed to get before it stops being readable. */
/*
  HOW WIDE THE PAGE IS ALLOWED TO GET.

  860 is a reading width: on a phone it is the whole screen, and on a laptop
  it stops a line of text from running the full span, which is unreadable.

  But once the rail is beside it the page is no longer the window - it is the
  window minus 188pt - and 860 left a third of a 1440 screen empty while the
  14-day calendar wrapped onto two rows for want of room it had. So the cap
  rises with the rail, far enough for a fortnight across and a row of figures
  beside each other, and no further.
*/
const DESK_WIDTH = 860;
const DESK_WIDTH_WIDE = 1180;

/*
  radius.md, NOT radius.lg. `lg` is 999 - a pill, meant for buttons and chips,
  where a radius past half the height simply clamps to a capsule. On a card it
  does not clamp to anything sensible: it rounds the corners right into the
  content, which on a wide window turned every panel into a lozenge with a
  number floating in the middle. The token is not wrong; it was the wrong one.
*/
const card = {
  borderRadius: radius.md, backgroundColor: '#fff', padding: gutter,
  borderWidth: 1, borderColor: '#DCEAF4', ...shadow.card,
} as const;

function Kpi({ icon: Icon, label, value, note }: {
  icon: typeof BedDouble; label: string; value: string; note?: string;
}) {
  return (
    <View style={{ ...card, flexGrow: 1, flexBasis: 170, minWidth: 150, gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon size={18} color={color.brand} />
        <Label size={11} colour="#5E7A92">{label}</Label>
      </View>
      <Heading size={26}>{value}</Heading>
      {note ? <Label size={11} colour="#7B8FA3">{note}</Label> : null}
    </View>
  );
}

export function StayDeskScreen({ onBack, onOpenAccount, onPromote }: {
  onBack: () => void;
  /*
    An operator has no tab bar - see state/operator-shell.ts - so this is their
    only way to their own account, and to signing out. It is not decoration.
  */
  onOpenAccount: () => void;
  /*
    To the listing form - the short one every kind of business fills in, not
    this desk's booking setup. Optional, and the card is honest without it: a
    build that cannot push that screen says what is missing and offers no
    button, rather than a button that goes nowhere.
  */
  onPromote?: (listingId?: string) => void;
}) {
  const desk = useAsync(() => api.stayDesk(), []);
  /*
    The property's PUBLIC LISTING, which is a different thing from the property
    this desk manages and lives in a different table. A hotel is findable in
    the app the moment that listing exists and is switched on - no room type,
    no rate plan, no calendar - and nothing on this screen used to say so. An
    operator looking at six booking blockers reasonably concluded nobody could
    see them at all, which was never true and cost them the weeks they spent
    setting up before telling anyone they existed.
  */
  const listings = useAsync(() => api.shops({ owner: 'me' }), []);
  /*
    THE SECTIONS LIVE INSIDE THIS ONE SCREEN, not beside it in the navigator.

    They are six views of one desk, not six destinations: an operator moving
    between them is not travelling anywhere, and giving each its own screen key
    would mean six more entries on the containment allow-list, six more rows on
    the play-surface list, and six more chances for the back button to strand
    somebody in a section with no way home. One key, one back button that
    always means "leave the desk", and the section is just what is on screen.
  */
  /*
    THE PAGE IS WHAT THE BAR SELECTS; THE SECTION IS STILL HOW ANYTHING LINKS.

    Five destinations, each a group of the sections that answer one question
    - see `pages.ts`. Keeping the section as the unit of linking means every
    "go and fix it" in this file still names the thing it means, and the bar
    works out which of the five that lands on.

    `aside` holds reports and settings, which have screens but no tab. They
    are opened from the overview and take over the page while they are on,
    which is why going to a page clears it.
  */
  const [page, setPage] = React.useState<StayPage>('overview');
  const [aside, setAside] = React.useState<StaySection | null>(null);
  const goSection = React.useCallback((next: StaySection) => {
    const home = PAGE_OF[next];
    if (home) { setAside(null); setPage(home); return; }
    setAside(next);
  }, []);
  const goPage = React.useCallback((next: StayPage) => { setAside(null); setPage(next); }, []);
  const open = desk.data?.property != null;
  /*
    A laptop at the front desk gets the console's sidebar; a phone in a hand
    gets a tab bar it can reach. One number decides, and nothing else in this
    file has to know which shape is on screen.
  */
  const { width } = useWindowDimensions();
  const wide = width >= RAIL_FROM;

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <PushHeader
        context={t(copy.context)}
        onBack={onBack}
        right={(
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(copy.account)}
            onPress={onOpenAccount}
            style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <UserRound size={22} color="#fff" />
          </Pressable>
        )}
      />
      {/*
        No sidebar until there is a property to manage. On day one every
        section would refuse, and a row of six things that all say "open your
        property first" is six ways of saying the one thing the screen below
        already says.
      */}

      {/*
        A CEILING ON THE WIDTH, because this screen also runs in a browser.

        Every other reading surface in the app is a phone column. This one is
        a desk, and on a wide window an unconstrained column stretched the
        cards into metre-wide blobs with a number alone in the middle of each.
        Capped and centred, the same markup reads as a dashboard on a laptop
        and as a column on a phone, with no second layout to keep in step.
      */}
      {/*
        THE RAIL SITS BESIDE THE PAGE, NOT ABOVE IT.

        On a laptop the console's sections stay put while the page scrolls,
        which is what a sidebar is for: the row holds the rail and the page
        side by side, and only the page scrolls. On a phone there is no side
        to spare, so the row has one child and the tab bar goes under it.

        No bar at all until there is a property to manage. On day one every
        destination would refuse, and five ways of saying "open your property
        first" is five more than the screen below already says.
      */}
      <View style={{ flex: 1, flexDirection: 'row' }}>
        {open && wide ? (
          <StayRail
            page={aside === null ? page : null}
            onGo={goPage}
          />
        ) : null}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            padding: gutter, gap: gutter, paddingBottom: CLIPS_DOOR_CLEAR,
            width: '100%', maxWidth: wide ? DESK_WIDTH_WIDE : DESK_WIDTH, alignSelf: 'center',
          }}
        >
          {desk.loading ? <LoadingState />
            : desk.error ? <ErrorState message={desk.error} onRetry={desk.reload} />
              : !desk.data?.property
                  ? <Opener suggestedName={desk.data?.suggestedName ?? ''} onOpened={desk.reload} />
                  : (() => {
                    const showing = aside ?? PAGES[page];
                    /* Not in SECTIONS: the wizard takes a way out to the policies page. */
                    if (showing === 'editor') {
                      return <StayWizard onOpenSettings={() => goSection('settings')} />;
                    }
                    if (showing !== 'desk') {
                      return React.createElement(SECTIONS[showing as Exclude<StaySection, 'desk' | 'editor'>]);
                    }
                    return (
                      <Desk
                        view={desk.data!}
                        onGo={goSection}
                        listing={(listings.data ?? []).find((shop) => shop.category === 'ที่พัก') ?? null}
                        listingLoaded={listings.data !== null}
                        onPromote={onPromote}
                      />
                    );
                  })()}
        </ScrollView>
      </View>
      {open && !wide ? (
        <StayTabs
          page={aside === null ? page : null}
          onGo={goPage}
        />
      ) : null}
    </View>
  );
}

/**
 * The first day: no property yet.
 *
 * It asks for as little as it can. The name is already known - they typed it
 * at sign-up, and it is the same string the business-type guesser read to work
 * out they were a place to stay - so it arrives filled in and editable rather
 * than as an empty box asking the same question a second time. What is
 * genuinely new is the kind of place, which sign-up never asked: "ที่พัก"
 * covers a hotel and a villa and a hostel, and the traveller-facing listing
 * needs to know which.
 */
function Opener({ suggestedName, onOpened }: { suggestedName: string; onOpened: () => void }) {
  const [name, setName] = React.useState(suggestedName);
  const [kind, setKind] = React.useState<StayType>('hotel');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const open = async () => {
    if (!name.trim()) { setError(t(copy.nameRequired)); return; }
    setBusy(true); setError(null);
    const result = await api.openStay({ name: name.trim(), propertyType: kind });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    onOpened();
  };

  return (
    <View style={{ ...card, gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Building2 size={24} color={color.brand} />
        <Heading size={21}>{t(copy.openTitle)}</Heading>
      </View>
      <Body colour="#5E7A92">{t(copy.openLead)}</Body>

      <View style={{ gap: 6 }}>
        <Label size={11}>{t(copy.nameLabel)}</Label>
        <TextInput
          accessibilityLabel={t(copy.nameLabel)}
          placeholder={t(copy.namePlaceholder)}
          placeholderTextColor="#9CB2BC"
          value={name}
          onChangeText={(next) => { setName(next); setError(null); }}
          style={{
            minHeight: 48, borderWidth: 1, borderColor: '#CBDFEC', borderRadius: radius.md,
            paddingHorizontal: 14, backgroundColor: '#fff', color: color.text, fontSize: 15,
          }}
        />
        {suggestedName && name === suggestedName
          ? <Label size={11} colour="#7B8FA3">{t(copy.nameFromSignup)}</Label>
          : null}
      </View>

      <View style={{ gap: 8 }}>
        <Label size={11}>{t(copy.typeLabel)}</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {STAY_TYPES.map((item) => {
            const active = kind === item.value;
            return (
              <Pressable
                key={item.value}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={t(item)}
                onPress={() => setKind(item.value)}
                style={{
                  minHeight: 42, justifyContent: 'center', paddingHorizontal: 14,
                  borderRadius: radius.md, borderWidth: 1,
                  borderColor: active ? color.brand : '#D7E7ED',
                  backgroundColor: active ? '#E8F6FB' : '#fff',
                }}
              >
                <Body size={13} colour={active ? color.brand : color.text}>{t(item)}</Body>
              </Pressable>
            );
          })}
        </View>
      </View>

      {error ? <Body size={13} colour={color.coralDeep}>{error}</Body> : null}
      <Button
        label="Open property" thai={t(copy.openAction)} chinese="创建住宿"
        busy={busy} busyLabel={t(copy.opening)} onPress={open}
      />
    </View>
  );
}

/** A corner link, the console's "จัดการ →" / "ดูทั้งหมด →". */
function More({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ minHeight: 32, justifyContent: 'center', paddingHorizontal: 4 }}
    >
      <Label size={11} colour={color.brand}>{`${label} →`}</Label>
    </Pressable>
  );
}

/*
  The 14-day board, on the overview.

  It is fetched here rather than folded into /stay because the desk already
  answers before this does, and a calendar that holds up the arrivals list is
  worse than one that fills in a moment later. A failure is simply no panel:
  the overview is still worth reading without it, and an error box for a
  secondary panel would look like the whole desk had broken.
*/
/**
 * Whether travellers can find this property, and what the listing still needs.
 *
 * Reads the same four steps as every other kind of business - see
 * `promote-profile.ts` - so a guesthouse and a noodle shop are asked for the
 * same things in the same order. A property with no listing at all is the
 * common case on day one and is not an error: it gets the sentence that says
 * what a listing is and a button that makes one.
 */
function StayPromote({ listing, onPromote }: {
  listing: Shop | null;
  onPromote?: (listingId?: string) => void;
}) {
  if (!listing) {
    return (
      <View style={{ ...card, gap: 10 }}>
        <Heading size={17}>{t(copy.promoteTitle)}</Heading>
        <Body size={13}>{t(copy.promoteNone)}</Body>
        {onPromote ? <Button label={t(copy.promoteCreate)} onPress={() => onPromote()} /> : null}
      </View>
    );
  }
  const profile: PromoteProfile = {
    name: listing.name,
    category: listing.category,
    description: listing.description,
    whereLabel: listing.address,
    needsAddress: true,
    // A saved listing normally has one, but a row from before the pin was
    // required would read as finished without this.
    hasPin: listing.lat !== null && listing.lng !== null,
    hasPhoto: listing.coverUrl !== null,
    phone: listing.phone,
    lineId: listing.lineId,
  };
  return (
    <PromoteChecklist
      profile={profile}
      state={listing.active ? 'live' : 'hidden'}
      onAction={onPromote && (() => onPromote(listing.id))}
      actionLabel={t(copy.promoteEdit)}
    />
  );
}

function MiniCalendar({ onGo }: { onGo: (next: StaySection) => void }) {
  const cal = useAsync(() => api.stayCalendar(), []);
  const days = cal.data?.total.days ?? [];
  if (cal.loading || cal.error || days.length === 0) return null;

  return (
    <View style={{ ...card, gap: 10 }}>
      <View style={{
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8,
      }}
      >
        <Heading size={17}>{t(copy.boardTitle)}</Heading>
        <More label={t(copy.manage)} onPress={() => onGo('rates')} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {days.map((day) => {
          const tone = DAY_TONE[day.state] ?? DAY_TONE.pending;
          return (
            <View
              key={day.date}
              accessibilityLabel={`${day.date} ${t(tone.word)}`}
              style={{
                flexGrow: 1, flexBasis: '13%', minWidth: 58, alignItems: 'center', gap: 2,
                paddingVertical: 8, borderRadius: radius.md, backgroundColor: tone.bg,
              }}
            >
              <Label size={11} colour={tone.fg}>{day.date.slice(8, 10)}</Label>
              <Label size={10} colour={tone.fg}>
                {day.available === null
                  ? '—'
                  : `${formatInteger(day.available)}/${formatInteger(day.totalRooms)}`}
              </Label>
              <Label size={9} colour={tone.fg}>{t(tone.word)}</Label>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const DAY_TONE: Record<string, { bg: string; fg: string; word: { en: string; th: string; zh: string } }> = {
  available: { bg: '#DBF7E7', fg: '#166A43', word: { en: 'Available', th: 'ว่าง', zh: '有房' } },
  low: { bg: '#FFF0C9', fg: '#775300', word: { en: 'Low', th: 'เหลือน้อย', zh: '紧张' } },
  full: { bg: '#FFE6E8', fg: '#A52C3C', word: { en: 'Full', th: 'เต็ม', zh: '满房' } },
  closed: { bg: '#EDF3F8', fg: '#5E7A92', word: { en: 'Closed', th: 'ปิดขาย', zh: '停售' } },
  pending: { bg: '#EDF3F8', fg: '#5E7A92', word: { en: 'Pending', th: 'รอยืนยัน', zh: '待确认' } },
};

function Desk({ view, onGo, listing, listingLoaded, onPromote }: {
  view: StayDeskView;
  onGo: (next: StaySection) => void;
  /** The public listing, or null when this property has never made one. */
  listing: Shop | null;
  listingLoaded: boolean;
  onPromote?: (listingId?: string) => void;
}) {
  const property = view.property!;
  const live = property.status === 'published';

  return (
    <>
      <View style={{ ...card, gap: 6 }}>
        <Heading size={22}>{t({ en: property.nameEn, th: property.nameTh, zh: property.nameTh })}</Heading>
        {property.province ? <Label size={11} colour="#7B8FA3">{property.province}</Label> : null}
        <View style={{
          alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 11, paddingVertical: 6,
          borderRadius: 999, backgroundColor: live ? '#DCF8E7' : '#FFF0C5',
        }}>
          <Label size={11} colour={live ? '#16824C' : '#8B6200'}>
            {live ? t(copy.published) : t(copy.draft)}
          </Label>
        </View>
        <Body size={13} colour="#7B8FA3">{t(copy.lead)}</Body>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Kpi icon={CalendarDays} label={t(copy.confirmed)} value={formatInteger(view.counts.confirmed)} />
        <Kpi icon={Users} label={t(copy.inHouse)} value={formatInteger(view.counts.inHouse)} />
        <Kpi
          icon={BedDouble}
          label={t(copy.occupancy)}
          value={view.counts.occupancy === null ? '—' : `${view.counts.occupancy}%`}
          note={view.counts.occupancy === null ? t(copy.noOccupancy) : undefined}
        />
        <Kpi
          icon={Building2}
          label={t(copy.onSale)}
          value={`${formatInteger(view.counts.roomsOnSale)}/${formatInteger(view.counts.roomsTotal)}`}
        />
      </View>

      {/*
        THE TWO THAT ARE NOT DAILY.

        Reports and settings have screens but no tab, because the bar is for
        the five things an owner opens while running the place and these are
        not among them: a report is read at the end of a month, and settings
        are touched when something changes. They are here, on the page
        somebody looking for them would start from, rather than taking two of
        the five places a thumb can reach.
      */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {ASIDE.map((key) => {
          const Icon = ASIDE_ICON[key];
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={asideLabel(key, view.counts.waitingNights)}
              onPress={() => onGo(key)}
              style={{
                flexGrow: 1, flexBasis: 150, flexDirection: 'row', alignItems: 'center', gap: 8,
                minHeight: 44, paddingHorizontal: 14, paddingVertical: 10,
                borderRadius: radius.md, backgroundColor: '#fff',
                borderWidth: 1, borderColor: '#CFE3F1',
              }}
            >
              <Icon size={17} color={color.brand} />
              <Label size={11} colour="#2B5876" style={{ flex: 1 }}>
                {asideLabel(key, view.counts.waitingNights)}
              </Label>
              <ChevronRight size={15} color="#7B8FA3" />
            </Pressable>
          );
        })}
      </View>

      {/*
        BEING FOUND COMES BEFORE BEING BOOKED, so it is drawn before the
        booking blockers rather than under them. The list below is about
        selling rooms; this card is about whether anyone knows the place
        exists, and the two were never the same question.
      */}
      {listingLoaded ? <StayPromote listing={listing} onPromote={onPromote} /> : null}

      {/* What is left to do, before anything else an operator might browse. */}
      <View style={{ ...card, gap: 10 }}>
        <Heading size={17}>{t(copy.blockersTitle)}</Heading>
        <Body size={13} colour="#7B8FA3">{t(copy.blockersAreBooking)}</Body>
        {view.blockers.length === 0
          ? (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <CheckCircle2 size={18} color="#16824C" />
              <Body size={13} colour="#16824C" style={{ flex: 1 }}>
                {live ? t(copy.published) : t(copy.allDone)}
              </Body>
            </View>
          )
          : view.blockers.map((blocker) => (
            <Pressable
              key={blocker}
              accessibilityRole="button"
              accessibilityLabel={`${t(BLOCKER_TEXT[blocker])} · ${t(copy.fixHere)}`}
              onPress={() => onGo(BLOCKER_SECTION[blocker])}
              style={{
                flexDirection: 'row', gap: 8, alignItems: 'flex-start',
                paddingVertical: 8, paddingHorizontal: 10, marginHorizontal: -10,
                borderRadius: radius.md, backgroundColor: '#FFF9EF',
              }}
            >
              <AlertCircle size={17} color="#C77700" />
              <View style={{ flex: 1, gap: 2 }}>
                <Body size={13}>{t(BLOCKER_TEXT[blocker])}</Body>
                <Label size={10} colour="#C77700">{t(copy.fixHere)}</Label>
              </View>
              {view.blockerStep[blocker] === undefined ? null : (
                <Label size={10} colour="#7B8FA3">{t(copy.step(view.blockerStep[blocker]!))}</Label>
              )}
              <ChevronRight size={16} color="#C77700" />
            </Pressable>
          ))}
      </View>

      <MiniCalendar onGo={onGo} />

      <View style={{ ...card, gap: 12 }}>
        <View style={{
          flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8,
        }}
        >
          <Heading size={17}>{t(copy.roomsTitle)}</Heading>
          <More label={t(copy.manageRooms)} onPress={() => onGo('rooms')} />
        </View>
        {view.rooms.length === 0 ? <Body size={13} colour="#7B8FA3">{t(copy.noRooms)}</Body> : null}
        {view.rooms.map((room) => {
          const status = roomStatus(room);
          return (
            <View key={room.roomTypeId} style={{ gap: 3, borderTopWidth: 1, borderTopColor: '#EDF4F8', paddingTop: 10 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <Body size={14} style={{ flex: 1 }}>{room.name}</Body>
                <Label size={11} colour={status.good ? '#16824C' : '#C77700'}>{status.text}</Label>
              </View>
              <Label size={11} colour="#7B8FA3">
                {t(copy.roomsWord(room.totalRooms))}
                {room.openNights > 0 ? ` · ${t(copy.openNights(room.openNights))}` : ''}
                {room.openUntil ? ` · ${room.openUntil}` : ''}
              </Label>
            </View>
          );
        })}
      </View>

      <View style={{ ...card, gap: 12 }}>
        <View style={{
          flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8,
        }}
        >
          <Heading size={17}>{t(copy.staysTitle)}</Heading>
          <More label={t(copy.seeAll)} onPress={() => onGo('bookings')} />
        </View>
        {view.stays.length === 0 ? <Body size={13} colour="#7B8FA3">{t(copy.noStays)}</Body> : null}
        {view.stays.map((stay) => (
          <View key={stay.id} style={{ gap: 3, borderTopWidth: 1, borderTopColor: '#EDF4F8', paddingTop: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
              <Body size={14} style={{ flex: 1 }}>{stay.guestName}</Body>
              <Label size={11} colour="#16824C">{t(copy.status[stay.status])}</Label>
            </View>
            <Label size={11} colour="#7B8FA3">
              {stay.checkInDate} → {stay.checkOutDate} · {stay.roomTypeName}
              {stay.roomNumber ? ` · ${stay.roomNumber}` : ''}
            </Label>
          </View>
        ))}
      </View>
    </>
  );
}
