/** The story for one clip, made as soon as it is asked about, with an address to show it by. */

import React from 'react';

import type { CommunityPost } from '../api/client.ts';
import { canMakeStory, makeStory, type Story } from './story.ts';

export interface Waiting {
  story: Story | null;
  /** The card itself, for showing what will be sent. */
  picture: string | null;
  failed: boolean;
  retry: () => void;
}

const NOTHING = { story: null, picture: null, failed: false };

export function useStory(clip: CommunityPost, inHand: Blob | null = null): Waiting {
  const [state, setState] = React.useState<Omit<Waiting, 'retry'>>(NOTHING);
  const [nonce, setNonce] = React.useState(0);
  React.useEffect(() => {
    if (!canMakeStory()) return undefined;
    const stop = new AbortController();
    let picture: string | null = null;
    setState(NOTHING);
    makeStory(clip, stop.signal, undefined, inHand).then(
      (story) => {
        if (stop.signal.aborted) return;
        if (story.what !== 'clip') picture = URL.createObjectURL(story.file);
        setState({ story, picture, failed: false });
      },
      (err: unknown) => {
        if (stop.signal.aborted) return;
        console.warn('[chivago] story: could not be made', err);
        setState({ ...NOTHING, failed: true });
      },
    );
    return () => { stop.abort(); if (picture) URL.revokeObjectURL(picture); };
    // Likes and comments change the clip under an open sheet, and none of them changes its story.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip.id, nonce]);
  return { ...state, retry: () => setNonce((n) => n + 1) };
}
