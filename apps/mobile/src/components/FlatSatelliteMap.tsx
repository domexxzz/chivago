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
import { piersIn, trapsIn, type Area, type FairLot, type Quest, type QuestProgress, type ScoredPlace } from '@chivago/core';
import type { Shop } from '../api/shops.ts';
import { t } from '../i18n/locale.ts';
import {
  EXPAND_BUTTON_CLEAR_PX, type FlatBasemap, type FlatMapHandle, QUEST_MARK_OFFSET,
  boundsOf, crowdOffsets, flatBasemapStyle, questOffsets,
} from './terrain-style.ts';
import { MAP_MARKS_CSS, lotMarkEl, pierMarkEl, questMarkEl, stopMarkEl, tagsToKeep, trapMarkEl, type BusStop } from './map-marks.ts';
import {
  CLUSTER, CLUSTER_MAX_ZOOM, CLUSTER_MIN_POINTS, CLUSTER_RADIUS_PX,
  type ClusterPoint, clusterLabel, clusterRadius, clusterSourceData, fillClusterSource,
} from './marker-clusters.ts';
import { shopMarkerSvg } from './shop-map-marker.tsx';
import { PLACE_SCORE_CSS, placeMarkerHtml, placeMarkerVisual } from './place-map-marker.tsx';

type LngLat = { lng: number; lat: number };

export interface FlatSatelliteMapProps {
  area: Area;
  places?: readonly ScoredPlace[];
  onSelect?: (place: ScoredPlace) => void;
  shops?: readonly Shop[];
  onSelectShop?: (shop: Shop) => void;
  /** Pins the concierge returned together: a gold ring, as on the island map. */
  highlightedPlaceIds?: ReadonlySet<string>;
  /** Places with an approved story on them: a gold ring (docs/45). */
  storied?: ReadonlySet<string>;
  /**
   * Today's quests, where the work is. The island map has drawn these all
   * along; this map drew none, so switching to the photograph lost every
   * quest on the island.
   */
  quests?: readonly Quest[];
  progress?: Readonly<Record<string, QuestProgress>>;
  onOpenQuest?: (id: string) => void;
  /** Bus stops serving the area. Piers and trash traps come from the area itself. */
  stops?: readonly BusStop[];
  /** A fair's lots and the one asked for (docs/66). */
  fairLots?: readonly FairLot[] | null;
  fairFocus?: FairLot | null;
  /** Where the traveller is, from the app's own fix. Null until there is one. */
  here?: (LngLat & { accuracy?: number | null }) | null;
  /** The line to the place they asked for, in GeoJSON order: [lng, lat]. */
  way?: readonly [number, number][] | null;
  height: number;
  hour?: number;
  /**
   * The small map on the tab, rather than the expanded one.
   *
   * It decides whether MapLibre draws its own zoom buttons: on the small map
   * it must NOT, because the screen draws its own and MapLibre's land in the
   * same corner as the language picker and the expand button. The island map
   * answers this question the same way, for the same reason.
   */
  compact?: boolean;
  /**
   * The map opened full screen, where the screen's own buttons sit in
   * different corners than they do on the tab. Both the credit's corner and
   * the expand button's clearance depend on it: full screen there IS no
   * expand button, and the bottom left belongs to the layers and basemap
   * buttons instead.
   */
  expanded?: boolean;
  /**
   * How much of the frame the screen's own chrome already covers, top and
   * bottom. The controls and the credit are pushed inside it, so nothing
   * MapLibre draws ends up underneath something the app drew.
   */
  inset?: { top: number; bottom: number };
  /**
   * Somewhere the screen wants looked at, usually a search result.
   *
   * `at` is a timestamp and it is the whole point of the shape: picking the
   * same pier twice is two requests to look at it, and `{lat, lng}` alone
   * cannot tell the second one from the first, so the map would sit still
   * after somebody had panned away and asked again.
   *
   * It FLIES rather than jumps. The flight is what says "this is the same
   * map, moved" instead of "here is a different map", and on an island this
   * small it costs well under a second.
   */
  focus?: { lat: number; lng: number; at: number } | null;
  /**
   * Which basemap it wears. See `FlatBasemap` for what each is FOR.
   *
   * Changing it swaps the style in place rather than rebuilding the map,
   * so a traveller who has panned to the far jetty is still looking at the
   * far jetty afterwards - which is the whole reason somebody switches
   * basemap mid-look.
   */
  /** The ways offered and not taken, drawn muted and dashed under the chosen one. */
  alternates?: [number, number][][];
  basemap?: FlatBasemap;
  /** The screen's own buttons reach the map through this. */
  flatMapRef?: React.Ref<FlatMapHandle>;
  /** Told when MapLibre could not start, so the screen can fall back. */
  onFail?: (reason: string) => void;
  /**
   * TAKING A PIN instead of showing one: an operator marking where their own
   * shop is. Given, every tap on the ground reports a coordinate.
   *
   * THE PHOTOGRAPH IS WHY THIS MAP TAKES THE PIN AND THE ISLAND MAP DOES
   * NOT. A drawing can only say "this is a road, and here is its name"; a
   * person marking their own shop knows the building, not the coordinate,
   * and on a drawing there is no building to know. On the imagery they find
   * their own roof, the yard next to it, the bend in the lane - which is the
   * difference between a pin they placed and a pin they guessed.
   *
   * Picking also turns rotation OFF, which this map otherwise allows on
   * purpose (see `dragRotate`). Turning the sheet to face the way you walk
   * is right when you are reading it and wrong when you are aiming at it:
   * north not being up means the lane they know does not run the way they
   * know it.
   */
  onPickCoordinate?: (point: { lat: number; lng: number }) => void;
  /** Where the pin stands now, so re-opening the picker keeps the last one. */
  selectedCoordinate?: { lat: number; lng: number } | null;
}

/**
 * How close the map goes when it is sent somewhere.
 *
 * Close enough that the pin's neighbours are distinguishable, not so close
 * that the photograph turns to mush and nothing around it is recognisable.
 */
export const FOCUS_ZOOM = 16;

/**
 * The hour the labels are lit for.
 *
 * Only the names, and the sea showing through where a tile has not arrived,
 * read it. The photograph was taken when it was taken: no palette of ours
 * changes what the sun was doing over Ko Sichang that day, which is half the
 * point of showing a photograph.
 */
const DEFAULT_HOUR = 12;

/**
 * How far outside the area somebody may wander, in degrees - about 11 km.
 *
 * Enough to follow a ferry out of the frame or see the mainland across the
 * strait, and not so much that the island can be lost off the edge.
 */
const BOUNDS_SLACK = 0.1;

/** The ids this map's own route layers use, prefixed so the style cannot collide. */
export const FLAT_ROUTE = {
  source: 'cg-flat-way', casing: 'cg-flat-way-casing', line: 'cg-flat-way-line',
  /** The ways the router offered that were not chosen. */
  others: 'cg-flat-way-others', othersLine: 'cg-flat-way-others-line',
} as const;

/**
 * The route's two colours, the same pair `navigation-layers.ts` picked and
 * for the same reason: a dark casing under a bright line carries its own
 * contrast, so it stays readable over dark forest AND bright sand. A single
 * line is legible over one of them.
 */
const ROUTE_CASING = '#07243A';
const ROUTE_LINE = '#15C8D8';
/**
 * A WAY THAT WAS OFFERED AND NOT TAKEN.
 *
 * The chosen route's own colours, held back: the same dark casing so it
 * still reads over sand and over forest, and the bright line dropped to a
 * grey that cannot be mistaken for the one being followed. Two cyan lines
 * on one map is a traveller choosing which to walk by guessing.
 */
const ALTERNATE_LINE = '#8FA8B4';
/** The group disc. The app's own deep brand blue, so it is read as ours. */
const CLUSTER_FILL = '#07243A';

const MARKER_CSS = `
${PLACE_SCORE_CSS}
${MAP_MARKS_CSS}
/*
  MapLibre pins its corners to the map's rectangle, which here runs under the
  screen's header and under the sheet at the bottom. These two variables are
  how the island map tells it otherwise, and they are read from the holder, so
  one number moved on the screen moves the controls and the credit together.
*/
.maplibregl-ctrl-top-right{top:calc(var(--cg-inset-top,0px) + var(--cg-corner-clear,0px))}
.maplibregl-ctrl-bottom-left,.maplibregl-ctrl-bottom-right{bottom:var(--cg-inset-bottom,0px)}
/*
  FULL SCREEN PUTS THE CREDIT ON THE OTHER SIDE, which is what the island map
  does and for the same reason: expanded, the bottom left belongs to the
  layers and basemap buttons, and the folded (i) came to rest on the lower
  edge of one of them. The bottom right is empty below the download button.

  ON THE TAB IT MUST NOT MOVE. The companion sits in the bottom right there,
  and this rule keyed on the wrong signal once already - fullScreenControls,
  which MapScreen passes to BOTH views - which put the credit on the mascot.
*/
.cg-flat-expanded .maplibregl-ctrl-bottom-left{left:auto;right:10px}
.cg-flat-pin{width:30px;height:30px;border-radius:50%;background:var(--marker-colour,#2E7BCB);
  border:2px solid #FFFFFF;box-shadow:0 2px 6px rgba(7,36,58,.45);display:flex;
  align-items:center;justify-content:center;cursor:pointer}
/*
  LARGER THAN THE DISC, AS ON THE ISLAND MAP. The icon files are four fifths
  empty edge, so at the size of the picture they came out as a dot. The edge
  must not take a tap: it lies over the pins beside this one.
*/
.cg-flat-pin img{width:67px;height:67px;max-width:none;display:block;flex:none;pointer-events:none}
/* A kind of shop with no picture is drawn as a line icon, which has no size of its own. */
.cg-flat-pin svg{width:15px;height:15px;display:block;flex:none;color:#FFFFFF}
.cg-flat-pin:focus-visible{outline:3px solid #15C8D8;outline-offset:2px}
/* The island map's two rings, in this map's size: a story, and a concierge pick. */
.cg-flat-pin.cg-storied{box-shadow:0 0 0 3px #F2B84B,0 2px 6px rgba(7,36,58,.45)}
.cg-flat-pin.cg-recommended{box-shadow:0 0 0 3px #F2B84B,0 0 0 6px rgba(255,255,255,.9),0 3px 8px rgba(7,36,58,.5)}
.cg-flat-cluster{width:var(--cluster-size,36px);height:var(--cluster-size,36px);border-radius:50%;
  background:#07243A;border:2px solid #FFFFFF;box-shadow:0 2px 6px rgba(7,36,58,.45);
  display:flex;align-items:center;justify-content:center;cursor:pointer;
  color:#FFFFFF;font-weight:700;font-size:13px;line-height:1}
.cg-flat-cluster:focus-visible{outline:3px solid #15C8D8;outline-offset:2px}
.cg-flat-here{width:18px;height:18px;border-radius:50%;background:#15C8D8;
  border:3px solid #FFFFFF;box-shadow:0 0 0 2px rgba(7,36,58,.35)}
/*
  The pin an operator is placing. The app's blue, ringed in white and with a
  shadow under it, because imagery has no quiet background to sit on: over a
  pale roof a plain blue dot is a smudge and over dark water it disappears.
  Bigger than the here-dot, which reports a fix nobody chose; this one is
  being aimed, so it has to be visible while the hand is over it.
*/
.cg-pick-pin{width:22px;height:22px;border-radius:50%;background:#0077B6;
  border:4px solid #FFFFFF;box-shadow:0 2px 10px rgba(7,36,58,.45)}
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

  React.useImperativeHandle(props.flatMapRef, () => ({
    zoomIn: () => map.current?.zoomIn(),
    zoomOut: () => map.current?.zoomOut(),
    resetNorth: () => map.current?.resetNorth(),
    recentre: () => map.current?.fitBounds(boundsOf(area.bbox), { padding: 24, bearing: 0, pitch: 0 }),
  }), [area.bbox]);

  React.useEffect(() => {
    const holderEl = holder.current;
    if (!holderEl || map.current) return undefined;
    /*
      Read once, at build time, like every other option passed below: the
      picker opens as its own full-screen map, so this never changes under a
      map that is already standing.
    */
    const picking = Boolean(latest.current.onPickCoordinate);
    let m: MapLibreMap;
    try {
      m = new MapLibreMap({
        container: holderEl,
        style: flatBasemapStyle(props.basemap ?? 'hybrid', hour),
        /*
          FITTED TO THE AREA, not parked at a zoom somebody liked once.

          A fixed zoom framed Ko Sichang with half the window of open sea
          around it: the island sat small in the middle and every pin in the
          town piled into the same few hundred pixels. The island map fits
          the area's own box for exactly this reason, and the areas are
          different sizes, so one number could never have suited them all.

          Fitting spends the frame on the island instead of the Gulf, which
          is the cheapest thing that separates crowded pins - they are placed
          in ground coordinates, so the further apart the ground is drawn the
          further apart they are.
        */
        bounds: boundsOf(area.bbox),
        fitBoundsOptions: { padding: 24, bearing: 0, pitch: 0 },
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
        dragRotate: !picking,
        // Esri has no tile past 19 and the island needs none; past the
        // provider's maxzoom MapLibre stretches the last tile rather than
        // admitting there is nothing there.
        maxZoom: 18,
        minZoom: 9,
        /*
          The frame is one island, not a world map. Without this a stray
          scroll leaves somebody in the middle of the Gulf of Thailand with
          no landmark to get back by - the island map locks its frame for the
          same reason, and `slack` is a comfortable margin rather than a cage.
        */
        maxBounds: [
          [area.bbox.minLng - BOUNDS_SLACK, area.bbox.minLat - BOUNDS_SLACK],
          [area.bbox.maxLng + BOUNDS_SLACK, area.bbox.maxLat + BOUNDS_SLACK],
        ],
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
    /*
      BOTTOM LEFT, where the island map puts it. Bottom right on this screen
      is the companion's corner, and a credit underneath a mascot is a credit
      nobody can read - which is the one thing attribution may not be.
    */
    m.addControl(new AttributionControl({ compact: true }), 'bottom-left');
    /*
      Zoom and a compass, ON THE EXPANDED MAP ONLY.

      The small map's top right already holds the area picker, the language
      button and the profile button, with the expand button just under them.
      MapLibre's control group went straight underneath all of that: the
      minus and the compass showed, the plus was clipped off the top edge,
      and the whole group sat on buttons that were there first. The screen
      draws its own zoom on the small map, so the honest fix is not to draw a
      second set - it is to draw none.

      The compass is kept where the group IS drawn: it is the only way back
      to north once rotation is allowed, and MapLibre reveals it only once
      the map has actually been turned.
    */
    /*
      AND NOT WHERE THE SCREEN DRAWS ITS OWN EITHER. A `flatMapRef` is the
      screen saying it has a control stack of its own and this map's handle
      is wired to it (`map-controls.tsx`), which means a MapLibre group here
      would be a SECOND plus, minus and compass in a different corner, doing
      the same four things. That is the exact fault this map was already
      carrying in its top right, one corner along.
    */
    if (!latest.current.compact && !latest.current.flatMapRef) {
      m.addControl(new NavigationControl({ showZoom: true, showCompass: true, visualizePitch: false }), 'top-right');
    }

    /*
      THE PIN THE OPERATOR IS PLACING. One marker, moved, rather than one
      per tap - a trail of every place they nearly chose is not a record of
      anything, and the last tap is the answer.

      Taps that land on MapLibre's own furniture are not ground: the zoom
      buttons, the credit and any marker already standing. Without this,
      pressing (+) to look closer at the roof also moves the pin to whatever
      is under the button.
    */
    if (picking) {
      let pin: Marker | null = null;
      const standAt = (point: { lat: number; lng: number }) => {
        if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return;
        if (pin) { pin.setLngLat([point.lng, point.lat]); return; }
        const el = document.createElement('div');
        el.setAttribute('aria-hidden', 'true');
        el.className = 'cg-pick-pin';
        // Added with a coordinate: MapLibre reads one while adding, and
        // addTo before setLngLat throws on the undefined it finds.
        pin = new Marker({ element: el, anchor: 'center' }).setLngLat([point.lng, point.lat]).addTo(m);
      };
      m.on('click', (event) => {
        const target = event.originalEvent.target;
        if (target instanceof Element
          && target.closest('.maplibregl-ctrl, .maplibregl-marker, .maplibregl-popup')) return;
        const point = { lat: event.lngLat?.lat, lng: event.lngLat?.lng };
        if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return;
        latest.current.onPickCoordinate?.(point);
        standAt(point);
      });
      const already = latest.current.selectedCoordinate;
      if (already) standAt(already);
    }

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
      addClusterLayers(m);
      /*
        WHICH PINS ARE STILL ON THEIR OWN is a question only the source can
        answer, and only once it has tiled the current view - so it is asked
        again every time the map settles, and never while it is moving. The
        markers are rebuilt from that answer; see `drawPins`.
      */
      m.on('moveend', () => { if (ready.current) { drawPins(m, markers, latest.current); thinQuestTags(m); } });
      m.on('sourcedata', (event: { sourceId?: string; isSourceLoaded?: boolean }) => {
        if (event.sourceId === CLUSTER.source && event.isSourceLoaded && ready.current) {
          drawPins(m, markers, latest.current);
          thinQuestTags(m);
        }
      });

      /*
        MapLibre's compact attribution opens itself on first load and stays
        open - a 500-pixel line of credits across the bottom of the map. The
        island map folds it the same way, with the click a reader would make:
        the licence is still met, because the button is there and the credits
        are one tap away, and the island is not written over.
      */
      m.getContainer()
        .querySelector<HTMLElement>('.maplibregl-compact-show .maplibregl-ctrl-attrib-button')
        ?.click();
      drawRoute(m, latest.current.way ?? null);
      drawPins(m, markers, latest.current);
      thinQuestTags(m);
    };
    m.on('load', onLoad);
    // Decided when the camera STOPS, as on the island map: a tag flickering
    // in and out through a pinch reads worse than one that settles after it.
    const onMoveEnd = () => thinQuestTags(m);
    m.on('moveend', onMoveEnd);

    return () => {
      ready.current = false;
      for (const marker of markers.current) marker.remove();
      markers.current = [];
      m.remove();
      map.current = null;
    };
    // The area is the frame, and a new frame is a new map - the same key the
    // island map is rebuilt on.
  }, [area.key, hour]);

  // The pins follow the data without rebuilding the map, so changing a
  // filter does not throw away somebody's pan and zoom.
  React.useEffect(() => {
    const m = map.current;
    if (m && ready.current) { drawPins(m, markers, latest.current); thinQuestTags(m); }
  }, [
    props.places, props.shops, props.here, props.quests, props.progress, props.stops,
    props.fairLots, props.fairFocus, props.highlightedPlaceIds, props.storied,
  ]);

  React.useEffect(() => {
    const m = map.current;
    if (!m || !ready.current) return;
    // The alternatives first: they belong under the chosen line.
    drawAlternates(m, props.alternates ?? []);
    drawRoute(m, props.way ?? null);
  }, [props.way, props.alternates]);

  /*
    A DIFFERENT BASEMAP, ON THE SAME MAP.

    `setStyle` replaces every source and layer the style owns, which includes
    the two this file added itself - the clustering index and the route. Both
    are put back on the next `styledata`, and the HTML markers are untouched
    because they are elements parented to the map's container rather than
    anything the style knows about.

    Not keyed on `hour`: the map is rebuilt when the hour changes (see the
    effect above), and running both would swap the style of a map that is
    being thrown away.
  */
  const basemap = props.basemap ?? 'hybrid';
  const firstBasemap = React.useRef(basemap);
  React.useEffect(() => {
    const m = map.current;
    if (!m || basemap === firstBasemap.current) return;
    firstBasemap.current = basemap;
    m.setStyle(flatBasemapStyle(basemap, hour));
    m.once('styledata', () => {
      if (!map.current) return;
      addClusterLayers(m);
      drawAlternates(m, latest.current.alternates ?? []);
      drawRoute(m, latest.current.way ?? null);
      drawPins(m, markers, latest.current);
      thinQuestTags(m);
    });
  }, [basemap, hour]);

  /*
    SOMEWHERE TO LOOK AT, from the search box above the map.

    Keyed on `focus.at` ALONE. Keying on the coordinates would make picking
    the same result twice a no-op, which is exactly the case somebody hits
    after panning away and searching for it again; and the map's own bounds
    (`maxBounds`, set when it was built) already refuse a destination off the
    area, so a coordinate typed into the box can move the view but cannot
    take it somewhere this map was never meant to go.
  */
  React.useEffect(() => {
    const m = map.current;
    const to = props.focus;
    if (!m || !ready.current || !to) return;
    m.flyTo({ center: [to.lng, to.lat], zoom: Math.max(m.getZoom(), FOCUS_ZOOM), speed: 1.4 });
  }, [props.focus?.at]);

  return (
    <View style={{ height, overflow: 'hidden' }}>
      {React.createElement('div', {
        ref: holder,
        style: {
          width: '100%',
          height: '100%',
          ['--cg-inset-top']: `${props.inset?.top ?? 0}px`,
          ['--cg-inset-bottom']: `${props.inset?.bottom ?? 0}px`,
          /* No expand button to clear when there is no expand button. */
          ['--cg-corner-clear']: `${props.expanded ? 0 : EXPAND_BUTTON_CLEAR_PX}px`,
        },
        className: props.expanded ? 'cg-flat-expanded' : undefined,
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
 * The source that does the grouping. It draws NOTHING.
 *
 * MapLibre would happily draw the groups as a circle layer and that was the
 * first version. It was dropped because a circle layer is painted into the
 * WebGL canvas: it has no element, so it cannot be tabbed to, cannot carry
 * an accessible name, and cannot be pressed by anything but a pointer. Every
 * other pin on this map is an HTML marker with an `aria-label` and a key
 * handler, and a map where two thirds of what is on screen is reachable by
 * keyboard and the rest is not is worse than one where none of it is.
 *
 * So the source is used purely as an INDEX - a real supercluster, which is
 * the part worth having - and `drawPins` asks it what it grouped and draws
 * the answer with the same kind of element as everything else.
 *
 * Added once, on load, with an empty collection: `drawPins` fills it.
 */
function addClusterLayers(m: MapLibreMap) {
  if (m.getSource(CLUSTER.source)) return;
  m.addSource(CLUSTER.source, {
    type: 'geojson',
    data: clusterSourceData([]),
    cluster: true,
    clusterRadius: CLUSTER_RADIUS_PX,
    clusterMaxZoom: CLUSTER_MAX_ZOOM,
    clusterMinPoints: CLUSTER_MIN_POINTS,
  } as never);
  /*
    AN INVISIBLE LAYER, AND IT IS NOT DEAD CODE.

    MapLibre only tiles a source that a LAYER asks for. With no layer on it
    the index was built and then never queried into existence: every
    `querySourceFeatures` came back empty, which this file reads as "cannot
    answer yet", so every pin was drawn on its own and nothing was ever
    grouped. That is exactly what it looked like on screen.

    So one circle layer exists purely to make the source real. It draws
    nothing - radius and opacity are both zero - because the groups are drawn
    as HTML, for the reasons above.
  */
  m.addLayer({
    id: CLUSTER.probe,
    type: 'circle',
    source: CLUSTER.source,
    paint: { 'circle-radius': 0, 'circle-opacity': 0 },
  } as never);
}

/**
 * A group pressed opens it, rather than selecting one of the things inside.
 *
 * The source knows the exact zoom at which this particular group comes
 * apart, so that is where the map goes - one press, and what was under the
 * disc is on screen. Guessing a zoom instead would sometimes land on the
 * same disc again, which reads as a map that ignored the press.
 */
function openCluster(m: MapLibreMap, clusterId: number, centre: [number, number]) {
  const source = m.getSource(CLUSTER.source) as GeoJSONSource | undefined;
  void source?.getClusterExpansionZoom(clusterId).then((zoom: number) => {
    m.easeTo({ center: centre, zoom });
  }).catch(() => {
    /*
      The index moved under us - the pins changed between the press and the
      answer. One zoom in is still the right direction and is never worse
      than doing nothing, which is what a press must never do.
    */
    m.easeTo({ center: centre, zoom: m.getZoom() + 1 });
  });
}

/** One group the source made, ready to be drawn. */
interface DrawnCluster { id: number; count: number; at: [number, number] }

/**
 * WHAT THE SOURCE DID WITH THE PINS, for the view that is on screen.
 *
 * `null` means the question could not be answered yet - the source has not
 * tiled this view - and that is NOT the same as "it grouped nothing".
 * Answering it as an empty result would blank every pin on the map for a
 * frame, so the caller draws them all and asks again when the source settles.
 *
 * Groups are de-duplicated by cluster id: `querySourceFeatures` answers per
 * TILE, and one group that straddles a tile edge comes back twice.
 */
function grouping(m: MapLibreMap): { lone: Set<string>; clusters: DrawnCluster[] } | null {
  if (!m.getSource(CLUSTER.source)) return null;
  const features = m.querySourceFeatures(CLUSTER.source);
  if (features.length === 0) return null;
  const lone = new Set<string>();
  const clusters = new Map<number, DrawnCluster>();
  for (const feature of features) {
    const props = feature.properties ?? {};
    const at = (feature.geometry as { coordinates?: [number, number] }).coordinates;
    if (props.cluster && at) {
      const id = Number(props.cluster_id);
      const count = Number(props.point_count);
      if (Number.isFinite(id) && Number.isFinite(count)) clusters.set(id, { id, count, at });
    } else if (typeof props.cgId === 'string') {
      lone.add(props.cgId);
    }
  }
  return { lone, clusters: [...clusters.values()] };
}

/**
 * The ways the router offered and the traveller did not take.
 *
 * Drawn UNDER the chosen one - added before it in `onLoad`, and refreshed
 * in place after - so that where two ways share a stretch of road the line
 * being followed is the one on top. The other order makes the followed
 * route disappear at exactly the junctions where it matters.
 */
function drawAlternates(m: MapLibreMap, lines: [number, number][][]) {
  const data = {
    type: 'FeatureCollection' as const,
    features: lines
      .filter((line) => line.length >= 2)
      .map((line) => ({
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'LineString' as const, coordinates: line },
      })),
  };
  const existing = m.getSource(FLAT_ROUTE.others) as GeoJSONSource | undefined;
  if (existing) { existing.setData(data as never); return; }
  if (data.features.length === 0) return;
  m.addSource(FLAT_ROUTE.others, { type: 'geojson', data } as never);
  /*
    Below the chosen route's own layers where they exist, and below the
    names either way.
  */
  const before = m.getLayer(FLAT_ROUTE.casing)
    ? FLAT_ROUTE.casing
    : (m.getLayer('place-labels') ? 'place-labels' : undefined);
  m.addLayer({
    id: FLAT_ROUTE.othersLine, type: 'line', source: FLAT_ROUTE.others,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': ALTERNATE_LINE,
      'line-width': 5,
      'line-opacity': 0.85,
      // Dashed, so it is not another solid route but an OFFER of one.
      'line-dasharray': [1.6, 1.2],
    },
  } as never, before);
}

/**
 * The places, the shops and the traveller, as HTML markers.
 *
 * Markers rather than symbol layers, because that is what every other map on
 * this project uses for a pin - down to the same `placeMarkerHtml`. One look
 * for a pin wherever it is drawn, and a category colour that cannot be right
 * on the island and wrong here.
 *
 * ONLY THE ONES THAT ARE ON THEIR OWN. Everything pinnable also goes into the
 * clustering source, and whatever that source has swept into a group is drawn
 * by the disc instead - see `marker-clusters.ts`. Where the source cannot
 * answer yet, every pin is drawn: a blank map is a worse wrong answer than a
 * crowded one, and the next `sourcedata` settles it.
 */
function drawPins(
  m: MapLibreMap,
  markers: React.MutableRefObject<Marker[]>,
  props: FlatSatelliteMapProps,
) {
  for (const marker of markers.current) marker.remove();
  markers.current = [];

  const points: ClusterPoint[] = [
    ...(props.places ?? [])
      .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
      .map((p) => ({ id: p.id, kind: 'place' as const, lat: p.lat, lng: p.lng })),
    ...(props.shops ?? [])
      .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng))
      .map((s) => ({ id: s.id, kind: 'shop' as const, lat: s.lat as number, lng: s.lng as number })),
  ];
  const source = m.getSource(CLUSTER.source) as GeoJSONSource | undefined;
  if (source) fillClusterSource(source, points);
  const grouped = grouping(m);
  const alone = (id: string) => grouped === null || grouped.lone.has(id);

  const pin = (className: string, html: string, label: string, onPress: (() => void) | null) => {
    const el = document.createElement('div');
    el.className = className;
    /*
      A GROUP'S CONTENT IS A NUMBER, NOT MARKUP. Everything else here is an
      SVG this project wrote, which is why `innerHTML` is used at all; a
      count comes from data and goes in as TEXT, so that no value arriving
      from a source can ever be parsed as markup.
    */
    if (className === 'cg-flat-cluster') el.textContent = html;
    else el.innerHTML = html;
    el.setAttribute('aria-label', label);
    /*
      HOVER SAYS THE NAME. A pin is a coloured disc with a category glyph in
      it, which says what KIND of thing is there and not which one - and on a
      pointer device the cheapest way to answer "which one" is the pointer
      already sitting on it. The same string the screen reader gets, so the
      two can never say different things about the same pin.
    */
    el.title = label;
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

  /*
    TWO PLACES AT ONE JETTY ARE TWO PINS AT ONE POINT, and the lower one is
    simply not there as far as anybody looking can tell. `crowdOffsets` is
    the island map's answer: whoever is north goes up by half a pin and
    whoever is south goes down, in SCREEN pixels - so zooming in separates
    them for real and the nudge quietly stops mattering.
  */
  const nudge = crowdOffsets(
    (props.places ?? []).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)),
  );

  for (const place of props.places ?? []) {
    if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng)) continue;
    if (!alone(place.id)) continue;
    const ring = props.highlightedPlaceIds?.has(place.id) ? ' cg-recommended' : props.storied?.has(place.id) ? ' cg-storied' : '';
    const el = pin(`cg-flat-pin${ring}`, placeMarkerHtml(place), t(place.name), () => props.onSelect?.(place));
    el.style.setProperty('--marker-colour', placeMarkerVisual(place).colour);
    markers.current.push(
      new Marker({ element: el, offset: nudge.get(place.id) ?? [0, 0] })
        .setLngLat([place.lng, place.lat]).addTo(m),
    );
  }

  for (const shop of props.shops ?? []) {
    if (!Number.isFinite(shop.lat) || !Number.isFinite(shop.lng)) continue;
    if (!alone(shop.id)) continue;
    const el = pin(
      'cg-flat-pin', shopMarkerSvg(shop.category), `${shop.category}: ${shop.name}`,
      props.onSelectShop ? () => props.onSelectShop?.(shop) : null,
    );
    markers.current.push(
      new Marker({ element: el }).setLngLat([shop.lng as number, shop.lat as number]).addTo(m),
    );
  }

  drawGroundMarks(m, markers, props);

  /*
    THE GROUPS, as discs with a number on them.

    After the pins and before the traveller: a disc that covered "you are
    here" would hide the one pin somebody is navigating by, and a pin that
    covered a disc would hide the fact that eleven more are underneath.
  */
  for (const group of grouped?.clusters ?? []) {
    const el = pin(
      'cg-flat-cluster', String(group.count), clusterLabel(group.count, t),
      () => openCluster(m, group.id, group.at),
    );
    el.style.setProperty('--cluster-size', `${clusterRadius(group.count) * 2}px`);
    markers.current.push(new Marker({ element: el }).setLngLat(group.at).addTo(m));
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

/**
 * Everything else the island map stands on the ground: quests, bus stops,
 * piers, trash traps and a fair's lots, built by `map-marks.ts` so the two
 * maps draw the same mark with the same label and the same tap.
 *
 * Each in the island map's order and with its anchor, so a quest X still
 * hangs beside the place it is at rather than on top of its pin.
 */
function drawGroundMarks(
  m: MapLibreMap,
  markers: React.MutableRefObject<Marker[]>,
  props: FlatSatelliteMapProps,
) {
  const at = (p: { lat: number; lng: number }) => Number.isFinite(p.lat) && Number.isFinite(p.lng);
  const add = (marker: Marker) => { markers.current.push(marker.addTo(m)); };

  const quests = (props.quests ?? []).filter(at);
  const fan = questOffsets(quests);
  for (const quest of quests) {
    const el = questMarkEl(quest, props.progress?.[quest.id], props.onOpenQuest);
    el.dataset.pays = String(quest.rewardExp ?? quest.rewardPoints);
    add(new Marker({ element: el, anchor: 'top', offset: fan.get(quest.id) ?? QUEST_MARK_OFFSET }).setLngLat([quest.lng, quest.lat]));
  }
  for (const stop of (props.stops ?? []).filter(at)) {
    add(new Marker({ element: stopMarkEl(stop), anchor: 'center' }).setLngLat([stop.lng, stop.lat]));
  }
  for (const pier of piersIn(props.area.key)) {
    add(new Marker({ element: pierMarkEl(pier), anchor: 'center' }).setLngLat([pier.lng, pier.lat]));
  }
  // A proposed trap is a plan, not a net in the water: not drawn, as on the island map.
  for (const trap of trapsIn(props.area.key).filter((t) => !t.proposed)) {
    add(new Marker({ element: trapMarkEl(trap), anchor: 'center' }).setLngLat([trap.lng, trap.lat]));
  }
  for (const lot of (props.fairLots ?? []).filter(at)) {
    add(new Marker({ element: lotMarkEl(lot, props.fairFocus?.code === lot.code), anchor: 'center' }).setLngLat([lot.lng, lot.lat]));
  }
}

/**
 * Quest tags that would print over each other lose their words, best-paying
 * kept first; see `tagsToKeep`. Every tag is put back before measuring, so a
 * pass never decides from the last pass's answer.
 */
function thinQuestTags(m: MapLibreMap) {
  const frame = m.getContainer().getBoundingClientRect();
  const marks = Array.from(m.getContainer().querySelectorAll<HTMLElement>('.cg-quest'))
    .map((el) => ({ el, tag: el.querySelector<HTMLElement>('.cg-tag'), pays: Number(el.dataset.pays ?? 0) }))
    .filter((mark): mark is { el: HTMLElement; tag: HTMLElement; pays: number } => mark.tag !== null)
    .sort((a, b) => b.pays - a.pays);
  for (const { el } of marks) el.classList.remove('cg-untagged');
  const keep = tagsToKeep(marks.map(({ tag }) => tag.getBoundingClientRect()), frame);
  marks.forEach(({ el }, i) => el.classList.toggle('cg-untagged', !keep[i]));
}
