/**
 * Asking a boat for the whole thing.
 *
 * WHAT THIS IS NOT IS A BOOKING, and the screen has to say so in words a
 * tired traveller reads at a pier. Nothing is held while the owner thinks:
 * the button says "Ask", the line underneath says the boat still has to
 * answer, and the price shown is the one the ask will carry. The answer is
 * read in `MyHires.tsx`, at the top of the same page.
 *
 * NOTHING HERE IS TYPED THAT CAN BE PICKED. Only days and sailings that are
 * still to come are offered, so nobody asks for a boat that left at ten.
 *
 * THE APP TAKES NO MONEY. The sum here is what the owner will honour, paid
 * to the boat itself, the same as a fare.
 */

import React from 'react';
import { TextInput, View } from 'react-native';
import {
  CHARTER_NOTE_MAX, registeredBoatIdOf, sailingsOn, strings, type BoatCrossing,
} from '@chivago/core';
import { api } from '../../api/client.ts';
import { Body, Label } from '../../components/Type.tsx';
import { Button } from '../../components/Button.tsx';
import { color, radius, shadow } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';
import { DayChips } from '../ask/ask-sheet.tsx';
import { dayChoices } from '../ask/days.ts';
import { Count, TimeChips } from '../ask/pickers.tsx';

/** A group plans further ahead than one seat does. */
const DAYS_OFFERED = 30;

/** Refusals that mean the page is out of date, not that the ask was wrong. */
const PAGE_IS_OLD = new Set(['CHARTER_PRICE_CHANGED', 'CHARTER_NOT_FOR_HIRE', 'CHARTER_NOT_A_SAILING', 'BOAT_NOT_CHECKED', 'CHARTER_NO_BOAT']);

export function CharterAsk({ crossing, wholeBoatThb, onSent, onStale, onToast }: {
  /** The registered boat's crossing: it carries the way, the times and the seats. */
  crossing: BoatCrossing;
  wholeBoatThb: number;
  onSent: () => void;
  /** The boat is not what this page says it is. Read it again. */
  onStale: () => void;
  onToast: (message: string) => void;
}) {
  const boat = registeredBoatIdOf(crossing.id);
  const [open, setOpen] = React.useState(false);
  /* Read when the form opens, not when the page did: the page may have sat all night. */
  const days = React.useMemo(
    () => dayChoices(new Date(), DAYS_OFFERED).filter((d) => sailingsOn(crossing, d).length > 0),
    [crossing, open],
  );
  const [picked, setPicked] = React.useState<string | null>(null);
  const [time, setTime] = React.useState<string | null>(null);
  const [people, setPeople] = React.useState(2);
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const most = crossing.seats?.value ?? 1;
  const party = Math.min(people, most);
  const day = picked !== null && days.includes(picked) ? picked : days[0] ?? null;
  const times = day === null ? [] : sailingsOn(crossing, day).map((s) => s.at);
  const at = time !== null && times.includes(time) ? time : times[0] ?? null;

  if (boat === null || days.length === 0) return null;

  const askFor = async () => {
    if (day === null || at === null || busy) return;
    setBusy(true);
    const res = await api.askForBoat(boat.boatId, {
      direction: boat.direction, departDate: day, departTime: at,
      people: party, expectedThb: wholeBoatThb, note: note.trim() || undefined,
    });
    setBusy(false);
    if (!res.ok) {
      onToast(res.error);
      if (PAGE_IS_OLD.has(res.code)) onStale();
      return;
    }
    setOpen(false);
    setNote('');
    onToast(t({
      en: 'Sent. The answer will be at the top of this page.',
      th: 'ส่งคำขอแล้ว คำตอบจะขึ้นบนสุดของหน้านี้',
      zh: '已发送。答复会显示在本页顶部。',
    }));
    onSent();
  };

  if (!open) {
    return (
      <Button
        label={`Hire the whole boat · ฿${wholeBoatThb}`}
        thai={`เหมาลำ · ${wholeBoatThb} บาท`}
        chinese={`包下整艘船 · ฿${wholeBoatThb}`}
        variant="secondary"
        onPress={() => setOpen(true)}
      />
    );
  }

  return (
    <View style={{ borderRadius: 18, padding: 14, backgroundColor: color.neutral100, ...shadow.sm }}>
      <Label>{t({ en: 'Hire the whole boat', th: 'เหมาลำทั้งลำ', zh: '包下整艘船' })}</Label>
      <Body size={14} colour={color.neutral800} style={{ marginTop: 8 }}>
        {t({
          en: `฿${wholeBoatThb} for one sailing, one way, as this boat's owner set it. You ask; they answer yes or no.`,
          th: `เที่ยวละ ${wholeBoatThb} บาท (ขาเดียว) ตามที่เจ้าของเรือตั้งไว้ คุณส่งคำขอ แล้วเจ้าของเรือเป็นคนตอบรับหรือปฏิเสธ`,
          zh: `每班 ฿${wholeBoatThb}（单程），由船主设定。您提出申请，由船主答复是否接受。`,
        })}
      </Body>

      <Label size={11} tracking={0} style={{ marginTop: 18 }}>{t({ en: 'Day', th: 'วันเดินทาง', zh: '出发日期' })}</Label>
      <DayChips days={days} forDate={day ?? ''} onPick={setPicked} />
      <Label size={11} tracking={0} style={{ marginTop: 18 }}>{t({ en: 'Sailing', th: 'รอบเรือ', zh: '班次' })}</Label>
      <TimeChips times={times} value={at ?? ''} onPick={setTime} />
      <Count
        label={t({ en: `People (this boat takes ${most})`, th: `จำนวนคน (เรือรับได้ ${most} คน)`, zh: `人数（本船可载 ${most} 人）` })}
        value={party} max={most} onChange={setPeople}
        fewer={t(strings.ask.fewer)} more={t(strings.ask.more)}
      />

      <Label size={11} tracking={0} style={{ marginTop: 18 }}>
        {t({ en: 'Anything the boat should know (optional)', th: 'อยากบอกอะไรเรือไหม (ไม่บังคับ)', zh: '想告诉船家的事（可选）' })}
      </Label>
      <TextInput
        accessibilityLabel={t({ en: 'Anything the boat should know (optional)', th: 'อยากบอกอะไรเรือไหม (ไม่บังคับ)', zh: '想告诉船家的事（可选）' })}
        value={note}
        onChangeText={setNote}
        maxLength={CHARTER_NOTE_MAX}
        style={{
          minHeight: 44, marginTop: 6, marginBottom: 14, borderRadius: radius.sm, borderWidth: 1,
          borderColor: color.neutral300, backgroundColor: color.bg,
          paddingHorizontal: 12, fontSize: 15, color: color.neutral900,
        }}
      />

      <Button
        label="Ask for this boat" thai="ส่งคำขอเหมาลำ" chinese="申请包船"
        busy={busy}
        onPress={() => { void askFor(); }}
      />
      <Body size={13} colour={color.neutral700} style={{ marginTop: 10 }}>
        {t({
          en: 'Asking holds nothing. ChivarGo never takes the money - you pay the boat yourself once they say yes.',
          th: 'การส่งคำขอยังไม่ใช่การจอง ChivarGo ไม่ได้รับเงิน คุณจ่ายให้เรือโดยตรงหลังเรือรับงานแล้ว',
          zh: '提交申请不等于预订。ChivarGo 不经手款项，船家接受后由您直接付给船家。',
        })}
      </Body>
      <Button
        label="Close" thai="ปิด" chinese="关闭" variant="secondary" style={{ marginTop: 10 }}
        onPress={() => setOpen(false)}
      />
    </View>
  );
}
