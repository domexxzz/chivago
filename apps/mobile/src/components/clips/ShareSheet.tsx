/**
 * Sending a clip somewhere else: to another app as a file, or anywhere as a link.
 *
 * WHAT A FILE CAN REACH IS THE OTHER APP'S CHOICE. The phone's sheet hands it
 * over, and Instagram on an iPhone then offers a post or a chat and no story
 * (seen on 17 December). So this panel promises an app and not a story, and
 * says the way round. The one way into a story from here is ToInstagram.
 */

import React from 'react';
import { Image, Linking, Platform, ScrollView, View } from 'react-native';
import { Download, Facebook, Instagram, Link2, Music2, Share2 } from 'lucide-react-native';
import { songCredit, songOf } from '@chivago/core';

import { api, type CommunityPost, type MusicExport } from '../../api/client.ts';
import { copyClipLink, copyWords, facebookLink, hasAddress, shareClip } from '../../clips/share.ts';
import { canMakeStory, saveStory, shareStory, storyWay, type Story } from '../../clips/story.ts';
import { useStory } from '../../clips/use-story.ts';
import { t } from '../../i18n/locale.ts';
import { color, gutter } from '../../theme/index.ts';
import { Button } from '../Button.tsx';
import { Body, Heading } from '../Type.tsx';
import { CoverPicture } from './CoverPicture.tsx';
import { Sheet } from './Sheet.tsx';
import { SheetRow } from './SheetRow.tsx';
import { ToInstagram } from './ToInstagram.tsx';

interface Sharing {
  clip: CommunityPost;
  /** It went up a moment ago and nobody has pressed Share, so the panel says why it is here. */
  justPosted?: boolean;
  /** The clip's own file, when it is still in hand from posting it. */
  file?: Blob | null;
  /** It left the app, so it is counted. */
  onShared: () => void;
  onToast: (message: string) => void;
  onClose: () => void;
}

export function ShareSheet({ clip, justPosted = false, file = null, onShared, onToast, onClose }: Sharing) {
  const finish = () => { onShared(); onClose(); };
  // Closed before anything is said: a toast is drawn on the page, under this panel.
  const sayAndClose = (message: string) => { onClose(); onToast(message); };
  const sayCopied = () => { onShared(); sayAndClose(t({ en: 'Link copied.', th: 'คัดลอกลิงก์แล้ว', zh: '链接已复制。' })); };
  const copy = async () => {
    if (await copyClipLink(clip) === 'copied') sayCopied();
    else sayAndClose(t({ en: 'The link could not be copied.', th: 'คัดลอกลิงก์ไม่สำเร็จ', zh: '链接复制失败。' }));
  };
  const send = async () => {
    const how = await shareClip(clip);
    if (how === 'sent') finish();
    if (how === 'copied') sayCopied();
  };
  const sayWhereNext = () => sayAndClose(t({ en: 'The file is downloading. Add it to your story in Instagram or Facebook.', th: 'กำลังดาวน์โหลดไฟล์ เสร็จแล้วเปิด Instagram หรือ Facebook เพื่อลงสตอรี่', zh: '文件正在下载，完成后在 Instagram 或 Facebook 中添加到快拍。' }));
  // Theirs goes out as a picture card with no sound. Only a person's own film takes the song with it.
  const song = clip.mine ? songOf(clip.sound) : null;
  // And a track of Epidemic Sound's with it, which Epidemic Sound counts as used. A link takes nothing with it.
  const carriesMusic = clip.mine && clip.music !== null && clip.media?.kind === 'video';
  const musicLeft = (platform: MusicExport) => {
    if (!carriesMusic) return;
    void api.reportMusicExport(clip.id, platform).then((answer) => {
      if (!answer.ok) console.warn('[chivago] share: the music was not reported', answer.code);
    });
  };
  const copyCredit = async () => {
    if (song && await copyWords(songCredit(song)) === 'copied') sayAndClose(t({ en: 'Song credit copied. Paste it in your caption.', th: 'คัดลอกเครดิตเพลงแล้ว เอาไปแปะในแคปชันได้เลย', zh: '歌曲署名已复制，可粘贴到文案中。' }));
    else sayAndClose(t({ en: 'The credit could not be copied.', th: 'คัดลอกเครดิตไม่สำเร็จ', zh: '署名复制失败。' }));
  };
  const toFacebook = () => {
    Linking.openURL(facebookLink(clip.id)).then(finish, () => sayAndClose(t({ en: 'Facebook did not open.', th: 'เปิด Facebook ไม่ได้', zh: '无法打开 Facebook。' })));
  };
  return (
    <Sheet title={t(justPosted ? { en: 'Posted. Share it too?', th: 'ลงแล้ว แชร์ต่อเลยไหม', zh: '已发布，要分享吗？' } : { en: 'Share', th: 'แชร์', zh: '分享' })} onClose={onClose}>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 22 }}>
        <ToInstagram clip={clip} onSent={() => { musicLeft('INSTAGRAM'); onShared(); }} />
        {canMakeStory() ? <ToStory clip={clip} file={file} onSent={finish} onSaved={sayWhereNext} onFileOut={musicLeft} /> : null}
        {song ? (
          <View style={{ borderTopWidth: canMakeStory() ? 1 : 0, borderTopColor: color.neutral200, paddingVertical: 6 }}>
            <SheetRow
              Icon={Music2} label={t({ en: 'Copy the song credit', th: 'คัดลอกเครดิตเพลง', zh: '复制歌曲署名' })} onPress={() => { void copyCredit(); }}
              note={song.licence.mustName
                ? t({ en: `${song.title} is free to use as long as ${song.artist} is named wherever you post it.`, th: `${song.title} ใช้ฟรีได้ ขอแค่ใส่เครดิต ${song.artist} ทุกที่ที่เอาไปลง`, zh: `${song.title} 可免费使用，发布到其他平台时请注明作者 ${song.artist}。` })
                : t({ en: `${song.title} is free to use anywhere. The credit says where the recording came from, if somebody asks.`, th: `${song.title} ใช้ฟรีได้ทุกที่ เครดิตมีไว้บอกที่มาของเพลง เผื่อมีคนถาม`, zh: `${song.title} 可在任何地方免费使用。如有人询问，署名可说明录音来源。` })}
            />
          </View>
        ) : null}
        {hasAddress(clip) ? (
          <View style={{ borderTopWidth: canMakeStory() ? 1 : 0, borderTopColor: color.neutral200, paddingTop: 6 }}>
            <SheetRow Icon={Facebook} label={t({ en: 'Post the link on Facebook', th: 'โพสต์ลิงก์ลง Facebook', zh: '将链接发布到 Facebook' })} onPress={toFacebook} />
            <SheetRow
              Icon={Link2} label={t({ en: 'Copy link', th: 'คัดลอกลิงก์', zh: '复制链接' })} onPress={() => { void copy(); }}
              note={t({ en: 'Paste it into your story as a link sticker.', th: 'เอาไปแปะในสตอรี่เป็นสติกเกอร์ลิงก์ได้', zh: '可在快拍中粘贴为链接贴纸。' })}
            />
            {hasSheet() ? <SheetRow Icon={Share2} label={t({ en: 'Send the link in another app', th: 'ส่งลิงก์ไปแอปอื่น', zh: '用其他应用发送链接' })} onPress={() => { void send(); }} /> : null}
          </View>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

const hasSheet = () => Platform.OS !== 'web' || typeof navigator.share === 'function';

/** What is in the file, said before it is sent: it is not always the clip itself. */
const WHAT = {
  clip: { en: 'Your whole clip, with its sound.', th: 'ส่งคลิปของคุณทั้งคลิป พร้อมเสียง', zh: '发送你的完整短片，包含声音。' },
  photo: { en: 'Your photo.', th: 'ส่งรูปของคุณ', zh: '发送你的照片。' },
  card: { en: 'A picture card with their name and where to watch.', th: 'ส่งเป็นการ์ดรูป มีชื่อเจ้าของคลิปและที่ดูคลิปเต็ม', zh: '以图片卡片发送，附作者名字与观看地址。' },
} as const;

const SEND = {
  clip: { en: 'Share the clip', th: 'แชร์คลิป', zh: '分享短片' },
  photo: { en: 'Share the photo', th: 'แชร์รูป', zh: '分享照片' },
  card: { en: 'Share the card', th: 'แชร์การ์ด', zh: '分享卡片' },
} as const;

/** The way into a story when the app that was picked does not offer one. The names are the iPhone's own. */
const NO_STORY = {
  clip: { en: 'If the app you pick has no Story option, choose Save Video in the same list, then add it to your story inside that app.', th: 'ถ้าแอปที่เลือกไม่มีสตอรี่ให้กด ให้เลือกบันทึกวิดีโอในรายการเดียวกัน แล้วไปเพิ่มลงสตอรี่ในแอปนั้น', zh: '如果所选应用没有快拍选项，请在同一列表中选择存储视频，再到该应用中添加到快拍。' },
  photo: { en: 'If the app you pick has no Story option, choose Save Image in the same list, then add it to your story inside that app.', th: 'ถ้าแอปที่เลือกไม่มีสตอรี่ให้กด ให้เลือกบันทึกภาพในรายการเดียวกัน แล้วไปเพิ่มลงสตอรี่ในแอปนั้น', zh: '如果所选应用没有快拍选项，请在同一列表中选择存储图像，再到该应用中添加到快拍。' },
} as const;

function ToStory({ clip, file, onSent, onSaved, onFileOut }: {
  clip: CommunityPost; file: Blob | null; onSent: () => void; onSaved: () => void;
  /** Their own clip left the app: handed to another app, or saved to the phone. */
  onFileOut: (to: 'OTHER' | 'LOCAL') => void;
}) {
  const { story, picture, failed, retry } = useStory(clip, file);
  const [refused, setRefused] = React.useState(false);
  const way = story && !refused ? storyWay(story.file) : 'save';

  // Asking for a second sheet while the first is opening is an error, and would read as a refusal.
  const asking = React.useRef(false);

  // Nothing is awaited before the sheet is asked for. See clips/story.ts.
  const share = ({ file, what }: Story) => {
    if (asking.current) return;
    asking.current = true;
    void shareStory(file).then((how) => {
      asking.current = false;
      if (how === 'sent' && what === 'clip') onFileOut('OTHER');
      if (how === 'sent') onSent();
      if (how === 'failed') setRefused(true);
    });
  };
  const what = story?.what ?? (clip.mine ? (clip.media?.kind === 'image' ? 'photo' : 'clip') : 'card');
  const label = SEND[what];
  return (
    <View style={{ paddingHorizontal: gutter, paddingTop: 4, paddingBottom: 18, gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
        <View style={{ width: 84, height: 149, borderRadius: 14, overflow: 'hidden', backgroundColor: '#0B4152' }}>
          {picture
            ? <Image accessible={false} source={{ uri: picture }} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
            : clip.media ? <CoverPicture clip={clip} /> : null}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Instagram size={22} color="#C13584" />
            <Facebook size={22} color="#1877F2" />
          </View>
          <Heading size={17}>{t({ en: 'Instagram, Facebook and other apps', th: 'Instagram, Facebook และแอปอื่น', zh: 'Instagram、Facebook 和其他应用' })}</Heading>
          <Body size={13} colour={color.neutral700}>{t(WHAT[what])}</Body>
        </View>
      </View>
      {failed ? (
        <>
          <Body size={13} colour="#B3261E">{t({ en: 'The file did not load. Check your connection.', th: 'โหลดไฟล์ไม่สำเร็จ ลองเช็กอินเทอร์เน็ต', zh: '文件加载失败，请检查网络。' })}</Body>
          <Button label="Try again" thai="ลองอีกครั้ง" chinese="重试" icon={null} onPress={retry} />
        </>
      ) : way === 'sheet' || !story ? (
        <>
          <Button
            label={label.en} thai={label.th} chinese={label.zh} accessibilityLabel={t(label)}
            busy={!story} keepWords busyLabel={t({ en: 'Getting the file ready…', th: 'กำลังเตรียมไฟล์…', zh: '正在准备文件…' })}
            icon={null} onPress={() => { if (story) share(story); }}
          />
          <Body size={13} colour={color.neutral700}>{t(NO_STORY[what === 'clip' ? 'clip' : 'photo'])}</Body>
        </>
      ) : (
        <>
          <Button
            label="Save the file" thai="บันทึกไฟล์" chinese="保存文件" accessibilityLabel={t({ en: 'Save the file', th: 'บันทึกไฟล์', zh: '保存文件' })}
            icon={<Download size={18} color="#FFFFFF" />} onPress={() => { saveStory(story.file); if (story.what === 'clip') onFileOut('LOCAL'); onSaved(); }}
          />
          <Body size={13} colour={color.neutral700}>{t({ en: 'This browser cannot hand it to an app. Save it, then add it to your story in Instagram or Facebook.', th: 'เบราว์เซอร์นี้ส่งเข้าแอปให้ไม่ได้ บันทึกไฟล์ไว้ก่อน แล้วเลือกลงสตอรี่ในแอป Instagram หรือ Facebook', zh: '此浏览器无法直接发送到应用。请先保存，再在 Instagram 或 Facebook 中添加到快拍。' })}</Body>
        </>
      )}
    </View>
  );
}
