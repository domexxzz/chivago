/** The camera page's memory: what the camera is doing, what has been filmed, and what the big button does next. */

import React from 'react';

import type { Picked } from '../picked.ts';
import { MIN_CLIP_S } from '../trim.ts';
import type { Facing, Refusal } from './camera.ts';
import { EFFECTS, effectAt } from './effects.ts';
import { CLIP_SIZE, LAYOUTS, PHOTO_SIZE, cellPixels } from './frame.ts';
import { EMPTY_METER, modeOf, readMeter, runMeter, stopMeter } from './modes.ts';
import type { View } from './painter.ts';
import { plainKind } from './recorder.ts';
import type { MakeRig, Rig } from './rig.ts';
import { needsMic, type Settings } from './settings.ts';
import { keptSoundKey } from './sound-pick.ts';

/** `turning`: one camera is giving way to the other, and the last picture is still up. It says what the old one was. */
type Seeing = { is: 'on' | 'turning'; facing: Facing; torch: boolean };
export type CameraState = { is: 'off' } | { is: 'opening' } | Seeing | { is: 'refused'; why: Refusal };
/** There is a picture to look at, if only the last one. What stands around it stays where it is. */
export const isSeeing = (camera: CameraState): camera is Seeing => camera.is === 'on' || camera.is === 'turning';
export type Take = { is: 'idle' } | { is: 'counting'; left: number } | { is: 'filming' } | { is: 'paused' } | { is: 'saving' };
/** What went wrong, for the page to put into words. */
export type Trouble = 'short' | 'lost' | 'start';

const TICK_MS = 100;
/** Long enough for the phone to set its light before the effects are tried on what it sees. */
const SETTLE_MS = 700;
/** A white screen needs this long to light a face, and the camera to see it. */
const BRIGHT_MS = 420;
/** How long the picture takes to go round. A camera quicker than that waits for it. */
export const TURN_MS = 320;
const THUMB = { w: 96, h: 96 };

const wait = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });
const madeFrom = (blob: Blob, kind: 'video' | 'image', name: string, duration: number | null): Picked => ({
  uri: URL.createObjectURL(blob), name, type: plainKind(blob.type), file: blob, kind, duration, size: blob.size,
});
export const photoOf = (blob: Blob): Picked => madeFrom(blob, 'image', 'photo.jpg', null);
export const filmOf = (blob: Blob, seconds: number, sound: string | undefined): Picked => ({
  ...madeFrom(blob, 'video', blob.type.startsWith('video/webm') ? 'clip.webm' : 'clip.mp4', seconds), sound: keptSoundKey(sound),
});

const viewOf = ({ effect, softness, zoom }: Settings): View => ({ look: effectAt(effect).look, softness, zoom });

/** False while the page is behind another app or another tab. */
export function useShown(): boolean {
  const [shown, setShown] = React.useState(true);
  React.useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const look = () => setShown(document.visibilityState !== 'hidden');
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  return shown;
}

export interface StudioOptions {
  settings: Settings;
  /** The page is showing the camera, and not something in front of it. */
  wanted: boolean;
  /** A song is on its way. Until it has come nobody knows if the microphone is needed: it is not asked for, and one already lent is kept. */
  songComing: boolean;
  makeRig: MakeRig;
  onMade: (made: Picked) => void;
  onTrouble: (trouble: Trouble) => void;
}

export function useStudio({ settings, wanted, songComing, makeRig, onMade, onTrouble }: StudioOptions) {
  const canvas = React.useRef<HTMLCanvasElement | null>(null);
  const video = React.useRef<HTMLVideoElement | null>(null);
  const rig = React.useRef<Rig | null>(null);
  const meter = React.useRef(EMPTY_METER);
  const stack = React.useRef<HTMLCanvasElement[]>([]);
  const here = React.useRef(true);
  const [camera, setCamera] = React.useState<CameraState>({ is: 'opening' });
  const [take, setTake] = React.useState<Take>({ is: 'idle' });
  const [ms, setMs] = React.useState(0);
  const [shots, setShots] = React.useState<string[]>([]);
  const [thumbs, setThumbs] = React.useState<string[]>([]);
  const [bright, setBright] = React.useState(false);
  /** The microphone was wanted and there is none, so the clip will have no voice in it. */
  const [silent, setSilent] = React.useState(false);
  /** A clip or a photo is being put together. A second press, or the limit coming at the same moment, must not do it twice. */
  const busy = React.useRef(false);
  /** A new canvas, and a new try at the camera on the one there is. */
  const [build, setBuild] = React.useState(0);
  const [tries, setTries] = React.useState(0);
  const shown = useShown();

  const limit = modeOf(settings.mode).seconds;
  const cell = LAYOUTS[settings.layout][shots.length] ?? LAYOUTS.one[0]!;
  const open = wanted && shown;
  const mic = needsMic(settings);
  const micWanted = React.useRef(mic);
  micWanted.current = mic && !songComing;

  const hold = React.useCallback(() => {
    rig.current?.hold();
    meter.current = stopMeter(meter.current, performance.now());
    setMs(meter.current.banked);
    setTake((now) => (now.is === 'filming' ? { is: 'paused' } : now.is === 'counting' ? { is: meter.current.banked > 0 ? 'paused' : 'idle' } : now));
  }, []);

  React.useEffect(() => {
    here.current = true;
    const lost = (why: Refusal) => { hold(); rig.current?.shut(); setCamera({ is: 'refused', why }); };
    rig.current = makeRig({ canvas: canvas.current!, video: video.current!, onLost: lost });
    if (!rig.current) setCamera({ is: 'refused', why: 'unable' });
    return () => { here.current = false; rig.current?.close(); rig.current = null; };
  }, [build, makeRig, hold]);

  React.useEffect(() => {
    const { current: held } = rig;
    if (!held) return undefined;
    if (!open) { hold(); held.shut(); setCamera({ is: 'off' }); return undefined; }
    let wantedStill = true;
    const turning = isSeeing(camera);
    setCamera(turning ? { ...camera, is: 'turning' } : { is: 'opening' });
    const turned = turning ? wait(TURN_MS) : null;
    void held.open(settings.facing, micWanted.current).then(async (opened) => {
      await turned;
      // It may have been lost again while the picture was still going round.
      if (wantedStill && opened.is !== 'stale') setCamera((now) => (now.is === 'opening' || now.is === 'turning' ? opened : now));
    });
    return () => { wantedStill = false; };
  }, [open, settings.facing, build, tries, hold]);

  const on = camera.is === 'on';
  const seeing = isSeeing(camera);
  React.useEffect(() => {
    if (!seeing) setSilent(false);
    if (!on || songComing) return undefined;
    let latestWord = true;
    void rig.current?.listen(mic).then((heard) => { if (latestWord) setSilent(mic && !heard); });
    return () => { latestWord = false; };
  }, [on, seeing, mic, songComing]);

  React.useEffect(() => { rig.current?.look(viewOf(settings)); }, [settings, build]);

  const { w, h } = limit === null ? cellPixels(cell, CLIP_SIZE) : CLIP_SIZE;
  React.useEffect(() => { rig.current?.resize({ w, h }); }, [w, h, build]);

  const lamp = camera.is === 'on' && camera.torch;
  React.useEffect(() => { if (lamp) void rig.current?.torch(settings.flash); }, [lamp, settings.flash]);

  // The effects tried on what the camera sees, once for each way it is turned.
  const facing = camera.is === 'on' ? camera.facing : null;
  React.useEffect(() => {
    if (!facing) return undefined;
    const timer = setTimeout(() => {
      const tried = rig.current?.stills(THUMB, EFFECTS.map(({ look }) => ({ look, softness: 0, zoom: 1 }))) ?? [];
      if (tried.length > 0) setThumbs(tried.map((picture) => picture.toDataURL('image/jpeg', 0.7)));
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [facing, build]);

  const lose = (err: unknown, trouble: Trouble = 'lost') => {
    console.warn('[chivago] studio: nothing was saved', err);
    if (!here.current) return;
    again();
    onTrouble(trouble);
  };

  const again = () => {
    rig.current?.drop();
    meter.current = EMPTY_METER;
    stack.current = [];
    setShots([]);
    setMs(0);
    setTake({ is: 'idle' });
  };

  const finish = async () => {
    if (busy.current) return;
    const seconds = readMeter(meter.current, performance.now()) / 1000;
    if (seconds < MIN_CLIP_S) { hold(); onTrouble('short'); return; }
    meter.current = stopMeter(meter.current, performance.now());
    setTake({ is: 'saving' });
    busy.current = true;
    try {
      const blob = await rig.current!.finish();
      if (here.current) { again(); onMade(filmOf(blob, seconds, settings.sound?.key)); }
    } catch (err) { lose(err); } finally { busy.current = false; }
  };

  const snap = async () => {
    if (busy.current) return;
    setTake({ is: 'saving' });
    busy.current = true;
    try {
      if (settings.flash && !lamp) { setBright(true); await wait(BRIGHT_MS); }
      const { w: width, h: height } = cellPixels(cell, PHOTO_SIZE);
      const [shot] = rig.current?.stills({ w: width, h: height }, [viewOf(settings)]) ?? [];
      if (!here.current) return;
      setBright(false);
      if (!shot) throw new Error('the camera gave no picture');
      stack.current = [...stack.current, shot];
      if (stack.current.length < LAYOUTS[settings.layout].length) {
        setShots((now) => [...now, shot.toDataURL('image/jpeg', 0.8)]);
        setTake({ is: 'idle' });
        return;
      }
      const blob = await rig.current!.compose(stack.current, settings.layout);
      if (here.current) { again(); onMade(photoOf(blob)); }
    } catch (err) { setBright(false); lose(err); } finally { busy.current = false; }
  };

  const go = () => {
    if (!rig.current || !on) { setTake({ is: 'idle' }); return; }
    if (limit === null) { void snap(); return; }
    try {
      rig.current.film(settings.sound, settings.sound === null || settings.withMic);
      meter.current = runMeter(meter.current, performance.now());
      setTake({ is: 'filming' });
    } catch (err) { lose(err, 'start'); }
  };

  /** What the big button does. */
  const press = () => {
    if (take.is === 'saving' || !on) return;
    if (take.is === 'filming' || take.is === 'counting') { hold(); return; }
    rig.current?.wake();
    if (settings.delay > 0) setTake({ is: 'counting', left: settings.delay });
    else go();
  };

  const latest = React.useRef({ go, finish });
  latest.current = { go, finish };
  React.useEffect(() => {
    if (take.is !== 'counting') return undefined;
    const timer = setTimeout(() => {
      if (take.left > 1) setTake({ is: 'counting', left: take.left - 1 });
      else latest.current.go();
    }, 1000);
    return () => clearTimeout(timer);
  }, [take]);

  React.useEffect(() => {
    if (take.is !== 'filming' || limit === null) return undefined;
    const timer = setInterval(() => {
      const now = readMeter(meter.current, performance.now());
      setMs(now);
      if (now >= limit * 1000) { clearInterval(timer); void latest.current.finish(); }
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [take.is, limit]);

  const started = ms > 0 || take.is === 'filming' || shots.length > 0;
  const retry = () => { if (started) setTries((n) => n + 1); else setBuild((n) => n + 1); };

  return { canvas, video, build, camera, take, ms, limit, cell, shots, thumbs, bright, silent, started, press, finish, again, retry };
}

export type Studio = ReturnType<typeof useStudio>;
