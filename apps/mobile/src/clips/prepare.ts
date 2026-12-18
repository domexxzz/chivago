/**
 * Cutting and shrinking a clip on the phone that filmed it, before it is sent.
 *
 * WHY HERE AND NOT ON THE SERVER. A minute off a phone's camera is eighty to
 * three hundred megabytes, the API runs in a Worker that holds a hundred and
 * twenty-eight, and there is no ffmpeg in it. The phone has a video encoder in
 * its hardware and the browser lets a page use it (WebCodecs), so the clip is
 * made small where it already is and the island's uplink carries fifteen
 * megabytes instead of two hundred.
 *
 * What comes out is H.264 and AAC in an MP4, which is what every phone plays.
 * An iPhone films HEVC, which many Android browsers and most of Windows do
 * not; converting here is the difference between a clip and a black box.
 *
 * THE LIBRARY LOADS ON FIRST USE, in the browser only. It is the one large
 * thing on this screen and nobody who only watches needs it.
 */

import { Platform } from 'react-native';
import type { Conversion, Input, InputVideoTrack } from 'mediabunny';

import { AUDIO_BITRATE, VIDEO_BITRATE, outputSize, type Trim } from './trim.ts';

export interface MadeClip {
  file: Blob;
  /** The browser could not carry the sound across, and nobody asked for it to be dropped. */
  soundLost: boolean;
}

/** One small picture out of a clip, as a data address, and the second it is from. */
export interface Still { at: number; uri: string }

/** A file somebody chose, opened and ready to be cut. */
export interface ClipSource {
  duration: number;
  width: number;
  height: number;
  hasSound: boolean;
  /** Small pictures through the clip, in order. Skips any it cannot read, and stops once nobody wants them. */
  strip(times: readonly number[], height: number, wanted: () => boolean): Promise<Still[]>;
  /** One frame as a JPEG, or null if it cannot be read. */
  frame(at: number): Promise<Blob | null>;
  make(opts: {
    trim: Trim; muted: boolean; onProgress: (part: number) => void; signal: AbortSignal;
  }): Promise<MadeClip>;
  close(): void;
}

export class ClipCancelled extends Error {}

/** The server's limit for a cover. One over it would lose the whole post, so it is left off instead. */
export const COVER_MAX_BYTES = 1024 * 1024;
const COVER_QUALITY = 0.82;
const HIGHEST_FRAME_RATE = 30;

async function jpegOf(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<Blob | null> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type: 'image/jpeg', quality: COVER_QUALITY });
  return new Promise((done) => { canvas.toBlob(done, 'image/jpeg', COVER_QUALITY); });
}

export const dataUrl = (blob: Blob): Promise<string> => new Promise((done, failed) => {
  const reader = new FileReader();
  reader.onload = () => done(String(reader.result));
  reader.onerror = () => failed(reader.error ?? new Error('unreadable'));
  reader.readAsDataURL(blob);
});

/**
 * Open a clip for cutting, or null when this browser cannot cut it.
 *
 * Null is an ordinary answer: an older phone has no encoder to lend, and a
 * codec it cannot read cannot be converted. The screen then offers to send the
 * file as it is, if it is small and short enough.
 */
export async function openClip(file: Blob): Promise<ClipSource | null> {
  if (Platform.OS === 'web') {
    if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') return null;
    let input: Input | null = null;
    try {
      const media = await import('mediabunny');
      input = new media.Input({ source: new media.BlobSource(file), formats: media.ALL_FORMATS });
      const video = await input.getPrimaryVideoTrack();
      if (!video || !(await video.canDecode())) { input.dispose(); return null; }
      const [width, height, duration, audio] = await Promise.all([
        video.getDisplayWidth(), video.getDisplayHeight(), video.computeDuration(), input.getPrimaryAudioTrack(),
      ]);
      const size = outputSize(width, height);
      const encodes = await media.canEncodeVideo('avc', { ...size, quality: new media.Quality({ bitrate: VIDEO_BITRATE }) });
      if (!encodes || !(duration > 0)) { input.dispose(); return null; }
      return source(media, input, video, { width, height, duration, hasSound: audio !== null });
    } catch (err) {
      console.warn('[chivago] clip: this browser could not open the file for cutting', err);
      input?.dispose();
      return null;
    }
  }
  return null;
}

function source(
  media: typeof import('mediabunny'), input: Input, video: InputVideoTrack,
  facts: { width: number; height: number; duration: number; hasSound: boolean },
): ClipSource {
  const size = outputSize(facts.width, facts.height);
  return {
    ...facts,
    async strip(times, height, wanted) {
      const sink = new media.CanvasSink(video, { height });
      const stills: Still[] = [];
      let i = 0;
      for await (const wrapped of sink.canvasesAtTimestamps([...times])) {
        if (!wanted()) break;
        const at = times[i++]!;
        const blob = wrapped ? await jpegOf(wrapped.canvas) : null;
        if (blob) stills.push({ at, uri: await dataUrl(blob) });
      }
      return stills;
    },
    async frame(at) {
      const sink = new media.CanvasSink(video, { ...size, fit: 'fill' });
      const wrapped = await sink.getCanvas(Math.min(at, Math.max(0, facts.duration - 0.05)));
      return wrapped ? jpegOf(wrapped.canvas) : null;
    },
    async make({ trim, muted, onProgress, signal }) {
      const output = new media.Output({
        format: new media.Mp4OutputFormat({ fastStart: 'in-memory' }),
        target: new media.BufferTarget(),
      });
      const { averagePacketRate } = await video.computePacketStats(90);
      const conversion = await media.Conversion.init({
        input,
        output,
        tracks: 'primary',
        trim: { start: trim.start, end: trim.end },
        // Always re-encoded, never copied. A copy starts at the key frame
        // BEFORE the cut, so the seconds somebody cut off would still be in
        // the file for anybody who looked.
        video: {
          ...size,
          fit: 'fill',
          codec: 'avc',
          quality: new media.Quality({ bitrate: VIDEO_BITRATE }),
          keyFrameInterval: 2,
          allowTransformationMetadata: false,
          forceTranscode: true,
          ...(averagePacketRate > HIGHEST_FRAME_RATE + 1 ? { frameRate: HIGHEST_FRAME_RATE } : {}),
        },
        audio: muted ? { discard: true } : { codec: 'aac', quality: new media.Quality({ bitrate: AUDIO_BITRATE }) },
        // Sound may be copied: Safari had no audio encoder until 26, and a
        // packet of it is a fiftieth of a second. Shrink, so none of it is
        // from outside the cut.
        copy: { boundaryPolicy: 'shrink', shiftTolerance: 0.05 },
        // The position, the phone's name and the date are in the tags.
        tags: {},
        showWarnings: false,
      });
      return run(conversion, { muted, hasSound: facts.hasSound, onProgress, signal });
    },
    close: () => input.dispose(),
  };
}

async function run(
  conversion: Conversion,
  { muted, hasSound, onProgress, signal }: {
    muted: boolean; hasSound: boolean; onProgress: (part: number) => void; signal: AbortSignal;
  },
): Promise<MadeClip> {
  if (signal.aborted) throw new ClipCancelled();
  if (!conversion.isValid) {
    throw new Error(`nothing to write: ${conversion.discardedTracks.map((d) => d.reason).join(', ')}`);
  }
  const stop = () => { void conversion.cancel(); };
  signal.addEventListener('abort', stop);
  conversion.onProgress = (part) => onProgress(part);
  try {
    await conversion.execute();
  } catch (err) {
    if (signal.aborted) throw new ClipCancelled();
    throw err;
  } finally {
    signal.removeEventListener('abort', stop);
  }
  const { buffer } = conversion.output.target as { buffer?: ArrayBuffer | null };
  if (!buffer) throw new Error('the converter finished and wrote nothing');
  const kept = conversion.utilizedTracks.some((track) => track.type === 'audio');
  return { file: new Blob([buffer], { type: 'video/mp4' }), soundLost: hasSound && !muted && !kept };
}

/**
 * The frame a playing `<video>` is showing, for a browser that cannot cut.
 * Null when there is nothing to draw yet.
 */
export async function frameOf(element: HTMLVideoElement | null): Promise<Blob | null> {
  if (!element || element.videoWidth === 0) return null;
  const size = outputSize(element.videoWidth, element.videoHeight);
  return drawn(element, size);
}

/**
 * A photograph no larger than a screen needs, as a JPEG.
 *
 * Drawing it also turns an iPhone's HEIC into something everybody can see, and
 * leaves the position behind. Null when the browser cannot read the picture.
 */
export async function shrinkPhoto(file: Blob): Promise<Blob | null> {
  if (Platform.OS !== 'web' || typeof createImageBitmap === 'undefined') return null;
  try {
    const picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, 1920 / Math.max(picture.width, picture.height));
    const blob = await drawn(picture, { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) });
    picture.close();
    return blob;
  } catch (err) {
    console.warn('[chivago] clip: this browser could not read the photo', err);
    return null;
  }
}

async function drawn(picture: CanvasImageSource, size: { width: number; height: number }): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const pen = canvas.getContext('2d');
  if (!pen) return null;
  pen.drawImage(picture, 0, 0, size.width, size.height);
  return jpegOf(canvas);
}
