/** Asking for the camera and the microphone, and saying why when there is none. */

import { askForMic } from './aloud.ts';

export type Facing = 'user' | 'environment';

/**
 * `denied`: they said no. `absent`: there is none. `busy`: another app has it.
 * `unable`: this browser cannot. `blank`: the phone took back what the picture is drawn with.
 */
export type Refusal = 'denied' | 'absent' | 'busy' | 'unable' | 'blank';
/** The name of the error for that last one, which no browser has a name for. */
export const BLANK = 'BlankError';

export interface Cameras { picture: MediaStreamTrack; mic: MediaStreamTrack | null; facing: Facing }

const REFUSALS: Record<string, Refusal> = {
  NotAllowedError: 'denied', SecurityError: 'unable', NotFoundError: 'absent', OverconstrainedError: 'absent',
  NotReadableError: 'busy', AbortError: 'busy', [BLANK]: 'blank',
};
export const refusalOf = (err: unknown): Refusal => REFUSALS[(err as Error | null)?.name ?? ''] ?? 'unable';

/**
 * A request for a sideways picture gives a phone held upright an upright one:
 * the browser turns it. Thirty a second, because a phone asked for nothing may
 * give sixty and film half of them in the dark.
 */
const picture = (facing: Facing): MediaTrackConstraints => ({
  facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 },
});

const answerFor = async (name: string): Promise<PermissionState | null> => {
  try { return (await navigator.permissions.query({ name: name as PermissionName })).state; } catch { return null; }
};

/** Is it the microphone alone that stands in the way? Then the camera may still be opened without it. */
async function onlyTheMic(err: unknown): Promise<boolean> {
  if (refusalOf(err) === 'absent') return true;
  if (refusalOf(err) !== 'denied') return false;
  return await answerFor('microphone') === 'denied' && await answerFor('camera') !== 'denied';
}

/**
 * Open a camera, and the microphone in the same question when one is wanted.
 * Without a microphone the camera still opens, and `mic` is null.
 */
export async function openCamera(facing: Facing, wantMic: boolean): Promise<Cameras> {
  const devices = navigator.mediaDevices;
  const stream = wantMic
    ? await askForMic(() => devices.getUserMedia({ video: picture(facing), audio: true })).catch(async (err: unknown) => {
      if (await onlyTheMic(err)) return devices.getUserMedia({ video: picture(facing) });
      throw err;
    })
    : await devices.getUserMedia({ video: picture(facing) });
  const [seen] = stream.getVideoTracks();
  if (!seen) throw new DOMException('the stream has no picture in it', 'NotFoundError');
  // A phone says which side it is on. One that does not say sits on top of a screen, facing whoever is reading it.
  const says = seen.getSettings().facingMode;
  return { picture: seen, mic: stream.getAudioTracks()[0] ?? null, facing: says === 'environment' ? 'environment' : 'user' };
}

export async function openMic(): Promise<MediaStreamTrack | null> {
  try {
    return (await askForMic(() => navigator.mediaDevices.getUserMedia({ audio: true }))).getAudioTracks()[0] ?? null;
  } catch (err) {
    console.warn('[chivago] studio: no microphone', err);
    return null;
  }
}

export async function howManyCameras(): Promise<number> {
  try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').length; } catch { return 1; }
}

/** The lamp on the back of a phone. Not in TypeScript's list, and not in every browser. */
type Torch = { torch?: boolean };
export const hasTorch = (track: MediaStreamTrack): boolean => (track.getCapabilities?.() as Torch | undefined)?.torch === true;
export const setTorch = (track: MediaStreamTrack, on: boolean): Promise<void> =>
  track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] });
