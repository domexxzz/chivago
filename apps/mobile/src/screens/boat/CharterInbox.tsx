/**
 * Who has asked for the whole boat, and the owner's answer.
 *
 * An ask is not a booking. Nothing is held while the owner thinks, so this
 * list is the only place the question lives - and the owner's tap is what
 * makes it an arrangement. That is why "Accept" says what the day costs
 * before it is pressed: a yes here is a promise to a family, and from then on
 * the sailing sells no seats.
 *
 * SAYING NO ASKS FOR A REASON. CALLING OFF A YES NEEDS ONE. A boat that says
 * no in silence leaves a traveller refreshing a screen; a boat that had said
 * yes owes them the reason. The owner's own words go back.
 *
 * It is shown whatever state the boat is in. A boat sent back to the team
 * still has people waiting on it, and still has hires to keep.
 */

import React from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { CHARTER_NOTE_MAX, type CharterRequest } from '@chivago/core';
import { api } from '../../api/client.ts';
import { Body, Label } from '../../components/Type.tsx';
import { Button } from '../../components/Button.tsx';
import { useAsync } from '../../state/store.tsx';
import { color, radius, shadow } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';
import { hasSailed, routeLine, tripLine } from './hire-words.ts';

const statusOf = (r: CharterRequest): string => {
  if (r.status === 'accepted') {
    return t({ en: 'You accepted. This sailing sells no seats.', th: 'คุณรับงานแล้ว รอบนี้ปิดขายที่นั่ง', zh: '您已接受，该班次不再售座。' });
  }
  if (r.status === 'declined') return t({ en: 'You declined', th: 'คุณปฏิเสธแล้ว', zh: '您已拒绝' });
  if (r.status === 'withdrawn') return t({ en: 'They took it back', th: 'ลูกค้าถอนคำขอ', zh: '对方已撤回' });
  if (r.status === 'cancelled') {
    return r.cancelledBy === 'owner'
      ? t({ en: 'You called it off', th: 'คุณยกเลิกแล้ว', zh: '您已取消' })
      : t({ en: 'They called it off. The sailing sells seats again.', th: 'ลูกค้ายกเลิก รอบนี้กลับมาขายที่นั่งแล้ว', zh: '对方已取消，该班次恢复售座。' });
  }
  return hasSailed(r)
    ? t({ en: 'That sailing has gone. You did not answer.', th: 'รอบนี้ออกไปแล้ว คุณไม่ได้ตอบ', zh: '该班次已开走，您未答复。' })
    : t({ en: 'Waiting for you', th: 'รอคุณตอบ', zh: '等待您答复' });
};

const sameSailing = (a: CharterRequest, b: CharterRequest): boolean =>
  a.direction === b.direction && a.departDate === b.departDate && a.departTime === b.departTime;

export function CharterInbox({ checked, onToast }: {
  /** The team has checked this boat as it is now. Until then it can say no, not yes. */
  checked: boolean;
  onToast: (message: string) => void;
}) {
  const inbox = useAsync(() => api.charterInbox(), []);
  const [busy, setBusy] = React.useState<string | null>(null);

  const send = async (id: string, call: ReturnType<typeof api.decideCharterAsk>, done: string) => {
    setBusy(id);
    const res = await call;
    setBusy(null);
    onToast(res.ok ? done : res.error);
    inbox.reload();
  };
  const accept = (id: string) => send(id, api.decideCharterAsk(id, true),
    t({ en: 'Accepted. They can see it now.', th: 'รับแล้ว ลูกค้าเห็นแล้ว', zh: '已接受，对方已看到。' }));
  const decline = (id: string, because: string) => send(id, api.decideCharterAsk(id, false, because || undefined),
    because
      ? t({ en: 'Declined, with your reason.', th: 'ปฏิเสธแล้ว พร้อมเหตุผลของคุณ', zh: '已拒绝，并附上您的理由。' })
      : t({ en: 'Declined.', th: 'ปฏิเสธแล้ว', zh: '已拒绝。' }));
  const callOff = (id: string, because: string) => send(id, api.cancelHire(id, because),
    t({ en: 'Called off. They have been told why.', th: 'ยกเลิกแล้ว แจ้งลูกค้าพร้อมเหตุผลแล้ว', zh: '已取消，并已告知对方原因。' }));

  /* Nothing at all is not worth a heading: the desk stays quiet until asked. */
  const requests = inbox.data?.requests ?? [];
  if (requests.length === 0) return null;

  return (
    <View style={{ marginTop: 22 }}>
      <Label>{t({ en: 'Whole-boat requests', th: 'คำขอเหมาลำ', zh: '包船申请' })}</Label>
      <View style={{ gap: 10, marginTop: 10 }}>
        {requests.map((r) => (
          <Ask
            key={r.id} ask={r} busy={busy === r.id}
            cannotAccept={!checked
              ? t({ en: 'You can accept once the ChivarGo team has checked your boat.', th: 'รับงานได้หลังทีม ChivarGo ตรวจเรือเสร็จ', zh: 'ChivarGo 团队核实您的船后即可接受。' })
              : requests.some((o) => o.status === 'accepted' && sameSailing(o, r))
                ? t({ en: 'You already took another hire for this sailing.', th: 'รอบนี้คุณรับเหมาจากคนอื่นไปแล้ว', zh: '该班次您已接受其他包船。' })
                : null}
            onAccept={() => { void accept(r.id); }}
            onDecline={(why) => { void decline(r.id, why); }}
            onCallOff={(why) => { void callOff(r.id, why); }}
          />
        ))}
      </View>
    </View>
  );
}

function Ask({ ask, busy, cannotAccept, onAccept, onDecline, onCallOff }: {
  ask: CharterRequest;
  busy: boolean;
  /** Why yes is not possible right now, or null when it is. */
  cannotAccept: string | null;
  onAccept: () => void;
  onDecline: (because: string) => void;
  onCallOff: (because: string) => void;
}) {
  const [writing, setWriting] = React.useState(false);
  const live = !hasSailed(ask);
  const waiting = live && ask.status === 'asked';
  const hired = live && ask.status === 'accepted';
  const route = routeLine(ask);

  return (
    <View style={{
      borderRadius: 18, padding: 14, gap: 8, ...shadow.sm,
      backgroundColor: waiting ? color.goldSoft : ask.status === 'accepted' ? color.brandSoft : color.neutral100,
    }}>
      {route ? <Body size={14} colour={color.neutral900}>{route}</Body> : null}
      <Body size={14} colour={color.neutral900}>{tripLine(ask)}</Body>
      {ask.askedBy ? <Body size={13} colour={color.neutral700}>{ask.askedBy}</Body> : null}
      {ask.note ? <Body size={13} colour={color.neutral700}>{ask.note}</Body> : null}
      <Body size={13} colour={waiting ? color.neutral900 : color.neutral700}>{statusOf(ask)}</Body>
      {ask.decidedBecause ? <Body size={13} colour={color.neutral700}>{ask.decidedBecause}</Body> : null}
      {waiting && cannotAccept ? <Body size={13} colour={color.neutral900}>{cannotAccept}</Body> : null}

      {waiting && !writing ? (
        <View style={{ gap: 10, marginTop: 4 }}>
          {cannotAccept === null ? (
            <Button
              label={`Accept · ฿${ask.quotedThb}`}
              thai={`รับงาน · ${ask.quotedThb} บาท`}
              chinese={`接受 · ฿${ask.quotedThb}`}
              busy={busy}
              onPress={onAccept}
            />
          ) : null}
          <Button label="Decline" thai="ปฏิเสธ" chinese="拒绝" variant="secondary" onPress={() => setWriting(true)} />
        </View>
      ) : null}
      {hired && !writing ? (
        <Button
          label="Call off this hire" thai="ยกเลิกงานเหมานี้" chinese="取消此次包船"
          variant="secondary" onPress={() => setWriting(true)}
        />
      ) : null}

      {waiting && writing ? (
        <Reason
          label={{ en: 'Why you are declining (optional)', th: 'เหตุผลที่ปฏิเสธ (ไม่บังคับ)', zh: '拒绝的原因（可选）' }}
          send={{ label: 'Send the no', thai: 'ส่งคำปฏิเสธ', chinese: '发送拒绝' }}
          back={{ en: 'Keep it waiting', th: 'ยังไม่ตอบ', zh: '暂不答复' }}
          busy={busy} onSend={onDecline} onBack={() => setWriting(false)}
        />
      ) : null}
      {hired && writing ? (
        <Reason
          label={{ en: 'Why you are calling it off. They will read this.', th: 'เหตุผลที่ยกเลิก ลูกค้าจะเห็นข้อความนี้', zh: '取消的原因，对方会看到' }}
          send={{ label: 'Call it off', thai: 'ยืนยันยกเลิก', chinese: '确认取消' }}
          back={{ en: 'Keep the hire', th: 'ไม่ยกเลิก', zh: '保留包船' }}
          required busy={busy} onSend={onCallOff} onBack={() => setWriting(false)}
        />
      ) : null}
    </View>
  );
}

function Reason({ label, send, back, required = false, busy, onSend, onBack }: {
  label: { en: string; th: string; zh: string };
  send: { label: string; thai: string; chinese: string };
  back: { en: string; th: string; zh: string };
  required?: boolean;
  busy: boolean;
  onSend: (because: string) => void;
  onBack: () => void;
}) {
  const [because, setBecause] = React.useState('');
  const words = because.trim();
  return (
    <View style={{ gap: 8, marginTop: 4 }}>
      <Label size={11} tracking={0.08}>{t(label)}</Label>
      <TextInput
        accessibilityLabel={t(label)}
        value={because}
        onChangeText={setBecause}
        maxLength={CHARTER_NOTE_MAX}
        multiline
        style={{
          minHeight: 64, borderRadius: radius.sm, borderWidth: 1, borderColor: color.neutral300,
          backgroundColor: color.bg, paddingHorizontal: 12, paddingVertical: 10,
          fontSize: 15, color: color.neutral900, textAlignVertical: 'top',
        }}
      />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Button {...send} busy={busy} disabled={required && words === ''} onPress={() => onSend(words)} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(back)}
          onPress={onBack}
          style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 }}
        >
          <Body size={14} colour={color.neutral700}>{t(back)}</Body>
        </Pressable>
      </View>
    </View>
  );
}
