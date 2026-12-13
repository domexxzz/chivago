/**
 * Where Home's door row is, for the floating Chivar Bot to keep off.
 *
 * The launcher rests a fixed distance up from the bottom of the window and
 * the doors sit a fixed distance down from the top, so on a tall enough
 * phone one lands on the other: on a 412x915 screen it covered three
 * quarters of Deals. Home measures what it needs left alone and hands each
 * band to `state/keep-clear.ts`; the launcher rests above or below them.
 *
 * IT USED TO BE TWO BANDS. Kept off the doors alone, the launcher came to
 * rest on "See every place" in the area's score card just above them. That
 * card left Home in the redesign (docs/86), so the doors are the one band
 * here now - but the machinery is still a map of bands, because the next
 * control Home has to protect will want exactly this and the shape cost
 * nothing to keep.
 *
 * MEASURED AGAINST THE SCROLL CONTENT, not the window. The band that matters
 * is where a control is when Home opens, before anybody scrolls. Measuring
 * it in the window would give wherever it happens to be at that moment, and
 * Home re-measures after a reader may already have scrolled. A control's
 * offset inside the content does not change with scrolling, and the content
 * starts where the scroll view does.
 *
 * MEASURED AGAIN WHEN ANY OF THEM CHANGES SIZE. A control's own layout
 * covers a new window width or the doors wrapping onto two rows. The
 * content's size covers a card above that finishes loading and pushes them
 * down without either changing size, which their own layouts would never
 * see.
 *
 * LET GO WHEN A CONTROL GOES, and so when Home does. A control can leave
 * mid-screen - a row an area does not have, a list that failed to reload -
 * and a band left where it was would keep the launcher off something nobody
 * can see. Each control's ref hears it go, Home leaving included, so the
 * release lives there and nowhere else.
 */

import React from 'react';
import type { ScrollViewInstance, ViewInstance } from 'react-native';
import { setKeepClear } from '../../state/keep-clear.ts';

/** The names Home's bands are held under. */
export const HOME_DOORS = 'home-doors';
/*
  IT USED TO BE TWO. The other was "See every place" in the area's score
  card, which left Home with that card (docs/86) and took its band with it.
  The machinery below is still a map of bands rather than one ref, because
  the next control Home has to keep the launcher off will want the same
  thing and the shape cost nothing to keep.
*/
type Band = typeof HOME_DOORS;

/** What a measured control takes: where to find it, and when it moved. */
export interface KeptClear { ref: React.RefCallback<ViewInstance>; onLayout: () => void }

export function useKeepClearBands() {
  const scrollRef = React.useRef<ScrollViewInstance>(null);
  const nodes = React.useRef(new Map<Band, ViewInstance>());

  const measure = React.useCallback(() => {
    const scroll = scrollRef.current;
    const content = scroll?.getInnerViewNode?.();
    const frame = scroll?.getNativeScrollRef?.();
    // A renderer with no layout (the screen tests) has none of these.
    if (!content || !frame?.measureInWindow) return;
    frame.measureInWindow((_x, top) => {
      for (const [band, node] of nodes.current) {
        node.measureLayout?.(content, (_left, y, _width, height) => {
          setKeepClear(band, { top: Math.round(top + y), bottom: Math.round(top + y + height) });
        }, () => {});
      }
    });
  }, []);

  const kept = React.useMemo(() => {
    const keep = (band: Band): KeptClear => ({
      ref: (node) => {
        if (node) nodes.current.set(band, node);
        else { nodes.current.delete(band); setKeepClear(band, null); }
      },
      onLayout: measure,
    });
    return { doors: keep(HOME_DOORS) };
  }, [measure]);

  return { scroll: { ref: scrollRef, onContentSizeChange: measure }, ...kept };
}
