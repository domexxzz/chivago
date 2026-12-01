/**
 * The map's furniture, shared by both implementations.
 *
 * The native map draws a tilted SVG island; the web map draws real terrain
 * through MapLibre. What sits ON either of them — the score chips, the layer
 * filter, the ranked feed, the island average — is the same product in both,
 * so it lives here rather than being written twice and drifting.
 */

import React from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { isHighScore, nearestFirst, strings, wayThere, type BuildingKind, type CampusSide, type ExploredPlace, type ScoredPlace } from '@chivago/core';
import { color, gutter, layout, onFill, radius, shadow } from '../theme/index.ts';
import { API_BASE } from '../api/client.ts';
import { TALE_H, TALE_W, type LabelDensity, type MapLight } from './map-geometry.ts';
import { Body, Heading, Label } from './Type.tsx';
import { t } from '../i18n/locale.ts';
import { ChivarIcon, placeIconName } from './ChivarIcon.tsx';
import { PlaceMapMarker } from './place-map-marker.tsx';

/**
 * A map pin chip.
 * Score >= 85 inverts to an accent fill; everything else is bg with an ink
 * border. The threshold lives in @chivago/core so the map, the feed bar and the
 * place header can never disagree.
 */
export function PinChip({
  place, onPress, storied = false, tale = null, onOpenStory,
}: {
  place: ScoredPlace;
  onPress: () => void;
  storied?: boolean;
  /**
   * The newest story's poster at this place, as a path on the API. When one
   * is here the pin WEARS the photograph instead of only hinting at it.
   */
  tale?: string | null;
  onOpenStory?: () => void;
}) {
  const showTale = tale !== null && onOpenStory !== undefined;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${t(place.name)}, ${t(strings.place.healthyScore)} ${place.healthyScore}`}
      style={{ alignItems: 'center' }}
    >
      {/*
        Top-aligned, not centred.

        Centred looked right and was not: the row's other child is the chip
        AND its 16 px stem, so centring hung the bubble eight pixels below
        the chip - far enough for its lower edge to cross into the top of the
        chip below it, measured in a browser. Aligned to the top edge it
        matches the chip it belongs to, which is what the eye reads anyway.
      */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: TALE_GAP }}>
        {showTale ? <TaleBubble place={place} poster={tale} onPress={onOpenStory} /> : null}

        {/*
          The stem belongs to the CHIP, not to chip-plus-poster.

          The bubble hangs off the left in the same row, so a stem centred
          under the whole row would sit about twenty pixels east of the point
          it claims to mark - which on a map of one island is a different
          beach. This column holds the chip and its stem alone; the caller
          shifts the pin left by TALE_W to make room for the bubble.
        */}
        <View style={storied ? { borderRadius: 24, shadowColor: color.gold, shadowOpacity: 0.9, shadowRadius: 5 } : undefined}>
          <PlaceMapMarker place={place} />
        </View>
      </View>
    </Pressable>
  );
}

/**
 * The poster's diameter and the gap to the chip; together they are TALE_W,
 * and the diameter is TALE_H. Sized in map-geometry.ts, where the reason
 * lives: on a 344 px island with five places on one coast, a bigger bubble
 * is a better photograph and a worse map.
 */
const TALE_SIZE = TALE_H;
const TALE_GAP = TALE_W - TALE_H;

/**
 * The photograph somebody took here, on the pin.
 *
 * A gold ring said a place HAD a story and never showed one, which on a map
 * is most of the point. Its own press, because it opens something else: the
 * chip goes to the place, the bubble goes to the clip.
 */
function TaleBubble({
  place, poster, onPress,
}: { place: ScoredPlace; poster: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${t(strings.place.stories)}: ${t(place.name)}`}
      style={[
        shadow.sm,
        {
          width: TALE_SIZE, height: TALE_SIZE, borderRadius: TALE_SIZE / 2,
          borderWidth: 2, borderColor: color.gold, padding: 1.5,
          backgroundColor: color.bg,
        },
      ]}
    >
      <Image
        source={{ uri: `${API_BASE}${poster}` }}
        resizeMode="cover"
        style={{
          width: '100%', height: '100%', borderRadius: TALE_SIZE / 2,
          backgroundColor: color.neutral200,
        }}
      />
    </Pressable>
  );
}

export type MapMode = 'map' | 'feed';

/**
 * A scrolling row of chips on the map, with its heading.
 *
 * One component for every row of this panel. Three of them had grown into
 * three copies of the same forty lines, differing only in what they were
 * choosing between, which is how rows of one control start looking subtly
 * different from each other.
 *
 * SCROLLING, including the rows short enough not to need it. A row that
 * cannot scroll cannot shrink either, so one long row - four lights, or a
 * campus with ten kinds of building on it - pushed the whole panel wider
 * than the map and the map clipped it at both edges, taking the headings
 * off the left and the last chip off the right.
 */
function MapChips({ title, items }: {
  title: string;
  items: readonly { key: string; label: string; on: boolean; press: () => void }[];
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Label size={9} tracking={0.12} colour={color.neutral600} style={{ minWidth: 52, flexShrink: 0 }}>{title}</Label>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 1 }}
        contentContainerStyle={{ gap: 4 }}
      >
        {items.map((item) => (
          <Pressable
            key={item.key}
            onPress={item.press}
            accessibilityRole="button"
            accessibilityState={{ selected: item.on }}
            style={{
              minHeight: 28, paddingHorizontal: 10, justifyContent: 'center',
              borderRadius: radius.sm, backgroundColor: item.on ? color.text : 'transparent',
            }}
          >
            <Label size={11} tracking={0.04} colour={item.on ? onFill.text : color.neutral700}>
              {item.label}
            </Label>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/**
 * What the campus map draws, and how it is lit.
 *
 * ONE PANEL, TOP CENTRE, and not three floating controls: top centre is the
 * one part of this map nothing else stands in - the zoom and compass are
 * top-right, the attribution bottom-left, the island average bottom-right,
 * the back arrow top-left - and it is the only free corner, so the furniture
 * that wants a free corner shares it rather than each finding its own.
 *
 * It is offered only where there are buildings to draw and a map that can be
 * moved: the small inline map shows a campus at a glance, and three rows of
 * controls over it would leave nothing to look at.
 */
export function CampusMapControls({
  density, onDensity, light, onLight, kinds, shown, onKinds, sides, side, onSide, hint,
}: {
  density: LabelDensity;
  onDensity: (next: LabelDensity) => void;
  light: MapLight;
  onLight: (next: MapLight) => void;
  /** Every kind standing on this campus, in the directory's own order. */
  kinds: readonly BuildingKind[];
  /** The kinds being drawn, or null for all of them. */
  shown: ReadonlySet<BuildingKind> | null;
  onKinds: (next: ReadonlySet<BuildingKind> | null) => void;
  /** Every side of this campus something stands on, in reading order. */
  sides: readonly CampusSide[];
  /** The side being drawn, or null for the whole campus. */
  side: CampusSide | null;
  onSide: (next: CampusSide | null) => void;
  /** Whether to say how the map works, which stops once somebody has used it. */
  hint: boolean;
}) {
  const only = (kind: BuildingKind) => {
    /*
      The first chip pressed means THAT ONE, not everything-except-that-one.

      The row is headed "show", and somebody pressing "faculty" on it is
      asking to see the faculties. Starting from every kind and removing the
      pressed one read as a layer checkbox, which is a different control
      wearing the same clothes: the campus kept all its car parks and lost
      the buildings that were asked for.

      After that it adds and removes, so two kinds can be held at once.
      Removing the last one, or holding every one, is the same question as
      asking for all of them, and an empty map is a bad way to answer it.
    */
    if (shown === null) {
      onKinds(new Set([kind]));
      return;
    }
    const next = new Set(shown);
    if (next.has(kind)) next.delete(kind);
    else next.add(kind);
    onKinds(next.size === 0 || next.size === kinds.length ? null : next);
  };
  return (
    <View style={{ position: 'absolute', top: 12, left: 12, right: 12, alignItems: 'center', gap: 6 }}>
      {/*
        Bounded by the map rather than by a width picked in advance: the
        wrapper is pinned to both edges, so `100%` means this map, whatever
        size it is, and the card inside stops at a comfortable reading width
        on anything wider. The first version named a number and the number
        was wrong on the first screen it met.
      */}
      <View
        style={[
          shadow.card,
          {
            gap: 4, paddingVertical: 6, paddingHorizontal: 8, width: '100%', maxWidth: 460,
            borderRadius: radius.lg, backgroundColor: color.bg,
            borderWidth: layout.ruleHair, borderColor: color.neutral300,
          },
        ]}
      >
        <MapChips
          title={t(strings.buildings.labels.title)}
          items={(['main', 'all', 'none'] as const).map((key) => ({
            key,
            label: t(strings.buildings.labels[key]),
            on: density === key,
            press: () => onDensity(key),
          }))}
        />
        <MapChips
          title={t(strings.buildings.light.title)}
          items={(['auto', 'day', 'evening', 'night'] as const).map((key) => ({
            key,
            label: t(strings.buildings.light[key]),
            on: light === key,
            press: () => onLight(key),
          }))}
        />
        {kinds.length > 1 ? (
          <MapChips
            title={t(strings.buildings.filter.title)}
            items={[
              { key: 'all', label: t(strings.buildings.filter.all), on: shown === null, press: () => onKinds(null) },
              ...kinds.map((kind) => ({
                key: kind,
                label: t(strings.buildings.kind[kind]),
                on: shown !== null && shown.has(kind),
                press: () => only(kind),
              })),
            ]}
          />
        ) : null}
        {sides.length > 1 ? (
          <MapChips
            title={t(strings.buildings.side.title)}
            items={[
              { key: 'all', label: t(strings.buildings.side.all), on: side === null, press: () => onSide(null) },
              ...sides.map((one) => ({
                key: one,
                label: t(strings.buildings.side[one]),
                // One side at a time, unlike the kinds: a building is in one
                // part of the campus, and somebody asking for the north side
                // is asking to walk there rather than to assemble a set.
                on: side === one,
                press: () => onSide(side === one ? null : one),
              })),
            ]}
          />
        ) : null}
      </View>
      {hint ? (
        <View
          style={[
            shadow.sm,
            {
              paddingVertical: 4, paddingHorizontal: 10,
              borderRadius: radius.sm, backgroundColor: color.bg,
              borderWidth: layout.ruleHair, borderColor: color.neutral300,
            },
          ]}
        >
          <Label size={10} tracking={0.04} colour={color.neutral700}>{t(strings.buildings.hint)}</Label>
        </View>
      ) : null}
    </View>
  );
}

/** How many of the places on screen this traveller has been to. */
export const exploredCount = (places: readonly { id: string }[], explored: readonly ExploredPlace[]): number => {
  const been = new Set(explored.map((e) => e.placeId));
  return places.filter((p) => been.has(p.id)).length;
};

export function MapLegend({ places, explored = [] }: { places: ScoredPlace[]; explored?: ExploredPlace[] }) {
  if (places.length === 0) return null;
  const avg = Math.round(places.reduce((a, p) => a + p.healthyScore, 0) / places.length);
  const reached = exploredCount(places, explored);
  return (
    <View
      /*
        Named for the terrain map's declutter, which treats this panel as
        ground already taken and steps its quest marks around it rather than
        behind it - see `spreadTheMarks`. The class names react-native-web
        generates are hashes, so `nativeID` - which reaches the DOM as a
        plain `id` - is the one thing here a selector can hold on to.
      */
      nativeID="cg-legend"
      style={{
        position: 'absolute',
        // Bottom-RIGHT: the island's southern tip and the Thong Krut pin both
        // sit bottom-left, and the design's original placement collided with
        // them once the pins carried real coordinates.
        right: 12,
        bottom: 12,
        borderWidth: layout.ruleHair,
        borderColor: color.neutral300,
        backgroundColor: color.bg,
        paddingVertical: 8,
        paddingHorizontal: 10,
        borderRadius: radius.sm,
      }}
    >
      <Label size={9} tracking={0.12}>{t(strings.map.legend(avg))}</Label>
      <View style={{ width: 64, height: 6, backgroundColor: color.neutral300, marginTop: 6 }}>
        {/* Green only when the average has earned it - see ImpactScreen. */}
        <View style={{ width: `${avg}%`, height: '100%', backgroundColor: isHighScore(avg) ? color.accent : color.neutral600 }} />
      </View>
      {/*
        The chart's own count: places reached, of the places shown. Zero is
        printed, not hidden - an unexplored island is the truthful start.
      */}
      <Label size={9} tracking={0.12} colour={color.neutral700} style={{ marginTop: 6 }}>
        {t(strings.map.explored(reached, places.length))}
      </Label>
    </View>
  );
}

/**
 * The layer chips. Each place carries exactly one layer key, so the filter is a
 * straight predicate rather than a set intersection.
 *
 * The KEY is state and stays English; what the chip says is the layer's name in
 * the reader's language. They used to be the same string, so a Thai reader got
 * a row of English on the first screen they see.
 */
/** A layer's name in the reader's language, or its key if it is not a known layer. */
const layerName = (key: string): string => {
  const named = (strings.map.layers as Record<string, { en: string; th: string } | undefined>)[key];
  return named ? t(named) : key;
};

export function LayerChips({
  layers, onToggle,
}: {
  layers: Record<string, boolean>;
  onToggle: (key: string) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 6, paddingHorizontal: 14, paddingVertical: 10 }}
      style={{ borderBottomWidth: 1, borderBottomColor: color.neutral300 }}
    >
      {Object.entries(layers).map(([key, on]) => (
        <Pressable
          key={key}
          onPress={() => onToggle(key)}
          accessibilityRole="switch"
          accessibilityState={{ checked: on }}
          accessibilityLabel={`${layerName(key)} layer`}
          style={{
            // 44 is not decoration. At paddingVertical 6 these came out 28px
            // tall - a third under the iOS floor - and they are the primary
            // control on the first screen, pressed one-handed on a boat, on a
            // scooter, with wet hands. minHeight rather than more padding, so
            // the target is guaranteed whatever the font metrics do.
            minHeight: 44,
            justifyContent: 'center',
            paddingVertical: 6,
            // 10, not 14: at 14 the five chips came to 396px and QUEST was cut
            // off at the edge of a 390px phone, which reads as broken rather
            // than scrollable. At 10 they fit with room on a 375px one.
            paddingHorizontal: 12,
            borderWidth: 1.5,
            borderRadius: 22,
            // A layer switch is a map control, not a measurement.
            borderColor: on ? color.brand : '#CBE7F0',
            backgroundColor: on ? color.brand : color.surface,
          }}
        >
          <Label size={11} tracking={0.06} colour={on ? onFill.brand : color.neutral700}>{layerName(key)}</Label>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/**
 * Variant C - the ranked feed.
 * Kept as a peer of the map, not a degraded mode: on a low-end phone or with
 * reduce-motion on, this is the better experience, and it is what assistive
 * technology reads either way.
 */
export function PlaceFeedRow({
  place, onPress,
}: { place: ScoredPlace; onPress: () => void }) {
  const high = isHighScore(place.healthyScore);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${t(place.name)}, ${t(strings.place.healthyScore)} ${place.healthyScore}. ${place.meta}`}
      style={[
        shadow.card,
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          marginHorizontal: 18,
          marginTop: 10,
          paddingVertical: 14,
          paddingHorizontal: 16,
          backgroundColor: color.surface,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: '#DCEFF5',
        },
      ]}
    >
      <ChivarIcon name={placeIconName(place)} size={42} />
      <View style={{ width: 38 }}>
        <Heading size={24} colour={color.accent700}>{place.healthyScore}</Heading>
      </View>
      <View style={{ flex: 1 }}>
        <Heading size={15}>{t(place.name)}</Heading>
        <Label size={11} tracking={0} style={{ textTransform: 'none', marginTop: 2 }}>{place.meta}</Label>
        <View style={{ height: 5, borderRadius: 3, backgroundColor: color.neutral200, marginTop: 8, overflow: 'hidden' }}>
          <View
            style={{
              width: `${place.healthyScore}%`,
              height: '100%',
              borderRadius: 3,
              backgroundColor: high ? color.accent : color.brand,
            }}
          />
        </View>
      </View>
    </Pressable>
  );
}

/**
 * Which way, and how far — the question the drawn map cannot answer.
 *
 * WHAT WAS WRONG. On a phone the map is a traced outline with a score on
 * each pin, and on Samui nothing under it at all. The biggest number on the
 * screen, the one the eye lands on first, is the Healthy Score: a judgement
 * about a place's air and quiet, and the one fact a traveller who does not
 * know where they are has no use for. Somebody lost read "81" and learned
 * nothing about getting anywhere. The island shape is traced coastline with
 * no roads, no scale and no north, so it could not help them either.
 *
 * The app already knew all of this. `wayThere` returns the distance, the
 * compass point and the walk in minutes, and `nearestFirst` orders by it -
 * both pure, both in core, both already translated. They were only ever
 * read on the PLACE screen, which is one tap PAST the screen where somebody
 * is asking "where am I and what is near me".
 *
 * NEAREST FIRST, because that is the order the question is asked in. The
 * score stays on the right, quieter: it is still why this app exists, and
 * it is no longer the only thing a map can tell you.
 *
 * NO PERMISSION DIALOG. With no position this says what is missing and
 * stops. `state/here.ts` is explicit that a check-in is what asks for
 * location, because an app that raises the dialog for a convenience teaches
 * people to tap Deny by reflex and then loses the request that mattered.
 */
export function NearYou({
  places, here, onSelect, limit = 4,
}: {
  places: ScoredPlace[];
  here: { lat: number; lng: number } | null;
  onSelect: (place: ScoredPlace) => void;
  /** Four fills a thumb's reach without turning the map into a list. */
  limit?: number;
}) {
  if (places.length === 0) return null;
  const near = nearestFirst(places, here).slice(0, limit);
  return (
    <View style={{ paddingHorizontal: gutter, paddingTop: 14 }}>
      <Label size={10} tracking={0.14} colour={color.brand}>
        {here
          ? t({ en: 'Nearest to you', th: 'ใกล้คุณที่สุด', zh: '离你最近' })
          : t({ en: 'Places in this area', th: 'สถานที่ในพื้นที่นี้', zh: '该区域的地点' })}
      </Label>

      {/* Said once, above the rows, rather than as a blank beside each one. */}
      {here ? null : (
        <Body size={13} colour={color.neutral700} style={{ marginTop: 4 }}>
          {t(strings.place.distanceUnknown)}
        </Body>
      )}

      {near.map((place) => {
        const way = here ? wayThere(here, place) : null;
        /*
          The walk is quoted only when walking is a real choice - the same
          rule `GettingThere` follows, and for the same reason: "about 105
          min on foot" beside eight kilometres is not information anybody
          can act on, on this island in this heat.
        */
        const line = way
          ? way.arrived
            ? t(strings.place.arrived)
            : `${t(strings.place.away(t(way.distance), t(way.direction)))}`
              + (way.walkable ? ` · ${t(strings.place.onFoot(way.minutesOnFoot))}` : '')
          : null;
        return (
          <Pressable
            key={place.id}
            onPress={() => onSelect(place)}
            accessibilityRole="button"
            accessibilityLabel={line ? `${t(place.name)}. ${line}` : t(place.name)}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44,
              paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.neutral300,
            }}
          >
            <View style={{ flex: 1 }}>
              <Heading size={15}>{t(place.name)}</Heading>
              {line ? <Body size={13} colour={color.neutral700}>{line}</Body> : null}
            </View>
            <Label
              size={11}
              tracking={0}
              colour={isHighScore(place.healthyScore) ? color.accent700 : color.neutral600}
              style={{ textTransform: 'none' }}
            >
              {String(place.healthyScore)}
            </Label>
          </Pressable>
        );
      })}
    </View>
  );
}
