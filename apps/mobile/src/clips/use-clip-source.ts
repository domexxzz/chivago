/** The chosen clip opened for cutting, with its film strip and the covers to pick from. */

import React from 'react';

import { openClip, type ClipSource, type Still } from './prepare.ts';
import type { Picked } from './picked.ts';
import { stripTimes, type Trim } from './trim.ts';

const FILM_PICTURES = 9;
const FILM_HEIGHT = 116;
export const COVER_CHOICES = 6;
const COVER_HEIGHT = 200;
/** The covers are drawn again once the handles have been still this long. */
const SETTLED_MS = 350;

export type Opening = 'opening' | 'ready' | 'as-is';

/** Seconds into the file that each cover choice is taken from. */
export const coverTimes = (trim: Trim): number[] =>
  stripTimes(trim.end - trim.start, COVER_CHOICES).map((at) => trim.start + at);

export interface ClipSourceState {
  source: ClipSource | null;
  opening: Opening;
  film: Still[];
  /** The source now belongs to whoever took it, and is not closed when the page goes. They close it. */
  handOver: () => void;
}

export function useClipSource(picked: Picked | null): ClipSourceState {
  const [source, setSource] = React.useState<ClipSource | null>(null);
  const [opening, setOpening] = React.useState<Opening>('opening');
  const [film, setFilm] = React.useState<Still[]>([]);
  const handedOver = React.useRef<ClipSource | null>(null);

  React.useEffect(() => {
    setSource(null);
    setFilm([]);
    setOpening(picked?.kind === 'video' ? 'opening' : 'as-is');
    if (picked?.kind !== 'video' || !picked.file) { if (picked) setOpening('as-is'); return undefined; }
    let live = true;
    let opened: ClipSource | null = null;
    void openClip(picked.file).then(async (found) => {
      if (!live) { found?.close(); return; }
      opened = found;
      setSource(found);
      setOpening(found ? 'ready' : 'as-is');
      const stills = await found?.strip(stripTimes(found.duration, FILM_PICTURES), FILM_HEIGHT, () => live);
      if (live && stills) setFilm(stills);
    }).catch((err: unknown) => {
      // The strip is a picture of the clip. Cutting works without it.
      if (live) console.warn('[chivago] clip: the film strip could not be drawn', err);
    });
    return () => { live = false; if (opened !== handedOver.current) opened?.close(); };
  }, [picked]);

  const handOver = React.useCallback(() => { handedOver.current = source; }, [source]);
  return { source, opening, film, handOver };
}

export function useCovers(source: ClipSource | null, trim: Trim | null): Still[] {
  const [covers, setCovers] = React.useState<Still[]>([]);
  const start = trim?.start ?? 0;
  const end = trim?.end ?? 0;
  React.useEffect(() => {
    if (!source || end <= start) { setCovers([]); return undefined; }
    let live = true;
    const timer = setTimeout(() => {
      source.strip(coverTimes({ start, end }), COVER_HEIGHT, () => live)
        .then((stills) => { if (live) setCovers(stills); })
        .catch((err: unknown) => { if (live) console.warn('[chivago] clip: the covers could not be drawn', err); });
    }, SETTLED_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [source, start, end]);
  return covers;
}
