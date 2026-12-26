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
import { LAUNCHER_FLOOR } from '../../components/launcher-position.ts';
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
 *
 * That is over a sheet, which the mascot rests on. With the side column
 * there is no sheet, and it rests at its own floor, higher up the window:
 * `LAUNCHER_FLOOR` is what the stack clears there. At 88 the mascot stood on
 * the zoom-out button.
 */
export const MASCOT_CLEAR_PX = 88;

/**
 * THE LAYERS MENU OPENS BESIDE THE STACK, NOT ON TOP OF IT. Four rows above
 * five buttons is taller than what a phone has left over the sheet: the first
 * row, the one that goes back to the default map, was off the top of the
 * screen. Beside it, and down to the sheet, all four fit. The width still
 * leaves a gap at the left of a 320-pixel phone. A wide screen has the
 * height, so there the menu stands level with the stack, off the mascot.
 */
export const LAYERS_MENU = { position: 'absolute', right: 44 + 8, bottom: -MASCOT_CLEAR_PX, width: 248 } as const;

/** What the stack keeps off the sheet and the mascot below it, and off the bar above it. */
const STACK_MARGIN_PX = 12;
const BUTTON_PX = 44;

export type StackButton = 'layers' | 'here' | 'route' | 'north' | 'zoom';

/** The last to go first. Zoom is two buttons, and the one a phone can do without: fingers pinch. */
const KEEP_FIRST: readonly StackButton[] = ['layers', 'here', 'route', 'north', 'zoom'];

/**
 * WHICH BUTTONS FIT BETWEEN THE BAR AND THE SHEET.
 *
 * The stack stands on the sheet, so a tapped pin's card pushes it up. All
 * five buttons are 220 pixels tall, and on a phone with a card open there is
 * not that much map left: the stack climbed over the search box and covered
 * the full-screen button. So the least needed ones leave until the sheet
 * comes down again. `gap` is what is left between the bar and the sheet.
 */
export function buttonsThatFit(gap: number, offered: readonly StackButton[], mascot = MASCOT_CLEAR_PX): StackButton[] {
  const cost = (button: StackButton) => (button === 'zoom' ? 2 : 1) * BUTTON_PX;
  let room = gap - mascot - STACK_MARGIN_PX * 2;
  const kept: StackButton[] = [];
  for (const button of KEEP_FIRST) {
    if (!offered.includes(button)) continue;
    if (cost(button) > room) break;
    room -= cost(button);
    kept.push(button);
  }
  return kept;
}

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
  /** Height of the map between the bar at the top and the sheet. See `buttonsThatFit`. */
  gap?: number;
  /** The side column is there instead of the sheet. See `MASCOT_CLEAR_PX`. */
  wide?: boolean;
  /** The search list is open over the map. The stack goes under it, unless its own menu is open. */
  behindSearch?: boolean;
}

export function MapControls({
  basemap, onBasemap, onZoomIn, onZoomOut, onHere, onRecentre, onPlanRoute, bottom, gap = Infinity, wide = false,
  behindSearch = false,
}: MapControlsProps) {
  const [open, setOpen] = React.useState(false);
  const current = BASEMAPS.find((b) => b.key === basemap) ?? BASEMAPS[0];
  const mascot = wide ? LAUNCHER_FLOOR : MASCOT_CLEAR_PX;
  const fits = buttonsThatFit(gap, [
    'layers', ...(onHere ? ['here' as const] : []), ...(onPlanRoute ? ['route' as const] : []), 'north', 'zoom',
  ], mascot);
  if (fits.length === 0) return null;

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute', right: 12, bottom: bottom + STACK_MARGIN_PX + mascot,
        alignItems: 'flex-end', zIndex: behindSearch && !open ? 0 : 15,
      }}
    >
      {open ? (
        <View
          accessibilityRole="menu"
          style={{
            ...LAYERS_MENU, ...(wide ? { bottom: 0 } : null), borderRadius: 18, overflow: 'hidden',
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

        {fits.includes('route') ? (
          <Pressable
            onPress={onPlanRoute}
            accessibilityRole="button"
            accessibilityLabel={t({ en: 'Plan a route', th: 'วางเส้นทาง', zh: '规划路线' })}
            style={{ ...BUTTON, borderTopWidth: 1, borderTopColor: color.neutral300 }}
          ><Route size={19} color={color.brand} /></Pressable>
        ) : null}

        {fits.includes('here') ? (
          <Pressable
            onPress={onHere}
            accessibilityRole="button"
            accessibilityLabel={t({ en: 'My location', th: 'ตำแหน่งของฉัน', zh: '我的位置' })}
            style={{ ...BUTTON, borderTopWidth: 1, borderTopColor: color.neutral300 }}
          ><Crosshair size={19} color={color.brand} /></Pressable>
        ) : null}

        {fits.includes('north') ? (
          <Pressable
            onPress={onRecentre}
            accessibilityRole="button"
            accessibilityLabel={t({ en: 'Back to north, whole island', th: 'กลับทิศเหนือ เห็นทั้งเกาะ', zh: '回正北并显示全岛' })}
            style={{ ...BUTTON, borderTopWidth: 1, borderTopColor: color.neutral300 }}
          ><Compass size={19} color={color.brand} /></Pressable>
        ) : null}

        {fits.includes('zoom') ? (
          <>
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
          </>
        ) : null}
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
 *
 * In the bar's own row, never hung below it: the stack is kept under the
 * bar, so a button inside the bar is one the stack cannot cover.
 */
export function ExpandMapButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t({ en: 'Expand map', th: 'ขยายแผนที่', zh: '展开地图' })}
      style={{
        marginRight: gutter, width: 44, height: 44, borderRadius: 14,
        backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center',
        borderWidth: 1, borderColor: color.neutral300, ...shadow.sm,
      }}
    ><Expand size={19} color={color.brand} /></Pressable>
  );
}
