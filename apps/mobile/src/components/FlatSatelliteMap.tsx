/**
 * The island photographed from above, with its roads and names drawn on.
 *
 * WHY THIS IS NOT A FLAG ON THE ISLAND MAP. `TerrainMap` is a tilted, lit,
 * elevation-driven view of Ko Sichang: it lifts a terrain mesh, stands the
 * buildings up, and lays weather and a fog of war over the ground - the last
 * of those inserted `before: 'streams'`. None of those layers exist on a
 * photograph. A satellite style that kept them would be a drawing of the
 * island laid over a picture of it, and threading a mode through that file
 * would have put five conditionals inside a map that already works in order
 * to build a map that asks a different question.
 *
 * The two answer different questions, so they are two components. The 3D map
 * answers "what does this place look like". This one answers "where is this,
 * and how do I get there" - the question somebody has while standing in it.
 *
 * WHAT IT SHARES, so the two cannot drift apart: `satelliteStyle()` builds
 * its roads from the same layer definitions the island's style uses, and the
 * pins are drawn by the same `place-map-marker` helpers every other map here
 * uses. The only thing invented in this file is the camera.
 *
 * Loaded lazily by `SamuiMap`, and only in a browser, for the same reason
 * `TerrainMap` is: it imports `maplibre-gl` at the top, which is a large
 * dependency that reaches for `window` as it loads.
 */

import React from 'react';
import { View } from 'react-native';
import {
  AttributionControl, type GeoJSONSource, Map as MapLibreMap, Marker, NavigationControl,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
/*
  WITHOUT THIS THE MAP IS A PHOTOGRAPH AND NOTHING ELSE, and it fails
  quietly. MapLibre 6 does its vector work in a worker it cannot locate
  under Metro (see `maplibre-worker.ts`); with no worker the RASTER imagery
  still draws, so the screen looks nearly right, while every vector source -
  the roads, the names - never loads and the map's own `load` event never
  fires. That took a round of "why are there no pins" to find, so
  `map-components-worker.test.ts` now fails if a component builds a Map
  without this line.
*/
import './maplibre-worker.ts';
import type { Area, ScoredPlace } from '@chivago/core';
import type { Shop } from '../api/shops.ts';
import { t } from '../i18n/locale.ts';
import { satelliteStyle } from './terrain-style.ts';
import { shopMarkerSvg } from './shop-map-marker.tsx';
import { PLACE_SCORE_CSS, placeMarkerHtml, placeMarkerVisual } from './place-map-marker.tsx';

type LngLat = { lng: number; lat: number };

export interface FlatSatelliteMapProps {
  area: Area;
  places?: readonly ScoredPlace[];
  onSelect?: (place: ScoredPlace) => void;
  shops?: readonly Shop[];
  onSelectShop?: (shop: Shop) => void;
  /** Where the traveller is, from the app's own fix. Null until there is one. */
  here?: (LngLat & { accuracy?: number | null }) | null;
  /** The line to the place they asked for, in GeoJSON order: [lng, lat]. */
  way?: readonly [number, number][] | null;
  height: number;
  hour?: number;
  /** Told when MapLibre could not start, so the screen can fall back. */
  onFail?: (reason: string) => void;
}

/**
 * The hour the labels are lit for.
 *
 * Only the names, and the sea showing through where a tile has not arrived,
 * read it. The photograph was taken when it was taken: no palette of ours
 * changes what the sun was doing over Ko Sichang that day, which is half the
 * point of showing a photograph.
 */
const DEFAULT_HOUR = 12;

/** The ids this map's own route layers use, prefixed so the style cannot collide. */
export const FLAT_ROUTE = {
  source: 'cg-flat-way', casing: 'cg-flat-way-casing', line: 'cg-flat-way-line',
} as const;

/**
 * The route's two colours, the same pair `navigation-layers.ts` picked and
 * for the same reason: a dark casing under a bright line carries its own
 * contrast, so it stays readable over dark forest AND bright sand. A single
 * line is legible over one of them.
 */
const ROUTE_CASING = '#07243A';
const ROUTE_LINE = '#15C8D8';

const MARKER_CSS = `
${PLACE_SCORE_CSS}
.cg-flat-pin{width:30px;height:30px;border-radius:50%;background:var(--marker-colour,#2E7BCB);
  border:2px solid #FFFFFF;box-shadow:0 2px 6px rgba(7,36,58,.45);display:flex;
  align-items:center;justify-content:center;cursor:pointer}
.cg-flat-pin img{width:18px;height:18px;display:block}
.cg-flat-pin:focus-visible{outline:3px solid #15C8D8;outline-offset:2px}
.cg-flat-here{width:18px;height:18px;border-radius:50%;background:#15C8D8;
  border:3px solid #FFFFFF;box-shadow:0 0 0 2px rgba(7,36,58,.35)}
`;

export function FlatSatelliteMap(props: FlatSatelliteMapProps) {
  const holder = React.useRef<HTMLDivElement | null>(null);
  const map = React.useRef<MapLibreMap | null>(null);
  const markers = React.useRef<Marker[]>([]);
  const ready = React.useRef(false);
  /*
    The props, reachable from inside the map without rebuilding it. The
    callbacks change identity every render and the map is built once, so the
    effect below stays keyed on the area alone - rebuilding it on a callback
    would throw away somebody's pan every time the screen re-rendered.
  */
  const latest = React.useRef(props);
  latest.current = props;

  const { area, height } = props;
  const hour = props.hour ?? DEFAULT_HOUR;

  React.useEffect(() => {
    const holderEl = holder.current;
    if (!holderEl || map.current) return undefined;
    let m: MapLibreMap;
    try {
      m = new MapLibreMap({
        container: holderEl,
        style: satelliteStyle(hour),
        center: [area.center.lng, area.center.lat],
        zoom: 13,
        /*
          FLAT, AND IT STAYS FLAT. `maxPitch: 0` is the whole difference
          between this camera and the island's, and it is enforced here
          rather than by remembering not to tilt. A satellite sheet tilted is
          a photograph stretched into the distance: the 3D map earns that
          with a terrain mesh under it, and this map has none to earn it
          with.
        */
        pitch: 0,
        maxPitch: 0,
        bearing: 0,
        /*
          Rotation stays, and the compass below is how you undo it. Turning
          the map to face the way you are walking is the reason people turn
          paper maps around, and it costs nothing to allow.
        */
        dragRotate: true,
        // Esri has no tile past 19 and the island needs none; past the
        // provider's maxzoom MapLibre stretches the last tile rather than
        // admitting there is nothing there.
        maxZoom: 18,
        minZoom: 9,
        // Added by hand below, so the credit is placed rather than default.
        attributionControl: false,
      });
    } catch (error) {
      latest.current.onFail?.(error instanceof Error ? error.message : 'map-failed');
      return undefined;
    }
    map.current = m;

    /*
      ATTRIBUTION IS NOT OURS TO STYLE AWAY. Esri's terms and OpenStreetMap's
      licence each require the credit to be on the map. `satelliteStyle` puts
      both strings on the SOURCE, so MapLibre reads them from the same place
      that names the tiles - one fact, so a provider swapped tomorrow cannot
      be credited as the old one. Compact because the map is small on a
      phone; compact folds the text behind an (i), it does not remove it.
    */
    m.addControl(new AttributionControl({ compact: true }), 'bottom-right');
    /*
      Zoom, and a compass. The compass is the only way back to north once
      rotation is allowed, and MapLibre shows it only once the map is turned.
    */
    m.addControl(new NavigationControl({ showZoom: true, showCompass: true, visualizePitch: false }), 'top-right');

    const style = document.createElement('style');
    style.textContent = MARKER_CSS;
    holderEl.appendChild(style);

    /*
      A missing TILE is not a broken map and must not trigger the fallback:
      the island sits at the edge of a few tile pyramids and a 404 out at sea
      is normal. A style that never loaded IS broken, and only that is
      reported upwards.
    */
    const onError = (event: { error?: { message?: string } }) => {
      const message = String(event?.error?.message ?? '');
      if (/style|glyph/i.test(message)) latest.current.onFail?.(message.slice(0, 200));
    };
    m.on('error', onError);

    const onLoad = () => {
      ready.current = true;
      drawRoute(m, latest.current.way ?? null);
      drawPins(m, markers, latest.current);
    };
    m.on('load', onLoad);

    return () => {
      ready.current = false;
      for (const marker of markers.current) marker.remove();
      markers.current = [];
      m.remove();
      map.current = null;
    };
    // The area is the frame, and a new frame is a new map - the same key the
    // island map is rebuilt on.
  }, [area.key, area.center.lat, area.center.lng, hour]);

  // The pins follow the data without rebuilding the map, so changing a
  // filter does not throw away somebody's pan and zoom.
  React.useEffect(() => {
    const m = map.current;
    if (m && ready.current) drawPins(m, markers, latest.current);
  }, [props.places, props.shops, props.here]);

  React.useEffect(() => {
    const m = map.current;
    if (m && ready.current) drawRoute(m, props.way ?? null);
  }, [props.way]);

  return (
    <View style={{ height, overflow: 'hidden' }}>
      {React.createElement('div', {
        ref: holder,
        style: { width: '100%', height: '100%' },
        'data-testid': 'flat-satellite-map',
      })}
    </View>
  );
}

/**
 * The way there, over the photograph.
 *
 * Under the NAMES and over everything else. `satelliteStyle` keeps a layer
 * called `place-labels` precisely so a route can be put beneath it: the one
 * thing a traveller cross-checks a drawn line against is the name of the
 * road it is running along, and a line drawn over that name hides it.
 */
function drawRoute(m: MapLibreMap, way: readonly [number, number][] | null) {
  const line = way && way.length > 1 ? way : [];
  const data = {
    type: 'Feature' as const, properties: {},
    geometry: { type: 'LineString' as const, coordinates: line as [number, number][] },
  };
  const existing = m.getSource(FLAT_ROUTE.source) as GeoJSONSource | undefined;
  if (existing) { existing.setData(data); return; }
  // Nothing to draw and nothing drawn: do not add an empty source, so a map
  // with no route has no route layers at all.
  if (line.length === 0) return;
  m.addSource(FLAT_ROUTE.source, { type: 'geojson', data } as never);
  const before = m.getLayer('place-labels') ? 'place-labels' : undefined;
  m.addLayer({
    id: FLAT_ROUTE.casing, type: 'line', source: FLAT_ROUTE.source,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ROUTE_CASING, 'line-width': 8, 'line-opacity': 0.9 },
  } as never, before);
  m.addLayer({
    id: FLAT_ROUTE.line, type: 'line', source: FLAT_ROUTE.source,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ROUTE_LINE, 'line-width': 4 },
  } as never, before);
}

/**
 * The places, the shops and the traveller, as HTML markers.
 *
 * Markers rather than symbol layers, because that is what every other map on
 * this project uses for a pin - down to the same `placeMarkerHtml`. One look
 * for a pin wherever it is drawn, and a category colour that cannot be right
 * on the island and wrong here.
 */
function drawPins(
  m: MapLibreMap,
  markers: React.MutableRefObject<Marker[]>,
  props: FlatSatelliteMapProps,
) {
  for (const marker of markers.current) marker.remove();
  markers.current = [];

  const pin = (className: string, html: string, label: string, onPress: (() => void) | null) => {
    const el = document.createElement('div');
    el.className = className;
    el.innerHTML = html;
    el.setAttribute('aria-label', label);
    if (onPress) {
      el.setAttribute('role', 'button');
      el.tabIndex = 0;
      el.addEventListener('click', onPress);
      el.addEventListener('keydown', (event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onPress(); }
      });
    }
    return el;
  };

  for (const place of props.places ?? []) {
    if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng)) continue;
    const el = pin('cg-flat-pin', placeMarkerHtml(place), t(place.name), () => props.onSelect?.(place));
    el.style.setProperty('--marker-colour', placeMarkerVisual(place).colour);
    markers.current.push(new Marker({ element: el }).setLngLat([place.lng, place.lat]).addTo(m));
  }

  for (const shop of props.shops ?? []) {
    if (!Number.isFinite(shop.lat) || !Number.isFinite(shop.lng)) continue;
    const el = pin(
      'cg-flat-pin', shopMarkerSvg(shop.category), `${shop.category}: ${shop.name}`,
      props.onSelectShop ? () => props.onSelectShop?.(shop) : null,
    );
    markers.current.push(
      new Marker({ element: el }).setLngLat([shop.lng as number, shop.lat as number]).addTo(m),
    );
  }

  /*
    YOU ARE HERE. Drawn last so it sits over the places: on a map somebody is
    standing in, where THEY are is the pin that must never be the one hidden
    underneath another.
  */
  const here = props.here;
  if (here && Number.isFinite(here.lat) && Number.isFinite(here.lng)) {
    const el = pin('cg-flat-here', '', 'You are here', null);
    markers.current.push(new Marker({ element: el }).setLngLat([here.lng, here.lat]).addTo(m));
  }
}
