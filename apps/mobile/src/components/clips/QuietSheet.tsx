/** The one question that can come up on a clip's way up: whether to post it without its sound. */

import React from 'react';
import { View } from 'react-native';
import { VolumeX } from 'lucide-react-native';

import { t } from '../../i18n/locale.ts';
import { gutter } from '../../theme/index.ts';
import { Button } from '../Button.tsx';
import { Body } from '../Type.tsx';
import { Sheet } from './Sheet.tsx';

/** Closing it is not an answer: the clip waits in the corner until one of the two buttons is pressed. */
export function QuietSheet({ onPost, onDrop, onClose }: { onPost: () => void; onDrop: () => void; onClose: () => void }) {
  return (
    <Sheet title={t({ en: 'The sound could not be kept', th: 'เก็บเสียงของคลิปไว้ไม่ได้', zh: '无法保留声音' })} onClose={onClose}>
      <View style={{ paddingHorizontal: gutter, paddingBottom: 26, gap: 12 }}>
        <Body size={14}>
          {t({ en: 'This browser can cut the picture but not the sound. Post it silent, or leave it and use a newer browser.', th: 'เบราว์เซอร์นี้ตัดภาพได้แต่ตัดเสียงไม่ได้ จะลงแบบไม่มีเสียง หรือไม่ลงแล้วไปใช้เบราว์เซอร์รุ่นใหม่กว่านี้ก็ได้', zh: '此浏览器可以剪辑画面，但无法处理声音。你可以无声发布，或不发布并改用更新的浏览器。' })}
        </Body>
        <Button label="Post it silent" thai="ลงแบบไม่มีเสียง" chinese="无声发布" onPress={onPost} icon={<VolumeX size={18} color="#FFFFFF" />} />
        <Button label="Don't post" thai="ไม่ลงแล้ว" chinese="不发布" variant="secondary" onPress={onDrop} />
      </View>
    </Sheet>
  );
}
