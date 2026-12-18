/** Whose sound is in a clip, when it is a clip's own sound and not a song of ours. */

import React from 'react';
import { View } from 'react-native';
import { Video } from 'lucide-react-native';

import { t } from '../../i18n/locale.ts';
import { color, gutter } from '../../theme/index.ts';
import { USE_SOUND } from '../../clips/names.ts';
import type { ClipSound } from '../../clips/studio/sound-pick.ts';
import { Button } from '../Button.tsx';
import { Body, Heading } from '../Type.tsx';
import { Sheet } from './Sheet.tsx';

export const ORIGINAL_SOUND = { en: 'Original sound', th: 'เสียงต้นฉบับ', zh: '原声' };

export function ClipSoundSheet({ sound, onUse, onClose }: {
  sound: ClipSound;
  /** Film one of their own to it. Left out where the app cannot. */
  onUse?: () => void;
  onClose: () => void;
}) {
  const { by } = sound;
  return (
    <Sheet title={t({ en: 'The sound in this Spark', th: 'เสียงใน Spark นี้', zh: '该 Spark 中的声音' })} onClose={onClose}>
      <View style={{ paddingHorizontal: gutter, paddingBottom: 10, gap: 4 }}>
        <Heading size={17}>{t(ORIGINAL_SOUND)}</Heading>
        <Body size={14} colour={color.text}>{by}</Body>
        <Body size={13} colour={color.neutral700} style={{ marginTop: 4 }}>
          {t({
            en: `What was heard as ${by} filmed it. Anybody can film a Spark of their own to it.`,
            th: `เสียงที่ได้ยินตอน ${by} ถ่าย ใครก็ใช้ถ่าย Spark ของตัวเองได้`,
            zh: `${by} 拍摄时录下的声音。任何人都可以用它拍自己的 Spark。`,
          })}
        </Body>
        <Body size={13} colour={color.neutral700}>
          {t({
            en: 'If it is your song or film, report the Spark from More.',
            th: 'ถ้าในนั้นเป็นเพลงหรือผลงานของคุณ กดรายงาน Spark นี้ได้ที่ "เพิ่มเติม"',
            zh: '如果其中是你的歌曲或影片，请在“更多”中举报该 Spark。',
          })}
        </Body>
      </View>
      {onUse ? (
        <View style={{ paddingHorizontal: gutter, paddingVertical: 8, paddingBottom: 26 }}>
          <Button label={USE_SOUND.en} thai={USE_SOUND.th} chinese={USE_SOUND.zh} onPress={onUse} icon={<Video size={18} color="#FFFFFF" />} />
        </View>
      ) : null}
    </Sheet>
  );
}
