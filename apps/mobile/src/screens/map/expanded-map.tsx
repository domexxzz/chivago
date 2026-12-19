/**
 * The map full screen, with its own controls: back, layers, recentre, and
 * on a phone zoom and satellite.
 */

import React from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, Text, View } from 'react-native';
import { ArrowLeft, Check, Download, Layers3, Map as MapIcon, Minus, Plus, Satellite } from 'lucide-react-native';
import type { Area, ScoredPlace } from '@chivago/core';
import { BYTES_PER_TILE, planIsland } from '../../components/tile-preload.ts';
import type { Shop } from '../../api/shops.ts';
import type { LayerKey } from '../../state/store.tsx';
import { LayerChips } from '../../components/SamuiMap.tsx';
import type { MapHandle, WebTerrainMapProps } from '../../components/WebTerrainMap.tsx';

type PreloadProgress = Parameters<NonNullable<WebTerrainMapProps['onPreloadProgress']>>[0];
import { t } from '../../i18n/locale.ts';
import { color } from '../../theme/index.ts';
import { MapSelectionCard } from './selection-cards.tsx';

/**
 * Everything the island download needs, in one place.
 *
 * It lives here rather than in `MapScreen.tsx` because that file is under a
 * downward ratchet (`test/map-split.test.ts`) and because this is the
 * expanded map's feature: the button is drawn here, so the state behind it
 * belongs here too. The screen keeps only the ref and two props.
 *
 * The ref comes back out because the map that does the fetching is rendered
 * by the screen, not by this file.
 */
/**
 * The state behind the keep-the-island button, beside the button itself.
 *
 * `available` is false where the handle will never attach - the drawn
 * island (`IslandDiorama`) is not a tile map and has no tiles to keep - and
 * then no `onPreload` goes out, so the button is not drawn at all. A button
 * that does nothing is worse than no button.
 */
export function useIslandPreload(area: Area, available = true) {
  const ref = React.useRef<MapHandle>(null);
  const [progress, setProgress] = React.useState<PreloadProgress | null>(null);
  /**
   * Tiles the map says it will really fetch, or null before it has said.
   *
   * The plan's own count is one tile per coordinate per source at every
   * zoom, and no source serves the whole range: measured on chivargo.com at
   * Koh Sichang the plan reads 3.7 MB where the download is 2.4. Only a
   * loaded style knows each source's depth, so the map reports it through
   * `onPreloadSize` and the plan is what the button says until it does.
   */
  const [tiles, setTiles] = React.useState<number | null>(null);
  // A different island is a different count; the old one would be a lie.
  React.useEffect(() => { setTiles(null); }, [area.key]);
  const start = React.useCallback(() => {
    setProgress({ done: 0, total: 0, finished: false });
    ref.current?.preload();
  }, []);
  const bytes = tiles === null ? planIsland(area.bbox).estimatedBytes : tiles * BYTES_PER_TILE;
  return {
    ref,
    onProgress: setProgress,
    /** What the MAP needs, as one spread: the screen renders it, not this file. */
    mapProps: { mapRef: ref, onPreloadProgress: setProgress, onPreloadSize: setTiles },
    props: {
      preload: progress,
      onPreload: available ? start : undefined,
      preloadMegabytes: (bytes / (1024 * 1024)).toFixed(1),
    },
  };
}

export function ExpandedMap({
  expandedMap, closeExpandedMap, expandedMapContent, windowWidth, windowHeight, fullMapControlTop,
  selectedPlace, selectedShop, questCard = null, onOpenPlace, onOpenShop, onNavigate, onNavigateShop,
  layers, onToggleLayer, expandedLayers, setExpandedLayers, expandedZoom, expandedSat, setExpandedSat,
  preload = null, onPreload, preloadMegabytes,
}: {
  expandedMap: boolean;
  closeExpandedMap: () => void;
  expandedMapContent: (height: number) => React.ReactNode;
  windowWidth: number;
  windowHeight: number;
  fullMapControlTop: number;
  selectedPlace: ScoredPlace | null;
  selectedShop: Shop | null;
  /** The quests at the pin that was tapped on the drawn island. */
  questCard?: React.ReactNode;
  onOpenPlace: (id: string) => void;
  onOpenShop?: (id: string) => void;
  onNavigate?: (place: ScoredPlace) => void;
  onNavigateShop?: (shop: Shop) => void;
  layers: Record<LayerKey, boolean>;
  onToggleLayer: (key: LayerKey) => void;
  expandedLayers: boolean;
  setExpandedLayers: React.Dispatch<React.SetStateAction<boolean>>;
  expandedZoom: React.RefObject<MapHandle | null>;
  expandedSat: boolean;
  setExpandedSat: React.Dispatch<React.SetStateAction<boolean>>;
  /** The island download: null when none has been started on this map. */
  preload?: PreloadProgress | null;
  onPreload?: () => void;
  /** Rough size of that download, already formatted. See `tile-preload.ts`. */
  preloadMegabytes?: string;
}) {
  const downloading = preload != null && !preload.finished;
  /*
    Where the right-hand stack stands, and how tall it is.

    Worked out rather than written down because the two platforms no longer
    hold the same buttons: a phone has zoom, zoom, satellite and keep-the-
    island, the browser has keep-the-island alone. The count that shows
    while tiles come in is placed from these, so it cannot land on top of
    the buttons when the stack changes again.
  */
  const BUTTON = 58;
  const GAP = 12;
  const stackButtons = Platform.OS === 'web' ? 1 : 4;
  const stackHeight = stackButtons * BUTTON + (stackButtons - 1) * GAP;
  /*
    90, not the left-hand stack's 24, because the browser's map draws its own
    Healthy Score legend into that corner: measured on the expanded map, it
    stands 66px tall with a 12px gap, and a button at 24 sat squarely on top
    of the word AVERAGE. 12 + 66 + 12 clears it. A phone has no legend there
    and keeps 42, which is the home-indicator inset the rest of the screen
    uses.
  */
  const hasCard = Boolean(questCard || selectedPlace || selectedShop);
  const controlsBottom = hasCard ? 218 : Platform.OS === 'web' ? 90 : 42;
  return (
    <Modal visible={expandedMap} animationType="fade" presentationStyle="overFullScreen" statusBarTranslucent onRequestClose={closeExpandedMap}>
    <View style={{ flex: 1, backgroundColor: '#EAF7FB' }}>
      {/*
        THE MAP FILLS THE SCREEN AND MOVES ITSELF.

        This was two nested scroll views holding a canvas twice the size of
        the screen, and the map was dragged around inside them like a
        photograph. That was the right shape when the expanded map WAS a
        picture - the drawn SVG island, which has nothing to pan to beyond
        its own edges. It is the wrong shape for a real map: the pan hit a
        wall at the edge of that doubled canvas, a pinch did nothing
        because the scroll views ate the second finger, and the zoom was
        whatever the thing had been built at.

        Drawn at the screen's own size, every gesture reaches MapLibre:
        drag goes anywhere, pinch zooms, double-tap zooms in, and the
        recentre button flies back to the island instead of scrolling a
        frame back to the middle.
      */}
      <View style={{ height: windowHeight, width: windowWidth, backgroundColor: '#EAF7FB' }}>{expandedMapContent(windowHeight)}</View>
      {questCard ? (
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: Platform.OS === 'web' ? 24 : 32, borderRadius: 22, paddingVertical: 8, backgroundColor: color.surface }}>
          {questCard}
        </View>
      ) : selectedPlace || selectedShop ? (
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: Platform.OS === 'web' ? 24 : 32 }}>
          <MapSelectionCard
            place={selectedPlace}
            shop={selectedShop}
            onOpen={() => {
              closeExpandedMap();
              if (selectedPlace) onOpenPlace(selectedPlace.id);
              else if (selectedShop) onOpenShop?.(selectedShop.id);
            }}
            onNavigate={selectedPlace && onNavigate
              ? () => { closeExpandedMap(); onNavigate(selectedPlace); }
              : selectedShop && selectedShop.lat !== null && selectedShop.lng !== null && onNavigateShop
                ? () => { closeExpandedMap(); onNavigateShop(selectedShop); }
                : undefined}
          />
        </View>
      ) : null}
      <Pressable
        onPress={closeExpandedMap}
        accessibilityRole="button"
        accessibilityLabel={t({ en: 'Back to map', th: 'กลับไปหน้าแผนที่', zh: '返回地图' })}
        style={{ position: 'absolute', top: fullMapControlTop, left: 14, width: 56, height: 56, borderRadius: 28, backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E2EEF4', elevation: 5, shadowColor: '#123B64', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }}
      ><ArrowLeft size={26} color={color.brand} strokeWidth={2.8} /></Pressable>
      {expandedLayers ? <View style={{ position: 'absolute', left: 82, bottom: Platform.OS === 'web' ? 100 : 118, width: Math.min(330, Math.max(200, windowWidth - 100)), backgroundColor: color.surface, borderRadius: 18, overflow: 'hidden', elevation: 8, shadowColor: '#123B64', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }}>
        <LayerChips layers={layers} onToggle={(key) => onToggleLayer(key as LayerKey)} />
      </View> : null}
      {/*
        The right-hand stack, on the opposite edge from the layers so a thumb
        reaching for one cannot catch the other.

        ZOOM AND SATELLITE ARE NATIVE ONLY: the browser's map carries
        MapLibre's own controls and would end up with two sets, and it has no
        satellite sheet to flip. KEEPING THE ISLAND IS NOT - it was in here
        too until 10 Dec 2026, which hid it from the one place most people
        meet this app. The stack itself therefore renders on both; what is in
        it differs.
      */}
      {Platform.OS !== 'web' || onPreload ? (
        <View style={{ position: 'absolute', right: 16, bottom: controlsBottom, gap: 12 }}>
          {Platform.OS !== 'web' ? (<>
          <Pressable
            onPress={() => expandedZoom.current?.zoomIn()}
            accessibilityRole="button"
            accessibilityLabel={t({ en: 'Zoom in', th: 'ขยายแผนที่', zh: '放大' })}
            style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E2EEF4', elevation: 5, shadowColor: '#123B64', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }}
          ><Plus size={26} color="#12283D" strokeWidth={2.8} /></Pressable>
          <Pressable
            onPress={() => expandedZoom.current?.zoomOut()}
            accessibilityRole="button"
            accessibilityLabel={t({ en: 'Zoom out', th: 'ย่อแผนที่', zh: '缩小' })}
            style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E2EEF4', elevation: 5, shadowColor: '#123B64', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }}
          ><Minus size={26} color="#12283D" strokeWidth={2.8} /></Pressable>
          <Pressable
            onPress={() => { expandedZoom.current?.toggleSatellite?.(); setExpandedSat((on) => !on); }}
            accessibilityRole="button"
            accessibilityState={{ selected: expandedSat }}
            accessibilityLabel={t({ en: 'Satellite imagery', th: 'ภาพถ่ายดาวเทียม', zh: '卫星影像' })}
            style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: expandedSat ? color.brand : color.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: expandedSat ? color.brand : '#E2EEF4', elevation: 5, shadowColor: '#123B64', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }}
          ><Satellite size={25} color={expandedSat ? color.surface : '#12283D'} strokeWidth={2.5} /></Pressable>
          </>) : null}
          {/*
            KEEP THE ISLAND, while there is still a bar of signal.

            The map already keeps every tile it has drawn, so this is not a
            new cache - it is the same one, filled on purpose instead of by
            luck. It matters because the person who needs it most has just
            stepped off the boat and never opened the map before losing
            signal, which is exactly the case the kept-what-was-seen cache
            cannot help with.
          */}
          {onPreload ? (
            <Pressable
              onPress={onPreload}
              disabled={downloading}
              accessibilityRole="button"
              accessibilityState={{ disabled: downloading, busy: downloading }}
              accessibilityLabel={preload?.finished
                ? t({ en: 'Island map saved for offline use', th: 'บันทึกแผนที่เกาะไว้ใช้ออฟไลน์แล้ว', zh: '离线地图已保存' })
                : t({
                  en: `Save this island for offline use, about ${preloadMegabytes ?? '4'} megabytes`,
                  th: `บันทึกแผนที่เกาะนี้ไว้ใช้ตอนไม่มีสัญญาณ ประมาณ ${preloadMegabytes ?? '4'} เมกะไบต์`,
                  zh: `保存本岛地图供离线使用，约 ${preloadMegabytes ?? '4'} MB`,
                })}
              style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: preload?.finished ? color.brand : color.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: preload?.finished ? color.brand : '#E2EEF4', opacity: downloading ? 0.6 : 1, elevation: 5, shadowColor: '#123B64', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }}
            >
              {downloading
                ? <ActivityIndicator color="#12283D" />
                : preload?.finished
                  ? <Check size={25} color={color.surface} strokeWidth={3} />
                  : <Download size={25} color="#12283D" strokeWidth={2.5} />}
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {/*
        The count, not a bar: a bar that fills in jumps reads as broken, and
        the honest thing to show is how many of the island's tiles are in.
      */}
      {downloading && preload && preload.total > 0 ? (
        <View style={{ position: 'absolute', right: 16, bottom: controlsBottom + stackHeight + 12, backgroundColor: color.surface, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: '#E2EEF4' }}>
          <Text style={{ fontSize: 13, color: '#12283D' }}>{`${preload.done}/${preload.total}`}</Text>
        </View>
      ) : null}
      <View style={{ position: 'absolute', left: 16, bottom: questCard ? 218 : hasCard ? 156 : Platform.OS === 'web' ? 24 : 42, gap: 12 }}>
        <Pressable
          onPress={() => setExpandedLayers((open) => !open)}
          accessibilityRole="button"
          accessibilityLabel={t({ en: 'Map layers', th: 'ชั้นข้อมูลแผนที่', zh: '地图图层' })}
          style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E2EEF4', elevation: 5, shadowColor: '#123B64', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }}
        ><Layers3 size={25} color="#12283D" strokeWidth={2.5} /></Pressable>
        <Pressable
          onPress={() => {
            setExpandedLayers(false);
            if (Platform.OS === 'web') window.dispatchEvent(new Event('chivago-map-reset'));
            // Frames the whole area again. There is no scroll frame to put
            // back any more - the map itself is what moved.
            else expandedZoom.current?.recentre();
          }}
          accessibilityRole="button"
          accessibilityLabel={t({ en: 'Reset map view', th: 'จัดมุมมองแผนที่ใหม่', zh: '重置地图视图' })}
          style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: 'rgba(7, 36, 61, 0.78)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' }}
        ><MapIcon size={26} color={color.surface} strokeWidth={2.2} /></Pressable>
      </View>
    </View>
    </Modal>
  );
}
