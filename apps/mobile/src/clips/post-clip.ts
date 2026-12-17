/**
 * From a chosen file to a post: cut it, take its cover, send it.
 *
 * Kept out of the screen so that what is sent in each case can be read, and
 * tested, in one place.
 */

import type { PickedMedia } from '../api/client.ts';
import { COVER_MAX_BYTES, ClipCancelled, frameOf, shrinkPhoto, type ClipSource } from './prepare.ts';
import { tooMuch, type Picked } from './picked.ts';
import { MAX_UPLOAD_BYTES, isWhole, type Trim } from './trim.ts';

export interface ReadyPost {
  media: PickedMedia;
  cover: Blob | null;
  /** The clip had sound, nobody turned it off, and this browser could not keep it. */
  soundLost: boolean;
  /** The file again when it was made here, so without the place and the phone's name a chosen one carries. Null when theirs goes up as it is. */
  ours: Blob | null;
}

export type Prepared = ReadyPost | { refused: 'cancelled' | 'failed' | 'long' | 'large' };

export interface ClipWork {
  picked: Picked;
  source: ClipSource | null;
  trim: Trim | null;
  muted: boolean;
  coverAt: number;
  /** The preview's player, which is where a cover comes from when the file cannot be opened. */
  video: HTMLVideoElement | null;
  onProgress: (part: number) => void;
  signal: AbortSignal;
}

const fits = (cover: Blob | null): Blob | null => (cover && cover.size <= COVER_MAX_BYTES ? cover : null);
const asPicked = ({ uri, name, type, file }: Picked): PickedMedia => ({ uri, name, type, file });

export async function preparePost(work: ClipWork): Promise<Prepared> {
  if (work.picked.kind === 'image') return preparePhoto(work.picked);
  return work.source && work.trim ? cut(work, work.source, work.trim) : untouched(work);
}

async function preparePhoto(picked: Picked): Promise<Prepared> {
  const small = picked.file ? await shrinkPhoto(picked.file) : null;
  if (small) return { media: { uri: picked.uri, name: 'photo.jpg', type: 'image/jpeg', file: small }, cover: null, soundLost: false, ours: small };
  return tooMuch({ duration: null, size: picked.size }) ? { refused: 'large' } : { media: asPicked(picked), cover: null, soundLost: false, ours: null };
}

async function cut(work: ClipWork, source: ClipSource, trim: Trim): Promise<Prepared> {
  try {
    const cover = fits(await source.frame(work.coverAt));
    const made = await source.make({ trim, muted: work.muted, onProgress: work.onProgress, signal: work.signal });
    if (made.file.size > MAX_UPLOAD_BYTES) return { refused: 'large' };
    return { media: { uri: work.picked.uri, name: 'clip.mp4', type: 'video/mp4', file: made.file }, cover, soundLost: made.soundLost, ours: made.file };
  } catch (err) {
    if (err instanceof ClipCancelled || work.signal.aborted) return { refused: 'cancelled' };
    console.warn('[chivago] clip: the converter stopped', err);
    // Nothing was cut and nothing was silenced, so the file itself is what they asked to post.
    return isWhole(trim, source.duration) && !work.muted ? untouched(work) : { refused: 'failed' };
  }
}

async function untouched({ picked, video }: ClipWork): Promise<Prepared> {
  const refused = tooMuch(picked);
  if (refused) return { refused };
  return { media: asPicked(picked), cover: fits(await frameOf(video)), soundLost: false, ours: null };
}
