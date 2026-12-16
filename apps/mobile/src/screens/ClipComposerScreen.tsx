/**
 * Posting a clip: choose it, cut it, say something, post it.
 *
 * Two steps and no more. The first is one decision, film or choose. The second
 * has everything on one page with the post button always in reach, because
 * none of it but the file is required.
 */

import React from 'react';
import { Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Camera, Clapperboard, ImagePlus, Lightbulb, SquarePlay } from 'lucide-react-native';

import { api, type CommunityPost } from '../api/client.ts';
import { canFilmHere, pick, tooMuch, type PickResult, type Picked } from '../clips/picked.ts';
import { preparePost, type ReadyPost } from '../clips/post-clip.ts';
import { firstTrim, type Trim } from '../clips/trim.ts';
import { declineName, useUnnamed } from '../clips/unnamed.ts';
import { coverTimes, useClipSource, useCovers } from '../clips/use-clip-source.ts';
import { Button } from '../components/Button.tsx';
import { ClipDetails } from '../components/clips/ClipDetails.tsx';
import { useInert } from '../components/clips/layers.ts';
import { ClipPreview } from '../components/clips/ClipPreview.tsx';
import { CoverRow } from '../components/clips/CoverRow.tsx';
import { NameSheet } from '../components/clips/NameSheet.tsx';
import type { TaggedPlace } from '../components/clips/PlaceSheet.tsx';
import { QuietSheet, Sending } from '../components/clips/Sending.tsx';
import { SoundSwitch } from '../components/clips/SoundSwitch.tsx';
import { TrimBar } from '../components/clips/TrimBar.tsx';
import { PushHeader } from '../components/Shell.tsx';
import { Body, Heading } from '../components/Type.tsx';
import { t } from '../i18n/locale.ts';
import { color, gutter, shadow } from '../theme/index.ts';

const WIDE_FROM = 820;

type Phase = { is: 'editing' } | { is: 'naming' } | { is: 'making'; part: number } | { is: 'sending' } | { is: 'quiet'; ready: ReadyPost };

export function ClipComposerScreen({
  initialCaption = '', guest = false, onBack, onPosted, onToast, onWatch, onIdeas,
}: {
  /** Words to start with, from a creator's brief. */
  initialCaption?: string;
  guest?: boolean;
  onBack: () => void;
  onPosted: (post: CommunityPost) => void;
  onToast: (message: string) => void;
  onWatch: () => void;
  /** The creator space, for somebody with a phone in their hand and nothing in mind. */
  onIdeas: () => void;
}) {
  const [picked, setPicked] = React.useState<Picked | null>(null);
  const [caption, setCaption] = React.useState(initialCaption);
  const [place, setPlace] = React.useState<TaggedPlace | null>(null);
  const [unnamed, settleName] = useUnnamed(guest);

  const choose = async (from: 'camera' | 'library', want: 'video' | 'image' | 'either') => {
    const result = await pick(from, want);
    if (result && 'picked' in result) setPicked(result.picked);
    else if (result) onToast(refusal(result));
  };

  if (!picked) return <Choosing guest={guest} onBack={onBack} onChoose={choose} onWatch={onWatch} onIdeas={onIdeas} />;
  return (
    <Editing
      key={picked.uri} picked={picked} guest={guest} unnamed={unnamed} onNameSettled={settleName}
      caption={caption} onCaption={setCaption} place={place} onPlace={setPlace}
      onBack={() => setPicked(null)} onPosted={onPosted} onToast={onToast}
    />
  );
}

const unopened = () => t({ en: 'That file could not be opened. Choose another.', th: 'เปิดไฟล์นี้ไม่ได้ ลองเลือกไฟล์อื่น', zh: '无法打开该文件，请选择其他文件。' });
const refusal = (result: Extract<PickResult, { refused: string }>): string => (result.refused === 'permission'
  ? t({ en: 'Allow access to the camera and photos in your settings first.', th: 'อนุญาตให้ใช้กล้องและรูปภาพในการตั้งค่าเครื่องก่อน', zh: '请先在设置中允许访问相机和照片。' })
  : unopened());

function Choosing({
  guest, onBack, onChoose, onWatch, onIdeas,
}: {
  guest: boolean; onBack: () => void; onWatch: () => void; onIdeas: () => void;
  onChoose: (from: 'camera' | 'library', want: 'video' | 'image' | 'either') => Promise<void>;
}) {
  return (
    <View style={{ flex: 1, backgroundColor: '#EDF6F9' }}>
      <PushHeader context={t({ en: 'New clip', th: 'ลงคลิป', zh: '发布短片' })} onBack={onBack} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, width: '100%', maxWidth: 520, alignSelf: 'center', padding: gutter, paddingTop: 28, paddingBottom: 40 }}>
        <Heading size={28}>{t({ en: 'What did you see today?', th: 'วันนี้เจออะไรมา', zh: '今天看到了什么？' })}</Heading>
        <Body size={14} colour={color.neutral700} style={{ marginTop: 6 }}>
          {t({ en: 'A clip up to a minute, or a photo. Longer ones can be cut on the next page.', th: 'คลิปยาวไม่เกิน 1 นาที หรือรูปก็ได้ ยาวกว่านั้นตัดได้ในหน้าถัดไป', zh: '短片不超过一分钟，也可以是照片。更长的视频可在下一页剪辑。' })}
        </Body>
        <View style={{ gap: 12, marginTop: 24 }}>
          {canFilmHere() ? (
            <BigChoice primary Icon={Camera} label={t({ en: 'Film now', th: 'ถ่ายตอนนี้', zh: '现在拍摄' })} onPress={() => { void onChoose('camera', 'video'); }} />
          ) : null}
          <BigChoice primary={!canFilmHere()} Icon={ImagePlus} label={t({ en: 'Choose a clip or photo', th: 'เลือกคลิปหรือรูปจากเครื่อง', zh: '从设备选择短片或照片' })} onPress={() => { void onChoose('library', 'either'); }} />
        </View>
        <View style={{ marginTop: 22, gap: 2 }}>
          <Quiet Icon={Lightbulb} label={t({ en: 'No idea what to film? See the briefs', th: 'ยังไม่รู้จะถ่ายอะไร ดูโจทย์ถ่ายคลิป', zh: '不知道拍什么？看看拍摄主题' })} onPress={onIdeas} />
          <Quiet Icon={SquarePlay} label={t({ en: 'Watch what others posted', th: 'ดูคลิปที่คนอื่นลง', zh: '看看其他人的作品' })} onPress={onWatch} />
        </View>
        <View style={{ flex: 1, minHeight: 24 }} />
        <Body size={13} colour={color.neutral700}>
          {t({ en: 'Everybody can see what you post. Ask the people in it first, and keep children\'s faces out.', th: 'ทุกคนเห็นสิ่งที่คุณลง ขออนุญาตคนในคลิปก่อน และเลี่ยงการถ่ายติดหน้าเด็ก', zh: '所有人都能看到你发布的内容。请先征得画面中人物的同意，并避免拍到儿童的脸。' })}
        </Body>
        {guest ? <GuestNote /> : null}
      </ScrollView>
    </View>
  );
}

const GuestNote = () => (
  <Body size={13} colour="#7A4B00" style={{ marginTop: 10 }}>
    {t({ en: 'You are a guest, so your post stays on this device and is gone when you refresh. Sign in to share it.', th: 'ตอนนี้ใช้แบบผู้เยี่ยมชม โพสต์จะอยู่แค่ในเครื่องนี้และหายเมื่อรีเฟรช เข้าสู่ระบบก่อนถ้าอยากให้คนอื่นเห็น', zh: '你正以访客身份使用，内容仅保存在本机，刷新后消失。登录后即可分享。' })}
  </Body>
);

function BigChoice({ Icon, label, onPress, primary = false }: { Icon: typeof Camera; label: string; onPress: () => void; primary?: boolean }) {
  const ink = primary ? '#FFFFFF' : '#005BBB';
  return (
    <Pressable
      onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [shadow.card, {
        minHeight: primary ? 132 : 84, borderRadius: 24, padding: 20, justifyContent: 'space-between', gap: 14,
        flexDirection: primary ? 'column' : 'row', alignItems: primary ? 'flex-start' : 'center',
        backgroundColor: primary ? (pressed ? '#004A99' : '#005BBB') : (pressed ? '#E4F0FA' : '#FFFFFF'),
      }]}
    >
      <Icon size={primary ? 34 : 26} color={ink} strokeWidth={1.8} />
      <Heading size={primary ? 20 : 17} colour={ink} style={primary ? undefined : { flex: 1 }}>{label}</Heading>
    </Pressable>
  );
}

function Quiet({ Icon, label, onPress }: { Icon: typeof Camera; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10, opacity: pressed ? 0.6 : 1 })}>
      <Icon size={19} color="#00697A" />
      <Body size={14} colour="#00566A" style={{ flex: 1 }}>{label}</Body>
    </Pressable>
  );
}

const REFUSED = {
  unopened,
  failed: () => t({ en: 'This clip could not be made smaller. Try once more, or choose another.', th: 'ย่อคลิปนี้ไม่สำเร็จ ลองอีกครั้งหรือเลือกคลิปอื่น', zh: '压缩失败，请重试或选择其他短片。' }),
  long: () => t({ en: 'This browser cannot cut clips. Choose one of a minute or less.', th: 'เบราว์เซอร์นี้ตัดคลิปไม่ได้ เลือกคลิปที่ยาวไม่เกิน 1 นาที', zh: '此浏览器无法剪辑，请选择一分钟以内的短片。' }),
  large: () => t({ en: 'This file is over 25 MB and cannot be made smaller here. Choose a smaller one.', th: 'ไฟล์นี้ใหญ่เกิน 25 MB และเครื่องนี้ย่อให้ไม่ได้ เลือกไฟล์ที่เล็กกว่านี้', zh: '文件超过 25 MB，此设备无法压缩，请选择更小的文件。' }),
};

function Editing({
  picked, guest, unnamed, onNameSettled, caption, onCaption, place, onPlace, onBack, onPosted, onToast,
}: {
  picked: Picked; guest: boolean;
  /** The account to ask for a name before this goes up, if it has to be asked. */
  unnamed: string | null; onNameSettled: () => void;
  caption: string; onCaption: (caption: string) => void;
  place: TaggedPlace | null; onPlace: (place: TaggedPlace | null) => void;
  onBack: () => void; onPosted: (post: CommunityPost) => void; onToast: (message: string) => void;
}) {
  const wide = useWindowDimensions().width >= WIDE_FROM;
  const { source, opening, film } = useClipSource(picked);
  const [cutTo, setCutTo] = React.useState<Trim | null>(null);
  const trim = React.useMemo(() => (source ? cutTo ?? firstTrim(source.duration) : null), [source, cutTo]);
  const covers = useCovers(source, trim);
  const [cover, setCover] = React.useState(0);
  const [muted, setMuted] = React.useState(false);
  const [hold, setHold] = React.useState<{ at: number; dragging: boolean } | null>(null);
  const [length, setLength] = React.useState(picked.duration);
  const [unplayable, setUnplayable] = React.useState(false);
  const [phase, setPhase] = React.useState<Phase>({ is: 'editing' });
  const video = React.useRef<HTMLVideoElement | null>(null);
  const work = React.useRef<AbortController | null>(null);
  const here = React.useRef(true);
  const running = React.useRef(false);
  const under = useInert(phase.is !== 'editing');
  React.useEffect(() => {
    here.current = true;
    return () => { here.current = false; work.current?.abort(); };
  }, []);

  const asIs = picked.kind === 'video' && opening === 'as-is';
  // Only with the cutter out too: it opens some files the player does not, and turns them into one that plays.
  const refused = !asIs ? null : unplayable ? 'unopened' : tooMuch({ duration: length, size: picked.size });
  const ready = picked.kind === 'image' || (opening !== 'opening' && !refused);

  const send = async ({ media, cover: picture }: ReadyPost) => {
    setPhase({ is: 'sending' });
    const result = await api.createCommunityPost({ body: caption.trim(), media, cover: picture, placeId: place?.id });
    if (result.ok) {
      onToast(t({ en: 'Posted.', th: 'ลงแล้ว', zh: '已发布。' }));
      // Somebody who left while it went up is told, and stays where they went.
      if (here.current) onPosted(result.data);
      return;
    }
    setPhase({ is: 'editing' });
    onToast(result.error);
  };

  const post = async () => {
    const abort = new AbortController();
    work.current = abort;
    setHold(null);
    setPhase({ is: 'making', part: 0 });
    const made = await preparePost({
      picked: { ...picked, duration: length }, source, trim, muted, video: video.current, signal: abort.signal,
      coverAt: trim ? coverTimes(trim)[cover] ?? trim.start : 0,
      onProgress: (part) => setPhase((now) => (now.is === 'making' ? { is: 'making', part } : now)),
    });
    if ('refused' in made) {
      setPhase({ is: 'editing' });
      if (made.refused !== 'cancelled') onToast(REFUSED[made.refused]());
      return;
    }
    if (made.soundLost) { setPhase({ is: 'quiet', ready: made }); return; }
    await send(made);
  };

  /** One at a time. The overlay stops a thumb, and Enter on the button under it would post twice. */
  const once = (run: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    void run().finally(() => { running.current = false; });
  };

  // Somebody who left while the name was being saved has not asked for the clip to go up.
  const postNamed = () => { onNameSettled(); if (here.current) once(post); };

  const tools = (
    <>
      {picked.kind === 'video' && opening === 'opening' ? <Body size={13} colour={color.neutral600}>{t({ en: 'Opening the clip…', th: 'กำลังเปิดคลิป…', zh: '正在打开短片…' })}</Body> : null}
      {source && trim ? (
        <>
          <TrimBar trim={trim} duration={source.duration} film={film} onChange={setCutTo} onHold={(at) => setHold({ at, dragging: true })} onRelease={() => setHold(null)} />
          <CoverRow choices={covers} chosen={cover} onChoose={(i) => { setCover(i); setHold({ at: coverTimes(trim)[i] ?? trim.start, dragging: false }); }} />
          {source.hasSound ? <SoundSwitch on={!muted} onChange={(on) => { setMuted(!on); setHold(null); }} /> : null}
        </>
      ) : null}
      {asIs ? <AsIsNote refused={refused} /> : null}
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#EDF6F9' }}>
      <View ref={under} style={{ flex: 1 }}>
        <PushHeader context={picked.kind === 'image' ? t({ en: 'New photo', th: 'ลงรูป', zh: '发布照片' }) : t({ en: 'New clip', th: 'ลงคลิป', zh: '发布短片' })} onBack={onBack} />
        <ScrollView
          style={{ flex: 1 }} keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ width: '100%', maxWidth: wide ? 880 : 520, alignSelf: 'center', padding: gutter, paddingBottom: 28, gap: wide ? 36 : 22, flexDirection: wide ? 'row' : 'column' }}
        >
          <View style={{ width: wide ? 320 : 196, alignSelf: wide ? 'flex-start' : 'center' }}>
            <ClipPreview picked={picked} trim={trim} muted={muted} hold={hold} onLetGo={() => setHold(null)} video={video} onDuration={setLength} onUnreadable={() => setUnplayable(true)} />
          </View>
          <View style={{ flex: wide ? 1 : undefined, minWidth: 0, gap: 22 }}>
            {tools}
            <ClipDetails caption={caption} onCaption={onCaption} place={place} onPlace={onPlace} />
            {guest ? <GuestNote /> : null}
          </View>
        </ScrollView>
        <View style={{ backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#D7ECF2', paddingHorizontal: gutter, paddingTop: 12, paddingBottom: 16 }}>
          <View style={{ width: '100%', maxWidth: wide ? 840 : 480, alignSelf: 'center' }}>
            <Button label="Post" thai="ลงเลย" chinese="发布" disabled={!ready} onPress={() => { if (unnamed) setPhase({ is: 'naming' }); else once(post); }} icon={<Clapperboard size={19} color="#FFFFFF" />} />
          </View>
        </View>
      </View>
      {phase.is === 'making' ? <Sending part={picked.kind === 'video' && source ? phase.part : null} onCancel={() => work.current?.abort()} /> : null}
      {phase.is === 'sending' ? <Sending part={null} /> : null}
      {phase.is === 'naming' && unnamed ? (
        <NameSheet onNamed={postNamed} onSkip={() => { void declineName(unnamed); postNamed(); }} onClose={() => setPhase({ is: 'editing' })} />
      ) : null}
      {phase.is === 'quiet' ? <QuietSheet onPost={() => once(() => send(phase.ready))} onClose={() => setPhase({ is: 'editing' })} /> : null}
    </View>
  );
}

function AsIsNote({ refused }: { refused: 'unopened' | 'long' | 'large' | null }) {
  if (refused) return <Body size={14} colour="#B3261E">{REFUSED[refused]()}</Body>;
  // A phone's own editor has already been offered, so there is nothing to apologise for.
  if (Platform.OS !== 'web') return null;
  return (
    <Body size={13} colour={color.neutral700}>
      {t({ en: 'This device cannot cut the clip, so all of it is posted. The cover is the frame showing above.', th: 'เครื่องนี้ตัดคลิปไม่ได้ จึงจะลงทั้งคลิป หน้าปกคือภาพที่เห็นอยู่ด้านบน', zh: '此设备无法剪辑，将发布完整短片，封面为上方显示的画面。' })}
    </Body>
  );
}
