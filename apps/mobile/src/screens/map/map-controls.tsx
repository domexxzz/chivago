/**
 * THE MAP'S OWN BUTTONS, IN ONE STACK, BOTTOM RIGHT.
 *
 * They were not in one stack. MapLibre drew a zoom group in its own top
 * right corner on the expanded map, the screen drew an expand button in a
 * third place, and the basemap could only be changed from inside the
 * full-screen map. A traveller looking for "the map buttons" had to learn
 * three locations and could not see two of them at once.
 *
 * Bottom right because that is the corner a thumb reaches on a phone held in
 * either hand, and because the top of this screen belongs to the search box
 * and the style menu. The one button NOT here is Expand, which stays top
 * right: it is not a control OF the map, it is a way out of this frame, and
 * it was already there.
 *
 * WHAT IS NOT OFFERED HERE, and why:
 *
 *   - no Street View. Nobody has photographed Ko Sichang's streets from
 *     them, and there is no provider this project can reach that has. A
 *     button that opens an apology is worse than no button;
 *   - no compass unless the map has actually been turned. MapLibre hides its
 *     own for the same reason, and a "reset to north" on a map that is
 *     already at north is a control with nothing to do.
 */

import React from 'react';
import { Pressable, View } from 'react-native';
import { Check, Compass, Crosshair, Expand, Layers3, Minus, Plus, Route } from 'lucide-react-native';
import type { FlatBasemap } from '../../components/terrain-style.ts';
import { color, gutter, shadow } from '../../theme/index.ts';
import { Body } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';

/** What each basemap is called, and the line that says what it is FOR. */
const BASEMAPS: { key: FlatBasemap; label: { en: string; th: string; zh: string }; why: { en: string; th: string; zh: string } }[] = [
  {
    key: 'hybrid',
    label: { en: 'Satellite + roads', th: 'ดาวเทียม + ถนน', zh: '卫星 + 道路' },
    why: { en: 'The photograph, with roads and names on it', th: 'ภาพถ่ายดาวเทียม มีถนนและชื่อสถานที่', zh: '卫星影像，叠加道路与地名' },
  },
  {
    key: 'satellite',
    label: { en: 'Satellite only', th: 'ดาวเทียมล้วน', zh: '纯卫星' },
    why: { en: 'Nothing drawn over the coast or the roofs', th: 'ไม่มีเส้นทับชายฝั่งหรือหลังคา', zh: '海岸与屋顶上不叠加任何线条' },
  },
  {
    key: 'standard',
    label: { en: 'Road map', th: 'แผนที่ถนน', zh: '道路地图' },
    why: { en: 'Drawn, not photographed — loads on a thin signal', th: 'แบบวาด ไม่ใช่ภาพถ่าย · โหลดได้แม้สัญญาณอ่อน', zh: '绘制地图 · 弱信号也能加载' },
  },
  {
    key: 'terrain',
    label: { en: 'Terrain', th: 'ภูมิประเทศ', zh: '地形' },
    why: { en: 'The island’s shape shaded on — it is steep', th: 'แรเงาความชันของเกาะ · เกาะนี้ชัน', zh: '叠加地形阴影 · 本岛坡度大' },
  },
];

/**
 * HOW FAR THE STACK STAYS ABOVE THE SHEET, past the sheet itself.
 *
 * The mascot floats in this corner, over the sheet's top edge, and it is
 * draggable - it is the one thing on this screen somebody may have put
 * there on purpose. So the stack gives way to it rather than the other way
 * round: 88 is its drawn height plus the gap that keeps the lowest button
 * from reading as part of it.
 */
export const MASCOT_CLEAR_PX = 88;

/**
 * THE LAYERS MENU OPENS BESIDE THE STACK, NOT ON TOP OF IT. Four rows above
 * five buttons is taller than what a phone has left over the sheet: the first
 * row, the one that goes back to the default map, was off the top of the
 * screen. Beside it, and down to the sheet, all four fit. The width still
 * leaves a gap at the left of a 320-pixel phone.
 */
export const LAYERS_MENU = { position: 'absolute', right: 44 + 8, bottom: -MASCOT_CLEAR_PX, width: 248 } as const;

const BUTTON = {
  width: 44, height: 44, alignItems: 'center' as const, justifyContent: 'center' as const,
  backgroundColor: color.surface,
};

export interface MapControlsProps {
  basemap: FlatBasemap;
  onBasemap: (next: FlatBasemap) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  /**
   * Back to the traveller's own position. Absent until there IS one: a
   * "my location" button with no fix behind it is a button that does
   * nothing, and this screen already says elsewhere when the fix is missing.
   */
  onHere?: () => void;
  onRecentre: () => void;
  /**
   * Opens the route planner. In the stack because planning a way across
   * the island is a thing done TO the map, and because it is the one
   * entry point that has to be reachable in both layouts - the column on a
   * wide screen and the sheet on a phone.
   */
  onPlanRoute?: () => void;
  /**
   * How far up from the bottom of the frame the sheet already reaches. The
   * stack clears the mascot on top of that; see `MASCOT_CLEAR_PX`.
   */
  bottom: number;
}

export function MapControls({
  basemap, onBasemap, onZoomIn, onZoomOut, onHere, onRecentre, onPlanRoute, bottom,
}: MapControlsProps) {
  const [open, setOpen] = React.useState(false);
  const current = BASEMAPS.find((b) => b.key === basemap) ?? BASEMAPS[0];

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute', right: 12, bottom: bottom + 12 + MASCOT_CLEAR_PX,
        alignItems: 'flex-end', zIndex: 15,
      }}
    >
      {open ? (
        <View
          accessibilityRole="menu"
          style={{
            ...LAYERS_MENU, borderRadius: 18, overflow: 'hidden',
            borderWidth: 1, borderColor: '#D1E8EE', backgroundColor: color.surface, ...shadow.card,
          }}
        >
          {BASEMAPS.map((option) => {
            const on = option.key === basemap;
            return (
              <Pressable
                key={option.key}
                onPress={() => { onBasemap(option.key); setOpen(false); }}
                accessibilityRole="menuitem"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${t(option.label)}. ${t(option.why)}`}
                style={{
                  minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10,
                  paddingHorizontal: 13, paddingVertical: 9,
                  backgroundColor: on ? color.brandDeep : 'transparent',
                }}
              >
                <View style={{ flex: 1 }}>
                  <Body size={14} style={{ fontWeight: on ? '700' : '600' }} colour={on ? color.surface : color.neutral800}>{t(option.label)}</Body>
                  {/* What it is FOR, not what it is called twice. */}
                  <Body size={13} colour={on ? '#C9EEF2' : color.neutral600}>{t(option.why)}</Body>
                </View>
                {on ? <Check size={15} color={color.surface} /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <View style={{
        borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: color.neutral300, ...shadow.sm,
      }}>
        <Pressable
          onPress={() => setOpen((was) => !was)}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${t({ en: 'Map layers', th: 'ชั้นแผนที่', zh: '地图图层' })}: ${t(current.label)}`}
          style={BUTTON}
        ><Layers3 size={19} color={open ? color.brandDeep : color.brand} /></Pressable>

        {onPlanRoute ? (
          <Pressable
            onPress={onPlanRoute}
            accessibilityRole="button"
            accessibilityLabel={t({ en: 'Plan a route', th: 'วางเส้นทาง', zh: '规划路线' })}
            style={{ ...BUTTON, borderTopWidth: 1, borderTopColor: color.neutral300 }}
          ><Route size={19} color={color.brand} /></Pressable>
        ) : null}

        {onHere ? (
          <Pressable
            onPress={onHere}
            accessibilityRole="button"
            accessibilityLabel={t({ en: 'My location', th: 'ตำแหน่งของฉัน', zh: '我的位置' })}
            style={{ ...BUTTON, borderTopWidth: 1, borderTopColor: color.neutral300 }}
          ><Crosshair size={19} color={color.brand} /></Pressable>
        ) : null}

        <Pressable
          onPress={onRecentre}
          accessibilityRole="button"
          accessibilityLabel={t({ en: 'Back to north, whole island', th: 'กลับทิศเหนือ เห็นทั้งเกาะ', zh: '回正北并显示全岛' })}
          style={{ ...BUTTON, borderTopWidth: 1, borderTopColor: color.neutral300 }}
        ><Compass size={19} color={color.brand} /></Pressable>

        <Pressable
          onPress={onZoomIn}
          accessibilityRole="button"
          accessibilityLabel={t({ en: 'Zoom in', th: 'ขยายแผนที่', zh: '放大' })}
          style={{ ...BUTTON, borderTopWidth: 1, borderTopColor: color.neutral300 }}
        ><Plus size={20} color={color.brand} strokeWidth={2.6} /></Pressable>

        <Pressable
          onPress={onZoomOut}
          accessibilityRole="button"
          accessibilityLabel={t({ en: 'Zoom out', th: 'ย่อแผนที่', zh: '缩小' })}
          style={{ ...BUTTON, borderTopWidth: 1, borderTopColor: color.neutral300 }}
        ><Minus size={20} color={color.brand} strokeWidth={2.6} /></Pressable>
      </View>
    </View>
  );
}

/**
 * THE WAY OUT OF THIS FRAME, which is why it is not in the stack above.
 *
 * Every button in `MapControls` changes what the map SHOWS. This one
 * changes which map you are looking at - it opens the full-screen one - so
 * it stays in the corner it has always been in rather than joining a group
 * of controls it does not belong to.
 */
export function ExpandMapButton({ onPress, underChips }: { onPress: () => void; underChips: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t({ en: 'Expand map', th: 'ขยายแผนที่', zh: '展开地图' })}
      style={{
        // Under the chips, not beside them, where there are four: the row needs the width.
        ...(underChips ? { position: 'absolute' as const, top: 54, right: 0 } : null),
        marginRight: gutter, width: 44, height: 44, borderRadius: 14,
        backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center',
        borderWidth: 1, borderColor: color.neutral300, ...shadow.sm,
      }}
    ><Expand size={19} color={color.brand} /></Pressable>
  );
}
