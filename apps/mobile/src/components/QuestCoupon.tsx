/**
 * A shop's reward that a quest gives: the promise before the work, and the
 * coupon after it.
 *
 * The promise says the two things that decide whether it is kept - a host has
 * to approve, and there are only so many - in the same breath as the reward.
 * Somebody who cleans a beach for a coffee that had run out was not told.
 */
import React from 'react';
import { View } from 'react-native';
import { Ticket } from 'lucide-react-native';
import type { QuestCoupon, Voucher } from '@chivago/core';
import { color, gutter, radius, shadow } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';
import { formatDate } from '../i18n/format.ts';
import { Body, Heading, Label } from './Type.tsx';
import { Button } from './Button.tsx';
import { VoucherSheet } from './VoucherSheet.tsx';

const frame = { padding: 16, borderRadius: radius.md, backgroundColor: '#FFF8E7', borderWidth: 1, borderColor: '#E9C96D' } as const;

export function QuestCouponPromise({ coupon }: { coupon: QuestCoupon }) {
  return (
    <View style={[shadow.card, frame, { marginHorizontal: gutter, marginTop: 14, flexDirection: 'row', gap: 12 }]}>
      <Ticket size={24} color={color.accent700} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Label size={10} tracking={0.12} colour={color.accent700}>{t({ en: 'Coupon from a local shop', th: 'คูปองจากร้านบนเกาะ', zh: '本地店铺优惠券' })}</Label>
        <Heading size={18} style={{ marginTop: 4 }}>{coupon.rewardName}</Heading>
        <Body size={14} colour={color.neutral700}>
          {coupon.merchant}{coupon.valueTHB === null ? '' : ` · ฿${coupon.valueTHB}`}
        </Body>
        <Body size={13} colour={color.neutral600} style={{ marginTop: 6 }}>
          {t({
            en: `Yours once the host approves your work, while coupons last. It works for ${coupon.expiresDays} days.`,
            th: `ได้เมื่อผู้รับรองอนุมัติงานของคุณ ขณะที่ยังมีคูปองเหลือ ใช้ได้ ${coupon.expiresDays} วัน`,
            zh: `主办方通过后即可获得，送完即止。有效期 ${coupon.expiresDays} 天。`,
          })}
          {coupon.left === null ? '' : ` ${t({ en: `${coupon.left} left now.`, th: `ตอนนี้เหลือ ${coupon.left} ใบ`, zh: `目前剩余 ${coupon.left} 张。` })}`}
        </Body>
      </View>
    </View>
  );
}

/** The server writes `expired` when a shop tries the code, so the date is read here too. */
const usable = (voucher: Voucher): boolean => voucher.status === 'active' && new Date(voucher.expiresAt) >= new Date();

const state = (voucher: Voucher): string => {
  if (voucher.status === 'redeemed') return t({ en: 'Used at the shop', th: 'ใช้ที่ร้านแล้ว', zh: '已在店内使用' });
  if (!usable(voucher)) return t({ en: 'No longer valid', th: 'หมดอายุแล้ว', zh: '已失效' });
  const when = formatDate(voucher.expiresAt, { day: 'numeric', month: 'short', year: 'numeric' });
  return t({ en: `Use it by ${when}`, th: `ใช้ได้ถึง ${when}`, zh: `${when} 前有效` });
};

export function QuestCouponEarned({ voucher, onToast }: { voucher: Voucher; onToast: (msg: string) => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <View style={[shadow.card, frame, { marginTop: 12 }]}>
      <Label size={10} tracking={0.12} colour={color.accent700}>{t({ en: 'You earned a coupon', th: 'คุณได้คูปองจากร้าน', zh: '您获得了优惠券' })}</Label>
      <Heading size={18} style={{ marginTop: 4 }}>{voucher.rewardName ?? voucher.merchant}</Heading>
      <Body size={14} colour={color.neutral700}>{voucher.merchant}</Body>
      <Body size={13} colour={color.neutral600} style={{ marginTop: 6 }}>{state(voucher)}</Body>
      {usable(voucher) ? (
        <Button label={t({ en: 'Show coupon', th: 'แสดงคูปองที่ร้าน', zh: '出示优惠券' })} onPress={() => setOpen(true)} height={44} style={{ marginTop: 12 }} icon={null} />
      ) : null}
      <VoucherSheet voucher={open ? voucher : null} onClose={() => setOpen(false)} onToast={onToast} />
    </View>
  );
}
