/** The stories pinned to this area's places, and which one is open. */

import React from 'react';
import { api, type Story } from '../../api/client.ts';
import type { AreaKey } from '@chivago/core';
import { useAsync } from '../../state/store.tsx';

export function useStories(area: { key: AreaKey }) {
  // Which pins wear a story. One request for the whole area, public.
  const areaStories = useAsync(() => api.areaStories(area.key), [area.key]);
  const storied = React.useMemo(
    () => new Set((areaStories.data?.stories ?? []).map((s) => s.placeId)),
    [areaStories.data],
  );

  /*
    The poster each pin wears, and the stories behind it.

    A gold ring said a place HAD a story and never showed one, which on a map
    is most of the point: the photograph somebody took at that beach is the
    thing worth looking at, and an outline is a footnote about it. The feed
    arrives newest first, so the first poster for a place is its latest.

    Memoised together with `storied` because the web map tears down and
    rebuilds every DOM marker whenever either changes identity.
  */
  const tales = React.useMemo(() => {
    const out = new Map<string, string>();
    for (const s of areaStories.data?.stories ?? []) if (!out.has(s.placeId)) out.set(s.placeId, s.poster);
    return out;
  }, [areaStories.data]);

  const storiesBy = React.useMemo(() => {
    const out = new Map<string, Story[]>();
    for (const s of areaStories.data?.stories ?? []) {
      const list = out.get(s.placeId);
      if (list) list.push(s);
      else out.set(s.placeId, [s]);
    }
    return out;
  }, [areaStories.data]);

  /** Which place's stories are open, and where in them. */
  const [telling, setTelling] = React.useState<{ placeId: string; index: number } | null>(null);
  const openStory = React.useCallback((placeId: string) => setTelling({ placeId, index: 0 }), []);
  return { areaStories, storied, tales, storiesBy, telling, setTelling, openStory };
}
