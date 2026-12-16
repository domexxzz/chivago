/**
 * The camera, the microphone, the painter and the recorder, held together.
 *
 * Nothing here knows about React: the page says what it wants and this does
 * it. The camera can be turned off and on again, or turned round, in the
 * middle of a clip, because what is filmed is the drawing and not the camera.
 */

import { letMicGo, playsAloud } from './aloud.ts';
import { BLANK, hasTorch, openCamera, openMic, refusalOf, setTorch, type Cameras, type Facing, type Refusal } from './camera.ts';
import { CLIP_SIZE, type LayoutKey } from './frame.ts';
import { composed } from './photo.ts';
import { PLAIN_VIEW, createPainter, type Painter, type Size, type View } from './painter.ts';
import { startRecorder, type Recorder } from './recorder.ts';
import { playInto, quieten, speaker, type Sound } from './sounds.ts';

export type Opened = { is: 'on'; facing: Facing; torch: boolean } | { is: 'refused'; why: Refusal } | { is: 'stale' };

export interface Rig {
  /** `stale` when the camera was shut, or another asked for, while this one was opening. */
  open(facing: Facing, wantMic: boolean): Promise<Opened>;
  /** The light beside the lens goes out. What has been filmed is kept. */
  shut(): void;
  /** Turn the microphone on or off without touching the picture. Says whether it is on. The last word said wins. */
  listen(on: boolean): Promise<boolean>;
  look(view: View): void;
  resize(size: Size): void;
  torch(on: boolean): Promise<boolean>;
  /** Wake the sound. From inside a press, or a phone refuses. */
  wake(): void;
  stills(size: Size, views: readonly View[]): HTMLCanvasElement[];
  /** The shots of a collage, put together as one photo. */
  compose(shots: readonly HTMLCanvasElement[], layout: LayoutKey): Promise<Blob>;
  /** Begin, or go on. */
  film(sound: Sound | null, withMic: boolean): void;
  hold(): void;
  finish(): Promise<Blob>;
  drop(): void;
  close(): void;
}

export interface RigParts {
  canvas: HTMLCanvasElement;
  video: HTMLVideoElement;
  /** The picture went away by itself: unplugged, taken by another app, or nothing left to draw it with. */
  onLost: (why: Refusal) => void;
}
export type MakeRig = (parts: RigParts) => Rig | null;

/** Can this browser film at all? */
export const canFilm = (): boolean => typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function'
  && typeof MediaRecorder !== 'undefined' && typeof document !== 'undefined'
  && typeof HTMLCanvasElement.prototype.captureStream === 'function';

/** A camera that is on and has sent nothing by now is shown anyway: it may only be slow. */
const FIRST_PICTURE_MS = 1500;

/** The microphone and the chosen sound, in one track for the recorder. */
interface Mix { track: MediaStreamTrack; out: MediaStreamAudioDestinationNode; mic: MediaStreamAudioSourceNode | null }

class StudioRig implements Rig {
  private cameras: Cameras | null = null;
  private view: View = PLAIN_VIEW;
  private recorder: Recorder | null = null;
  private mix: Mix | null = null;
  private withMic = false;
  private quiet: (() => void) | null = null;
  /** Seconds of the sound already used, and when it was last set going. */
  private played = 0;
  private since = 0;
  private turn = 0;
  private asked = 0;
  private frame = 0;
  /** Told when a picture from the camera in use has been drawn. */
  private seen: (() => void) | null = null;

  private readonly parts: RigParts;
  private readonly painter: Painter;

  constructor(parts: RigParts, painter: Painter) {
    this.parts = parts;
    this.painter = painter;
    painter.resize(CLIP_SIZE);
    parts.canvas.addEventListener('webglcontextlost', this.blank);
    this.draw();
  }

  private blank = (): void => this.parts.onLost('blank');
  private draw = (): void => {
    // The last picture is left standing while one camera gives way to the other.
    if (this.cameras?.picture.readyState === 'live' && this.painter.paint(this.view)) this.seen?.();
    this.frame = requestAnimationFrame(this.draw);
  };

  async open(facing: Facing, wantMic: boolean): Promise<Opened> {
    const turn = ++this.turn;
    const mic = this.cameras?.mic?.readyState === 'live' ? this.cameras.mic : null;
    // A phone lends one camera at a time: the old one goes before the new one is asked for.
    this.cameras?.picture.stop();
    try {
      const cameras = await openCamera(facing, wantMic && !mic);
      if (turn !== this.turn) { cameras.picture.stop(); letMicGo(cameras.mic); return { is: 'stale' }; }
      this.cameras = { ...cameras, mic: cameras.mic ?? mic };
      cameras.picture.addEventListener('ended', () => { if (turn === this.turn) this.parts.onLost('busy'); });
      this.plugMic();
      await this.show(cameras.picture);
      if (!await this.painter.ready()) throw new DOMException('there is nothing to draw with', BLANK);
      await this.firstPicture();
      return turn === this.turn ? { is: 'on', facing: cameras.facing, torch: hasTorch(cameras.picture) } : { is: 'stale' };
    } catch (err) {
      if (turn !== this.turn) return { is: 'stale' };
      console.warn('[chivago] studio: the camera did not open', err);
      this.shut();
      return { is: 'refused', why: refusalOf(err) };
    }
  }

  private async show(picture: MediaStreamTrack): Promise<void> {
    const { video } = this.parts;
    video.srcObject = new MediaStream([picture]);
    video.muted = true;
    // It is stopped by the next camera being put on, which is not a failure.
    await video.play().catch((err: Error) => { if (err.name !== 'AbortError') throw err; });
  }

  private firstPicture(): Promise<void> {
    return new Promise((done) => {
      const timer = setTimeout(done, FIRST_PICTURE_MS);
      this.seen = () => { clearTimeout(timer); this.seen = null; done(); };
    });
  }

  shut(): void {
    this.turn += 1;
    // They have left, or there is nothing to film. Music from another app may have the phone back.
    playsAloud(false);
    this.cameras?.picture.stop();
    letMicGo(this.cameras?.mic);
    this.cameras = null;
    this.parts.video.srcObject = null;
  }

  async listen(on: boolean): Promise<boolean> {
    // The question can stand on the screen for a while, and they may have changed their mind behind it.
    const asked = ++this.asked;
    if (!this.cameras) return false;
    if (!on) { letMicGo(this.cameras.mic); this.cameras = { ...this.cameras, mic: null }; return false; }
    if (this.cameras.mic?.readyState === 'live') return true;
    const { turn } = this;
    const mic = await openMic();
    if (asked !== this.asked || turn !== this.turn || !this.cameras) { letMicGo(mic); return this.cameras?.mic != null; }
    this.cameras = { ...this.cameras, mic };
    this.plugMic();
    return mic !== null;
  }

  look(view: View): void { this.view = view; }
  resize(size: Size): void { if (!this.recorder) this.painter.resize(size); }
  wake(): void { speaker(); }
  stills(size: Size, views: readonly View[]): HTMLCanvasElement[] { return this.recorder ? [] : this.painter.stills(size, views); }

  compose(shots: readonly HTMLCanvasElement[], layout: LayoutKey): Promise<Blob> { return composed(shots, layout); }

  async torch(on: boolean): Promise<boolean> {
    if (!this.cameras || !hasTorch(this.cameras.picture)) return false;
    try { await setTorch(this.cameras.picture, on); return true; } catch { return false; }
  }

  /** A new microphone goes into the clip already being made. */
  private plugMic(): void {
    if (!this.mix) return;
    this.mix.mic?.disconnect();
    const mic = this.withMic ? this.cameras?.mic : null;
    const heard = mic ? speaker().createMediaStreamSource(new MediaStream([mic])) : null;
    heard?.connect(this.mix.out);
    this.mix = { ...this.mix, mic: heard };
  }

  film(sound: Sound | null, withMic: boolean): void {
    // Said before anything is begun: the phone may set its sound up again when it hears it.
    if (sound) playsAloud(true);
    if (!this.recorder) {
      this.withMic = withMic;
      this.played = 0;
      if (sound || (withMic && this.cameras?.mic)) {
        const out = speaker().createMediaStreamDestination();
        this.mix = { out, track: out.stream.getAudioTracks()[0]!, mic: null };
        this.plugMic();
      }
      this.painter.resize(CLIP_SIZE);
      this.painter.paint(this.view);
      this.recorder = startRecorder(this.parts.canvas, this.mix?.track ?? null);
    } else {
      this.recorder.resume();
    }
    this.hush();
    if (sound && this.mix) {
      this.quiet = playInto(sound, [this.mix.out, speaker().destination], this.played);
      this.since = performance.now();
    }
  }

  private hush(): void {
    if (!this.quiet) return;
    this.quiet();
    this.quiet = null;
    this.played += (performance.now() - this.since) / 1000;
  }

  hold(): void { this.recorder?.hold(); this.hush(); }

  private unplug(): void {
    this.hush();
    this.mix?.mic?.disconnect();
    this.mix?.track.stop();
    this.mix = null;
    this.recorder = null;
  }

  async finish(): Promise<Blob> {
    const { recorder } = this;
    if (!recorder) throw new Error('nothing is being filmed');
    this.hush();
    try { return await recorder.finish(); } finally { this.unplug(); }
  }

  drop(): void { this.recorder?.drop(); this.unplug(); }

  close(): void {
    cancelAnimationFrame(this.frame);
    this.parts.canvas.removeEventListener('webglcontextlost', this.blank);
    this.drop();
    this.shut();
    this.painter.close();
    quieten();
  }
}

export const makeRig: MakeRig = (parts) => {
  if (!canFilm()) return null;
  try {
    const painter = createPainter(parts.canvas, parts.video);
    return painter && new StudioRig(parts, painter);
  } catch (err) {
    console.warn('[chivago] studio: the picture cannot be drawn here', err);
    return null;
  }
};
