import React from 'react';
import { Pressable, TextInput, View } from 'react-native';
import {
  BedDouble, CalendarCheck, LogIn, LogOut, Sparkles, TrendingUp, Users, Wallet,
} from 'lucide-react-native';
import { api } from '../../api/client.ts';
import {
  DESK_METHODS,
  type DeskMethod, type StayBoardEntry, type StayDeskEntry, type StayFolio, type StayRoomState,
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
  RUNNING THE HOTEL FROM THE PHONE.

  Everything below calls a service the web console has used all along - the
  front desk, the room board, the housekeeping queue, the folio, the reports.
  None of it is new hotel logic. What is new is that the owner standing at
  their own front desk can reach it, instead of reading that a guest is due at
  two o'clock and having no way to check them in.

  ONE RULE THROUGHOUT: AN ACTION SAYS WHAT IT DID, OR WHY IT COULD NOT.

  A desk is used in a hurry, often one-handed, often while somebody waits. A
  button that silently does nothing when the server refuses is worse than no
  button, because the next thing the operator does is press it again. So every
  action here reloads on success and puts the server's own sentence on screen
  on failure - the server writes those in the operator's language.
*/

const copy = {
  // front desk
  frontDesk: { en: 'Front desk', th: 'แผนกต้อนรับ', zh: '前台' },
  arrivals: { en: 'Arriving', th: 'เช็กอินวันนี้', zh: '今日入住' },
  departures: { en: 'Leaving', th: 'เช็กเอาต์วันนี้', zh: '今日退房' },
  inHouse: { en: 'In house', th: 'กำลังเข้าพัก', zh: '在住' },
  toCheckIn: { en: 'Still to check in', th: 'ยังไม่ได้เช็กอิน', zh: '待办理入住' },
  checkIn: { en: 'Check in', th: 'เช็กอิน', zh: '办理入住' },
  checkOut: { en: 'Check out', th: 'เช็กเอาต์', zh: '办理退房' },
  undo: { en: 'Undo check-in', th: 'ยกเลิกเช็กอิน', zh: '撤销入住' },
  noShow: { en: 'No-show', th: 'ไม่มาเข้าพัก', zh: '未入住' },
  roomNumber: { en: 'Room number', th: 'เลขห้อง', zh: '房号' },
  quietDay: { en: 'Nobody due today', th: 'วันนี้ไม่มีใครเข้าออก', zh: '今日无进出' },
  noRoomYet: { en: 'No room picked', th: 'ยังไม่ได้เลือกห้อง', zh: '未选房间' },

  // the board
  board: { en: 'Room board', th: 'สถานะห้อง', zh: '房态板' },
  cleaning: { en: 'To clean', th: 'รอทำความสะอาด', zh: '待清洁' },
  available: { en: 'Free', th: 'ว่าง', zh: '空房' },
  reserved: { en: 'Booked', th: 'ถูกจอง', zh: '已预订' },
  occupied: { en: 'Occupied', th: 'มีคนพัก', zh: '已入住' },
  dirty: { en: 'To clean', th: 'รอทำความสะอาด', zh: '待清洁' },
  maintenance: { en: 'Out of service', th: 'ปิดซ่อม', zh: '维修中' },
  markClean: { en: 'Mark clean', th: 'สะอาดแล้ว', zh: '已清洁' },
  sendToClean: { en: 'Send to clean', th: 'ส่งทำความสะอาด', zh: '送去清洁' },
  arrivingToday: { en: 'Someone arrives today', th: 'มีคนเข้าพักวันนี้', zh: '今日有人入住' },
  noRooms: {
    en: 'No numbered rooms yet. Room numbers are added on a computer.',
    th: 'ยังไม่มีเลขห้อง เพิ่มเลขห้องได้ที่คอมพิวเตอร์',
    zh: '尚无房号。房号在电脑端添加。',
  },
  allClean: { en: 'Nothing waiting to be cleaned', th: 'ไม่มีห้องรอทำความสะอาด', zh: '没有待清洁的房间' },

  // folio
  folio: { en: 'Bill', th: 'ค่าใช้จ่าย', zh: '账单' },
  price: { en: 'Price', th: 'ราคา', zh: '价格' },
  paid: { en: 'Paid', th: 'จ่ายแล้ว', zh: '已付' },
  due: { en: 'Still owed', th: 'ค้างชำระ', zh: '待付' },
  notPriced: { en: 'No price set yet', th: 'ยังไม่ได้ตั้งราคา', zh: '尚未定价' },
  setPrice: { en: 'Set the price', th: 'ตั้งราคา', zh: '设置价格' },
  save: { en: 'Save', th: 'บันทึก', zh: '保存' },
  recordPayment: { en: 'Write down a payment', th: 'บันทึกการรับเงิน', zh: '记录收款' },
  amount: { en: 'Amount, in baht', th: 'จำนวนเงิน บาท', zh: '金额（泰铢）' },
  cash_on_arrival: { en: 'Cash', th: 'เงินสด', zh: '现金' },
  promptpay: { en: 'PromptPay', th: 'พร้อมเพย์', zh: 'PromptPay' },
  bank_transfer: { en: 'Bank transfer', th: 'โอนธนาคาร', zh: '银行转账' },
  card: { en: 'Card', th: 'บัตร', zh: '刷卡' },
  unpaid: { en: 'Unpaid', th: 'ยังไม่จ่าย', zh: '未付款' },
  partially_paid: { en: 'Part paid', th: 'จ่ายบางส่วน', zh: '部分付款' },
  refunded: { en: 'Refunded', th: 'คืนเงินแล้ว', zh: '已退款' },
  /*
    This is a book, not a till. Saying so on the screen itself is the only
    place it cannot be missed - the API header is not read by the person
    standing at the counter.
  */
  recordsOnly: {
    en: 'This writes down money that changed hands elsewhere. It does not take payment.',
    th: 'นี่คือการจดบันทึกเงินที่รับมาแล้ว ไม่ใช่การรับชำระเงินในแอป',
    zh: '这是记录已收到的款项，并非在应用内收款。',
  },

  // books
  reports: { en: 'Reports', th: 'รายงาน', zh: '报表' },
  today: { en: 'Today', th: 'วันนี้', zh: '今日' },
  thisMonth: { en: 'This month', th: 'เดือนนี้', zh: '本月' },
  occupancy: { en: 'Occupancy', th: 'อัตราเข้าพัก', zh: '入住率' },
  revenue: { en: 'Revenue', th: 'รายได้', zh: '收入' },
  collected: { en: 'Collected', th: 'เก็บได้แล้ว', zh: '已收款' },
  outstanding: { en: 'Outstanding', th: 'ค้างรับ', zh: '未收款' },
  adr: { en: 'ADR', th: 'ราคาเฉลี่ยต่อห้อง', zh: '平均房价' },
  adrNote: {
    en: 'Average paid per room sold.',
    th: 'ราคาเฉลี่ยต่อห้องที่ขายได้',
    zh: '每间售出客房的平均价格。',
  },
  revpar: { en: 'RevPAR', th: 'รายได้ต่อห้องที่มี', zh: '每可售房收入' },
  revparNote: {
    en: 'Revenue spread over every room you have, sold or not.',
    th: 'รายได้เฉลี่ยต่อห้องที่มีทั้งหมด ไม่ว่าขายได้หรือไม่',
    zh: '收入按全部客房平均，无论是否售出。',
  },
  last30: { en: 'Last 30 nights', th: '30 คืนล่าสุด', zh: '最近30晚' },
  byRoomType: { en: 'By room type', th: 'แยกตามประเภทห้อง', zh: '按房型' },
  bySource: { en: 'Where bookings came from', th: 'มาจากช่องทางไหน', zh: '预订来源' },
  roomNights: { en: 'room nights', th: 'ห้อง-คืน', zh: '间夜' },
  dirtyRooms: { en: 'Rooms to clean', th: 'ห้องรอทำความสะอาด', zh: '待清洁客房' },
  pending: { en: 'Awaiting confirmation', th: 'รอยืนยัน', zh: '待确认' },

  // guests
  guests: { en: 'Guest book', th: 'ทะเบียนผู้เข้าพัก', zh: '住客名册' },
  people: { en: 'guests', th: 'คน', zh: '人' },
  searchGuests: { en: 'Search by name or phone', th: 'ค้นหาจากชื่อหรือเบอร์', zh: '按姓名或电话搜索' },
  noGuests: { en: 'No guests yet', th: 'ยังไม่มีผู้เข้าพัก', zh: '暂无住客' },
  returning: { en: 'Been before', th: 'เคยมาแล้ว', zh: '回头客' },
  staysWord: { en: 'stays', th: 'ครั้ง', zh: '次' },
  nightsWord: { en: 'nights', th: 'คืน', zh: '晚' },
  spent: { en: 'Paid in total', th: 'จ่ายรวม', zh: '累计消费' },
} as const;

const baht = (n: number): string => `${formatInteger(n)} ฿`;

function Note({ children }: { children: React.ReactNode }) {
  return <Label size={11} colour="#7B8FA3">{children}</Label>;
}

/** A small action button. Narrower and quieter than the page's main Button. */
function Act({ label, onPress, busy, tone = 'normal' }: {
  label: string; onPress: () => void; busy?: boolean; tone?: 'normal' | 'quiet';
}) {
  const quiet = tone === 'quiet';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(busy) }}
      disabled={busy}
      onPress={onPress}
      style={{
        minHeight: 40, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 999,
        backgroundColor: quiet ? '#fff' : color.brand,
        borderWidth: 1, borderColor: quiet ? '#CFE3F1' : color.brand,
        opacity: busy ? 0.6 : 1,
      }}
    >
      <Label size={11} colour={quiet ? '#2B5876' : '#fff'}>{label}</Label>
    </Pressable>
  );
}

/**
 * Runs one action, then reloads; puts the refusal on screen if one comes.
 *
 * PREFERS THE SERVER'S OWN SENTENCE. Everywhere else in the app the client's
 * translated line is the right one, because a server sentence has no promised
 * language. Here it is backwards: these refusals are written in Thai for the
 * operator and they name the thing in the way - which room is taken, how much
 * has already been collected - while the translated line for an untranslated
 * code is "something went wrong, try again", and trying again is the one thing
 * that cannot work. The translated line is still the fallback.
 */
function useAction(reload: () => void) {
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);
  const run = async (
    call: () => Promise<{ ok: boolean; error?: string; serverMessage?: string }>,
  ) => {
    setBusy(true);
    setProblem(null);
    const result = await call();
    setBusy(false);
    if (result.ok) { reload(); return; }
    setProblem(result.serverMessage ?? result.error ?? null);
  };
  return { busy, problem, run };
}

/* ------------------------------------------------------------- front desk */

const PAY_TONE = {
  paid: 'good', partially_paid: 'wait', unpaid: 'mute', refunded: 'mute',
} as const;

function DeskCard({ entry, reload }: { entry: StayDeskEntry; reload: () => void }) {
  const { busy, problem, run } = useAction(reload);
  const [roomNumber, setRoomNumber] = React.useState('');
  const here = entry.status === 'checked_in';
  const gone = entry.status === 'checked_out';
  const rooms = entry.assignedRooms.map((u) => u.roomNumber).join(', ');

  return (
    <View style={{
      gap: 8, padding: 12, borderRadius: radius.md, backgroundColor: '#F8FCFF',
      borderWidth: 1, borderColor: '#DCEAF4',
    }}
    >
      <View style={{
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8,
      }}
      >
        <Body size={14}>{entry.guestName}</Body>
        <Pill text={t(copy[entry.paymentState])} tone={PAY_TONE[entry.paymentState]} />
      </View>
      <Note>
        {entry.roomTypeName}
        {` · ${entry.checkInDate} → ${entry.checkOutDate}`}
        {` · ${formatInteger(entry.adults + entry.children)} ${t(copy.people)}`}
      </Note>
      <Note>{rooms ? `${t(copy.roomNumber)} ${rooms}` : t(copy.noRoomYet)}</Note>

      {problem ? <Label size={11} colour={color.coralDeep}>{problem}</Label> : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {!here && !gone ? (
          <>
            {/*
              The room number is typed here rather than chosen from a list,
              because at the moment of arrival the desk usually already knows
              which key they are holding. Leaving it blank is allowed: a room
              can be attached afterwards from the board.
            */}
            <TextInput
              accessibilityLabel={t(copy.roomNumber)}
              placeholder={t(copy.roomNumber)}
              placeholderTextColor="#9FB3C4"
              value={roomNumber}
              onChangeText={setRoomNumber}
              style={{
                minWidth: 110, minHeight: 40, borderWidth: 1, borderColor: '#CFE3F1',
                borderRadius: radius.md, paddingHorizontal: 10, backgroundColor: '#fff',
                color: color.text, fontSize: 15,
              }}
            />
            <Act
              label={t(copy.checkIn)}
              busy={busy}
              onPress={() => { void run(() => api.stayCheckIn({ reservationId: entry.reservationId, roomNumber })); }}
            />
            <Act
              label={t(copy.noShow)}
              tone="quiet"
              busy={busy}
              onPress={() => { void run(() => api.stayNoShow({ reservationId: entry.reservationId })); }}
            />
          </>
        ) : null}
        {here ? (
          <>
            <Act
              label={t(copy.checkOut)}
              busy={busy}
              onPress={() => { void run(() => api.stayCheckOut({ reservationId: entry.reservationId })); }}
            />
            <Act
              label={t(copy.undo)}
              tone="quiet"
              busy={busy}
              onPress={() => { void run(() => api.stayUndoCheckIn({ reservationId: entry.reservationId })); }}
            />
          </>
        ) : null}
      </View>

      <Folio reservationId={entry.reservationId} />
    </View>
  );
}

export function FrontDeskSection() {
  const data = useAsync(() => api.stayFrontDesk(), []);
  if (data.loading) return <LoadingState />;
  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />;
  const view = data.data;
  if (!view) return null;

  const groups = [
    { label: copy.arrivals, items: view.arrivals },
    { label: copy.inHouse, items: view.inHouse },
    { label: copy.departures, items: view.departures },
  ] as const;
  const anyone = view.arrivals.length + view.inHouse.length + view.departures.length;

  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {([
          [copy.arrivals, view.arrivals.length],
          [copy.toCheckIn, view.awaitingCheckIn],
          [copy.inHouse, view.inHouse.length],
          [copy.departures, view.departures.length],
        ] as const).map(([label, value]) => (
          <View key={label.en} style={{ ...card, flexGrow: 1, flexBasis: 170, minWidth: 150, gap: 2 }}>
            <Label size={11} colour="#5E7A92">{t(label)}</Label>
            <Heading size={24}>{formatInteger(value)}</Heading>
          </View>
        ))}
      </View>

      {anyone === 0
        ? <Panel title={t(copy.frontDesk)} icon={CalendarCheck}><Empty title={t(copy.quietDay)} /></Panel>
        : groups.filter((g) => g.items.length > 0).map((group) => (
          <Panel
            key={group.label.en}
            title={`${t(group.label)} · ${formatInteger(group.items.length)}`}
            icon={group.label === copy.departures ? LogOut : LogIn}
          >
            <View style={{ gap: 10 }}>
              {group.items.map((entry) => (
                <DeskCard key={entry.reservationId} entry={entry} reload={data.reload} />
              ))}
            </View>
          </Panel>
        ))}
    </>
  );
}

/* ------------------------------------------------------------------ folio */

/** One booking's bill: what it costs, what came in, what is still owed. */
function Folio({ reservationId }: { reservationId: string }) {
  const data = useAsync(() => api.stayFolio(reservationId), [reservationId]);
  const { busy, problem, run } = useAction(data.reload);
  const [amount, setAmount] = React.useState('');
  const [method, setMethod] = React.useState<DeskMethod>('cash_on_arrival');
  const [price, setPrice] = React.useState('');

  const folio: StayFolio | null = data.data ?? null;
  if (!folio) return null;

  return (
    <View style={{
      gap: 8, marginTop: 4, padding: 10, borderRadius: radius.md, backgroundColor: '#fff',
      borderWidth: 1, borderColor: '#E6F0F7',
    }}
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <Note>
          {t(copy.price)}
          {' '}
          {folio.totalTHB === null ? t(copy.notPriced) : baht(folio.totalTHB)}
        </Note>
        <Note>{`${t(copy.paid)} ${baht(folio.paidTHB)}`}</Note>
        <Note>{`${t(copy.due)} ${baht(folio.dueTHB)}`}</Note>
      </View>

      {problem ? <Label size={11} colour={color.coralDeep}>{problem}</Label> : null}

      {/*
        A booking written at the desk arrives with no price at all, so there is
        nothing to collect against until somebody sets one. Showing the price
        box only in that case keeps the common path - a priced booking being
        paid - down to one field.
      */}
      {folio.totalTHB === null ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <TextInput
            accessibilityLabel={t(copy.setPrice)}
            placeholder={t(copy.setPrice)}
            placeholderTextColor="#9FB3C4"
            value={price}
            onChangeText={setPrice}
            keyboardType="number-pad"
            style={{
              minWidth: 120, minHeight: 40, borderWidth: 1, borderColor: '#CFE3F1',
              borderRadius: radius.md, paddingHorizontal: 10, backgroundColor: '#fff',
              color: color.text, fontSize: 15,
            }}
          />
          <Act
            label={t(copy.save)}
            busy={busy || price.trim() === ''}
            onPress={() => {
              void run(() => api.stayEditBooking({ reservationId, totalTHB: Number(price.trim()) }));
            }}
          />
        </View>
      ) : (
        <>
          <Note>{t(copy.recordsOnly)}</Note>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {DESK_METHODS.map((m) => (
              <Pressable
                key={m}
                accessibilityRole="button"
                accessibilityState={{ selected: m === method }}
                accessibilityLabel={t(copy[m])}
                onPress={() => setMethod(m)}
                style={{
                  minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 999,
                  backgroundColor: m === method ? color.brand : '#fff',
                  borderWidth: 1, borderColor: m === method ? color.brand : '#CFE3F1',
                }}
              >
                <Label size={10} colour={m === method ? '#fff' : '#2B5876'}>{t(copy[m])}</Label>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <TextInput
              accessibilityLabel={t(copy.amount)}
              placeholder={t(copy.amount)}
              placeholderTextColor="#9FB3C4"
              value={amount}
              onChangeText={setAmount}
              keyboardType="number-pad"
              style={{
                minWidth: 120, minHeight: 40, borderWidth: 1, borderColor: '#CFE3F1',
                borderRadius: radius.md, paddingHorizontal: 10, backgroundColor: '#fff',
                color: color.text, fontSize: 15,
              }}
            />
            <Act
              label={t(copy.recordPayment)}
              busy={busy || amount.trim() === ''}
              onPress={() => {
                void run(() => api.stayRecordPayment({
                  reservationId, method, amountTHB: Number(amount.trim()),
                }));
              }}
            />
          </View>
        </>
      )}
    </View>
  );
}

/* ------------------------------------------------------------- room board */

const ROOM_TONE: Record<StayRoomState, { tone: 'good' | 'wait' | 'bad' | 'mute'; word: { en: string; th: string; zh: string } }> = {
  available: { tone: 'good', word: copy.available },
  reserved: { tone: 'wait', word: copy.reserved },
  occupied: { tone: 'bad', word: copy.occupied },
  cleaning: { tone: 'wait', word: copy.dirty },
  maintenance: { tone: 'mute', word: copy.maintenance },
};

function BoardRow({ entry, reload }: { entry: StayBoardEntry; reload: () => void }) {
  const { busy, problem, run } = useAction(reload);
  const skin = ROOM_TONE[entry.state] ?? ROOM_TONE.available;
  const dirty = entry.unit.housekeeping === 'cleaning';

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
        <Body size={14}>{entry.unit.roomNumber}</Body>
        <Pill text={t(skin.word)} tone={skin.tone} />
      </View>
      <Note>
        {entry.unit.roomTypeName}
        {entry.guest ? ` · ${entry.guest.guestName}` : ''}
      </Note>
      {problem ? <Label size={11} colour={color.coralDeep}>{problem}</Label> : null}
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Act
          label={dirty ? t(copy.markClean) : t(copy.sendToClean)}
          tone={dirty ? 'normal' : 'quiet'}
          busy={busy}
          onPress={() => {
            void run(() => api.stayHousekeeping({
              unitId: entry.unit.id, state: dirty ? 'ready' : 'cleaning',
            }));
          }}
        />
      </View>
    </View>
  );
}

export function BoardSection() {
  const data = useAsync(() => api.stayBoard(), []);
  if (data.loading) return <LoadingState />;
  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />;
  const view = data.data;
  if (!view) return null;

  return (
    <>
      <Panel title={`${t(copy.cleaning)} · ${formatInteger(view.cleaning.length)}`} icon={Sparkles}>
        {view.cleaning.length === 0 ? <Empty title={t(copy.allClean)} /> : (
          <View style={{ gap: 8 }}>
            {view.cleaning.map((task) => (
              <View
                key={task.unit.id}
                style={{
                  flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
                  gap: 8, padding: 10, borderRadius: radius.md, backgroundColor: '#FFF8E8',
                  borderWidth: 1, borderColor: '#F2E0B5',
                }}
              >
                <View style={{ gap: 2, flexShrink: 1 }}>
                  <Body size={14}>{task.unit.roomNumber}</Body>
                  <Note>{task.unit.roomTypeName}</Note>
                </View>
                {/* The queue puts rooms with someone arriving today at the top. */}
                {task.arrivingToday ? <Pill text={t(copy.arrivingToday)} tone="wait" /> : null}
              </View>
            ))}
          </View>
        )}
      </Panel>

      <Panel title={t(copy.board)} icon={BedDouble}>
        {view.board.length === 0 ? <Empty title={t(copy.noRooms)} /> : (
          <View style={{ gap: 10 }}>
            {view.board.map((entry) => (
              <BoardRow key={entry.unit.id} entry={entry} reload={data.reload} />
            ))}
          </View>
        )}
      </Panel>
    </>
  );
}

/* ---------------------------------------------------------------- reports */

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <View style={{ ...card, flexGrow: 1, flexBasis: 170, minWidth: 150, gap: 2 }}>
      <Label size={11} colour="#5E7A92">{label}</Label>
      <Heading size={24}>{value}</Heading>
      {note ? <Note>{note}</Note> : null}
    </View>
  );
}

export function ReportsSection() {
  const today = useAsync(() => api.stayDashboard(), []);
  const period = useAsync(() => api.stayReport(), []);

  if (today.loading || period.loading) return <LoadingState />;
  if (today.error) return <ErrorState message={today.error} onRetry={today.reload} />;
  if (period.error) return <ErrorState message={period.error} onRetry={period.reload} />;
  const day = today.data;
  const span = period.data;
  if (!day || !span) return null;

  return (
    <>
      <Panel title={t(copy.today)} icon={CalendarCheck}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Figure label={t(copy.occupancy)} value={`${formatInteger(day.occupancyPct)}%`} />
          <Figure label={t(copy.inHouse)} value={formatInteger(day.inHouse)} />
          <Figure label={t(copy.toCheckIn)} value={formatInteger(day.awaitingCheckIn)} />
          <Figure label={t(copy.dirtyRooms)} value={formatInteger(day.roomsDirty)} />
        </View>
      </Panel>

      <Panel title={t(copy.thisMonth)} icon={Wallet}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Figure label={t(copy.occupancy)} value={`${formatInteger(day.monthOccupancyPct)}%`} />
          <Figure label={t(copy.revenue)} value={baht(day.monthRevenueTHB)} />
          <Figure label={t(copy.collected)} value={baht(day.monthCollectedTHB)} />
          <Figure label={t(copy.outstanding)} value={baht(day.monthOutstandingTHB)} />
        </View>
      </Panel>

      {/*
        ADR and RevPAR carry a line of plain words each. They are the two
        numbers a hotel is judged on and the two most often read as the same
        thing - a good ADR on a near-empty hotel is a bad month, and only
        RevPAR says so.
      */}
      <Panel title={t(copy.last30)} icon={TrendingUp}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Figure label={t(copy.occupancy)} value={`${formatInteger(span.occupancyPct)}%`} />
          <Figure label={t(copy.adr)} value={baht(span.adrTHB)} note={t(copy.adrNote)} />
          <Figure label={t(copy.revpar)} value={baht(span.revparTHB)} note={t(copy.revparNote)} />
          <Figure
            label={t(copy.roomNights)}
            value={`${formatInteger(span.roomNightsSold)}/${formatInteger(span.roomNightsAvailable)}`}
          />
        </View>
      </Panel>

      {span.byRoomType.length > 0 ? (
        <Panel title={t(copy.byRoomType)} icon={BedDouble}>
          <View style={{ gap: 8 }}>
            {span.byRoomType.map((slice) => (
              <View
                key={slice.label}
                style={{
                  flexDirection: 'row', justifyContent: 'space-between', gap: 8, alignItems: 'center',
                }}
              >
                <Body size={13} style={{ flexShrink: 1 }}>{slice.label}</Body>
                <Note>
                  {`${formatInteger(slice.roomNights)} ${t(copy.roomNights)} · ${baht(slice.revenueTHB)}`}
                </Note>
              </View>
            ))}
          </View>
        </Panel>
      ) : null}

      {span.bySource.length > 0 ? (
        <Panel title={t(copy.bySource)}>
          <View style={{ gap: 8 }}>
            {span.bySource.map((slice) => (
              <View
                key={slice.label}
                style={{
                  flexDirection: 'row', justifyContent: 'space-between', gap: 8, alignItems: 'center',
                }}
              >
                <Body size={13} style={{ flexShrink: 1 }}>{slice.label}</Body>
                <Note>
                  {`${formatInteger(slice.roomNights)} ${t(copy.roomNights)} · ${baht(slice.revenueTHB)}`}
                </Note>
              </View>
            ))}
          </View>
        </Panel>
      ) : null}
    </>
  );
}

/* ----------------------------------------------------------------- guests */

export function GuestsSection() {
  const [search, setSearch] = React.useState('');
  const data = useAsync(() => api.stayGuests(search.trim() || undefined), [search]);

  return (
    <Panel title={t(copy.guests)} icon={Users}>
      <TextInput
        accessibilityLabel={t(copy.searchGuests)}
        placeholder={t(copy.searchGuests)}
        placeholderTextColor="#9FB3C4"
        value={search}
        onChangeText={setSearch}
        style={{
          minHeight: 44, borderWidth: 1, borderColor: '#CFE3F1', borderRadius: radius.md,
          paddingHorizontal: 12, backgroundColor: '#fff', color: color.text, fontSize: 15,
        }}
      />
      {data.loading ? <LoadingState />
        : data.error ? <ErrorState message={data.error} onRetry={data.reload} />
          : (data.data?.guests.length ?? 0) === 0 ? <Empty title={t(copy.noGuests)} />
            : (
              <View style={{ gap: 10 }}>
                {data.data!.guests.map((guest) => (
                  <View
                    key={guest.key}
                    style={{
                      gap: 4, padding: 12, borderRadius: radius.md, backgroundColor: '#F8FCFF',
                      borderWidth: 1, borderColor: '#DCEAF4',
                    }}
                  >
                    <View style={{
                      flexDirection: 'row', justifyContent: 'space-between',
                      alignItems: 'center', gap: 8,
                    }}
                    >
                      <Body size={14}>{guest.name}</Body>
                      {guest.returning ? <Pill text={t(copy.returning)} tone="good" /> : null}
                    </View>
                    {guest.phone ? <Note>{guest.phone}</Note> : null}
                    <Note>
                      {`${formatInteger(guest.stays)} ${t(copy.staysWord)}`}
                      {` · ${formatInteger(guest.nights)} ${t(copy.nightsWord)}`}
                      {` · ${t(copy.spent)} ${baht(guest.spentTHB)}`}
                    </Note>
                    <Note>{`${guest.firstStay} → ${guest.lastStay}`}</Note>
                  </View>
                ))}
              </View>
            )}
    </Panel>
  );
}
