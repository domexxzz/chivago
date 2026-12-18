/**
 * Clips, one to a screen: swipe for the next.
 *
 * Newest first, and nothing cleverer. There is no "for you" here because there
 * is no model of anybody: a person sees what was posted, whom they chose to
 * follow, what they saved, and what they posted themselves.
 */

import React from 'react';
import { Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { ChevronDown, ChevronLeft, ChevronUp, Clapperboard, Volume2, VolumeX } from 'lucide-react-native';
import { songOf, type Bilingual } from '@chivago/core';

import { api, type ClipTab, type CommunityPost } from '../api/client.ts';
import { POST_A_SPARK } from '../clips/names.ts';
import { copyClipLink } from '../clips/share.ts';
import { canHandOver, type JustPosted } from '../clips/story.ts';
import { useClipFeed, type ClipFeed, type ClipList } from '../clips/use-clip-feed.ts';
import { useClipKeys } from '../clips/use-clip-keys.ts';
import { Button } from '../components/Button.tsx';
import { ClipPage, LOW_PAGE, type ClipActions } from '../components/clips/ClipPage.tsx';
import { AuthorSheet, CommentsSheet, MenuSheet } from '../components/clips/ClipSheets.tsx';
import { ShareSheet } from '../components/clips/ShareSheet.tsx';
import { SongSheet } from '../components/clips/SongSheet.tsx';
import { ClipSoundSheet, MusicSoundSheet } from '../components/clips/ClipSoundSheet.tsx';
import type { SoundPick } from '../clips/studio/sound-pick.ts';
import { LIFT, THROUGH } from '../components/clips/layers.ts';
import { LoadingState } from '../components/States.tsx';
import { Body, Heading } from '../components/Type.tsx';
import { t } from '../i18n/locale.ts';

const TABS: { key: ClipTab; label: Bilingual }[] = [
  { key: 'latest', label: { en: 'Latest', th: 'ล่าสุด', zh: '最新' } },
  { key: 'following', label: { en: 'Following', th: 'ติดตาม', zh: '关注' } },
  { key: 'saved', label: { en: 'Saved', th: 'บันทึก', zh: '收藏' } },
  { key: 'mine', label: { en: 'Mine', th: 'ของฉัน', zh: '我的' } },
];

const EMPTY: Record<ClipTab, { title: Bilingual; body: Bilingual }> = {
  latest: {
    title: { en: 'No Sparks yet', th: 'ยังไม่มี Spark', zh: '还没有 Spark' },
    body: { en: 'Film something worth showing and be the first.', th: 'ถ่ายสิ่งที่อยากให้คนอื่นเห็น แล้วเป็นคนแรกที่ลง', zh: '拍下值得分享的瞬间，成为第一个发布的人。' },
  },
  following: {
    title: { en: 'Nobody here yet', th: 'ยังไม่ได้ติดตามใคร', zh: '还没有关注任何人' },
    body: { en: 'Press Follow under a Spark you like and their new ones appear here.', th: 'กดติดตามใต้ Spark ที่ชอบ แล้ว Spark ใหม่ของเขาจะมาอยู่ตรงนี้', zh: '在喜欢的 Spark 下点击关注，新作品会显示在这里。' },
  },
  saved: {
    title: { en: 'Nothing saved', th: 'ยังไม่ได้บันทึกอะไรไว้', zh: '还没有收藏' },
    body: { en: 'Save a Spark to find it again here. Only you can see this list.', th: 'กดบันทึก Spark เพื่อกลับมาดูทีหลัง มีแค่คุณที่เห็นรายการนี้', zh: '收藏 Spark 后可在此再次查看，仅自己可见。' },
  },
  mine: {
    title: { en: 'You have not posted yet', th: 'คุณยังไม่ได้ลง Spark', zh: '你还没有发布内容' },
    body: { en: 'Your Sparks will be kept here.', th: 'Spark ที่คุณลงจะอยู่ตรงนี้', zh: '你发布的 Spark 会显示在这里。' },
  },
};

type Open =
  | { sheet: 'comments' | 'menu' | 'song'; clipId: string }
  | { sheet: 'share'; clipId: string; justPosted?: boolean }
  | { sheet: 'author'; authorId: string }
  | null;

/** Sound stays the way it was left for as long as the app is open. Silent to begin with, as a phone on a ferry should be. */
let soundWanted = false;

/** Past this many either side, a page is an empty box of the right height. */
const DRAWN_EACH_SIDE = 2;
const NEARLY_OUT = 3;
const WIDE_FROM = 640;

/**
 * A phone-shaped column in the middle of a wide screen, or the whole of a
 * narrow one. A phone on its side is wide too, but a column cut from its
 * height is thinner than the row of marks on it, so that takes the whole width.
 */
export const pageWidth = ({ width, height }: { width: number; height: number }): number =>
  (width >= WIDE_FROM && height >= LOW_PAGE ? Math.min(width, Math.round((height * 9) / 16)) : width);

export function ClipsScreen({
  startId = null, justPosted = null, onOffered, footUnder = 0, footClear = 0, onBack, onCreate, onToast, onOpenPlace, onUseSound,
}: {
  /** The clip to open on: one just posted, or one in a shared link. */
  startId?: string | null;
  /** The clip somebody has come here from posting. Its way into a story opens by itself, once. */
  justPosted?: JustPosted | null;
  /** That has been seen to, so coming back to this page must not bring it up again. */
  onOffered?: () => void;
  /** How much of the page's foot runs on under the bar. The clips end above it, and the dark shows in the bar's dip. */
  footUnder?: number;
  /** How far over the bar's edge the round button stands. */
  footClear?: number;
  onBack: () => void;
  onCreate: () => void;
  onToast: (message: string) => void;
  onOpenPlace: (placeId: string, fromClip: string) => void;
  /** Film to the song, or the sound, of the clip on the page. Left out where the app cannot. */
  onUseSound?: (pick: SoundPick, fromClip: string) => void;
}) {
  const [list, setList] = React.useState<ClipList>({ tab: 'latest' });
  const [first, setFirst] = React.useState(startId);
  const [fresh] = React.useState(justPosted);
  // Waits for the clip to load. Where the phone has no sheet to open, all there would be is a file to save, and nobody asked for one.
  const [open, setOpen] = React.useState<Open>(() => (fresh && canHandOver() ? { sheet: 'share', clipId: fresh.id, justPosted: true } : null));
  React.useEffect(() => { if (fresh) onOffered?.(); }, []);
  const [sound, setSoundState] = React.useState(soundWanted);
  const setSound = React.useCallback((on: boolean) => { soundWanted = on; setSoundState(on); }, []);
  const feed = useClipFeed(list, first, onToast, () => onToast(t({ en: 'That Spark is no longer here.', th: 'Spark นั้นถูกลบไปแล้ว', zh: '该 Spark 已不存在。' })));
  const show = (next: ClipList, clipId: string | null = null) => { setOpen(null); setFirst(clipId); setList(next); };
  const opened = open && open.sheet !== 'author' ? feed.clips.find((clip) => clip.id === open.clipId) : undefined;
  const heard = open?.sheet === 'song' && opened ? soundOfClip(opened) : null;

  return (
    <View style={{ flex: 1, backgroundColor: '#04141C', paddingBottom: footUnder }}>
      {feed.clips.length > 0 ? (
        <Reel
          key={`${'tab' in list ? list.tab : list.author}:${first ?? ''}`}
          feed={feed} footClear={footClear} sound={sound} setSound={setSound} covered={opened !== undefined || open?.sheet === 'author'}
          onOpen={setOpen} onOpenPlace={onOpenPlace} onUseSound={onUseSound}
        />
      ) : (
        <Nothing list={list} loading={feed.loading} error={feed.error} onRetry={feed.reload} onCreate={onCreate} />
      )}
      <TopLine
        list={list} sound={sound} hasClips={feed.clips.length > 0}
        onBack={'tab' in list ? onBack : () => show({ tab: 'latest' })}
        onTab={(tab) => show({ tab })} onSound={() => setSound(!sound)}
      />
      {open?.sheet === 'comments' && opened ? (
        <CommentsSheet clip={opened} onSend={(body) => feed.comment(opened, body)} onClose={() => setOpen(null)} />
      ) : null}
      {open?.sheet === 'menu' && opened ? (
        <MenuSheet clip={opened} onClose={() => setOpen(null)} {...menuActions(opened, feed, onToast, () => setOpen(null))} />
      ) : null}
      {open?.sheet === 'share' && opened ? (
        <ShareSheet
          clip={opened} justPosted={open.justPosted} file={fresh?.id === opened.id ? fresh.file : null}
          onShared={() => feed.shared(opened)} onToast={onToast} onClose={() => setOpen(null)}
        />
      ) : null}
      {heard && opened && 'song' in heard ? (
        <SongSheet song={heard.song} onUse={onUseSound && (() => onUseSound(heard, opened.id))} onToast={onToast} onClose={() => setOpen(null)} />
      ) : null}
      {heard && opened && 'clip' in heard ? (
        <ClipSoundSheet sound={heard.clip} onUse={onUseSound && (() => onUseSound(heard, opened.id))} onClose={() => setOpen(null)} />
      ) : null}
      {heard && opened && 'music' in heard ? (
        <MusicSoundSheet track={heard.music} onUse={onUseSound && (() => onUseSound(heard, opened.id))} onClose={() => setOpen(null)} />
      ) : null}
      {open?.sheet === 'author' ? (
        <AuthorSheet
          authorId={open.authorId}
          onFollow={() => feed.follow(open.authorId)}
          onOpenClip={(clip, author) => show({ author: author.id, name: author.displayName }, clip.id)}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </View>
  );
}

const sayCopied = (copied: boolean, onToast: (message: string) => void) => onToast(copied
  ? t({ en: 'Link copied.', th: 'คัดลอกลิงก์แล้ว', zh: '链接已复制。' })
  : t({ en: 'There is no link to share for this one.', th: 'Spark นี้ยังไม่มีลิงก์ให้แชร์ เพราะอยู่ในเครื่องนี้เท่านั้น', zh: '该 Spark 仅保存在本机，没有可分享的链接。' }));

function menuActions(clip: CommunityPost, feed: ClipFeed, onToast: (message: string) => void, close: () => void) {
  return {
    onCopyLink: () => { void copyClipLink(clip).then((how) => { close(); sayCopied(how === 'copied', onToast); }); },
    onDelete: async () => {
      const result = await api.deleteCommunityPost(clip.id);
      if (!result.ok) { onToast(result.error); return; }
      close();
      feed.remove(clip.id);
      onToast(t({ en: 'Deleted.', th: 'ลบแล้ว', zh: '已删除。' }));
    },
    onReport: async (reason: Parameters<typeof api.reportCommunityPost>[1]) => {
      const result = await api.reportCommunityPost(clip.id, reason);
      if (!result.ok) { onToast(result.error); return; }
      close();
      feed.remove(clip.id);
      onToast(t({ en: 'Reported. You will not see it again, and the team will look.', th: 'ส่งรายงานแล้ว คุณจะไม่เห็นโพสต์นี้อีก และทีมงานจะตรวจสอบ', zh: '已举报。你不会再看到它，团队会进行审核。' }));
    },
  };
}

function Reel({
  feed, footClear, sound, setSound, covered, onOpen, onOpenPlace, onUseSound,
}: {
  feed: ClipFeed;
  footClear: number;
  sound: boolean;
  setSound: (on: boolean) => void;
  /** A sheet is over it, so the keys belong to the sheet. */
  covered: boolean;
  onOpen: (open: Open) => void;
  onOpenPlace: (placeId: string, fromClip: string) => void;
  onUseSound?: (pick: SoundPick, fromClip: string) => void;
}) {
  const window = useWindowDimensions();
  const [box, setBox] = React.useState({ width: window.width, height: window.height });
  const [at, setAt] = React.useState(0);
  const [paused, setPaused] = React.useState(false);
  const scroller = React.useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const { clips, next, loadMore } = feed;
  const active = Math.min(at, clips.length - 1);
  const wide = box.width >= WIDE_FROM;
  const width = pageWidth(box);

  React.useEffect(() => { if (next && active >= clips.length - NEARLY_OUT) loadMore(); }, [active, clips.length, next]);
  React.useEffect(() => { setPaused(false); }, [active]);

  const goTo = (index: number) => {
    if (index < 0 || index >= clips.length) return;
    scroller.current?.scrollTo?.({ y: index * box.height, animated: true });
  };
  useClipKeys(!covered, {
    next: () => goTo(active + 1), previous: () => goTo(active - 1),
    pause: () => setPaused((v) => !v), sound: () => setSound(!sound), like: () => feed.like(clips[active]!),
  });
  const onSoundRefused = React.useCallback(() => setSound(false), [setSound]);

  return (
    <View
      style={{ flex: 1, alignItems: 'center' }}
      onLayout={({ nativeEvent: { layout } }) => { if (layout.height > 0) setBox({ width: layout.width, height: layout.height }); }}
    >
      <ScrollView
        ref={scroller}
        pagingEnabled
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={50}
        onScroll={({ nativeEvent }) => setAt(Math.max(0, Math.round(nativeEvent.contentOffset.y / box.height)))}
        style={{ width, flexGrow: 0, height: box.height }}
      >
        {clips.map((clip, i) => (Math.abs(i - active) > DRAWN_EACH_SIDE ? (
          <View key={clip.id} style={{ height: box.height, width }} />
        ) : (
          <ClipPage
            key={clip.id} clip={clip} height={box.height} width={width} near={Math.abs(i - active) <= 1} footClear={footClear}
            playback={{ active: i === active, paused, sound, onSoundRefused }}
            actions={pageActions(clip, { feed, onOpen, onOpenPlace, onUseSound, onTogglePause: () => setPaused((v) => !v) })}
          />
        )))}
      </ScrollView>
      {wide && clips.length > 1 ? (
        <View style={[THROUGH, { position: 'absolute', right: 20, top: 0, bottom: 0, justifyContent: 'center', gap: 12 }]}>
          <Round label={t({ en: 'Previous Spark', th: 'Spark ก่อนหน้า', zh: '上一个 Spark' })} off={active === 0} onPress={() => goTo(active - 1)}><ChevronUp size={24} color="#FFFFFF" /></Round>
          <Round label={t({ en: 'Next Spark', th: 'Spark ถัดไป', zh: '下一个 Spark' })} off={active >= clips.length - 1} onPress={() => goTo(active + 1)}><ChevronDown size={24} color="#FFFFFF" /></Round>
        </View>
      ) : null}
    </View>
  );
}

/** What somebody watching may film one of theirs to: the song of ours in it, the track of Epidemic Sound's, or a clip's own sound. */
function soundOfClip(clip: CommunityPost): SoundPick | null {
  const song = songOf(clip.sound);
  if (song) return { song };
  if (clip.music) return { music: clip.music };
  return clip.originalSound ? { clip: clip.originalSound } : null;
}

function pageActions(clip: CommunityPost, { feed, onOpen, onOpenPlace, onUseSound, onTogglePause }: {
  feed: ClipFeed; onOpen: (open: Open) => void;
  onOpenPlace: (placeId: string, fromClip: string) => void; onTogglePause: () => void;
  onUseSound?: (pick: SoundPick, fromClip: string) => void;
}): ClipActions {
  const heard = soundOfClip(clip);
  return {
    onTogglePause,
    onLike: () => feed.like(clip),
    onSave: () => feed.save(clip),
    onFollow: () => { void feed.follow(clip.author.id); },
    onComments: () => onOpen({ sheet: 'comments', clipId: clip.id }),
    onMore: () => onOpen({ sheet: 'menu', clipId: clip.id }),
    onAuthor: () => onOpen({ sheet: 'author', authorId: clip.author.id }),
    onPlace: () => { if (clip.place) onOpenPlace(clip.place.id, clip.id); },
    onSong: () => onOpen({ sheet: 'song', clipId: clip.id }),
    onUseSound: heard && onUseSound ? () => onUseSound(heard, clip.id) : undefined,
    onShare: () => onOpen({ sheet: 'share', clipId: clip.id }),
  };
}

function Round({ label, off, onPress, children }: { label: string; off: boolean; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable
      onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.16)', opacity: off ? 0.35 : 1 })}
    >
      {children}
    </Pressable>
  );
}

const CORNER = { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' } as const;

function TopLine({
  list, sound, hasClips, onBack, onTab, onSound,
}: {
  list: ClipList; sound: boolean; hasClips: boolean;
  onBack: () => void; onTab: (tab: ClipTab) => void; onSound: () => void;
}) {
  return (
    <View style={[THROUGH, { position: 'absolute', top: 0, left: 0, right: 0, paddingTop: 6, paddingHorizontal: 4, flexDirection: 'row', alignItems: 'center' }]}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={t({ en: 'Back', th: 'กลับ', zh: '返回' })} style={CORNER}>
        <ChevronLeft size={28} color="#FFFFFF" />
      </Pressable>
      <View style={[THROUGH, { flex: 1, alignItems: 'center' }]}>
        {'tab' in list ? (
          <View accessibilityRole="tablist" style={{ flexDirection: 'row' }}>
            {TABS.map(({ key, label }) => {
              const on = list.tab === key;
              return (
                <Pressable
                  key={key} onPress={() => onTab(key)} accessibilityRole="tab" aria-selected={on} accessibilityLabel={t(label)}
                  style={{ minHeight: 44, paddingHorizontal: 9, justifyContent: 'center', alignItems: 'center' }}
                >
                  <Body size={14} colour="#FFFFFF" style={{ ...LIFT, fontWeight: on ? '700' : '400', opacity: on ? 1 : 0.78 }}>{t(label)}</Body>
                  <View style={{ height: 2.5, width: 20, borderRadius: 2, backgroundColor: on ? '#FFFFFF' : 'transparent' }} />
                </Pressable>
              );
            })}
          </View>
        ) : <Heading size={16} colour="#FFFFFF" style={LIFT}>{list.name}</Heading>}
      </View>
      {hasClips ? (
        <Pressable
          onPress={onSound} accessibilityRole="button" style={CORNER}
          accessibilityLabel={sound ? t({ en: 'Turn sound off', th: 'ปิดเสียง', zh: '关闭声音' }) : t({ en: 'Turn sound on', th: 'เปิดเสียง', zh: '打开声音' })}
        >
          {sound ? <Volume2 size={23} color="#FFFFFF" /> : <VolumeX size={23} color="#FFFFFF" />}
        </Pressable>
      ) : <View style={CORNER} />}
    </View>
  );
}

function Nothing({
  list, loading, error, onRetry, onCreate,
}: { list: ClipList; loading: boolean; error: string | null; onRetry: () => void; onCreate: () => void }) {
  const words = EMPTY['tab' in list ? list.tab : 'latest'];
  if (loading) return <View style={{ flex: 1, justifyContent: 'center' }}><LoadingState /></View>;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 8 }}>
      <Clapperboard size={40} color="#9BE7FF" strokeWidth={1.6} />
      <Heading size={20} colour="#FFFFFF" style={{ textAlign: 'center', marginTop: 6 }}>
        {error ? t({ en: 'Sparks did not load', th: 'โหลด Sparks ไม่สำเร็จ', zh: 'Sparks 加载失败' }) : t(words.title)}
      </Heading>
      <Body size={14} colour="#CFE6EE" style={{ textAlign: 'center', maxWidth: 320 }}>{error ?? t(words.body)}</Body>
      <View style={{ marginTop: 14, minWidth: 190 }}>
        {error
          ? <Button label="Try again" thai="ลองอีกครั้ง" chinese="重试" icon={null} onPress={onRetry} />
          : <Button label={POST_A_SPARK.en} thai={POST_A_SPARK.th} chinese={POST_A_SPARK.zh} icon={null} onPress={onCreate} />}
      </View>
    </View>
  );
}
