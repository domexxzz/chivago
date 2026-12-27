/**
 * What the navigator tells its map, and who is holding the camera.
 *
 * Out of `NavigateScreen` so that the questions a traveller notices - does +
 * keep following me, does the map stay where I dragged it - can be asked
 * without a screen or a map. Everything goes through `send(command)`; which
 * map is listening, the drawn island or a road map, is not known here.
 */

import React from 'react';
import { maneuverPoint, remainingLine, travelledLine, type LatLng } from '@chivago/core';

import {
  ACCURACY_RING_FROM_M, accuracyRadius, navigationCamera, navigationPadding, pointsFeature, routeBounds,
} from '../components/navigation-layers.ts';
import type { NavigationMapHandle } from '../components/NavigationMapView.tsx';
import { isCameraOwned } from './machine.ts';
import type { Navigator } from './use-navigation.ts';

/** Room the banner and the panel take, for the camera's padding. */
export const BANNER_H = 96;
export const PANEL_H = 150;
/** The arrival card, whose two buttons stand on each other. */
export const ARRIVED_H = 224;
/** The preview's card stands under the map, not over it: this is only air, for the letter at the end. */
const PREVIEW_AIR = 44;

/** How far + and - may take the following camera, as web-map zooms. */
export const CLOSEST_ZOOM = 18.4;
export const FARTHEST_ZOOM = 14.4;
const ZOOM_STEP = 0.7;

/** Roughly the gap between two fixes: the map glides rather than steps. */
const GLIDE_MS = 900;
/** An answer to a thumb is quicker than that. */
const PRESS_MS = 280;

const clampZoom = (zoom: number) => Math.min(CLOSEST_ZOOM, Math.max(FARTHEST_ZOOM, zoom));

/** Before setting off, and while the start is being worked out. */
export const isPreviewing = (status: Navigator['status']): boolean =>
  status === 'idle' || status === 'preview' || status === 'acquiring-location' || status === 'routing';

export interface MapDriverInput {
  map: React.RefObject<NavigationMapHandle | null>;
  nav: Pick<Navigator, 'status' | 'route' | 'progress' | 'fix' | 'releaseCamera'>;
  /** The line to show before setting off: the chosen way, when the router has answered. */
  previewLine: readonly (readonly [number, number])[] | null;
  origin: LatLng | null;
  destination: LatLng | null;
  previewPanelHeight: number;
  width: number;
  height: number;
}

export interface MapDriver {
  onMapReady: () => void;
  /** The traveller moved the map themselves. It stays where they put it. */
  onUserMovedMap: () => void;
  /** True while the map is where the traveller put it, which is not the same as showing the whole way. */
  isMovedByHand: boolean;
  /** The whole way at once, asked for by its button. */
  showWhole: () => void;
  zoom: (delta: 1 | -1) => void;
}

export function useMapDriver({
  map, nav, previewLine, origin, destination, previewPanelHeight, width, height,
}: MapDriverInput): MapDriver {
  /*
    WHETHER THE MAP IS THERE TO BE TOLD ANYTHING.

    On the web the map is behind a lazy import, so for the first few hundred
    milliseconds `map.current` is NULL - there is no component yet to queue
    into - and every send in that window is simply dropped. The effects below
    have no reason to run again afterwards, because their inputs have not
    changed, so the result was a map that drew the island and nothing else:
    no route, no arrow, and a camera still sitting where it opened.

    Making every send depend on this turns the map's arrival into a change
    the effects can see, which re-runs each of them exactly once.

    IT IS A COUNTER, NOT A FLAG, and that is not fussiness - a boolean was
    the first version and it was wrong twice over. A map can report ready
    more than once: the style is rebuilt when the island's hour changes, a
    WebView that crashed comes back, the road map takes over from an island
    that would not draw, and in development every save re-creates it. The
    second map starts EMPTY, and with a flag already true nothing re-ran, so
    the screen sat over an island with no route, no arrow and a camera that
    had stopped following. Counting the readies makes each new map a change
    the effects can see.
  */
  const [mapGeneration, setMapGeneration] = React.useState(0);
  const onMapReady = React.useCallback(() => setMapGeneration((n) => n + 1), []);

  // The machine's own answer, not a list repeated here: a state added there
  // and forgotten here is a camera that silently stops following.
  const following = isCameraOwned(nav.status);
  const previewing = isPreviewing(nav.status);

  /*
    WHICH LINE IS ON THE MAP.

    Before setting off it is the preview's - the same line the map screen
    draws, straight when the router said nothing. Once following it is the
    navigator's own, split at the traveller's position so the road behind
    can be drawn differently from the road ahead.
  */
  const drawn = React.useMemo(() => {
    if (nav.route) {
      return {
        remaining: remainingLine(nav.route.line, nav.progress),
        travelled: travelledLine(nav.route.line, nav.progress),
        whole: nav.route.line,
      };
    }
    const line = (previewLine
      ?? (origin && destination ? [[origin.lng, origin.lat], [destination.lng, destination.lat]] : [])) as [number, number][];
    return { remaining: line, travelled: [] as [number, number][], whole: line };
  }, [nav.route, nav.progress, previewLine, origin, destination]);

  const maneuverPoints = React.useMemo(() => {
    if (!nav.route) return [];
    return nav.route.maneuvers
      .map((_, index) => maneuverPoint(nav.route!, index))
      .filter((point): point is { lat: number; lng: number } => point !== null);
  }, [nav.route]);
  const routeStart = React.useMemo(
    () => (drawn.whole[0] ? { lng: drawn.whole[0][0], lat: drawn.whole[0][1] } : origin),
    [drawn.whole, origin],
  );

  // The route, sent when the route changes - NOT once per fix. The two lines
  // do change per fix (the split moves), which is why this is keyed on their
  // lengths and endpoints rather than on the route object alone.
  const routeKey = `${drawn.whole.length}:${drawn.travelled.length}:${drawn.remaining.length}`;
  React.useEffect(() => {
    map.current?.send({
      type: 'SET_ROUTE',
      remaining: drawn.remaining,
      travelled: drawn.travelled,
      points: pointsFeature(maneuverPoints, destination, routeStart),
    });
  }, [map, mapGeneration, routeKey, drawn.remaining, drawn.travelled, maneuverPoints, destination, routeStart]);

  // The arrow and its ring, once per fix. The one message that is allowed to
  // be frequent, and the one that must never touch the document.
  React.useEffect(() => {
    const fix = nav.fix;
    if (!fix) return;
    const ring = fix.accuracyM !== null && fix.accuracyM >= ACCURACY_RING_FROM_M
      ? accuracyRadius(fix.accuracyM, fix.lat)
      : 0;
    map.current?.send({
      type: 'UPDATE_POSITION',
      lng: fix.lng,
      lat: fix.lat,
      bearing: nav.progress?.bearingDeg ?? fix.headingDeg ?? 0,
      accuracyM: fix.accuracyM,
      radius: ring,
    });
  }, [map, mapGeneration, nav.fix, nav.progress]);

  const padding = React.useMemo(() => navigationPadding(width, height, BANNER_H, PANEL_H), [width, height]);

  /*
    + AND - WHILE BEING FOLLOWED change how near the following camera sits,
    and nothing else. They used to let go of the traveller, and letting go
    asks for the whole route: one press of "closer" went as far out as there
    is. What the traveller chose is kept for the rest of the trip, on top of
    what their speed asks for.
  */
  const [nearer, setNearer] = React.useState(0);
  const pressed = React.useRef(false);

  // The following camera. Skipped entirely in `overview`, which is the
  // traveller's camera - the progress underneath it keeps running.
  const camera = following ? navigationCamera(nav.progress, nav.fix) : null;
  const zoomNow = camera ? clampZoom(camera.zoom + nearer) : null;
  const firstFrame = React.useRef(true);
  // A new map opens wherever it was built, not where the traveller is. The
  // first frame onto it is a jump, as it was at the start of the trip.
  React.useEffect(() => { firstFrame.current = true; }, [mapGeneration]);
  React.useEffect(() => {
    if (!camera || zoomNow === null) return;
    map.current?.send({
      type: 'CAMERA',
      centre: camera.centre,
      bearing: camera.bearing,
      zoom: zoomNow,
      pitch: camera.pitch,
      padding,
      // The first frame jumps; every frame after it eases over roughly the
      // gap between fixes, which is what makes the map glide rather than
      // step. A longer ease than the gap would still be running when the
      // next one replaced it.
      duration: firstFrame.current ? 0 : pressed.current ? PRESS_MS : GLIDE_MS,
    });
    firstFrame.current = false;
    pressed.current = false;
  }, [map, mapGeneration, camera?.centre[0], camera?.centre[1], camera?.bearing, zoomNow, camera?.pitch, padding]);

  const zoom = React.useCallback((delta: 1 | -1) => {
    if (!camera || zoomNow === null) { map.current?.send({ type: 'ZOOM', delta }); return; }
    // From where the camera IS, so that presses past the end are not owed back.
    const next = clampZoom(zoomNow + delta * ZOOM_STEP);
    // Already as near as it goes: nothing moves, and the next fix is not an answer to a thumb.
    if (next === zoomNow) return;
    pressed.current = true;
    setNearer(next - camera.zoom);
  }, [map, camera, zoomNow]);

  // The overview, and the preview, both frame the whole route.
  // Router geometry may stop at the nearest walkable road instead of the
  // exact place coordinate. Frame the endpoint markers as well as the road,
  // otherwise B can sit just beyond the fitted line and under the panel.
  const framedCoordinates = React.useMemo(() => [
    ...drawn.whole,
    ...(routeStart ? [[routeStart.lng, routeStart.lat] as [number, number]] : []),
    ...(destination ? [[destination.lng, destination.lat] as [number, number]] : []),
  ], [drawn.whole, routeStart, destination]);
  const bounds = React.useMemo(() => routeBounds(framedCoordinates), [framedCoordinates]);
  const arrived = nav.status === 'arrived';
  const framed = nav.status === 'overview' || previewing || arrived;
  const boundsKey = bounds ? bounds.flat().join(',') : '';

  /*
    A MAP SOMEBODY MOVED STAYS WHERE THEY PUT IT. Letting go of the camera and
    asking for the whole way end in the same state, so without this a drag was
    answered by the map running off to the overview under the finger.
  */
  const [isMovedByHand, setMovedByHand] = React.useState(false);
  React.useEffect(() => { if (following || arrived) setMovedByHand(false); }, [following, arrived]);
  // Nobody has moved a map that has only just been built.
  React.useEffect(() => { setMovedByHand(false); }, [mapGeneration]);
  React.useEffect(() => {
    if (!framed || !bounds || isMovedByHand) return;
    firstFrame.current = true;
    map.current?.send({
      type: 'FIT',
      bounds,
      padding: {
        top: previewing ? 70 : BANNER_H,
        bottom: previewing ? PREVIEW_AIR : arrived ? ARRIVED_H : PANEL_H,
        left: 40, right: 40,
      },
    });
  }, [map, mapGeneration, framed, arrived, isMovedByHand, boundsKey, previewing, previewPanelHeight]);

  const { releaseCamera } = nav;
  // Before setting off there is nothing to hold on to: the next way chosen is framed as it always was.
  const onUserMovedMap = React.useCallback(() => { setMovedByHand(!previewing); releaseCamera(); }, [previewing, releaseCamera]);
  const showWhole = React.useCallback(() => { setMovedByHand(false); releaseCamera(); }, [releaseCamera]);

  return { onMapReady, onUserMovedMap, isMovedByHand, showWhole, zoom };
}
