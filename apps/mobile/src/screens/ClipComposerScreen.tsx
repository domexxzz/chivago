/**
 * Posting a clip: film it or choose it, cut it, say something, post it.
 *
 * Two steps and no more. The first is the camera, with what is already on the
 * phone one press away. The second has everything on one page with the post
 * button always in reach, because none of it but the file is required.
 */

import React from 'react';
import { Platform, ScrollView, View, useWindowDimensions } from 'react-native';
import { Clapperboard } from 'lucide-react-native';

import { pick, tooMuch, type PickResult, type Picked } from '../clips/picked.ts';
import { REFUSED } from '../clips/refused.ts';
import { FIRST_SETTINGS, type Settings } from '../clips/studio/settings.ts';
import type { SoundPick } from '../clips/studio/sound-pick.ts';
import { useSongs } from '../clips/studio/use-songs.ts';
import { firstTrim, type Trim } from '../clips/trim.ts';
import { declineName, useUnnamed } from '../clips/unnamed.ts';
import { isBusy, isGoing, useClipUploads, type Upload } from '../clips/uploads.tsx';
import { coverTimes, useClipSource, useCovers } from '../clips/use-clip-source.ts';
import { Button } from '../components/Button.tsx';
import { ClipDetails } from '../components/clips/ClipDetails.tsx';
import { useInert } from '../components/clips/layers.ts';
import { ClipPreview } from '../components/clips/ClipPreview.tsx';
import { CoverRow } from '../components/clips/CoverRow.tsx';
import { NameSheet } from '../components/clips/NameSheet.tsx';
import type { TaggedPlace } from '../components/clips/PlaceSheet.tsx';
import { SoundSwitch } from '../components/clips/SoundSwitch.tsx';
import { ClipStudio, type StudioTools } from '../components/clips/studio/ClipStudio.tsx';
import { TrimBar } from '../components/clips/TrimBar.tsx';
import { PushHeader } from '../components/Shell.tsx';
import { Body } from '../components/Type.tsx';
import { t } from '../i18n/locale.ts';
import { color, gutter } from '../theme/index.ts';

const WIDE_FROM = 820;

type Phase = 'editing' | 'naming';

export function ClipComposerScreen({
  initialCaption = '', sound = null, guest = false, tools, onBack, onSent, onToast, onWatch, onIdeas,
}: {
  /** Words to start with, from a creator's brief. */
  initialCaption?: string;
  /** The song or the sound of a clip they were watching, to film their own to. */
  sound?: SoundPick | null;
  guest?: boolean;
  /** A camera to use in place of the browser's: for a test. */
  tools?: StudioTools;
  onBack: () => void;
  /** It has been handed to the corner to go up, and the composer is done with. */
  onSent: () => void;
  onToast: (message: string) => void;
  onWatch: () => void;
  /** The creator space, for somebody with a phone in their hand and nothing in mind. */
  onIdeas: () => void;
}) {
  const [picked, setPicked] = React.useState<Picked | null>(null);
  const made = React.useRef<Picked | null>(null);
  const [caption, setCaption] = React.useState(initialCaption);
  const [place, setPlace] = React.useState<TaggedPlace | null>(null);
  const [unnamed, settleName] = useUnnamed(guest);
  // Kept up here, so that coming back from the next page finds the camera as it was left.
  const [settings, setSettings] = React.useState<Settings>(FIRST_SETTINGS);
  const songs = useSongs((heard) => setSettings((now) => ({ ...now, sound: heard })), sound);
  const changeSettings = React.useCallback((change: Partial<Settings>) => setSettings((now) => ({ ...now, ...change })), []);
  const use = (film: Picked) => {
    // They went on without it, and need not be told again when they come back to the camera.
    if (songs.lost) songs.giveUp();
    setPicked(film);
  };

  const choose = async (from: 'camera' | 'library', want: 'video' | 'image' | 'either') => {
    const result = await pick(from, want);
    if (result && 'picked' in result) use(result.picked);
    else if (result) onToast(refusal(result));
  };

  /** What the camera made is let go when they go back for another. A minute of it is twenty megabytes. */
  const goBack = () => {
    if (picked && made.current === picked) URL.revokeObjectURL(picked.uri);
    setPicked(null);
  };

  if (!picked) {
    return (
      <ClipStudio
        settings={settings} songs={songs} onSet={changeSettings} guest={guest} tools={tools}
        onClose={onBack} onMade={(film) => { made.current = film; use(film); }}
        onPick={(from, want) => { void choose(from, want); }} onWatch={onWatch} onIdeas={onIdeas}
      />
    );
  }
  return (
    <Editing
      key={picked.uri} picked={picked} guest={guest} unnamed={unnamed} onNameSettled={settleName}
      caption={caption} onCaption={setCaption} place={place} onPlace={setPlace}
      onBack={goBack} onSent={onSent} onToast={onToast}
    />
  );
}

const refusal = (result: Extract<PickResult, { refused: string }>): string => (result.refused === 'permission'
  ? t({ en: 'Allow access to the camera and photos in your settings first.', th: 'อนุญาตให้ใช้กล้องและรูปภาพในการตั้งค่าเครื่องก่อน', zh: '请先在设置中允许访问相机和照片。' })
  : REFUSED.unopened());

const GuestNote = () => (
  <Body size={13} colour="#7A4B00">
    {t({ en: 'You are a guest, so your post stays on this device and is gone when you refresh. Sign in to share it.', th: 'ตอนนี้ใช้แบบผู้เยี่ยมชม โพสต์จะอยู่แค่ในเครื่องนี้และหายเมื่อรีเฟรช เข้าสู่ระบบก่อนถ้าอยากให้คนอื่นเห็น', zh: '你正以访客身份使用，内容仅保存在本机，刷新后消失。登录后即可分享。' })}
  </Body>
);

/** Said on the page where the post button is, because that is when it is decided. */
const OthersNote = () => (
  <Body size={13} colour={color.neutral700}>
    {t({ en: 'Everybody can see what you post. Ask the people in it first, and keep children\'s faces out.', th: 'ทุกคนเห็นสิ่งที่คุณลง ขออนุญาตคนในคลิปก่อน และเลี่ยงการถ่ายติดหน้าเด็ก', zh: '所有人都能看到你发布的内容。请先征得画面中人物的同意，并避免拍到儿童的脸。' })}
  </Body>
);

/** Why Post is off: the last one is still moving, or it is waiting in the corner for them. */
const heldBack = (now: Upload | null): string => (isGoing(now)
  ? t({ en: 'Your last Spark is still going up. Post this one once it is done.', th: 'Spark ก่อนหน้ายังลงไม่เสร็จ รอให้เสร็จก่อนแล้วค่อยลงอันนี้', zh: '上一个 Spark 仍在上传，完成后再发布这一个。' })
  : t({ en: 'Your last Spark is waiting in the top corner. Post it or let it go first.', th: 'Spark ก่อนหน้ารอคุณอยู่ที่มุมบน ลงหรือยกเลิกอันนั้นก่อน', zh: '上一个 Spark 在左上角等你处理，请先发布或放弃。' }));

/** Said under the Post button that it has turned off. */
const StillGoingUp = ({ now }: { now: Upload | null }) => (
  <Body size={13} colour={color.neutral700}>{heldBack(now)}</Body>
);

function Editing({
  picked, guest, unnamed, onNameSettled, caption, onCaption, place, onPlace, onBack, onSent, onToast,
}: {
  picked: Picked; guest: boolean;
  /** The account to ask for a name before this goes up, if it has to be asked. */
  unnamed: string | null; onNameSettled: () => void;
  caption: string; onCaption: (caption: string) => void;
  place: TaggedPlace | null; onPlace: (place: TaggedPlace | null) => void;
  onBack: () => void; onSent: () => void; onToast: (message: string) => void;
}) {
  const wide = useWindowDimensions().width >= WIDE_FROM;
  const { source, opening, film, handOver } = useClipSource(picked);
  const uploads = useClipUploads();
  const busy = isBusy(uploads.now);
  const [cutTo, setCutTo] = React.useState<Trim | null>(null);
  const trim = React.useMemo(() => (source ? cutTo ?? firstTrim(source.duration) : null), [source, cutTo]);
  const covers = useCovers(source, trim);
  const [cover, setCover] = React.useState(0);
  const [muted, setMuted] = React.useState(false);
  const [hold, setHold] = React.useState<{ at: number; dragging: boolean } | null>(null);
  const [length, setLength] = React.useState(picked.duration);
  const [unplayable, setUnplayable] = React.useState(false);
  const [phase, setPhase] = React.useState<Phase>('editing');
  const video = React.useRef<HTMLVideoElement | null>(null);
  const here = React.useRef(true);
  const under = useInert(phase !== 'editing');
  React.useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);

  const asIs = picked.kind === 'video' && opening === 'as-is';
  // Only with the cutter out too: it opens some files the player does not, and turns them into one that plays.
  const refused = !asIs ? null : unplayable ? 'unopened' : tooMuch({ duration: length, size: picked.size });
  const ready = picked.kind === 'image' || (opening !== 'opening' && !refused);

  /**
   * Hands it to the corner and goes. Making it smaller and sending it happen
   * there, so nobody waits on this page for either.
   */
  const post = () => {
    if (isBusy(uploads.now)) { onToast(heldBack(uploads.now)); return; }
    setHold(null);
    const kept = source;
    const started = uploads.start({
      work: {
        picked: { ...picked, duration: length }, source: kept, trim, muted, video: video.current,
        coverAt: trim ? coverTimes(trim)[cover] ?? trim.start : 0,
      },
      body: caption.trim(),
      placeId: place?.id,
      // A clip posted without its sound has no song in it to name.
      sound: muted ? null : picked.sound ?? null,
      thumb: covers[cover]?.uri ?? film[0]?.uri ?? (picked.kind === 'image' ? picked.uri : null),
      release: () => kept?.close(),
    });
    if (!started) return;
    handOver();
    onSent();
  };

  // Somebody who left while the name was being saved has not asked for the clip to go up.
  const postNamed = () => { onNameSettled(); if (here.current) post(); };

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
        <PushHeader context={t({ en: 'New Spark', th: 'ลง Spark', zh: '发布 Spark' })} onBack={onBack} />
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
            <View style={{ gap: 10 }}>
              <OthersNote />
              {guest ? <GuestNote /> : null}
              {busy ? <StillGoingUp now={uploads.now} /> : null}
            </View>
          </View>
        </ScrollView>
        <View style={{ backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#D7ECF2', paddingHorizontal: gutter, paddingTop: 12, paddingBottom: 16 }}>
          <View style={{ width: '100%', maxWidth: wide ? 840 : 480, alignSelf: 'center' }}>
            <Button label="Post" thai="ลงเลย" chinese="发布" disabled={!ready || busy} onPress={() => { if (unnamed) setPhase('naming'); else post(); }} icon={<Clapperboard size={19} color="#FFFFFF" />} />
          </View>
        </View>
      </View>
      {phase === 'naming' && unnamed ? (
        <NameSheet onNamed={postNamed} onSkip={() => { void declineName(unnamed); postNamed(); }} onClose={() => setPhase('editing')} />
      ) : null}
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
