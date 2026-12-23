import React from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Copy, X } from 'lucide-react-native';
import { strings, type Voucher } from '@chivago/core';
import QRCode from 'react-native-qrcode-svg';
import { color, gutter, layout, radius } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';
import { formatDate, formatInteger } from '../i18n/format.ts';
import { Body, Heading, Label } from './Type.tsx';

/**
 * The voucher modal.
 *
 * The code is shown as text as well as a machine-readable block, because a
 * merchant with a cracked camera or a flat battery still has to be able to
 * honour it. A QR that is the ONLY path to redemption is a single point of
 * failure in a beachfront cafe.
 */
export function VoucherSheet({
  voucher,
  onClose,
  onToast,
}: {
  voucher: Voucher | null;
  onClose: () => void;
  onToast?: (msg: string) => void;
}) {
  if (!voucher) return null;
  const expires = formatDate(voucher.expiresAt, { day: 'numeric', month: 'short', year: 'numeric' });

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
            <Label size={10} tracking={0.16}>{t(strings.market.voucherShow)}</Label>
            <Heading size={22} tracking={1} style={{ marginTop: 12, textAlign: 'center' }}>{voucher.code}</Heading>

            {/*
              A REAL QR of the code. This used to be a row of bars drawn to look
              like a barcode, which a shop would try to scan and get nothing
              from. The QR holds exactly the code printed above it, so the
              counter can read it with any camera app or type it.
            */}
            <View style={{ marginVertical: 14, padding: 10, backgroundColor: '#FFFFFF', borderRadius: radius.md }}>
              <QRCode value={voucher.code} size={148} color={color.neutral800} />
            </View>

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
