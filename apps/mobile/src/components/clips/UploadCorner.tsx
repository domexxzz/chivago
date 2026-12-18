/**
 * The clip on its way up, small, in the top left corner: a picture of it and
 * a ring for how far it has got, over whatever page somebody went on to.
 *
 * It takes no taps but its own. A tap says more: that is where it can be
 * stopped while it is made smaller, tried again when it failed, and opened
 * once it is up. The one question that cannot wait, whether to post it
 * without its sound, opens by itself.
 */

import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { AlertCircle, Check, Clapperboard, VolumeX } from 'lucide-react-native';

import type { CommunityPost } from '../../api/client.ts';
import { useClipUploads, type ClipUploads, type Upload } from '../../clips/uploads.tsx';
import { t } from '../../i18n/locale.ts';
import { gutter } from '../../theme/index.ts';
import { Button } from '../Button.tsx';
import { Body } from '../Type.tsx';
import { THROUGH } from './layers.ts';
import { QuietSheet } from './QuietSheet.tsx';
import { Sheet } from './Sheet.tsx';

/** Below a page's own header, whose back button is in this corner too. */
export const CORNER_TOP = 84;
const CORNER_LEFT = 12;
const WIDE = 54;
const TALL = 72;
const RING = 36;
const RADIUS = 15;
const ROUND = 2 * Math.PI * RADIUS;

const percentOf = (part: number) => Math.round(part * 100);

const going = (now: Upload): now is Extract<Upload, { is: 'making' | 'sending' }> => now.is === 'making' || now.is === 'sending';

/** What a screen reader hears when it reaches the corner. */
function labelOf(now: Upload): string {
  if (going(now)) {
    const percent = percentOf(now.part);
    return t({ en: `Posting your Spark, ${percent}%`, th: `กำลังลง Spark ${percent}%`, zh: `正在发布 Spark ${percent}%` });
  }
  if (now.is === 'done') return t({ en: 'Posted. Tap to see it', th: 'ลงแล้ว แตะเพื่อดู', zh: '已发布，点按查看' });
  if (now.is === 'failed') return t({ en: 'Not posted. Tap to see why', th: 'ลงไม่สำเร็จ แตะเพื่อดูสาเหตุ', zh: '未能发布，点按查看原因' });
  return t({ en: 'The sound could not be kept. Tap to choose', th: 'เก็บเสียงไม่ได้ แตะเพื่อเลือก', zh: '无法保留声音，点按选择' });
}

/** The words beside the picture once there is something to say. While it goes up the ring says it. */
function wordsOf(now: Upload): string | null {
  if (now.is === 'done') return t({ en: 'Posted · See it', th: 'ลงแล้ว · ดู', zh: '已发布 · 查看' });
  if (now.is === 'failed') return t({ en: 'Not posted', th: 'ลงไม่สำเร็จ', zh: '未能发布' });
  if (now.is === 'quiet') return t({ en: 'Needs you', th: 'รอคุณเลือก', zh: '需要你确认' });
  return null;
}

/** Read out when it changes, and not at every percent. */
function stageOf(now: Upload): string {
  if (now.is === 'making') return t({ en: 'Making your Spark smaller', th: 'กำลังย่อคลิป', zh: '正在压缩' });
  if (now.is === 'sending') return t({ en: 'Uploading your Spark', th: 'กำลังอัปโหลด', zh: '正在上传' });
  return wordsOf(now) ?? '';
}

export function UploadCorner({ onOpen }: { onOpen: (post: CommunityPost, file: Blob | null) => void }) {
  const uploads = useClipUploads();
  const { now } = uploads;
  const [open, setOpen] = React.useState(false);
  const stage = now?.is ?? null;
  React.useEffect(() => {
    // The sound question asks by itself; once the clip is up there is nothing left to show. A sheet the
    // person opened otherwise stays open as the clip moves on, so a refusal shows where they are looking.
    if (stage === 'quiet') setOpen(true);
    else if (stage === 'done' || stage === null) setOpen(false);
  }, [stage]);
  // Kept on the page while nothing is going up, so that the first thing it says is heard as well.
  const said = <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.unseen}>{now ? stageOf(now) : ''}</Text>;
  if (!now) return said;

  const press = () => {
    if (now.is !== 'done') { setOpen(true); return; }
    uploads.drop();
    onOpen(now.post, now.file);
  };
  const words = wordsOf(now);
  return (
    <>
      {said}
      <View style={[THROUGH, styles.layer]}>
        <Pressable onPress={press} accessibilityRole="button" accessibilityLabel={labelOf(now)} style={styles.badge}>
          <View style={styles.picture}>
            {now.thumb ? <Image source={{ uri: now.thumb }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <Clapperboard size={22} color="#CFE6EE" />}
            <Mark now={now} />
          </View>
          {words ? <Text style={styles.words}>{words}</Text> : null}
        </Pressable>
        {open ? <CornerSheet now={now} uploads={uploads} onClose={() => setOpen(false)} /> : null}
      </View>
    </>
  );
}

function Mark({ now }: { now: Upload }) {
  if (going(now)) {
    const percent = percentOf(now.part);
    return (
      <View style={[StyleSheet.absoluteFill, styles.dim]}>
        <Svg width={RING} height={RING} viewBox={`0 0 ${RING} ${RING}`}>
          <Circle cx={RING / 2} cy={RING / 2} r={RADIUS} stroke="rgba(255,255,255,0.35)" strokeWidth={3} fill="none" />
          <Circle
            cx={RING / 2} cy={RING / 2} r={RADIUS} stroke="#FFFFFF" strokeWidth={3} fill="none" strokeLinecap="round"
            strokeDasharray={`${ROUND} ${ROUND}`} strokeDashoffset={ROUND * (1 - now.part)} transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
          />
        </Svg>
        <Text style={styles.percent}>{percent}%</Text>
      </View>
    );
  }
  const [Icon, fill] = now.is === 'done' ? [Check, '#028090'] : now.is === 'failed' ? [AlertCircle, '#B3261E'] : [VolumeX, '#8A5A00'];
  return (
    <View style={[StyleSheet.absoluteFill, styles.mark]}>
      <View style={[styles.disc, { backgroundColor: fill }]}><Icon size={16} color="#FFFFFF" strokeWidth={2.6} /></View>
    </View>
  );
}

function CornerSheet({ now, uploads, onClose }: { now: Upload; uploads: ClipUploads; onClose: () => void }) {
  const then = (act: () => void) => () => { act(); onClose(); };
  if (now.is === 'quiet') return <QuietSheet onPost={then(uploads.silent)} onDrop={then(uploads.drop)} onClose={onClose} />;
  if (now.is === 'failed') {
    return (
      <Sheet title={t({ en: 'Not posted', th: 'ลงไม่สำเร็จ', zh: '未能发布' })} onClose={onClose}>
        <View style={styles.sheet}>
          <Body size={14}>{now.why}</Body>
          {now.again ? <Button label="Try again" thai="ลองอีกครั้ง" chinese="重试" onPress={then(uploads.again)} /> : null}
          <Button label="Don't post" thai="ไม่ลงแล้ว" chinese="不发布" variant="secondary" onPress={then(uploads.drop)} />
        </View>
      </Sheet>
    );
  }
  if (!going(now)) return null;
  return (
    <Sheet title={t({ en: 'Posting your Spark', th: 'กำลังลง Spark', zh: '正在发布 Spark' })} onClose={onClose}>
      <View style={styles.sheet}>
        <Body size={14} style={{ fontVariant: ['tabular-nums'] }}>{`${stageOf(now)} · ${percentOf(now.part)}%`}</Body>
        <View style={styles.track}><View style={[styles.fill, { width: `${percentOf(now.part)}%` }]} /></View>
        <Body size={14}>
          {t({ en: 'You can use the rest of the app meanwhile. Keep it open, and do not refresh, until it is done.', th: 'ระหว่างนี้ใช้ส่วนอื่นของแอปได้ แต่อย่าเพิ่งปิดหรือรีเฟรชจนกว่าจะเสร็จ', zh: '期间可以使用应用的其他部分，但完成前请勿关闭或刷新。' })}
        </Body>
        {now.is === 'making' ? <Button label="Stop posting" thai="หยุดลงคลิปนี้" chinese="停止发布" variant="secondary" onPress={then(uploads.stop)} /> : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: CORNER_TOP, left: CORNER_LEFT, zIndex: 20 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', minHeight: 44 },
  picture: {
    width: WIDE, height: TALL, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: '#FFFFFF',
    backgroundColor: '#0B3442', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#04141C', shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  dim: { backgroundColor: 'rgba(4,20,28,0.45)', alignItems: 'center', justifyContent: 'center' },
  percent: { position: 'absolute', color: '#FFFFFF', fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
  mark: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(4,20,28,0.25)' },
  disc: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF' },
  words: {
    color: '#FFFFFF', fontSize: 13, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14,
    backgroundColor: 'rgba(4,20,28,0.82)', overflow: 'hidden',
  },
  unseen: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0, pointerEvents: 'none' },
  sheet: { paddingHorizontal: gutter, paddingBottom: 26, gap: 12 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: '#D7ECF2' },
  fill: { height: 6, borderRadius: 3, backgroundColor: '#028090' },
});
