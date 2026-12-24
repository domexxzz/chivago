/**
 * Arriving at sign-in from an invitation to a party.
 *
 * They tapped a link that said "join my party" and got a sign-in page. This
 * says that the invitation was understood and what signing in is for. It sits
 * above "Continue as a guest", because a visitor cannot join one and that is
 * the first button on the page.
 */

import React from 'react';
import { Text, View } from 'react-native';

import { t } from '../../i18n/locale.ts';
import { styles } from './console-arrival.tsx';

export function InviteArrival({ code }: { code: string }) {
  return (
    <View style={styles.box} accessibilityRole="summary">
      <Text style={styles.title}>
        {t({ en: 'A friend invited you to a party', th: 'เพื่อนชวนคุณเข้าปาร์ตี้', zh: '朋友邀请你加入队伍' })}
      </Text>
      <Text style={styles.body}>
        {t({
          en: `Sign in or create an account first. The party page then opens with the code ${code} filled in.`,
          th: `เข้าสู่ระบบหรือสมัครสมาชิกก่อน แล้วหน้าปาร์ตี้จะเปิดขึ้นพร้อมรหัส ${code} ให้เลย`,
          zh: `请先登录或注册，随后会打开队伍页面并填好代码 ${code}。`,
        })}
      </Text>
    </View>
  );
}
