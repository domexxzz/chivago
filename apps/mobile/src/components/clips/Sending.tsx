/** What covers the composer while the clip is being made and sent, and the one question that can come up. */

import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { VolumeX } from 'lucide-react-native';

import { t } from '../../i18n/locale.ts';
import { gutter } from '../../theme/index.ts';
import { Button } from '../Button.tsx';
import { Body, Heading } from '../Type.tsx';
import { Sheet } from './Sheet.tsx';

/** `part` is how much of the clip has been made, from 0 to 1. Null once it is going up, which cannot be measured. */
export function Sending({ part, onCancel }: { part: number | null; onCancel?: () => void }) {
  const percent = part === null ? null : Math.round(part * 100);
  const words = percent === null
    ? t({ en: 'Uploading…', th: 'กำลังอัปโหลด…', zh: '正在上传…' })
    : t({ en: `Making it smaller ${percent}%`, th: `กำลังย่อคลิป ${percent}%`, zh: `正在压缩 ${percent}%` });
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={words}
      aria-valuenow={percent ?? undefined}
      aria-live="polite"
      style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(4,20,28,0.88)', alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16 }]}
    >
      {percent === null ? <ActivityIndicator color="#FFFFFF" size="large" /> : null}
      <Heading size={20} colour="#FFFFFF" style={{ fontVariant: ['tabular-nums'] }}>{words}</Heading>
      {part === null ? null : (
        <View style={{ width: 240, height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.25)' }}>
          <View style={{ width: 240, height: 6, backgroundColor: '#9BE7FF', transform: [{ translateX: -240 * (1 - part) }] }} />
        </View>
      )}
      <Body size={14} colour="#CFE6EE" style={{ textAlign: 'center', maxWidth: 280 }}>
        {t({ en: 'Keep this page open until it is done.', th: 'อย่าเพิ่งปิดหน้านี้จนกว่าจะเสร็จ', zh: '完成前请勿关闭此页面。' })}
      </Body>
      {percent !== null && onCancel ? (
        <View style={{ minWidth: 150 }}><Button label="Cancel" thai="ยกเลิก" chinese="取消" variant="secondary" height={44} onPress={onCancel} /></View>
      ) : null}
    </View>
  );
}

export function QuietSheet({ onPost, onClose }: { onPost: () => void; onClose: () => void }) {
  return (
    <Sheet title={t({ en: 'The sound could not be kept', th: 'เก็บเสียงของคลิปไว้ไม่ได้', zh: '无法保留声音' })} onClose={onClose}>
      <View style={{ paddingHorizontal: gutter, paddingBottom: 26, gap: 12 }}>
        <Body size={14}>
          {t({ en: 'This browser can cut the picture but not the sound. Post it silent, or go back and use a newer browser.', th: 'เบราว์เซอร์นี้ตัดภาพได้แต่ตัดเสียงไม่ได้ จะลงแบบไม่มีเสียง หรือกลับไปใช้เบราว์เซอร์รุ่นใหม่กว่านี้ก็ได้', zh: '此浏览器可以剪辑画面，但无法处理声音。你可以无声发布，或改用更新的浏览器。' })}
        </Body>
        <Button label="Post it silent" thai="ลงแบบไม่มีเสียง" chinese="无声发布" onPress={onPost} icon={<VolumeX size={18} color="#FFFFFF" />} />
        <Button label="Go back" thai="กลับไปแก้" chinese="返回" variant="secondary" onPress={onClose} />
      </View>
    </Sheet>
  );
}
