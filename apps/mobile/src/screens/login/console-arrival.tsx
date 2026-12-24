/**
 * Arriving at sign-in from a console page.
 *
 * The console sends anybody without a session here (`console/routes.ts`), and
 * two kinds of people follow that bounce:
 *
 *  - an operator, who signs in with their business account below and is put
 *    straight back on the console page - the handoff in `console-handoff.ts`;
 *  - a member of the team, a moderator or an admin, whose powers cost an
 *    access key and who is refused the handoff on purpose.
 *
 * Without this line the second one landed on the app's sign-in with nothing
 * to say the console was what they had asked for, and no way back to the key
 * form short of typing its address. So it names where they were going, and
 * gives the team the one tap they need.
 */

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { color } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';

export const CONSOLE_ARRIVAL_TEXT = {
  title: { en: 'Opening the business console', th: 'กำลังเข้าคอนโซลธุรกิจ', zh: '正在打开商家控制台' },
  body: {
    en: 'Sign in below with your business account and you will go straight back.',
    th: 'เข้าสู่ระบบด้วยบัญชีธุรกิจด้านล่าง แล้วระบบจะพากลับไปที่คอนโซลทันที',
    zh: '请在下方使用商家账户登录，登录后会直接返回控制台。',
  },
  staff: {
    en: 'Team member? Sign in with your access key',
    th: 'ทีมงาน? เข้าด้วย Access Key',
    zh: '团队成员？使用 Access Key 登录',
  },
} as const;

export function ConsoleArrival({ onUseKey }: { onUseKey: () => void }) {
  return (
    <View style={styles.box} accessibilityRole="summary">
      <Text style={styles.title}>{t(CONSOLE_ARRIVAL_TEXT.title)}</Text>
      <Text style={styles.body}>{t(CONSOLE_ARRIVAL_TEXT.body)}</Text>
      {/* Named by its words, like the guest button: one set of words cannot disagree with itself. */}
      <Pressable onPress={onUseKey} accessibilityRole="button" hitSlop={8}>
        <Text style={styles.link}>{t(CONSOLE_ARRIVAL_TEXT.staff)}</Text>
      </Pressable>
    </View>
  );
}

/** The invitation's note (`invite-arrival.tsx`) is the same box. */
export const styles = StyleSheet.create({
  box: {
    gap: 4,
    backgroundColor: color.brandSoft,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  title: { color: color.brandDeep, fontSize: 13.5, fontWeight: '700' },
  body: { color: color.text, fontSize: 12.5, lineHeight: 18 },
  link: { color: color.brandDeep, fontSize: 12.5, fontWeight: '700', textDecorationLine: 'underline', marginTop: 2 },
});
