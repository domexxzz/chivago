/**
 * PLANNING A ROUTE, which is a different question from following one.
 *
 * `route.ts` beside this asks the map's question: the traveller is HERE and
 * wants to go THERE, so draw the line, and re-ask only when they have walked
 * far enough for the line to change. It is keyed on a rounded position for
 * exactly that reason.
 *
 * This one is asked by somebody sitting still, building an itinerary: these
 * stops, in this order, by this mode - show me the ways through them. So:
 *
 *   - NO ROUNDING. A stop is a place somebody chose, not a GPS fix that
 *     jitters, and two stops a hundred metres apart are two stops;
 *   - the request goes out when the PLAN changes, not when the traveller
 *     moves, so standing still with a plan on screen costs nothing;
 *   - more than one answer, and which one is chosen is state here, because
 *     the choice has to survive the map re-rendering under it.
 *
 * It shares the rules that matter from `route.ts`, because the server is the
 * same free community one: a timeout, no request that arithmetic already
 * refuses, and the LAST answer wins rather than the last to arrive.
 */

import React from 'react';
import {
  beyondRouter, metresBetween, parseRouteChoices, routePlanUrl, routeRefusal,
  type LatLng, type Route, type RouteMode, type RouteRefusal,
} from '@chivago/core';
import { ROUTE_TIMEOUT_MS } from './route.ts';

/** A stop on the plan, with enough to name it in the list. */
export interface RouteStop {
  /** Stable for as long as the stop is in the plan, so a list can key on it. */
  id: string;
  label: string;
  lat: number;
  lng: number;
  /*
    WHAT IT CAME FROM, when it came from something. A stop pasted in as a
    coordinate has neither, and that is the whole reason these are optional:
    turn-by-turn navigates to a PLACE or a SHOP, and a bare point is not
    one, so the button that starts it is not offered for one.
  */
  placeId?: string;
  shopId?: string;
}

export interface RoutePlanState {
  /** Every route the router offered, its own choice first. */
  routes: Route[];
  /** Which one is drawn and timed. Null until there is an answer. */
  chosen: Route | null;
  chosenIndex: number;
  choose: (index: number) => void;
  loading: boolean;
  failed: boolean;
  refusal: RouteRefusal | null;
  /**
   * True when the plan has a stop in the middle, and so CANNOT have
   * alternatives. Not a failure - a fact about the router - and the panel
   * says it rather than showing an empty list that looks like one.
   */
  stopsRuleOutAlternatives: boolean;
}

const IDLE = {
  routes: [] as Route[], loading: false, failed: false, refusal: null as RouteRefusal | null,
};

/** The straight-line length of the whole plan, leg by leg. */
export const planMetres = (stops: readonly LatLng[]): number => {
  let total = 0;
  for (let i = 1; i < stops.length; i += 1) total += metresBetween(stops[i - 1]!, stops[i]!);
  return total;
};

export function useRoutePlan(stops: readonly RouteStop[], mode: RouteMode): RoutePlanState {
  const [state, setState] = React.useState(IDLE);
  const [chosenIndex, setChosenIndex] = React.useState(0);

  /*
    The plan as a string, so the effect re-runs when a stop is added, moved
    or taken out and NOT when the array is rebuilt with the same stops in
    it - which it is on every render of the panel.
  */
  const planKey = stops.map((stop) => `${stop.lat},${stop.lng}`).join('|');

  React.useEffect(() => {
    if (stops.length < 2) { setState(IDLE); setChosenIndex(0); return undefined; }

    /*
      A QUESTION WHOSE ANSWER IS ARITHMETIC IS NOT WORTH ASKING - the same
      rule `route.ts` states, and the same free server on the other end.
      Measured along the whole plan rather than end to end: three short legs
      that zig-zag can be further than the straight line between the ends.
    */
    if (beyondRouter(mode, planMetres(stops))) {
      setState({ routes: [], loading: false, failed: true, refusal: 'too-far' });
      return undefined;
    }

    let live = true;
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(), ROUTE_TIMEOUT_MS);
    setState((was) => ({ ...was, loading: true, failed: false, refusal: null }));

    void (async () => {
      try {
        const res = await fetch(routePlanUrl(stops, mode), { signal: control.signal });
        const body: unknown = await res.json();
        if (!live) return;
        const routes = res.ok ? parseRouteChoices(body, mode) : [];
        setState({
          routes,
          loading: false,
          failed: routes.length === 0,
          refusal: routes.length > 0 ? null : routeRefusal(body),
        });
        /*
          BACK TO THE ROUTER'S OWN CHOICE whenever the plan changes. Keeping
          "the second one" selected across a new plan would silently hand
          somebody a route they never looked at.
        */
        setChosenIndex(0);
      } catch {
        // A timeout, an offline phone, a server having a bad afternoon.
        if (live) setState({ routes: [], loading: false, failed: true, refusal: null });
      } finally {
        clearTimeout(timer);
      }
    })();

    return () => { live = false; clearTimeout(timer); control.abort(); };
    // Keyed on the plan, not on the array identity; `stops` is read inside
    // and is correct at the moment the effect runs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey, mode]);

  const index = Math.min(chosenIndex, Math.max(0, state.routes.length - 1));
  return {
    ...state,
    chosen: state.routes[index] ?? null,
    chosenIndex: index,
    choose: setChosenIndex,
    stopsRuleOutAlternatives: stops.length > 2,
  };
}
