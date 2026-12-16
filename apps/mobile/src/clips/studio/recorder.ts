/** Turning the drawn picture and the mixed sound into a file. Browser only. */

/**
 * In the order they are wanted. MP4 first, because every phone plays it: the
 * next page makes one anyway, but a phone that cannot do that sends this file
 * as it is.
 */
const KINDS = [
  'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4',
  'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm',
] as const;

export const kindFor = (supports: (kind: string) => boolean): string | undefined => KINDS.find((kind) => supports(kind));

/** `video/mp4`, without the list of what is inside. */
export const plainKind = (kind: string): string => kind.split(';')[0]!.trim() || 'video/mp4';

/** A minute of this is 23 MB, so even the file nobody could make smaller is under the server's 25. */
export const FILM_BITS = 3_000_000;
const SOUND_BITS = 128_000;
const PICTURES_A_SECOND = 30;

export interface Recorder {
  resume(): void;
  hold(): void;
  finish(): Promise<Blob>;
  drop(): void;
}

export function startRecorder(canvas: HTMLCanvasElement, sound: MediaStreamTrack | null): Recorder {
  const film = canvas.captureStream(PICTURES_A_SECOND);
  const stream = new MediaStream([...film.getVideoTracks(), ...(sound ? [sound] : [])]);
  const mimeType = kindFor((kind) => MediaRecorder.isTypeSupported(kind));
  const letGo = () => film.getTracks().forEach((track) => track.stop());
  let recorder: MediaRecorder;
  try { recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: FILM_BITS, audioBitsPerSecond: SOUND_BITS }); } catch (err) { letGo(); throw err; }
  const parts: Blob[] = [];
  let broke: Error | null = null;
  const ended = new Promise<void>((done) => {
    recorder.addEventListener('dataavailable', ({ data }) => { if (data.size > 0) parts.push(data); });
    recorder.addEventListener('error', (event) => { broke = (event as ErrorEvent).error as Error ?? new Error('the recorder stopped'); done(); });
    recorder.addEventListener('stop', () => done());
  });
  const stop = () => {
    if (recorder.state !== 'inactive') recorder.stop();
    letGo();
  };
  // In pieces of a second, so that a minute is not all held in one place until the end.
  recorder.start(1000);
  return {
    resume: () => { if (recorder.state === 'paused') recorder.resume(); },
    hold: () => { if (recorder.state === 'recording') recorder.pause(); },
    async finish() {
      stop();
      await ended;
      const blob = new Blob(parts, { type: plainKind(recorder.mimeType || mimeType || '') });
      if (broke || blob.size === 0) throw broke ?? new Error('the recorder wrote nothing');
      return blob;
    },
    drop: stop,
  };
}
