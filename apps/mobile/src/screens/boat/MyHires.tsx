/**
 * The boats this traveller asked to hire, and what each boat answered.
 *
 * It is at the top of the boat page and does not wait for the list of boats:
 * a boat that said yes and has since gone back to the team for a check is no
 * longer in that list, and the traveller is still going on Saturday.
 *
 * A YES CAN BE CALLED OFF, SO THE SCREEN SAYS WHO CALLED IT OFF. "The boat
 * said no" and "the boat had said yes and now cannot come" ask different
 * things of somebody who has already told their family what time to be ready.
 */

import React from 'react';
import { View } from 'react-native';
import type { CharterRequest } from '@chivago/core';
import { api } from '../../api/client.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { Button } from '../../components/Button.tsx';
import { color, shadow } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';
import { hasSailed, routeLine, tripLine } from './hire-words.ts';

/** What they undid themselves needs no reminder. */
const worthShowing = (r: CharterRequest): boolean =>
  r.status !== 'withdrawn' && !(r.status === 'cancelled' && r.cancelledBy === 'traveller');

const answerOf = (r: CharterRequest): string => {
  if (r.status === 'accepted') {
    return t({
      en: `The boat said yes and is keeping this sailing for you. Pay the boat ฿${r.quotedThb} yourself - ask them how in a message. ChivarGo never takes the money.`,
      th: `เรือรับงานแล้ว และกันรอบนี้ไว้ให้คุณ จ่ายให้เรือ ${r.quotedThb} บาทโดยตรง ถามวิธีจ่ายกับเรือได้ในแชท ChivarGo ไม่ได้รับเงิน`,
      zh: `船家已接受，并为您保留该班次。请直接付给船家 ฿${r.quotedThb}，付款方式可在聊天中询问。ChivarGo 不经手款项。`,
    });
  }
  if (r.status === 'declined') return t({ en: 'The boat said no.', th: 'เรือรับงานนี้ไม่ได้', zh: '船家无法接受。' });
  if (r.status === 'cancelled') {
    return t({
      en: 'The boat had said yes and has now called it off. You need another boat.',
      th: 'เรือเคยรับงานแล้ว แต่ตอนนี้ยกเลิก ต้องหาเรือลำอื่น',
      zh: '船家先前已接受，现已取消。您需要另找船只。',
    });
  }
  if (hasSailed(r)) {
    return t({ en: 'The boat never answered, and that sailing has gone.', th: 'เรือไม่ได้ตอบ และรอบนี้ออกไปแล้ว', zh: '船家未答复，该班次已开走。' });
  }
  return t({
    en: 'Asked. The boat has not answered yet - nothing is booked until they do.',
    th: 'ส่งคำขอแล้ว เรือยังไม่ตอบ ยังไม่ถือว่าจองจนกว่าเรือจะตอบรับ',
    zh: '已提交申请。船家尚未答复，答复前都不算预订。',
  });
};

export function MyHires({ hires, onChanged, onChat, onToast }: {
  hires: CharterRequest[];
  onChanged: () => void;
  onChat: (boat: { id: string; name: string }) => void;
  onToast: (message: string) => void;
}) {
  const shown = hires.filter(worthShowing);
  if (shown.length === 0) return null;
  return (
    <View style={{ marginTop: 16 }}>
      <Label>{t({ en: 'Boats you asked to hire', th: 'เหมาลำของคุณ', zh: '您的包船' })}</Label>
      <View style={{ gap: 10, marginTop: 10 }}>
        {shown.map((r) => <Hire key={r.id} hire={r} onChanged={onChanged} onChat={onChat} onToast={onToast} />)}
      </View>
    </View>
  );
}

function Hire({ hire, onChanged, onChat, onToast }: {
  hire: CharterRequest;
  onChanged: () => void;
  onChat: (boat: { id: string; name: string }) => void;
  onToast: (message: string) => void;
}) {
  const [busy, setBusy] = React.useState(false);
  /** Calling off a yes takes a second press: the boat is keeping that sailing for them. */
  const [sure, setSure] = React.useState(false);
  const live = (hire.status === 'asked' || hire.status === 'accepted') && !hasSailed(hire);
  const route = routeLine(hire);

  const undo = async () => {
    setBusy(true);
    const res = await api.withdrawCharterAsk(hire.id);
    setBusy(false);
    setSure(false);
    onToast(!res.ok ? res.error : hire.status === 'accepted'
      ? t({ en: 'Called off. The boat has been told.', th: 'ยกเลิกแล้ว แจ้งเรือให้แล้ว', zh: '已取消，并已通知船家。' })
      : t({ en: 'Taken back.', th: 'ถอนคำขอแล้ว', zh: '已撤回。' }));
    /* Either way: a refusal here means the boat answered while they were reading. */
    onChanged();
  };

  return (
    <View style={{
      borderRadius: 18, padding: 14, gap: 8, ...shadow.sm,
      backgroundColor: hire.status === 'accepted' ? color.brandSoft
        : hire.status === 'cancelled' ? color.coralSoft
          : hire.status === 'asked' ? color.goldSoft : color.neutral100,
    }}>
      <Heading size={18}>{hire.boatName}</Heading>
      {route ? <Body size={14} colour={color.neutral900}>{route}</Body> : null}
      <Body size={14} colour={color.neutral900}>{tripLine(hire)}</Body>
      <Body size={14} colour={color.neutral800}>{answerOf(hire)}</Body>
      {hire.decidedBecause ? (
        <Body size={14} colour={color.neutral800}>
          {t({ en: `They wrote: ${hire.decidedBecause}`, th: `เรือบอกว่า: ${hire.decidedBecause}`, zh: `船家说明：${hire.decidedBecause}` })}
        </Body>
      ) : null}

      {live && !hire.boatChecked ? (
        <Body size={14} colour={color.neutral900}>
          {t({
            en: 'The ChivarGo team is checking this boat again. Do not send it money until they have.',
            th: 'ทีม ChivarGo กำลังตรวจเรือลำนี้ใหม่ อย่าเพิ่งโอนเงินจนกว่าจะตรวจเสร็จ',
            zh: 'ChivarGo 团队正在重新核实这艘船，核实完成前请勿付款。',
          })}
        </Body>
      ) : null}

      {live && hire.status === 'accepted' && !sure ? (
        <Button
          label="Message the boat" thai="แชทกับเรือ" chinese="联系船家"
          onPress={() => onChat({ id: hire.boatId, name: hire.boatName })}
        />
      ) : null}
      {live && sure ? (
        <>
          <Body size={14} colour={color.neutral900}>
            {t({
              en: 'Call this off? The boat is keeping this sailing for you. If you already paid, talk to them first: ChivarGo cannot refund it.',
              th: 'ยกเลิกแน่ไหม เรือกันรอบนี้ไว้ให้คุณ ถ้าจ่ายเงินไปแล้วคุยกับเรือก่อน ChivarGo คืนเงินให้ไม่ได้',
              zh: '确定取消吗？船家正为您保留该班次。若已付款请先联系船家，ChivarGo 无法退款。',
            })}
          </Body>
          <Button label="Yes, call it off" thai="ยืนยันยกเลิก" chinese="确认取消" busy={busy} onPress={() => { void undo(); }} />
          <Button label="Keep it" thai="ไม่ยกเลิก" chinese="保留" variant="secondary" onPress={() => setSure(false)} />
        </>
      ) : null}
      {live && !sure ? (
        <Button
          {...(hire.status === 'accepted'
            ? { label: 'Call it off', thai: 'ยกเลิกเหมาลำ', chinese: '取消包船' }
            : { label: 'Take it back', thai: 'ถอนคำขอ', chinese: '撤回申请' })}
          variant="secondary" busy={busy}
          onPress={() => { if (hire.status === 'accepted') setSure(true); else void undo(); }}
        />
      ) : null}
    </View>
  );
}
