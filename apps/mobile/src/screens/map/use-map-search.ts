/**
 * EVERYTHING THE SEARCH BOX NEEDS THE SCREEN TO REMEMBER.
 *
 * Three pieces of state and no fetching. The box searches the two lists
 * `MapScreen` already holds - the area's places and its businesses - so
 * there is nothing to wait for and no new way for this screen to fail.
 *
 * It is a hook rather than six lines inside `MapScreen` because that file
 * has a test holding it to a line count that may only fall (`map-split.test.ts`),
 * and because the per-area history has a lifecycle - read on arrival, dropped
 * on the way out - that reads as one thing here and as scattered effects there.
 */

import React from 'react';
import type { ScoredPlace } from '@chivago/core';
import type { FlatBasemap, FlatMapHandle } from '../../components/terrain-style.ts';
import type { Shop } from '../../api/shops.ts';
import type { MapHit } from './search.ts';
import { clearSearchHistory, readSearchHistory, rememberSearch } from './search-history.ts';

/** Where the map has been asked to look, and when it was asked. */
export interface MapFocus { lat: number; lng: number; at: number }

export function useMapSearch({ areaKey, here, onSelectPlace, onSelectShop }: {
  areaKey: string;
  /** The traveller's own fix, for the My Location button. Null until there is one. */
  here?: { lat: number; lng: number } | null;
  onSelectPlace: (place: ScoredPlace) => void;
  onSelectShop: (shop: Shop) => void;
}) {
  const [history, setHistory] = React.useState<string[]>([]);
  /*
    A TIMESTAMP, NOT JUST A COORDINATE.

    Picking the same pier twice is two requests to go and look at it, and the
    second one happens after somebody has panned away. A `{lat, lng}` alone
    cannot tell those apart, so the map would sit still the second time.
  */
  const [focus, setFocus] = React.useState<MapFocus | null>(null);

  React.useEffect(() => {
    // Cleared on the way IN, not only on the way out: one island's history
    // must not flash up under the box while the other's is read off the device.
    let alive = true;
    setHistory([]);
    setFocus(null);
    void readSearchHistory(areaKey).then((kept) => { if (alive) setHistory(kept); });
    return () => { alive = false; };
  }, [areaKey]);

  const onSubmitted = React.useCallback((query: string) => {
    void rememberSearch(areaKey, query).then(setHistory);
  }, [areaKey]);

  const onClearHistory = React.useCallback(() => {
    void clearSearchHistory(areaKey).then(setHistory);
  }, [areaKey]);

  /*
    A RESULT PICKED DOES TWO THINGS, and the order is deliberate.

    The card opens first, because the card is the answer and it opens
    whichever map is underneath. Then the map is asked to fly, which only the
    flat map can do today - where it cannot, the traveller still gets the
    card rather than a map that silently did nothing.

    A typed coordinate belongs to no record, so it opens no card. It moves
    the view, which is exactly and only what was asked for.
  */
  const onPick = React.useCallback((hit: MapHit) => {
    if (hit.kind === 'place') onSelectPlace(hit.place);
    else if (hit.kind === 'shop') onSelectShop(hit.shop);
    setFocus({ lat: hit.lat, lng: hit.lng, at: Date.now() });
  }, [onSelectPlace, onSelectShop]);

  /*
    THE CONTROL STACK'S STATE LIVES HERE TOO.

    Not because it is search - it is not - but because it is the same
    question of "what is the screen asking the map to show", and the two
    already share `focus`: My Location is a focus on the traveller, and it
    would otherwise need a second copy of the timestamp trick.
  */
  const [basemap, setBasemap] = React.useState<FlatBasemap>('hybrid');
  const mapRef = React.useRef<FlatMapHandle>(null);
  React.useEffect(() => { setBasemap('hybrid'); }, [areaKey]);
  const [searching, setSearching] = React.useState(false);
  const controls = {
    behindSearch: searching,
    basemap,
    onBasemap: setBasemap,
    onZoomIn: () => mapRef.current?.zoomIn(),
    onZoomOut: () => mapRef.current?.zoomOut(),
    onRecentre: () => mapRef.current?.recentre(),
    // Offered only when there is a fix to go to; see `MapControls`.
    onHere: here ? () => setFocus({ lat: here.lat, lng: here.lng, at: Date.now() }) : undefined,
  };

  /*
    `bar` is exactly `MapSearchBar`'s own props, so the screen spreads it and
    never restates five handler names it does not otherwise mention; the same
    for `controls`. `focus` and `mapRef` are separate because they are not
    the bar's or the stack's: they go to the MAP.
  */
  return { bar: { history, onSubmitted, onClearHistory, onPick, onShowing: setSearching }, controls, focus, mapRef };
}
