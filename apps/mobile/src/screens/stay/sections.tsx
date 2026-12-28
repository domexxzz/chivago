import React from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import {
  BedDouble, CalendarDays, MessageSquare, Settings, Wallet,
} from 'lucide-react-native';
import { api } from '../../api/client.ts';
import type {
  StayCalendarDay, StayMessage, StayRatesView, StayRoomFull,
} from '../../api/stay.ts';
import { Button } from '../../components/Button.tsx';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { ErrorState, LoadingState } from '../../components/States.tsx';
import { useAsync } from '../../state/store.tsx';
import { color, gutter, radius } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';
import { formatInteger } from '../../i18n/format.ts';
import { Empty, Panel, Pill, card } from './ui.tsx';

/*
  THE SECTIONS BEHIND THE SIDEBAR.

  Each one reads one endpoint and says what it found. They are deliberately
  readers with two exceptions - answering a guest and saving the policy text -
  which are the two things that go stale while an operator is away from their
  desk. Everything else says plainly that it is edited on a computer, rather
  than offering a half-form that silently drops the photographs and bed
  configurations the console's version collects.

  SAYING SO IS THE POINT. A screen that just omits what it cannot do leaves
  the operator hunting. A screen that says "this is edited on a computer"
  costs one line and ends the hunt.
*/

const copy = {
  onComputer: {
    en: 'Added and edited on a computer, at the console.',
    th: 'เพิ่มและแก้ไขได้ที่คอมพิวเตอร์ ในหน้าคอนโซล',
    zh: '在电脑端控制台添加和编辑。',
  },

  // bookings
  bookings: { en: 'Reservations', th: 'การจอง', zh: '预订' },
  confirmed: { en: 'Confirmed', th: 'ยืนยันแล้ว', zh: '已确认' },
  arriving: { en: 'Arriving today', th: 'เช็กอินวันนี้', zh: '今日入住' },
  leaving: { en: 'Leaving today', th: 'เช็กเอาต์วันนี้', zh: '今日退房' },
  inHouse: { en: 'In house', th: 'กำลังเข้าพัก', zh: '在住' },
  cancelled: { en: 'Cancelled', th: 'ยกเลิก', zh: '已取消' },
  noBookings: { en: 'No reservations yet', th: 'ยังไม่มีการจอง', zh: '暂无预订' },
  guests: { en: 'guests', th: 'ผู้เข้าพัก', zh: '位住客' },
  nights: { en: 'nights', th: 'คืน', zh: '晚' },

  // rooms
  rooms: { en: 'Room types', th: 'ประเภทห้องพัก', zh: '房型' },
  noRooms: { en: 'No room types yet', th: 'ยังไม่มีประเภทห้อง', zh: '尚无房型' },
  addRoom: { en: 'Add a room type', th: 'เพิ่มประเภทห้อง', zh: '新增房型' },
  editRoom: { en: 'Edit', th: 'แก้ไข', zh: '编辑' },
  removeRoom: { en: 'Remove this room type', th: 'ลบประเภทห้องนี้', zh: '删除此房型' },
  roomName: { en: 'Room type name', th: 'ชื่อประเภทห้อง', zh: '房型名称' },
  bedTypeWord: { en: 'Bed', th: 'ประเภทเตียง', zh: '床型' },
  howManyRooms: { en: 'Rooms', th: 'จำนวนห้อง', zh: '房间数' },
  howManyPeople: { en: 'Guests', th: 'รับได้กี่คน', zh: '可住人数' },
  nightlyPrice: { en: 'Price per night (THB)', th: 'ราคาต่อคืน (บาท)', zh: '每晚价格（泰铢）' },
  notVerified: { en: 'not confirmed', th: 'ยังไม่ยืนยัน', zh: '未确认' },
  noPriceYet: { en: 'no price yet', th: 'ยังไม่ตั้งราคา', zh: '尚未定价' },
  bahtPerNight: { en: 'THB/night', th: 'บาท/คืน', zh: '泰铢/晚' },
  addPlan: { en: 'Add a price plan', th: 'เพิ่มแผนราคา', zh: '新增价格方案' },
  planName: { en: 'Plan name', th: 'ชื่อแผนราคา', zh: '方案名称' },
  addRoomFirst: { en: 'Add a room type first, then it can be priced.', th: 'เพิ่มประเภทห้องก่อน แล้วจึงตั้งราคาได้', zh: '请先新增房型，然后才能定价。' },
  editRates: { en: 'Set price and rooms open', th: 'แก้ราคาและห้องว่าง', zh: '设置价格与可售房量' },
  fromDate: { en: 'From (YYYY-MM-DD)', th: 'ตั้งแต่ (ปปปป-ดด-วว)', zh: '起始日 (YYYY-MM-DD)' },
  toDate: { en: 'To (YYYY-MM-DD)', th: 'ถึง (ปปปป-ดด-วว)', zh: '结束日 (YYYY-MM-DD)' },
  priceEachNight: { en: 'Price per night', th: 'ราคาต่อคืน', zh: '每晚价格' },
  roomsOpen: { en: 'Rooms open', th: 'เปิดขายกี่ห้อง', zh: '可售房量' },
  minStayWord: { en: 'Minimum nights', th: 'พักขั้นต่ำ (คืน)', zh: '最少入住晚数' },
  stopSell: { en: 'Closed for sale', th: 'ปิดขายช่วงนี้', zh: '停售' },
  on: { en: 'on', th: 'เปิดอยู่', zh: '已开启' },
  savedNights: { en: 'Saved', th: 'บันทึกแล้ว', zh: '已保存' },
  save: { en: 'Save', th: 'บันทึก', zh: '保存' },
  cancel: { en: 'Cancel', th: 'ยกเลิก', zh: '取消' },
  onSale: { en: 'On sale', th: 'เปิดขายแล้ว', zh: '在售' },
  needsRate: { en: 'Needs a price', th: 'ยังไม่มีราคา', zh: '缺少价格' },
  needsNights: { en: 'No nights open', th: 'ยังไม่เปิดคืนไหน', zh: '未开放日期' },
  needsPublish: { en: 'Property is a draft', th: 'ที่พักยังเป็นฉบับร่าง', zh: '住宿仍是草稿' },
  roomsWord: { en: 'rooms', th: 'ห้อง', zh: '间' },
  unverified: { en: 'Room count not confirmed', th: 'ยังไม่ยืนยันจำนวนห้อง', zh: '房量未确认' },
  inService: { en: 'in service', th: 'พร้อมใช้', zh: '可用' },

  // rates
  rates: { en: 'Rate plans', th: 'แผนราคา', zh: '价格方案' },
  noPlans: { en: 'No rate plans yet', th: 'ยังไม่มีแผนราคา', zh: '尚无价格方案' },
  board: { en: '14-day availability', th: 'ปฏิทินห้องว่าง 14 วัน', zh: '14天房态' },
  withBreakfast: { en: 'Breakfast included', th: 'รวมอาหารเช้า', zh: '含早餐' },
  roomOnly: { en: 'Room only', th: 'ไม่รวมอาหารเช้า', zh: '不含早餐' },
  minNights: { en: 'Min', th: 'พักขั้นต่ำ', zh: '最少' },
  available: { en: 'Available', th: 'ว่าง', zh: '有房' },
  low: { en: 'Low', th: 'เหลือน้อย', zh: '紧张' },
  full: { en: 'Full', th: 'เต็ม', zh: '满房' },
  closed: { en: 'Closed', th: 'ปิดขาย', zh: '停售' },
  pending: { en: 'Pending', th: 'รอยืนยัน', zh: '待确认' },

  // messages
  messages: { en: 'Guest messages', th: 'ข้อความจากลูกค้า', zh: '住客消息' },
  waiting: { en: 'Waiting for you', th: 'รอคุณตอบ', zh: '待回复' },
  inProgress: { en: 'In progress', th: 'กำลังติดตาม', zh: '跟进中' },
  closedMsgs: { en: 'Closed', th: 'ปิดแล้ว', zh: '已关闭' },
  noMessages: { en: 'No questions yet', th: 'ยังไม่มีคำถาม', zh: '暂无提问' },
  writeAnswer: { en: 'Write your answer', th: 'เขียนคำตอบ', zh: '写下回复' },
  quote: { en: 'Price, in baht (optional)', th: 'ราคา บาท (ไม่ใส่ก็ได้)', zh: '价格（泰铢，可选）' },
  send: { en: 'Send answer', th: 'ส่งคำตอบ', zh: '发送回复' },
  yourAnswer: { en: 'Your answer', th: 'คำตอบของคุณ', zh: '您的回复' },
  quoted: { en: 'Quoted', th: 'เสนอราคา', zh: '报价' },
  forDate: { en: 'Asking about', th: 'ถามถึงวันที่', zh: '询问日期' },
  people: { en: 'people', th: 'คน', zh: '人' },
  notABooking: {
    en: 'A question, not a booking. Answering does not reserve a room.',
    th: 'นี่คือคำถาม ไม่ใช่การจอง การตอบไม่ได้เป็นการจองห้อง',
    zh: '这是提问，不是预订。回复不会预留房间。',
  },

  // settings
  settings: { en: 'Property settings', th: 'ตั้งค่าที่พัก', zh: '住宿设置' },
  published: { en: 'Published', th: 'เผยแพร่แล้ว', zh: '已发布' },
  draft: { en: 'Draft', th: 'ฉบับร่าง', zh: '草稿' },
  stillNeeded: { en: 'Still needed before publishing', th: 'ยังต้องทำก่อนเผยแพร่', zh: '发布前仍需完成' },
  readyToPublish: {
    en: 'Nothing is blocking publication.',
    th: 'ไม่มีอะไรค้างแล้ว พร้อมเผยแพร่',
    zh: '没有阻碍，可以发布。',
  },
  policies: { en: 'Policies', th: 'นโยบายที่พัก', zh: '住宿政策' },
  savePolicies: { en: 'Save policies', th: 'บันทึกนโยบาย', zh: '保存政策' },
  allPolicies: {
    en: 'Every policy must be filled in - a blank one reads to a traveller as having no rule at all.',
    th: 'ต้องกรอกให้ครบทุกข้อ เพราะข้อที่เว้นว่างนักท่องเที่ยวจะอ่านว่าไม่มีกฎเรื่องนั้น',
    zh: '每项都必须填写：留空会让旅客以为没有相关规定。',
  },
  saved: { en: 'Saved', th: 'บันทึกแล้ว', zh: '已保存' },
  photos: { en: 'photos', th: 'รูป', zh: '张照片' },
} as const;

/** The publish blockers, in the operator's language. Same codes as the desk. */
export const BLOCKER_TEXT: Record<string, { en: string; th: string; zh: string }> = {
  description: { en: 'Property description', th: 'คำอธิบายที่พัก', zh: '住宿简介' },
  location: { en: 'Location on the map', th: 'ตำแหน่งบนแผนที่', zh: '地图位置' },
  property_photo: { en: 'A photo of the property', th: 'รูปภาพที่พัก', zh: '住宿照片' },
  no_room_type: { en: 'At least one room type', th: 'ประเภทห้องอย่างน้อยหนึ่งแบบ', zh: '至少一个房型' },
  room_count: { en: 'Confirm the room count', th: 'ยืนยันจำนวนห้อง', zh: '确认房量' },
  room_photo: { en: 'A photo for each room', th: 'รูปของแต่ละห้อง', zh: '每个房型的照片' },
  rate_plan: { en: 'A rate plan for each room', th: 'แผนราคาของแต่ละห้อง', zh: '每个房型的价格方案' },
  no_availability: { en: 'Open some nights for sale', th: 'เปิดคืนที่ขายได้', zh: '开放可售日期' },
  room_availability: { en: 'Open nights for every room', th: 'เปิดคืนให้ครบทุกห้อง', zh: '为每个房型开放日期' },
  rate_price: { en: 'A price on every open night', th: 'ใส่ราคาทุกคืนที่เปิดขาย', zh: '为每个开放日期定价' },
  policies: { en: 'Property policies', th: 'นโยบายที่พัก', zh: '住宿政策' },
};

const nightsBetween = (from: string, to: string): number =>
  Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000));

/** The short "18 ธ.ค." the console's calendar cells use. */
const dayLabel = (iso: string): string => iso.slice(8, 10);

function Note({ children }: { children: React.ReactNode }) {
  return <Label size={11} colour="#7B8FA3">{children}</Label>;
}

/* --------------------------------------------------------------- bookings */

export function BookingsSection() {
  const data = useAsync(() => api.stayBookings(), []);
  if (data.loading) return <LoadingState />;
  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />;
  const view = data.data;
  if (!view) return null;

  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {([
          [copy.confirmed, view.counts.confirmed],
          [copy.arriving, view.counts.arrivingToday],
          [copy.leaving, view.counts.leavingToday],
          [copy.inHouse, view.counts.inHouse],
        ] as const).map(([label, value]) => (
          <View key={label.en} style={{ ...card, flexGrow: 1, flexBasis: 170, minWidth: 150, gap: 2 }}>
            <Label size={11} colour="#5E7A92">{t(label)}</Label>
            <Heading size={24}>{formatInteger(value)}</Heading>
          </View>
        ))}
      </View>

      <Panel title={t(copy.bookings)} icon={CalendarDays}>
        {view.stays.length === 0 ? <Empty title={t(copy.noBookings)} /> : (
          <View style={{ gap: 10 }}>
            {view.stays.map((stay) => {
              const off = stay.status === 'cancelled';
              return (
                <View
                  key={stay.id}
                  style={{
                    flexDirection: 'row', gap: 12, alignItems: 'center',
                    padding: 12, borderRadius: radius.md,
                    backgroundColor: off ? '#F7F7F8' : '#F8FCFF',
                    borderWidth: 1, borderColor: off ? '#E4E4E7' : '#DCEAF4',
                    opacity: off ? 0.75 : 1,
                  }}
                >
                  <View style={{
                    width: 56, alignItems: 'center', justifyContent: 'center',
                    paddingVertical: 8, borderRadius: radius.md,
                    backgroundColor: off ? '#9FA6AE' : color.brand,
                  }}
                  >
                    <Heading size={22} colour="#fff">{dayLabel(stay.checkInDate)}</Heading>
                    <Label size={9} colour="#E8F3FB">{stay.checkInDate.slice(0, 7)}</Label>
                  </View>
                  <View style={{ flex: 1, gap: 3 }}>
                    <View style={{
                      flexDirection: 'row', justifyContent: 'space-between',
                      alignItems: 'center', gap: 8,
                    }}
                    >
                      <Body size={14}>{stay.guestName}</Body>
                      <Pill
                        text={off ? t(copy.cancelled) : t(copy.confirmed)}
                        tone={off ? 'mute' : 'good'}
                      />
                    </View>
                    <Note>{stay.roomTypeName}{stay.roomNumber ? ` · ${stay.roomNumber}` : ''}</Note>
                    <Note>
                      {`${stay.checkInDate} → ${stay.checkOutDate} · `}
                      {`${formatInteger(nightsBetween(stay.checkInDate, stay.checkOutDate))} ${t(copy.nights)} · `}
                      {`${formatInteger(stay.adults + stay.children)} ${t(copy.guests)}`}
                    </Note>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </Panel>
    </>
  );
}

/* ------------------------------------------------------------------ rooms */

/** The first unmet gate, in order, or null when the room is sellable. */
function roomGate(line: StayRoomFull): string | null {
  if (!line.room.roomCountVerified) return t(copy.unverified);
  if (line.needsRatePlan) return t(copy.needsRate);
  if (line.needsOpenNights) return t(copy.needsNights);
  if (line.needsPublish) return t(copy.needsPublish);
  return null;
}

/*
  THE ROOM TYPE FORM.

  Five fields, and they are the five an owner can answer from memory while
  standing in the room: what it is called, what the bed is, how many of them
  there are, how many people fit, what a night costs. The web console asks
  for about thirty, which is the right number for somebody at a desk with
  the brochure open and the wrong number for somebody on a phone who just
  wants the room listed.

  Everything it does not ask is filled in server-side with the values the
  console's own inputs start at - see stay-setup.ts. So this is a SHORTER
  form onto the same room type, not a lesser kind of room type: the console
  opens it afterwards and finds a normal room with the rest left at its
  defaults, ready to be filled in.

  It is also the editor. The same five fields, with the current values in
  them, is what "แก้ไข" opens - one form to build and to maintain, so the
  two cannot drift apart.
*/
type RoomForm = { name: string; bedType: string; totalRooms: string; maxAdults: string; minRateTHB: string };

const EMPTY_ROOM_FORM: RoomForm = { name: '', bedType: '', totalRooms: '', maxAdults: '', minRateTHB: '' };

const formFor = (line: StayRoomFull): RoomForm => ({
  name: line.room.name,
  bedType: line.room.bedType,
  totalRooms: String(line.room.totalRooms),
  maxAdults: String(line.room.maxAdults),
  /* Never '' for a room that has a price: saving would wipe it. */
  minRateTHB: line.room.minRateTHB === null ? '' : String(line.room.minRateTHB),
});

function RoomFields({ form, onChange }: { form: RoomForm; onChange: (next: RoomForm) => void }) {
  const field = (
    key: keyof RoomForm,
    label: { en: string; th: string; zh: string },
    numeric: boolean,
  ) => (
    <View style={{ flexGrow: 1, flexBasis: numeric ? 96 : 200, gap: 4 }}>
      <Label size={10} colour="#5E7A92">{t(label)}</Label>
      <TextInput
        accessibilityLabel={t(label)}
        value={form[key]}
        onChangeText={(next) => onChange({ ...form, [key]: next })}
        keyboardType={numeric ? 'number-pad' : 'default'}
        style={{
          minHeight: 44, paddingHorizontal: 12, borderRadius: radius.sm,
          backgroundColor: '#fff', borderWidth: 1, borderColor: '#CFE3F1', color: '#123',
        }}
      />
    </View>
  );

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {field('name', copy.roomName, false)}
      {field('bedType', copy.bedTypeWord, false)}
      {field('totalRooms', copy.howManyRooms, true)}
      {field('maxAdults', copy.howManyPeople, true)}
      {field('minRateTHB', copy.nightlyPrice, true)}
    </View>
  );
}

export function RoomsSection() {
  const data = useAsync(() => api.stayRooms(), []);
  /*
    `editing` is a room type id, or '' for the add form, or null for neither.
    One piece of state rather than two booleans, so the add form and an
    editor can never both be open and disagree about what is being saved.
  */
  const [editing, setEditing] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<RoomForm>(EMPTY_ROOM_FORM);
  const [saving, setSaving] = React.useState(false);
  const [failed, setFailed] = React.useState<string | null>(null);

  const open = (line: StayRoomFull | null) => {
    setFailed(null);
    setEditing(line ? line.room.id : '');
    setForm(line ? formFor(line) : EMPTY_ROOM_FORM);
  };

  const save = async () => {
    setSaving(true);
    setFailed(null);
    /*
      The numbers go over as numbers, and a blank price goes over as null
      rather than 0 - 0 is a free room, which is a different claim from "I
      have not set a price yet". The server validates all of it again.
    */
    const draft = {
      name: form.name.trim(),
      bedType: form.bedType.trim(),
      totalRooms: Number(form.totalRooms),
      maxAdults: Number(form.maxAdults),
      minRateTHB: form.minRateTHB.trim() === '' ? null : Number(form.minRateTHB),
    };
    const res = editing
      ? await api.editStayRoomType({ ...draft, roomTypeId: editing })
      : await api.addStayRoomType(draft);
    setSaving(false);
    if (!res.ok) { setFailed(res.error); return; }
    setEditing(null);
    data.reload();
  };

  const remove = async (roomTypeId: string) => {
    setSaving(true);
    setFailed(null);
    const res = await api.removeStayRoomType({ roomTypeId });
    setSaving(false);
    if (!res.ok) { setFailed(res.error); return; }
    setEditing(null);
    data.reload();
  };

  if (data.loading) return <LoadingState />;
  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />;
  const view = data.data;
  if (!view) return null;

  return (
    <Panel title={t(copy.rooms)} icon={BedDouble}>
      {editing !== null ? (
        <View style={{ gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: '#F2F8FD', borderWidth: 1, borderColor: '#CFE3F1' }}>
          <Body size={14}>{t(editing ? copy.editRoom : copy.addRoom)}</Body>
          <RoomFields form={form} onChange={setForm} />
          {failed ? <Note>{failed}</Note> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button label={t(copy.save)} onPress={() => { void save(); }} disabled={saving} />
            <Button label={t(copy.cancel)} variant="secondary" onPress={() => setEditing(null)} disabled={saving} />
            {editing ? (
              <Button label={t(copy.removeRoom)} variant="ghost" onPress={() => { void remove(editing); }} disabled={saving} />
            ) : null}
          </View>
        </View>
      ) : (
        <Button label={t(copy.addRoom)} onPress={() => open(null)} />
      )}
      {failed && editing === null ? <Note>{failed}</Note> : null}
      {view.rooms.length === 0 ? <Empty title={t(copy.noRooms)} /> : (
        <View style={{ gap: 10 }}>
          {view.rooms.map((line) => {
            const gate = roomGate(line);
            return (
              <View
                key={line.room.id}
                style={{
                  gap: 6, padding: 12, borderRadius: radius.md, backgroundColor: '#F8FCFF',
                  borderWidth: 1, borderColor: '#DCEAF4',
                }}
              >
                <View style={{
                  flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8,
                }}
                >
                  <Body size={14}>{line.room.name}</Body>
                  <Pill
                    text={gate ?? t(copy.onSale)}
                    tone={gate ? 'wait' : 'good'}
                  />
                </View>
                {/*
                  The edit opens on the room it names, so a property with
                  five room types does not need the owner to re-pick which
                  one they meant after the form opens.
                */}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${t(copy.editRoom)} · ${line.room.name}`}
                  onPress={() => open(line)}
                  style={{
                    alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center',
                    paddingHorizontal: 12, borderRadius: radius.sm,
                    backgroundColor: '#fff', borderWidth: 1, borderColor: '#CFE3F1',
                  }}
                >
                  <Label size={10} colour={color.brand}>{t(copy.editRoom)}</Label>
                </Pressable>
                <Note>
                  {`${formatInteger(line.room.totalRooms)} ${t(copy.roomsWord)}`}
                  {line.unitsListed > 0
                    ? ` · ${formatInteger(line.unitsActive)}/${formatInteger(line.unitsListed)} ${t(copy.inService)}`
                    : ''}
                  {` · ${formatInteger(line.room.maxAdults)} ${t(copy.people)}`}
                  {` · ${formatInteger(line.room.bedCount)} × ${line.room.bedType}`}
                  {/*
                    The price last, because it is the figure an owner scans
                    the list for. "No price yet" is said in words rather than
                    shown as a dash: a dash reads like a missing value, and
                    this one is a thing they still have to do.
                  */}
                  {line.room.minRateTHB === null
                    ? ` · ${t(copy.noPriceYet)}`
                    : ` · ${formatInteger(line.room.minRateTHB)} ${t(copy.bahtPerNight)}`}
                </Note>
              </View>
            );
          })}
        </View>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ rates */

const DAY_TONE: Record<StayCalendarDay['state'], { bg: string; fg: string; word: { en: string; th: string; zh: string } }> = {
  available: { bg: '#DBF7E7', fg: '#166A43', word: copy.available },
  low: { bg: '#FFF0C9', fg: '#775300', word: copy.low },
  full: { bg: '#FFE6E8', fg: '#A52C3C', word: copy.full },
  closed: { bg: '#EDF3F8', fg: '#5E7A92', word: copy.closed },
  pending: { bg: '#EDF3F8', fg: '#5E7A92', word: copy.pending },
  /*
    Not a state of the night - a state of the ROOM. The physical count has
    not been confirmed, so the server declines to say how many are free
    rather than guessing. It reads the same as pending because from the
    board's point of view it is the same thing: nothing to show yet, and a
    reason that lives on the rooms page.
  */
  unverified: { bg: '#EDF3F8', fg: '#5E7A92', word: copy.notVerified },
};

/*
  THE PRICE AND AVAILABILITY FORM.

  One form does both, because on this screen they are one action. An owner
  does not think "set December 28th to 30th to 1,500 baht" and then, as a
  separate job, "open four rooms on December 28th to 30th" - they think
  "high season, four rooms, fifteen hundred". Splitting it would mean typing
  the date range twice and would let the two drift apart, which is how a
  night ends up priced but closed.

  The range is the thing to get right. `setRateAndAvailability` writes every
  night from start to end inclusive, so this says how many nights that was
  afterwards rather than only that it saved - the difference between
  pricing three nights and pricing three hundred is one typed character.
*/
type RateForm = {
  roomTypeId: string; ratePlanId: string; startDate: string; endDate: string;
  roomsForSale: string; priceTHB: string; minStay: string; stopSell: boolean;
};

const rateFormFor = (view: StayRatesView): RateForm => {
  const plan = view.plans[0];
  return {
    roomTypeId: plan?.roomTypeId ?? '',
    ratePlanId: plan?.id ?? '',
    startDate: view.today,
    endDate: view.today,
    roomsForSale: '', priceTHB: '', minStay: '1', stopSell: false,
  };
};

export function RatesSection() {
  const data = useAsync(() => api.stayRates(), []);
  const [planName, setPlanName] = React.useState('');
  const [planRoom, setPlanRoom] = React.useState('');
  const [form, setForm] = React.useState<RateForm | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState<string | null>(null);
  const [wrote, setWrote] = React.useState<number | null>(null);

  const addPlan = async (view: StayRatesView) => {
    setBusy(true); setFailed(null);
    const roomTypeId = planRoom || Object.keys(view.roomNames)[0] || '';
    const res = await api.addStayRatePlan({ roomTypeId, name: planName.trim() });
    setBusy(false);
    if (!res.ok) { setFailed(res.error); return; }
    setPlanName(''); setPlanRoom('');
    data.reload();
  };

  const saveRates = async () => {
    if (!form) return;
    setBusy(true); setFailed(null); setWrote(null);
    const res = await api.setStayRates({
      roomTypeId: form.roomTypeId,
      ratePlanId: form.ratePlanId,
      startDate: form.startDate.trim(),
      endDate: form.endDate.trim(),
      roomsForSale: Number(form.roomsForSale),
      priceTHB: Number(form.priceTHB),
      minStay: Number(form.minStay),
      stopSell: form.stopSell,
    });
    setBusy(false);
    if (!res.ok) { setFailed(res.error); return; }
    setWrote(res.data.nights);
    setForm(null);
    data.reload();
  };

  if (data.loading) return <LoadingState />;
  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />;
  const view = data.data;
  if (!view) return null;

  const field = (
    label: { en: string; th: string; zh: string },
    value: string,
    onText: (next: string) => void,
    numeric = false,
    basis = 120,
  ) => (
    <View key={t(label)} style={{ flexGrow: 1, flexBasis: basis, gap: 4 }}>
      <Label size={10} colour="#5E7A92">{t(label)}</Label>
      <TextInput
        accessibilityLabel={t(label)}
        value={value}
        onChangeText={onText}
        keyboardType={numeric ? 'number-pad' : 'default'}
        style={{
          minHeight: 44, paddingHorizontal: 12, borderRadius: radius.sm,
          backgroundColor: '#fff', borderWidth: 1, borderColor: '#CFE3F1', color: '#123',
        }}
      />
    </View>
  );

  return (
    <>
      {/*
        THE BOARD, ONE ROW PER ROOM TYPE, scrolling sideways.

        Fourteen columns do not fit across a phone and never will, so the
        table scrolls horizontally while the page scrolls down - the one
        place sideways scrolling is right, because a calendar IS wider than
        a phone and squeezing it into one would make every figure unreadable.
        The room name travels with the row rather than sitting in a frozen
        first column, so a scrolled row still says what it is about.
      */}
      <Panel title={t(copy.board)} icon={CalendarDays}>
        {view.calendar.rooms.length === 0 ? <Empty title={t(copy.noRooms)} /> : (
          <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ gap: 14 }}>
            <View style={{ gap: 10 }}>
              {view.calendar.rooms.map((room) => {
                const plan = view.plans.find((p) => p.roomTypeId === room.roomTypeId);
                const prices = plan ? view.prices[plan.id] ?? {} : {};
                return (
                  <View key={room.roomTypeId ?? room.roomTypeName} style={{ gap: 4 }}>
                    <Label size={11} colour="#2B5876">{room.roomTypeName}</Label>
                    <View style={{ flexDirection: 'row', gap: 4 }}>
                      {room.days.map((day) => {
                        const tone = DAY_TONE[day.state] ?? DAY_TONE.pending;
                        const price = prices[day.date];
                        return (
                          <View
                            key={day.date}
                            accessibilityLabel={`${room.roomTypeName} ${day.date} ${t(tone.word)}`}
                            style={{
                              width: 62, alignItems: 'center', gap: 2,
                              paddingVertical: 8, borderRadius: radius.md, backgroundColor: tone.bg,
                            }}
                          >
                            <Label size={11} colour={tone.fg}>{dayLabel(day.date)}</Label>
                            <Label size={10} colour={tone.fg}>
                              {day.available === null
                                ? '—'
                                : `${formatInteger(day.available)}/${formatInteger(day.totalRooms)}`}
                            </Label>
                            {/*
                              A night with no price shows a dash, not 0 - the
                              gate that stops publishing is "nobody set a
                              price", and 0 would read like a free room.
                            */}
                            <Label size={9} colour={tone.fg}>
                              {price === undefined ? '—' : formatInteger(price)}
                            </Label>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                );
              })}
            </View>
          </ScrollView>
        )}
      </Panel>

      <Panel title={t(copy.rates)} icon={Wallet}>
        {wrote !== null ? (
          <Note>{`${t(copy.savedNights)} ${formatInteger(wrote)} ${t(copy.nights)}`}</Note>
        ) : null}
        {failed ? <Note>{failed}</Note> : null}

        {view.plans.length === 0 ? (
          <View style={{ gap: 10 }}>
            <Empty title={t(copy.noPlans)} />
            {Object.keys(view.roomNames).length === 0 ? (
              <Note>{t(copy.addRoomFirst)}</Note>
            ) : (
              <View style={{ gap: 10 }}>
                {/*
                  Which room the plan is for only needs asking when there is
                  more than one room type. With one, asking would be a
                  question with a single possible answer.
                */}
                {Object.keys(view.roomNames).length > 1 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {Object.entries(view.roomNames).map(([id, name]) => {
                      const on = (planRoom || Object.keys(view.roomNames)[0]) === id;
                      return (
                        <Pressable
                          key={id}
                          accessibilityRole="button"
                          accessibilityLabel={name}
                          accessibilityState={{ selected: on }}
                          onPress={() => setPlanRoom(id)}
                          style={{
                            minHeight: 44, justifyContent: 'center', paddingHorizontal: 14,
                            borderRadius: radius.lg, borderWidth: 1,
                            backgroundColor: on ? color.brand : '#fff',
                            borderColor: on ? color.brand : '#CFE3F1',
                          }}
                        >
                          <Label size={10} colour={on ? '#fff' : '#2B5876'}>{name}</Label>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                  {field(copy.planName, planName, setPlanName, false, 200)}
                </View>
                <Button
                  label={t(copy.addPlan)}
                  onPress={() => { void addPlan(view); }}
                  disabled={busy}
                />
              </View>
            )}
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {view.plans.map((plan) => (
              <View
                key={plan.id}
                style={{
                  gap: 4, padding: 12, borderRadius: radius.md, backgroundColor: '#F8FCFF',
                  borderWidth: 1, borderColor: '#DCEAF4',
                }}
              >
                <Body size={14}>{plan.name}</Body>
                <Note>{view.roomNames[plan.roomTypeId] ?? plan.roomTypeId}</Note>
                <Note>
                  {plan.breakfastIncluded ? t(copy.withBreakfast) : t(copy.roomOnly)}
                  {` · ${t(copy.minNights)} ${formatInteger(plan.minNights)} ${t(copy.nights)}`}
                </Note>
              </View>
            ))}

            {form === null ? (
              <Button label={t(copy.editRates)} onPress={() => { setWrote(null); setForm(rateFormFor(view)); }} />
            ) : (
              <View style={{
                gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: '#F2F8FD',
                borderWidth: 1, borderColor: '#CFE3F1',
              }}
              >
                <Body size={14}>{t(copy.editRates)}</Body>
                {view.plans.length > 1 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {view.plans.map((plan) => {
                      const on = form.ratePlanId === plan.id;
                      return (
                        <Pressable
                          key={plan.id}
                          accessibilityRole="button"
                          accessibilityLabel={plan.name}
                          accessibilityState={{ selected: on }}
                          onPress={() => setForm({ ...form, ratePlanId: plan.id, roomTypeId: plan.roomTypeId })}
                          style={{
                            minHeight: 44, justifyContent: 'center', paddingHorizontal: 14,
                            borderRadius: radius.lg, borderWidth: 1,
                            backgroundColor: on ? color.brand : '#fff',
                            borderColor: on ? color.brand : '#CFE3F1',
                          }}
                        >
                          <Label size={10} colour={on ? '#fff' : '#2B5876'}>{plan.name}</Label>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                  {field(copy.fromDate, form.startDate, (v) => setForm({ ...form, startDate: v }), false, 130)}
                  {field(copy.toDate, form.endDate, (v) => setForm({ ...form, endDate: v }), false, 130)}
                  {field(copy.priceEachNight, form.priceTHB, (v) => setForm({ ...form, priceTHB: v }), true)}
                  {field(copy.roomsOpen, form.roomsForSale, (v) => setForm({ ...form, roomsForSale: v }), true)}
                  {field(copy.minStayWord, form.minStay, (v) => setForm({ ...form, minStay: v }), true)}
                </View>
                {/*
                  Stop sell is a switch rather than a number because it is a
                  decision, not a quantity: these nights are not for sale at
                  any price. It writes alongside the price so a closed run
                  still has its price ready for when it reopens.
                */}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(copy.stopSell)}
                  accessibilityState={{ selected: form.stopSell }}
                  onPress={() => setForm({ ...form, stopSell: !form.stopSell })}
                  style={{
                    alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center',
                    paddingHorizontal: 14, borderRadius: radius.lg, borderWidth: 1,
                    backgroundColor: form.stopSell ? '#A52C3C' : '#fff',
                    borderColor: form.stopSell ? '#A52C3C' : '#CFE3F1',
                  }}
                >
                  <Label size={10} colour={form.stopSell ? '#fff' : '#2B5876'}>
                    {`${t(copy.stopSell)}${form.stopSell ? ` · ${t(copy.on)}` : ''}`}
                  </Label>
                </Pressable>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <Button label={t(copy.save)} onPress={() => { void saveRates(); }} disabled={busy} />
                  <Button label={t(copy.cancel)} variant="secondary" onPress={() => setForm(null)} disabled={busy} />
                </View>
              </View>
            )}
          </View>
        )}
      </Panel>
    </>
  );
}

/* --------------------------------------------------------------- messages */

function Answer({ message, onAnswered }: { message: StayMessage; onAnswered: () => void }) {
  const [answer, setAnswer] = React.useState('');
  const [quote, setQuote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);

  const send = async () => {
    setBusy(true);
    setProblem(null);
    /*
      A blank price box is sent as null, not as 0. Zero is a real answer - it
      says the stay is free - and a traveller must never be told that because
      somebody left a box empty.
    */
    const trimmed = quote.trim();
    const result = await api.answerStayMessage({
      inquiryId: message.id,
      answer,
      quoteTHB: trimmed === '' ? null : Number(trimmed),
    });
    setBusy(false);
    if (result.ok) { onAnswered(); return; }
    setProblem(result.error);
  };

  return (
    <View style={{ gap: 8, marginTop: 8 }}>
      <TextInput
        accessibilityLabel={t(copy.writeAnswer)}
        placeholder={t(copy.writeAnswer)}
        placeholderTextColor="#9FB3C4"
        value={answer}
        onChangeText={setAnswer}
        multiline
        style={{
          minHeight: 84, borderWidth: 1, borderColor: '#CFE3F1', borderRadius: radius.md,
          padding: 12, backgroundColor: '#fff', color: color.text, fontSize: 15,
          textAlignVertical: 'top',
        }}
      />
      <TextInput
        accessibilityLabel={t(copy.quote)}
        placeholder={t(copy.quote)}
        placeholderTextColor="#9FB3C4"
        value={quote}
        onChangeText={setQuote}
        keyboardType="number-pad"
        style={{
          minHeight: 46, borderWidth: 1, borderColor: '#CFE3F1', borderRadius: radius.md,
          paddingHorizontal: 12, backgroundColor: '#fff', color: color.text, fontSize: 15,
        }}
      />
      {problem ? <Label size={11} colour={color.coralDeep}>{problem}</Label> : null}
      <Button
        label={t(copy.send)}
        onPress={() => { void send(); }}
        disabled={busy || answer.trim() === ''}
      />
    </View>
  );
}

function MessageCard({ message, onAnswered }: { message: StayMessage; onAnswered: () => void }) {
  const waiting = message.now === 'sent';
  return (
    <View style={{
      gap: 6, padding: 12, borderRadius: radius.md, backgroundColor: '#F8FCFF',
      borderWidth: 1, borderColor: '#DCEAF4',
    }}
    >
      <View style={{
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8,
      }}
      >
        <Note>
          {`${t(copy.forDate)} ${message.forDate} · ${formatInteger(message.partySize)} ${t(copy.people)}`}
        </Note>
        <Pill
          text={waiting ? t(copy.waiting) : message.now === 'answered' ? t(copy.inProgress) : t(copy.closedMsgs)}
          tone={waiting ? 'wait' : message.now === 'answered' ? 'good' : 'mute'}
        />
      </View>
      <Body size={14}>{message.message}</Body>
      {message.answer ? (
        <View style={{
          gap: 2, marginTop: 4, padding: 10, borderRadius: radius.md, backgroundColor: '#EDF7FF',
          borderLeftWidth: 3, borderLeftColor: color.brand,
        }}
        >
          <Label size={10} colour="#5E7A92">{t(copy.yourAnswer)}</Label>
          <Body size={13}>{message.answer}</Body>
          {message.quoteTHB !== null
            ? <Note>{`${t(copy.quoted)} ${formatInteger(message.quoteTHB)} ฿`}</Note>
            : null}
        </View>
      ) : null}
      {waiting ? <Answer message={message} onAnswered={onAnswered} /> : null}
    </View>
  );
}

export function MessagesSection() {
  const data = useAsync(() => api.stayMessages(), []);
  if (data.loading) return <LoadingState />;
  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />;
  const view = data.data;
  if (!view) return null;

  const groups = [
    { label: copy.waiting, items: view.waiting },
    { label: copy.inProgress, items: view.open },
    { label: copy.closedMsgs, items: view.closed },
  ] as const;
  const total = view.waiting.length + view.open.length + view.closed.length;

  return (
    <>
      <Panel title={t(copy.messages)} icon={MessageSquare}>
        <Note>{t(copy.notABooking)}</Note>
        {total === 0 ? <Empty title={t(copy.noMessages)} /> : null}
      </Panel>
      {groups.filter((g) => g.items.length > 0).map((group) => (
        <Panel
          key={group.label.en}
          title={`${t(group.label)} · ${formatInteger(group.items.length)}`}
        >
          <View style={{ gap: 10 }}>
            {group.items.map((message) => (
              <MessageCard key={message.id} message={message} onAnswered={data.reload} />
            ))}
          </View>
        </Panel>
      ))}
    </>
  );
}

/* --------------------------------------------------------------- settings */

const POLICY_FIELDS = [
  { key: 'cancellation', label: { en: 'Cancellation', th: 'การยกเลิก', zh: '取消政策' } },
  { key: 'payment', label: { en: 'Payment', th: 'การชำระเงิน', zh: '支付' } },
  { key: 'children', label: { en: 'Children', th: 'เด็ก', zh: '儿童' } },
  { key: 'extraBed', label: { en: 'Extra bed', th: 'เตียงเสริม', zh: '加床' } },
  { key: 'pets', label: { en: 'Pets', th: 'สัตว์เลี้ยง', zh: '宠物' } },
  { key: 'smoking', label: { en: 'Smoking', th: 'การสูบบุหรี่', zh: '吸烟' } },
  { key: 'deposit', label: { en: 'Deposit', th: 'เงินมัดจำ', zh: '押金' } },
] as const;

export function SettingsSection() {
  const data = useAsync(() => api.staySettings(), []);
  const [draft, setDraft] = React.useState<Record<string, string> | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  const view = data.data;
  /*
    The form is seeded from the server's answer the first time it arrives and
    then left alone. Re-seeding on every render would wipe what the operator is
    in the middle of typing each time anything else re-renders.
  */
  const values = draft ?? (view
    ? Object.fromEntries(POLICY_FIELDS.map((f) => [f.key, view.policies?.[f.key] ?? '']))
    : {});

  if (data.loading) return <LoadingState />;
  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />;
  if (!view) return null;

  const save = async () => {
    setBusy(true);
    setProblem(null);
    setSaved(false);
    const result = await api.saveStayPolicies(values);
    setBusy(false);
    if (result.ok) { setSaved(true); data.reload(); return; }
    setProblem(result.error);
  };

  return (
    <>
      <Panel title={t(copy.settings)} icon={Settings}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Body size={14}>{view.info.name}</Body>
          <Pill
            text={view.published ? t(copy.published) : t(copy.draft)}
            tone={view.published ? 'good' : 'wait'}
          />
        </View>
        <Note>
          {view.info.province}
          {view.info.photoCount > 0
            ? ` · ${formatInteger(view.info.photoCount)} ${t(copy.photos)}`
            : ''}
        </Note>
        <Note>{t(copy.onComputer)}</Note>
      </Panel>

      <Panel title={t(copy.stillNeeded)}>
        {view.blockers.length === 0 ? <Body size={13}>{t(copy.readyToPublish)}</Body> : (
          <View style={{ gap: 8 }}>
            {view.blockers.map((code) => (
              <View key={code} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{
                  width: 7, height: 7, borderRadius: 4, backgroundColor: color.coralDeep,
                }}
                />
                <Body size={13}>{BLOCKER_TEXT[code] ? t(BLOCKER_TEXT[code]) : code}</Body>
              </View>
            ))}
          </View>
        )}
      </Panel>

      <Panel title={t(copy.policies)}>
        <Note>{t(copy.allPolicies)}</Note>
        <View style={{ gap: 10 }}>
          {POLICY_FIELDS.map((field) => (
            <View key={field.key} style={{ gap: 4 }}>
              <Label size={11} colour="#5E7A92">{t(field.label)}</Label>
              <TextInput
                accessibilityLabel={t(field.label)}
                value={values[field.key] ?? ''}
                onChangeText={(next) => {
                  setSaved(false);
                  setDraft({ ...values, [field.key]: next });
                }}
                multiline
                style={{
                  minHeight: 46, borderWidth: 1, borderColor: '#CFE3F1', borderRadius: radius.md,
                  padding: 10, backgroundColor: '#fff', color: color.text, fontSize: 15,
                  textAlignVertical: 'top',
                }}
              />
            </View>
          ))}
        </View>
        {problem ? <Label size={11} colour={color.coralDeep}>{problem}</Label> : null}
        {saved ? <Label size={11} colour="#166A43">{t(copy.saved)}</Label> : null}
        <Button label={t(copy.savePolicies)} onPress={() => { void save(); }} disabled={busy} />
      </Panel>
    </>
  );
}
