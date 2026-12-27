/** Which way the island is being looked at, and what it names while it is. */

import React from 'react';
import type { Quest, ScoredPlace } from '@chivago/core';
import type { Shop } from '../../api/shops.ts';
import { islandPlacePins, islandQuestPins, islandShopPin } from '../../components/island-pins.ts';
import type { MapChoice } from './view-choice.tsx';
import { loadRoadStyle, rememberRoadStyle, rememberedRoadStyle, type RoadStyle } from '../../state/map-style.ts';

/**
 * THE FLAT MAP OPENS FIRST, and it is the one the menu now opens on.
 *
 * The island opened before it, because the road map had opened before THAT and
 * on it 38 pins shared one small island: 13 could be tapped, the rest lay under
 * another pin. The island answered that by naming the places people come for
 * and being pressable anywhere it does.
 *
 * SINCE 27 DECEMBER THE ISLAND IS WHAT "MAP 3D" OPENS on Ko Sichang, in the
 * shape Blender gave it (docs/76). The tilted road map it replaced there is
 * still the 3D map everywhere else, and still steps in here when the island's
 * files cannot be fetched or this phone cannot draw them.
 *
 * Null means not chosen. An explicit choice wins, and it resets with the area:
 * a choice about Ko Sichang says nothing about Samui. Only Ko Sichang has an
 * island drawn for it (docs/76).
 *
 * THE ROAD MAP SOMEBODY CHOSE IS KEPT (`state/map-style.ts`). Whoever picked
 * the 3D road map last time opens on it again instead of on the flat one;
 * picking Places again forgets it. Quests and the current are not kept - they
 * are a look at the island, not where the map should start. With no signal a
 * kept 2D map opens as the 3D one: the photograph is fetched tile by tile, and
 * a blue sheet with nothing on it is not a map.
 */
export function useMapChoice(areaKey: string, offline: boolean, roadsFirst: boolean) {
  const [mapChoice, setMapChoice] = React.useState<MapChoice | null>(null);
  // Read at once where the device can answer at once, so the island is not built and thrown away.
  const [remembered, setRemembered] = React.useState<RoadStyle | null>(() => rememberedRoadStyle(areaKey));
  const [islandFailed, setIslandFailed] = React.useState(false);
  // Whoever asked for the island by name gets the road map too, not a card saying sorry.
  const onIslandFail = React.useCallback(() => {
    setIslandFailed(true);
    setMapChoice((choice) => (choice === 'island' ? null : choice));
  }, []);
  // Asking again is a retry: a slow connection fails once, not for the whole visit.
  const chooseMap = React.useCallback((choice: MapChoice) => {
    if (choice === 'island' || choice === 'map') setIslandFailed(false);
    if (choice === 'map' || choice === 'map2d') rememberRoadStyle(areaKey, choice);
    else if (choice === 'island') rememberRoadStyle(areaKey, null);
    setMapChoice(choice);
  }, [areaKey]);
  React.useEffect(() => {
    setMapChoice(null);
    setIslandFailed(false);
    setRemembered(rememberedRoadStyle(areaKey));
    // A phone's keychain answers later; the answer is only a starting point, so a choice made meanwhile still wins.
    let current = true;
    void loadRoadStyle(areaKey).then((style) => { if (current) setRemembered(style); });
    return () => { current = false; };
  }, [areaKey]);

  const hasDiorama = areaKey === 'koh-sichang';
  /**
   * 2D OPENS FIRST - the flat map over the satellite photograph - and after
   * that whichever road map this traveller last chose (`kept`).
   *
   * The island used to open, with the road map taking over when a way was
   * being drawn, when the concierge had marked places, or when the island
   * could not be drawn at all; that is what `roadsFirst` and `offline` were
   * weighed for. Neither question is asked any more, because the style menu
   * offers the two road maps and nothing else (`view-choice.tsx`), so the
   * weighing has nothing left to choose BETWEEN.
   *
   * Both arguments stay in the signature, and `offline` still decides what a
   * kept 2D map opens as. The styles they served are hidden, not
   * deleted; put one back on the menu and this line is where it opens again.
   */
  const kept: MapChoice | null = remembered === 'map2d' && offline ? 'map' : remembered;
  const activeMapChoice: MapChoice = hasDiorama ? (mapChoice ?? kept ?? 'map2d') : 'map';
  const questMode = hasDiorama && activeMapChoice === 'quests';
  /**
   * 3D and quests stand on the island, and fall back to the road map when it
   * cannot be drawn. NOT WHEN THE SIGNAL IS GONE: a browser that has opened the
   * island once has kept its files (`ISLAND_FETCH`), and signal comes and goes
   * all day out here. One that has not, or an app shell, which can keep
   * nothing, says so through `onIslandFail`.
   */
  const diorama = hasDiorama && (activeMapChoice === 'island'
    || ((questMode || activeMapChoice === 'map') && !islandFailed));
  return {
    hasDiorama, activeMapChoice, setMapChoice: chooseMap, questMode, onIslandFail,
    diorama,
    /**
     * The photograph, instead of the drawing.
     *
     * Its own branch, beside the island and the drift, because it is its own
     * map: `SamuiMap` hands this to `FlatSatelliteMap`, which is a second
     * MapLibre camera and not the island's with the tilt taken out. See that
     * file for why the two are separate.
     *
     * The 3D road map stays what `'map'` means, so a traveller who never
     * opens the style menu sees exactly what they saw before.
     */
    satellite2D: hasDiorama && activeMapChoice === 'map2d',
    driftMode: hasDiorama && activeMapChoice === 'drift',
  };
}

/**
 * What the island names. From the app's own list, so every name opens: the
 * model's sidecar has names the database may not, and a name with nothing
 * behind it used to take a tap and do nothing.
 */
export function useIslandPins({ areaKey, questMode, places, quests, marked, shop, selectedPlaceId, onSelectPlace }: {
  areaKey: string;
  questMode: boolean;
  places: readonly ScoredPlace[];
  quests: readonly Quest[];
  /** What the concierge's last answer named. */
  marked: ReadonlySet<string>;
  /** The shop whose card is open, which is otherwise not on the island at all. */
  shop: Shop | null;
  selectedPlaceId: string | null;
  onSelectPlace: (place: ScoredPlace | null) => void;
}) {
  const [questPin, setQuestPin] = React.useState<string | null>(null);
  React.useEffect(() => { setQuestPin(null); }, [areaKey, questMode]);
  const questPins = islandQuestPins(questMode ? quests : [], areaKey);
  const shopPin = islandShopPin(shop, areaKey);
  const placePins = islandPlacePins(places, areaKey, marked);
  const tappedIds = questPins.find((pin) => pin.id === questPin)?.questIds ?? [];
  return {
    /** The quests at the pin that was tapped, or none. */
    tappedQuests: quests.filter((quest) => tappedIds.includes(quest.id)),
    /** What `IslandDiorama` needs, as one spread. */
    islandProps: {
      pins: questMode ? questPins : shopPin ? [shopPin, ...placePins] : placePins,
      kind: questMode ? 'quests' as const : 'places' as const,
      selectedId: questMode ? questPin : shopPin?.id ?? selectedPlaceId,
      onSelect: (id: string | null) => {
        if (questMode) setQuestPin(id);
        else if (id !== null && id === shopPin?.id) return; // Its card is already open.
        else onSelectPlace(places.find((place) => place.id === id) ?? null);
      },
    },
  };
}
