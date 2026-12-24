/**
 * Asking a boat for the whole thing.
 *
 * WHAT THIS IS NOT IS A BOOKING, and the screen has to say so in words a
 * tired traveller reads at a pier. Nothing is held while the owner thinks:
 * the button says "Ask", the line underneath says the boat still has to
 * answer, and the price shown is the one the ask will carry.
 *
 * THE APP TAKES NO MONEY. The sum here is what the owner will honour, paid
 * at the pier or to the boat's own PromptPay, the same as a fare.
 */

import React from 'react';
import { TextInput, View } from 'react-native';
import { islandDateKey } from '@chivago/core';
import { api, type CharterRequest } from '../../api/client.ts';
import { Body, Label } from '../../components/Type.tsx';
import { Button } from '../../components/Button.tsx';
import { color, radius, shadow } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';

const STATUS_WORDS: Record<CharterRequest['status'], { en: string; th: string; zh: string }> = {
  asked: {
    en: 'Asked. The boat has not answered yet - nothing is booked until they do.',
    th: 'ส่งคำขอแล้ว เรือยังไม่ตอบ ยังไม่ถือว่าจองจนกว่าเรือจะตอบรับ',
    zh: '已提交申请。船家尚未答复，答复前都不算预订。',
  },
  accepted: { en: 'The boat said yes.', th: 'เรือรับงานแล้ว', zh: '船家已接受。' },
  declined: { en: 'The boat said no.', th: 'เรือปฏิเสธ', zh: '船家已拒绝。' },
  withdrawn: { en: 'You took this back.', th: 'คุณถอนคำขอแล้ว', zh: '您已撤回。' },
};

export function CharterAsk({ boatId, boatName, wholeBoatThb, sailings, onToast }: {
  boatId: string;
  boatName: string;
  wholeBoatThb: number;
  /** The times this boat actually leaves. A whole boat still leaves when it leaves. */
  sailings: string[];
  onToast: (message: string) => void;
}) {
  const [date, setDate] = React.useState(() => islandDateKey(new Date()));
  const [time, setTime] = React.useState(sailings[0] ?? '');
  const [people, setPeople] = React.useState('');
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [sent, setSent] = React.useState<CharterRequest | null>(null);

  const askFor = async () => {
    setBusy(true);
    const res = await api.askForBoat(boatId, {
      departDate: date.trim(), departTime: time.trim(),
      people: Number(people.trim() || NaN), note: note.trim() || undefined,
    });
    setBusy(false);
    /* The server's own sentence: "this boat takes 8" is the answer. */
    if (!res.ok) { onToast(res.serverMessage ?? res.error); return; }
    setSent(res.data);
  };

  const withdraw = async () => {
    if (!sent) return;
    setBusy(true);
    const res = await api.withdrawCharterAsk(sent.id);
    setBusy(false);
    if (!res.ok) { onToast(res.serverMessage ?? res.error); return; }
    setSent(null);
    onToast(t({ en: 'Taken back.', th: 'ถอนคำขอแล้ว', zh: '已撤回。' }));
  };

  if (sent) {
    return (
      <View style={{ borderRadius: 18, padding: 14, gap: 8, backgroundColor: color.goldSoft, ...shadow.sm }}>
        <Body size={14} colour={color.neutral900}>
          {t({
            en: `${boatName} · ${sent.departDate} at ${sent.departTime} · ${sent.people} people · ฿${sent.quotedThb}`,
            th: `${boatName} · ${sent.departDate} เวลา ${sent.departTime} · ${sent.people} คน · ${sent.quotedThb} บาท`,
            zh: `${boatName} · ${sent.departDate} ${sent.departTime} · ${sent.people} 人 · ฿${sent.quotedThb}`,
          })}
        </Body>
        <Body size={13} colour={color.neutral700}>{t(STATUS_WORDS[sent.status])}</Body>
        {sent.decidedBecause ? <Body size={13} colour={color.neutral700}>{sent.decidedBecause}</Body> : null}
        {sent.status === 'asked' ? (
          <Button
            label="Take it back" thai="ถอนคำขอ" chinese="撤回申请"
            variant="secondary" busy={busy}
            onPress={() => { void withdraw(); }}
          />
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ borderRadius: 18, padding: 14, gap: 10, backgroundColor: color.neutral100, ...shadow.sm }}>
      <Label>{t({ en: 'Hire the whole boat', th: 'เหมาลำทั้งลำ', zh: '包下整艘船' })}</Label>
      <Body size={14} colour={color.neutral800}>
        {t({
          en: `฿${wholeBoatThb} for the sailing, as this boat's owner set it. You ask; they answer yes or no.`,
          th: `เที่ยวละ ${wholeBoatThb} บาท ตามที่เจ้าของเรือตั้งไว้ คุณส่งคำขอ แล้วเจ้าของเรือเป็นคนตอบรับหรือปฏิเสธ`,
          zh: `每班 ฿${wholeBoatThb}，由船主设定。您提出申请，由船主答复是否接受。`,
        })}
      </Body>

      <Ask
        label={{ en: 'Day (YYYY-MM-DD)', th: 'วันที่ (ปปปป-ดด-วว)', zh: '日期（YYYY-MM-DD）' }}
        value={date} onChange={setDate}
      />
      <Ask
        label={{ en: 'Which sailing', th: 'รอบไหน', zh: '哪一班' }}
        hint={sailings.length > 0
          ? { en: `This boat leaves at ${sailings.join(', ')}`, th: `เรือลำนี้ออก ${sailings.join(', ')}`, zh: `本船开船时间：${sailings.join('、')}` }
          : undefined}
        value={time} onChange={setTime}
      />
      <Ask
        label={{ en: 'How many are coming', th: 'มากันกี่คน', zh: '几位同行' }}
        value={people} onChange={setPeople} numeric
      />
      <Ask
        label={{ en: 'Anything the boat should know (optional)', th: 'อยากบอกอะไรเรือไหม (ไม่บังคับ)', zh: '想告诉船家的事（可选）' }}
        value={note} onChange={setNote}
      />

      <Button
        label="Ask for this boat" thai="ส่งคำขอเหมาลำ" chinese="申请包船"
        busy={busy}
        onPress={() => { void askFor(); }}
      />
      <Body size={13} colour={color.neutral700}>
        {t({
          en: 'Asking holds nothing. ChivarGo never takes the money - you pay the boat at the pier or by their own PromptPay.',
          th: 'การส่งคำขอยังไม่ใช่การจอง ChivarGo ไม่ได้รับเงิน คุณจ่ายให้เรือที่ท่า หรือโอนพร้อมเพย์เข้าเรือโดยตรง',
          zh: '提交申请不等于预订。ChivarGo 不经手款项，您在码头付给船家或转入船家的 PromptPay。',
        })}
      </Body>
    </View>
  );
}

function Ask({ label, hint, value, onChange, numeric }: {
  label: { en: string; th: string; zh: string };
  hint?: { en: string; th: string; zh: string };
  value: string;
  onChange: (text: string) => void;
  numeric?: boolean;
}) {
  return (
    <View>
      <Label size={11} tracking={0.08}>{t(label)}</Label>
      {hint ? <Body size={13} colour={color.neutral700} style={{ marginTop: 2 }}>{t(hint)}</Body> : null}
      <TextInput
        accessibilityLabel={t(label)}
        value={value}
        onChangeText={onChange}
        keyboardType={numeric ? 'number-pad' : 'default'}
        style={{
          minHeight: 44, marginTop: 6, borderRadius: radius.sm, borderWidth: 1,
          borderColor: color.neutral300, backgroundColor: color.bg,
          paddingHorizontal: 12, fontSize: 15, color: color.neutral900,
        }}
      />
    </View>
  );
}
