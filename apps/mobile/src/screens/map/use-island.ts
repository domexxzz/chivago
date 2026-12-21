/** Which way the island is being looked at, and what it names while it is. */

import React from 'react';
import type { Quest, ScoredPlace } from '@chivago/core';
import { islandPlacePins, islandQuestPins } from '../../components/island-pins.ts';
import type { MapChoice } from './view-choice.tsx';

/**
 * THE ISLAND OPENS FIRST. The road map did, and on it 38 pins shared one small
 * island: 13 could be tapped, the rest lay under another pin. The island names
 * the places people come for and can be pressed anywhere it does.
 *
 * The road map still opens by itself when it is the better answer, which is
 * what `roadsFirst` says: a way is being shown, the concierge has marked places
 * on it, or there is no signal. And when the island could not be drawn.
 *
 * Null means not chosen. An explicit choice wins, and it resets with the area:
 * a choice about Ko Sichang says nothing about Samui. Only Ko Sichang has an
 * island drawn for it (docs/76).
 */
export function useMapChoice(areaKey: string, offline: boolean, roadsFirst: boolean) {
  const [mapChoice, setMapChoice] = React.useState<MapChoice | null>(null);
  const [islandFailed, setIslandFailed] = React.useState(false);
  // Whoever asked for the island by name gets the road map too, not a card saying sorry.
  const onIslandFail = React.useCallback(() => {
    setIslandFailed(true);
    setMapChoice((choice) => (choice === 'island' ? null : choice));
  }, []);
  // Asking again is a retry: a slow connection fails once, not for the whole visit.
  const chooseMap = React.useCallback((choice: MapChoice) => {
    if (choice === 'island') setIslandFailed(false);
    setMapChoice(choice);
  }, []);
  React.useEffect(() => { setMapChoice(null); setIslandFailed(false); }, [areaKey]);

  const hasDiorama = areaKey === 'koh-sichang';
  const noIsland = offline || islandFailed;
  const activeMapChoice: MapChoice = hasDiorama ? (mapChoice ?? (roadsFirst || noIsland ? 'map' : 'island')) : 'map';
  const questMode = hasDiorama && activeMapChoice === 'quests';
  return {
    hasDiorama, activeMapChoice, setMapChoice: chooseMap, questMode, onIslandFail,
    // Quests fall back to the road map, alone on it, when there is no island to stand them on.
    diorama: hasDiorama && (activeMapChoice === 'island' || (questMode && !noIsland)),
    /*
      'map2d' HAS NO BRANCH HERE YET, so it lands on the road map beside
      'map' - which is the 3D one. That is on purpose and it is temporary: the
      menu offers 2D as a button to press before the map behind it exists.
      The menu says so on screen while `MAP_2D_READY` is false (view-choice),
      so nobody is told they are looking at a flat map when they are not.
      Building it means giving 'map2d' its own branch here.
    */
    driftMode: hasDiorama && activeMapChoice === 'drift',
  };
}

/**
 * What the island names. From the app's own list, so every name opens: the
 * model's sidecar has names the database may not, and a name with nothing
 * behind it used to take a tap and do nothing.
 */
export function useIslandPins({ areaKey, questMode, places, quests, selectedPlaceId, onSelectPlace }: {
  areaKey: string;
  questMode: boolean;
  places: readonly ScoredPlace[];
  quests: readonly Quest[];
  selectedPlaceId: string | null;
  onSelectPlace: (place: ScoredPlace | null) => void;
}) {
  const [questPin, setQuestPin] = React.useState<string | null>(null);
  React.useEffect(() => { setQuestPin(null); }, [areaKey, questMode]);
  const questPins = islandQuestPins(questMode ? quests : [], areaKey);
  const tappedIds = questPins.find((pin) => pin.id === questPin)?.questIds ?? [];
  return {
    /** The quests at the pin that was tapped, or none. */
    tappedQuests: quests.filter((quest) => tappedIds.includes(quest.id)),
    /** What `IslandDiorama` needs, as one spread. */
    islandProps: {
      pins: questMode ? questPins : islandPlacePins(places, areaKey),
      kind: questMode ? 'quests' as const : 'places' as const,
      selectedId: questMode ? questPin : selectedPlaceId,
      onSelect: (id: string | null) => {
        if (questMode) setQuestPin(id);
        else onSelectPlace(places.find((place) => place.id === id) ?? null);
      },
    },
  };
}
