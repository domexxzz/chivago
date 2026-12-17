/** One clip of the traveller's own, on its way into their Instagram story. */

import React from 'react';

import { api, type CommunityPost, type InstagramStoryPage } from '../api/client.ts';
import { hasAddress } from './share.ts';

/** The server looks at Instagram every ten seconds at most, so asking it faster than this shows nothing new. */
export const LOOK_EVERY_MS = 5_000;

export interface ToInstagram {
  /** Null until it is known that this person has anything to see here. */
  page: InstagramStoryPage | null;
  /** The press itself, before the server has said it took the clip. */
  busy: boolean;
  error: string | null;
  send: () => void;
}

export function useInstagramStory(clip: CommunityPost, onSent: () => void): ToInstagram {
  const [page, setPage] = React.useState<InstagramStoryPage | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [looks, setLooks] = React.useState(0);
  const pressed = React.useRef(false);
  // Instagram comes for the file itself, so a clip that is only in this browser cannot go.
  const possible = clip.mine && clip.media !== null && hasAddress(clip);

  React.useEffect(() => {
    if (!possible) return undefined;
    let off = false;
    // No answer leaves this part of the panel out. The rest of it works without Instagram.
    void api.instagramStory(clip.id).then((res) => { if (!off && res.ok) setPage(res.data); });
    return () => { off = true; };
  }, [possible, clip.id]);

  const sending = page?.story?.state === 'sending';
  React.useEffect(() => {
    if (!sending) return undefined;
    let off = false;
    const timer = setTimeout(() => {
      void api.instagramStory(clip.id).then((res) => {
        if (off) return;
        if (res.ok) setPage(res.data);
        // Taken down while it was on its way. Any other failure is a bad minute, and worth another look.
        else if (res.code === 'NOT_FOUND') setPage((was) => was && { ...was, story: { state: 'failed', problem: 'gone' } });
        setLooks((n) => n + 1);
      });
    }, LOOK_EVERY_MS);
    return () => { off = true; clearTimeout(timer); };
  }, [sending, looks, clip.id]);

  const send = async () => {
    if (pressed.current) return;
    pressed.current = true;
    setBusy(true);
    setError(null);
    const res = await api.postInstagramStory(clip.id);
    // No answer is not a refusal: the server may have the clip already, so it is asked before anything is said.
    const lost = !res.ok && (res.code === 'TIMEOUT' || res.code === 'NETWORK');
    const now = lost ? await api.instagramStory(clip.id) : res;
    pressed.current = false;
    setBusy(false);
    if (now.ok) setPage(now.data);
    if (now.ok && now.data.story && now.data.story.state !== 'failed') return onSent();
    if (!res.ok && res.code === 'INSTAGRAM_NOT_CONNECTED') setPage({ account: null, story: { state: 'failed', problem: 'reconnect' } });
    else if (!res.ok && !(now.ok && now.data.story)) setError(res.error);
  };

  return { page, busy, error, send: () => { void send(); } };
}
