/**
 * Who has asked for the whole boat, and the owner's answer.
 *
 * An ask is not a booking. Nothing is held while the owner thinks, so this
 * list is the only place the question lives - and the owner's tap is what
 * makes it an arrangement. That is why "Accept" says what the day costs
 * before it is pressed: a yes here is a promise to a family.
 *
 * DECLINING ASKS FOR A REASON, AND SENDS IT. A boat that says no in silence
 * leaves a traveller refreshing a screen. The owner's own words go back.
 */

import React from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { api, type CharterRequest } from '../../api/client.ts';
import { Body, Label } from '../../components/Type.tsx';
import { Button } from '../../components/Button.tsx';
import { useAsync } from '../../state/store.tsx';
import { color, radius, shadow } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';

const STATUS_WORDS: Record<CharterRequest['status'], { en: string; th: string; zh: string }> = {
  asked: { en: 'Waiting for you', th: 'รอคุณตอบ', zh: '等待您答复' },
  accepted: { en: 'You accepted', th: 'คุณรับแล้ว', zh: '您已接受' },
  declined: { en: 'You declined', th: 'คุณปฏิเสธแล้ว', zh: '您已拒绝' },
  withdrawn: { en: 'They took it back', th: 'ลูกค้าถอนคำขอ', zh: '对方已撤回' },
};

export function CharterInbox({ onToast }: { onToast: (message: string) => void }) {
  const inbox = useAsync(() => api.charterInbox(), []);
  const [busy, setBusy] = React.useState<string | null>(null);

  const decide = async (id: string, accept: boolean, because?: string) => {
    setBusy(id);
    const res = await api.decideCharterAsk(id, accept, because);
    setBusy(null);
    /*
      The server's own sentence, not the client's generic line: "the boat is
      already hired out for that sailing" is the answer, and "something went
      wrong" would not be.
    */
    if (!res.ok) { onToast(res.serverMessage ?? res.error); inbox.reload(); return; }
    onToast(accept
      ? t({ en: 'Accepted. They can see it now.', th: 'รับแล้ว ลูกค้าเห็นแล้ว', zh: '已接受，对方已看到。' })
      : t({ en: 'Declined, with your reason.', th: 'ปฏิเสธแล้ว พร้อมเหตุผลของคุณ', zh: '已拒绝，并附上您的理由。' }));
    inbox.reload();
  };

  /* Nothing at all is not worth a heading: the desk stays quiet until asked. */
  const requests = inbox.data?.requests ?? [];
  if (requests.length === 0) return null;

  return (
    <View style={{ marginTop: 22 }}>
      <Label>{t({ en: 'Whole-boat requests', th: 'คำขอเหมาลำ', zh: '包船申请' })}</Label>
      <View style={{ gap: 10, marginTop: 10 }}>
        {requests.map((r) => (
          <Ask key={r.id} ask={r} busy={busy === r.id} onDecide={decide} />
        ))}
      </View>
    </View>
  );
}

function Ask({ ask, busy, onDecide }: {
  ask: CharterRequest;
  busy: boolean;
  onDecide: (id: string, accept: boolean, because?: string) => Promise<void>;
}) {
  const [declining, setDeclining] = React.useState(false);
  const [because, setBecause] = React.useState('');
  const waiting = ask.status === 'asked';

  return (
    <View style={{
      borderRadius: 18, padding: 14, gap: 8, ...shadow.sm,
      backgroundColor: waiting ? color.goldSoft : ask.status === 'accepted' ? color.brandSoft : color.neutral100,
    }}>
      <Body size={14} colour={color.neutral900}>
        {t({
          en: `${ask.departDate} at ${ask.departTime} · ${ask.people} people · ฿${ask.quotedThb} for the boat`,
          th: `${ask.departDate} เวลา ${ask.departTime} · ${ask.people} คน · เหมาลำ ${ask.quotedThb} บาท`,
          zh: `${ask.departDate} ${ask.departTime} · ${ask.people} 人 · 包船 ฿${ask.quotedThb}`,
        })}
      </Body>
      {ask.askedBy ? <Body size={13} colour={color.neutral700}>{ask.askedBy}</Body> : null}
      {ask.note ? <Body size={13} colour={color.neutral700}>{ask.note}</Body> : null}
      <Body size={13} colour={waiting ? color.neutral900 : color.neutral700}>{t(STATUS_WORDS[ask.status])}</Body>
      {ask.decidedBecause ? <Body size={13} colour={color.neutral700}>{ask.decidedBecause}</Body> : null}

      {waiting && !declining ? (
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
          <View style={{ flex: 1 }}>
            <Button
              label={`Accept · ฿${ask.quotedThb}`}
              thai={`รับงาน · ${ask.quotedThb} บาท`}
              chinese={`接受 · ฿${ask.quotedThb}`}
              busy={busy}
              onPress={() => { void onDecide(ask.id, true); }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label="Decline" thai="ปฏิเสธ" chinese="拒绝"
              variant="secondary"
              onPress={() => setDeclining(true)}
            />
          </View>
        </View>
      ) : null}

      {waiting && declining ? (
        <View style={{ gap: 8, marginTop: 4 }}>
          <Label size={11} tracking={0.08}>
            {t({ en: 'Why, in your own words', th: 'บอกเหตุผลด้วยคำของคุณ', zh: '请用您自己的话说明原因' })}
          </Label>
          <TextInput
            accessibilityLabel={t({ en: 'Why you are declining', th: 'เหตุผลที่ปฏิเสธ', zh: '拒绝的原因' })}
            value={because}
            onChangeText={setBecause}
            multiline
            style={{
              minHeight: 64, borderRadius: radius.sm, borderWidth: 1, borderColor: color.neutral300,
              backgroundColor: color.bg, paddingHorizontal: 12, paddingVertical: 10,
              fontSize: 15, color: color.neutral900, textAlignVertical: 'top',
            }}
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button
                label="Send the no" thai="ส่งคำปฏิเสธ" chinese="发送拒绝"
                busy={busy}
                onPress={() => { void onDecide(ask.id, false, because); }}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t({ en: 'Keep it waiting', th: 'ยังไม่ตอบ', zh: '暂不答复' })}
              onPress={() => { setDeclining(false); setBecause(''); }}
              style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 }}
            >
              <Body size={14} colour={color.neutral700}>
                {t({ en: 'Keep it waiting', th: 'ยังไม่ตอบ', zh: '暂不答复' })}
              </Body>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}
