/**
 * The web hero, as data: what the map is drawn with and where the camera sits.
 *
 * Kept apart from `TerrainMap.tsx` on purpose. That file imports `maplibre-gl`
 * and its stylesheet, neither of which the node test harness can load. This
 * one imports a type and the design tokens, so the rules the hero is drawn
 * under are things a test can hold it to:
 *
 *   - no layer wears the verified green. On this screen green means "a named
 *     host checked it". The island IS green - it is a jungle - but its greens
 *     are olive, held twenty-five degrees of hue from the evidence emerald,
 *     so a forest can be a forest without spending that meaning on trees;
 *   - the land is the background and the sea is drawn over it, because
 *     OpenMapTiles has no land polygon and getting this backwards renders the
 *     whole island as water;
 *   - no tile URL carries a key, so there is nothing here to leak and no bill
 *     that grows with the pitch going well;
 *   - the light is the island's. The same clock that lights a companion's
 *     room (`island-clock.ts`) sets the sun on the hillshade, the colour of
 *     the sea and the sky, and whether the quest marks glow.
 *
 * THE MAP IS A PLACE, NOT A DIAGRAM. The first hero was seven layers in the
 * app's own tokens: a pale island, a blue sea at half strength, nothing
 * saturated but a measured place. Honest, and flat. This one colours the land
 * by its real height - sand at the shore, lowland groves, jungle, the misty
 * top of Khao Pom - shades it by the real sun, and draws the ferry lines as
 * the dotted routes of a chart. Every colour is still a number here, and the
 * coastline, the mountain and the roads are still OpenStreetMap's and the
 * elevation model's. It is the same island; it is lit.
 */

import type { StyleSpecification } from 'maplibre-gl';
import { SAMUI_BBOX, type QuestProgress } from '@chivago/core';
import { color } from '../theme/index.ts';
import { dayArc, mix } from './island-clock.ts';

/**
 * Elevation, as Terrarium-encoded PNG, from the AWS Open Data terrain tiles.
 *
 * `encoding: 'terrarium'` is not optional and not a default - MapLibre assumes
 * Mapbox encoding, and the two disagree silently. Declaring the wrong one does
 * not error; it renders a plausible landscape with the wrong heights, which is
 * the worst failure available here. Decoding the tile over Samui gives −6 m
 * to 628 m; Khao Pom, the summit, is about 635 m. It is the real mountain.
 */
export const TERRAIN_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

/** OpenStreetMap vector tiles from OpenFreeMap: no key, no registration, no request limit. */
export const OPENFREEMAP = 'https://tiles.openfreemap.org/planet';

/** Any bounding box in the shape MapLibre wants it. */
export const boundsOf = (b: Box): [[number, number], [number, number]] =>
  [[b.minLng, b.minLat], [b.maxLng, b.maxLat]];

/** The island's bounding box in the shape MapLibre wants it. */
export const SAMUI_BOUNDS: [[number, number], [number, number]] = boundsOf(SAMUI_BBOX);

/**
 * What any of the functions below need to know about an area: four numbers.
 *
 * Deliberately not `Area` from core. These take a BOX, because the hero
 * frames a box and nothing here cares what the box is called - which is
 * also what let the second island be drawn by the same code as the first.
 */
export interface Box {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

// ---------------------------------------------------------------------------
// The palette, by the hour
// ---------------------------------------------------------------------------

/**
 * Every colour the map is painted in, for one hour of the island's day.
 *
 * The land stops are by height in metres. Samui is sand at the shore, coconut
 * groves and villages to about forty metres, jungle above that, and the top
 * of Khao Pom, at 635 m, sits in cloud most afternoons - which is what the
 * pale `peak` is.
 */
export interface MapPalette {
  night: boolean;
  /** Bathymetry, where the elevation model has any: the deep, and the reef flat. */
  deep: string;
  shallow: string;
  sand: string;
  lowland: string;
  jungle: string;
  forest: string;
  highland: string;
  peak: string;
  sea: string;
  /** What the shore's canopy and the mangrove wetland are tinted with. */
  canopy: string;
  wetland: string;
  /**
   * Surf. One colour does the shore and the open sea both: the line of
   * white water breaking along every beach, and the crests of the swell
   * out past it. They are the same water, so they are the same colour, and
   * at six in the evening they are both gold.
   */
  foam: string;
  /** The light a village shows once the sun is off it. */
  lantern: string;
  /** Hillshade. */
  highlight: string;
  shadow: string;
  /** Degrees clockwise from north that the light comes from. */
  illumination: number;
  sky: string;
  horizon: string;
  fog: string;
  /** Roads as trails, and the sea routes. */
  trail: string;
  trailEdge: string;
  route: string;
  stream: string;
  building: string;
  /** Labels. */
  ink: string;
  halo: string;
  /**
   * How far the lamps are up: 0 in daylight, 1 after dark, and rising
   * through the half hour either side of it. A number rather than a colour
   * because it drives opacity, so it is kept out of the colour blend below
   * - see MapColours.
   */
  lamps: number;
}

/**
 * The colours alone. `paletteFor` blends two of these channel by channel,
 * which only works on things that are colours; `night`, `illumination` and
 * `lamps` are not, and are added once the mixing is done.
 */
type MapColours = Omit<MapPalette, 'night' | 'illumination' | 'lamps'>;

const NOON: MapColours = {
  deep: '#0d5a8a',
  shallow: '#5ecfd6',
  sand: '#f0e2b6',
  lowland: '#8fbf55',
  jungle: '#5f9a3e',
  forest: '#3f7d35',
  highland: '#6f9660',
  peak: '#cfd3bf',
  sea: '#0f6f9f',
  canopy: '#4f8a34',
  wetland: '#6f9a66',
  foam: '#ffffff',
  lantern: '#ffc166',
  highlight: '#fff3cc',
  shadow: '#2f2b62',
  sky: '#5aaaef',
  horizon: '#e6f2fb',
  fog: '#cfe5f6',
  trail: '#e9d7ad',
  trailEdge: '#6f4f2f',
  route: '#fff6df',
  stream: '#7fdbe0',
  building: '#f2e4c8',
  ink: '#2a1e0f',
  halo: '#f9efd6',
};

/**
 * The warm end of the day: sky peach, sea steel, sand apricot, long violet
 * shadows, and everything the low sun touches gilded. Strong on purpose:
 * the first pass was subtle enough that half past five looked like one
 * o'clock, and a golden hour nobody can see is a palette nobody needed.
 */
const GOLDEN: Partial<MapColours> = {
  sand: '#f5c47e',
  lowland: '#bfae52',
  jungle: '#8a8a3c',
  forest: '#66702f',
  highland: '#9a8a55',
  peak: '#f0c49c',
  sea: '#3e6a86',
  deep: '#2c4c6e',
  shallow: '#8fb8b8',
  foam: '#ffdfae',
  lantern: '#ffb347',
  highlight: '#ffb44a',
  shadow: '#4a2260',
  sky: '#f0a060',
  horizon: '#ffd39a',
  fog: '#f2c290',
  trail: '#f0c98e',
  route: '#ffe2b0',
  building: '#f8d09a',
  halo: '#f6dcae',
};

/**
 * Night. Not a cellar: the same bright tropical moon the companion room has.
 * The greens go to olive-slate, the sea to ink, the sky to the deep blue a
 * beach actually has at nine in the evening, and the labels invert.
 */
const NIGHT: MapColours = {
  deep: '#08203a',
  shallow: '#1d5a72',
  sand: '#7a766b',
  lowland: '#445a38',
  jungle: '#33482c',
  forest: '#243520',
  highland: '#3b4a3a',
  peak: '#6e7a82',
  sea: '#0b2b4c',
  canopy: '#2c4025',
  wetland: '#3f4a34',
  // Moonlight on water is blue-white, not white; and a lamp seen across
  // dark water is the warmest thing on the island.
  foam: '#bcd2f2',
  lantern: '#ffb55a',
  highlight: '#9fb0d6',
  shadow: '#070b1c',
  sky: '#0f1a38',
  horizon: '#2c3f6e',
  fog: '#1a2848',
  trail: '#8c8474',
  trailEdge: '#2a2418',
  route: '#b9c4d8',
  stream: '#4c8ea0',
  building: '#5a5a66',
  ink: '#ece5d2',
  halo: '#151d34',
};

/** The sun's bearing for the hillshade: east at dawn, south at noon, west at dusk; the moon from the north-west. */
function illuminationFor(hour: number): number {
  const { day } = dayArc(hour);
  if (!day) return 315;
  const h = ((hour % 24) + 24) % 24;
  return 90 + ((h - 6) / 12.5) * 180;
}

/**
 * The last palette, by hour.
 *
 * `paletteFor` blends two dozen colours channel by channel, each through a
 * `mix` that parses two hex strings and formats a third - about forty-four
 * string allocations a call. The tide used to call it several times a
 * second with the SAME hour, because the hour only moves when the clock
 * does. One slot is enough: the map asks for one hour at a time.
 */
let lastPalette: { hour: number; palette: MapPalette } | null = null;

/** The palette for an hour of the island's day, 0–24 (wrapping). */
export function paletteFor(hour: number): MapPalette {
  if (lastPalette && lastPalette.hour === hour) return lastPalette.palette;
  const palette = computePalette(hour);
  lastPalette = { hour, palette };
  return palette;
}

function computePalette(hour: number): MapPalette {
  const { day, arc, golden } = dayArc(hour);
  const illumination = illuminationFor(hour);
  if (!day) return { ...NIGHT, night: true, illumination, lamps: 1 };
  const out = { ...NOON } as Record<string, string>;
  // The warmth comes in faster than the arc goes down: by the time the sun
  // is a third of the way to the horizon the light is already gold.
  const gild = Math.min(1, golden * 1.6);
  for (const [key, warm] of Object.entries(GOLDEN)) {
    out[key] = mix(NOON[key as keyof typeof NOON], warm!, gild);
  }
  // The first and last half hour blend from the night palette, so dawn is a
  // sky getting light and not a switch being thrown.
  const dusk = Math.max(0, 1 - arc * 8);
  for (const key of Object.keys(out)) {
    out[key] = mix(out[key]!, NIGHT[key as keyof typeof NIGHT], dusk * 0.7);
  }
  /*
    The lamps come on with the dusk and not at the stroke of six.

    `dusk` is already the measure of how far into the blue hour this is -
    zero through the middle of the day, one at the horizon - so the village
    lights rise on exactly the curve the land is going dark on, and for the
    half hour either side of sunset the island has both the last of the sun
    on the hills and the first of the lamps in the bays.
  */
  return { ...(out as unknown as MapColours), night: false, illumination, lamps: dusk };
}

/**
 * A palette colour with an alpha on it, for the ramps that have to let
 * what is under them show through. MapLibre takes CSS colours, so this is
 * just the hex read back out as three bytes.
 */
export function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** The land colours in a palette - the ones a test holds apart from the evidence green. */
export const landColours = (p: MapPalette): string[] => [
  p.sand, p.lowland, p.jungle, p.forest, p.highland, p.peak, p.canopy, p.wetland,
];

// ---------------------------------------------------------------------------
// The style
// ---------------------------------------------------------------------------

/**
 * The English name, or the Latin one, or whatever there is.
 *
 * `to-string` is not decoration. `slice` below insists on knowing it has a
 * string, and a bare `get` is a value of unknown type; without the coercion
 * the style fails validation, the layer is dropped, and the hero renders
 * with no names at all.
 */
/**
 * Everywhere that shows a light after dark.
 *
 * Wider than the places that get a NAME on the map, and deliberately so.
 * A label has to earn its space and most of these would lose that
 * argument; a light costs four pixels and what it buys is the shape of the
 * inhabited coast. Nathon, Chaweng, Lamai and Bo Phut make the ring, and
 * the hamlets fill in the dark between them.
 */
const LIT_PLACES = ['in', ['get', 'class'],
  ['literal', ['city', 'town', 'village', 'hamlet', 'suburb']]];

const ENGLISH_NAME = ['to-string', ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']]];

/** That name without its "Baan"/"Ban" - village - prefix. */
const PLACE_NAME = ['case',
  ['==', ['slice', ENGLISH_NAME, 0, 5], 'Baan '], ['slice', ENGLISH_NAME, 5],
  ['==', ['slice', ENGLISH_NAME, 0, 4], 'Ban '], ['slice', ENGLISH_NAME, 4],
  ENGLISH_NAME,
];

/**
 * The elevation the land is coloured, shaded and lifted by.
 *
 * This number has been 13, then 15, and is 13 again. The history is worth
 * keeping because both moves were made for good reasons and the second
 * one was wrong.
 *
 * It was raised to 15 because the campus, framed between zoom 14 and 18.5,
 * rendered as a flat green sheet: a zoom-13 tile stretched that far gives
 * a smooth ramp where there is a 180 m hillside. The extra zooms did look
 * better. What nobody checked was whether they were real - and the
 * measurement below says they are not, and that they bring corruption with
 * them.
 */
const dem = {
  type: 'raster-dem' as const,
  tiles: [TERRAIN_TILES],
  tileSize: 256,
  /*
    THIRTEEN, BECAUSE FOURTEEN AND FIFTEEN ARE CORRUPT.

    This said 15, on the reasoning that more zoom is more samples. It is
    not: the archive's source for Thailand is SRTM at one arc-second,
    about 30 m on the ground, and zoom 13 already carries 18.8 m a sample
    at this latitude. Everything above 13 is interpolation of data that
    was never that fine - and in these tiles, interpolation that has gone
    wrong. Decoding the same ground at each zoom on 2026-10-23:

                   z13        z14          z15
      Koh Samui    -14 m      -18,109 m    -22,699 m
      Ko Sichang   -14 m      -2,021 m     -3,485 m
      highest      unchanged  unchanged    unchanged

    About one texel in two thousand above zoom 13 is a value like minus
    eighteen kilometres. At `exaggeration: 2` the terrain mesh renders
    each of them as a needle driven through the island, which is what put
    the shards through the ridge on Ko Sichang the first time the hero
    settled there. The tops are fine - the maximum is the same at every
    zoom - so this is bad NODATA handling in the upsample, not a different
    survey.

    Thirteen is the deepest zoom that is clean in both places, and it
    costs no real detail, because there was never any real detail above
    it to lose.
  */
  maxzoom: 13,
  encoding: 'terrarium' as const,
};

/**
 * THE SAME ARCHIVE, READ WHERE IT STILL KNOWS HOW DEEP THE SEA IS.
 *
 * The tiles above carry real bathymetry, and for a long time this style
 * said they did not - because at the zooms the hero uses, they do not.
 * Decoding the same tiles down the zoom ladder off Samui's east coast:
 *
 *   z8   92.7% of pixels below sea level, to -136 m
 *   z9   89.8%, to -77 m
 *   z10  70.7%, to -136 m
 *   z11  1%, to -25 m
 *   z12  0%. Flat zero, everywhere, for ever.
 *
 * The depth is cut above zoom 10. `dem` asks for zoom 15 because the LAND
 * needs it, and gets a sea of zeroes with it; this source asks for ten and
 * gets the sea floor, stretched. Stretching is the right trade here and
 * only here: a hillside overzoomed is a smooth ramp where there should be
 * a ridge, but the floor of the Gulf IS smooth, and what it is used for is
 * the colour of water rather than the shape of ground.
 *
 * Same URL, same archive, same licence, same attribution. Nothing new is
 * fetched that was not already being fetched at these zooms.
 */
const seaDem = { ...dem, maxzoom: 10 };

/**
 * The style, written here rather than pulled from a hosted one.
 *
 * A hosted style is a hundred layers of somebody else's colour scheme, and it
 * would make the hero look like every other map. This is fourteen layers in
 * a palette the island's clock chooses - and the only thing on the screen
 * that wears the evidence green is a place somebody measured.
 */
/**
 * Flat ground, in the style rather than done to the map afterwards. The map is
 * relit by swapping the style for a later hour's, and MapLibre diffs the two:
 * a layer hidden by hand is one the new style does not mention hiding, so the
 * first change of light brought the needle and the surf back.
 */
function onFlatGround(style: StyleSpecification, sand: string): StyleSpecification {
  const off: readonly string[] = GROUND_LAYERS;
  return {
    ...style,
    layers: style.layers.map((layer) => {
      if (off.includes(layer.id)) return { ...layer, layout: { ...layer.layout, visibility: 'none' } } as typeof layer;
      // The relief coloured low ground as sand; without it the parks and the
      // ground between them are one green.
      if (layer.id === 'land') return { ...layer, paint: { 'background-color': sand } } as typeof layer;
      return layer;
    }),
  };
}

/**
 * WHOSE PHOTOGRAPH THE FLAT MAP IS MADE OF.
 *
 * Esri's World Imagery, the same sheet the satellite button has always put
 * over the island - lifted out of `WebTerrainMap` so there is ONE answer to
 * "where do the pictures come from" and so it can be swapped for another
 * provider by editing this object and nothing else. The tile template, the
 * credit and the deepest zoom travel together, because a provider changed in
 * one place and credited in another is a provider credited wrongly.
 *
 * No key and no token, which is what `terrain-style.test.ts`'s "free, and
 * stays free" rule asks of every source on this map.
 *
 * BEFORE THIS CARRIES PAID TRAFFIC, read Esri's terms. The service is free to
 * use with attribution, and that is not the same as free to use commercially
 * at volume: ArcGIS Online's terms govern it, there is no published rate
 * limit to design against, and a tourism app selling bookings over the
 * imagery is a different question from a map in a demo. That check is a
 * licensing decision, not an engineering one, and it belongs to whoever
 * ships this - the code cannot make it. `maxzoom` is the provider's, not a
 * preference: past 19 the service has no tile and MapLibre would stretch the
 * last one rather than ask.
 */
export const SATELLITE_IMAGERY = {
  tiles: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  credit: 'Imagery \u00a9 Esri, Maxar, Earthstar Geographics',
  maxzoom: 19,
} as const;

/**
 * The layers the flat satellite map keeps from the island's own style.
 *
 * Everything else the style draws - the coloured relief, the hillshade, the
 * sea, the surf, the wood and grass and sand - is a PAINTING OF GROUND that
 * the photograph underneath already shows, and shows truthfully. Drawing
 * both would be covering a photograph of the island with a drawing of it.
 *
 * What a photograph does NOT show is which of those lines is a road you may
 * ride, where the ferry crosses open water, and what the village is called.
 * So the roads and the names stay, and they are the whole point: imagery
 * alone is a picture, and imagery plus the road network is a map.
 *
 * In this order, bottom to top, which is the order they already have.
 */
const SATELLITE_KEEPS: readonly string[] = [
  'ferry', 'lanes-edge', 'lanes', 'paths', 'roads-edge', 'roads', 'place-labels',
];

/**
 * How much of each kept line to let through, over a photograph.
 *
 * The island's own roads are tuned to read on pale sand, where a line at
 * half opacity is still a line. Over imagery the ground is dark forest in
 * one place and bright sand in the next, and a road that was legible over
 * the drawing vanishes into the trees. So the casing goes to full and the
 * road itself goes opaque: a dark edge under a light line is how every
 * satellite map that has ever been read draws a road, and it works because
 * the pair carries its own contrast with it instead of borrowing the
 * ground's.
 *
 * The widths are deliberately NOT touched. They are the same roads at the
 * same zooms, and a road that changes width when you change the backdrop
 * tells the eye something about the road that is not true.
 */
const OVER_IMAGERY: Record<string, number> = {
  'lanes-edge': 1, paths: 0.9, 'roads-edge': 1, roads: 1, ferry: 0.95,
};

/**
 * The island photographed from straight above, with its roads drawn on.
 *
 * THE FLAT MAP IS NOT THE TILTED ONE WITH THE TILT TAKEN OUT. It is a
 * different question being asked: the 3D map answers "what does this place
 * look like", and this one answers "where is this, and how do I get there".
 * So it drops the terrain mesh and the sky with the pitch - a flat map has
 * no horizon to put a sky on - and in their place it puts the one thing a
 * drawing of an island cannot give you, which is the island.
 *
 * The elevation sources go too, both of them. They cost real tiles over a
 * phone's data, the mesh is not rendered without a pitch to render it at,
 * and the hillshade would be a drawn shadow laid over a photographed one,
 * lit from a different sun.
 *
 * `place-labels` KEEPS ITS ID, and that is load-bearing: `navigation-layers`
 * inserts the whole route stack at `NAV_BEFORE = 'place-labels'`, so a route
 * followed on this map lands under the village names and over everything
 * else, exactly as it does on the other one. Rename the layer here and
 * turn-by-turn silently stops drawing.
 */
/**
 * THE BASEMAPS THE FLAT MAP CAN WEAR, and what each one is FOR.
 *
 * Not a menu of four because four is a nice number. Each answers a question
 * the others answer badly:
 *
 *   - `hybrid`: the photograph with the roads and names drawn on it. The
 *     default, because it is the only one that answers both "what is this
 *     place" and "how do I get there";
 *   - `satellite`: the photograph ALONE. For looking at the coast, a roof, a
 *     jetty - anything where a drawn line over the top is in the way;
 *   - `standard`: the drawn road map, no imagery. It loads on a thin signal
 *     where 256-pixel aerial tiles do not, and a road is easier to follow
 *     drawn than photographed under tree cover;
 *   - `terrain`: the drawn map with the island's SHAPE shaded onto it. Ko
 *     Sichang is steep and the walk to Khao Khat is not the walk the flat
 *     line suggests.
 *
 * THERE IS NO FIFTH ONE CALLED "3D". The tilted map is its own choice in the
 * style menu above this (`view-choice.tsx`), with its own renderer and its
 * own camera. Offering "3D" here as a basemap would be two different things
 * under one word.
 */
export type FlatBasemap = 'hybrid' | 'satellite' | 'standard' | 'terrain';

/**
 * What the screen's own buttons can ask the flat map to do.
 *
 * Declared here, beside the basemaps, rather than in `FlatSatelliteMap.tsx`:
 * that module is loaded lazily and only in a browser, and a screen that
 * wants to hold a ref to it must not pull 800 KB of MapLibre onto a phone to
 * learn the shape of four functions.
 */
export interface FlatMapHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  /** Back to north, after the map has been turned. */
  resetNorth: () => void;
  /** Back to the whole area, after wandering off it. */
  recentre: () => void;
}

/** Which drawn layers survive onto the photograph, for each basemap that has one. */
const IMAGERY_KEEPS: Record<'hybrid' | 'satellite', readonly string[]> = {
  hybrid: SATELLITE_KEEPS,
  // Nothing. The photograph is the answer; anything drawn on it is in the way.
  satellite: [],
};

/**
 * The drawn basemaps, flattened.
 *
 * `litStyle` is the 3D map's style and carries a terrain mesh, a sky and a
 * sea-floor relief, none of which can be rendered without a pitch. They are
 * dropped here rather than left to render as nothing, because a source that
 * is never drawn is still a tile download over somebody's data.
 */
function drawnStyle(hour: number, shaded: boolean): StyleSpecification {
  const style = litStyle(hour);
  /*
    THE SHADED MAP KEEPS THE SHADOW AND NOT THE COLOURING.

    `relief` and `surf` are colour-relief layers: they paint elevation and
    the shallows as BANDS of colour. On the tilted map, read as a lit solid,
    they are the island's own greens and the water round it. Laid flat under
    a drawn road map they are stripes - the sea came out banded in hard blue
    steps, which reads as a rendering fault rather than as depth.

    `hillshade` is the one that answers the question this basemap exists
    for: which way the ground falls, and how steeply.
  */
  const DROP = shaded
    ? ['sea-depth', 'relief', 'surf']
    : ['sea-depth', 'relief', 'surf', 'hillshade'];
  return {
    ...style,
    sources: Object.fromEntries(
      Object.entries(style.sources).filter(([name]) => (
        name === 'osm' || (shaded && name === 'relief')
      )),
    ),
    layers: style.layers.filter((layer) => (
      !DROP.includes(layer.id)
      // A fill-extrusion with no pitch is a flat polygon of roof colour; the
      // building footprints are already in the drawn map underneath it.
      && layer.type !== 'fill-extrusion'
      && (layer as { source?: string }).source !== 'terrain'
      && (layer as { source?: string }).source !== 'deep'
    )),
    terrain: undefined,
  } as StyleSpecification;
}

/** The style for a basemap by name. `satelliteStyle` stays the hybrid one. */
export function flatBasemapStyle(basemap: FlatBasemap, hour = 12): StyleSpecification {
  if (basemap === 'standard') return drawnStyle(hour, false);
  if (basemap === 'terrain') return drawnStyle(hour, true);
  return satelliteStyle(hour, basemap);
}

export function satelliteStyle(hour = 12, basemap: 'hybrid' | 'satellite' = 'hybrid'): StyleSpecification {
  const style = litStyle(hour);
  const p = paletteFor(hour);
  const keeps = IMAGERY_KEEPS[basemap];
  const kept = style.layers
    .filter((layer) => keeps.includes(layer.id))
    .sort((a, b) => keeps.indexOf(a.id) - keeps.indexOf(b.id))
    .map((layer) => {
      const opacity = OVER_IMAGERY[layer.id];
      if (opacity === undefined) return layer;
      return { ...layer, paint: { ...layer.paint, 'line-opacity': opacity } } as typeof layer;
    });
  return {
    version: 8,
    glyphs: style.glyphs,
    sources: {
      osm: style.sources.osm,
      satellite: {
        type: 'raster',
        tiles: [SATELLITE_IMAGERY.tiles],
        tileSize: 256,
        maxzoom: SATELLITE_IMAGERY.maxzoom,
        attribution:
          `${SATELLITE_IMAGERY.credit} \u00b7 `
          + '<a href="https://www.openstreetmap.org/copyright">\u00a9 OpenStreetMap</a>',
      },
    },
    layers: [
      /*
        Something under the photograph, for the second before it arrives and
        for the edges of the world where Esri has no tile. The sea colour,
        because at the zoom this map opens at the frame is mostly sea - and a
        white flash between one tile and the next reads as a broken map.
      */
      { id: 'land', type: 'background', paint: { 'background-color': p.sea } },
      { id: 'satellite', type: 'raster', source: 'satellite', paint: { 'raster-opacity': 1 } },
      ...kept,
    ],
  } as StyleSpecification;
}

export function chivagoStyle(hour = 12, { flat = false }: { flat?: boolean } = {}): StyleSpecification {
  const style = litStyle(hour);
  return flat ? onFlatGround(style, paletteFor(hour).sand) : style;
}

function litStyle(hour: number): StyleSpecification {
  const p = paletteFor(hour);
  return {
    version: 8,
    // A font the OpenFreeMap glyph server actually has. A missing font stack
    // is a silent no-label map.
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      osm: { type: 'vector', url: OPENFREEMAP },
      /*
        The same elevation twice, under two names. The 3D mesh and the
        hillshade each want the tiles; giving them one shared source makes
        MapLibre warn that rendering quality suffers, and the browser cache
        makes the second copy free.
      */
      terrain: {
        ...dem,
        attribution:
          '<a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a> · '
          + '<a href="https://openfreemap.org/">OpenFreeMap</a> · '
          + '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>',
      },
      relief: dem,
      // The sea floor. See `seaDem`: the same tiles, stopped at the zoom
      // where they still carry depth.
      deep: seaDem,
    },
    /*
      The sky and the fog. At this pitch the far edge of the frame is Ko
      Pha-ngan, twelve kilometres off, and without fog it renders as crisply
      as the beach in front of the camera. Blending the distance toward the
      horizon colour is what makes the near island read as near - and makes
      the far one read as somewhere to go.
    */
    sky: {
      'sky-color': p.sky,
      'horizon-color': p.horizon,
      'fog-color': p.fog,
      'fog-ground-blend': 0.5,
      'horizon-fog-blend': 0.75,
      'sky-horizon-blend': 0.65,
      'atmosphere-blend': 0.85,
    },
    // The sun, for the buildings' faces: from the same bearing as the hillshade.
    light: {
      anchor: 'map',
      position: [1.5, p.illumination, p.night ? 65 : 45],
      color: p.highlight,
      /*
        0.25 AFTER DARK PUT THE TOWN OUT. This light shades the faces of the
        extruded buildings, and at a quarter strength every face of every
        building landed within a few per cent of the same near-black: at
        village zoom the island read as a dark smear with a warm dot on it,
        which is not what the lanterns below were written for. 0.36 is still
        plainly night - the sea and the hillside barely move - but a roof and
        a wall are once again two different colours, so the village has
        shape. Measured against the live site on 28 November 2026.
      */
      intensity: p.night ? 0.36 : 0.45,
    },
    layers: [
      /*
        THE BACKGROUND IS THE LAND. OpenMapTiles has no land polygon - the
        world is land by default and `water` is painted over it. Getting this
        backwards renders the entire island as sea, which is exactly what the
        first version did: a pale blue rectangle with five pins floating on it.
      */
      { id: 'land', type: 'background', paint: { 'background-color': p.lowland } },
      /*
        The land, coloured by its height. Sand to four metres, the coconut
        plain to forty, jungle, the high forest, and the cloud on the top of
        Khao Pom. Below zero the elevation model carries a little bathymetry,
        and the reef flat off the beaches reads as the pale water it is.
      */
      {
        id: 'relief', type: 'color-relief', source: 'relief',
        paint: {
          // Stops crowd the first two hundred metres on purpose. Samui's
          // coconut plain lives there, and so does ALL of the KU Sriracha
          // campus: 10 m at the west gate to 191 m at the Sapandao ridge.
          // With the old four stops below 160 the whole campus rendered in
          // one flat wash, because every pixel of it fell inside a single
          // interpolation span.
          'color-relief-color': ['interpolate', ['linear'], ['elevation'],
            /*
              THE SEA IS EXACTLY ZERO, and this ramp used to say it was
              sand. Decoding the archive's tiles over the Gulf gives 39,600
              samples at 0.0 m and 360 below it, none deeper than −5.8:
              there is no bathymetry out here at all, and the "reef flat"
              these first stops were written for does not exist in the
              data. What did exist was `0, p.sand` under a sea fill that is
              only four-fifths opaque, which painted the entire Gulf of
              Thailand one part in five of beach - which is most of why the
              water read pale and warm instead of deep.

              So zero is deep water now, and the shore's turquoise is hung
              a metre or two ABOVE it, where the land actually starts. The
              sea fill is drawn over this, so what shows through along
              every beach is a fringe of shallows.
            */
            -60, p.deep,
            -1, p.deep,
            0.4, mix(p.deep, p.shallow, 0.45),
            2.5, p.shallow,
            5, p.sand,
            25, mix(p.sand, p.lowland, 0.55),
            45, p.lowland,
            85, mix(p.lowland, p.jungle, 0.4),
            125, mix(p.lowland, p.jungle, 0.72),
            160, p.jungle,
            330, p.forest,
            500, p.highland,
            640, p.peak,
          ],
        },
      },
      /*
        Land cover from OpenStreetMap, as a tint over the relief: the canopy
        where a wood is mapped, the mangrove wetland at Thong Krut, and the
        beaches where the survey drew them - finer than the elevation model's
        four-metre shore.
      */
      {
        id: 'wood', type: 'fill', source: 'osm', 'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'wood'],
        // Firmer as the camera comes in. On the island a wood is a tint on a
        // hillside seen from ten kilometres; on the campus it is the tree
        // cover you are standing under, and at 0.42 it was invisible there.
        paint: {
          'fill-color': p.canopy,
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.42, 16, 0.68],
        },
      },
      /*
        The grass. A university campus is playing fields and lawn between the
        blocks, and the survey has drawn them - parks, pitches, gardens. The
        island has almost none of this, which is why it was never missed
        until the campus was framed at street zoom and rendered as bare
        ground between beige boxes.
      */
      {
        id: 'grass', type: 'fill', source: 'osm', 'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['grass', 'park']]],
        minzoom: 12,
        paint: {
          'fill-color': mix(p.lowland, p.canopy, 0.35),
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.3, 16, 0.62],
        },
      },
      {
        id: 'wetland', type: 'fill', source: 'osm', 'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'wetland'],
        paint: { 'fill-color': p.wetland, 'fill-opacity': 0.6 },
      },
      {
        id: 'beach', type: 'fill', source: 'osm', 'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'sand'],
        paint: { 'fill-color': p.sand, 'fill-opacity': 0.9 },
      },
      /*
        Hillshade is what makes the mountain read at a glance. Without it a
        tilted terrain mesh in one flat colour looks like a crumpled sheet;
        with it, the ridge running down the middle of Samui is legible before
        the camera moves. Lit from where the sun actually is at this hour,
        anchored to the map so the shadows stay on the same side of the ridge
        however the camera turns. It sits BELOW the water so that the
        elevation model's coastline, which is coarser than OpenStreetMap's,
        cannot shade the sea.
      */
      {
        id: 'hillshade', type: 'hillshade', source: 'relief',
        paint: {
          'hillshade-method': 'igor',
          'hillshade-illumination-direction': p.illumination,
          'hillshade-illumination-anchor': 'map',
          'hillshade-shadow-color': p.shadow,
          'hillshade-highlight-color': p.highlight,
          /*
            Firmer than it was (0.55 / 0.7). The camera sits at 72 degrees
            now and a tilted hillside flattens as the view lies down, so
            the ridge that read at 60 was a soft green swell at 72. This
            is the shading doing the work the angle stopped doing.
          */
          'hillshade-exaggeration': p.night ? 0.7 : 0.86,
        },
      },
      /*
        THE SEA. Flat colour, and that is the fix rather than the
        compromise.

        It used to wear `fill-pattern: 'sea-swell'` - a 256-pixel canvas of
        three crossing sine waves, repainted twelve times a second. A
        fill-pattern REPEATS IN SCREEN PIXELS, so whatever was drawn in
        those 256 pixels was laid out across the water every 256 pixels,
        and the crests came out as a readable grid of dots: the "game
        texture" look, from a tile that was only ever meant to suggest
        water. No amount of retuning the waves fixes a seam that is in the
        mechanism.

        What the sea gets instead is REAL DEPTH (the `sea-depth` layer
        below) and motion where water actually moves - the shoreline, the
        ferry dots, the cloud shadows. See `surf`.
      */
      {
        id: 'sea', type: 'fill', source: 'osm', 'source-layer': 'water',
        // Not quite opaque: the relief under it carries the deep-water
        // colour, so the two read as one body rather than a lid on a map.
        paint: { 'fill-color': p.sea, 'fill-opacity': 0.8 },
      },
      /*
        How deep it is, from the archive that knows - see `seaDem`.

        Over the sea fill rather than under it, because under four fifths
        of an opaque blue a depth gradient is a rumour. Transparent at and
        above the waterline, so it never touches the land; the shelf close
        in reads pale and the channel out past it reads dark, which is what
        makes an island look like it is standing in water rather than lying
        on top of it.

        IT IS DEPTH, NOT A REEF. The archive gives metres below the
        surface and nothing else - no substrate, no coral, no survey of
        what is down there - and this layer claims exactly that much.
      */
      {
        id: 'sea-depth', type: 'color-relief', source: 'deep',
        paint: {
          'color-relief-opacity': p.night ? 0.55 : 0.8,
          'color-relief-color': ['interpolate', ['linear'], ['elevation'],
            -400, rgba(mix(p.deep, '#000a16', 0.45), 0.85),
            -120, rgba(p.deep, 0.7),
            -45, rgba(mix(p.deep, p.shallow, 0.4), 0.5),
            -15, rgba(p.shallow, 0.3),
            -3, rgba(p.shallow, 0.12),
            0, rgba(p.shallow, 0),
            900, rgba(p.shallow, 0),
          ],
        },
      },
      /*
        THE WATER'S EDGE, which is where an island stops looking like a
        shape on a background and starts looking like land in the sea.

        DRAWN FROM THE ELEVATION, NOT FROM THE COASTLINE, and the reason is
        worth writing down because the obvious way is wrong. A line layer
        pointed at the `water` polygons draws their outline, which on the
        face of it is exactly the coast - every bay, every headland, for
        free. What it also draws is the TILE EDGE. OpenMapTiles clips the
        ocean to each tile, so the polygon's boundary is the coastline plus
        a square around every tile it crosses, and the first run of this
        put bright straight surf lines across ten kilometres of open water.

        The elevation model has no tiles to seam. It is a continuous
        surface, it knows where sea level is, and a band of colour hung
        across the few metres either side of zero IS the shoreline - every
        bay, every headland, and the reservoir above Na Muang too.

        It gives the right shape for the right reason, as well: the band is
        drawn in METRES OF HEIGHT, so its width on the ground is set by the
        slope. Where Chaweng shelves away flat it is a broad white reach of
        broken water; where the rocks go down steeply at Lamai it narrows
        to a line. Nobody had to say that - it falls out of the ground.

        ENTIRELY ABOVE SEA LEVEL, and that is not a compromise. The
        archive's tiles read exactly 0.0 m over the whole Gulf - there is
        no depth data here to hang an offshore band on, and anything with
        any alpha at zero paints every pixel of open water. So the band
        starts a metre up and dies out by twenty-five: the break, the wet
        sand behind it, and nothing at all by the time the coconut plain
        begins. The sea fill is only four-fifths opaque, so where the
        drawn coastline and the elevation's disagree - which they do by a
        pixel or two, one being a survey and the other a 76-metre grid -
        the white water carries on over the water, which is where white
        water is anyway.
      */
      {
        id: 'surf', type: 'color-relief', source: 'relief',
        paint: {
          'color-relief-opacity': p.night ? 0.5 : 0.95,
          'color-relief-color': ['interpolate', ['linear'], ['elevation'],
            -60, rgba(p.foam, 0),
            0, rgba(p.foam, 0),
            1, rgba(p.foam, 0.55),
            3, rgba(p.foam, 0.22),
            8, rgba(p.foam, 0.06),
            18, rgba(p.foam, 0),
            900, rgba(p.foam, 0),
          ],
        },
      },
      // The streams that come off the mountain - Na Muang is a waterfall.
      {
        id: 'streams', type: 'line', source: 'osm', 'source-layer': 'waterway',
        minzoom: 11,
        paint: {
          'line-color': p.stream, 'line-opacity': 0.8,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.6, 14, 1.8],
        },
      },
      /*
        The ferry lines to Pha-ngan and the mainland, drawn as the dotted
        routes on a chart: the island's threads to the world, and nobody's
        idea of a road across the sea.
      */
      {
        id: 'ferry', type: 'line', source: 'osm', 'source-layer': 'transportation',
        filter: ['==', ['get', 'class'], 'ferry'],
        layout: { 'line-cap': 'round' },
        paint: {
          'line-color': p.route, 'line-opacity': 0.75, 'line-width': 2,
          'line-dasharray': [0.1, 2.4],
        },
      },
      // Roads as trails: a dark edge under a sand-coloured line.
      /*
        The small streets, and the paths between the buildings.

        The four classes below this one are the island's roads seen from ten
        kilometres, and they are all the style drew for a fortnight. A
        university campus has NONE of them: its network is service roads,
        residential streets and footways, so the campus rendered as blocks
        standing in an open field with nothing running between them - which
        is most of why it did not read as a place.

        They appear at zoom 13, which is close enough that a service road is
        a thing you could walk down and far enough that the island is not
        suddenly a cobweb.
      */
      {
        id: 'lanes-edge', type: 'line', source: 'osm', 'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['tertiary', 'minor', 'service', 'track']]],
        minzoom: 13,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': p.trailEdge,
          'line-opacity': 0.5,
          'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1.4, 18, 7],
        },
      },
      {
        id: 'lanes', type: 'line', source: 'osm', 'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['tertiary', 'minor', 'service', 'track']]],
        minzoom: 13,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': p.trail,
          'line-width': ['interpolate', ['linear'], ['zoom'], 13, 0.7, 18, 4.6],
        },
      },
      /*
        Footways as a dashed thread. Dashed because that is what a path is
        on every map anyone has read, and because a campus's footways are
        the shortcuts between the blocks rather than anything you drive.
      */
      {
        id: 'paths', type: 'line', source: 'osm', 'source-layer': 'transportation',
        filter: ['==', ['get', 'class'], 'path'],
        minzoom: 14,
        layout: { 'line-cap': 'round' },
        paint: {
          'line-color': p.trailEdge,
          'line-opacity': 0.55,
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.8, 18, 2.4],
          'line-dasharray': [2, 2],
        },
      },
      {
        id: 'roads-edge', type: 'line', source: 'osm', 'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]],
        paint: {
          'line-color': p.trailEdge, 'line-opacity': 0.55,
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.6, 14, 4.6],
        },
      },
      {
        id: 'roads', type: 'line', source: 'osm', 'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]],
        paint: {
          'line-color': p.trail, 'line-opacity': 0.95,
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.7, 14, 2.6],
        },
      },
      /*
        Buildings, standing up, once the camera is close enough for a house
        to be a house. At the hero zoom Chaweng is a texture; two pinches in
        it is a town, and the town has walls the sun lights from the same
        side as the mountain.

        WHAT THE SURVEY ACTUALLY GIVES, which is less than the old code
        assumed and more than it used. The `building` source-layer in
        OpenFreeMap's planet tiles carries exactly four fields, and the
        TileJSON says so: `render_height`, `render_min_height`, `colour`,
        `hide_3d`. There is no `class`, no `levels`, no `kind`. Counted off
        the z14 tiles on 2026-10-23:

          Koh Samui, the whole island   75 buildings, every one with a height (4-22 m)
          KU Sriracha                   21, every one with a height (4-55 m)
          Ko Sichang                     7

        Seventy-five is the whole island. Buildings are a thing you find by
        zooming in here, not a skyline - which is why this layer starts at
        the zoom the DATA starts at and not before.

        `minzoom: 13` because that is the building layer's own minzoom; it
        used to say 12.5, which asked for half a zoom level of tiles that
        contain no buildings at all.
      */
      {
        id: 'buildings', type: 'fill-extrusion', source: 'osm', 'source-layer': 'building',
        minzoom: 13,
        /*
          `hide_3d` is the survey's own instruction not to extrude this
          one - it is set on building PARTS, which would otherwise stand up
          inside the building they belong to and z-fight with it. One
          feature on Samui carries it, and it was being drawn twice.
        */
        filter: ['!=', ['get', 'hide_3d'], true],
        paint: {
          /*
            The surveyed colour where there is one, and the palette's where
            there is not. Exactly one building on Samui carries `colour`,
            so this is not a feature so much as a refusal to overwrite the
            one fact somebody took the trouble to record.

            And after dark they are lit from inside. Zoom into Chaweng at
            nine in the evening and the walls should not be the grey they
            are at noon with less light on them - a town at night is warmer
            than a town at midday, because at midday the light is the sun's
            and at night it is somebody's.
          */
          /*
            0.52 after dark, not 0.38. The reasoning above is right and the
            number was too timid to carry it: at 0.38, with the light at
            night intensity, the walls still came out grey-brown rather than
            lamp-lit. Half way to the lantern is what makes a town at night
            warmer than a town at midday, which is the thing this says it is
            doing.
          */
          'fill-extrusion-color': ['coalesce', ['get', 'colour'],
            p.night ? mix(p.building, p.lantern, 0.52) : p.building],
          // Always present in these tiles; the coalesce is belt and braces
          // for a tile from somewhere the field is missing.
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 5],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': 0.9,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      /*
        THE ISLAND LIGHTS UP.

        A soft warm circle on every named village, lit by `lamps` - nothing
        at noon, full after dark, and rising through the half hour either
        side of sunset so the lamps come on while the last of the sun is
        still on the ridge. Two of them: a wide glow for the haze a town
        throws into the air above it, and a small bright core for the town
        itself.

        It is the one thing on this map that is drawn from nothing but a
        point and a time of day, and it is the whole reason the island is
        worth looking at at nine in the evening. Before it, night was a
        correct dark-green diagram of somewhere nobody lived; Chaweng,
        Lamai, Bo Phut and Nathon coming up along the coast say that it is
        an island with people on it.

        Circles rather than symbols because a circle can be BLURRED, and a
        light at a distance is nothing but blur. They ride the terrain with
        everything else, so a lamp in a valley sits in its valley.
      */
      {
        id: 'lantern-haze', type: 'circle', source: 'osm', 'source-layer': 'place',
        filter: LIT_PLACES,
        paint: {
          'circle-color': p.lantern,
          'circle-opacity': 0.4 * p.lamps,
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 10, 12, 26, 15, 64],
          'circle-blur': 1,
        },
      },
      {
        id: 'lanterns', type: 'circle', source: 'osm', 'source-layer': 'place',
        filter: LIT_PLACES,
        paint: {
          'circle-color': p.lantern,
          'circle-opacity': 0.95 * p.lamps,
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 2.6, 12, 5, 15, 11],
          'circle-blur': 0.5,
        },
      },
      /*
        Place names in Latin script, because the rest of the screen leads in
        English with Thai beneath and a map that leads in Thai would read as a
        different product.

        Every named place on Samui is a `village` in OpenStreetMap - Nathon,
        the port and district seat, included - so there is no "towns only"
        shortcut to a quiet hero. Three rules do it instead. Only places with
        an English name are shown. Places whose English name is "Moo N",
        administrative village number N, are not: nobody calls a beach that.
        And the "Baan" - village - that OpenStreetMap prefixes to most of the
        rest is dropped, so the map calls Chaweng what the pin calls it and
        what everybody on the island calls it. Collisions are settled by
        OpenStreetMap's own rank, most important first.
      */
      {
        id: 'place-labels', type: 'symbol', source: 'osm', 'source-layer': 'place',
        filter: ['all',
          ['in', ['get', 'class'], ['literal', ['town', 'village']]],
          ['has', 'name:en'],
          ['!=', ['slice', ['to-string', ['get', 'name:en']], 0, 4], 'Moo '],
        ],
        layout: {
          'text-field': PLACE_NAME,
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 9, 9.5, 14, 13],
          'text-transform': 'uppercase',
          'text-letter-spacing': 0.18,
          'text-padding': 10,
          'symbol-sort-key': ['coalesce', ['get', 'rank'], 99],
        },
        paint: {
          'text-color': p.ink,
          'text-halo-color': p.halo,
          'text-halo-width': 1.6,
          'text-opacity': 0.92,
        },
      },
    ],
  } as StyleSpecification;
}

// ---------------------------------------------------------------------------
// The camera
// ---------------------------------------------------------------------------

/**
 * The pose, relative to the zoom that fits the island flat.
 *
 * Every number here was chosen by looking, then written down. The frame is
 * fitted to the island's bounding box with the camera flat, which is the one
 * thing that scales honestly with the width of the screen; then the camera
 * is lifted past MapLibre's default ceiling, zoomed a level above the flat
 * fit - a tilted view needs more zoom to fill the same frame - and its
 * centre moved a fortieth of a degree north, which brings the camera in
 * over the south coast and drops the island into the lower two thirds.
 *
 * RETUNED FOR A PHONE. The first set of numbers was read on a desktop hero
 * 560 px tall; on a 375 x 344 card they put Samui in the top half as a green
 * smudge with half the frame empty sea below it, and the tilt was something
 * you had to be told about. The three that moved are below.
 */
export const HERO = {
  /**
   * Steeper than MapLibre's default ceiling of 60, which the map is told to
   * allow (see MAX_PITCH).
   *
   * WHERE THE HORIZON SITS IS A MATTER OF PITCH ALONE - MapLibre's field of
   * view is vertical and fixed, so the sky does not come back by zooming
   * out. Half of it is 18.4 degrees, so the top edge of the frame looks
   * (pitch - 90 + 18.4) above the horizontal: at 69 that is 2.6 degrees
   * BELOW it and there is no sky in the frame at any zoom, which is what
   * made the hero read as an angled photograph rather than a view. At 72 a
   * band of sky sits over Ko Pha-ngan and the island reads as standing in
   * front of something. Past 75 the far tiles smear (see MAX_PITCH).
   */
  pitch: 72,
  /**
   * How steeply to look at the smallest island, where 72 would be a view of
   * whatever stands nearest the camera. See `pitchFor`: below 45 the relief
   * stops reading as relief and the hero becomes a plan.
   */
  pitchFloor: 45,
  bearing: -18,
  /**
   * A level above the flat fit. At the old 0.55 the island was 45% of the
   * width of a phone; at 1.08 it crosses the frame, the named beaches are
   * legible, and the relief on Khao Pom has enough pixels to be a hillside.
   */
  zoomAboveFlat: 1.08,
  /**
   * NORTH of the middle, not south, and as a FRACTION OF THE BOX'S HEIGHT.
   * At this pitch the camera stands well south of the point it looks at,
   * so moving that point north walks the camera in toward the south coast
   * and the island falls down the frame into the near two thirds instead
   * of hanging in the top half.
   *
   * 0.11 is the 0.025 degrees this was read at on Samui, whose box is
   * 0.23 degrees tall, written as what it actually was - a ninth of the
   * island. See `heroPose`.
   */
  latAboveMiddle: 0.11,
  fitPadding: { top: 60, bottom: 8, left: 16, right: 16 },
  /**
   * The one animated moment: the approach by sea. Long enough that the
   * island visibly comes up out of the haze, short enough that a traveller
   * who came for the list is not kept waiting.
   */
  introMs: 3400,
  /**
   * How much taller than the truth the mountain stands. Samui is 25 km
   * across and 635 m high, so at true scale Khao Pom is a bump. Doubled it
   * is a mountain, which is what it is to walk up; and it is stated here,
   * not hidden in a renderer.
   */
  exaggeration: 2.0,
} as const;

/**
 * How hard to lift an island, for an island of a given size.
 *
 * HOW FAR AWAY THE CAMERA STANDS IS SET BY HOW BIG THE ISLAND IS, because
 * the hero frames the whole of it. Samui is 25 km across and the camera
 * sits twelve kilometres off; doubling Khao Pom's 635 m there reads as a
 * mountain you could walk up. Ko Sichang is 6.4 km across and the camera
 * sits two kilometres off, and at the same doubling its west-coast cliffs
 * - which are real, and are what Khao Khat is named for - come up as
 * walls across the frame. Measured off the mesh at exaggeration 2: 215 m
 * falling to 36 m across two screen pixels.
 *
 * So the lift is tied to the span rather than fixed. Big island, far
 * camera, more help; small island, near camera, less. The floor is a
 * little above the campus's 1.15, because an island is still a thing you
 * look at from the sea and a campus is a thing you stand on.
 */
export const islandExaggeration = (box: Box): number => {
  const widthKm = (box.maxLng - box.minLng) * 111.32 * Math.cos(((box.minLat + box.maxLat) / 2) * Math.PI / 180);
  const heightKm = (box.maxLat - box.minLat) * 110.574;
  const spanKm = Math.max(widthKm, heightKm);
  return Math.min(2, Math.max(1.3, 1.05 + spanKm * 0.038));
};

/**
 * After the intro, the camera keeps turning - slowly, for a while, and only
 * until the first touch. A view that drifts is a place; a view that stops
 * dead is a screenshot. It is not essential: someone who asked their system
 * for less motion gets the settled frame and nothing moves.
 */
/**
 * How far over the camera may tip. MapLibre allows 85 with terrain; past
 * about 75 the far tiles are a smear and the labels are unreadable, so the
 * hero and the person dragging both stop here.
 */
export const MAX_PITCH = 75;

/**
 * How far the camera may be moved, and from where it starts.
 *
 * TWO MAPS LIVE IN ONE COMPONENT. One is a view of a place, for somebody
 * deciding where to go: tilted to 72, turned 18 off north, and drifting
 * slowly until touched. The other is a map somebody is putting a pin on -
 * an operator marking their own shop - and every one of those three is a
 * reason their pin lands somewhere they did not mean:
 *
 *   tilted, the ground under the cursor is not the ground the click lands
 *   on by any amount a person can judge;
 *   turned, north is not up and the street they know does not run the way
 *   they know it;
 *   drifting, what they were aiming at moves while they aim.
 *
 * So a map taking a pin is a PLAN: flat, north-up, still. The tilt and
 * rotate gestures go with it - not merely unused, because a pinch that
 * tilts the map by accident puts all three back.
 *
 * `interactive` is the separate question of whether it may be moved at all;
 * a still thumbnail is not a plan, and a plan is not a thumbnail.
 */
export function cameraLimits(
  { interactive, plan }: { interactive: boolean; plan: boolean },
): { maxPitch: number; bearing: number; dragRotate: boolean; touchPitch: boolean } {
  return {
    maxPitch: plan ? 0 : MAX_PITCH,
    bearing: plan ? 0 : HERO.bearing,
    dragRotate: interactive && !plan,
    touchPitch: interactive && !plan,
  };
}

export const DRIFT = {
  degrees: 16,
  ms: 45_000,
} as const;

export interface Pose {
  zoom: number;
  pitch: number;
  bearing: number;
  center: [number, number];
}

/**
 * Where the camera settles, given the zoom that fits the island flat and
 * the box it is framing.
 *
 * THE NUDGE NORTH IS A FRACTION OF THE BOX, not a fixed number of degrees.
 * It used to be 0.025 degrees flat, which on Samui's 0.23-degree box is
 * about a ninth of the island - the right amount, and the amount it was
 * read at. On Ko Sichang's 0.0575-degree box the same 0.025 is nearly half
 * the island, which would have walked the camera clean past the north
 * coast. One number stays true at both sizes; a degree does not.
 */
/**
 * How far above the flat fit to stand, for a box of this size.
 *
 * THE SAME MISTAKE `latAboveMiddle` ALREADY FIXED, in the other number.
 * `zoomAboveFlat` was read on Samui, whose box is 0.23 degrees tall, and
 * taken as true everywhere. At pitch 72 the camera is low and close, so a
 * zoom above the flat fit spends itself on whatever is NEAREST - and on a
 * small island that is the near coast.
 *
 * A box a quarter of Samui's gets a quarter of Samui's lift. Floored at 0.2
 * because some lift is what keeps the relief from flattening; capped at the
 * read value because nothing bigger than Samui has been looked at.
 *
 * NOTHING USES THIS YET BUT SAMUI, where it returns the number it always
 * did. It is here because the only other island in the app, Ko Sichang,
 * never reaches this function: `areas.ts` gives it `map: 'campus'`, and
 * TerrainMap reads that one field to decide the pose, the intro AND the zoom
 * range - so the island opens at a university's framing, centred on the
 * pier, with `minZoom: 14` locking the whole island out of reach. That is
 * the thing to fix, and it is not a number: it is which field the pose
 * should be asking about. See the note on `university` in areas.ts, which
 * already says `map` is a different question.
 */
export const zoomAboveFlatFor = (box: Box): number => {
  const samui = SAMUI_BBOX.maxLat - SAMUI_BBOX.minLat;
  const here = box.maxLat - box.minLat;
  return Math.min(HERO.zoomAboveFlat, Math.max(0.2, HERO.zoomAboveFlat * (here / samui)));
};

/**
 * How steeply to look, for a box of this size.
 *
 * PITCH IS WHAT ACTUALLY FRAMED THE VILLAGE, not zoom - the lift above the
 * flat fit was only ever a few tenths of the answer. `HERO.pitch` says it
 * itself: past 69 degrees there is no sky in the frame AT ANY ZOOM, because
 * the camera is looking along the ground rather than down at it. Everything
 * near the camera is then magnified and everything beyond it is compressed
 * into a band at the top.
 *
 * On Samui that is the whole point: the near ground at 72 is still island,
 * twelve kilometres of it, and the far coast rising out of the haze is the
 * hero. On Ko Sichang the near ground is one village - Tha Bon's roofs
 * across the frame - and the island never appears at any zoom, which is
 * exactly what was measured on the live site on 28 November 2026.
 *
 * So the smaller the island, the more the camera looks DOWN at it. 45 is the
 * floor: below that the relief stops reading as relief and the hero becomes
 * a plan. Samui, at ratio 1, keeps the 72 it was judged at.
 */
export const pitchFor = (box: Box): number => {
  const samui = SAMUI_BBOX.maxLat - SAMUI_BBOX.minLat;
  const ratio = Math.min(1, (box.maxLat - box.minLat) / samui);
  return Number((HERO.pitchFloor + (HERO.pitch - HERO.pitchFloor) * ratio).toFixed(1));
};

export function heroPose(flatZoom: number, box: Box = SAMUI_BBOX): Pose {
  return {
    zoom: flatZoom + zoomAboveFlatFor(box),
    pitch: pitchFor(box),
    bearing: HERO.bearing,
    center: [
      (box.minLng + box.maxLng) / 2,
      (box.minLat + box.maxLat) / 2 + (box.maxLat - box.minLat) * HERO.latAboveMiddle,
    ],
  };
}

/**
 * Where the intro starts: out at sea to the south, low over the water and
 * turned well round, so the settle is an approach - the island coming up
 * over the bow - rather than a zoom. The centre is still inside the box the
 * map is locked to.
 */
export function introPose(settled: Pose, box: Box = SAMUI_BBOX): Pose {
  /*
    OUT TO SEA BY A FRACTION OF THE ISLAND, not by a fixed tenth of a
    degree. The old numbers - 0.03 east, 0.09 south - were read against
    Samui, where they are about an eighth of the box across and two fifths
    of it down: far enough to be an approach, near enough to still be
    looking at the place. On Ko Sichang's box the same 0.09 is a mile and a
    half of open water PAST the island, outside the frame the camera is
    locked to, so the intro started nowhere and the settle was clamped back
    - which on the first run left the camera stuck at the intro, pointed at
    empty sea.
  */
  const w = box.maxLng - box.minLng;
  const h = box.maxLat - box.minLat;
  return {
    zoom: settled.zoom - 1.1,
    // Three degrees lower over the water than the settled pose, so the
    // settle is still a lift as well as an approach. It was two above a
    // 69-degree hero; the hero moved, so this did.
    pitch: 75,
    bearing: settled.bearing - 35,
    center: [settled.center[0] + w * 0.15, settled.center[1] - h * 0.39],
  };
}

/** Cubic ease-out: fast off the mark, gentle into place. */
export const settleEasing = (t: number): number => 1 - (1 - t) ** 3;

// ---------------------------------------------------------------------------
// The marks
// ---------------------------------------------------------------------------

/**
 * What a quest's mark on the map says about where this person is with it.
 *
 *   open    - nobody has joined it, or the host sent the last proof back:
 *             an X on the chart, the treasure still there;
 *   active  - joined, arrived, or waiting on the host: the X with the app's
 *             blue ring, yours in progress;
 *   done    - the host verified it. The ONLY state that wears the evidence
 *             green, because it is the only one a host vouched for.
 */
export type QuestMark = 'open' | 'active' | 'done';

export function questMark(progress: QuestProgress | undefined | null): QuestMark {
  if (!progress) return 'open';
  if (progress.stage === 'complete') return 'done';
  if (progress.rejectedAt) return 'open';
  return 'active';
}

/**
 * A quest often sits ON a place - the beach cleanup is at Chaweng - and its
 * mark would sit under the place's chip. The mark is pushed a little to the
 * right and down, in screen pixels, so the X and the chip read as two things
 * at one spot rather than one thing with a strange shadow.
 */
export const QUEST_MARK_OFFSET: [number, number] = [18, 10];

/** Marks this close together, in metres, are one spot and are fanned out. */
export const QUEST_CROWD_M = 600;

/**
 * How far apart, in CSS pixels, marks at one spot are fanned sideways.
 *
 * THE MARK IS NOT THE WIDE PART, and this number spent a long time being
 * chosen as though it were. 38 pixels of X is what a sideways fan has to
 * clear, and 62 cleared it; what it never cleared is the tag hung under the
 * X - `WK-01 · +60` is eighty pixels of it - so three quests at Chaweng
 * were three tidy X's over one illegible smear of codes. Fanning wide
 * enough to clear a TAG would want ninety-odd, and three of those is 180 px
 * of a 375 px card starting from a point already on the east coast.
 *
 * It cannot be fixed here at all, which is the real lesson: this fan is
 * computed from GROUND distance, and what overlaps is SCREEN rectangles.
 * Two quests 500 m apart are a pile at one bearing and nowhere near each
 * other at the next, and no constant in this file knows which. So the fan
 * is now only a first spread - narrow, enough to tell three marks apart -
 * and the real crowding is settled against real rectangles by
 * `spreadTheMarks` in TerrainMap.tsx, where the boxes can be measured.
 */
export const QUEST_FAN_PX = 40;

/**
 * Screen offsets for every quest, so that three quests at Chaweng beach are
 * three X's in a row and not one X with two hidden under it. Quests that
 * share a spot are fanned left and right of the standard offset, in the
 * order they arrive; a quest on its own keeps the standard offset.
 */
export function questOffsets(
  quests: readonly { id: string; lat: number; lng: number }[],
): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  const groups: { id: string; lat: number; lng: number }[][] = [];
  for (const q of quests) {
    const group = groups.find((g) => metresBetween(g[0]!, q) < QUEST_CROWD_M);
    if (group) group.push(q); else groups.push([q]);
  }
  for (const group of groups) {
    group.forEach((q, i) => {
      out.set(q.id, [QUEST_MARK_OFFSET[0] + (i - (group.length - 1) / 2) * QUEST_FAN_PX, QUEST_MARK_OFFSET[1]]);
    });
  }
  return out;
}

/**
 * Real geography collides. Chaweng and Fisherman's Village are 2.4 km apart
 * on the same coast, and at the hero zoom on a phone - tilted, so north-south
 * distance is halved on screen - their pins sit on top of each other.
 *
 * Pins closer than this are pushed apart along the screen's vertical: the
 * northern one up, the southern one down, half a pin each. The push is in
 * screen pixels, so zooming in separates them naturally and the nudge fades
 * into insignificance rather than compounding.
 */
/**
 * How close the campus camera stands, for a frame of a given width.
 *
 * The zoom used to be a single number, and a single number frames a
 * different amount of GROUND on every screen. Sixteen point two was chosen
 * against a laptop, where it holds the whole campus; on a 390-pixel phone
 * the same number cropped two of the five places off the map entirely - the
 * sports fields past the left edge, the viewpoint above the top - and a
 * place you cannot see is worse than one you cannot name.
 *
 * So the campus is framed by ground width instead. Every doubling of the
 * container is worth one zoom level, measured from the width the settled
 * pose was actually judged against, which means a phone and a laptop look
 * at the same campus rather than at the same number.
 *
 * The floor stops a very narrow frame from backing off until the buildings
 * are six pixels of smudge, which is the state this map spent a fortnight
 * in. The ceiling stops a wide desktop from pressing its nose against one
 * lecture hall.
 */
export const CAMPUS_FRAME_PX = 620;
/** The ground the first campus shows, east to west: KU Si Racha's outline. */
export const CAMPUS_FRAME_SPAN_M = 694;
export const CAMPUS_FRAME_ZOOM = 16.2;
export const CAMPUS_ZOOM_RANGE = [15.4, 16.8] as const;

/**
 * `spanM` is how much ground this campus needs. RMUTT is nearly twice as wide
 * as Si Racha, and at Si Racha's zoom a phone lost its stadium off one side
 * and all four bus stops off the other. The range moves with it: the floor is
 * about how small a building may get, and a bigger campus is bigger buildings.
 */
export function campusZoom(widthPx: number, spanM: number = CAMPUS_FRAME_SPAN_M): number {
  const width = Math.max(240, widthPx || CAMPUS_FRAME_PX);
  const wanted = CAMPUS_FRAME_ZOOM + Math.log2(width / CAMPUS_FRAME_PX);
  const judged = Math.min(CAMPUS_ZOOM_RANGE[1], Math.max(CAMPUS_ZOOM_RANGE[0], wanted));
  const standBack = Math.log2(Math.max(1, spanM / CAMPUS_FRAME_SPAN_M));
  return Number((judged - standBack).toFixed(2));
}

/**
 * Every layer drawn from the elevation model, which a flat campus - and any
 * map whose elevation tiles have failed - does without.
 */
export const GROUND_LAYERS = ['relief', 'hillshade', 'surf', 'sea-depth'] as const;

/**
 * How far below the header the Map tab's expand button hangs, plus a gap.
 *
 * `--cg-inset-top` measures the HEADER, and the expand button is not in it:
 * `MapScreen` puts it at `top: 54` in the row beneath, 44 pixels tall, hard
 * against the right edge - the same corner MapLibre fills with its zoom
 * group. Clearing the header alone leaves the zoom-IN button underneath a
 * button that was there first: rendered, pressable in theory, invisible.
 *
 * It lives here because BOTH maps need it and neither owns it. The number it
 * must match is in `MapScreen`, and `flat-map-layout.test.ts` fails if that
 * button is ever resized without this following.
 */
export const EXPAND_BUTTON_CLEAR_PX = 44 + 10;

export const CROWD_M = 4000;

/** Half a pin, in CSS pixels. */
export const PIN_NUDGE_PX = 16;

/** Metres between two points, flat-earth: fine to a few kilometres at this latitude. */
function metresBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const m = 111_320;
  const dy = (a.lat - b.lat) * m;
  const dx = (a.lng - b.lng) * m * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot(dx, dy);
}

/** Screen-pixel offsets, by place id, for pins that would otherwise overlap. */
export function crowdOffsets(
  places: readonly { id: string; lat: number; lng: number }[],
): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  for (let i = 0; i < places.length; i += 1) {
    for (let j = i + 1; j < places.length; j += 1) {
      const a = places[i]!;
      const b = places[j]!;
      if (metresBetween(a, b) >= CROWD_M) continue;
      const [north, south] = a.lat >= b.lat ? [a, b] : [b, a];
      out.set(north.id, [0, -PIN_NUDGE_PX]);
      out.set(south.id, [0, PIN_NUDGE_PX]);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Uncharted
// ---------------------------------------------------------------------------

/**
 * The mist. Everywhere this traveller has not been is drawn under a pale
 * parchment haze - named, because a chart has names, but not yet seen - and
 * it lifts, in a soft circle, around each place they have actually reached.
 *
 * The honest version of "exploration": it is derived from the ledger and
 * the passport, and nothing else clears it. A place you have looked at is
 * still mist; a place you stood at is not.
 */

/** How far a visit clears, and where its edge softens. Defined with the geometry; used by both maps. */
export { REVEAL_M, REVEAL_FEATHER } from './map-geometry.ts';
import { REVEAL_M } from './map-geometry.ts';

/** The canvas the mist is painted on. Square, so a pixel is a pixel in both axes at this latitude. */
export const FOG_PX = 1024;

/**
 * The mist's footprint: the island's box, padded so the haze runs to the
 * edge of the frame at the hero pose rather than stopping in a straight
 * line across the sea.
 *
 * A MULTIPLE OF THE BOX, not a constant. 0.6 degrees was right for Samui
 * and only for Samui: it is about three times that island's own width, and
 * around Ko Sichang's 0.023-degree box the same 0.6 would be fifty times
 * the island - a thousand-pixel canvas spending nine hundred of them on
 * open sea, and the one square it has to draw well reduced to a smudge in
 * the middle. 2.6 is that same reach written as what it was.
 */
export const FOG_PAD_BOXES = 2.6;

export function fogBounds(box: Box = SAMUI_BBOX) {
  const pad = Math.max(box.maxLng - box.minLng, box.maxLat - box.minLat) * FOG_PAD_BOXES;
  return {
    minLng: box.minLng - pad,
    maxLng: box.maxLng + pad,
    minLat: box.minLat - pad,
    maxLat: box.maxLat + pad,
  };
}

export const FOG_BOUNDS = fogBounds(SAMUI_BBOX);

export type Corners = [[number, number], [number, number], [number, number], [number, number]];

/** The four corners MapLibre wants for a canvas source: NW, NE, SE, SW. */
export const cornersOf = (b: ReturnType<typeof fogBounds>): Corners => [
  [b.minLng, b.maxLat],
  [b.maxLng, b.maxLat],
  [b.maxLng, b.minLat],
  [b.minLng, b.minLat],
];

export const FOG_CORNERS: Corners = cornersOf(FOG_BOUNDS);

export interface Reveal { x: number; y: number; r: number }

/**
 * Where on the mist canvas each visited place clears a circle, in canvas
 * pixels. The radius is in pixels too, from metres, so a circle is the same
 * size on the ground whatever the canvas resolution.
 */
export function reveals(
  explored: readonly { lat: number; lng: number }[],
  size = FOG_PX,
  bounds = FOG_BOUNDS,
): Reveal[] {
  const lngSpan = bounds.maxLng - bounds.minLng;
  const latSpan = bounds.maxLat - bounds.minLat;
  const midLat = (bounds.minLat + bounds.maxLat) / 2;
  const metresPerLat = 111_320;
  const pxPerMetreY = size / (latSpan * metresPerLat);
  const pxPerMetreX = size / (lngSpan * metresPerLat * Math.cos((midLat * Math.PI) / 180));
  // A circle on the ground is very nearly a circle on this canvas; the mean
  // of the two scales keeps it one.
  const r = REVEAL_M * ((pxPerMetreX + pxPerMetreY) / 2);
  return explored.map((p) => ({
    x: ((p.lng - bounds.minLng) / lngSpan) * size,
    y: ((bounds.maxLat - p.lat) / latSpan) * size,
    r,
  }));
}

/**
 * Places the traveller has reached, as points, from the explored list and
 * the places on screen. A visit to a place that is not on the map (a filter
 * hid it) still clears its ground: they were there.
 */
export function revealedPoints(
  explored: readonly { placeId: string }[],
  places: readonly { id: string; lat: number; lng: number }[],
): { lat: number; lng: number }[] {
  const byId = new Map(places.map((p) => [p.id, p]));
  const out: { lat: number; lng: number }[] = [];
  for (const e of explored) {
    const p = byId.get(e.placeId);
    if (p) out.push({ lat: p.lat, lng: p.lng });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The tide
// ---------------------------------------------------------------------------

/*
  WHERE THE SEA USED TO MOVE, AND WHY IT MOVES SOMEWHERE ELSE NOW.

  This section held a swell: three crossing sine waves painted into a
  256-pixel canvas, pushed into the style's image atlas twelve times a
  second, and worn by the `sea` fill as a `fill-pattern`.

  The waves were fine. The MECHANISM could not be: a fill-pattern repeats
  every N screen pixels, so a crest drawn at x=40 was drawn again at 296,
  552, 808, and the sea came out as a grid of dots that read as a video
  game rather than as water. There is no tuning of a wave that fixes a
  seam at a fixed pixel pitch.

  It also cost more than it looked. 65,536 pixels, three `Math.sin` each,
  twelve times a second: about 2.4 million sines and 3 MB of texture
  upload per second, with a full-scene `triggerRepaint` behind each one,
  which re-evaluated three DEM-reading layers and the terrain mesh.

  So the water is still and the MOTION MOVED TO WHERE WATER ACTUALLY
  MOVES: the line of surf on the shore breathes (TIDE_FPS below drives
  `surf`'s opacity), the ferry dots walk their routes, and the cloud
  shadows cross the island. Nothing repeats, and the whole thing costs one
  paint property a few times a second.
*/

/** How often the tide ticks: the surf's breath, the ferry dots, the clouds. */
export const TIDE_FPS = 3;

/**
 * The surf's breath, as a multiplier on the shoreline band's opacity.
 *
 * A real shore does not pulse evenly, so this is two sines a third of a
 * turn out of step - the long set and the shorter chop on top of it -
 * which gives a rise and fall that never quite repeats on the eye.
 */
export const SURF_BREATH = { low: 0.82, high: 1.0 } as const;

export function surfBreath(t: number): number {
  const a = Math.sin(t * 0.45);
  const b = Math.sin(t * 0.73 + 2.1);
  // Two unit sines averaged, mapped onto the band.
  const k = (a * 0.65 + b * 0.35 + 1) / 2;
  return SURF_BREATH.low + (SURF_BREATH.high - SURF_BREATH.low) * k;
}

// ---------------------------------------------------------------------------
// Cloud shadows, and the route
// ---------------------------------------------------------------------------

/**
 * Cloud shadows. A tropical island under a fair-weather sky has clouds
 * going over it all afternoon, and their shadows on the hills are half of
 * what makes a landscape look like weather rather than a model. A few soft
 * dark ellipses drift over the whole island's box on the trade wind and
 * come round again; they are painted at low resolution because a shadow's
 * edge is soft anyway.
 */
export const CLOUD_PX = 256;

export interface Cloud { x: number; y: number; rx: number; ry: number; depth: number }

/** Cloud count, and the wind: fractions of the box per second, west-south-west to east-north-east. */
export const CLOUDS = 9;
export const WIND = { x: 0.011, y: -0.004 } as const;

function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return (s >>> 0) / 4294967296;
  };
}

/** The field of cloud shadows at a time in seconds, in 0–1 box units, wrapped. */
export function cloudField(t: number): Cloud[] {
  const next = seeded(1912);
  const out: Cloud[] = [];
  for (let i = 0; i < CLOUDS; i += 1) {
    const x0 = next();
    const y0 = next();
    const rx = 0.05 + next() * 0.09;
    const ry = rx * (0.45 + next() * 0.35);
    const depth = 0.35 + next() * 0.4;
    const wrap = (v: number) => ((v % 1) + 1) % 1;
    out.push({ x: wrap(x0 + WIND.x * t), y: wrap(y0 + WIND.y * t), rx, ry, depth });
  }
  return out;
}

/**
 * The sea routes crawl. A dash array has no phase in MapLibre, so the phase
 * is a leading zero-length dash and a gap that grows: five arrays, cycled,
 * and the dots walk along the ferry line toward the island.
 */
export const ROUTE_DASH: [number, number] = [0.1, 2.4];
export const ROUTE_PHASES = 5;

export function routeDash(phase: number): number[] {
  const [dot, gap] = ROUTE_DASH;
  const p = ((phase % ROUTE_PHASES) + ROUTE_PHASES) % ROUTE_PHASES;
  if (p === 0) return [dot, gap];
  const lead = ((dot + gap) * p) / ROUTE_PHASES;
  return [0, lead, dot, gap - lead];
}
