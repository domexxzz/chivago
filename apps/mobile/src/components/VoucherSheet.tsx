import React from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Copy, X } from 'lucide-react-native';
import { strings, type Bilingual, type Voucher } from '@chivago/core';
import QRCode from 'react-native-qrcode-svg';
import { color, gutter, layout, radius } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';
import { formatDate, formatInteger } from '../i18n/format.ts';
import { Body, Heading, Label } from './Type.tsx';
import { api, type Result } from '../api/client.ts';
import { useAsync } from '../state/store.tsx';

/**
 * The voucher modal.
 *
 * The code is shown as text as well as a machine-readable block, because a
 * merchant with a cracked camera or a flat battery still has to be able to
 * honour it. A QR that is the ONLY path to redemption is a single point of
 * failure in a beachfront cafe.
 */
/*
  What a coupon says once it is no longer worth anything.

  The wallet list already names these four states in one word each. Here
  there is room for the second line the person is about to ask for - they are
  standing at a till looking at a square that has just stopped being a QR.
  `active` never reaches these tables; it is listed so a new status cannot be
  added to the type without this file failing to compile.
*/
const SPENT_LABEL: Record<Voucher['status'], Bilingual> = {
  active: { en: 'Ready to use', th: 'ใช้ได้', zh: '可使用' },
  redeemed: { en: 'Used', th: 'ใช้แล้ว', zh: '已使用' },
  expired: { en: 'Expired', th: 'หมดอายุ', zh: '已过期' },
  cancelled: { en: 'Cancelled', th: 'ยกเลิกแล้ว', zh: '已取消' },
};

const SPENT_DETAIL: Record<Voucher['status'], Bilingual> = {
  active: { en: '', th: '', zh: '' },
  redeemed: {
    en: 'The shop has taken this coupon. Nothing more to do.',
    th: 'ร้านรับคูปองนี้ไปแล้ว ไม่ต้องทำอะไรต่อ',
    zh: '商家已收下这张优惠券，无需再操作。',
  },
  expired: {
    en: 'This coupon is past its date, so the shop can no longer take it.',
    th: 'คูปองนี้เลยวันหมดอายุแล้ว ร้านรับไม่ได้',
    zh: '这张优惠券已过期，商家无法再受理。',
  },
  cancelled: {
    en: 'This coupon was cancelled. Ask the shop if you think that is wrong.',
    th: 'คูปองนี้ถูกยกเลิก หากคิดว่าไม่ถูกต้องให้สอบถามร้าน',
    zh: '这张优惠券已被取消。如有疑问请咨询商家。',
  },
};

export function VoucherSheet({
  voucher,
  onClose,
  onToast,
  onUpdated,
}: {
  voucher: Voucher | null;
  onClose: () => void;
  onToast?: (msg: string) => void;
  /**
   * The counter spent it while this was open. The list behind this sheet was
   * fetched before that happened, so it is told, or closing the sheet would
   * reveal a coupon still calling itself ready to use.
   */
  onUpdated?: (voucher: Voucher) => void;
}) {
  /*
    WAITING ON THE COUNTER.

    This sheet is held up to a camera. The shop scans it and the code is spent
    on the server - and nothing about that reaches the phone still showing the
    QR. So while an open coupon is unspent, the sheet asks for the backpack
    again, and the moment this code comes back as anything but active it stops
    asking and says so.

    `/vouchers` rather than a route of its own: a traveller carries a handful
    of coupons, and one more endpoint is one more thing to keep honest.

    Every hook is above the early return below - see fence-band.test.ts.
  */
  const code = voucher?.code ?? null;
  const unspent = voucher !== null && voucher.status === 'active';
  const none: Result<Voucher[]> = { ok: true, data: [] };
  const live = useAsync<Voucher[]>(
    () => (unspent ? api.vouchers() : Promise.resolve(none)),
    [code, unspent],
    /*
      A coupon that was already spent when it was opened has nothing to wait
      for, so it says the answer is in and no clock is ever started for it.
    */
    { arrived: (list) => !unspent || (list ?? []).some((v) => v.code === code && v.status !== 'active') },
  );
  const fresh = code === null ? null : (live.data ?? []).find((v) => v.code === code) ?? null;
  const shown = fresh ?? voucher;
  const spent = shown !== null && shown.status !== 'active';

  const told = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!spent || fresh === null || told.current === fresh.code) return;
    told.current = fresh.code;
    onUpdated?.(fresh);
  }, [spent, fresh, onUpdated]);

  if (!voucher || !shown) return null;
  const expires = formatDate(shown.expiresAt, { day: 'numeric', month: 'short', year: 'numeric' });

  const copyCode = () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(voucher.code);
      }
    } catch {}
    onToast?.(t(strings.market.copied));
  };

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(32,30,29,0.45)', justifyContent: 'flex-end' }}>
        <View style={{ backgroundColor: color.bg, padding: gutter, paddingBottom: 32 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Heading size={22}>{t(strings.market.voucherTitle)}</Heading>
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t(strings.common.close)} hitSlop={12}>
              <X size={20} color={color.text} strokeWidth={2} />
            </Pressable>
          </View>

          <View
            style={{
              borderWidth: layout.ruleHair,
              borderColor: color.neutral300,
              borderRadius: radius.md,
              backgroundColor: color.surface,
              padding: 20,
              marginTop: 18,
              alignItems: 'center',
            }}
          >
            <Label size={10} tracking={0.16}>
              {spent ? t(SPENT_LABEL[shown.status]) : t(strings.market.voucherShow)}
            </Label>
            <Heading size={22} tracking={1} style={{ marginTop: 12, textAlign: 'center' }}>{shown.code}</Heading>

            {/*
              A REAL QR of the code, and only while the code is worth something.
              It used to be a row of bars drawn to look like a barcode, which a
              shop would try to scan and get nothing from. The QR holds exactly
              the code printed above it, so the counter can read it with any
              camera app or type it.

              Once the counter has taken it, the QR goes. A spent coupon that
              still shows a scannable square is an invitation to hold it up a
              second time and be turned away at the till.
            */}
            {spent ? (
              <View style={{ marginVertical: 14, paddingVertical: 22, paddingHorizontal: 18, backgroundColor: color.neutral200, borderRadius: radius.md, alignItems: 'center' }}>
                <Heading size={20} colour={color.neutral700}>{t(SPENT_LABEL[shown.status])}</Heading>
                <Body size={13} colour={color.neutral600} style={{ marginTop: 6, textAlign: 'center' }}>
                  {t(SPENT_DETAIL[shown.status])}
                </Body>
              </View>
            ) : (
              <View style={{ marginVertical: 14, padding: 10, backgroundColor: '#FFFFFF', borderRadius: radius.md }}>
                <QRCode value={shown.code} size={148} color={color.neutral800} />
              </View>
            )}

            {voucher.rewardName ? <Heading size={18} style={{ marginTop: 4, textAlign: 'center' }}>{voucher.rewardName}</Heading> : null}
            <Label size={11} tracking={0} style={{ textTransform: 'none', marginTop: 4 }}>
              {voucher.merchant}
            </Label>
            <Label size={10} tracking={0.12} style={{ marginTop: 6 }}>
              {t(strings.market.voucherExpires(expires))}
            </Label>

            {/* Copy button */}
            <Pressable
              onPress={copyCode}
              accessibilityRole="button"
              accessibilityLabel={t({ en: 'Copy code', th: 'คัดลอกรหัส', zh: '复制兑换码' })}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                marginTop: 14,
                paddingVertical: 6,
                paddingHorizontal: 14,
                borderRadius: radius.lg,
                backgroundColor: color.neutral200,
              }}
            >
              <Copy size={13} color={color.text} strokeWidth={2} />
              <Label size={11} tracking={0.06} colour={color.text}>
                {t(strings.market.copyCode)}
              </Label>
            </Pressable>
          </View>

          <Body size={13} colour={color.neutral600} style={{ marginTop: 12, textAlign: 'center' }}>
            {t(strings.market.codeInstructions)}
          </Body>

          <Body size={13} colour={color.neutral700} style={{ marginTop: 8, textAlign: 'center' }}>
            {voucher.sourceKind === 'quest'
              ? t({
                en: 'You earned this with a quest. It cost no points.',
                th: 'คุณได้คูปองนี้จากการทำภารกิจ ไม่ได้ใช้แต้ม',
                zh: '这是完成任务获得的，未使用积分。',
              })
              : t({
                en: `${formatInteger(voucher.costPoints)} points settled to the merchant.`,
                th: `โอน ${formatInteger(voucher.costPoints)} แต้มให้ร้านแล้ว`,
                zh: `已向商家结算 ${formatInteger(voucher.costPoints)} 积分。`,
              })}
          </Body>
        </View>
      </View>
    </Modal>
  );
}
