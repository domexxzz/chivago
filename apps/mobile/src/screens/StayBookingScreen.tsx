import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';
import { BadgeCheck, Banknote, CreditCard, QrCode, ShieldAlert } from 'lucide-react-native';
import {
  api, type PaymentMethod, type StayBooking, type StayHold, type StayQuote, type StayRequest,
} from '../api/client.ts';
import { CLIPS_DOOR_CLEAR } from '../components/ClipsDoor.tsx';
import { PushHeader } from '../components/Shell.tsx';
import { Button } from '../components/Button.tsx';
import { Body, Heading, Label } from '../components/Type.tsx';
import { color, gutter, radius, shadow } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';
import { formatInteger } from '../i18n/format.ts';

/*
  BOOKING A ROOM, IN FOUR SCREENS: review, who is coming, how they will pay,
  and what they ended up with.

  NO MONEY MOVES HERE AND NONE IS ASKED FOR. The online methods are the shape
  of a real payment - an amount, a reference, an instruction - and settle on a
  tap, because the server marks them as a demo. So every screen that mentions
  one also says what is still owed at the property, which is all of it. That is
  also why no card number field exists anywhere in this file and why none
  should be added: a field that takes a card is a promise that something on the
  other end is entitled to charge it, and nothing here is.

  "BOOKED" NEEDS A RESERVATION. This screen once showed it for any answer that
  was not an error, and a declined payment was one of those.

  The price is never sent up. Every step asks the server what the stay costs,
  so the number on screen is the server's number or the step fails.
*/

const copy = {
  context: { en: 'Book your stay', th: 'จองที่พัก', zh: '预订住宿' },
  review: { en: 'Review your stay', th: 'ตรวจสอบการเข้าพัก', zh: '核对住宿信息' },
  guest: { en: 'Who is staying', th: 'ผู้เข้าพัก', zh: '入住人' },
  pay: { en: 'Payment', th: 'การชำระเงิน', zh: '付款' },
  done: { en: 'Booking confirmed', th: 'จองสำเร็จ', zh: '预订已确认' },
  nights: (n: number) => ({ en: n === 1 ? '1 night' : `${n} nights`, th: `${n} คืน`, zh: `${n} 晚` }),
  roomsWord: (n: number) => ({ en: n === 1 ? '1 room' : `${n} rooms`, th: `${n} ห้อง`, zh: `${n} 间` }),
  total: { en: 'Total', th: 'ยอดรวม', zh: '总计' },
  perNight: { en: 'per night', th: 'ต่อคืน', zh: '每晚' },
  roomsLeft: (n: number) => ({
    en: n === 1 ? 'Last room at this rate' : `${n} rooms left at this rate`,
    th: n === 1 ? 'เหลือห้องสุดท้ายในราคานี้' : `เหลือ ${n} ห้องในราคานี้`,
    zh: n === 1 ? '此价格仅剩最后一间' : `此价格剩 ${n} 间`,
  }),
  breakfast: { en: 'Breakfast included', th: 'รวมอาหารเช้า', zh: '含早餐' },
  noBreakfast: { en: 'Breakfast not included', th: 'ไม่รวมอาหารเช้า', zh: '不含早餐' },
  continue: { en: 'Continue', th: 'ถัดไป', zh: '继续' },
  name: { en: 'Name on the booking', th: 'ชื่อผู้จอง', zh: '预订人姓名' },
  phone: { en: 'Phone the property can reach you on', th: 'เบอร์ที่ผู้ประกอบการติดต่อได้', zh: '住宿可联系的电话' },
  email: { en: 'Email (optional)', th: 'อีเมล (ไม่บังคับ)', zh: '邮箱（可选）' },
  nameNeeded: { en: 'Please give the name the room is booked under.', th: 'กรุณาระบุชื่อผู้จองห้อง', zh: '请填写预订人姓名。' },
  holdRoom: { en: 'Hold this room', th: 'กันห้องนี้ไว้', zh: '保留此房间' },
  held: { en: 'The room is held for you for 15 minutes.', th: 'กันห้องไว้ให้ 15 นาที', zh: '为您保留房间 15 分钟。' },
  expired: { en: 'The hold ran out and the room went back on sale. Please start again.', th: 'หมดเวลากันห้องแล้ว ห้องกลับไปขายต่อ กรุณาเริ่มใหม่', zh: '保留已过期，房间已重新开放。请重新预订。' },
  minutesLeft: (m: number, s: number) => ({
    en: `${m}:${String(s).padStart(2, '0')} left to pay`,
    th: `เหลือเวลาชำระเงิน ${m}:${String(s).padStart(2, '0')} นาที`,
    zh: `剩余付款时间 ${m}:${String(s).padStart(2, '0')}`,
  }),
  method: { en: 'How would you like to pay?', th: 'ต้องการชำระเงินอย่างไร', zh: '选择付款方式' },
  promptpay: { en: 'PromptPay', th: 'พร้อมเพย์', zh: 'PromptPay' },
  card: { en: 'Card', th: 'บัตรเครดิต/เดบิต', zh: '银行卡' },
  cash: { en: 'Pay at the property', th: 'ชำระที่ที่พัก', zh: '到店付款' },
  demoBanner: (amount: string) => ({
    en: `This payment is a demo: nothing is taken and no card details are asked for. The booking is real, and you still pay ฿${amount} at the property.`,
    th: `การชำระเงินนี้เป็นการจำลอง ไม่มีการตัดเงินและไม่ขอข้อมูลบัตร แต่การจองเป็นจริง และคุณยังต้องจ่าย ฿${amount} ที่ที่พัก`,
    zh: `此付款仅为演示：不会扣款，也不会索取银行卡信息。但预订是真实的，您仍需到店支付 ฿${amount}。`,
  }),
  cashBanner: (amount: string) => ({
    en: `Nothing to pay now. Pay ฿${amount} at the property when you arrive. The booking is real, so please cancel it if your plans change.`,
    th: `ยังไม่ต้องจ่ายตอนนี้ จ่าย ฿${amount} ที่ที่พักตอนไปถึง การจองเป็นจริง หากเปลี่ยนแผนกรุณายกเลิก`,
    zh: `现在无需付款，到店时支付 ฿${amount}。预订是真实的，如行程有变请取消。`,
  }),
  fromAccount: {
    en: 'Filled in from your account. Change any of it - the room can be in somebody else\u2019s name.',
    th: 'กรอกให้จากบัญชีของคุณ แก้ได้ทุกช่อง จองในชื่อคนอื่นก็ได้',
    zh: '已根据您的账户填写。可随意修改，也可以用他人姓名预订。',
  },
  shared: {
    en: 'The property receives this name, phone number and email with your dates, so it can prepare the room.',
    th: 'ที่พักจะได้รับชื่อ เบอร์โทร อีเมล และวันที่เข้าพักของคุณ เพื่อเตรียมห้องให้',
    zh: '住宿方会收到您的姓名、电话、邮箱及入住日期，以便准备房间。',
  },
  bookCash: { en: 'Confirm, pay at the property', th: 'ยืนยันการจอง จ่ายที่ที่พัก', zh: '确认预订，到店付款' },
  payNow: { en: 'Complete demo payment', th: 'ยืนยันการชำระเงินจำลอง', zh: '完成演示付款' },
  payFail: { en: 'Simulate a declined payment', th: 'จำลองการชำระเงินไม่สำเร็จ', zh: '模拟付款失败' },
  notBooked: { en: 'The room was not booked. Please try again.', th: 'ยังไม่ได้จองห้อง กรุณาลองอีกครั้ง', zh: '房间尚未预订，请重试。' },
  due: (amount: string) => ({ en: `฿${amount} to pay at the property`, th: `จ่ายที่ที่พัก ฿${amount}`, zh: `到店支付 ฿${amount}` }),
  reference: { en: 'Booking reference', th: 'รหัสการจอง', zh: '预订编号' },
  showAtDesk: { en: 'Show this code at the front desk.', th: 'แสดงรหัสนี้ที่เคาน์เตอร์เช็กอิน', zh: '请在前台出示此编号。' },
  myStays: { en: 'See my bookings', th: 'ดูการจองของฉัน', zh: '查看我的预订' },
  cancelPolicy: { en: 'Cancellation', th: 'การยกเลิก', zh: '取消政策' },
  working: { en: 'Working…', th: 'กำลังดำเนินการ…', zh: '处理中…' },
};

/** Paying at the property comes first: it is the only one that is not a demo. */
const METHODS: { key: PaymentMethod; label: typeof copy.card; icon: React.ReactNode }[] = [
  { key: 'cash_on_arrival', label: copy.cash, icon: <Banknote size={20} color={color.brand} /> },
  { key: 'promptpay', label: copy.promptpay, icon: <QrCode size={20} color={color.brand} /> },
  { key: 'card', label: copy.card, icon: <CreditCard size={20} color={color.brand} /> },
];

/** Refusals after which the room is no longer being kept for this person. */
const HOLD_IS_GONE = new Set(['HOLD_EXPIRED', 'HOLD_CLOSED', 'HOLD_NOT_FOUND', 'SOLD_OUT', 'BOOKING_CLOSED']);

/** The declined-card button is for whoever is building this, not for a guest. */
const isDevelopment = typeof __DEV__ !== 'undefined' && __DEV__;

const card = {
  padding: 16, borderRadius: radius.md, backgroundColor: color.surface,
  borderWidth: 1, borderColor: '#DCEFF5', marginTop: 14,
} as const;

function Row({ left, right, strong = false }: { left: string; right: string; strong?: boolean }) {
  return <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginTop: 7 }}>
    <Body size={strong ? 14 : 13} colour={strong ? color.text : color.neutral700} style={{ flex: 1 }}>{left}</Body>
    {strong ? <Heading size={18} colour="#D44D18">{right}</Heading>
      : <Body size={13}>{right}</Body>}
  </View>;
}

function Notice({ tone, children }: { tone: 'warn' | 'info'; children: React.ReactNode }) {
  const warn = tone === 'warn';
  return <View style={{
    flexDirection: 'row', gap: 9, marginTop: 12, padding: 12, borderRadius: 14,
    backgroundColor: warn ? '#FFF7E7' : '#EEF8FB', borderWidth: 1, borderColor: warn ? '#F5D48A' : '#BFE4EA',
  }}>
    <ShieldAlert size={18} color={warn ? '#B06F00' : color.brand} />
    <Body size={13} colour={warn ? '#744A00' : color.neutral700} style={{ flex: 1 }}>{children}</Body>
  </View>;
}

/** Minutes and seconds until `until`, recomputed every second, floored at zero. */
function useCountdown(until: string | null): { minutes: number; seconds: number; expired: boolean } {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!until) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [until]);
  if (!until) return { minutes: 0, seconds: 0, expired: false };
  const left = Math.max(0, Date.parse(until) - now);
  return {
    minutes: Math.floor(left / 60_000),
    seconds: Math.floor((left % 60_000) / 1000),
    expired: left === 0,
  };
}

export function StayBookingScreen({ stay, propertyName, roomName, onBack, onDone, onToast }: {
  stay: StayRequest;
  propertyName: string;
  roomName: string;
  onBack: () => void;
  onDone: () => void;
  onToast: (message: string) => void;
}) {
  const [step, setStep] = React.useState<'review' | 'guest' | 'pay' | 'done'>('review');
  const [quote, setQuote] = React.useState<StayQuote | null>(null);
  const [hold, setHold] = React.useState<StayHold | null>(null);
  const [booking, setBooking] = React.useState<StayBooking | null>(null);
  const [method, setMethod] = React.useState<PaymentMethod>('cash_on_arrival');
  const [guestName, setGuestName] = React.useState('');
  const [guestPhone, setGuestPhone] = React.useState('');
  const [guestEmail, setGuestEmail] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState('');
  /* Counted up to ask for the price again once a hold is lost. */
  const [attempt, setAttempt] = React.useState(0);
  const countdown = useCountdown(step === 'pay' && hold ? hold.expiresAt : null);

  React.useEffect(() => {
    let live = true;
    void api.quoteStay(stay).then((res) => {
      if (!live) return;
      if (res.ok) setQuote(res.data); else setProblem(res.error);
    });
    return () => { live = false; };
  }, [stay, attempt]);

  /*
    THE FORM STARTS WITH WHAT THEY ALREADY TOLD US, AND IS STILL A FORM.

    They typed their name, phone and email when they signed up; asking again
    at the moment they are trying to hold a room is three chances to mistype
    and one more reason to give up. So the boxes open filled in.

    Filled in, NOT fixed: the room is often for somebody else - a parent, a
    friend, the one person in the group who is not on their phone - and that
    name is what the desk needs on the booking, not the account holder's. So
    every box stays editable and nothing here is sent anywhere by itself.

    It only writes into a box that is still EMPTY. Running twice, or arriving
    late while somebody is already typing, must never overwrite what they
    put there; `setX((current) => current || value)` is how that is kept
    true without naming the fields in this effect's dependencies.

    A failure is silence on purpose. Not being able to read the account is a
    reason to leave the form blank, which is where it started, and never a
    reason to stop somebody booking a room.
  */
  React.useEffect(() => {
    let live = true;
    void api.account().then((res) => {
      if (!live || !res.ok) return;
      const { fullName, displayName, phone, email } = res.data;
      const name = (fullName ?? displayName ?? '').trim();
      if (name) setGuestName((current) => current || name);
      if (phone) setGuestPhone((current) => current || phone);
      if (email) setGuestEmail((current) => current || email);
    });
    return () => { live = false; };
  }, []);

  /** Back to the room, with the reason on screen and today's price under it. */
  const startOver = React.useCallback((reason: string) => {
    setHold(null);
    setQuote(null);
    setProblem(reason);
    setStep('review');
    setAttempt((count) => count + 1);
  }, []);

  /*
    A hold that runs out is not a failure to report: the room went back on
    sale and the only honest thing is to say so and send them back to the
    room, rather than let them pay for a night somebody else now has.
  */
  React.useEffect(() => {
    if (step === 'pay' && countdown.expired && !busy) startOver(t(copy.expired));
  }, [step, countdown.expired, busy, startOver]);

  const hold_ = async () => {
    if (!guestName.trim()) { setProblem(t(copy.nameNeeded)); return; }
    setBusy(true);
    const res = await api.holdStay({ ...stay, guestName: guestName.trim(), guestPhone, guestEmail });
    setBusy(false);
    if (!res.ok) { setProblem(res.error); return; }
    setProblem('');
    setHold(res.data);
    setQuote(res.data.quote);
    setStep('pay');
  };

  const refuse = (code: string, reason: string) => {
    if (HOLD_IS_GONE.has(code)) { startOver(reason); return; }
    setProblem(reason);
  };

  const settle = async (outcome: 'paid' | 'failed') => {
    if (!hold || busy) return;
    setBusy(true);
    setProblem('');
    const started = await api.startStayPayment(hold.id, method);
    const settled = started.ok ? await api.settleStayPayment(started.data.id, outcome) : started;
    setBusy(false);
    if (!settled.ok) {
      // The first tap went through and its answer was lost on the way back.
      if (settled.code === 'ALREADY_PAID') { onToast(settled.error); onDone(); return; }
      refuse(settled.code, settled.error);
      return;
    }
    if (!settled.data.reservationId) { setProblem(t(copy.notBooked)); return; }
    setBooking(settled.data);
    setStep('done');
  };

  const heading = step === 'review' ? copy.review : step === 'guest' ? copy.guest
    : step === 'pay' ? copy.pay : copy.done;

  return <View style={{ flex: 1, backgroundColor: color.bg }}>
    <PushHeader context={t(copy.context)} onBack={onBack} />
    <ScrollView showsVerticalScrollIndicator={false}>
      <View style={{ width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: gutter, paddingBottom: CLIPS_DOOR_CLEAR }}>
        <Heading size={24} style={{ marginTop: 14 }}>{t(heading)}</Heading>
        {problem ? <Notice tone="warn">{problem}</Notice> : null}

        {quote ? <View style={[shadow.card, card]}>
          <Label size={9} colour={color.brand}>{propertyName.toUpperCase()}</Label>
          <Heading size={19} style={{ marginTop: 4 }}>{roomName}</Heading>
          <Body size={13} colour={color.neutral700} style={{ marginTop: 4 }}>{quote.ratePlanName}</Body>
          <Body size={13} colour="#087F73" style={{ marginTop: 6 }}>
            {t(quote.breakfastIncluded ? copy.breakfast : copy.noBreakfast)}
          </Body>
          <View style={{ height: 1, backgroundColor: '#E6F0F4', marginTop: 12 }} />
          <Row left={`${quote.checkIn} → ${quote.checkOut}`} right={t(copy.nights(quote.nights))} />
          <Row left={t(copy.roomsWord(quote.rooms))} right={`฿${formatInteger(quote.nightlyTHB[0]?.priceTHB ?? 0)} ${t(copy.perNight)}`} />
          <View style={{ height: 1, backgroundColor: '#E6F0F4', marginTop: 12 }} />
          <Row left={t(copy.total)} right={`฿${formatInteger(quote.totalTHB)}`} strong />
          {(step === 'review' || step === 'guest') && quote.availableRooms > 0 && quote.availableRooms <= 3
            ? <View style={{ alignSelf: 'flex-start', marginTop: 12, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: '#FFF1E8' }}>
              <Label size={10} colour="#B4471C">{t(copy.roomsLeft(quote.availableRooms))}</Label>
            </View> : null}
          <View style={{ marginTop: 12 }}>
            <Label size={9}>{t(copy.cancelPolicy)}</Label>
            <Body size={13} colour={color.neutral700} style={{ marginTop: 2 }}>{quote.cancellationPolicy}</Body>
          </View>
        </View> : step === 'review' && !problem ? <ActivityIndicator style={{ marginTop: 28 }} color={color.brand} /> : null}

        {step === 'review' && quote ? <Button
          label={t(copy.continue)} height={48} style={{ marginTop: 16 }}
          onPress={() => { setProblem(''); setStep('guest'); }}
        /> : null}

        {step === 'guest' ? <View style={[shadow.card, card]}>
          {/*
            Said only when something was actually filled in, because on an
            empty form it would be a lie, and because the one thing somebody
            booking for a friend needs to know is that these boxes are theirs
            to change.
          */}
          {guestName || guestPhone || guestEmail
            ? <Notice tone="info">{t(copy.fromAccount)}</Notice>
            : null}
          <Field label={t(copy.name)} value={guestName} onChange={setGuestName} />
          <Field label={t(copy.phone)} value={guestPhone} onChange={setGuestPhone} keyboard="phone-pad" />
          <Field label={t(copy.email)} value={guestEmail} onChange={setGuestEmail} keyboard="email-address" />
          <Notice tone="info">{t(copy.shared)}</Notice>
          <Notice tone="info">{t(copy.held)}</Notice>
          <Button
            label={busy ? t(copy.working) : t(copy.holdRoom)} height={48} disabled={busy}
            style={{ marginTop: 14 }} onPress={() => void hold_()}
          />
        </View> : null}

        {step === 'pay' && hold ? <View style={[shadow.card, card]}>
          <View style={{ alignSelf: 'flex-start', paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999, backgroundColor: '#FFF1E8' }}>
            <Label size={10} colour="#B4471C">{t(copy.minutesLeft(countdown.minutes, countdown.seconds))}</Label>
          </View>
          <Heading size={17} style={{ marginTop: 14 }}>{t(copy.method)}</Heading>
          {METHODS.map((entry) => {
            const picked = entry.key === method;
            return <Pressable
              key={entry.key} onPress={() => setMethod(entry.key)}
              accessibilityRole="radio" accessibilityState={{ selected: picked }}
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 11, marginTop: 10, padding: 14,
                borderRadius: 14, borderWidth: picked ? 2 : 1,
                borderColor: picked ? color.brand : '#D8E8EE',
                backgroundColor: picked ? '#F2FBFD' : color.surface,
              }}
            >{entry.icon}<Body size={14} style={{ flex: 1 }}>{t(entry.label)}</Body></Pressable>;
          })}
          {method === 'cash_on_arrival'
            ? <Notice tone="info">{t(copy.cashBanner(formatInteger(hold.quote.totalTHB)))}</Notice>
            : <Notice tone="warn">{t(copy.demoBanner(formatInteger(hold.quote.totalTHB)))}</Notice>}
          <Button
            label={t(busy ? copy.working : method === 'cash_on_arrival' ? copy.bookCash : copy.payNow)} height={48} disabled={busy}
            style={{ marginTop: 14 }} onPress={() => void settle('paid')}
          />
          {isDevelopment && method !== 'cash_on_arrival' ? <Button
            label={t(copy.payFail)} variant="secondary" height={44} disabled={busy}
            style={{ marginTop: 10 }} onPress={() => void settle('failed')}
          /> : null}
        </View> : null}

        {step === 'done' && booking ? <View style={[shadow.card, card, { alignItems: 'center', paddingVertical: 24 }]}>
          <BadgeCheck size={40} color="#087F58" />
          <Label size={9} style={{ marginTop: 12 }}>{t(copy.reference)}</Label>
          <Heading size={28} style={{ marginTop: 4 }}>{booking.reference}</Heading>
          <Body size={13} colour={color.neutral700} style={{ marginTop: 6, textAlign: 'center' }}>{t(copy.showAtDesk)}</Body>
          {booking.dueTHB ? <Heading size={17} style={{ marginTop: 12 }}>{t(copy.due(formatInteger(booking.dueTHB)))}</Heading> : null}
          <Button label={t(copy.myStays)} height={46} style={{ marginTop: 18, alignSelf: 'stretch' }} onPress={onDone} />
        </View> : null}
      </View>
    </ScrollView>
  </View>;
}

function Field({ label, value, onChange, keyboard }: {
  label: string; value: string; onChange: (next: string) => void;
  keyboard?: 'phone-pad' | 'email-address';
}) {
  return <View style={{ marginTop: 12 }}>
    <Label size={9}>{label}</Label>
    <TextInput
      value={value} onChangeText={onChange} keyboardType={keyboard} accessibilityLabel={label}
      autoCapitalize={keyboard === 'email-address' ? 'none' : 'words'}
      style={{
        marginTop: 6, minHeight: 46, paddingHorizontal: 12, borderWidth: 1, borderColor: '#CFE2EA',
        borderRadius: 12, backgroundColor: '#F8FCFD', color: color.text, fontSize: 14,
      }}
    />
  </View>;
}
