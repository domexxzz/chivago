/**
 * A clip on its way up, kept above every screen.
 *
 * The composer hands it over and goes, so that making it smaller and sending
 * it never hold anybody on one page. The corner (UploadCorner) shows how far
 * it has got, asks the one question that can come up, and says when it is up.
 * One at a time: a phone on one bar of signal has nothing to spare for two.
 */

import React from 'react';
import { Platform } from 'react-native';

import { api, type CommunityPost } from '../api/client.ts';
import { preparePost, type ClipWork, type ReadyPost } from './post-clip.ts';
import { dataUrl } from './prepare.ts';
import { REFUSED } from './refused.ts';

export interface ClipJob {
  /** What `preparePost` needs, apart from where to say how far it has got. */
  work: Omit<ClipWork, 'onProgress' | 'signal'>;
  body: string;
  placeId: string | undefined;
  /** The song it was filmed to, unless its sound was turned off. */
  sound: string | null;
  /** A small picture of it for the corner, when there is one. */
  thumb: string | null;
  /** Lets go of what the clip held open, once nothing more can be asked of it. */
  release: () => void;
}

/** `part` is how much of the whole ring is full, from 0 to 1. */
export type Upload =
  | { is: 'making'; part: number; thumb: string | null }
  | { is: 'sending'; part: number; thumb: string | null }
  | { is: 'quiet'; thumb: string | null }
  | { is: 'failed'; why: string; again: boolean; thumb: string | null }
  | { is: 'done'; post: CommunityPost; file: Blob | null; thumb: string | null };

export interface ClipUploads {
  now: Upload | null;
  /** False, and nothing starts, while another is still on its way. */
  start: (job: ClipJob) => boolean;
  /** While it is being made smaller. Once it is going up it cannot be called back. */
  stop: () => void;
  again: () => void;
  /** Posts a clip whose sound was lost without it. */
  silent: () => void;
  /** Lets go of one that is not moving: failed, waiting on the question, or up. */
  drop: () => void;
}

/** Anything short of posted holds the next one back. */
export const isBusy = (now: Upload | null): boolean => now !== null && now.is !== 'done';
/** Being made smaller or sent: closing the page now would lose it. Failed or asking, it only waits. */
export const isGoing = (now: Upload | null): boolean => now?.is === 'making' || now?.is === 'sending';

/** How much of the ring is the making, when there is a making to measure. The rest is the sending. */
const MAKING_SHARE = 0.5;
/** Short of full until the server has said yes. */
const MOST = 0.99;
/** A posted clip stays in the corner this long. It is in Mine for good. */
export const DONE_MS = 8000;

const measured = (job: ClipJob): boolean => job.work.picked.kind === 'video' && job.work.source !== null && job.work.trim !== null;

/**
 * The cover it was made with, as a picture for the corner, when the composer had none drawn yet.
 * A data address, so there is nothing to let go of afterwards.
 */
async function pictureOf(cover: Blob | null): Promise<string | null> {
  if (!cover || typeof FileReader === 'undefined') return null;
  try {
    return await dataUrl(cover);
  } catch (err) {
    console.warn('[chivago] clip: its cover could not be shown in the corner', err);
    return null;
  }
}

const Uploads = React.createContext<ClipUploads | null>(null);

export function useClipUploads(): ClipUploads {
  const uploads = React.useContext(Uploads);
  if (!uploads) throw new Error('ClipUploadProvider is missing');
  return uploads;
}

export function ClipUploadProvider({ children, doneMs = DONE_MS }: { children?: React.ReactNode; doneMs?: number }) {
  const [now, setNow] = React.useState<Upload | null>(null);
  const shown = React.useRef<Upload | null>(null);
  const job = React.useRef<ClipJob | null>(null);
  const ready = React.useRef<ReadyPost | null>(null);
  const silentOk = React.useRef(false);
  const work = React.useRef<AbortController | null>(null);
  const moving = React.useRef(false);

  const show = React.useCallback((next: Upload | null) => { shown.current = next; setNow(next); }, []);
  const finish = React.useCallback(() => {
    job.current?.release();
    job.current = null;
    ready.current = null;
    work.current = null;
  }, []);

  const send = async (current: ClipJob, made: ReadyPost) => {
    const base = measured(current) ? MAKING_SHARE : 0;
    const at = (sent: number) => Math.min(MOST, base + sent * (1 - base));
    show({ is: 'sending', part: at(0), thumb: current.thumb });
    const result = await api.createCommunityPost(
      { body: current.body, media: made.media, cover: made.cover, placeId: current.placeId, sound: made.soundLost ? null : current.sound },
      // Sent again after the device signed in anew, it starts from nothing. The ring does not go back.
      (sent) => { if (shown.current?.is === 'sending') show({ ...shown.current, part: Math.max(shown.current.part, at(sent)) }); },
    );
    if (job.current !== current) return;
    if (result.ok) {
      show({ is: 'done', post: result.data, file: made.ours, thumb: current.thumb });
      finish();
      return;
    }
    // Sent again, a sound that was taken down is refused again.
    show({ is: 'failed', why: result.error, again: result.code !== 'SOUND_UNAVAILABLE', thumb: current.thumb });
  };

  const make = async (current: ClipJob): Promise<ReadyPost | null> => {
    const abort = new AbortController();
    work.current = abort;
    const share = measured(current) ? MAKING_SHARE : 0;
    show({ is: 'making', part: 0, thumb: current.thumb });
    const made = await preparePost({
      ...current.work, signal: abort.signal,
      onProgress: (part) => { if (shown.current?.is === 'making') show({ ...shown.current, part: part * share }); },
    });
    work.current = null;
    const letGo = (): null => { show(null); finish(); return null; };
    // Only cutting listens for a stop. A photo, or a clip sent as it is, finishes anyway, and is still not sent.
    if (abort.signal.aborted) return letGo();
    if (!('refused' in made)) return made;
    if (made.refused === 'cancelled') return letGo();
    show({ is: 'failed', why: REFUSED[made.refused](), again: made.refused === 'failed', thumb: current.thumb });
    return null;
  };

  const run = async () => {
    const first = job.current;
    if (!first) return;
    const made = ready.current ?? await make(first);
    if (!made || job.current !== first) return;
    ready.current = made;
    const current = first.thumb ? first : { ...first, thumb: await pictureOf(made.cover) };
    if (job.current !== first) return;
    job.current = current;
    if (made.soundLost && !silentOk.current) { show({ is: 'quiet', thumb: current.thumb }); return; }
    await send(current, made);
  };

  const go = () => {
    if (moving.current) return;
    moving.current = true;
    void run().catch((err: unknown) => {
      console.warn('[chivago] clip: it stopped on its way up', err);
      // Nothing else starts or lets go of a job while this one moves, so whatever job is here is this one.
      const current = job.current;
      if (current) show({ is: 'failed', why: REFUSED.failed(), again: true, thumb: current.thumb });
    }).finally(() => { moving.current = false; });
  };

  const uploads: ClipUploads = {
    now,
    start: (next) => {
      if (isBusy(shown.current) || moving.current) return false;
      job.current = next;
      ready.current = null;
      silentOk.current = false;
      go();
      return true;
    },
    stop: () => { work.current?.abort(); },
    again: () => { if (shown.current?.is === 'failed' && shown.current.again) go(); },
    silent: () => { if (shown.current?.is === 'quiet') { silentOk.current = true; go(); } },
    drop: () => {
      if (moving.current) return;
      finish();
      show(null);
    },
  };

  usePostedFades(now, doneMs, () => { if (shown.current?.is === 'done') show(null); });
  useLeavingIsAsked(isGoing(now));
  // The app going away takes the clip with it. What it held open is let go.
  // Letting go of the job also keeps an upload still on its way from letting go of it again when it answers.
  React.useEffect(() => () => {
    const left = job.current;
    job.current = null;
    work.current?.abort();
    left?.release();
  }, []);

  return <Uploads.Provider value={uploads}>{children}</Uploads.Provider>;
}

function usePostedFades(now: Upload | null, ms: number, fade: () => void) {
  const latest = React.useRef(fade);
  latest.current = fade;
  const posted = now?.is === 'done' ? now.post.id : null;
  React.useEffect(() => {
    if (!posted) return undefined;
    const timer = setTimeout(() => latest.current(), ms);
    return () => clearTimeout(timer);
  }, [posted, ms]);
}

/**
 * Closing or reloading the page stops the clip where it is, so the browser
 * asks first. A phone's own app has no such question to ask.
 */
function useLeavingIsAsked(busy: boolean) {
  React.useEffect(() => {
    const page = globalThis as unknown as {
      addEventListener?: (name: string, fn: (event: Event) => void) => void;
      removeEventListener?: (name: string, fn: (event: Event) => void) => void;
    };
    if (!busy || Platform.OS !== 'web' || typeof page.addEventListener !== 'function') return undefined;
    const ask = (event: Event) => {
      event.preventDefault();
      // Older browsers ask only when this is set.
      (event as { returnValue?: unknown }).returnValue = '';
    };
    page.addEventListener('beforeunload', ask);
    return () => page.removeEventListener?.('beforeunload', ask);
  }, [busy]);
}
