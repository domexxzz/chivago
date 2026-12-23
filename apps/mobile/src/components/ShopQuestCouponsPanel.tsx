/**
 * What quests brought a shop: coupons given and coupons the shop marked used.
 *
 * Its own card and not a tile in the 30-day panel, because these run from the
 * start and those are taps. A tap is somebody looking; a used coupon is
 * somebody who came, and a shop should never read one as the other.
 */
import React from 'react';
import { Text, View } from 'react-native';
import { Ticket } from 'lucide-react-native';
import type { ShopQuestCoupons } from '@chivago/core';
import { t } from '../i18n/locale.ts';

const ink = '#123B64';
const quiet = '#4B6478';

export function ShopQuestCouponsPanel({ lines }: { lines: ShopQuestCoupons[] }) {
  return (
    <View style={{ marginTop: 14, borderTopWidth: 1, borderTopColor: '#E1ECF0', paddingTop: 14, gap: 9 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ticket size={18} color="#0077B6" />
        <Text style={{ color: ink, fontWeight: '800', fontSize: 15 }}>{t({ en: 'Coupons from quests', th: 'คูปองจากภารกิจ', zh: '任务优惠券' })}</Text>
      </View>
      <Text style={{ color: quiet, fontSize: 12 }}>
        {t({
          en: 'People who did a quest get your reward free. Counted since the start, without your own, and never who. To stop one, hide the reward on your Edit business page.',
          th: 'คนที่ทำภารกิจผ่านจะได้ของรางวัลของร้านฟรี นับตั้งแต่เริ่มแจก ไม่นับใบที่คุณใช้เอง และไม่บอกว่าเป็นใคร ถ้าจะหยุดแจก ให้ซ่อนของรางวัลนั้นในหน้าแก้ไขร้านค้า',
          zh: '完成任务的人可免费获得您的奖励。自开始发放起统计，不含您自己使用的，也不显示是谁。如需停止，请在编辑店铺页面隐藏该奖励。',
        })}
      </Text>
      {lines.map((line) => (
        <View key={`${line.questId} ${line.rewardName}`} style={{ backgroundColor: '#F0F9FD', borderRadius: 14, padding: 12, gap: 3 }}>
          <Text style={{ color: ink, fontWeight: '700' }}>{line.rewardName}</Text>
          <Text style={{ color: quiet, fontSize: 13 }}>{t({ en: `Quest: ${line.questName.en}`, th: `ภารกิจ: ${line.questName.th}`, zh: `任务：${line.questName.en}` })}</Text>
          <Text style={{ color: ink, fontSize: 14, fontWeight: '700' }}>
            {t({
              en: `Used ${line.used} · given ${line.issued}${line.limit === null ? '' : ` of ${line.limit}`}`,
              th: `ใช้แล้ว ${line.used} ใบ · ออกไป ${line.issued}${line.limit === null ? '' : ` จาก ${line.limit}`} ใบ`,
              zh: `已使用 ${line.used} · 已发放 ${line.issued}${line.limit === null ? '' : ` / ${line.limit}`}`,
            })}
          </Text>
          {line.giving ? null : <Text style={{ color: '#B45309', fontSize: 13 }}>{t({ en: 'Not being given now', th: 'ตอนนี้ไม่ได้แจกแล้ว', zh: '目前未发放' })}</Text>}
        </View>
      ))}
    </View>
  );
}
