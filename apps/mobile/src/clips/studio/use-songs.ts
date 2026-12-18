/**
 * A song, or the sound of a clip, on its way to the camera page. There is one
 * of these for the page and the panel together, so that the last one asked for
 * is the one that comes: asking for another, or leaving, gives up on the one before.
 */

import React from 'react';

import { mediaUri } from '../../api/client.ts';
import { SilentSound, clipSound, songSound, type Sound } from './sounds.ts';
import { soundPickKey, type SoundPick } from './sound-pick.ts';

/** Nobody waits longer than this to film. A sound that has not come by then is one that did not. */
const WAIT_MS = 30_000;

/** `failed`: it did not come. `silent`: it came, a clip with nothing in it to hear. */
export type Lost = 'failed' | 'silent';

interface News {
  /** The key of the one on its way. */
  coming: string | null;
  /** What became of the last one asked for, when it did not come. */
  lost: Lost | null;
}

export interface Songs extends News {
  /** Forget it, and that it did not come: something else was chosen. */
  giveUp: () => void;
  /** Answers with what came, for whoever asked to play it, or null when it was given up on or did not come. */
  fetchSound: (pick: SoundPick) => Promise<Sound | null>;
}

const NOTHING: News = { coming: null, lost: null };

const heardFrom = (pick: SoundPick, signal: AbortSignal): Promise<Sound> =>
  ('song' in pick ? songSound(pick.song, signal) : clipSound(pick.clip, mediaUri(pick.clip.media), signal));

/** `first` is got straight away. It is on its way from the first moment, before the camera decides what to ask for. */
export function useSongs(onHeard: (sound: Sound) => void, first: SoundPick | null = null): Songs {
  const [news, setNews] = React.useState<News>({ ...NOTHING, coming: first ? soundPickKey(first) : null });
  const load = React.useRef<AbortController | null>(null);
  const drop = () => { load.current?.abort(); load.current = null; };
  const giveUp = () => { drop(); setNews(NOTHING); };
  const fetchSound = async (pick: SoundPick) => {
    drop();
    const mine = new AbortController();
    load.current = mine;
    setNews({ coming: soundPickKey(pick), lost: null });
    const timer = setTimeout(() => mine.abort(), WAIT_MS);
    try {
      const sound = await heardFrom(pick, mine.signal);
      if (load.current !== mine) return null;
      giveUp();
      onHeard(sound);
      return sound;
    } catch (err) {
      if (load.current !== mine) return null;
      const silent = err instanceof SilentSound;
      if (!silent) console.warn('[chivago] studio: the sound did not load', err);
      drop();
      setNews({ coming: null, lost: silent ? 'silent' : 'failed' });
      return null;
    } finally { clearTimeout(timer); }
  };
  React.useEffect(() => { if (first) void fetchSound(first); return drop; }, []);
  return { ...news, giveUp, fetchSound };
}
