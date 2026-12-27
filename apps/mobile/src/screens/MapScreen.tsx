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
import {
  strings,
  type ExploredPlace, type Quest, type QuestProgress, type RouteMode, type ScoredPlace,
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
import { color, gutter, shadow } from '../theme/index.ts';
import { Body } from '../components/Type.tsx';
import { SamuiMap, drawsFairLots, type MapMode } from '../components/SamuiMap.tsx';
import { NearYou } from '../components/map-parts.tsx';
import { StoryViewer } from '../components/Stories.tsx';
import { ErrorState, LoadingState } from '../components/States.tsx';
import { t } from '../i18n/locale.ts';
import { IslandDiorama } from '../components/IslandDiorama.tsx';
import type { CoastalDriftPoint } from '../components/coastal-drift.ts';
import { cachedPlaces, cachedShops, placesWithFallback, shopsWithFallback } from '../offline/public-cache.ts';
import { MapHeader } from './map/header.tsx';
import { useTopBarPanel } from '../components/TopBar.tsx';
import { MapSheetHeader } from './map/selection-cards.tsx';
import { QuestsNearYou } from './map/quests-near-you.tsx';
import { MapQuestBody, QuestList } from './map/quest-list.tsx';
import { OfflineBanner, useCachePanel } from './map/offline-banner.tsx';
import { MapFilters } from './map/filters.tsx';
import { ViewChoice, type MapChoice } from './map/view-choice.tsx';
import { MapSearchBar } from './map/search-bar.tsx';
import { useMapSearch } from './map/use-map-search.ts';
import { ExpandMapButton, MapControls } from './map/map-controls.tsx';
import { useIslandPins, useMapChoice } from './map/use-island.ts';
import { DriftPanel } from './map/drift-panel.tsx';
import { useDrift } from './map/use-drift.ts';
import { useStories } from './map/use-stories.ts';
import { MapFeed } from './map/feed.tsx';
import { PlanningDoors } from './map/planning-doors.tsx';
import { ExpandedMap, useIslandPreload } from './map/expanded-map.tsx';
import { MomentBar, useMoment } from './map/moment-bar.tsx';
import { RecommendedPlaces } from './map/recommended.tsx';
import { SPARKS_FOOT, type SheetStop } from './map/sheet.tsx';
import { MapAside, usesSidePanel } from './map/side-panel.tsx';
import { RoutePanel } from './map/route-panel.tsx';
import { usePlanning } from './map/use-planning.ts';

// Stable empties: a fresh `[]` each render re-ran the map's marker effect.
const NO_QUESTS: Quest[] = [];
const NO_PROGRESS: Record<string, QuestProgress> = {};
const NO_EXPLORED: ExploredPlace[] = [];
const NO_SHOPS: Shop[] = []; // and the search box's suggestions, for the same reason
export function MapScreen({
  layers, onToggleLayer, onPlanDay, onOpenPlace, onOpenQuest, onSeeAllQuests,
  onAskConcierge, onOpenStays, onOpenShop, onNavigateShop, onNavigateDropOff, onToast,
  onOpenProfile, wayTo = null, onClearWay, onNavigate, recommendedPlaces = [], onClearRecommendations, fairFocus = null, onClearFair, onOpenFair, onBackToFair,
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
  onOpenProfile?: () => void;
  /**
   * The place the traveller asked to be shown the way to, chosen on the
   * place screen. Null is the ordinary map, with no route on it.
   */
  wayTo?: ScoredPlace | null;
  onClearWay?: () => void;
  /** Opens turn-by-turn for the place the way banner is about. */
  onNavigate?: (place: ScoredPlace) => void;
  /** All real ChivarGo records returned by the concierge for this result set. */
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

    `offlineMap` dates from when losing the network meant falling back to
    the SVG decagon - no roads, no scale, no north. The phone's MapLibre
    WebView and the browser now both keep their own tiles, so offline is
    when the real map is worth MORE; each falls back on its own terms only
    if it genuinely cannot start. The flag stays for the BANNER, which says
    the data came from a snapshot. It no longer decides which map is drawn.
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
  const bar = useTopBarPanel(); // the bar's open list is this screen's: map/header.tsx says why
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
  const {
    hasDiorama, activeMapChoice, setMapChoice, questMode, diorama, driftMode, satellite2D, onIslandFail,
  } = useMapChoice(area.key, offlineMap, Boolean(wayTo) || recommendedPlaces.length > 0);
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

    Null on the drawn island and the browser's flat photograph: neither answers
    to it, and the buttons are not offered where they would do nothing.
  */
  const islandPreload = useIslandPreload(area, !diorama && !(satellite2D && Platform.OS === 'web'));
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

    The tab's map flies to it too now, but the full screen is the one with a
    way back that lets go of the ask. `buildingFocus` is a fresh object per ask, so asking for the same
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

  // The search box over the map; `map/use-map-search.ts` holds its state.
  const search = useMapSearch({ areaKey: area.key, here, onSelectPlace: onSelect, onSelectShop });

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
  const planning = usePlanning({
    places: areaPlaces, shops: shops.data ?? NO_SHOPS, here,
    onNavigatePlace: onNavigate, onNavigateShop,
  });
  const way = planning.lineFor(route, here, wayTo);

  const { tappedQuests, islandProps } = useIslandPins({
    areaKey: area.key, questMode, places: visible, quests: questsHere, marked: recommendedPlaceIds, shop: selectedShop,
    selectedPlaceId: selectedPlace?.id ?? null,
    onSelectPlace: (place) => { setSelectedShop(null); setSelectedPlace(place); },
  });
  // As many as leave the island in view; every one of them is in the list under it.
  const questCard = tappedQuests.length > 0
    ? <QuestList quests={tappedQuests.slice(0, 2)} onOpen={(id) => { closeExpandedMap(); onOpenQuest(id); }} /> : null;
  const chooseMap = (choice: MapChoice) => {
    setSelectedPlace(null); setSelectedShop(null);
    setMapChoice(choice);
  };

  /*
    ONE MAP, TWO FRAMES. The Map tab draws it under the sheet; the expand
    button draws it again full screen, with the layer and satellite
    controls. Only the expanded one owns the zoom handle and closes itself
    before opening something on top.
  */
  const fullMapControlTop = Platform.OS === 'web' ? 14 : 52;
  const mapContent = (height: number, expanded: boolean) => (hasDiorama && diorama
    ? <IslandDiorama
        height={height}
        here={here}
        route={way}
        {...islandProps}
        inset={expanded ? { top: fullMapControlTop + 56, bottom: questCard ? 346 : selectedPlace ? 284 : 170 } : { top: barHeight, bottom: bottomClear }} // Expanded: clear of its card and its two buttons at the left.
        showDrift={expanded && activeMapChoice !== 'map'} // The current was taken off the menu; the 3D map does not bring it back.
        onFail={onIslandFail}
      />
    : <SamuiMap
    /*
      Keyed by AREA alone on the tab: MapLibre is built once with the area's
      box as its edge ("KU Sriracha" over Samui was that frame not rebuilt),
      and anything more in the key throws away somebody's pan and zoom.
    */
    key={expanded ? `${area.key}-expanded-${height}` : area.key}
    {...(expanded ? islandPreload.mapProps : {})}
    inlineSatellite={!expanded} satellite2D={satellite2D}
    focus={search.focus} basemap={search.controls.basemap}
    flatMapRef={expanded ? undefined : search.mapRef}
    area={area}
    storied={storied}
    tales={tales}
    onOpenStory={expanded ? (placeId) => { closeExpandedMap(); openStory(placeId); } : openStory}
    places={driftLayer || questMode ? [] : visible}
    highlightedPlaceIds={recommendedPlaceIds}
    // With a drawn island the bins live in the sheet's list - except on the 2D photograph, which pins everything.
    shops={driftLayer || questMode ? [] : hasDiorama && !satellite2D ? visibleShops : mapShops}
    onSelectShop={onSelectShop}
    onSelect={onSelect}
    // And its quests have a view to themselves - and are on the 2D photograph too.
    quests={driftLayer || (hasDiorama && !questMode && !satellite2D) ? NO_QUESTS : questsHere}
    progress={quests.data?.progress ?? NO_PROGRESS}
    onOpenQuest={expanded ? (id) => { closeExpandedMap(); onOpenQuest(id); } : onOpenQuest}
    explored={explored.data?.places ?? NO_EXPLORED}
    stops={busStops}
    here={here}
    way={way} alternates={planning.alternates}
    wayIsRoute={route !== null}
    fairLots={lots}
    fairFocus={lotShown}
    /*
      The buildings go to BOTH frames. The Map tab opens on the first, so the
      directory's "See on the map" landed on a map that had never been told
      what to draw when only the expanded one had them.
    */
    buildings={buildingsHere}
    buildingFocus={buildingShown}
    driftPoints={driftLayer ? visibleDriftPoints : []}
    onSelectDriftPoint={onSelectDriftPoint}
    interactive
    fullScreenControls expanded={expanded}
    inset={expanded ? undefined : { top: barHeight, bottom: bottomClear }}
    height={height}
    compact={false}
  />);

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

  /*
    The map fills the tab; the sheet over it is measured from the space the
    tab actually has. Until the first layout pass (and in a test, which has
    no layout) the window stands in for it, so the sheet and its list are
    there from the first frame rather than appearing after one.
  */
  const [frame, setFrame] = React.useState(0);
  const [barHeight, setBarHeight] = React.useState(0);
  const [peekHeight, setPeekHeight] = React.useState(0);
  const [sheetStop, setSheetStop] = React.useState<SheetStop>('peek');
  /*
    THE COLUMN, where the window can carry one. `side-panel.tsx` holds the
    argument; the two things that follow from it here are that the sheet is
    then not drawn - so nothing of it is covering the map's bottom edge -
    and that the search box moves into the column instead of floating over a
    map it no longer covers.
  */
  const wide = usesSidePanel(windowWidth);
  const [panelOpen, setPanelOpen] = React.useState(true);
  const bottomClear = wide ? 0 : peekHeight;
  const frameHeight = frame || windowHeight || 800;
  // A tapped pin's card lives in the sheet's header, so a tap brings the
  // sheet down to it rather than leaving the card hidden under the list.
  React.useEffect(() => {
    if (selectedPlace || selectedShop || selectedDriftPoint || islandProps.selectedId) setSheetStop('peek');
  }, [selectedPlace, selectedShop, selectedDriftPoint, islandProps.selectedId]);

  const searchBar = <MapSearchBar places={areaPlaces} shops={shops.data ?? NO_SHOPS} here={here} {...search.bar} />;
  const questBody = <MapQuestBody quests={quests} questsHere={questsHere} onOpen={onOpenQuest} />;

  const listBody = (
    <>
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
              {/*
                First in the sheet, because the drawn island has no roads and
                no scale: the one thing it cannot say is which way to walk.
              */}
              {!driftLayer ? <NearYou places={visible} here={here} onSelect={(place) => onOpenPlace(place.id)} /> : null}
            </>
          ) : (
            <MapFeed visible={visible} visibleShops={visibleShops} onOpenPlace={onOpenPlace} onOpenShop={onOpenShop} />
          )}
          {/*
            Below the places, not above the map. The area, the layers and the
            business search were the five layers the map sat under; they are
            still one drag away, and a pin can be found without them.
          */}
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
          {/*
            Post without opening a place first. Only when there is somewhere
            for a clip to land - with no pins the honest message is the empty
            one below, not an offer to post into nothing.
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
            Where to hand in waste already sorted. Not a place - no check-in,
            nothing earned, no passport - but "which is nearest" is a map
            fact. It renders its own empty state, in words.
          */}
          {!driftLayer ? (
            <View style={{ padding: gutter, paddingTop: 0 }}>
              <DropOffLayer here={here} points={dropOffPointsIn(area.bbox)} onRoute={onNavigateDropOff} />
            </View>
          ) : null}
        </>
      ) : null}

      <PlanningDoors onPlanDay={onPlanDay} onAskConcierge={onAskConcierge} onOpenStays={onOpenStays} />

      {/* On an island with a drawing the quests are one chip away, by themselves. */}
      {hasDiorama && mode === 'map' ? null : (
        <QuestsNearYou
          quests={questsHere}
          error={quests.error}
          onRetry={quests.reload}
          onOpen={onOpenQuest}
          onSeeAll={onSeeAllQuests}
        />
      )}
    </>
  );

  /*
    The viewer the place screen uses, opened from a pin's poster, and the
    full-screen map. Both sit over whichever frame is showing.
  */
  const overlays = (
    <>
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
        expandedMapContent={(height) => mapContent(height, true)}
        windowWidth={windowWidth}
        windowHeight={windowHeight}
        fullMapControlTop={fullMapControlTop}
        selectedPlace={selectedPlace}
        questCard={questCard}
        selectedShop={selectedShop}
        onOpenPlace={onOpenPlace} onOpenShop={onOpenShop}
        onNavigate={onNavigate} onNavigateShop={onNavigateShop}
        layers={layers}
        onToggleLayer={onToggleLayer}
        expandedLayers={expandedLayers}
        setExpandedLayers={setExpandedLayers}
        expandedZoom={islandPreload.ref}
        {...islandPreload.props}
        expandedSat={expandedSat}
        setExpandedSat={setExpandedSat}
      />
    </>
  );

  const toggleMode = () => { bar.setPanel(null); setMode(mode === 'map' ? 'feed' : 'map'); };
  if (mode === 'feed') {
    return (
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ backgroundColor: color.bg, paddingBottom: 24 }}
        {...bar.scroll}
      >
        <MapHeader mode={mode} onToggleMode={toggleMode} onOpenProfile={onOpenProfile} panel={bar.panel} onPanel={bar.setPanel} />
        {listBody}
        {overlays}
      </ScrollView>
    );
  }

  const aside = (
  <MapAside
    wide={wide} open={panelOpen} onOpen={setPanelOpen} search={searchBar}
    plan={planning.open ? <RoutePanel {...planning.panel} /> : null}
    frame={frameHeight}
    topClear={barHeight}
    stop={sheetStop}
    onStop={setSheetStop}
    onPeek={setPeekHeight} foot={SPARKS_FOOT}
    header={(
      <MapSheetHeader
        drift={driftLayer ? selectedDriftPoint : null}
        driftFile={driftSnapshot.data ?? null}
        place={selectedPlace}
        shop={selectedShop}
        questCard={questCard}
        driftMode={driftMode}
        questMode={questMode}
        questCount={questsHere.length}
        placeCount={visible.length}
        onOpenPlace={onOpenPlace}
        onOpenShop={onOpenShop}
        onNavigate={onNavigate}
        onNavigateShop={onNavigateShop}
      />
    )}
  >
    {questMode ? questBody : listBody}
  </MapAside>
  );

  return (
    // overflow: the sheet hangs below this frame; map/sheet.tsx says why it must be cut off.
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: color.bg, overflow: 'hidden' }}>
      {wide ? aside : null}
      <View style={{ flex: 1, overflow: 'hidden' }} onLayout={(e) => setFrame(Math.round(e.nativeEvent.layout.height))}>
      {/* zIndex 0: the map's own layers stack inside it, under the bar and the sheet. */}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: frameHeight, zIndex: 0 }}>
        {mapContent(frameHeight, false)}
      </View>

      {/* The map's own buttons, bottom right, clear of the sheet and of the bar. */}
      {satellite2D ? <MapControls {...search.controls} onPlanRoute={planning.start} bottom={bottomClear} gap={frameHeight - barHeight - bottomClear} wide={wide} /> : null}

      <View
        pointerEvents="box-none"
        onLayout={(e) => setBarHeight(Math.round(e.nativeEvent.layout.height))}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, ...(bar.panel !== null ? { zIndex: 20, elevation: 20 } : null) }}
      >
        <MapHeader floating mode={mode} onToggleMode={toggleMode} onOpenProfile={onOpenProfile} panel={bar.panel} onPanel={bar.setPanel} />
        {/* Folded, the column takes the search box with it, so it comes back here. */}
        {wide && panelOpen ? null : searchBar}
        <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <View pointerEvents="box-none" style={{ flex: 1 }}>
            {hasDiorama ? (
              <ViewChoice activeMapChoice={activeMapChoice} setMapChoice={chooseMap} setSelectedDriftPoint={setSelectedDriftPoint} />
            ) : null}
          </View>
          <ExpandMapButton onPress={() => setExpandedMap(true)} />
        </View>
      </View>

      {wide ? null : aside}

        {overlays}
      </View>
    </View>
  );
}
