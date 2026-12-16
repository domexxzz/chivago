/**
 * Being heard on an iPhone whose switch is on silent.
 *
 * Safari takes a page that makes its own sound for background noise, which the
 * switch silences: the song went into the clip, and whoever was filming to it
 * heard nothing. A page that says it plays is heard. But one that says so has
 * every microphone ended, and is lent none, so it is said only while there is
 * no microphone about. With one, the phone plays out loud without being told.
 *
 * Other browsers have nothing to say it to, and need nothing said.
 */

type Session = { type: 'auto' | 'playback' };
/** Not in TypeScript's list. */
const session = (): Session | undefined => (globalThis.navigator as (Navigator & { audioSession?: Session }) | undefined)?.audioSession;

let isPlaying = false;
let asking = 0;
let mics: readonly MediaStreamTrack[] = [];

function tell(): void {
  mics = mics.filter((mic) => mic.readyState === 'live');
  const phone = session();
  if (!phone) return;
  const type = isPlaying && asking === 0 && mics.length === 0 ? 'playback' : 'auto';
  // Said once: each time it is said the phone sets its sound up again.
  if (phone.type === type) return;
  // Not being heard is no reason to lose the camera, which is asked for around this.
  try { phone.type = type; } catch (err) { console.warn('[chivago] studio: the phone would not be told to play aloud', err); }
}

/** True from the first sound played until the camera is shut, and not only while one is: the phone's sound is not to be set up again at every rest. */
export function playsAloud(on: boolean): void { isPlaying = on; tell(); }

/** Ask for a microphone, and remember it for as long as it is on. */
export async function askForMic(ask: () => Promise<MediaStream>): Promise<MediaStream> {
  asking += 1;
  tell();
  try {
    const lent = await ask();
    mics = [...mics, ...lent.getAudioTracks()];
    return lent;
  } finally { asking -= 1; tell(); }
}

export function letMicGo(mic: MediaStreamTrack | null | undefined): void { mic?.stop(); tell(); }
