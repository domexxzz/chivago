/**
 * The clips being watched: one list, its next page, and what this person has
 * done to each.
 *
 * Likes, saves and follows show at once and are put back if the server says
 * no. They are marks, not money: nothing here is spent or earned, and a heart
 * that waits a second on island signal reads as a heart that did not work.
 */

import React from 'react';
import { api, type ClipTab, type CommunityComment, type CommunityPost, type Result } from '../api/client.ts';

export type ClipList = { tab: ClipTab } | { author: string; name: string };

const keyOf = (list: ClipList): string => ('tab' in list ? list.tab : `author:${list.author}`);
const queryOf = (list: ClipList) => ('tab' in list ? { tab: list.tab } : { author: list.author });

/** The second list after the first, without what the first already has. */
export function joined(first: readonly CommunityPost[], second: readonly CommunityPost[]): CommunityPost[] {
  const seen = new Set(first.map((clip) => clip.id));
  return [...first, ...second.filter((clip) => !seen.has(clip.id))];
}

/** What these fields were before they were changed, and no other field: another mark may have landed since. */
const onlyChanged = (clip: CommunityPost, change: Partial<CommunityPost>): Partial<CommunityPost> =>
  Object.fromEntries((Object.keys(change) as (keyof CommunityPost)[]).map((field) => [field, clip[field]]));

interface State {
  clips: CommunityPost[];
  next: string | null;
  loading: boolean;
  error: string | null;
}

const EMPTY: State = { clips: [], next: null, loading: true, error: null };

export interface ClipFeed extends State {
  reload: () => void;
  loadMore: () => void;
  like: (clip: CommunityPost) => void;
  save: (clip: CommunityPost) => void;
  /** Whether they are followed now, or null when it was refused or one is already on its way. */
  follow: (authorId: string) => Promise<boolean | null>;
  /** True when it went. */
  comment: (clip: CommunityPost, body: string) => Promise<boolean>;
  shared: (clip: CommunityPost) => void;
  remove: (id: string) => void;
}

export function useClipFeed(
  list: ClipList, startId: string | null, onError: (message: string) => void, onGone: () => void,
): ClipFeed {
  const [state, setState] = React.useState<State>(EMPTY);
  const [nonce, setNonce] = React.useState(0);
  const fetching = React.useRef(false);
  // Counts the lists opened, so a page asked for by one is not added to the next.
  const turn = React.useRef(0);
  // Likes, saves and follows on their way. The routes are toggles: asking twice undoes the first.
  const asking = React.useRef(new Set<string>());
  const key = keyOf(list);

  React.useEffect(() => {
    let live = true;
    turn.current += 1;
    fetching.current = false;
    setState(EMPTY);
    void Promise.all([startId ? api.clip(startId) : null, api.clips(queryOf(list))]).then(([first, page]) => {
      if (!live) return;
      if (first && !first.ok && first.code === 'NOT_FOUND') onGone();
      const start = first?.ok ? [first.data] : [];
      setState(page.ok
        ? { clips: joined(start, page.data.clips), next: page.data.next, loading: false, error: null }
        : { clips: start, next: null, loading: false, error: start.length > 0 ? null : page.error });
    });
    return () => { live = false; };
    // `list` is rebuilt every render; its key is what changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, startId, nonce]);

  const patch = (match: (clip: CommunityPost) => boolean, change: (clip: CommunityPost) => Partial<CommunityPost>) =>
    setState((s) => ({ ...s, clips: s.clips.map((clip) => (match(clip) ? { ...clip, ...change(clip) } : clip)) }));

  /** Show it, ask, and put it back if the answer is no. */
  const mark = async <T>(
    what: string, match: (clip: CommunityPost) => boolean, change: (clip: CommunityPost) => Partial<CommunityPost>,
    ask: () => Promise<Result<T>>, settle: (data: T) => Partial<CommunityPost>,
  ): Promise<T | null> => {
    if (asking.current.has(what)) return null;
    asking.current.add(what);
    const before = new Map(state.clips.filter(match).map((clip) => [clip.id, onlyChanged(clip, change(clip))]));
    patch(match, change);
    const result = await ask();
    asking.current.delete(what);
    if (result.ok) { patch(match, () => settle(result.data)); return result.data; }
    onError(result.error);
    patch((clip) => before.has(clip.id), (clip) => before.get(clip.id)!);
    return null;
  };

  return {
    ...state,
    reload: () => setNonce((n) => n + 1),
    loadMore: () => {
      if (!state.next || fetching.current) return;
      fetching.current = true;
      const asked = turn.current;
      void api.clips({ ...queryOf(list), before: state.next }).then((page) => {
        if (asked !== turn.current) return;
        fetching.current = false;
        // Quiet on failure: what is on screen still plays, and the next swipe asks again.
        if (page.ok) setState((s) => ({ ...s, clips: joined(s.clips, page.data.clips), next: page.data.next }));
      });
    },
    like: (clip) => {
      void mark(
        `like:${clip.id}`, (c) => c.id === clip.id,
        (c) => ({ likedByMe: !c.likedByMe, likeCount: Math.max(0, c.likeCount + (c.likedByMe ? -1 : 1)) }),
        () => api.toggleCommunityLike(clip.id),
        (data) => ({ likedByMe: data.liked, likeCount: data.likeCount }),
      );
    },
    save: (clip) => {
      void mark(
        `save:${clip.id}`, (c) => c.id === clip.id, (c) => ({ savedByMe: !c.savedByMe }),
        () => api.toggleCommunitySave(clip.id), (data) => ({ savedByMe: data.saved }),
      );
    },
    follow: async (authorId) => {
      const settled = await mark(
        `follow:${authorId}`, (c) => c.author.id === authorId, (c) => ({ followingAuthor: !c.followingAuthor }),
        () => api.toggleClipFollow(authorId), (data) => ({ followingAuthor: data.following }),
      );
      return settled?.following ?? null;
    },
    comment: async (clip, body) => {
      const result = await api.addCommunityComment(clip.id, body);
      if (!result.ok) { onError(result.error); return false; }
      const added: CommunityComment = result.data;
      // The sandbox hands back the very list it keeps, so one already there is not added twice.
      patch((c) => c.id === clip.id, (c) => {
        const comments = [...c.comments.filter((item) => item.id !== added.id), added];
        return { comments, commentCount: Math.max(c.commentCount + 1, comments.length) };
      });
      return true;
    },
    shared: (clip) => {
      void api.recordCommunityShare(clip.id).then((result) => {
        if (result.ok) patch((c) => c.id === clip.id, () => ({ shareCount: result.data.shareCount }));
      });
    },
    remove: (id) => setState((s) => ({ ...s, clips: s.clips.filter((clip) => clip.id !== id) })),
  };
}
