/** The chosen file, as it will look: only the part that is kept, round and round. */

import React from 'react';
import { Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Film, Play } from 'lucide-react-native';

import type { Picked } from '../../clips/picked.ts';
import type { Trim } from '../../clips/trim.ts';
import { t } from '../../i18n/locale.ts';
import { Body } from '../Type.tsx';

export interface ClipPreviewProps {
  picked: Picked;
  trim: Trim | null;
  muted: boolean;
  /** Stay on this second: a handle is being dragged to it, or it is the cover just chosen. */
  hold: { at: number; dragging: boolean } | null;
  onLetGo: () => void;
  /** The player itself, for taking a frame out of it where the file cannot be opened. */
  video: React.RefObject<HTMLVideoElement | null>;
  onDuration: (seconds: number) => void;
  onUnreadable: () => void;
}

export function ClipPreview(props: ClipPreviewProps) {
  const { picked } = props;
  return (
    <View style={{ width: '100%', aspectRatio: 9 / 16, borderRadius: 20, overflow: 'hidden', backgroundColor: '#04141C' }}>
      {picked.kind === 'image' ? (
        <Image
          accessibilityLabel={t({ en: 'The photo you chose', th: 'รูปที่เลือก', zh: '所选照片' })}
          source={{ uri: picked.uri }} resizeMode="contain" style={StyleSheet.absoluteFill}
        />
      ) : Platform.OS === 'web' ? <Player {...props} /> : <OnThePhone />}
    </View>
  );
}

function Player({ picked, trim, muted, hold, video, onLetGo, onDuration, onUnreadable }: ClipPreviewProps) {
  const [playing, setPlaying] = React.useState(true);
  const runs = playing && hold === null;
  const from = trim?.start ?? 0;
  const at = hold?.at ?? from;

  React.useEffect(() => {
    const el = video.current;
    if (!el?.play) return;
    el.muted = muted;
    // Refused only when the browser wants a touch first: then the button says play.
    if (runs) el.play().catch((err: Error) => { if (err.name === 'NotAllowedError') setPlaying(false); });
    else el.pause();
  }, [runs, muted, video, picked.uri]);

  React.useEffect(() => {
    const el = video.current;
    if (el && 'currentTime' in el) el.currentTime = at;
  }, [at, video]);

  return (
    <>
      {React.createElement('video', {
        ref: video,
        src: picked.uri,
        playsInline: true,
        loop: true,
        preload: 'auto',
        'aria-hidden': true,
        tabIndex: -1,
        onLoadedMetadata: (event: { currentTarget: HTMLVideoElement }) => {
          const { duration } = event.currentTarget;
          if (Number.isFinite(duration)) onDuration(duration);
        },
        onTimeUpdate: (event: { currentTarget: HTMLVideoElement }) => {
          const el = event.currentTarget;
          if (runs && trim && el.currentTime >= trim.end) el.currentTime = trim.start;
        },
        onError: onUnreadable,
        style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' },
      })}
      <Pressable
        onPress={() => { if (hold) { setPlaying(true); onLetGo(); } else setPlaying((on) => !on); }}
        accessibilityRole="button"
        accessibilityLabel={runs ? t({ en: 'Pause preview', th: 'หยุดตัวอย่าง', zh: '暂停预览' }) : t({ en: 'Play preview', th: 'เล่นตัวอย่าง', zh: '播放预览' })}
        style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}
      >
        {runs || hold?.dragging ? null : (
          <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(4,20,28,0.55)', alignItems: 'center', justifyContent: 'center' }}>
            <Play size={28} color="#FFFFFF" fill="#FFFFFF" />
          </View>
        )}
      </Pressable>
    </>
  );
}

/** The phone app has no player in it. Its own editor has just shown the clip, so this says which file it is. */
function OnThePhone() {
  return (
    <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', gap: 10, padding: 20 }]}>
      <Film size={36} color="#9BE7FF" strokeWidth={1.6} />
      <Body size={14} colour="#FFFFFF" style={{ textAlign: 'center' }}>{t({ en: 'Your clip is ready to post', th: 'คลิปพร้อมลงแล้ว', zh: '短片已准备好' })}</Body>
    </View>
  );
}
