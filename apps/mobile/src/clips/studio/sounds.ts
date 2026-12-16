/** A sound to film to: a tune of ours, a song, or a file off the phone. Browser only. */

import type { Localised, Song } from '@chivago/core';
import { playsAloud } from './aloud.ts';
import { TUNE_RATE, TUNES, playTune, type TuneKey } from './tunes.ts';

export interface Sound {
  key: string;
  name: Localised;
  heard: AudioBuffer;
  /** Seconds into it that the clip begins. */
  from: number;
}

/** A song is ten megabytes. Past this it is an hour of something, and unpacked it would fill the phone. */
export const SOUND_MAX_BYTES = 30 * 1024 * 1024;

let shared: AudioContext | null = null;
/** One for the whole app: a phone allows only a few. */
const theSpeaker = (): AudioContext => (shared ??= new AudioContext());
/** The same one, awake. It must be woken from inside a press. */
export function speaker(): AudioContext {
  const it = theSpeaker();
  if (it.state !== 'running') void it.resume();
  return it;
}

/** Nothing is being played or listened to any more. A speaker left awake keeps the phone's sound to itself. */
export const quieten = (): void => { playsAloud(false); if (shared?.state === 'running') void shared.suspend(); };

const made = new Map<TuneKey, Sound>();
export function tuneSound(key: TuneKey): Sound {
  const known = made.get(key);
  if (known) return known;
  const played = playTune(key);
  const heard = new AudioBuffer({ length: played.length, sampleRate: TUNE_RATE, numberOfChannels: 1 });
  heard.copyToChannel(played, 0);
  const sound: Sound = { key, name: TUNES.find((tune) => tune.key === key)!.name, heard, from: 0 };
  made.set(key, sound);
  return sound;
}

/**
 * Fetched when somebody presses it and not before: each is most of a megabyte.
 * Throws when it does not come, or is given up on. Reading it plays nothing
 * and wakes nothing, so whoever means to play it wakes the speaker in the press.
 */
export async function songSound({ key, title }: Song, signal: AbortSignal): Promise<Sound> {
  const answer = await fetch(`/media/songs/${key}.mp3`, { signal });
  if (!answer.ok) throw new Error(`the song ${key} answered ${answer.status}`);
  const heard = await theSpeaker().decodeAudioData(await answer.arrayBuffer());
  return { key, name: { en: title, th: title, zh: title }, heard, from: 0 };
}

/** The phone's own file window. Null when they changed their mind. */
export function chooseSoundFile(): Promise<File | null> {
  return new Promise((done) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'audio/*,.mp3,.m4a,.aac,.wav,.ogg';
    input.addEventListener('change', () => done(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => done(null));
    input.click();
  });
}

export type FileSound = { sound: Sound } | { refused: 'large' | 'unreadable' };

export async function fileSound(file: File): Promise<FileSound> {
  if (file.size > SOUND_MAX_BYTES) return { refused: 'large' };
  try {
    const heard = await speaker().decodeAudioData(await file.arrayBuffer());
    const name = file.name.replace(/\.[^.]+$/, '');
    return { sound: { key: `file:${file.name}:${file.size}`, name: { en: name, th: name, zh: name }, heard, from: 0 } };
  } catch (err) {
    console.warn('[chivago] studio: the sound could not be read', err);
    return { refused: 'unreadable' };
  }
}

/** Move where it begins, in steps, staying five seconds short of its end. */
export const beginAt = (sound: Sound, to: number): Sound =>
  ({ ...sound, from: Math.min(Math.max(0, to), Math.max(0, Math.floor(sound.heard.duration) - 5)) });

/** Play it round and round to whatever is given, from `at` seconds after its beginning. Returns the way to stop it. */
export function playInto(sound: Sound, outs: readonly AudioNode[], at = 0): () => void {
  playsAloud(true);
  const context = speaker();
  const source = context.createBufferSource();
  source.buffer = sound.heard;
  source.loop = true;
  for (const out of outs) source.connect(out);
  source.start(0, (sound.from + at) % sound.heard.duration);
  return () => { try { source.stop(); } catch { /* it had already stopped */ } source.disconnect(); };
}
