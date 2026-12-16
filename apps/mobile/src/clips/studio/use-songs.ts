/**
 * A song on its way to the camera page. There is one of these for the page and
 * the panel together, so that the last one asked for is the one that comes:
 * asking for another, or leaving, gives up on the one before.
 */

import React from 'react';
import type { Song } from '@chivago/core';

import { songSound, type Sound } from './sounds.ts';

/** Nobody waits longer than this to film. A song that has not come by then is one that did not. */
const WAIT_MS = 30_000;

interface News {
  /** The key of the one on its way. */
  coming: string | null;
  /** The last one asked for did not come. */
  lost: boolean;
}

export interface Songs extends News {
  /** Forget it, and that it did not come: something else was chosen. */
  giveUp: () => void;
  /** Answers with what came, for whoever asked to play it, or null when it was given up on or did not come. */
  fetchSong: (song: Song) => Promise<Sound | null>;
}

const NOTHING: News = { coming: null, lost: false };

/** `first` is got straight away. It is on its way from the first moment, before the camera decides what to ask for. */
export function useSongs(onHeard: (sound: Sound) => void, first: Song | null = null): Songs {
  const [news, setNews] = React.useState<News>({ ...NOTHING, coming: first?.key ?? null });
  const load = React.useRef<AbortController | null>(null);
  const drop = () => { load.current?.abort(); load.current = null; };
  const giveUp = () => { drop(); setNews(NOTHING); };
  const fetchSong = async (song: Song) => {
    drop();
    const mine = new AbortController();
    load.current = mine;
    setNews({ coming: song.key, lost: false });
    const timer = setTimeout(() => mine.abort(), WAIT_MS);
    try {
      const sound = await songSound(song, mine.signal);
      if (load.current !== mine) return null;
      giveUp();
      onHeard(sound);
      return sound;
    } catch (err) {
      if (load.current !== mine) return null;
      console.warn('[chivago] studio: the song did not load', err);
      drop();
      setNews({ coming: null, lost: true });
      return null;
    } finally { clearTimeout(timer); }
  };
  React.useEffect(() => { if (first) void fetchSong(first); return drop; }, []);
  return { ...news, giveUp, fetchSong };
}
