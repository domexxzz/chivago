/** Whose song is in a clip. The licence asks for this much: the song, who made it, its terms, and where to find both. */

import React from 'react';
import { Linking, View } from 'react-native';
import { FileText, Music2, Video } from 'lucide-react-native';
import { SONG_LICENCE, type Song } from '@chivago/core';

import { t } from '../../i18n/locale.ts';
import { color, gutter } from '../../theme/index.ts';
import { USE_SOUND } from '../../clips/names.ts';
import { Button } from '../Button.tsx';
import { Body, Heading } from '../Type.tsx';
import { Sheet } from './Sheet.tsx';
import { SheetRow } from './SheetRow.tsx';

export function SongSheet({ song, onUse, onToast, onClose }: {
  song: Song;
  /** Film one of their own to it. Left out where the app cannot. */
  onUse?: () => void;
  onToast: (message: string) => void; onClose: () => void;
}) {
  const go = (url: string) => {
    Linking.openURL(url).catch(() => { onClose(); onToast(t({ en: 'That page did not open.', th: 'เปิดหน้านั้นไม่ได้', zh: '无法打开该页面。' })); });
  };
  return (
    <Sheet title={t({ en: 'The song in this clip', th: 'เพลงในคลิปนี้', zh: '短片中的歌曲' })} onClose={onClose}>
      <View style={{ paddingHorizontal: gutter, paddingBottom: 10, gap: 4 }}>
        <Heading size={17}>{song.title}</Heading>
        <Body size={14} colour={color.text}>{song.artist}</Body>
        <Body size={13} colour={color.neutral700} style={{ marginTop: 4 }}>
          {t({
            en: `Used under ${SONG_LICENCE.short}, cut to fit a clip.`,
            th: `ใช้ตามสัญญาอนุญาต ${SONG_LICENCE.short} ตัดให้พอดีกับคลิป`,
            zh: `依据 ${SONG_LICENCE.short} 许可使用，已剪短以适合短片。`,
          })}
        </Body>
      </View>
      {onUse ? (
        <View style={{ paddingHorizontal: gutter, paddingVertical: 8 }}>
          <Button label={USE_SOUND.en} thai={USE_SOUND.th} chinese={USE_SOUND.zh} onPress={onUse} icon={<Video size={18} color="#FFFFFF" />} />
        </View>
      ) : null}
      <View style={{ paddingBottom: 26 }}>
        <SheetRow Icon={Music2} onPress={() => go(song.page)} label={t({ en: `The whole song on ${song.site}`, th: `ฟังเพลงเต็มที่ ${song.site}`, zh: `在 ${song.site} 收听完整歌曲` })} />
        <SheetRow Icon={FileText} onPress={() => go(SONG_LICENCE.url)} label={t({ en: 'Read the licence', th: 'อ่านสัญญาอนุญาต', zh: '阅读许可协议' })} />
      </View>
    </Sheet>
  );
}
