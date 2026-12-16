/** The other two pages of the camera: things to make, and the one that is not open yet. */

import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { ChevronRight, LayoutPanelLeft, Lightbulb, Radio, ScrollText, SquarePlay, Type } from 'lucide-react-native';

import { ROWS } from '../../../clips/studio/frame.ts';
import { t } from '../../../i18n/locale.ts';
import { gutter } from '../../../theme/index.ts';
import { Body, Heading } from '../../Type.tsx';
import { Pill, type Icon } from './parts.tsx';

const PAGE = { flexGrow: 1, width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: gutter, paddingTop: ROWS.top + 18, paddingBottom: 28 } as const;

export function CreatePanel({
  able, onIdeas, onCard, onCollage, onScript, onWatch,
}: {
  /** This page can film and draw. Where it cannot, only what needs neither is offered. */
  able: boolean;
  onIdeas: () => void; onCard: () => void; onCollage: () => void; onScript: () => void; onWatch: () => void }) {
  return (
    <ScrollView contentContainerStyle={PAGE}>
      <Heading size={26} colour="#FFFFFF">{t({ en: 'What did you see today?', th: 'วันนี้เจออะไรมา', zh: '今天看到了什么？' })}</Heading>
      <Body size={14} colour="#C9D3D7" style={{ marginTop: 4, marginBottom: 18 }}>{t({ en: 'Start from one of these.', th: 'เริ่มจากอันไหนก็ได้', zh: '任选一个开始。' })}</Body>
      <Way Icon={Lightbulb} tint="#FFD54A" label={t({ en: 'Filming briefs', th: 'โจทย์ถ่ายคลิป', zh: '拍摄主题' })} note={t({ en: 'What to film on the island, shot by shot', th: 'ถ่ายอะไรดีบนเกาะ บอกทีละช็อต', zh: '岛上拍什么，逐镜头说明' })} onPress={onIdeas} />
      {able ? (
        <>
          <Way Icon={Type} tint="#9BE7FF" label={t({ en: 'A card of words', th: 'การ์ดข้อความ', zh: '文字卡片' })} note={t({ en: 'Seven papers to write on', th: 'พิมพ์ลงบนพื้นสี มีให้เลือก 7 แบบ', zh: '七种背景可选' })} onPress={onCard} />
          <Way Icon={LayoutPanelLeft} tint="#FFB4A6" label={t({ en: 'Several shots in one photo', th: 'รวมหลายภาพในรูปเดียว', zh: '多张拼成一张' })} note={t({ en: 'Two, three or four', th: 'สอง สาม หรือสี่ช่อง', zh: '两格、三格或四格' })} onPress={onCollage} />
          <Way Icon={ScrollText} tint="#B9E8A8" label={t({ en: 'Read from a script', th: 'พูดตามบท', zh: '照稿朗读' })} note={t({ en: 'The words go up the screen while you film', th: 'ตัวหนังสือเลื่อนขึ้นหน้ากล้องตอนถ่าย', zh: '拍摄时文字在屏幕上滚动' })} onPress={onScript} />
        </>
      ) : null}
      <Way Icon={SquarePlay} tint="#E2D4FF" label={t({ en: 'Watch what others posted', th: 'ดู Sparks ที่คนอื่นลง', zh: '看看其他人的作品' })} onPress={onWatch} />
    </ScrollView>
  );
}

function Way({ Icon: Mark, tint, label, note, onPress }: { Icon: Icon; tint: string; label: string; note?: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 16, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.14)', opacity: pressed ? 0.6 : 1 })}
    >
      <Mark size={26} color={tint} strokeWidth={1.9} />
      <View style={{ flex: 1, minWidth: 0, paddingVertical: 10 }}>
        <Heading size={16} colour="#FFFFFF">{label}</Heading>
        {note ? <Body size={13} colour="#B7C2C7">{note}</Body> : null}
      </View>
      <ChevronRight size={20} color="#8C979C" />
    </Pressable>
  );
}

/** There is nothing behind this one, and it says so. Sending live video needs a paid service that has not been set up. */
export function LivePanel({ onCamera }: { onCamera: () => void }) {
  return (
    <ScrollView contentContainerStyle={{ ...PAGE, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
      <Radio size={44} color="#8C979C" strokeWidth={1.6} />
      <Heading size={22} colour="#FFFFFF" style={{ textAlign: 'center' }}>{t({ en: 'Live is not open yet', th: 'ถ่ายทอดสดยังไม่เปิดให้ใช้', zh: '直播尚未开放' })}</Heading>
      <Body size={14} colour="#C9D3D7" style={{ textAlign: 'center', maxWidth: 290 }}>{t({ en: 'ChivarGo cannot send live video yet. For now, film up to a minute and post it as a clip.', th: 'ChivarGo ยังส่งภาพสดไม่ได้ ตอนนี้ถ่ายเป็นคลิปไม่เกิน 1 นาทีแล้วลงได้เลย', zh: 'ChivarGo 暂不支持直播。目前可拍摄不超过一分钟的短片并发布。' })}</Body>
      <Pill solid label={t({ en: 'Film a clip', th: 'ไปถ่ายคลิป', zh: '去拍短片' })} onPress={onCamera} />
    </ScrollView>
  );
}
