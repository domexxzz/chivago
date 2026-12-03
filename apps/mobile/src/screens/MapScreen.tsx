/**
 * Smart Map - the hero screen.
 *
 * Healthy Score pins over Koh Samui, the layer filter, and the quests-near-you
 * card. Scores arrive already computed and personalised from the API; the
 * client never calculates one, so the number here and the number in the ESG
 * report come from the same code path.
 */

import React from 'react';
import { Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Expand } from 'lucide-react-native';
import {
  strings,
  type Balances, type ExploredPlace, type Quest, type QuestProgress, type RouteMode, type ScoredPlace,
} from '@chivago/core';
import { api } from '../api/client.ts';
import { SHOP_CATEGORIES, shopOpenNow, type Shop } from '../api/shops.ts';
import { areaOfPlace, buildingById, buildingsIn, fairById, fairLots, fairsIn, inArea, type DropOffPoint } from '@chivago/core';
import { useArea } from '../state/area.ts';
import { useHere } from '../state/here.ts';
import { useOnline } from '../state/online.ts';
import { useRoute } from '../state/route.ts';
import { WayBanner } from '../components/WayBanner.tsx';
import { FairBanner } from '../components/FairBanner.tsx';
import { DropOffLayer } from '../components/DropOffLayer.tsx';
import { dropOffForPin, dropOffPins, dropOffPointsIn } from '../components/drop-off-pins.ts';
import { useAsync, type LayerKey } from '../state/store.tsx';
import { color, gutter } from '../theme/index.ts';
import { Body } from '../components/Type.tsx';
import { SamuiMap, drawsFairLots, type MapMode } from '../components/SamuiMap.tsx';
import { NearYou } from '../components/map-parts.tsx';
import type { MapHandle } from '../components/WebTerrainMap.tsx';
import { StoryViewer } from '../components/Stories.tsx';
import { ErrorState, LoadingState } from '../components/States.tsx';
import { t } from '../i18n/locale.ts';
import { IslandDiorama } from '../components/IslandDiorama.tsx';
import type { CoastalDriftPoint } from '../components/coastal-drift.ts';
import { cachedPlaces, cachedShops, placesWithFallback, shopsWithFallback } from '../offline/public-cache.ts';
import { MapHeader } from './map/header.tsx';
import { CoastalDriftSelectionCard, MapSelectionCard } from './map/selection-cards.tsx';
import { QuestsNearYou } from './map/quests-near-you.tsx';
import { OfflineBanner, useCachePanel } from './map/offline-banner.tsx';
import { MapFilters } from './map/filters.tsx';
import { ViewChoice, type MapChoice } from './map/view-choice.tsx';
import { DriftPanel } from './map/drift-panel.tsx';
import { useDrift } from './map/use-drift.ts';
import { useStories } from './map/use-stories.ts';
import { MapFeed } from './map/feed.tsx';
import { PlanningDoors } from './map/planning-doors.tsx';
import { ExpandedMap } from './map/expanded-map.tsx';
import { MomentBar, useMoment } from './map/moment-bar.tsx';
import { RecommendedPlaces } from './map/recommended.tsx';

// Stable empties, so the map's marker effect is not re-run by a fresh `[]`
// on every render while the quests are still loading.
const NO_QUESTS: Quest[] = [];
const NO_PROGRESS: Record<string, QuestProgress> = {};
const NO_EXPLORED: ExploredPlace[] = [];
export function MapScreen({
  layers, onToggleLayer, onPlanDay, onOpenPlace, onOpenQuest, onSeeAllQuests, balances,
  onAskConcierge, onOpenStays, onOpenShop, onNavigateShop, onNavigateDropOff, onToast,
  onOpenWallet, onOpenProfile, wayTo = null, onClearWay, onNavigate, recommendedPlaces = [], onClearRecommendations, fairFocus = null, onClearFair, onOpenFair, onBackToFair,
  buildingFocus = null, onOpenBuildings, onClearBuilding,
}: {
  layers: Record<LayerKey, boolean>;
  onToggleLayer: (key: LayerKey) => void;
  onPlanDay: () => void;
  onOpenPlace: (id: string) => void;
  onOpenShop?: (id: string) => void;
  /** Opens turn-by-turn for a business pin that carries a verified coordinate. */
  onNavigateShop?: (shop: Shop) => void;
  /** Turn-by-turn to a drop-off point. Absent where the app cannot route. */
  onNavigateDropOff?: (point: DropOffPoint) => void;
  onOpenQuest: (id: string) => void;
  onSeeAllQuests: () => void;
  onAskConcierge: () => void;
  /** Stays & tours: asking a local operator (docs/61). */
  onOpenStays?: () => void;
  /** Said out loud when a clip is posted from the bar, or refused. */
  onToast: (msg: string) => void;
  balances: Balances;
  onOpenWallet: () => void;
  onOpenProfile?: () => void;
  /**
   * The place the traveller asked to be shown the way to, chosen on the
   * place screen. Null is the ordinary map, with no route on it.
   */
  wayTo?: ScoredPlace | null;
  onClearWay?: () => void;
  /** Opens turn-by-turn for the place the way banner is about. */
  onNavigate?: (place: ScoredPlace) => void;
  /** All real ChivaGo records returned by the concierge for this result set. */
  recommendedPlaces?: ScoredPlace[];
  onClearRecommendations?: () => void;
  /** A fair lot chosen on the fair screen (docs/66): the map flies to it and marks it among the others. */
  fairFocus?: { fairId: string; code: string } | null;
  onClearFair?: () => void;
  /** The fair's directory, offered on the map of an area that has a fair on. */
  onOpenFair?: () => void;
  /** Back from the lot to the list it was found in, as it was left. */
  onBackToFair?: () => void;
  /** A building chosen on the directory screen: the map flies to it and names it. */
  buildingFocus?: { id: string } | null;
  /** The campus directory, offered on the map of a campus that has buildings mapped. */
  onOpenBuildings?: () => void;
  /** Let go of that building: the big map has been closed, and the ask is spent. */
  onClearBuilding?: () => void;
}) {
  const area = useArea();
  const [offlineStamp, setOfflineStamp] = React.useState<string | null>(null);
  const [shopOfflineStamp, setShopOfflineStamp] = React.useState<string | null>(null);
  /*
    Two reasons to draw the island instead of the terrain, and they catch
    different failures.

    `offlineStamp` means the places request fell back to a snapshot - the API
    is unreachable. It cannot catch being offline with NOTHING cached (no
    snapshot, so no stamp, so MapLibre mounts and fails on every tile), nor
    signal lost after the map is already up (places are fetched once per
    area, so nothing re-runs). `useOnline` is an event and catches both.

    It can only force the drawn map, never keep the terrain one: see
    `state/online.ts` on why `navigator.onLine` is trusted in one direction.
  */
  const online = useOnline();
  /*
    OFFLINE NO LONGER MEANS "DRAW THE ISLAND INSTEAD".

    `offlineMap` was invented when the phone had no real map and the browser
    had no cached tiles, so losing the network meant falling back to the SVG
    decagon - a shape with no roads, no scale and no north, which is the
    least useful thing to hand somebody who cannot see where they are.

    Both halves of that have changed. The phone runs MapLibre in a WebView
    with its own tile cache, and the browser keeps its tiles in the HTTP
    cache it already had. So offline is now when the real map is worth MORE,
    not less, and neither platform is pushed off it. Each falls back on its
    own terms if the map genuinely cannot start: the WebView to the drawing,
    the browser to the message it has always shown.

    The flag is kept, because it is still what the BANNER reads to say the
    data came from a snapshot. It no longer decides which map is drawn.
  */
  const offlineMap = offlineStamp !== null || !online;
  const places = useAsync(() => placesWithFallback(area.key, async () => {
    const result = await api.places();
    setOfflineStamp(result.ok ? null : (await cachedPlaces(area.key))?.downloadedAt ?? null);
    return result;
  }), [area.key]);
  const quests = useAsync(() => api.quests('today'), []);
  // Where they have been. A failure here is a map with its mist down
  // everywhere, which is the truthful default, so it is not surfaced.
  const explored = useAsync(() => api.explored(), []);
  const [mode, setMode] = React.useState<MapMode>('map');
  const [expandedMap, setExpandedMap] = React.useState(false);
  /*
    CLOSING THE BIG MAP IS ONE FUNCTION, not eight calls.

    Closing it also lets go of the building the directory asked for, and the
    two have to happen together: a focus left behind opens this map full
    screen again the next time somebody walks back onto the Map tab, for a
    building they asked about once, minutes ago.

    Eight places close this map. Written as a pair at each of them, one of
    the eight gets forgotten - which is exactly how the buildings reached the
    expanded map and not the inline one.
  */
  const closeExpandedMap = React.useCallback(() => {
    setExpandedMap(false);
    onClearBuilding?.();
  }, [onClearBuilding]);
  /*
    The island, drawn rather than tiled. Only Ko Sichang has an asset built
    for it (docs/76).

    IT IS THE DEFAULT THERE NOW. It was opt-in at first, behind a chip, on
    the reasoning that the vector map is the one that navigates. What came
    back was "the Ko Sichang map is still the old one" - which is what a
    chip nobody presses amounts to. The island now carries what it owed a
    person on the ground (position, north, scale, the route), so it can be
    what opens; the vector map is one tap away and keeps everything it had.

    The state is three-valued on purpose: not-chosen, map, island. That is
    what lets the default differ by area while an explicit choice still
    wins, and it resets with the area - a choice about Ko Sichang says
    nothing about Samui.
  */
  const [mapChoice, setMapChoice] = React.useState<MapChoice | null>(null);
  const hasDiorama = area.key === 'koh-sichang';
  const activeMapChoice = hasDiorama ? (mapChoice ?? 'island') : 'map';
  const diorama = hasDiorama && activeMapChoice === 'island';
  const driftMode = hasDiorama && activeMapChoice === 'drift';
  React.useEffect(() => { setMapChoice(null); }, [area.key]);
  const {
    driftSnapshot, driftExpired, driftLayer, driftStaleHours,
    driftSide, setDriftSide, selectedDriftPoint, setSelectedDriftPoint, visibleDriftPoints,
  } = useDrift(area, driftMode);
  /*
    The expanded map's zoom, driven from the screen rather than from inside
    the map.

    On a phone the expanded map is drawn at twice the screen and panned
    inside two scroll views, so a control living in the map's own document
    parks itself at a corner of a canvas nobody can see. These buttons are
    pinned to the SCREEN, beside the ones that were already pinned there -
    back, layers, recentre - and reach the map through this handle.

    Null on the web and on the drawn island: neither answers to it, and the
    buttons are not offered where they would do nothing.
  */
  const expandedZoom = React.useRef<MapHandle>(null);
  /*
    Whether the expanded map is showing satellite.

    Held here only to colour the button. The DOCUMENT owns the truth - this
    asks it to flip and follows along - and the expanded map is a separate
    WebView from the one on the page below (different `key`), so it always
    opens on the basemap and this starts false to match.
  */
  const [expandedSat, setExpandedSat] = React.useState(false);
  React.useEffect(() => { if (!expandedMap) setExpandedSat(false); }, [expandedMap]);
  const [expandedLayers, setExpandedLayers] = React.useState(false);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  // WATCHED, unlike every other screen's one-shot: this is the one place
  // that draws the traveller, and a dot that does not move while somebody
  // walks is worse than no dot, because a dot is read as current.
  const here = useHere({ watch: true });
  const shops = useAsync(() => shopsWithFallback(area.key, async () => {
    const result = await api.shops({ area: area.key });
    setShopOfflineStamp(result.ok ? null : (await cachedShops(area.key))?.downloadedAt ?? null);
    return result;
  }), [area.key]);
  const reloadShops = React.useRef(shops.reload);
  reloadShops.current = shops.reload;
  const reloadPlaces = React.useRef(places.reload);
  reloadPlaces.current = places.reload;

  /*
    Coming back online does not undo itself.

    `offlineStamp` is set by a fetch that fell back to cache and is cleared
    only by a fetch that succeeds - and places are fetched once per area. So
    signal restored left the screen exactly as the outage had left it: the
    drawn 2D map, the "using cached data" banner, and the shops error, all
    sitting over a working connection until somebody thought to change area
    and come back. Reconnecting asks for the two lists again, which is what
    clears all three.

    The ref is `false` on mount, so arriving online fetches once, not twice.
    `reload` is a fresh arrow every render (see `useAsync`), hence the refs -
    the same reason `reloadShops` above already exists.
  */
  const wasOffline = React.useRef(false);
  React.useEffect(() => {
    if (!online) { wasOffline.current = true; return; }
    if (!wasOffline.current) return;
    wasOffline.current = false;
    reloadPlaces.current();
    reloadShops.current();
  }, [online]);

  React.useEffect(() => {
    const timer = setInterval(() => reloadShops.current(), 60_000);
    return () => clearInterval(timer);
  }, [area.key]);
  const [selectedShop, setSelectedShop] = React.useState<Shop | null>(null);
  const [selectedPlace, setSelectedPlace] = React.useState<ScoredPlace | null>(null);
  const recommendedPlaceIds = React.useMemo(() => new Set(recommendedPlaces.map((place) => place.id)), [recommendedPlaces]);
  React.useEffect(() => {
    if (shops.data) setSelectedShop((current) => current ? shops.data!.find((s) => s.id === current.id) ?? null : null);
  }, [shops.data]);
  React.useEffect(() => {
    if (places.data) setSelectedPlace((current) => current ? places.data!.find((place) => place.id === current.id) ?? null : null);
  }, [places.data]);
  const [shopSearch, setShopSearch] = React.useState('');
  const [shopCategory, setShopCategory] = React.useState('');
  const [shopMinRating, setShopMinRating] = React.useState(0);
  const [shopsOpenOnly, setShopsOpenOnly] = React.useState(false);
  const visibleShops = React.useMemo(() => (shops.data ?? []).filter((s) =>
    (!shopCategory || s.category === shopCategory) && (!shopSearch || `${s.name} ${s.category}`.toLowerCase().includes(shopSearch.toLowerCase()))
    && (s.rating ?? 0) >= shopMinRating && (!shopsOpenOnly || (!shopOfflineStamp && shopOpenNow(s.openingHours)))),
  [shops.data, shopCategory, shopSearch, shopMinRating, shopsOpenOnly, shopOfflineStamp]);
  // The shops on the map, plus this area's drop-off points as bin pins.
  const mapShops = React.useMemo(
    () => [...visibleShops, ...dropOffPins(area.bbox, t)],
    [visibleShops, area.bbox],
  );
  const shopCategories = React.useMemo(() => SHOP_CATEGORIES.filter((category) => (shops.data ?? []).some((shop) => shop.category === category)), [shops.data]);
  React.useEffect(() => { setSelectedPlace(null); setSelectedShop(null); setShopCategory(''); setShopSearch(''); setShopMinRating(0); setShopsOpenOnly(false); }, [area.key]);
  React.useEffect(() => { setExpandedMap(false); setExpandedLayers(false); }, [area.key, mode]);
  const { areaStories, storied, tales, storiesBy, telling, setTelling, openStory } = useStories(area);
  /*
    The bus stops, for the map to stand them on.

    Its own request rather than a prop from Home: the Map tab is reachable
    without passing through Home, and a map missing its stops because of
    which tab somebody opened first would be a bug nobody could reproduce.
  */
  const transit = useAsync(() => api.transit(area.key), [area.key]);
  const busStops = React.useMemo(
    () => (transit.data?.routes ?? []).flatMap((r) => r.stops.map((s) => ({ ...s, route: r.ref ?? t(r.name) }))),
    [transit.data],
  );

  // Memoised, and the handler with it: the web map rebuilds every DOM marker
  // when either changes identity, and a fresh array plus a fresh arrow on
  // every render - every toast, every SOS poll - was rebuilding five
  // markers a few times a minute for nothing.
  // Every place in the area, before the layers - kept apart so an empty map
  // can say which of the two it is: the layers hiding everything, or an area
  // the API has nothing in yet. One message blamed the layers for both.
  //
  // Named for the area rather than `here`, which it was: with a traveller's
  // own position on this screen, a list of places called "here" is two
  // different heres one line apart.
  const areaPlaces = React.useMemo(
    () => (places.data ?? []).filter((p) => areaOfPlace(p) === area.key),
    [places.data, area.key],
  );
  const visible = React.useMemo(() => areaPlaces.filter((p) => layers[p.layer] && (!shopSearch || `${JSON.stringify(p.name)} ${JSON.stringify(p.blurb)} ${p.layer}`.toLocaleLowerCase().includes(shopSearch.trim().toLocaleLowerCase()))), [areaPlaces, layers, shopSearch]);
  const cache = useCachePanel(area, offlineStamp, shopOfflineStamp);
  // The fair lot asked for, with every lot of its fair - only on the map of the fair's own area.
  const fair = fairFocus ? fairById(fairFocus.fairId) : null;
  const lots = React.useMemo(() => (fair && fair.area === area.key ? fairLots(fair) : null), [fair, area.key]);
  // A fresh object per ask, so asking for the same lot again, after panning
  // away, flies back to it: the map follows the request, not just the code.
  const lotShown = React.useMemo(() => {
    const lot = lots?.find((l) => l.code === fairFocus?.code);
    return lot ? { ...lot } : null;
  }, [lots, fairFocus]);
  /*
    The campus's buildings, and the one asked for. Static data, so this never
    waits on /places - and only for the campus the building is on.
  */
  const buildingsHere = React.useMemo(() => {
    const all = buildingsIn(area.key);
    return all.length > 0 ? all : null;
  }, [area.key]);
  // A fresh object per ask, so asking for the same building again, after
  // panning away, flies back to it.
  const buildingShown = React.useMemo(() => {
    const b = buildingFocus ? buildingById(buildingFocus.id) : null;
    return b && b.area === area.key ? { ...b } : null;
  }, [buildingFocus, area.key]);
  /*
    A BUILDING ASKED FOR OPENS THE MAP FULL SCREEN.

    Because that is the map that flies. The inline one cannot be panned
    (interactive={false}) and does not fly for a focus - the same terms the
    fair's lots are on - so landing there leaves the building as one dot
    among twenty-six, named but no closer than before.

    `buildingFocus` is a fresh object per ask, so asking for the same
    building twice opens it twice, and closing lets go of it (see
    closeExpandedMap) so nothing re-opens on a later visit.
  */
  React.useEffect(() => { if (buildingFocus) setExpandedMap(true); }, [buildingFocus]);
  const fairHere = fairsIn(area.key)[0] ?? null;
  const questsHere = React.useMemo(
    () => (quests.data?.quests ?? NO_QUESTS).filter((q) => inArea(area, q)),
    [quests.data, area],
  );
  const onSelect = React.useCallback((place: ScoredPlace) => {
    setSelectedShop(null);
    setSelectedDriftPoint(null);
    setSelectedPlace(place);
  }, []);
  const onSelectShop = React.useCallback((shop: Shop) => {
    // A bin rides the shop pin channel (`drop-off-pins.ts`); it goes straight
    // to directions and never opens a shop card.
    const dropOff = dropOffForPin(shop.id);
    if (dropOff) {
      if (onNavigateDropOff) { closeExpandedMap(); onNavigateDropOff(dropOff); }
      return;
    }
    setSelectedPlace(null);
    setSelectedDriftPoint(null);
    setSelectedShop(shop);
  }, [onNavigateDropOff]);
  const onSelectDriftPoint = React.useCallback((point: CoastalDriftPoint) => {
    setSelectedPlace(null);
    setSelectedShop(null);
    setSelectedDriftPoint(point);
  }, []);

  // Posting a clip from the map: see map/moment-bar.tsx.
  const { posting, momentAt, addMoment } = useMoment({ visible, here, onToast, areaStories });

  /*
    The way there.

    Walking is the default because it is the mode this product pays Trip
    Points for; the toggle is there because most of this island is not a
    walk. The router is a free community server and is allowed to say
    nothing (`state/route.ts`), so `way` falls back to the straight line
    between the two points - drawn dashed, and labelled as a bearing.
  */
  // Named for the way, not just 'mode': this screen already has one, and it
  // means map-or-feed.
  const [wayMode, setWayMode] = React.useState<RouteMode>('walk');
  const { route, loading: routing, failed: routeFailed, refusal: routeRefused } = useRoute(here, wayTo, wayMode);
  const way = React.useMemo<[number, number][] | null>(() => {
    if (route) return route.line;
    if (!here || !wayTo) return null;
    return [[here.lng, here.lat], [wayTo.lng, wayTo.lat]];
  }, [route, here, wayTo]);

  /*
    THE FULL-SCREEN MAP GETS THE SAME CHOICE.

    The chips were only on the inline map at first, and the one screenshot
    that came back was of the expanded view - where the island simply was not
    on offer. A view somebody opens to look at the island is the last place to
    hide the drawing of it.
  */
  /*
    WHICH NAMES ON THE ISLAND MAY BE TAPPED.

    The island is labelled from a sidecar of anchors built at render time;
    the app lists places from the API. They do not have to agree - the
    shrine, the mondop and the bridge are bootstrapped into the database at
    run time, while the pier and the beach come from the seed - and a name
    with no place behind it used to take a tap and do nothing at all.
    Measured on production: the tap reached the app ({"type":"place",
    "id":"sc-thamphang"}) and then fell off the end, because the inline
    branch drew no card and an unmatched id matched nothing.

    So the page is told what can be opened, and wears a chevron only there.
  */
  const dioramaOpenable = React.useMemo(
    () => (places.data ?? []).map((place) => place.id),
    [places.data],
  );

  const expandedMapContent = (height: number) => (hasDiorama && diorama
    ? <IslandDiorama
        height={height}
        here={here}
        route={way}
        openable={dioramaOpenable}
        onSelectPlace={onOpenPlace}
      />
    : <SamuiMap
    key={`${area.key}-expanded-${height}`}
    mapRef={expandedZoom}
    inlineSatellite={false}
        area={area}
    storied={storied}
    tales={tales}
    onOpenStory={(placeId) => { closeExpandedMap(); openStory(placeId); }}
    places={driftLayer ? [] : visible}
    highlightedPlaceIds={recommendedPlaceIds}
    shops={driftLayer ? [] : mapShops}
    onSelectShop={onSelectShop}
    onSelect={onSelect}
    quests={driftLayer ? [] : questsHere}
    progress={quests.data?.progress ?? NO_PROGRESS}
    onOpenQuest={(id) => { closeExpandedMap(); onOpenQuest(id); }}
    explored={explored.data?.places ?? NO_EXPLORED}
    stops={busStops}
    here={here}
    way={way}
    wayIsRoute={route !== null}
    fairLots={lots}
    fairFocus={lotShown}
    buildings={buildingsHere}
    buildingFocus={buildingShown}
    driftPoints={driftLayer ? visibleDriftPoints : []}
    onSelectDriftPoint={onSelectDriftPoint}
    interactive
    fullScreenControls
    height={height}
    compact={false}
  />);
  const fullMapControlTop = Platform.OS === 'web' ? 14 : 52;

  /*
    The fair's lot, or the way into its directory. Static data, so it does
    not wait on /places: with the places still loading or failed, a lot asked
    for is still named here, above the error, rather than lost behind it.
  */
  const fairPanel = lotShown ? (
    <FairBanner
      lot={lotShown}
      marked={mode === 'map' && drawsFairLots}
      onClose={() => onClearFair?.()}
      onList={onBackToFair ?? onOpenFair}
    />
  ) : fairHere && onOpenFair ? (
    <Pressable
      onPress={onOpenFair}
      accessibilityRole="button"
      style={{
        marginHorizontal: gutter, marginTop: 10, minHeight: 44, paddingHorizontal: 14, borderRadius: 22,
        flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start',
        backgroundColor: color.surface, borderWidth: 1, borderColor: color.neutral300,
      }}
    >
      <Text style={{ fontSize: 16 }}>🧺</Text>
      <Body size={14} style={{ fontWeight: '700' }}>{`${t(fairHere.name)} · ${t(strings.fair.open)}`}</Body>
    </Pressable>
  ) : null;

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      stickyHeaderIndices={[0]}
      contentContainerStyle={{ backgroundColor: '#EEF7F8', paddingBottom: 24 }}
    >
      <MapHeader
        balances={balances}
        onOpenWallet={onOpenWallet}
        onOpenProfile={onOpenProfile}
        mode={mode}
        onToggleMode={() => setMode(mode === 'map' ? 'feed' : 'map')}
      />

      {places.data || shops.data ? null : fairPanel}
      <OfflineBanner
        area={area}
        online={online}
        offlineStamp={offlineStamp}
        shopOfflineStamp={shopOfflineStamp}
        offlineMap={offlineMap}
        places={places}
        shops={shops}
        onToast={onToast}
        cache={cache}
      />
      {places.loading ? <LoadingState /> : null}
      {places.error ? <ErrorState message={places.error} onRetry={places.reload} /> : null}

      {places.data || shops.data ? (
        <>
          <MapFilters
            area={area}
            layers={layers}
            onToggleLayer={onToggleLayer}
            online={online}
            shops={shops}
            shopSearch={shopSearch}
            setShopSearch={setShopSearch}
            shopCategories={shopCategories}
            shopCategory={shopCategory}
            setShopCategory={setShopCategory}
            shopMinRating={shopMinRating}
            setShopMinRating={setShopMinRating}
            shopsOpenOnly={shopsOpenOnly}
            setShopsOpenOnly={setShopsOpenOnly}
          />
          {fairPanel}
          {recommendedPlaces.length ? (
            <RecommendedPlaces recommendedPlaces={recommendedPlaces} onClearRecommendations={onClearRecommendations} />
          ) : null}
          {wayTo ? (
            <WayBanner
              place={wayTo}
              route={route}
              loading={routing}
              failed={routeFailed}
              refusal={routeRefused}
              haveHere={here !== null}
              mode={wayMode}
              onMode={setWayMode}
              onClear={() => onClearWay?.()}
              onNavigate={onNavigate ? () => onNavigate(wayTo) : undefined}
            />
          ) : null}
          {mode === 'map' ? (
            <>
            {hasDiorama ? (
              <ViewChoice activeMapChoice={activeMapChoice} setMapChoice={setMapChoice} setSelectedDriftPoint={setSelectedDriftPoint} />
            ) : null}
            <DriftPanel
              driftMode={driftMode}
              driftExpired={driftExpired}
              driftSide={driftSide}
              setDriftSide={setDriftSide}
              setSelectedDriftPoint={setSelectedDriftPoint}
              driftSnapshot={driftSnapshot}
              driftStaleHours={driftStaleHours}
              visibleDriftPoints={visibleDriftPoints}
            />
            {hasDiorama && diorama ? (
              <View style={{ marginHorizontal: gutter }}>
                <IslandDiorama
                  height={320}
                  here={here}
                  route={way}
                  openable={dioramaOpenable}
                  onSelectPlace={onOpenPlace}
                />
              </View>
            ) : (
            <View style={{ position: 'relative', marginHorizontal: gutter, overflow: 'hidden', borderRadius: 18 }}>
            <SamuiMap
              /*
                A different area is a different map. The web map builds its
                MapLibre instance once, on mount, with the area's box as the
                edge it cannot scroll past; keyed by area, the chip tears
                that map down and builds the other one, instead of moving
                the pins around inside a frame locked to the wrong place -
                which is what "KU Sriracha" over a map of Samui was.
              */
              /*
                Keyed by AREA alone. It used to carry `offlineMap` as well,
                from when going offline swapped one map for another and the
                remount was the swap. Both are the same map now, so that
                part only threw MapLibre away and rebuilt it - losing the
                pan and zoom somebody was in the middle of - every time the
                signal flickered.
              */
              key={area.key}
                            area={area}
              storied={storied}
              tales={tales}
              onOpenStory={openStory}
              places={driftLayer ? [] : visible}
              highlightedPlaceIds={recommendedPlaceIds}
              shops={driftLayer ? [] : mapShops}
              onSelectShop={onSelectShop}
              onSelect={onSelect}
              quests={driftLayer ? [] : questsHere}
              progress={quests.data?.progress ?? NO_PROGRESS}
              onOpenQuest={onOpenQuest}
              explored={explored.data?.places ?? NO_EXPLORED}
              stops={busStops}
              here={here}
              way={way}
              wayIsRoute={route !== null}
              fairLots={lots}
              fairFocus={lotShown}
              /*
                The buildings go to THIS map too, not only to the expanded
                one. The Map tab opens here, so the directory's "See on the
                map" landed on a map that had never been told what to draw.
              */
              buildings={buildingsHere}
              buildingFocus={buildingShown}
              driftPoints={driftLayer ? visibleDriftPoints : []}
              onSelectDriftPoint={onSelectDriftPoint}
              interactive={false}
            />
            <Pressable
              onPress={() => setExpandedMap(true)}
              accessibilityRole="button"
              accessibilityLabel={t({ en: 'Expand map', th: 'ขยายแผนที่', zh: '展开地图' })}
              style={{ position: 'absolute', top: 12, right: 12, width: 42, height: 42, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#D1E8EE', elevation: 4, shadowColor: '#123B64', shadowOpacity: 0.16, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }}
            ><Expand size={20} color="#0077B6" /></Pressable>
            {selectedDriftPoint && driftLayer ? (
              <View style={{ position: 'absolute', left: 12, right: 12, bottom: 12 }}>
                <CoastalDriftSelectionCard point={selectedDriftPoint} file={driftSnapshot.data ?? null} />
              </View>
            ) : selectedPlace || selectedShop ? (
              <View style={{ position: 'absolute', left: 12, right: 12, bottom: 12 }}>
                <MapSelectionCard
                  place={selectedPlace}
                  shop={selectedShop}
                  onOpen={() => selectedPlace ? onOpenPlace(selectedPlace.id) : selectedShop ? onOpenShop?.(selectedShop.id) : undefined}
                  onNavigate={selectedPlace && onNavigate
                    ? () => onNavigate(selectedPlace)
                    : selectedShop && selectedShop.lat !== null && selectedShop.lng !== null && onNavigateShop
                      ? () => onNavigateShop(selectedShop)
                      : undefined}
                />
              </View>
            ) : null}
            </View>
            )}
            {/*
              Under the map, not inside it: the drawn island has no roads and
              no scale, so the one thing it cannot say is which way to walk.
              The feed mode below already lists places, so this rides with the
              MAP, where somebody is looking at a shape and asking where they
              are.
            */}
            {!driftLayer ? <NearYou places={visible} here={here} onSelect={(place) => onOpenPlace(place.id)} /> : null}
            </>
          ) : (
            <MapFeed visible={visible} visibleShops={visibleShops} onOpenPlace={onOpenPlace} onOpenShop={onOpenShop} />
          )}
          {/*
            The bar at the foot of the map, from the journey sketch: post
            without opening a place first. Only when there is somewhere for a
            clip to land - with no pins the honest message is the empty one
            below, not an offer to post into nothing.
          */}
          {!driftMode && visible.length > 0 ? (
            <MomentBar posting={posting} momentAt={momentAt} addMoment={addMoment} />
          ) : null}

          {!driftMode && visible.length === 0 && visibleShops.length === 0 ? (
            <View style={{ padding: gutter }}>
              <Body colour={color.neutral700}>
                {areaPlaces.length === 0
                  ? t({ en: 'No places in this area yet.', th: 'ยังไม่มีสถานที่ในพื้นที่นี้', zh: '这一带还没有地点。' })
                  : t({ en: 'No places match the active layers.', th: 'ไม่มีสถานที่ตรงกับตัวกรองที่เลือก', zh: '没有地点符合当前选中的图层。' })}
              </Body>
            </View>
          ) : null}

          {/*
            Where to hand in waste you have already sorted.

            It sits under the places rather than beside them because a
            drop-off point is not a place: it cannot be checked in at, it
            earns nothing for arriving, and it has no business in the
            passport. It is here on the map because the one fact somebody
            needs - which one is nearest, and how far - is a map fact.

            It renders its own empty state, which is the state today, and
            says why in words rather than hiding and leaving somebody to
            guess whether the island has none or the feature broke.
          */}
          {!driftLayer ? (
            <View style={{ padding: gutter, paddingTop: 0 }}>
              <DropOffLayer here={here} points={dropOffPointsIn(area.bbox)} onRoute={onNavigateDropOff} />
            </View>
          ) : null}
        </>
      ) : null}

      <PlanningDoors onPlanDay={onPlanDay} onAskConcierge={onAskConcierge} onOpenStays={onOpenStays} />

      <QuestsNearYou
        quests={questsHere}
        error={quests.error}
        onRetry={quests.reload}
        onOpen={onOpenQuest}
        onSeeAll={onSeeAllQuests}
      />

      {/*
        The same viewer the place screen uses, opened from a pin's poster.
        One component for both, so a clip looks and behaves the same however
        somebody reached it.
      */}
      {telling && (storiesBy.get(telling.placeId) ?? []).length > 0 ? (
        <StoryViewer
          stories={storiesBy.get(telling.placeId)!}
          index={telling.index}
          onIndex={(index) => setTelling({ placeId: telling.placeId, index })}
          onClose={() => setTelling(null)}
        />
      ) : null}
      <ExpandedMap
        expandedMap={expandedMap}
        closeExpandedMap={closeExpandedMap}
        expandedMapContent={expandedMapContent}
        windowWidth={windowWidth}
        windowHeight={windowHeight}
        fullMapControlTop={fullMapControlTop}
        selectedPlace={selectedPlace}
        selectedShop={selectedShop}
        onOpenPlace={onOpenPlace}
        onOpenShop={onOpenShop}
        onNavigate={onNavigate}
        onNavigateShop={onNavigateShop}
        layers={layers}
        onToggleLayer={onToggleLayer}
        expandedLayers={expandedLayers}
        setExpandedLayers={setExpandedLayers}
        expandedZoom={expandedZoom}
        expandedSat={expandedSat}
        setExpandedSat={setExpandedSat}
      />
    </ScrollView>
  );
}
