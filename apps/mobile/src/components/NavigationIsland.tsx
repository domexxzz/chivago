/**
 * Turn-by-turn on the drawn island: the navigator's map on Ko Sichang.
 *
 * It answers to the same `send(command)` as the two MapLibre maps, so
 * `NavigateScreen` does not know which one it is steering, and it reports the
 * same things back. What it cannot do is be anywhere else, and it can fail to
 * arrive: `NavigationMap` keeps the road map for both.
 */

import React from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';

import { API_BASE } from '../api/client.ts';
import { t } from '../i18n/locale.ts';
import { color, space } from '../theme/index.ts';
import { IslandFrame, type IslandFrameHandle } from './IslandFrame.tsx';
import type { NavigationMapViewProps } from './NavigationMapView.tsx';
import { Body } from './Type.tsx';
import { pageBase } from './island-page.ts';
import { landmarkNames } from './island-pins.ts';
import { validateCommand, type MapCommand } from './navigation-bridge.ts';
import { navigationPage } from './navigation-island-page.ts';
import { islandCommand, islandRoads, readIslandEvent } from './navigation-island.ts';

const ISLAND = 'koh-sichang';

export function NavigationIsland({
  onReady, onUserMovedMap, onPressCoordinate, onFailed, handleRef,
}: NavigationMapViewProps) {
  const frame = React.useRef<IslandFrameHandle>(null);
  const [drawn, setDrawn] = React.useState(false);
  const html = React.useMemo(() => navigationPage(ISLAND, pageBase(Platform.OS, API_BASE)), []);

  /*
    Nothing is queued while the island is on its way: the screen sends the
    route, the place and the camera again whenever a map says it is ready.
  */
  React.useImperativeHandle(handleRef, () => ({
    send: (command: MapCommand) => {
      const valid = validateCommand(command);
      const message = valid && islandCommand(ISLAND, valid);
      if (message) frame.current?.send(message);
    },
  }), []);

  const hear = React.useCallback((raw: string) => {
    const event = readIslandEvent(ISLAND, raw);
    if (event?.type === 'ready') {
      frame.current?.send({ type: 'names', names: landmarkNames() });
      frame.current?.send({ type: 'roads', roads: islandRoads(ISLAND) });
      setDrawn(true);
      onReady?.();
    }
    if (event?.type === 'moved') onUserMovedMap?.();
    if (event?.type === 'press') onPressCoordinate?.({ lng: event.lng, lat: event.lat });
    if (event?.type === 'error') onFailed?.(event.why);
  }, [onReady, onUserMovedMap, onPressCoordinate, onFailed]);

  return (
    <View style={{ flex: 1, backgroundColor: color.brand }}>
      <IslandFrame html={html} title="Ko Sichang" onMessage={hear} handleRef={frame} />
      {drawn ? null : (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', gap: space.s2 }]}>
          <ActivityIndicator color="#ffffff" />
          <Body colour="#ffffff">
            {t({ en: 'Building the island…', th: 'กำลังสร้างเกาะ…', zh: '正在生成岛屿…' })}
          </Body>
        </View>
      )}
    </View>
  );
}
