import React from 'react';
import { Pressable, TextInput, View } from 'react-native';
import {
  BedDouble, CalendarDays, MessageSquare, Settings, Wallet,
} from 'lucide-react-native';
import { api } from '../../api/client.ts';
import type {
  StayCalendarDay, StayMessage, StayRoomFull,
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
  takeBookings: { en: 'Taking bookings', th: 'การรับจองในแอพ', zh: '接受预订' },
  bookingOpen: { en: 'Open', th: 'เปิดรับจอง', zh: '已开启' },
  bookingShut: { en: 'Not taking bookings', th: 'ยังไม่รับจอง', zh: '未开启' },
  bookingOpenNote: {
    en: 'Travellers can book a room here. Check new bookings every day.',
    th: 'ผู้เข้าพักจองห้องที่นี่ได้แล้ว อย่าลืมเปิดดูการจองใหม่ทุกวัน',
    zh: '旅客现在可以在此预订房间。请每天查看新预订。',
  },
  bookingShutNote: {
    en: 'Travellers can see your rooms and ask questions, but cannot book one yet.',
    th: 'ผู้เข้าพักเห็นห้องและสอบถามได้ แต่ยังกดจองไม่ได้',
    zh: '旅客可以查看房间并咨询，但还不能预订。',
  },
  publishFirst: {
    en: 'Publish the property first, then you can open bookings.',
    th: 'เผยแพร่ที่พักก่อน แล้วจึงเปิดรับจองได้',
    zh: '请先发布住宿，然后才能开启预订。',
  },
  startBookings: { en: 'Start taking bookings', th: 'เปิดรับจอง', zh: '开始接受预订' },
  stopBookings: { en: 'Stop taking bookings', th: 'หยุดรับจอง', zh: '停止接受预订' },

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
const BLOCKER_TEXT: Record<string, { en: string; th: string; zh: string }> = {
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

export function RoomsSection() {
  const data = useAsync(() => api.stayRooms(), []);
  if (data.loading) return <LoadingState />;
  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />;
  const view = data.data;
  if (!view) return null;

  return (
    <Panel title={t(copy.rooms)} icon={BedDouble}>
      <Note>{t(copy.onComputer)}</Note>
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
                <Note>
                  {`${formatInteger(line.room.totalRooms)} ${t(copy.roomsWord)}`}
                  {line.unitsListed > 0
                    ? ` · ${formatInteger(line.unitsActive)}/${formatInteger(line.unitsListed)} ${t(copy.inService)}`
                    : ''}
                  {` · ${formatInteger(line.room.maxAdults)} ${t(copy.people)}`}
                  {` · ${formatInteger(line.room.bedCount)} × ${line.room.bedType}`}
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
};

export function RatesSection() {
  const data = useAsync(() => api.stayRates(), []);
  if (data.loading) return <LoadingState />;
  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />;
  const view = data.data;
  if (!view) return null;

  return (
    <>
      <Panel title={t(copy.board)} icon={CalendarDays}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {view.calendar.total.days.map((day) => {
            const tone = DAY_TONE[day.state] ?? DAY_TONE.pending;
            return (
              <View
                key={day.date}
                accessibilityLabel={`${day.date} ${t(tone.word)}`}
                style={{
                  flexGrow: 1, flexBasis: '13%', minWidth: 58, alignItems: 'center',
                  gap: 2, paddingVertical: 8, borderRadius: radius.md, backgroundColor: tone.bg,
                }}
              >
                <Label size={11} colour={tone.fg}>{dayLabel(day.date)}</Label>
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
      </Panel>

      <Panel title={t(copy.rates)} icon={Wallet}>
        <Note>{t(copy.onComputer)}</Note>
        {view.plans.length === 0 ? <Empty title={t(copy.noPlans)} /> : (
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

/**
 * What an operator promises when they open their rooms to app bookings.
 *
 * Each one is a way a guest ends up at a desk with no room: nobody saw the
 * booking, everybody thought it was already paid for, or the room had been
 * sold somewhere else that morning. The server refuses unless all three are
 * sent (accommodation-opening.ts), so this list and that one must agree.
 */
const BOOKING_PROMISES = [
  {
    key: 'checksDaily',
    label: {
      en: 'Somebody here checks new bookings every day.',
      th: 'มีคนที่นี่เปิดดูการจองใหม่ทุกวัน',
      zh: '每天都有人查看新预订。',
    },
  },
  {
    key: 'paidAtDesk',
    label: {
      en: 'Guests pay at the property. Nothing is collected online.',
      th: 'ผู้เข้าพักชำระเงินที่ที่พัก ไม่มีการเก็บเงินผ่านแอพ',
      zh: '客人在住宿处付款，应用内不收款。',
    },
  },
  {
    key: 'roomsAreReal',
    label: {
      en: 'The rooms and prices here match what we really sell.',
      th: 'ห้องและราคาที่ลงไว้ตรงกับที่ขายจริง',
      zh: '此处的房型和价格与实际销售一致。',
    },
  },
] as const;

export function SettingsSection() {
  const data = useAsync(() => api.staySettings(), []);
  const [draft, setDraft] = React.useState<Record<string, string> | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  const [promises, setPromises] = React.useState<Record<string, boolean>>({});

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

  /*
    The promises are sent as the operator ticked them and are NOT remembered
    between openings: closing and re-opening asks again, because what is
    being promised is about today's desk, not about a box ticked last month.
  */
  const setBookings = async (open: boolean) => {
    setBusy(true);
    setProblem(null);
    const result = await api.setStayTakesBookings(open
      ? { open: true, ...Object.fromEntries(BOOKING_PROMISES.map((p) => [p.key, '1'])) }
      : { open: false });
    setBusy(false);
    if (result.ok) { setPromises({}); data.reload(); return; }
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

      {/*
        THE SWITCH THE DESK OWNS.

        Published means a traveller can find the rooms and ask about them.
        This means a traveller can BOOK one, and somebody here will be
        standing at the desk when they arrive - which is why the three
        promises are ticked by hand each time it is turned on, and why it is
        a separate panel rather than a line in the one above.
      */}
      <Panel title={t(copy.takeBookings)}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pill
            text={view.takesBookings ? t(copy.bookingOpen) : t(copy.bookingShut)}
            tone={view.takesBookings ? 'good' : 'mute'}
          />
        </View>
        {view.takesBookings ? (
          <>
            <Note>{t(copy.bookingOpenNote)}</Note>
            <Button
              label={t(copy.stopBookings)}
              onPress={() => { void setBookings(false); }}
              disabled={busy}
            />
          </>
        ) : (
          <>
            <Note>{t(copy.bookingShutNote)}</Note>
            {view.published ? (
              <View style={{ gap: 8 }}>
                {BOOKING_PROMISES.map((promise) => (
                  <Pressable
                    key={promise.key}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: promises[promise.key] === true }}
                    accessibilityLabel={t(promise.label)}
                    onPress={() => setPromises({
                      ...promises, [promise.key]: !promises[promise.key],
                    })}
                    style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}
                  >
                    <View style={{
                      width: 18,
                      height: 18,
                      borderRadius: 5,
                      borderWidth: 1.5,
                      marginTop: 1,
                      borderColor: promises[promise.key] ? color.brand : '#9FBDD2',
                      backgroundColor: promises[promise.key] ? color.brand : '#fff',
                    }}
                    />
                    <Body size={13}>{t(promise.label)}</Body>
                  </Pressable>
                ))}
                <Button
                  label={t(copy.startBookings)}
                  onPress={() => { void setBookings(true); }}
                  disabled={busy || !BOOKING_PROMISES.every((p) => promises[p.key] === true)}
                />
              </View>
            ) : <Note>{t(copy.publishFirst)}</Note>}
          </>
        )}
        {problem ? <Label size={11} colour={color.coralDeep}>{problem}</Label> : null}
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
