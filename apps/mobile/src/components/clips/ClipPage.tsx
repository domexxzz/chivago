/**
 * One clip, full screen: the picture, what was said about it, and the column
 * of things to do with it.
 */

import React from 'react';
import { Animated, Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { AudioLines, Bookmark, Disc3, Ellipsis, Heart, MapPin, MessageCircle, Music2, Play, Send } from 'lucide-react-native';
import { songOf } from '@chivago/core';

import { useAuthedImage } from '../../api/authed-image.ts';
import type { CommunityAuthor, CommunityPost } from '../../api/client.ts';
import { captionParts } from '../../clips/caption.ts';
import { USE_SOUND } from '../../clips/names.ts';
import { clipSoundName, musicSoundName } from '../../clips/studio/sound-pick.ts';
import { ORIGINAL_SOUND } from './ClipSoundSheet.tsx';
import { formatInteger } from '../../i18n/format.ts';
import { t } from '../../i18n/locale.ts';
import { useReduceMotion } from '../reduce-motion.ts';
import { Body, Heading, Label } from '../Type.tsx';
import { ClipCover, ClipMedia, type ClipPlayback } from './ClipMedia.tsx';
import { LIFT, THROUGH, useInert } from './layers.ts';

/** How long a first tap waits to see whether it is half of a double one. */
const DOUBLE_TAP_MS = 300;
const CAPTION_FOLDED_LINES = 2;
/** Shorter than this, a phone on its side, the column of marks is taller than the page. It lies down. */
export const LOW_PAGE = 430;
/** Lying down, five of them have to end before the round button in the middle of the narrowest phone on its side. */
const MARK_WIDTH = { standing: 52, lying: 44 };

export interface ClipActions {
  onLike: () => void;
  onComments: () => void;
  onShare: () => void;
  onSave: () => void;
  onMore: () => void;
  onFollow: () => void;
  onAuthor: () => void;
  onPlace: () => void;
  /** The panel about the song or the clip sound in it. */
  onSong: () => void;
  /** Film one of their own to the song or the clip sound in this one. Left out where the app cannot. */
  onUseSound?: () => void;
  onTogglePause: () => void;
}

export function ClipPage({
  clip, height, width, near, playback, actions, footClear,
}: {
  clip: CommunityPost;
  height: number;
  width: number;
  /** On screen or next to it: worth a player. Anything further is its cover. */
  near: boolean;
  playback: ClipPlayback;
  actions: ClipActions;
  /** How far up from the foot something lies over the middle of the page. The words keep above it. */
  footClear: number;
}) {
  const [burst, setBurst] = React.useState(0);
  const firstTap = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const page = useInert(!playback.active);
  React.useEffect(() => () => { if (firstTap.current) clearTimeout(firstTap.current); }, []);

  const low = height < LOW_PAGE;
  const tap = () => {
    if (!firstTap.current) {
      firstTap.current = setTimeout(() => { firstTap.current = null; actions.onTogglePause(); }, DOUBLE_TAP_MS);
      return;
    }
    clearTimeout(firstTap.current);
    firstTap.current = null;
    setBurst((n) => n + 1);
    // A double tap only ever likes. Taking a like back is the heart's job.
    if (!clip.likedByMe) actions.onLike();
  };

  return (
    <View ref={page} style={[{ height, width, overflow: 'hidden', backgroundColor: '#04141C' }, SNAPS]}>
      {near ? <ClipMedia clip={clip} {...playback} /> : <ClipCover clip={clip} />}
      <Pressable
        onPress={tap}
        accessibilityRole="button"
        accessibilityLabel={playback.paused
          ? t({ en: 'Play clip', th: 'เล่นคลิป', zh: '播放短片' })
          : t({ en: 'Pause clip', th: 'หยุดคลิป', zh: '暂停短片' })}
        style={StyleSheet.absoluteFill}
      />
      {playback.paused && playback.active && clip.media?.kind === 'video' ? (
        <View style={[StyleSheet.absoluteFill, STILL, { alignItems: 'center', justifyContent: 'center' }]}>
          <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: 'rgba(4,20,28,0.5)', alignItems: 'center', justifyContent: 'center' }}>
            <Play size={34} color="#FFFFFF" fill="#FFFFFF" />
          </View>
        </View>
      ) : null}
      {burst > 0 ? <HeartBurst key={burst} /> : null}
      <Shade from="top" height={HEAD_SHADE} strength={0.6} />
      <Shade from="foot" height={low ? '100%' : '46%'} strength={0.82} />
      <View style={[StyleSheet.absoluteFill, THROUGH, { flexDirection: low ? 'column' : 'row', alignItems: low ? 'stretch' : 'flex-end', justifyContent: 'flex-end', paddingLeft: 16, paddingRight: 8, paddingBottom: low ? 8 : 20, gap: low ? 4 : 12 }]}>
        <Words clip={clip} actions={actions} low={low} raised={low ? 0 : footClear} />
        <Marks clip={clip} actions={actions} low={low} />
      </View>
    </View>
  );
}

// Nothing on the page is selectable: a double tap on a web page marks the nearest word blue.
const SNAPS = (Platform.OS === 'web' ? { scrollSnapAlign: 'start', scrollSnapStop: 'always', userSelect: 'none' } : {}) as object;
const STILL = { pointerEvents: 'none' } as const;

/** Behind the tabs and the sound button, which lie over the head of every clip. */
const HEAD_SHADE = 96;

/** Dark enough at the edge for white words over a white beach or a noon sky, and clear by the middle. */
function Shade({ from, height, strength }: { from: 'top' | 'foot'; height: number | `${number}%`; strength: number }) {
  const id = `clipShade-${from}`;
  const [start, end] = from === 'top' ? [strength, 0] : [0, strength];
  return (
    <View style={[{ position: 'absolute', left: 0, right: 0, height, ...(from === 'top' ? { top: 0 } : { bottom: 0 }) }, STILL]}>
      <Svg width="100%" height="100%" viewBox="0 0 10 10" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#04141C" stopOpacity={start} />
            <Stop offset="1" stopColor="#04141C" stopOpacity={end} />
          </LinearGradient>
        </Defs>
        <Rect width="10" height="10" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

function HeartBurst() {
  const still = useReduceMotion();
  const [life] = React.useState(() => new Animated.Value(0));
  const [gone, setGone] = React.useState(false);
  React.useEffect(() => {
    const beat = Animated.timing(life, { toValue: 1, duration: 720, useNativeDriver: Platform.OS !== 'web' });
    beat.start(({ finished }) => { if (finished) setGone(true); });
    return () => beat.stop();
  }, [life]);
  if (gone) return null;
  const opacity = life.interpolate({ inputRange: [0, 0.15, 0.7, 1], outputRange: [0, 1, 1, 0] });
  const scale = life.interpolate({ inputRange: [0, 0.22, 0.4, 1], outputRange: [0.4, 1.18, 1, 1.06] });
  return (
    <View style={[StyleSheet.absoluteFill, STILL, { alignItems: 'center', justifyContent: 'center' }]}>
      <Animated.View style={{ opacity, transform: still ? [] : [{ scale }] }}>
        <Heart size={108} color="#FFFFFF" fill="#FF4D67" strokeWidth={1.2} />
      </Animated.View>
    </View>
  );
}

function Words({ clip, actions, low, raised }: { clip: CommunityPost; actions: ClipActions; low: boolean; raised: number }) {
  const [open, setOpen] = React.useState(false);
  const song = songOf(clip.sound);
  // A song of ours is named as the song, and a track of Epidemic Sound's as the track. Any other sound is named for whoever filmed it.
  const original = song ? null : clip.originalSound;
  const music = song ? null : clip.music;
  return (
    <View style={[THROUGH, { flex: low ? undefined : 1, minWidth: 0, gap: low ? 4 : 9, marginBottom: raised }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Pressable
          onPress={actions.onAuthor}
          accessibilityRole="button"
          accessibilityLabel={t({ en: `Sparks by ${clip.author.displayName}`, th: `Sparks ของ ${clip.author.displayName}`, zh: `${clip.author.displayName} 的 Sparks` })}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44, flexShrink: 1 }}
        >
          <ClipAvatar author={clip.author} size={38} />
          <Heading size={15} colour="#FFFFFF" style={LIFT}>{clip.author.displayName}</Heading>
        </Pressable>
        {clip.mine ? null : (
          <Pressable
            onPress={actions.onFollow}
            accessibilityRole="button"
            accessibilityLabel={clip.followingAuthor
              ? t({ en: 'Stop following', th: 'เลิกติดตาม', zh: '取消关注' })
              : t({ en: 'Follow', th: 'ติดตาม', zh: '关注' })}
            style={({ pressed }) => ({
              minHeight: 32, paddingHorizontal: 13, borderRadius: 10, justifyContent: 'center',
              borderWidth: 1.5, borderColor: '#FFFFFF', opacity: pressed ? 0.7 : 1,
              backgroundColor: clip.followingAuthor ? 'transparent' : '#FFFFFF',
            })}
          >
            <Label size={11} tracking={0.02} colour={clip.followingAuthor ? '#FFFFFF' : '#04313F'} style={{ textTransform: 'none' }}>
              {clip.followingAuthor ? t({ en: 'Following', th: 'ติดตามแล้ว', zh: '已关注' }) : t({ en: 'Follow', th: 'ติดตาม', zh: '关注' })}
            </Label>
          </Pressable>
        )}
      </View>
      {clip.body ? (
        <Pressable
          onPress={() => setOpen((v) => !v)}
          accessibilityRole="button"
          aria-expanded={open}
          accessibilityLabel={clip.body}
        >
          <Body size={14} colour="#FFFFFF" numberOfLines={open ? (low ? 4 : 14) : low ? 1 : CAPTION_FOLDED_LINES} style={{ ...LIFT, lineHeight: 22 }}>
            {captionParts(clip.body).map((part, i) => (part.tag
              ? <Body key={i} size={14} colour="#9BE7FF" style={{ fontWeight: '700' }}>{part.text}</Body>
              : part.text))}
          </Body>
        </Pressable>
      ) : null}
      {clip.place || song || original || music ? (
        <View style={[THROUGH, { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }]}>
          {clip.place ? (
            <Tag
              Icon={MapPin} words={t(clip.place.name)} onPress={actions.onPlace}
              label={t({ en: `Open ${t(clip.place.name)}`, th: `เปิดหน้า ${t(clip.place.name)}`, zh: `打开 ${t(clip.place.name)}` })}
            />
          ) : null}
          {song ? (
            <View style={[THROUGH, { maxWidth: '100%', flexDirection: 'row', gap: 8 }]}>
              <Tag
                Icon={Music2} words={song.title} under={song.artist} onPress={actions.onSong}
                label={t({ en: `Song: ${song.title} by ${song.artist}`, th: `เพลง ${song.title} ของ ${song.artist}`, zh: `歌曲：${song.title}，作者 ${song.artist}` })}
              />
              {actions.onUseSound ? <UseSong title={song.title} onPress={actions.onUseSound} /> : null}
            </View>
          ) : null}
          {original ? (
            <View style={[THROUGH, { maxWidth: '100%', flexDirection: 'row', gap: 8 }]}>
              <Tag
                Icon={AudioLines} words={t(ORIGINAL_SOUND)} under={original.by} onPress={actions.onSong}
                label={t({ en: `Original sound by ${original.by}`, th: `เสียงต้นฉบับของ ${original.by}`, zh: `${original.by} 的原声` })}
              />
              {actions.onUseSound ? <UseSong title={t(clipSoundName(original.by))} onPress={actions.onUseSound} /> : null}
            </View>
          ) : null}
          {music ? (
            <View style={[THROUGH, { maxWidth: '100%', flexDirection: 'row', gap: 8 }]}>
              <Tag
                Icon={Disc3} words={music.title} under={music.artist} onPress={actions.onSong}
                label={t({ en: `Music: ${music.title} by ${music.artist}`, th: `เพลง ${music.title} ของ ${music.artist}`, zh: `音乐：${music.title}，作者 ${music.artist}` })}
              />
              {actions.onUseSound ? <UseSong title={t(musicSoundName(music))} onPress={actions.onUseSound} /> : null}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Beside the sound, because that is what it is about, and white, because it is the one thing here that begins something. */
function UseSong({ title, onPress }: { title: string; onPress: () => void }) {
  const words = t(USE_SOUND);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${words}${t({ en: ': ', th: ' ', zh: '：' })}${title}`}
      style={({ pressed }) => ({ minHeight: 44, flexShrink: 0, paddingHorizontal: 14, borderRadius: 22, justifyContent: 'center', backgroundColor: '#FFFFFF', opacity: pressed ? 0.75 : 1 })}
    >
      <Label size={11} tracking={0.02} colour="#04313F" style={{ textTransform: 'none' }}>{words}</Label>
    </Pressable>
  );
}

function Tag({ Icon, words, under, label, onPress }: { Icon: typeof MapPin; words: string; under?: string; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        maxWidth: '100%', flexShrink: 1, minHeight: under ? 44 : 36, paddingHorizontal: under ? 14 : 12, borderRadius: under ? 22 : 18,
        flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: pressed ? 'rgba(4,20,28,0.8)' : 'rgba(4,20,28,0.55)',
      })}
    >
      <Icon size={15} color="#FFFFFF" />
      <View style={{ flexShrink: 1, minWidth: 0 }}>
        <Label size={11} tracking={0.02} colour="#FFFFFF" numberOfLines={1} style={{ textTransform: 'none' }}>{words}</Label>
        {under ? <Label size={11} tracking={0.02} colour="#CFE6EE" numberOfLines={1} style={{ textTransform: 'none' }}>{under}</Label> : null}
      </View>
    </Pressable>
  );
}

function Marks({ clip, actions, low }: { clip: CommunityPost; actions: ClipActions; low: boolean }) {
  return (
    <View style={[THROUGH, { flexDirection: low ? 'row' : 'column', alignItems: 'center', gap: low ? 0 : 6 }]}>
      <Mark
        low={low} Icon={Heart} on={clip.likedByMe} tone="#FF4D67" count={clip.likeCount} onPress={actions.onLike}
        label={clip.likedByMe ? t({ en: 'Unlike', th: 'เลิกถูกใจ', zh: '取消点赞' }) : t({ en: 'Like', th: 'ถูกใจ', zh: '点赞' })}
      />
      <Mark low={low} Icon={MessageCircle} count={clip.commentCount} onPress={actions.onComments} label={t({ en: 'Comments', th: 'ความคิดเห็น', zh: '评论' })} />
      <Mark low={low} Icon={Send} count={clip.shareCount} onPress={actions.onShare} label={t({ en: 'Share', th: 'แชร์', zh: '分享' })} />
      <Mark
        low={low} Icon={Bookmark} on={clip.savedByMe} tone="#FFD166" onPress={actions.onSave}
        label={clip.savedByMe ? t({ en: 'Remove from saved', th: 'เอาออกจากที่บันทึก', zh: '取消收藏' }) : t({ en: 'Save', th: 'บันทึก', zh: '收藏' })}
      />
      <Mark low={low} Icon={Ellipsis} onPress={actions.onMore} label={t({ en: 'More', th: 'ตัวเลือกเพิ่มเติม', zh: '更多' })} />
    </View>
  );
}

function Mark({
  low, Icon, label, onPress, count, on, tone = '#FFFFFF',
}: { low: boolean; Icon: typeof Heart; label: string; onPress: () => void; count?: number; on?: boolean; tone?: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={count === undefined ? label : `${label} ${formatInteger(count)}`}
      style={({ pressed }) => ({ width: low ? MARK_WIDTH.lying : MARK_WIDTH.standing, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 3, transform: [{ scale: pressed ? 0.9 : 1 }] })}
    >
      <Icon size={28} color={on ? tone : '#FFFFFF'} fill={on ? tone : 'transparent'} strokeWidth={2} />
      {count !== undefined ? <Label size={11} tracking={0} colour="#FFFFFF">{formatInteger(count)}</Label> : null}
    </Pressable>
  );
}

export function ClipAvatar({ author, size }: { author: CommunityAuthor; size: number }) {
  const source = useAuthedImage(author.profilePhotoUrl);
  const round = { width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: '#FFFFFF' };
  if (source) return <Image accessible={false} source={source} style={[round, { backgroundColor: '#0B4152' }]} />;
  return (
    <View style={[round, { backgroundColor: '#00798A', alignItems: 'center', justifyContent: 'center' }]}>
      <Heading size={size * 0.4} colour="#FFFFFF">{author.displayName.trim().charAt(0).toUpperCase() || 'C'}</Heading>
    </View>
  );
}
