/**
 * Registering a boat, or changing it: the form on the boat desk.
 *
 * Checked here with the same reader the server uses (`readBoatInput` in
 * core), so every problem shows under its own field before anything is sent,
 * and the server's answer can only ever agree with what the owner saw.
 */

import React from 'react';
import { Pressable, TextInput, View } from 'react-native';
import {
  BOAT_INPUT_PROBLEM, BOAT_KINDS, pierName, readBoatInput,
  type BoatInputProblem, type BoatKind, type BoatPier, type RegisteredBoat,
} from '@chivago/core';
import type { BoatForm as BoatFormValues } from '../../api/client.ts';
import { Body, Label } from '../../components/Type.tsx';
import { Button } from '../../components/Button.tsx';
import { color, radius } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';

const initial = (boat: RegisteredBoat | null, piers: BoatPier[], suggestedName: string): BoatFormValues => ({
  name: boat?.name ?? suggestedName,
  fromPierId: boat?.fromPierId ?? piers[0]?.id ?? '',
  toPierId: boat?.toPierId ?? piers[1]?.id ?? '',
  timesOut: boat?.timesOut.join(', ') ?? '',
  timesBack: boat?.timesBack.join(', ') ?? '',
  seats: boat ? String(boat.seats) : '',
  fareThb: boat ? String(boat.fareThb) : '',
  promptPay: boat?.promptPay ?? '',
  contact: boat?.contact ?? '',
  kind: boat?.kind ?? 'ferry',
  /* Blank, not 0: an owner who has not said is not an owner who said none. */
  minutesEach: boat?.minutesEach == null ? '' : String(boat.minutesEach),
  wholeBoatThb: boat?.wholeBoatThb == null ? '' : String(boat.wholeBoatThb),
});

/** What the form sends: numbers as numbers, so "30" and 30 read the same. */
const toSend = (v: BoatFormValues): BoatFormValues => ({
  ...v,
  seats: Number(String(v.seats).trim() || NaN),
  fareThb: Number(String(v.fareThb).trim() || NaN),
  /* These two stay as the owner typed them, blank included: the reader tells
     "left empty" from "typed something that is not a number", and turning
     blank into NaN here would throw that difference away. */
  minutesEach: String(v.minutesEach).trim(),
  wholeBoatThb: String(v.wholeBoatThb).trim(),
});

export function BoatForm({ boat, piers, suggestedName, busy, onSave }: {
  boat: RegisteredBoat | null;
  piers: BoatPier[];
  suggestedName: string;
  busy: boolean;
  onSave: (form: BoatFormValues) => void;
}) {
  const [v, setV] = React.useState(() => initial(boat, piers, suggestedName));
  const [problems, setProblems] = React.useState<BoatInputProblem[]>([]);
  const set = (key: keyof BoatFormValues) => (text: string) => {
    setV((old) => ({ ...old, [key]: text }));
    setProblems([]);
  };

  const save = () => {
    const form = toSend(v);
    const read = readBoatInput(form as unknown as Record<string, unknown>, piers);
    if (read.problems.length > 0) { setProblems(read.problems); return; }
    onSave(form);
  };

  const wrong = (p: BoatInputProblem) => problems.includes(p)
    ? <Body size={13} colour={color.coralDeep} style={{ marginTop: 4 }}>{t(BOAT_INPUT_PROBLEM[p])}</Body>
    : null;

  return (
    <View style={{ gap: 14, marginTop: 12 }}>
      <Field label={{ en: 'Boat name', th: 'ชื่อเรือ', zh: '船名' }} value={v.name} onChange={set('name')} />
      {wrong('name')}

      <View>
        <Label size={11} tracking={0.08}>{t({ en: 'What sort of boat', th: 'ประเภทเรือ', zh: '船的类型' })}</Label>
        <Kinds value={v.kind} onChange={(k) => { setV((old) => ({ ...old, kind: k })); setProblems([]); }} />
        {wrong('kind')}
      </View>

      <View>
        <Label size={11} tracking={0.08}>{t({ en: 'Leaves from', th: 'ออกจากท่า', zh: '出发码头' })}</Label>
        <Piers piers={piers} value={v.fromPierId} onChange={set('fromPierId')} />
        <Label size={11} tracking={0.08} style={{ marginTop: 10 }}>{t({ en: 'Goes to', th: 'ไปท่า', zh: '到达码头' })}</Label>
        <Piers piers={piers} value={v.toPierId} onChange={set('toPierId')} />
        {wrong('route')}
      </View>

      <Field
        label={{ en: 'Sailing times out', th: 'เวลาเรือออก (ขาไป)', zh: '去程开船时间' }}
        hint={{ en: 'Every day, e.g. 08:00, 10:30, 14:00', th: 'ทุกวัน เช่น 08:00, 10:30, 14:00', zh: '每天，例如 08:00, 10:30, 14:00' }}
        value={v.timesOut} onChange={set('timesOut')}
      />
      <Field
        label={{ en: 'Sailing times back (if any)', th: 'เวลาเรือกลับ (ถ้ามี)', zh: '回程开船时间（如有）' }}
        value={v.timesBack} onChange={set('timesBack')}
      />
      {wrong('times')}

      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Field label={{ en: 'Seats per trip', th: 'ที่นั่งต่อรอบ', zh: '每班座位' }} value={String(v.seats)} onChange={set('seats')} numeric />
          {wrong('seats')}
        </View>
        <View style={{ flex: 1 }}>
          <Field label={{ en: 'Fare per person (฿)', th: 'ค่าโดยสารต่อคน (บาท)', zh: '每人票价（泰铢）' }} value={String(v.fareThb)} onChange={set('fareThb')} numeric />
          {wrong('fare')}
        </View>
      </View>

      <Field
        label={{ en: 'PromptPay (optional)', th: 'พร้อมเพย์ (ไม่บังคับ)', zh: 'PromptPay（可选）' }}
        hint={{
          en: 'Your mobile number or ID. Travellers pay you directly; ChivarGo never holds the money. Leave empty for cash only.',
          th: 'เบอร์มือถือหรือเลขบัตรประชาชน นักท่องเที่ยวโอนเข้าเรือโดยตรง ChivarGo ไม่ได้ถือเงิน ถ้ารับแต่เงินสดให้เว้นว่าง',
          zh: '您的手机号或证件号。旅客直接付给您，ChivarGo 不经手。只收现金请留空。',
        }}
        value={v.promptPay} onChange={set('promptPay')} numeric
      />
      {wrong('promptpay')}

      <Field
        label={{ en: 'How long the crossing takes (minutes, optional)', th: 'เวลาเดินทางต่อเที่ยว (นาที, ไม่บังคับ)', zh: '单程航行时间（分钟，可选）' }}
        hint={{
          en: 'Only if you know it. Travellers see your own figure, not a guess of ours.',
          th: 'ใส่เฉพาะที่รู้จริง นักท่องเที่ยวจะเห็นตัวเลขของคุณ ไม่ใช่ตัวเลขที่เราเดา',
          zh: '知道才填。旅客看到的是您的数字，不是我们的猜测。',
        }}
        value={String(v.minutesEach)} onChange={set('minutesEach')} numeric
      />
      {wrong('minutes')}

      <Field
        label={{ en: 'Whole boat for hire (฿ per sailing, optional)', th: 'ราคาเหมาลำ (บาทต่อเที่ยว, ไม่บังคับ)', zh: '包船价格（每班泰铢，可选）' }}
        hint={{
          en: 'Leave empty if you do not hire the boat out whole. If you fill it in, travellers can ask for a day and time, and you answer yes or no - nothing is booked until you do.',
          th: 'ถ้าไม่รับเหมาลำให้เว้นว่าง ถ้าใส่ไว้ นักท่องเที่ยวจะขอวันและเวลาได้ แล้วคุณเป็นคนตอบรับหรือปฏิเสธ ยังไม่ถือว่าจองจนกว่าคุณจะตอบ',
          zh: '不提供包船请留空。填写后，旅客可以申请日期和时间，由您答复是否接受；您答复前都不算成交。',
        }}
        value={String(v.wholeBoatThb)} onChange={set('wholeBoatThb')} numeric
      />
      {wrong('wholeboat')}

      <Field
        label={{ en: 'How travellers reach you (optional)', th: 'ช่องทางติดต่อ (ไม่บังคับ)', zh: '联系方式（可选）' }}
        hint={{ en: 'e.g. LINE @yourboat or a phone number', th: 'เช่น LINE @ชื่อเรือ หรือเบอร์โทร', zh: '例如 LINE @您的船 或电话' }}
        value={v.contact} onChange={set('contact')}
      />
      {wrong('contact')}

      <Body size={13} colour={color.neutral700}>
        {t({
          en: 'The ChivarGo team checks every boat before travellers can see it. Changing the name, the piers or the PromptPay number asks for a new check.',
          th: 'ทีม ChivarGo จะตรวจเรือทุกลำก่อนนักท่องเที่ยวจะเห็น ถ้าเปลี่ยนชื่อ ท่าเรือ หรือเลขพร้อมเพย์ ต้องตรวจใหม่',
          zh: '旅客看到之前，ChivarGo 团队会核实每艘船。更改船名、码头或 PromptPay 号码需要重新核实。',
        })}
      </Body>
      <Button
        label={boat ? 'Save changes' : 'Register my boat'}
        thai={boat ? 'บันทึกการแก้ไข' : 'ลงทะเบียนเรือ'}
        chinese={boat ? '保存修改' : '登记我的船'}
        busy={busy}
        onPress={save}
      />
    </View>
  );
}

function Field({ label, hint, value, onChange, numeric }: {
  label: { en: string; th: string; zh: string };
  hint?: { en: string; th: string; zh: string };
  value: string;
  onChange: (text: string) => void;
  numeric?: boolean;
}) {
  return (
    <View>
      <Label size={11} tracking={0.08}>{t(label)}</Label>
      <TextInput
        accessibilityLabel={t(label)}
        value={value}
        onChangeText={onChange}
        keyboardType={numeric ? 'number-pad' : 'default'}
        style={{
          marginTop: 6, minHeight: 48, borderWidth: 1, borderColor: color.neutral300, borderRadius: radius.md,
          paddingHorizontal: 14, backgroundColor: '#fff', color: color.text, fontSize: 15,
        }}
      />
      {hint ? <Body size={13} colour={color.neutral600} style={{ marginTop: 4 }}>{t(hint)}</Body> : null}
    </View>
  );
}

/**
 * Ferry or speedboat.
 *
 * Two buttons rather than a text box: the traveller's page lists the two
 * under separate headings, and a third spelling of "speedboat" would quietly
 * fall out of both.
 */
const KIND_WORDS: Record<BoatKind, { en: string; th: string; zh: string }> = {
  ferry: { en: 'Scheduled ferry', th: 'เรือข้ามฟากตามรอบ', zh: '班次渡轮' },
  speedboat: { en: 'Speedboat', th: 'เรือเร็ว', zh: '快艇' },
};

function Kinds({ value, onChange }: { value: BoatKind; onChange: (kind: BoatKind) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
      {BOAT_KINDS.map((kind) => {
        const on = kind === value;
        return (
          <Pressable
            key={kind}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t(KIND_WORDS[kind])}
            onPress={() => onChange(kind)}
            style={{
              minHeight: 44, borderRadius: 22, paddingHorizontal: 14, justifyContent: 'center',
              backgroundColor: on ? color.brandSoft : color.bg,
              borderWidth: 1, borderColor: on ? color.brand : color.neutral300,
            }}
          >
            <Body size={14} colour={on ? color.brandDeep : color.neutral800}>{t(KIND_WORDS[kind])}</Body>
          </Pressable>
        );
      })}
    </View>
  );
}

function Piers({ piers, value, onChange }: { piers: BoatPier[]; value: string; onChange: (id: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
      {piers.map((pier) => {
        const on = pier.id === value;
        return (
          <Pressable
            key={pier.id}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t(pierName(pier))}
            onPress={() => onChange(pier.id)}
            style={{
              minHeight: 44, borderRadius: 22, paddingHorizontal: 14, justifyContent: 'center',
              backgroundColor: on ? color.brandSoft : color.bg,
              borderWidth: 1, borderColor: on ? color.brand : color.neutral300,
            }}
          >
            <Body size={14} colour={on ? color.brandDeep : color.neutral800}>{t(pierName(pier))}</Body>
          </Pressable>
        );
      })}
    </View>
  );
}
