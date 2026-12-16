/** The window the camera is seen through, and what is laid over it but never filmed. */

import React from 'react';
import { ActivityIndicator, Image, Platform, StyleSheet, View } from 'react-native';
import { CameraOff, Images, RotateCcw, SwitchCamera } from 'lucide-react-native';

import { canFilmHere } from '../../../clips/picked.ts';
import type { Refusal } from '../../../clips/studio/camera.ts';
import { LAYOUTS, type PagePlan } from '../../../clips/studio/frame.ts';
import type { Settings } from '../../../clips/studio/settings.ts';
import { TURN_MS, isSeeing, type Studio } from '../../../clips/studio/use-studio.ts';
import { t } from '../../../i18n/locale.ts';
import { Body, Heading } from '../../Type.tsx';
import { useReduceMotion } from '../../reduce-motion.ts';
import { LIFT } from '../layers.ts';
import { Pill } from './parts.tsx';

const part = (n: number) => `${n * 100}%` as `${number}%`;
const FILL = { position: 'absolute', inset: 0, width: '100%', height: '100%' } as const;
/**
 * A phone in use went past the second and a half this once was, so it is left to it.
 * One that has not answered by now may be waiting for the person, so it is said.
 */
const SILENT_MS = 4000;

/**
 * How the canvas hangs in its window. The front camera's is turned round, as a
 * mirror is, on the screen only: in the clip a sign still reads the right way.
 * On the way from one camera to the other the last picture goes round out of
 * focus, a little large so that its soft edge is outside the window.
 */
function hung(mirrored: boolean, turning: boolean, still: boolean) {
  return {
    transform: `perspective(1200px) rotateY(${mirrored ? 180 : 0}deg) scale(${turning ? 1.16 : 1})`,
    filter: turning ? 'blur(12px)' : 'none',
    transition: still ? 'none' : turning ? `transform ${TURN_MS}ms ease-in-out, filter 140ms linear` : 'filter 220ms ease-out',
  };
}

export function Stage({
  studio, settings, plan, dark, onPhoneCamera, onLibrary, children,
}: {
  studio: Studio; settings: Settings; plan: PagePlan;
  /** Something else is being shown in this window, and the camera is off. */
  dark: boolean;
  onPhoneCamera: () => void; onLibrary: () => void; children?: React.ReactNode;
}) {
  const { camera, cell, shots, take, bright } = studio;
  const { stage, picture } = plan;
  const still = useReduceMotion();
  const turning = camera.is === 'turning';
  const mirrored = (camera.is === 'on' ? camera.facing : settings.facing) === 'user';
  const cells = LAYOUTS[settings.mode === 'photo' ? settings.layout : 'one'];
  const lighting = settings.flash && !(camera.is === 'on' && camera.torch) && settings.mode !== 'photo' && take.is === 'filming';
  return (
    <View style={{ position: 'absolute', left: stage.x, top: stage.y, width: stage.w, height: stage.h, borderRadius: 30, overflow: 'hidden', backgroundColor: '#0E1416' }}>
      <View style={{ position: 'absolute', left: picture.x, top: picture.y, width: picture.w, height: picture.h }}>
        {shots.map((uri, i) => <Image key={i} accessible={false} source={{ uri }} resizeMode="cover" style={{ position: 'absolute', left: part(cells[i]!.x), top: part(cells[i]!.y), width: part(cells[i]!.w), height: part(cells[i]!.h) }} />)}
        <View style={{ position: 'absolute', left: part(cell.x), top: part(cell.y), width: part(cell.w), height: part(cell.h), overflow: 'hidden', opacity: isSeeing(camera) && !dark ? 1 : 0 }}>
          {Platform.OS === 'web' ? (
            <>
              {React.createElement('video', { key: 'video', ref: studio.video, muted: true, playsInline: true, 'aria-hidden': true, tabIndex: -1, style: { ...FILL, opacity: 0, pointerEvents: 'none' } })}
              {React.createElement('canvas', { key: `canvas-${studio.build}`, ref: studio.canvas, 'aria-hidden': true, style: { ...FILL, objectFit: 'cover', ...hung(mirrored, turning, still) } })}
            </>
          ) : null}
        </View>
        {cells.length > 1 && !dark ? <Cells settings={settings} /> : null}
        {settings.grid && !dark ? <Thirds /> : null}
      </View>
      {lighting ? <View style={[StyleSheet.absoluteFill, { borderWidth: 30, borderRadius: 30, borderColor: '#FFFFFF', pointerEvents: 'none' }]} /> : null}
      {bright ? <View style={[StyleSheet.absoluteFill, { backgroundColor: '#FFFFFF' }]} /> : null}
      {!dark && camera.is === 'opening' ? <Opening /> : null}
      {!dark && turning ? <Unanswered /> : null}
      {!dark && camera.is === 'refused' ? <Refused why={camera.why} kept={studio.started} onRetry={studio.retry} onPhoneCamera={onPhoneCamera} onLibrary={onLibrary} /> : null}
      <Count left={take.is === 'counting' ? take.left : null} />
      {children}
    </View>
  );
}

function Cells({ settings }: { settings: Settings }) {
  return <>{LAYOUTS[settings.layout].map((cell, i) => <View key={i} style={{ position: 'absolute', left: part(cell.x), top: part(cell.y), width: part(cell.w), height: part(cell.h), borderWidth: 1, borderColor: 'rgba(255,255,255,0.85)', pointerEvents: 'none' }} />)}</>;
}

function Thirds() {
  const line = { position: 'absolute', backgroundColor: 'rgba(255,255,255,0.5)' } as const;
  return (
    <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
      {[1 / 3, 2 / 3].map((n) => <View key={`across-${n}`} style={{ ...line, left: 0, right: 0, top: part(n), height: 1 }} />)}
      {[1 / 3, 2 / 3].map((n) => <View key={`down-${n}`} style={{ ...line, top: 0, bottom: 0, left: part(n), width: 1 }} />)}
    </View>
  );
}

const MIDDLE = { alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 } as const;

/** Nothing, unless the other camera does not answer. Then words, and never a wheel: the last picture is still up. */
function Unanswered() {
  const [late, setLate] = React.useState(false);
  React.useEffect(() => {
    const timer = setTimeout(() => setLate(true), SILENT_MS);
    return () => clearTimeout(timer);
  }, []);
  return late ? <View role="status" style={[StyleSheet.absoluteFill, MIDDLE, { backgroundColor: 'rgba(4,20,28,0.55)' }]}><Asking /></View> : null;
}

function Opening() {
  return (
    <View role="status" style={[StyleSheet.absoluteFill, MIDDLE]}>
      <ActivityIndicator color="#FFFFFF" />
      <Asking />
    </View>
  );
}

function Asking() {
  return (
    <Body size={14} colour="#FFFFFF" style={{ textAlign: 'center', maxWidth: 260 }}>
      {t({ en: 'Opening the camera. If your device asks, press Allow. Nothing is sent until you post.', th: 'กำลังเปิดกล้อง ถ้าเครื่องถามให้กดอนุญาต ยังไม่มีอะไรถูกส่งจนกว่าจะกดลง', zh: '正在打开相机。如设备询问，请点击允许。发布之前不会上传任何内容。' })}
    </Body>
  );
}

const WHY: Record<Refusal, () => { title: string; body: string }> = {
  denied: () => ({
    title: t({ en: 'The camera is not allowed', th: 'ยังไม่ได้อนุญาตให้ใช้กล้อง', zh: '未获得相机权限' }),
    body: t({ en: 'Allow the camera for this site in your browser\'s settings, then try again.', th: 'เปิดสิทธิ์กล้องให้เว็บนี้ในการตั้งค่าเบราว์เซอร์ แล้วกดลองอีกครั้ง', zh: '请在浏览器设置中允许本网站使用相机，然后重试。' }),
  }),
  absent: () => ({
    title: t({ en: 'No camera on this device', th: 'ไม่พบกล้องในเครื่องนี้', zh: '此设备没有相机' }),
    body: t({ en: 'Choose a clip or photo you already have.', th: 'เลือกคลิปหรือรูปที่มีอยู่แล้วแทนได้', zh: '可以选择已有的短片或照片。' }),
  }),
  busy: () => ({
    title: t({ en: 'The camera stopped', th: 'กล้องหยุดทำงาน', zh: '相机已停止' }),
    body: t({ en: 'Another app may be using it. Close that one, then try again.', th: 'อาจมีแอปอื่นใช้กล้องอยู่ ปิดแอปนั้นแล้วกดลองอีกครั้ง', zh: '可能有其他应用正在使用相机，请关闭后重试。' }),
  }),
  blank: () => ({
    title: t({ en: 'The picture went away', th: 'ภาพจากกล้องหายไป', zh: '画面中断了' }),
    body: t({ en: 'The device stopped drawing this page. Try again.', th: 'เครื่องหยุดแสดงภาพของหน้านี้ไว้ กดลองอีกครั้ง', zh: '设备停止了本页的画面绘制，请重试。' }),
  }),
  unable: () => ({
    title: t({ en: 'This browser cannot film here', th: 'ถ่ายในหน้านี้ไม่ได้กับเบราว์เซอร์นี้', zh: '此浏览器无法在本页拍摄' }),
    body: t({ en: 'Use the device\'s own camera, or choose what you already have.', th: 'ใช้กล้องของเครื่อง หรือเลือกจากที่มีอยู่แล้วได้เหมือนกัน', zh: '可使用设备自带的相机，或选择已有的内容。' }),
  }),
};

function Refused({ why, kept, onRetry, onPhoneCamera, onLibrary }: { why: Refusal; kept: boolean; onRetry: () => void; onPhoneCamera: () => void; onLibrary: () => void }) {
  const { title, body } = WHY[why]();
  return (
    <View role="alert" style={[StyleSheet.absoluteFill, MIDDLE]}>
      <CameraOff size={34} color="#FFFFFF" strokeWidth={1.8} />
      <Heading size={18} colour="#FFFFFF" style={{ textAlign: 'center' }}>{title}</Heading>
      <Body size={14} colour="#D5DEE2" style={{ textAlign: 'center', maxWidth: 270 }}>{body}</Body>
      {kept ? <Body size={14} colour="#FFD54A" style={{ textAlign: 'center' }}>{t({ en: 'What you filmed is still here.', th: 'ส่วนที่ถ่ายไว้ยังอยู่', zh: '已拍摄的内容仍然保留。' })}</Body> : null}
      {why === 'denied' || why === 'busy' || why === 'blank' ? <Pill solid Icon={RotateCcw} label={t({ en: 'Try again', th: 'ลองอีกครั้ง', zh: '重试' })} onPress={onRetry} /> : null}
      {!kept && canFilmHere() ? <Pill Icon={SwitchCamera} label={t({ en: 'Use the device\'s camera', th: 'ใช้กล้องของเครื่อง', zh: '使用设备相机' })} onPress={onPhoneCamera} /> : null}
      {kept ? null : <Pill Icon={Images} label={t({ en: 'Choose from this device', th: 'เลือกจากเครื่อง', zh: '从设备选择' })} onPress={onLibrary} />}
    </View>
  );
}

/** Always there, because a screen reader speaks up for a change in something, and not for something new. */
function Count({ left }: { left: number | null }) {
  return (
    <View aria-live="assertive" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }]}>
      {left === null ? null : <Heading size={120} colour="#FFFFFF" style={[{ fontVariant: ['tabular-nums'] }, LIFT]}>{String(left)}</Heading>}
    </View>
  );
}
