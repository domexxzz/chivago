/**
 * Map geometry - projection and label layout.
 *
 * Pure functions, deliberately kept out of the component file so they can be
 * unit-tested without a renderer. This is also the seam where MapLibre drops
 * in: the SDK would replace `project`, but `layoutPins` still applies, because
 * screen-space label collision is a problem every map has.
 */

import { SAMUI_BBOX, type Bbox, type ScoredPlace } from '@chivago/core';

/** Coordinates for a native area grid; the border is inset so pins remain tappable. */
export function projectArea(lat: number, lng: number, bbox: Bbox, width: number, height: number) {
  return {
    left: 18 + ((lng - bbox.minLng) / (bbox.maxLng - bbox.minLng)) * (width - 36),
    top: 20 + (1 - (lat - bbox.minLat) / (bbox.maxLat - bbox.minLat)) * (height - 48),
  };
}

/**
 * How far a visit clears the mist, in metres: the beach, and a walk either
 * way. Shared by both maps, and kept here - the module with no renderer and
 * no theme in it - so the geometry tests can run without a browser.
 */
export const REVEAL_M = 1500;

/** Where the sharp centre of a cleared circle softens into the mist, as a fraction of its radius. */
export const REVEAL_FEATHER = 0.55;

/**
 * Inset into the drawn island rather than the raw viewport.
 *
 * The bounding box is a rectangle; the island inside it is not. A pin at the
 * box edge would land in open sea with its chip clipped off-screen, so the
 * projection is squeezed into the region the island silhouette actually covers.
 * Relative geography is preserved - only the scale changes.
 */
export const INSET = { x: 0.16, y: 0.14 } as const;

/**
 * Project a real coordinate into 0-1 map space.
 *
 * An equirectangular projection is accurate enough here: the island spans about
 * 0.2 degrees, where distortion is well under a pixel. Do not carry this into a
 * country-scale map.
 */
export function project(lat: number, lng: number): { x: number; y: number } {
  const { minLat, maxLat, minLng, maxLng } = SAMUI_BBOX;
  const x = (lng - minLng) / (maxLng - minLng);
  // Screen y grows downward; latitude grows upward.
  const y = 1 - (lat - minLat) / (maxLat - minLat);
  return {
    x: INSET.x + x * (1 - INSET.x * 2),
    y: INSET.y + y * (1 - INSET.y * 2),
  };
}

/**
 * The tilt that turns the flat plan into a 3D island.
 *
 * `SPREAD` narrows the far (northern) edge so the ground plane recedes;
 * `SQUASH` foreshortens it; `LIFT` drops the whole plane so the extruded
 * side wall has room beneath it.
 *
 * Two properties this must never lose, because the pins ride the same
 * transform as the coastline:
 *  - `y` stays strictly increasing, so a southern place can never render
 *    above a northern one;
 *  - `x` ordering is preserved within any single row.
 * Both hold because the y term is linear and the x term scales about the
 * centre by a positive factor.
 */
export const TILT = { spread: 0.16, squash: 0.88, lift: 0.03 } as const;

/** Apply the ground-plane tilt to a point already in 0-1 map space. */
export function tilt(x: number, y: number): { x: number; y: number } {
  // Far edge (y=0) is narrowest; near edge (y=1) keeps its full width.
  const narrow = 1 - TILT.spread * (1 - y);
  return {
    x: 0.5 + (x - 0.5) * narrow,
    y: TILT.lift + y * TILT.squash,
  };
}

/** Chip footprint, used for label de-collision. */
export const CHIP = { halfWidth: 46, height: 24, stem: 16 } as const;

/**
 * How much wider a pin gets when it wears a story's poster: the 26 px bubble
 * plus the 4 px gap.
 *
 * The bubble hangs off the chip's LEFT, so the growth is one-sided.
 * De-collision reserves it on both sides anyway, because over-reserving
 * pushes two chips a little further apart and under-reserving puts a
 * photograph on top of a name.
 */
export const TALE_W = 30;

/**
 * And how much TALLER, which is the number the size was CHOSEN for.
 *
 * The bubble is round, so it stands proud of the chip at both ends, and this
 * map is 344 px with five real places on one coastline - Chaweng, Fisherman's
 * and Lamai already share a band barely wider than three chips. A 40 px bubble
 * made that band impossible and squeezed the middle pin into both its
 * neighbours; at 36 and at 30 its lower edge still crossed into the top of the
 * chip below, measured in a real browser. At 26 it is the height of the chip
 * beside it and the rhythm survives untouched. Bigger is a better photograph
 * and a worse map, and the photograph is one tap away at full size.
 */
export const TALE_H = 26;

export interface PlacedPin {
  place: ScoredPlace;
  left: number;
  top: number;
}

/**
 * Lay out pin chips so labels do not overlap.
 *
 * Real geography collides: Chaweng and Fisherman's Village are 2.4 km apart on
 * the same coast, so at island zoom their chips sit on top of each other and
 * both become unreadable. The standard cartographic fix - place in priority
 * order (highest score first, because that is the pin the product most wants
 * read) and push any chip that would collide upward along its own stem, so it
 * keeps pointing at the true location.
 *
 * Deliberately simple: with five to a few dozen island places an O(n^2) sweep
 * costs nothing and is far easier to reason about than a force simulation.
 */
export function layoutPins(
  places: ScoredPlace[],
  width: number,
  height: number,
  /**
   * Which of them wear a poster, and so need a wider berth. Optional: the
   * web map lays its own markers out and passes nothing.
   */
  storied: ReadonlySet<string> = new Set(),
): PlacedPin[] {
  const ordered = [...places].sort((a, b) => b.healthyScore - a.healthyScore);
  // `anchor` is the pin's TRUE position, kept alongside its drawn one so the
  // north/south check below compares geography against geography rather than
  // against wherever a previous chip happened to be nudged to.
  const placed: (PlacedPin & { anchor: number })[] = [];

  /*
    Two chips clash when their footprints touch.

    The horizontal reach is a FULL chip width - halfWidth twice over - not
    the 1.6 it was while the chips on a phone showed a score and no name.
    At 1.6 two chips 80 px apart were declared clear of each other and then
    drawn 92 px wide, so they overlapped by a dozen pixels: fine for a pair
    of numbers, a smudge once each of them carries a word.
  */
  const halfOf = (id: string) => CHIP.halfWidth + (storied.has(id) ? TALE_W : 0);
  const heightOf = (id: string) => (storied.has(id) ? TALE_H : CHIP.height);

  /*
    And how far apart their MIDDLES have to be: half of each, plus the same
    6 px of air the bare chips have always had. Two bare chips work out at
    exactly the 30 this was before, so nothing moves on a map with no
    posters on it.
  */
  const gapFor = (a: string, b: string) => (heightOf(a) + heightOf(b)) / 2 + 6;

  const collidingWith = (id: string, left: number, top: number): (PlacedPin & { anchor: number }) | undefined =>
    placed.find(
      (other) =>
        Math.abs(other.left - left) < halfOf(id) + halfOf(other.place.id) &&
        Math.abs(other.top - top) < gapFor(id, other.place.id),
    );

  for (const place of ordered) {
    const flat = project(place.lat, place.lng);
    // The same tilt the coastline is drawn through, or the pins would float
    // beside the island rather than stand on it.
    const { x, y } = tilt(flat.x, flat.y);
    // Clamped by this pin's OWN half-width, so a poster on a pin near the
    // left edge is nudged into the frame rather than cropped by it.
    const half = halfOf(place.id);
    const left = Math.min(Math.max(x * width, half), width - CHIP.halfWidth);
    const anchorTop = y * height;
    let top = anchorTop;

    // Resolve collisions by pushing AWAY from whatever is in the way, in the
    // direction that preserves north/south order.
    //
    // A naive "always push up" inverts the geography: Chaweng is south of
    // Fisherman's Village, but being lower-scoring it is placed second, and
    // pushing it up put the southern place above the northern one. On a map
    // that is not a cosmetic flaw - it is wrong information.
    //
    // The direction is decided against the clashing pin's TRUE position, not
    // its drawn one. Comparing against a chip that has itself been nudged
    // compounds one displacement into the next.
    const inView = (t: number) => t >= heightOf(place.id) && t <= height - CHIP.height;
    /*
      Every landing spot tried, so a chip with nowhere to go is spotted.

      Three pins on one stretch of coast, each wanting 46 px of air, do not
      fit in the 92 px between the outer two - so the middle one is pushed up
      into the top neighbour, down into the bottom one, and up again until
      the guard runs out, leaving it exactly on top of whichever it bounced
      off last. Sitting on a neighbour is the worst of the outcomes; sitting
      midway between them is the best available, and it keeps the north-south
      order, because midway between two pins is where geography wanted it.
    */
    const tried: number[] = [];
    for (let guard = 0; guard < 24; guard += 1) {
      const clash = collidingWith(place.id, left, top);
      if (!clash) break;
      const pushDown = anchorTop >= clash.anchor;
      // The push is exactly the clearance the pair needs, so a pin wearing a
      // poster is moved far enough in ONE step. A fixed step shorter than the
      // requirement lands the chip back inside the same clash.
      const step = gapFor(place.id, clash.place.id);
      const away = pushDown ? clash.top + step : clash.top - step;
      // Never let a chip escape the viewport; reverse if it would.
      const wanted = inView(away) ? away : (pushDown ? clash.top - step : clash.top + step);
      if (tried.includes(wanted)) {
        top = (Math.min(...tried) + Math.max(...tried)) / 2;
        break;
      }
      tried.push(wanted);
      top = wanted;
    }

    placed.push({ place, left, top, anchor: anchorTop });
  }

  /*
    PLACEMENT order and PAINT order are two different questions, and answering
    them with one array was a 3D bug.

    Placement runs highest-score-first, so the pin the product most wants read
    never gets nudged off its true spot. Painting must run FAR-TO-NEAR, because
    absolutely-positioned siblings paint in document order and this is a tilted
    scene: whatever is drawn last sits in front.

    Returning the placement order meant a low-scoring pin in the north — far
    away, up the plane — was painted after a high-scoring one in the south, so
    the distant chip occluded the near one. On a flat map that is a z-index
    quibble; on a tilted one the depth cue is the whole illusion, and reversing
    it makes the island read inside-out.
  */
  return placed
    .slice()
    .sort((a, b) => a.top - b.top)
    .map(({ place, left, top }) => ({ place, left, top }));
}

/**
 * Where the drawn island's mist clears, in pixels, through the same
 * projection and tilt as the pins - so a cleared circle sits around the
 * chip that names the place, on the ground plane, foreshortened like it.
 *
 * The radius is `REVEAL_M` on the ground: a beach and a walk either way,
 * the same distance the web map clears. A place the traveller reached that
 * is not on screen (a filter hid it) still clears its ground: they were
 * there.
 */
export interface MistCircle { cx: number; cy: number; rx: number; ry: number }

export function mistCircles(
  explored: readonly { placeId: string }[],
  places: readonly { id: string; lat: number; lng: number }[],
  width: number,
  height: number,
): MistCircle[] {
  const { minLat, maxLat, minLng, maxLng } = SAMUI_BBOX;
  const metresPerDeg = 111_320;
  const latSpanM = (maxLat - minLat) * metresPerDeg;
  const midLat = (minLat + maxLat) / 2;
  const lngSpanM = (maxLng - minLng) * metresPerDeg * Math.cos((midLat * Math.PI) / 180);
  const byId = new Map(places.map((p) => [p.id, p]));
  const out: MistCircle[] = [];
  for (const e of explored) {
    const p = byId.get(e.placeId);
    if (!p) continue;
    const flat = project(p.lat, p.lng);
    const { x, y } = tilt(flat.x, flat.y);
    // How wide this row of the ground plane is drawn, as the tilt draws it.
    const narrow = 1 - TILT.spread * (1 - flat.y);
    const rx = (REVEAL_M / lngSpanM) * (1 - INSET.x * 2) * narrow * width;
    const ry = (REVEAL_M / latSpanM) * (1 - INSET.y * 2) * TILT.squash * height;
    out.push({ cx: x * width, cy: y * height, rx, ry });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Where the traveller is
// ---------------------------------------------------------------------------

/** Inside the island's box, which is the only place the drawn island can put a point. */
export const insideSamui = (p: { lat: number; lng: number }): boolean =>
  p.lat >= SAMUI_BBOX.minLat && p.lat <= SAMUI_BBOX.maxLat
  && p.lng >= SAMUI_BBOX.minLng && p.lng <= SAMUI_BBOX.maxLng;

/**
 * The accuracy halo, as a ring of real coordinates.
 *
 * GEOGRAPHY, NOT PIXELS, and that is the point. The terrain map is pitched
 * sixty degrees, so a circle of pixels drawn on top of it is a circle on the
 * screen and an ellipse on the ground - it would claim the fix is more
 * certain to the north than to the east. A ring of lat/lng goes through the
 * same camera as the coastline and the pins, so it lands on the ground the
 * way the ground actually lies, and it scales with the zoom for free.
 *
 * Small-circle approximation: a degree of latitude is 111,320 m everywhere,
 * a degree of longitude that times the cosine of the latitude. Over the tens
 * of metres a GPS error circle covers, the error in that is millimetres.
 */
export function metreRing(
  centre: { lat: number; lng: number },
  metres: number,
  points = 48,
): [number, number][] {
  const metresPerDeg = 111_320;
  const dLat = metres / metresPerDeg;
  const dLng = dLat / Math.max(0.01, Math.cos((centre.lat * Math.PI) / 180));
  const ring: [number, number][] = [];
  for (let i = 0; i < points; i += 1) {
    const a = (i / points) * Math.PI * 2;
    ring.push([centre.lng + Math.sin(a) * dLng, centre.lat + Math.cos(a) * dLat]);
  }
  // GeoJSON wants the ring closed: the last point is the first point.
  ring.push(ring[0]!);
  return ring;
}

/**
 * How big to draw the halo, in metres.
 *
 * A fix that says it is accurate to three metres is usually being
 * optimistic, and a halo that small is a dot with a rim. The floor is the
 * radius at which the halo still reads as "about here" rather than as a
 * decoration; the ceiling stops a bad indoor fix from covering the island
 * with a claim that is true and useless.
 */
export const HALO_MIN_M = 20;
export const HALO_MAX_M = 250;
export const haloMetres = (accuracyM: number | null): number =>
  Math.min(HALO_MAX_M, Math.max(HALO_MIN_M, accuracyM ?? HALO_MIN_M));

// ---------------------------------------------------------------------------
// Naming the pins
// ---------------------------------------------------------------------------

/**
 * A chip's box on screen, in CSS pixels. The four numbers a DOMRect gives.
 */
export type PinBox = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

/**
 * Slack between two chips before they count as touching.
 *
 * Six pixels, not zero, for two reasons. Chips that merely graze each other
 * read as one smudged label rather than as two places. And the chips BOB:
 * a three-pixel CSS animation runs on every one of them, so a rectangle
 * measured now is up to three pixels from where the same chip sits a second
 * later. Six absorbs both.
 */
export const LABEL_GAP_PX = 6;

/** Do these two boxes, with the slack above, share any ground? */
export function boxesOverlap(a: PinBox, b: PinBox, gap = LABEL_GAP_PX): boolean {
  return a.left - gap < b.right
    && b.left - gap < a.right
    && a.top - gap < b.bottom
    && b.top - gap < a.bottom;
}

/**
 * Which pins have to give up their name.
 *
 * A pin with no name is a number floating over a hillside: it tells you the
 * air is good somewhere without telling you where you would be going. So
 * every pin carries its name now, on a phone too - and this is what keeps
 * that from turning the map into a pile of overlapping words.
 *
 * The rule is greedy and takes the pins in rank order: the first pin keeps
 * its name, and each one after it keeps its name only if the named box
 * clears everything already kept. A pin that cannot fit falls back to the
 * SLIM box - the score alone, which is what the map drew before - and that
 * slim box is what the pins after it have to clear, because the score is
 * still on the screen taking up room.
 *
 * Two consequences worth saying out loud. A crowded pair is resolved in
 * favour of the better score, so the place worth walking to is the one that
 * gets named. And nothing is ever hidden outright: the losing pin keeps its
 * number, its tap target and its screen-reader label, and gets its name back
 * as soon as you zoom in far enough to separate them.
 */
/**
 * How many building names a campus map is asked to show.
 *
 * `main` is the map deciding: every name that fits, and no name that does
 * not. `all` is somebody who would rather read an overlapping map than hunt
 * for a building, and `none` is somebody looking at the shape of the place
 * rather than its directory - both are answers the map cannot pick for them.
 */
export type LabelDensity = 'main' | 'all' | 'none';

/**
 * Which light the campus map is drawn in.
 *
 * `auto` is the island clock, which is what the map has always done and
 * stays the default: somebody opening it at nine in the evening should see
 * the campus they are standing on, not a noon postcard of it.
 *
 * The other three are for the times the map is not being stood in - a
 * screenshot for a report, a slide, a photograph of a building somebody is
 * trying to match - where the real hour is nobody's answer.
 */
export type MapLight = 'auto' | 'day' | 'evening' | 'night';

/**
 * The hour to light the map for, given a choice and the clock.
 *
 * Hours rather than palettes: the map already turns an hour into a palette
 * (`paletteFor`) and already knows how to restyle itself when the hour moves
 * on its own, so a choice that is an hour needs no new path through the map
 * at all - it joins the one the clock uses.
 */
export function hourForLight(light: MapLight, clock: number): number {
  if (light === 'day') return 12;
  if (light === 'evening') return 18;
  if (light === 'night') return 22;
  return clock;
}

/**
 * Which names a density setting hides, given what collided.
 *
 * Separate from `tightPins` because the two answer different questions: that
 * one is geometry and this one is a preference, and folding the preference
 * into the geometry would mean measuring rectangles nobody is going to look
 * at. `all` and `none` need no measurement at all.
 */
export function hiddenNames(
  density: LabelDensity,
  ids: readonly string[],
  tight: ReadonlySet<string>,
): ReadonlySet<string> {
  if (density === 'all') return new Set();
  if (density === 'none') return new Set(ids);
  return tight;
}

export function tightPins(
  pins: readonly { readonly id: string; readonly rank: number; readonly named: PinBox; readonly slim: PinBox }[],
): Set<string> {
  // Sorted by rank, then by id so a tie resolves the same way on every frame
  // rather than flickering between two equally good places.
  const order = [...pins].sort((a, b) => (b.rank - a.rank) || a.id.localeCompare(b.id));
  const kept: PinBox[] = [];
  const tight = new Set<string>();
  for (const pin of order) {
    const fits = !kept.some((box) => boxesOverlap(box, pin.named));
    if (fits) kept.push(pin.named);
    else {
      tight.add(pin.id);
      kept.push(pin.slim);
    }
  }
  return tight;
}

/**
 * The furthest a chip may slide to stay on the map.
 *
 * A place near the edge of the frame has its chip centred on its point, so
 * half a chip hangs over the edge and the name is cut in half. Sliding the
 * chip back costs a few pixels of accuracy and buys a readable name; the
 * STEM does not move, so the pin still points at the true position and the
 * offset is visible rather than hidden.
 *
 * Capped, because past a certain point the honest thing is a cut-off label:
 * a chip dragged thirty pixels to stay on screen is a label for a place
 * that is no longer really in the picture.
 */
export const EDGE_NUDGE_MAX_PX = 28;

/**
 * How far to slide a chip, in pixels, so it sits inside the frame.
 * Positive is right. Zero when it already fits, or when no allowed slide
 * would be enough.
 */
export function edgeNudge(
  chip: { readonly left: number; readonly right: number },
  frame: { readonly left: number; readonly right: number },
  max = EDGE_NUDGE_MAX_PX,
): number {
  const wanted = chip.left < frame.left
    ? frame.left - chip.left
    : chip.right > frame.right
      ? frame.right - chip.right
      : 0;
  return Math.abs(wanted) <= max ? Math.round(wanted) : 0;
}

/**
 * The same slide, upright: how far DOWN to push a pin that has climbed off
 * the top of the frame.
 *
 * Only the top edge. A pin is anchored at its point, which sits at the
 * bottom of the mark, so the bottom edge cuts the ground under a pin rather
 * than the pin itself - and a pin whose point is off the bottom is a place
 * behind the camera, which should be off the screen.
 *
 * This became necessary the moment a pin could wear a photograph: a 46-pixel
 * bubble beside a 25-pixel chip makes the whole mark twice as tall, and the
 * first pin it happened to was at the top of the campus view, 21 pixels
 * above the map.
 */
export function edgeNudgeTop(
  box: { readonly top: number; readonly bottom: number },
  frame: { readonly top: number },
  max = EDGE_NUDGE_MAX_PX,
): number {
  const wanted = box.top < frame.top ? frame.top - box.top : 0;
  return wanted <= max ? Math.round(wanted) : 0;
}

// ---------------------------------------------------------------------------
// Every service gets a pin
// ---------------------------------------------------------------------------

/**
 * How far from the area's centre an unpinned service is drawn, in metres.
 *
 * Far enough that a handful of them do not sit on one another's tails, near
 * enough that the ring reads as "in this area" and not as one more address.
 */
export const UNPINNED_RING_M = 160;

/**
 * What an approximate pin says about itself, in every language the app
 * speaks. One sentence for all four maps, so the claim cannot drift between
 * them: the business gave no location, and this is the area, not the door.
 */
export const UNPINNED_NOTE = {
  en: 'Location not given by the business. Shown in this area, not at its door.',
  th: 'ร้านยังไม่ได้ระบุตำแหน่ง หมุดนี้แสดงพื้นที่ ไม่ใช่ที่ตั้งจริง',
  zh: '商家未提供位置。此标记只表示所在区域，并非实际地址。',
} as const;

/** Where a service sits on the map, and whether that is its real spot. */
export interface ServicePoint {
  lat: number;
  lng: number;
  /**
   * True when the business gave no usable coordinates and the pin stands on
   * the area's ring instead. The renderers draw these dashed and say so in
   * their accessibility label: the pin promises "this service is here, in
   * this area", never "this is its door".
   */
  approximate: boolean;
}

/**
 * Coordinates a pin can honestly stand on.
 *
 * Missing, non-finite and Null Island (0, 0 - what an empty form posts as
 * two zeros) are not a place. Neither is a point outside the area the
 * service is listed under: a shop in Koh Sichang's list with a Bangkok
 * coordinate is a typo, and drawing it there would put its pin off the edge
 * of the very map that lists it.
 */
const usable = (lat: number | null, lng: number | null, bbox?: Bbox): lat is number => {
  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat === 0 && lng === 0) return false;
  if (!bbox) return true;
  // A small margin, so a beach bar on the waterline is not pushed off its beach.
  const padLat = (bbox.maxLat - bbox.minLat) * 0.05;
  const padLng = (bbox.maxLng - bbox.minLng) * 0.05;
  return lat >= bbox.minLat - padLat && lat <= bbox.maxLat + padLat
    && lng >= bbox.minLng - padLng && lng <= bbox.maxLng + padLng;
};

/**
 * A map point for EVERY service, never fewer.
 *
 * The maps used to `continue` past a service with no coordinates, so a tour
 * guide who had not dropped a pin simply did not exist on the map while
 * appearing in the list under it. Now every one comes back: the ones with a
 * real spot at that spot, and the rest spread evenly around the area's
 * centre on `UNPINNED_RING_M`, starting due north, flagged `approximate`.
 *
 * Order and length are preserved, and each point carries the untouched
 * record as `source`: a tap must hand over the business as it is, never the
 * ring copy, or something downstream could route a traveller to a point the
 * business never gave. Pure, so the tests can hold it to "one point each".
 */
export function servicePoints<T extends { lat: number | null; lng: number | null }>(
  shops: readonly T[],
  center: { lat: number; lng: number },
  bbox?: Bbox,
): (Omit<T, 'lat' | 'lng'> & ServicePoint & { source: T })[] {
  const unpinned = shops.filter((s) => !usable(s.lat, s.lng, bbox)).length;
  const degLat = UNPINNED_RING_M / 111_320;
  const degLng = UNPINNED_RING_M / (111_320 * Math.cos((center.lat * Math.PI) / 180));
  let k = 0;
  return shops.map((shop) => {
    if (usable(shop.lat, shop.lng, bbox)) {
      return { ...shop, lat: shop.lat as number, lng: shop.lng as number, approximate: false, source: shop };
    }
    const angle = (2 * Math.PI * k) / Math.max(1, unpinned);
    k += 1;
    return {
      ...shop,
      lat: center.lat + degLat * Math.cos(angle),
      lng: center.lng + degLng * Math.sin(angle),
      approximate: true,
      source: shop,
    };
  });
}

/**
 * A tour guide is a PERSON, not a place, and has no pin.
 *
 * A guide meets you at the pier one morning and on the hill the next; a pin
 * would claim a door that does not exist, and an approximate one on the
 * area's ring would still read as "the guide is here". So guides stay in the
 * service list and the guide directory, and off every map. Checked on both
 * fields because rows written before `serviceType` existed only carry the
 * category.
 */
export const isGuide = (s: { serviceType?: string; category?: string }): boolean =>
  s.serviceType === 'guide' || s.category === 'ไกด์นำเที่ยว';

/** The services a map draws: everything with a door, never a guide. */
export const mappable = <T extends { serviceType?: string; category?: string }>(shops: readonly T[]): T[] =>
  shops.filter((s) => !isGuide(s));
