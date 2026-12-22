/**
 * THE ROUTE PLANNER'S STATE, and the one decision that follows from it:
 * WHICH LINE THE MAP DRAWS.
 *
 * The Map tab has always drawn exactly one line - the way from the
 * traveller to the place they tapped, or the straight line when the router
 * had nothing. The planner adds a second source for that line and a set of
 * alternatives beside it, and the rule between them has to live somewhere
 * single. Two `way` expressions, one in the screen and one here, is how a
 * map ends up drawing the plan while the banner counts down the other
 * route.
 *
 * So: while the planner is open and has an answer, the plan is the line.
 * Otherwise nothing here changes what was drawn before.
 */

import React from 'react';
import type { Route, RouteMode, ScoredPlace } from '@chivago/core';
import type { Shop } from '../../api/shops.ts';
import { type RouteStop, useRoutePlan } from '../../state/route-plan.ts';

export function usePlanning({ places, shops, here, onNavigatePlace, onNavigateShop }: {
  places: ScoredPlace[];
  shops: Shop[];
  here: { lat: number; lng: number } | null;
  /** Turn-by-turn, which this hands off to once the plan is settled. */
  onNavigatePlace?: (place: ScoredPlace) => void;
  onNavigateShop?: (shop: Shop) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [stops, setStops] = React.useState<RouteStop[]>([]);
  const [mode, setMode] = React.useState<RouteMode>('walk');
  const plan = useRoutePlan(stops, mode);

  /*
    OPENING IT STARTS FROM WHERE THE TRAVELLER IS, when the phone knows.
    A planner whose first row is empty asks somebody to search for the
    ground they are standing on.
  */
  const start = React.useCallback(() => {
    setOpen(true);
    setStops((was) => (was.length > 0 || !here ? was : [{
      id: 'here', label: 'ตำแหน่งของฉัน', lat: here.lat, lng: here.lng,
    }]));
  }, [here]);

  const close = React.useCallback(() => setOpen(false), []);

  /*
    RESOLVED HERE, because this is where both lists already are. The panel
    knows a stop's id and not what it stands for, and the screen would need
    the two lists restated to look it up. A stop that came from a pasted
    coordinate reaches neither branch - the panel does not draw the button
    for one.
  */
  const onNavigate = React.useCallback((stop: RouteStop) => {
    const place = stop.placeId ? places.find((p) => p.id === stop.placeId) : undefined;
    if (place) { onNavigatePlace?.(place); return; }
    const shop = stop.shopId ? shops.find((s) => s.id === stop.shopId) : undefined;
    if (shop) onNavigateShop?.(shop);
  }, [places, shops, onNavigatePlace, onNavigateShop]);

  /** Every route the router offered EXCEPT the chosen one, to draw behind it. */
  const alternates = React.useMemo<[number, number][][]>(() => (
    open ? plan.routes.filter((_, i) => i !== plan.chosenIndex).map((route) => route.line) : []
  ), [open, plan.routes, plan.chosenIndex]);

  /**
   * The line the map draws, given what the screen's own routing found.
   *
   * The plan wins while it is open and answered; otherwise this is exactly
   * what the screen drew before the planner existed - the road route, or
   * the straight line between the two points when the router had nothing.
   */
  const lineFor = React.useCallback((
    route: Route | null,
    from: { lat: number; lng: number } | null,
    to: { lat: number; lng: number } | null,
  ): [number, number][] | null => {
    if (open && plan.chosen) return plan.chosen.line;
    if (route) return route.line;
    if (!from || !to) return null;
    return [[from.lng, from.lat], [to.lng, to.lat]];
  }, [open, plan.chosen]);

  return {
    open,
    start,
    alternates,
    lineFor,
    /** Exactly `RoutePanel`'s own props, so the screen spreads them. */
    panel: {
      stops, onStops: setStops, mode, onMode: setMode, plan,
      places, shops, here, onClose: close, onNavigate,
    },
  };
}
