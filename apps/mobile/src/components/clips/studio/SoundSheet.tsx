/** Choosing what plays while somebody films. Each one is heard as it is pressed. */

import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { AudioLines, Check, FolderOpen, Mic, MicOff, Music2, TrendingUp, Waves } from 'lucide-react-native';
import { SONGS, clipOfSound, clipSoundKey } from '@chivago/core';

import { api, type PopularSound } from '../../../api/client.ts';

import { modeOf } from '../../../clips/studio/modes.ts';
import type { Settings } from '../../../clips/studio/settings.ts';
import { clipSoundName, type SoundPick } from '../../../clips/studio/sound-pick.ts';
import { SOUND_MAX_BYTES, beginAt, chooseSoundFile, fileSound, playInto, speaker, tuneSound, type Sound } from '../../../clips/studio/sounds.ts';
import { TUNES } from '../../../clips/studio/tunes.ts';
import type { Songs } from '../../../clips/studio/use-songs.ts';
import { useShown } from '../../../clips/studio/use-studio.ts';
import { clock } from '../../../clips/trim.ts';
import { t } from '../../../i18n/locale.ts';
import { color, gutter } from '../../../theme/index.ts';
import { Body, Heading } from '../../Type.tsx';
import { Sheet } from '../Sheet.tsx';
import { SheetRow } from '../SheetRow.tsx';
import type { Icon } from './parts.tsx';

const STEP_S = 5;

/** What is playing, until something else is, the sheet closes, or they go to another app. After that there is nobody to play to. */
function usePlaying(): (sound: Sound | null) => void {
  const stop = React.useRef<(() => void) | null>(null);
  const here = React.useRef(true);
  const shown = useShown();
  React.useEffect(() => { here.current = true; return () => { here.current = false; stop.current?.(); }; }, []);
  React.useEffect(() => { if (!shown) stop.current?.(); }, [shown]);
  return React.useCallback((sound) => {
    stop.current?.();
    stop.current = sound && here.current ? playInto(sound, [speaker().destination]) : null;
  }, []);
}

export function SoundSheet({ settings, songs, onSet, onClose }: {
  settings: Settings;
  /** The page's own, so that one still on its way comes though the panel has closed. */
  songs: Songs;
  onSet: (change: Partial<Settings>) => void; onClose: () => void;
}) {
  const { sound, withMic, mode } = settings;
  const [trouble, setTrouble] = React.useState<string | null>(null);
  const play = usePlaying();
  const use = (next: Sound | null) => { songs.giveUp(); setTrouble(null); play(next); onSet({ sound: next }); };
  const popular = usePopular();
  const fetchAndPlay = async (pick: SoundPick) => {
    speaker(); // Before anything is awaited, so that it is still inside the press.
    setTrouble(null);
    play(null);
    const heard = await songs.fetchSound(pick);
    if (heard) play(heard);
  };
  const wrong = trouble ?? (songs.lost ? t(LOST[songs.lost]) : null);
  const fromFile = async () => {
    const file = await chooseSoundFile();
    if (!file) return;
    const read = await fileSound(file);
    if ('sound' in read) { use(read.sound); return; }
    setTrouble(read.refused === 'large'
      ? t({ en: `That file is over ${SOUND_MAX_BYTES / 1024 / 1024} MB. Choose a shorter one.`, th: `ไฟล์นี้ใหญ่เกิน ${SOUND_MAX_BYTES / 1024 / 1024} MB เลือกไฟล์ที่สั้นกว่านี้`, zh: `文件超过 ${SOUND_MAX_BYTES / 1024 / 1024} MB，请选择更短的音频。` })
      : t({ en: 'That file could not be played. Choose another.', th: 'เปิดไฟล์เสียงนี้ไม่ได้ ลองไฟล์อื่น', zh: '无法播放该文件，请选择其他文件。' }));
  };
  const ownFile = sound?.key.startsWith('file:') ? sound : null;
  // The one they came with from a clip, which need not be among the most filmed to.
  const cameWith = sound && clipOfSound(sound.key) && !popular.some(({ clipId }) => clipSoundKey(clipId) === sound.key) ? sound : null;
  return (
    <Sheet title={t({ en: 'Add sound', th: 'เพิ่มเสียง', zh: '添加声音' })} onClose={onClose}>
      <ScrollView contentContainerStyle={{ paddingBottom: 26 }}>
        {modeOf(mode).seconds === null ? (
          <Body size={13} colour="#7A4B00" style={{ paddingHorizontal: gutter, paddingBottom: 8 }}>
            {t({ en: 'A photo or a card is posted without sound. The sound is used when you film a clip.', th: 'รูปและการ์ดข้อความลงแบบไม่มีเสียง เสียงที่เลือกจะใช้ตอนถ่ายคลิป', zh: '照片和文字卡片没有声音，所选声音会在拍摄短片时使用。' })}
          </Body>
        ) : null}
        <View accessibilityRole="radiogroup" accessibilityLabel={t({ en: 'Sound', th: 'เสียง', zh: '声音' })}>
        <Choice Icon={Mic} label={t({ en: 'Only what the microphone hears', th: 'เสียงจริงตอนถ่าย', zh: '仅现场声音' })} on={sound === null} onPress={() => use(null)} />
        {cameWith ? <Choice Icon={AudioLines} label={t(cameWith.name)} on onPress={() => use(cameWith)} /> : null}
        {popular.length > 0 ? <Group>{t({ en: 'Popular on ChivarGo', th: 'มาแรงใน ChivarGo', zh: 'ChivarGo 热门' })}</Group> : null}
        {popular.map((clip) => {
          const key = clipSoundKey(clip.clipId);
          return (
            <Choice
              key={key} Icon={AudioLines} label={t(clipSoundName(clip.by))} on={sound?.key === key} onPress={() => { void fetchAndPlay({ clip }); }}
              note={songs.coming === key ? t(GETTING) : t(usesOf(clip.uses))}
            />
          );
        })}
        <Group>{t({ en: 'Viral around the world', th: 'เพลงไวรัลจากทั่วโลก', zh: '全球热门歌曲' })}</Group>
        {SONGS.map((song) => (
          <Choice
            key={song.key} Icon={TrendingUp} label={song.title} on={sound?.key === song.key} onPress={() => { void fetchAndPlay({ song }); }}
            note={songs.coming === song.key ? t(GETTING) : t(song.idea)}
          />
        ))}
        <Body size={13} colour={color.neutral600} style={{ paddingHorizontal: gutter, paddingTop: 4 }}>
          {t({
            en: `Free to use, by ${MAKERS}. Your clip will name the song and who made it.`,
            th: `ใช้ฟรี เพลงของ ${MAKERS} ชื่อเพลงและคนทำเพลงจะขึ้นบนคลิปให้เอง`,
            zh: `免费使用，歌曲作者：${MAKERS}。短片上会自动标注歌名和作者。`,
          })}
        </Body>
        <Group>{t({ en: 'Made for ChivarGo', th: 'เสียงของ ChivarGo', zh: 'ChivarGo 原创' })}</Group>
        {TUNES.map(({ key, name, about }) => (
          <Choice key={key} Icon={key === 'waves' ? Waves : Music2} label={t(name)} note={t(about)} on={sound?.key === key} onPress={() => use(tuneSound(key))} />
        ))}
        {ownFile ? <Choice Icon={Music2} label={t(ownFile.name)} note={clock(ownFile.heard.duration)} on onPress={() => use(ownFile)} /> : null}
        </View>
        <SheetRow
          Icon={FolderOpen} onPress={() => { void fromFile(); }}
          label={t({ en: 'A sound file from this device', th: 'ไฟล์เสียงจากเครื่อง', zh: '本机音频文件' })}
          note={t({ en: 'Use one you have the right to. A well-known song may be taken down when the clip is shared elsewhere.', th: 'ใช้ไฟล์ที่คุณมีสิทธิ์ใช้ เพลงดังอาจทำให้คลิปถูกลบเมื่อแชร์ไปที่อื่น', zh: '请使用你有权使用的音频。热门歌曲可能导致短片在其他平台被删除。' })}
        />
        {ownFile && ownFile.heard.duration > STEP_S * 2 ? <Beginning sound={ownFile} onMove={use} /> : null}
        {sound ? <MicSwitch on={withMic} onChange={(on) => onSet({ withMic: on })} /> : null}
      </ScrollView>
      {/* Under the list and not in it: what went wrong is in sight from any row, and both are read out. */}
      <View aria-live="polite">
        {songs.coming ? <Body size={13} style={UNSEEN}>{t(GETTING)}</Body> : null}
        {wrong ? <Body size={14} colour="#B3261E" style={{ paddingHorizontal: gutter, paddingTop: 12, paddingBottom: 18, borderTopWidth: 1, borderTopColor: color.neutral200 }}>{wrong}</Body> : null}
      </View>
    </Sheet>
  );
}

export const GETTING = { en: 'Getting the sound…', th: 'กำลังโหลดเสียง…', zh: '正在加载声音…' };
const LOST = {
  failed: { en: 'The sound did not load. Check your connection and press it again.', th: 'โหลดเสียงไม่สำเร็จ เช็กอินเทอร์เน็ตแล้วกดใหม่อีกครั้ง', zh: '声音加载失败，请检查网络后再试。' },
  silent: { en: 'That Spark has no sound to film to. Choose another.', th: 'Spark นั้นไม่มีเสียงให้ใช้ถ่าย เลือกเสียงอื่น', zh: '该 Spark 没有可用的声音，请选择其他声音。' },
};
const usesOf = (uses: number) => ({ en: uses === 1 ? '1 Spark' : `${uses} Sparks`, th: `${uses} Spark`, zh: `${uses} 个 Spark` });

/** The clip sounds most filmed to. None while they come, and none at all when they do not: the songs are still there. */
function usePopular(): PopularSound[] {
  const [found, setFound] = React.useState<PopularSound[]>([]);
  React.useEffect(() => {
    let here = true;
    void api.popularSounds().then((answer) => {
      if (!answer.ok) { console.warn('[chivago] studio: the popular sounds did not come', answer.code); return; }
      if (here) setFound(answer.data.sounds);
    });
    return () => { here = false; };
  }, []);
  return found;
}
/** For words that are read out, where something else says them to the eye. */
export const UNSEEN = { position: 'absolute' as const, left: -9999, width: 1, height: 1, opacity: 0 };
const MAKERS = [...new Set(SONGS.map(({ artist, site, licence }) => `${artist} (${site}) ${licence.short}`))].join(', ');

const Group = ({ children }: { children: string }) => (
  <Heading size={14} style={{ paddingHorizontal: gutter, paddingTop: 16, paddingBottom: 4 }}>{children}</Heading>
);

function Choice({ Icon: Mark, label, note, on, onPress }: { Icon: Icon; label: string; note?: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress} accessibilityRole="radio" aria-checked={on} accessibilityLabel={label}
      style={({ pressed }) => ({ minHeight: 56, paddingHorizontal: gutter, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: pressed || on ? '#EDF6F9' : 'transparent' })}
    >
      <Mark size={21} color={on ? '#005BBB' : color.text} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Body size={14} colour={color.text} numberOfLines={1}>{label}</Body>
        {note ? <Body size={13} colour={color.neutral600}>{note}</Body> : null}
      </View>
      {on ? <Check size={20} color="#005BBB" strokeWidth={2.6} /> : null}
    </Pressable>
  );
}

function Beginning({ sound, onMove }: { sound: Sound; onMove: (sound: Sound) => void }) {
  const step = (by: number, label: string) => (
    <Pressable onPress={() => onMove(beginAt(sound, sound.from + by))} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ width: 56, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? '#CFE3F7' : '#E4F0FA' })}>
      <Heading size={14} colour="#005BBB">{by > 0 ? `+${by}` : `−${-by}`}</Heading>
    </Pressable>
  );
  return (
    <View style={{ minHeight: 56, paddingHorizontal: gutter, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Body size={14} colour={color.text} style={{ flex: 1, fontVariant: ['tabular-nums'] }}>{t({ en: `Begins at ${clock(sound.from)}`, th: `เริ่มจากนาทีที่ ${clock(sound.from)}`, zh: `从 ${clock(sound.from)} 开始` })}</Body>
      {step(-STEP_S, t({ en: 'Begin five seconds earlier', th: 'เริ่มเร็วขึ้น 5 วินาที', zh: '提前 5 秒' }))}
      {step(STEP_S, t({ en: 'Begin five seconds later', th: 'เริ่มช้าลง 5 วินาที', zh: '推后 5 秒' }))}
    </View>
  );
}

function MicSwitch({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const Mark = on ? Mic : MicOff;
  const label = t({ en: 'Keep the sound around you too', th: 'เก็บเสียงรอบตัวไปด้วย', zh: '同时保留现场声音' });
  return (
    <Pressable onPress={() => onChange(!on)} accessibilityRole="switch" aria-checked={on} accessibilityLabel={label} style={{ minHeight: 56, paddingHorizontal: gutter, flexDirection: 'row', alignItems: 'center', gap: 13 }}>
      <Mark size={21} color={on ? '#005BBB' : color.neutral600} />
      <View style={{ flex: 1 }}>
        <Body size={14} colour={color.text}>{label}</Body>
        {on ? <Body size={13} colour={color.neutral600}>{t({ en: 'Wear earphones, or the song is recorded twice.', th: 'ใส่หูฟังด้วย ไม่งั้นเพลงจะดังซ้อนสองรอบ', zh: '请戴耳机，否则音乐会被录入两次。' })}</Body> : null}
      </View>
      <View style={{ width: 48, height: 28, borderRadius: 14, padding: 3, backgroundColor: on ? '#005BBB' : '#9DB6BF', alignItems: on ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' }} />
      </View>
    </Pressable>
  );
}
