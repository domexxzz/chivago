/**
 * The seller's list for one island day: who booked which sailing, how they
 * said they would pay, and one tap to say "paid".
 *
 * ONE TAP, because the seller is standing on a pier with a queue and the
 * ask from the boats was "easiest for the seller": tap the line, or scan the
 * traveller's ticket, or type its six letters. Each says the same thing to
 * the server. A second scan of the same phone says "already confirmed" in
 * place of an error, because a queue scans the same phone twice.
 */

import React from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { BadgeCheck, ScanLine } from 'lucide-react-native';
import { islandDateKey, type BoatDeskBooking, type BoatPay } from '@chivago/core';
import { api } from '../../api/client.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { Button } from '../../components/Button.tsx';
import { useAsync } from '../../state/store.tsx';
import { color, radius, shadow } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';
import { CodeScanner } from '../../components/CodeScanner.tsx';

const DAY_MS = 86_400_000;

export function DeskBookings({ takesPromptPay, onToast }: {
  takesPromptPay: boolean;
  onToast: (message: string) => void;
}) {
  const [day, setDay] = React.useState<'today' | 'tomorrow'>('today');
  const date = islandDateKey(new Date(Date.now() + (day === 'tomorrow' ? DAY_MS : 0)));
  const list = useAsync(() => api.boatBookings(date), [date]);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [scanning, setScanning] = React.useState(false);
  const [code, setCode] = React.useState('');
  const [said, setSaid] = React.useState<string | null>(null);

  /*
    A scanned ticket can be for another day. It is still confirmed - the
    traveller may be paying ahead - but the date is said, so a seller does
    not wave somebody onto today's boat on tomorrow's ticket.
  */
  const otherDay = (booking: BoatDeskBooking): string =>
    booking.departDate === islandDateKey(new Date()) ? '' : ` · ${booking.departDate}`;

  const done = (booking: BoatDeskBooking, already: boolean) => {
    setSaid(already
      ? t({
        en: `${booking.ticket} was already confirmed.`,
        th: `ตั๋ว ${booking.ticket} ยืนยันไปแล้ว`,
        zh: `${booking.ticket} 已确认过。`,
      })
      : t({
        en: `Confirmed ${booking.guestName}, ${booking.seats} seats on the ${booking.departTime}${otherDay(booking)}.`,
        th: `ยืนยันแล้ว: ${booking.guestName} ${booking.seats} ที่นั่ง รอบ ${booking.departTime}${otherDay(booking)}`,
        zh: `已确认：${booking.guestName}，${booking.departTime}${otherDay(booking)} 班次 ${booking.seats} 个座位。`,
      }));
    list.reload();
  };

  const confirm = async (booking: BoatDeskBooking, method: BoatPay) => {
    setBusy(booking.holdId);
    const res = await api.confirmBoatBooking(booking.holdId, method);
    setBusy(null);
    if (res.ok) done(res.data.booking, res.data.alreadyConfirmed); else onToast(res.error);
  };

  const byTicket = async (text: string) => {
    setScanning(false);
    setBusy('ticket');
    const res = await api.confirmBoatTicket(text);
    setBusy(null);
    if (res.ok) { setCode(''); done(res.data.booking, res.data.alreadyConfirmed); } else onToast(res.error);
  };

  const bookings = list.data?.bookings ?? [];
  const open = bookings.filter((b) => b.status === 'open');
  const seats = open.reduce((sum, b) => sum + b.seats, 0);
  const paid = open.filter((b) => b.confirmedAt).reduce((sum, b) => sum + b.amountThb, 0);
  const times = [...new Set(bookings.map((b) => b.departTime))];

  return (
    <View style={{ marginTop: 8 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(['today', 'tomorrow'] as const).map((d) => (
          <Pressable
            key={d}
            accessibilityRole="tab"
            accessibilityState={{ selected: day === d }}
            onPress={() => setDay(d)}
            style={{
              minHeight: 40, borderRadius: 20, paddingHorizontal: 16, justifyContent: 'center',
              backgroundColor: day === d ? color.brand : color.neutral100,
            }}
          >
            <Body size={14} colour={day === d ? '#fff' : color.neutral800}>
              {d === 'today'
                ? t({ en: 'Today', th: 'วันนี้', zh: '今天' })
                : t({ en: 'Tomorrow', th: 'พรุ่งนี้', zh: '明天' })}
            </Body>
          </Pressable>
        ))}
      </View>

      <View style={{ marginTop: 14, backgroundColor: color.surface, borderRadius: 20, padding: 16, gap: 10, ...shadow.sm }}>
        <Label>{t({ en: 'Confirm a ticket', th: 'ยืนยันตั๋ว', zh: '确认船票' })}</Label>
        <Button
          label="Scan a ticket" thai="สแกนตั๋ว" chinese="扫描船票"
          icon={<ScanLine size={18} color="#fff" />}
          onPress={() => { setSaid(null); setScanning(true); }}
        />
        {scanning ? <CodeScanner kind="ticket" onCode={(text) => { void byTicket(text); }} onClose={() => setScanning(false)} /> : null}
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput
            accessibilityLabel={t({ en: 'Ticket code', th: 'รหัสตั๋ว', zh: '票号' })}
            placeholder={t({ en: '6-letter code', th: 'รหัส 6 ตัว', zh: '6 位代码' })}
            placeholderTextColor={color.neutral400}
            autoCapitalize="characters"
            value={code}
            onChangeText={(text) => setCode(text.toUpperCase())}
            maxLength={24}
            style={{
              flex: 1, minHeight: 48, borderWidth: 1, borderColor: color.neutral300, borderRadius: radius.md,
              paddingHorizontal: 14, backgroundColor: '#fff', color: color.text, fontSize: 17, letterSpacing: 2,
            }}
          />
          <Button
            label="Confirm" thai="ยืนยัน" chinese="确认" variant="secondary"
            busy={busy === 'ticket'} disabled={code.trim().length < 6}
            onPress={() => { void byTicket(code); }}
          />
        </View>
        {said ? <Body size={14} colour={color.brandDeep}>{said}</Body> : null}
      </View>

      <Body size={14} colour={color.neutral700} style={{ marginTop: 16 }}>
        {t({
          en: `${open.length} booked · ${seats} seats · ฿${paid} confirmed`,
          th: `${open.length} การจอง · ${seats} ที่นั่ง · ยืนยันรับเงินแล้ว ${paid} บาท`,
          zh: `${open.length} 个预订 · ${seats} 个座位 · 已确认 ฿${paid}`,
        })}
      </Body>

      {list.loading ? (
        <Body size={14} colour={color.neutral700} style={{ marginTop: 10 }}>{t({ en: 'Reading…', th: 'กำลังอ่าน…', zh: '读取中…' })}</Body>
      ) : list.error ? (
        <Body size={14} colour={color.neutral700} style={{ marginTop: 10 }}>{list.error}</Body>
      ) : bookings.length === 0 ? (
        <Body size={14} colour={color.neutral700} style={{ marginTop: 10 }}>
          {t({ en: 'No bookings for this day yet.', th: 'ยังไม่มีการจองวันนี้', zh: '这一天还没有预订。' })}
        </Body>
      ) : times.map((time) => (
        <View key={time} style={{ marginTop: 16 }}>
          <Heading size={18}>{time}</Heading>
          {bookings.filter((b) => b.departTime === time).map((b) => (
            <Line key={b.holdId} booking={b} busy={busy === b.holdId} takesPromptPay={takesPromptPay}
              onConfirm={(method) => { void confirm(b, method); }} />
          ))}
        </View>
      ))}
    </View>
  );
}

function Line({ booking, busy, takesPromptPay, onConfirm }: {
  booking: BoatDeskBooking; busy: boolean; takesPromptPay: boolean; onConfirm: (method: BoatPay) => void;
}) {
  const cancelled = booking.status === 'cancelled';
  const chose = booking.pay === 'promptpay'
    ? t({ en: 'said PromptPay', th: 'เลือกโอนพร้อมเพย์', zh: '选择 PromptPay' })
    : t({ en: 'said cash', th: 'เลือกจ่ายเงินสด', zh: '选择现金' });

  return (
    <View style={{
      marginTop: 8, backgroundColor: color.surface, borderRadius: 18, padding: 14, gap: 8,
      opacity: cancelled ? 0.55 : 1, ...shadow.sm,
    }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Body size={14} colour={color.text} style={{ flex: 1 }}>{booking.guestName}</Body>
        <Body size={14} colour={color.neutral800}>{`฿${booking.amountThb}`}</Body>
      </View>
      <Body size={13} colour={color.neutral700}>
        {`${booking.seats} ${t({ en: 'seats', th: 'ที่นั่ง', zh: '个座位' })} · ${chose} · ${booking.ticket}`}
      </Body>
      {cancelled ? (
        <Body size={13} colour={color.neutral700}>
          {booking.pay === 'promptpay'
            ? t({
              en: 'Cancelled by the traveller. They chose PromptPay: if a transfer came in, settle it with them.',
              th: 'นักท่องเที่ยวยกเลิกแล้ว เขาเลือกโอนพร้อมเพย์ ถ้ามีเงินโอนเข้ามา ให้ตกลงคืนกับเขาเอง',
              zh: '旅客已取消。对方选择了 PromptPay：如已收到转账，请与对方协商处理。',
            })
            : t({ en: 'Cancelled by the traveller.', th: 'นักท่องเที่ยวยกเลิกแล้ว', zh: '旅客已取消。' })}
        </Body>
      ) : booking.confirmedAt ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <BadgeCheck size={18} color={color.brandDeep} strokeWidth={2.2} />
          <Body size={14} colour={color.brandDeep}>
            {booking.pay === 'promptpay'
              ? t({ en: 'Paid by PromptPay', th: 'ได้รับโอนแล้ว', zh: '已收到 PromptPay' })
              : t({ en: 'Paid in cash', th: 'รับเงินสดแล้ว', zh: '已收现金' })}
          </Body>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button label="Cash received" thai="รับเงินสดแล้ว" chinese="已收现金" height={44}
            busy={busy} onPress={() => onConfirm('cash')} />
          {takesPromptPay ? (
            <Button label="Transfer received" thai="ได้รับโอนแล้ว" chinese="已收到转账" height={44} variant="secondary"
              busy={busy} onPress={() => onConfirm('promptpay')} />
          ) : null}
        </View>
      )}
    </View>
  );
}
