/**
 * The camera page: the first step of posting a clip.
 *
 * Laid out like the cameras people already film with, so nobody has to learn
 * it: the sound above, the tools down the right, the kinds of clip at the foot
 * of the picture, the effects either side of the big button, and what is
 * already on the phone below. What is made here goes to the next page as a
 * file, the same as one chosen from the phone.
 *
 * Nothing is sent from this page, and the camera is off whenever it is not
 * being looked through.
 */

import React from 'react';
import { View } from 'react-native';

import { canFilmHere, type Picked } from '../../../clips/picked.ts';
import { howManyCameras } from '../../../clips/studio/camera.ts';
import { effectAt } from '../../../clips/studio/effects.ts';
import { ROWS, planPage } from '../../../clips/studio/frame.ts';
import { modeOf } from '../../../clips/studio/modes.ts';
import { makeRig, type MakeRig } from '../../../clips/studio/rig.ts';
import type { Settings } from '../../../clips/studio/settings.ts';
import { drawTextCard, paperAt, type Paper } from '../../../clips/studio/text-card.ts';
import type { Songs } from '../../../clips/studio/use-songs.ts';
import { isSeeing, photoOf, useStudio, type Trouble } from '../../../clips/studio/use-studio.ts';
import { t } from '../../../i18n/locale.ts';
import { THROUGH } from '../layers.ts';
import { FootRow, type StudioTab } from './FootRow.tsx';
import { CreatePanel, LivePanel } from './Panels.tsx';
import { Overlays } from './Overlays.tsx';
import { DropSheet, LayoutSheet, ScriptSheet } from './Sheets.tsx';
import { ShutterRow } from './ShutterRow.tsx';
import { SoundSheet } from './SoundSheet.tsx';
import { Stage } from './Stage.tsx';
import { ModeRow } from './ModeRow.tsx';
import { TextCard } from './TextCard.tsx';
import { ToolRail } from './ToolRail.tsx';
import { TopRow } from './TopRow.tsx';

/** What only a browser has. A test hands in its own. */
export interface StudioTools {
  makeRig: MakeRig;
  drawCard: (words: string, paper: Paper) => Promise<Blob>;
  cameras: () => Promise<number>;
  /** There is a page to draw and film on. The phone app has none yet, and there this hands over to the phone's camera. */
  able: boolean;
}
export const BROWSER_TOOLS: StudioTools = { makeRig, drawCard: drawTextCard, cameras: howManyCameras, able: typeof document !== 'undefined' };

export interface ClipStudioProps {
  settings: Settings;
  songs: Songs;
  onSet: (change: Partial<Settings>) => void;
  guest: boolean;
  tools?: StudioTools;
  onClose: () => void;
  onMade: (made: Picked) => void;
  /** The phone's own camera, or what is already on it. */
  onPick: (from: 'camera' | 'library', want: 'video' | 'image' | 'either') => void;
  onIdeas: () => void;
  onWatch: () => void;
}

type Panel = 'sound' | 'script' | 'layout' | 'drop' | 'leave' | null;
const HINT_MS = 1900;
/** For the words that say what to do next. */
const LONG_HINT_MS = 4500;
/** A phone held sideways has no room for the note to a guest. The next page says it again. */
const ROOM_FOR_A_NOTE = 340;

function useHint(): [string | null, (words: string, ms?: number) => void] {
  const [hint, setHint] = React.useState<{ words: string; ms: number } | null>(null);
  React.useEffect(() => {
    if (!hint) return undefined;
    const timer = setTimeout(() => setHint(null), hint.ms);
    return () => clearTimeout(timer);
  }, [hint]);
  return [hint?.words ?? null, React.useCallback((words: string, ms = HINT_MS) => setHint({ words, ms }), [])];
}

const TROUBLE: Record<Trouble, () => string> = {
  short: () => t({ en: 'Film for at least a second', th: 'ถ่ายอย่างน้อย 1 วินาที', zh: '请至少拍摄一秒' }),
  start: () => t({ en: 'Filming did not start. Please try again.', th: 'เริ่มถ่ายไม่ได้ ลองกดอีกครั้ง', zh: '无法开始拍摄，请重试。' }),
  lost: () => t({ en: 'That was not saved. Please film it again.', th: 'บันทึกไม่สำเร็จ ลองถ่ายใหม่อีกครั้ง', zh: '保存失败，请重新拍摄。' }),
};

export function ClipStudio({ settings: set, songs, onSet, guest, tools = BROWSER_TOOLS, onClose, onMade, onPick, onIdeas, onWatch }: ClipStudioProps) {
  const [page, setPage] = React.useState({ w: 390, h: 760 });
  const [tab, setTab] = React.useState<StudioTab>('camera');
  const [panel, setPanel] = React.useState<Panel>(null);
  const [drawing, setDrawing] = React.useState(false);
  const [hint, say] = useHint();
  /** This device has been found to have two cameras, and need not be asked again at every turn. */
  const both = React.useRef(false);
  const film = modeOf(set.mode).seconds !== null;
  const card = set.mode === 'text';
  // A collage is a photo. The choice is remembered, and does nothing to a clip.
  const settings = React.useMemo(() => (set.mode === 'photo' ? set : { ...set, layout: 'one' as const }), [set]);
  const studio = useStudio({
    settings, wanted: tab === 'camera' && !card, songComing: songs.coming !== null, makeRig: tools.makeRig, onMade, onTrouble: (trouble) => say(TROUBLE[trouble]()),
  });
  React.useEffect(() => {
    if (songs.lost === 'failed') say(t({ en: 'The sound did not load. Press Add sound to try again.', th: 'โหลดเสียงไม่สำเร็จ กด "เพิ่มเสียง" เพื่อลองอีกครั้ง', zh: '声音加载失败，请点“添加声音”重试。' }), LONG_HINT_MS);
    if (songs.lost === 'silent') say(t({ en: 'That Spark has no sound to film to. Press Add sound to choose another.', th: 'Spark นั้นไม่มีเสียงให้ใช้ถ่าย กด "เพิ่มเสียง" เพื่อเลือกเสียงอื่น', zh: '该 Spark 没有可用的声音，请点“添加声音”选择其他声音。' }), LONG_HINT_MS);
    if (songs.lost === 'unavailable') say(t({ en: 'That music is not available right now. Press Add sound to choose another.', th: 'เพลงนี้ใช้ไม่ได้ในตอนนี้ กด "เพิ่มเสียง" เพื่อเลือกเสียงอื่น', zh: '这首音乐暂时无法使用，请点“添加声音”选择其他声音。' }), LONG_HINT_MS);
  }, [songs.lost, say]);
  const { camera, take, started } = studio;
  const plan = planPage(page);
  const { stage, over } = plan;
  const idle = take.is === 'idle';
  const still = idle || take.is === 'paused';
  const refused = camera.is === 'refused';

  const phoneCamera = () => onPick('camera', film ? 'video' : 'image');
  const library = () => onPick('library', 'either');
  const flip = async () => {
    if (camera.is !== 'on') return;
    both.current ||= await tools.cameras() >= 2;
    if (!both.current) { say(t({ en: 'This device has only one camera', th: 'เครื่องนี้มีกล้องเดียว', zh: '此设备只有一个摄像头' })); return; }
    onSet({ facing: set.facing === 'user' ? 'environment' : 'user' });
  };
  const turn = (by: number) => { onSet({ effect: set.effect + by }); say(t(effectAt(set.effect + by).label)); };
  const useCard = async () => {
    if (drawing) return;
    setDrawing(true);
    try { onMade(photoOf(await tools.drawCard(set.words.trim(), paperAt(set.paper)))); }
    catch (err) { console.warn('[chivago] studio: the card was not drawn', err); say(TROUBLE.lost()); setDrawing(false); }
  };
  const shoot = () => {
    if (card) void useCard();
    else if (refused && !started) { if (canFilmHere()) phoneCamera(); else library(); }
    // Begun now it would have no song in it, and the sound cannot change in the middle of a clip.
    else if (film && songs.coming) say(t({ en: 'The song is still on its way. Press again in a moment.', th: 'เพลงยังโหลดไม่เสร็จ รอสักครู่แล้วกดอีกครั้ง', zh: '歌曲仍在加载，请稍后再按一次。' }));
    else studio.press();
  };

  const foot = page.h - stage.y - stage.h;
  const modeBottom = over ? ROWS.foot + ROWS.wheel - 8 : foot + 8;
  const railTop = over ? ROWS.top + 2 : stage.y + 12;
  const beside = page.w - stage.x - stage.w;
  const showCamera = (then: Panel = null, change: Partial<Settings> = {}) => { onSet(change); setTab('camera'); setPanel(then); };

  return (
    <View onLayout={({ nativeEvent: { layout } }) => setPage({ w: layout.width, h: layout.height })} style={{ flex: 1, backgroundColor: '#000000', overflow: 'hidden' }}>
      <View style={[{ position: 'absolute', left: 0, right: 0, top: 0, zIndex: 2 }, THROUGH]}>
        <TopRow
          sound={set.sound} coming={songs.coming !== null} onClose={() => (started ? setPanel('leave') : onClose())}
          onSound={tools.able && tab === 'camera' && idle && !started ? () => setPanel('sound') : undefined}
          onFlip={tab === 'camera' && !card && isSeeing(camera) && still ? () => { void flip(); } : undefined}
        />
      </View>
      <View style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, display: tab === 'camera' ? 'flex' : 'none' }, THROUGH]}>
        <Stage studio={studio} settings={settings} plan={plan} dark={card} onPhoneCamera={phoneCamera} onLibrary={library}>
          {card ? <TextCard words={set.words} paper={set.paper} room={{ above: over ? ROWS.top : 16, below: over ? ROWS.wheel + 40 : 48 }} onWords={(words) => onSet({ words })} /> : null}
          <Overlays studio={studio} settings={settings} over={over} hint={hint} guest={guest && idle && !started && stage.h >= ROOM_FOR_A_NOTE} top={railTop - stage.y} />
        </Stage>
        {!card && isSeeing(camera) && still ? (
          <View style={[{ position: 'absolute', top: railTop, right: beside > 64 ? beside - 60 : beside + 4 }, THROUGH]}>
            <ToolRail
              settings={settings} lamp={camera.torch} halfway={started} tallest={page.h - modeBottom - 44 - railTop}
              onSet={onSet} onSay={say} onLayout={() => setPanel('layout')} onScript={() => setPanel('script')}
            />
          </View>
        ) : null}
        {idle && !started ? <View style={[{ position: 'absolute', left: 0, right: 0, bottom: modeBottom }, THROUGH]}><ModeRow mode={set.mode} words={tools.able} onMode={(mode) => onSet({ mode })} /></View> : null}
        <View style={[{ position: 'absolute', left: 0, right: 0, bottom: ROWS.foot, alignItems: 'center' }, THROUGH]}>
          <ShutterRow
            studio={studio} settings={settings} wide={Math.min(page.w, 460)} drawing={drawing}
            onShoot={shoot} onTurn={turn} onPaper={(paper) => onSet({ paper })} onAgain={() => setPanel('drop')}
          />
        </View>
      </View>
      {tab === 'create' ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: ROWS.foot }}>
          <CreatePanel
            able={tools.able} onIdeas={onIdeas} onWatch={onWatch} onCard={() => showCamera(null, { mode: 'text' })}
            onCollage={() => showCamera('layout', { mode: 'photo' })} onScript={() => showCamera('script', film ? {} : { mode: 'long' })}
          />
        </View>
      ) : null}
      {tab === 'live' ? <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: ROWS.foot }}><LivePanel onCamera={() => showCamera(null, film ? {} : { mode: 'long' })} /></View> : null}
      {idle && !started ? <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}><FootRow tab={tab} wide={Math.min(page.w, 460)} onTab={setTab} onLibrary={library} /></View> : null}

      {panel === 'sound' ? <SoundSheet settings={set} songs={songs} onSet={onSet} onClose={() => setPanel(null)} /> : null}
      {panel === 'script' ? <ScriptSheet script={set.script} pace={set.pace} onUse={(script, pace) => { onSet({ script, pace }); setPanel(null); }} onClose={() => setPanel(null)} /> : null}
      {panel === 'layout' ? (
        <LayoutSheet
          layout={settings.layout} onClose={() => setPanel(null)}
          onUse={(layout) => {
            setPanel(null);
            if (film && layout !== 'one') say(t({ en: 'Changed to Photo: a collage is a photo', th: 'เปลี่ยนเป็นโหมดรูปภาพแล้ว', zh: '已切换到照片模式' }));
            onSet(layout === 'one' ? { layout } : { layout, mode: 'photo' });
          }}
        />
      ) : null}
      {panel === 'drop' || panel === 'leave' ? (
        <DropSheet leaving={panel === 'leave'} onClose={() => setPanel(null)} onDrop={() => { const out = panel === 'leave'; setPanel(null); studio.again(); if (out) onClose(); }} />
      ) : null}
    </View>
  );
}
