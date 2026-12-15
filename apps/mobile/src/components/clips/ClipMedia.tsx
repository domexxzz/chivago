/**
 * What fills the screen: the clip playing, or the photograph.
 *
 * IN THE BROWSER, which is where ChivarGo runs today. The app has no video
 * player compiled into it for a phone, so there a clip shows its cover and
 * opens in the phone's own player, the same way the Community page does it.
 */

import React from 'react';
import { Image, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Play, VideoOff } from 'lucide-react-native';

import { mediaUri, type CommunityPost } from '../../api/client.ts';
import { t } from '../../i18n/locale.ts';
import { Body } from '../Type.tsx';
import { THROUGH } from './layers.ts';

/** Upright enough to fill the screen. Anything wider keeps its shape, with its own colours behind it. */
const FILLS_BELOW = 0.72;

export interface ClipPlayback {
  /** This is the one on screen. */
  active: boolean;
  paused: boolean;
  sound: boolean;
  /** The browser refused to start with sound, which it may until somebody touches the page. */
  onSoundRefused: () => void;
}

export function ClipMedia({ clip, ...playback }: { clip: CommunityPost } & ClipPlayback) {
  const media = clip.media!;
  const cover = media.kind === 'image' ? media.url : media.cover;
  const uri = cover ? mediaUri(cover) : null;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#04141C' }]}>
      {uri ? (
        <Image accessible={false} source={{ uri }} resizeMode="cover" blurRadius={26} style={[StyleSheet.absoluteFill, { opacity: 0.45 }]} />
      ) : null}
      {media.kind === 'image' ? (
        <Image accessibilityLabel={clip.body || t({ en: 'Photo', th: 'รูปภาพ', zh: '照片' })} source={{ uri: uri! }} resizeMode="contain" style={StyleSheet.absoluteFill} />
      ) : Platform.OS === 'web' ? (
        <WebVideo src={mediaUri(media.url)} poster={uri} {...playback} />
      ) : (
        <OpensElsewhere src={mediaUri(media.url)} poster={uri} />
      )}
    </View>
  );
}

/** Off screen, before it is worth a player: the cover, so a swipe lands on a picture and not on black. */
export function ClipCover({ clip }: { clip: CommunityPost }) {
  const cover = clip.media!.kind === 'image' ? clip.media!.url : clip.media!.cover;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#04141C' }]}>
      {cover ? <Image accessible={false} source={{ uri: mediaUri(cover) }} resizeMode="cover" style={StyleSheet.absoluteFill} /> : null}
    </View>
  );
}

function WebVideo({ src, poster, active, paused, sound, onSoundRefused }: { src: string; poster: string | null } & ClipPlayback) {
  const video = React.useRef<HTMLVideoElement | null>(null);
  const played = React.useRef<HTMLDivElement | null>(null);
  const [fills, setFills] = React.useState(true);
  const [broken, setBroken] = React.useState(false);

  React.useEffect(() => {
    const el = video.current;
    if (!el?.play) return undefined;
    el.muted = !sound;
    const start = () => {
      if (!active || paused || document.hidden) { el.pause(); return; }
      el.play().catch((err: Error) => {
        // AbortError is a swipe that happened before the first frame. Nothing is wrong.
        if (err.name === 'NotAllowedError' && sound) onSoundRefused();
      });
    };
    start();
    if (!active) el.currentTime = 0;
    document.addEventListener('visibilitychange', start);
    return () => document.removeEventListener('visibilitychange', start);
  }, [active, paused, sound, onSoundRefused]);

  // A player left behind goes on downloading. Emptying it is how a browser is told to stop.
  React.useEffect(() => {
    const el = video.current;
    return () => { if (el?.load) { el.pause(); el.removeAttribute('src'); el.load(); } };
  }, []);

  if (broken) return <CannotPlay />;
  return (
    <>
      {React.createElement('video', {
        ref: video,
        src,
        poster: poster ?? undefined,
        loop: true,
        muted: true,
        playsInline: true,
        // The neighbours fetch their first frame and no more: the rest is
        // somebody's data, spent on a clip they may never swipe to.
        preload: active ? 'auto' : 'metadata',
        'aria-hidden': true,
        tabIndex: -1,
        onLoadedMetadata: (event: { currentTarget: HTMLVideoElement }) => {
          const { videoWidth, videoHeight } = event.currentTarget;
          if (videoHeight > 0) setFills(videoWidth / videoHeight < FILLS_BELOW);
        },
        onTimeUpdate: (event: { currentTarget: HTMLVideoElement }) => {
          const { currentTime, duration } = event.currentTarget;
          if (played.current && duration > 0) played.current.style.transform = `scaleX(${currentTime / duration})`;
        },
        onError: () => setBroken(true),
        style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: fills ? 'cover' : 'contain', pointerEvents: 'none' },
      })}
      {React.createElement('div', {
        'aria-hidden': true,
        style: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, background: 'rgba(255,255,255,0.28)', zIndex: 2 },
      }, React.createElement('div', {
        ref: played,
        style: { height: '100%', background: '#FFFFFF', transformOrigin: 'left', transform: 'scaleX(0)' },
      }))}
    </>
  );
}

function CannotPlay() {
  return (
    <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 32, gap: 10 }]}>
      <VideoOff size={34} color="#FFFFFF" />
      <Body size={14} colour="#FFFFFF" style={{ textAlign: 'center' }}>
        {t({ en: 'This device cannot play this clip.', th: 'อุปกรณ์นี้เล่นคลิปนี้ไม่ได้', zh: '此设备无法播放这个短片。' })}
      </Body>
    </View>
  );
}

function OpensElsewhere({ src, poster }: { src: string; poster: string | null }) {
  return (
    <>
      {poster ? <Image accessible={false} source={{ uri: poster }} resizeMode="cover" style={StyleSheet.absoluteFill} /> : null}
      <View style={[StyleSheet.absoluteFill, THROUGH, { alignItems: 'center', justifyContent: 'center', zIndex: 3 }]}>
        <Pressable
          onPress={() => { void Linking.openURL(src); }}
          accessibilityRole="button"
          accessibilityLabel={t({ en: 'Play video', th: 'เล่นวิดีโอ', zh: '播放视频' })}
          style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' }}
        >
          <Play size={32} color="#005BBB" fill="#005BBB" />
        </Pressable>
      </View>
    </>
  );
}
