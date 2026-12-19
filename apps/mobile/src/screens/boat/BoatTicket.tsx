/**
 * A seat on a boat that registered itself in ChivarGo: how the traveller
 * says they will pay, and the ticket they show at the pier.
 *
 * THE APP TAKES NO MONEY. The PromptPay code drawn here is the boat's own
 * number, checked by the team, with the fare already in it: the money goes
 * from the traveller's bank app straight to the boat. What this app adds is
 * the ticket - a short code and its QR - that the seller scans or types to
 * say "paid". Until they do, the card says the booking is waiting for them.
 */

import React from 'react';
import { Pressable, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { BadgeCheck, Banknote, QrCode } from 'lucide-react-native';
import { promptPayPayload, ticketQrText, type BoatPay, type SeatHold } from '@chivago/core';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { color, shadow } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';

const PAY_WORDS: Record<BoatPay, { en: string; th: string; zh: string }> = {
  cash: { en: 'Cash at the pier', th: 'เงินสดที่ท่าเรือ', zh: '码头付现金' },
  promptpay: { en: 'PromptPay to the boat', th: 'โอนพร้อมเพย์ให้เรือ', zh: 'PromptPay 付给船家' },
};

/** Two chips: how this traveller will pay. Shown only when the boat takes both. */
export function PayChoice({ pays, value, onChange }: {
  pays: readonly BoatPay[]; value: BoatPay; onChange: (pay: BoatPay) => void;
}) {
  if (pays.length < 2) return null;
  return (
    <View style={{ marginTop: 14 }}>
      <Label size={11} tracking={0.08} colour={color.neutral700}>
        {t({ en: 'How you will pay', th: 'จ่ายด้วยวิธีไหน', zh: '付款方式' })}
      </Label>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        {pays.map((pay) => {
          const on = pay === value;
          return (
            <Pressable
              key={pay}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t(PAY_WORDS[pay])}
              onPress={() => onChange(pay)}
              style={{
                minHeight: 44, borderRadius: 22, paddingHorizontal: 14, flexDirection: 'row',
                alignItems: 'center', gap: 6,
                backgroundColor: on ? color.brandSoft : color.bg,
                borderWidth: 1, borderColor: on ? color.brand : color.neutral300,
              }}
            >
              {pay === 'cash'
                ? <Banknote size={16} color={on ? color.brandDeep : color.neutral700} strokeWidth={2} />
                : <QrCode size={16} color={on ? color.brandDeep : color.neutral700} strokeWidth={2} />}
              <Body size={14} colour={on ? color.brandDeep : color.neutral800}>{t(PAY_WORDS[pay])}</Body>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** The ticket, for an open booking on a registered boat. */
export function BoatTicket({ held }: { held: SeatHold }) {
  if (!held.ticket || held.status !== 'open') return null;
  const amount = held.amountThb ?? 0;
  const boatName = held.boat?.name ?? '';
  const promptPay = held.pay === 'promptpay' ? held.boat?.promptPay ?? null : null;
  const confirmed = held.confirmedAt !== null;

  return (
    <View style={{ marginTop: 12, gap: 12 }}>
      {confirmed ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: color.brandSoft, borderRadius: 16, padding: 12 }}>
          <BadgeCheck size={20} color={color.brandDeep} strokeWidth={2.2} />
          <Body size={14} colour={color.brandDeep} style={{ flex: 1 }}>
            {t({
              en: `${boatName} has confirmed your seats. Show this ticket when you board.`,
              th: `${boatName} ยืนยันที่นั่งของคุณแล้ว แสดงตั๋วนี้ตอนขึ้นเรือ`,
              zh: `${boatName} 已确认您的座位。登船时请出示此票。`,
            })}
          </Body>
        </View>
      ) : null}

      {!confirmed && promptPay ? (
        <View style={{ alignItems: 'center', backgroundColor: color.surface, borderRadius: 20, padding: 16, ...shadow.sm }}>
          <Label>{t({ en: 'Scan to pay the boat', th: 'สแกนจ่ายให้เรือ', zh: '扫码付给船家' })}</Label>
          <View style={{ marginTop: 10, padding: 10, backgroundColor: '#fff', borderRadius: 12 }}>
            <QRCode value={promptPayPayload(promptPay, amount)} size={170} color={color.neutral900} />
          </View>
          <Heading size={22} style={{ marginTop: 10 }}>{`฿${amount.toLocaleString('en-US')}`}</Heading>
          <Body size={13} colour={color.neutral700} style={{ marginTop: 6, textAlign: 'center' }}>
            {t({
              en: `PromptPay goes straight to ${boatName}. ChivarGo does not receive the money. Keep the slip and show it with your ticket.`,
              th: `เงินเข้าพร้อมเพย์ของ ${boatName} โดยตรง ChivarGo ไม่ได้รับเงิน เก็บสลิปไว้แสดงพร้อมตั๋ว`,
              zh: `款项直接转入 ${boatName} 的 PromptPay，ChivarGo 不收款。请保留转账凭证，与船票一起出示。`,
            })}
          </Body>
        </View>
      ) : null}

      {!confirmed && held.pay === 'promptpay' && !promptPay ? (
        <Body size={13} colour={color.neutral700}>
          {t({
            en: 'The boat is changing its PromptPay number, so it is not shown until the ChivarGo team checks it. Pay cash at the pier instead.',
            th: 'เรือกำลังเปลี่ยนเลขพร้อมเพย์ จึงยังไม่แสดงจนกว่าทีม ChivarGo จะตรวจ จ่ายเงินสดที่ท่าเรือแทนได้',
            zh: '船家正在更换 PromptPay 号码，ChivarGo 团队核实前不会显示。请改为在码头付现金。',
          })}
        </Body>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: color.bg, borderRadius: 20, padding: 14, borderWidth: 1, borderColor: color.neutral200 }}>
        <View style={{ padding: 6, backgroundColor: '#fff', borderRadius: 10 }}>
          <QRCode value={ticketQrText(held.ticket)} size={92} color={color.neutral900} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Label size={11} tracking={0.08} colour={color.neutral700}>
            {t({ en: 'Your ticket', th: 'ตั๋วของคุณ', zh: '您的船票' })}
          </Label>
          <Heading size={26} tracking={3} style={{ marginTop: 2 }}>{held.ticket}</Heading>
          <Body size={13} colour={color.neutral700} style={{ marginTop: 4 }}>
            {confirmed
              ? t({ en: `${held.seats} seats · paid`, th: `${held.seats} ที่นั่ง · จ่ายแล้ว`, zh: `${held.seats} 个座位 · 已付款` })
              : held.pay === 'cash'
                ? t({
                  en: `${held.seats} seats · pay ฿${amount} cash at the pier, then the seller scans this.`,
                  th: `${held.seats} ที่นั่ง · จ่ายเงินสด ${amount} บาทที่ท่าเรือ แล้วคนขายตั๋วจะสแกนตั๋วนี้`,
                  zh: `${held.seats} 个座位 · 在码头付现金 ฿${amount}，售票员扫描此票。`,
                })
                : t({
                  en: `${held.seats} seats · waiting for the seller to confirm.`,
                  th: `${held.seats} ที่นั่ง · รอคนขายตั๋วยืนยัน`,
                  zh: `${held.seats} 个座位 · 等待售票员确认。`,
                })}
          </Body>
        </View>
      </View>
    </View>
  );
}
