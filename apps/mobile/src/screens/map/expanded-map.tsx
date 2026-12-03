/**
 * The map full screen, with its own controls: back, layers, recentre, and
 * on a phone zoom and satellite.
 */

import React from 'react';
import { Modal, Platform, Pressable, View } from 'react-native';
import { ArrowLeft, Layers3, Map as MapIcon, Minus, Plus, Satellite } from 'lucide-react-native';
import type { ScoredPlace } from '@chivago/core';
import type { Shop } from '../../api/shops.ts';
import type { LayerKey } from '../../state/store.tsx';
import { LayerChips } from '../../components/SamuiMap.tsx';
import type { MapHandle } from '../../components/WebTerrainMap.tsx';
import { t } from '../../i18n/locale.ts';
import { color } from '../../theme/index.ts';
import { MapSelectionCard } from './selection-cards.tsx';

export function ExpandedMap({
  expandedMap, closeExpandedMap, expandedMapContent, windowWidth, windowHeight, fullMapControlTop,
  selectedPlace, selectedShop, onOpenPlace, onOpenShop, onNavigate, onNavigateShop,
  layers, onToggleLayer, expandedLayers, setExpandedLayers, expandedZoom, expandedSat, setExpandedSat,
}: {
  expandedMap: boolean;
  closeExpandedMap: () => void;
  expandedMapContent: (height: number) => React.ReactNode;
  windowWidth: number;
  windowHeight: number;
  fullMapControlTop: number;
  selectedPlace: ScoredPlace | null;
  selectedShop: Shop | null;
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
}) {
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
      {selectedPlace || selectedShop ? (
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
        Zoom, on the opposite edge from the layers so a thumb reaching for
        one cannot catch the other. Native only: the browser's map carries
        MapLibre's own controls and would end up with two sets.
      */}
      {Platform.OS !== 'web' ? (
        <View style={{ position: 'absolute', right: 16, bottom: selectedPlace || selectedShop ? 218 : 42, gap: 12 }}>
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
            onPress={() => { expandedZoom.current?.toggleSatellite(); setExpandedSat((on) => !on); }}
            accessibilityRole="button"
            accessibilityState={{ selected: expandedSat }}
            accessibilityLabel={t({ en: 'Satellite imagery', th: 'ภาพถ่ายดาวเทียม', zh: '卫星影像' })}
            style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: expandedSat ? color.brand : color.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: expandedSat ? color.brand : '#E2EEF4', elevation: 5, shadowColor: '#123B64', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }}
          ><Satellite size={25} color={expandedSat ? color.surface : '#12283D'} strokeWidth={2.5} /></Pressable>
        </View>
      ) : null}
      <View style={{ position: 'absolute', left: 16, bottom: selectedPlace || selectedShop ? 156 : Platform.OS === 'web' ? 24 : 42, gap: 12 }}>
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
