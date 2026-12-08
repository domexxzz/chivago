/**
 * Where Home's door row and the link over it are, for the floating Chivar
 * Bot to keep off.
 *
 * The launcher rests a fixed distance up from the bottom of the window and
 * the doors sit a fixed distance down from the top, so on a tall enough
 * phone one lands on the other: on a 412x915 screen it covered three
 * quarters of Deals. Home measures what it needs left alone and hands each
 * band to `state/keep-clear.ts`; the launcher rests above or below them.
 *
 * THE LINK AS WELL AS THE DOORS. Kept off the doors alone, the launcher came
 * to rest on "See every place" in the conditions card. That link ends 34
 * above the door row and the launcher is 78 tall, so the only clear spot in
 * its column is above the link, and the launcher has to be told about both.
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
 * LET GO WHEN A CONTROL GOES, and so when Home does. The link is only there
 * once the places have loaded; while they load, or when they fail, a band
 * left where it was would keep the launcher off a link that is not on
 * screen. Each control's ref hears it go, Home leaving included, so the
 * release lives there and nowhere else.
 */

import React from 'react';
import type { ScrollViewInstance, ViewInstance } from 'react-native';
import { setKeepClear } from '../../state/keep-clear.ts';

/** The names Home's bands are held under. */
export const HOME_DOORS = 'home-doors';
export const HOME_PLACES_LINK = 'home-places-link';
type Band = typeof HOME_DOORS | typeof HOME_PLACES_LINK;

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
    return { doors: keep(HOME_DOORS), placesLink: keep(HOME_PLACES_LINK) };
  }, [measure]);

  return { scroll: { ref: scrollRef, onContentSizeChange: measure }, ...kept };
}
