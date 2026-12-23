import React from 'react';
import { ScrollView, View } from 'react-native';
import { BedDouble, CalendarDays, Hash } from 'lucide-react-native';
import { api, type StayBooking } from '../api/client.ts';
import { CLIPS_DOOR_CLEAR } from '../components/ClipsDoor.tsx';
import { PushHeader } from '../components/Shell.tsx';
import { Button } from '../components/Button.tsx';
import { Body, Heading, Label } from '../components/Type.tsx';
import { ErrorState, LoadingState } from '../components/States.tsx';
import { useAsync } from '../state/store.tsx';
import { color, gutter, radius, shadow } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';
import { formatInteger } from '../i18n/format.ts';

/*
  THE TRAVELLER'S OWN BOOKINGS, and the one button that undoes one.

  Cancelling here gives the room back immediately - that is the point of it,
  and the operator's calendar reflects it the same second. What it does NOT
  do is decide about money: the refund is whatever the rate's cancellation
  policy says, and the operator makes it. The card therefore shows the policy
  next to the button rather than promising anything on the operator's behalf.
*/

const copy = {
  context: { en: 'My bookings', th: 'การจองของฉัน', zh: '我的预订' },
  title: { en: 'My bookings', th: 'การจองของฉัน', zh: '我的预订' },
  lead: {
    en: 'Rooms you have booked through ChivarGo. Show the reference at the front desk.',
    th: 'ห้องที่คุณจองผ่าน ChivarGo แสดงรหัสการจองที่เคาน์เตอร์',
    zh: '您通过 ChivarGo 预订的房间。请在前台出示预订编号。',
  },
  empty: { en: 'No bookings yet.', th: 'ยังไม่มีการจอง', zh: '暂无预订。' },
  nights: (n: number) => ({ en: n === 1 ? '1 night' : `${n} nights`, th: `${n} คืน`, zh: `${n} 晚` }),
  roomsWord: (n: number) => ({ en: n === 1 ? '1 room' : `${n} rooms`, th: `${n} ห้อง`, zh: `${n} 间` }),
  status: {
    pending: { en: 'Waiting for the property', th: 'รอที่พักยืนยัน', zh: '等待住宿方确认' },
    confirmed: { en: 'Confirmed', th: 'ยืนยันแล้ว', zh: '已确认' },
    checked_in: { en: 'Checked in', th: 'เช็กอินแล้ว', zh: '已入住' },
    checked_out: { en: 'Stay finished', th: 'เข้าพักเสร็จสิ้น', zh: '已完成' },
    cancelled: { en: 'Cancelled', th: 'ยกเลิกแล้ว', zh: '已取消' },
    no_show: { en: 'Did not arrive', th: 'ไม่ได้เข้าพัก', zh: '未入住' },
  },
  cancelPolicy: { en: 'Cancellation', th: 'การยกเลิก', zh: '取消政策' },
  cancel: { en: 'Cancel this booking', th: 'ยกเลิกการจองนี้', zh: '取消此预订' },
  confirmCancel: { en: 'Tap again to cancel', th: 'แตะอีกครั้งเพื่อยกเลิก', zh: '再次点击以取消' },
  refundNote: {
    en: 'The room goes back on sale straight away. Any refund follows the policy above and is made by the property.',
    th: 'ห้องจะกลับไปเปิดขายทันที ส่วนการคืนเงินเป็นไปตามนโยบายด้านบนและดำเนินการโดยที่พัก',
    zh: '房间将立即重新开放预订。退款依照上述政策，由住宿方办理。',
  },
  due: (amount: string) => ({ en: `฿${amount} to pay at the property`, th: `จ่ายที่ที่พัก ฿${amount}`, zh: `到店支付 ฿${amount}` }),
  demoPaid: {
    en: 'The payment made in the app was a demo. No money was taken.',
    th: 'การชำระเงินในแอปเป็นการจำลอง ยังไม่มีการตัดเงิน',
    zh: '在 App 内的付款仅为演示，并未扣款。',
  },
};

/** The stays a guest can still turn up for, and so still has to pay for. */
const isAhead = (booking: StayBooking): boolean =>
  booking.status === 'pending' || booking.status === 'confirmed' || booking.status === 'checked_in';

/** The property decides about a stay that has begun; before that the guest can. */
const canCancel = (booking: StayBooking): boolean =>
  booking.status === 'pending' || booking.status === 'confirmed';

export function MyStaysScreen({ onBack, onToast }: { onBack: () => void; onToast: (message: string) => void }) {
  const mine = useAsync(() => api.myStays(), []);
  const [arming, setArming] = React.useState('');
  const [busy, setBusy] = React.useState('');

  const cancel = async (booking: StayBooking) => {
    if (arming !== booking.reservationId) { setArming(booking.reservationId); return; }
    setArming('');
    setBusy(booking.reservationId);
    const res = await api.cancelStay(booking.reservationId);
    setBusy('');
    mine.reload();
    if (!res.ok) onToast(res.error);
  };

  return <View style={{ flex: 1, backgroundColor: color.bg }}>
    <PushHeader context={t(copy.context)} onBack={onBack} />
    <ScrollView showsVerticalScrollIndicator={false}>
      <View style={{ width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: gutter, paddingBottom: CLIPS_DOOR_CLEAR }}>
        <Heading size={26} style={{ marginTop: 14 }}>{t(copy.title)}</Heading>
        <Body size={13} colour={color.neutral700} style={{ marginTop: 5 }}>{t(copy.lead)}</Body>
        {mine.loading ? <LoadingState />
          : mine.error ? <ErrorState message={mine.error} onRetry={mine.reload} />
            : !mine.data?.length ? <Body size={14} colour={color.neutral700} style={{ marginTop: 20 }}>{t(copy.empty)}</Body>
              : mine.data.map((booking) => {
                const gone = !isAhead(booking);
                const missed = booking.status === 'cancelled' || booking.status === 'no_show';
                return <View key={booking.reservationId} style={[shadow.card, {
                  marginTop: 14, padding: 16, borderRadius: radius.md, borderWidth: 1,
                  borderColor: gone ? '#E2E8EC' : '#DCEFF5',
                  backgroundColor: gone ? '#F6F8F9' : color.surface,
                }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                    <View style={{ flex: 1 }}>
                      <Heading size={19}>{booking.propertyName}</Heading>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
                        <BedDouble size={15} color={color.brand} />
                        <Body size={13} colour={color.neutral700}>{booking.roomTypeName} · {t(copy.roomsWord(booking.rooms))}</Body>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                        <CalendarDays size={15} color={color.brand} />
                        <Body size={13} colour={color.neutral700}>
                          {booking.checkInDate} → {booking.checkOutDate} · {t(copy.nights(booking.nights))}
                        </Body>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                        <Hash size={15} color={color.brand} />
                        <Body size={13}>{booking.reference}</Body>
                      </View>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <View style={{
                        paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999,
                        backgroundColor: missed ? '#F2E6E6' : '#E5F7EA',
                      }}>
                        <Label size={9} colour={missed ? '#A33A2B' : '#087F3D'}>
                          {t(copy.status[booking.status])}
                        </Label>
                      </View>
                      {booking.totalTHB !== null
                        ? <Heading size={20} colour="#D44D18" style={{ marginTop: 8 }}>฿{formatInteger(booking.totalTHB)}</Heading>
                        : null}
                    </View>
                  </View>

                  {!gone && booking.dueTHB
                    ? <Body size={14} style={{ marginTop: 10 }}>{t(copy.due(formatInteger(booking.dueTHB)))}</Body>
                    : null}
                  {!gone && booking.payment?.demo
                    ? <Body size={13} colour="#744A00" style={{ marginTop: 4 }}>{t(copy.demoPaid)}</Body>
                    : null}

                  {canCancel(booking) ? <>
                    <View style={{ marginTop: 12 }}>
                      <Label size={9}>{t(copy.cancelPolicy)}</Label>
                      <Body size={13} colour={color.neutral700} style={{ marginTop: 2 }}>{booking.cancellationPolicy}</Body>
                      <Body size={13} colour={color.neutral700} style={{ marginTop: 6 }}>{t(copy.refundNote)}</Body>
                    </View>
                    <Button
                      label={busy === booking.reservationId ? '…'
                        : arming === booking.reservationId ? t(copy.confirmCancel) : t(copy.cancel)}
                      variant="secondary" height={44} style={{ marginTop: 12 }}
                      disabled={busy === booking.reservationId}
                      onPress={() => void cancel(booking)}
                    />
                  </> : null}
                </View>;
              })}
      </View>
    </ScrollView>
  </View>;
}
