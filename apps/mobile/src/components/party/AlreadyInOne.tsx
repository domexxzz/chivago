import React from 'react';
import { View } from 'react-native';
import { t } from '../../i18n/locale.ts';
import { color, gutter } from '../../theme/index.ts';
import { Body, Heading } from '../Type.tsx';

/**
 * An invitation, opened by somebody who is in a party.
 *
 * Joining moves a person out of the party they are in, so it is not done for
 * them. An owner cannot simply leave, so they are told what they can do.
 */
export function AlreadyInOne({ name, code, owner }: { name: string; code: string; owner: boolean }) {
  return (
    <View accessibilityRole="alert" style={{ marginHorizontal: gutter, marginTop: gutter, padding: 14, borderRadius: 16, backgroundColor: color.brandSoft }}>
      <Heading size={14} colour={color.brandDeep}>{t({ en: `You are already in “${name}”`, th: `คุณอยู่ในปาร์ตี้ “${name}” อยู่แล้ว`, zh: `你已经在“${name}”队伍中` })}</Heading>
      <Body size={13} colour={color.text} style={{ marginTop: 4 }}>{t({
        en: `If the invitation ${code} is for another party, ${owner ? 'press End trip under Activity first, or make somebody else the owner and leave' : 'leave this one first'}. Then press Join on this page, or tap the link again.`,
        th: `ถ้าคำเชิญ ${code} เป็นของปาร์ตี้อื่น ให้${owner ? 'กด “จบทริป” ในแท็บ “กิจกรรม” ก่อน หรือตั้งเพื่อนเป็นเจ้าของแล้วออก จากนั้น' : 'ออกจากปาร์ตี้นี้ก่อน แล้ว'}กด “เข้าร่วม” ในหน้านี้ หรือกดลิงก์เชิญอีกครั้ง`,
        zh: `如果邀请 ${code} 来自其他队伍，请先${owner ? '在“活动”中点“结束旅行”，或将其他成员设为所有者后退出' : '离开当前队伍'}，然后在本页点“加入”，或再次点开邀请链接。`,
      })}</Body>
    </View>
  );
}
