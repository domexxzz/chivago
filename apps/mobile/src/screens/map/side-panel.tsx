/**
 * ON A WIDE SCREEN THE SHEET STANDS UP AND BECOMES A COLUMN.
 *
 * The bottom sheet (`sheet.tsx`) is a PHONE answer to a real problem: a map
 * is the screen, and everything else has to ride over it without taking the
 * map away. On a desktop window that trade is not needed - there is width
 * going spare on the left - and the sheet's cost shows: it covers the
 * bottom third of a 768-tall window, the list is read three lines at a time,
 * and reaching the fourth place means dragging a sheet up over the very map
 * the places are on.
 *
 * SO IT IS THE SAME CONTENT, NOT A SECOND COPY OF IT. The panel is handed
 * the sheet's own header and the sheet's own body, and where the panel is
 * drawn the sheet is NOT. Two surfaces listing the same places, each with
 * its own idea of what is selected, is the failure this is written to avoid.
 *
 * AND IT SITS BESIDE THE MAP, NOT ON IT. A panel floating over the map would
 * cover the credit in the bottom left, which Esri's and OpenStreetMap's
 * licences both require to be legible, and would hide whatever pins are
 * under it with no way to get at them. As a column, the map simply gets the
 * rest of the width.
 *
 * THIS IS NOT THE APP'S NAVIGATION RAIL. That is `Shell.tsx`, it is the way
 * between tabs, and it stays exactly where it is, to the left of this. This
 * panel belongs to the Map tab and holds what is ON the map.
 */

import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
/*
  ChevronLeft/Right, not the Panel glyphs that say this exactly. Node's
  CJS named-export detection does not find every name in lucide's bundle,
  and an icon that imports in the browser and throws in the test runner is
  a dependency on which build happened to load. These two are already
  imported elsewhere in this app and are known to resolve in both.
*/
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { color, gutter, shadow } from '../../theme/index.ts';
import { Label } from '../../components/Type.tsx';
import { MapSheet, type SheetStop } from './sheet.tsx';
import { t } from '../../i18n/locale.ts';

/**
 * The window width from which the column replaces the sheet.
 *
 * 1000, which is the app's navigation rail (88) plus this panel plus a map
 * that still keeps more of the window than the panel does. Below it the
 * sheet is the better answer and nothing changes.
 *
 * A WIDTH NOBODY HAS MEASURED YET IS NOT A WIDE SCREEN. `useWindowDimensions`
 * reports 0 before the first layout, and this is phone-first: an unmeasured
 * window gets the sheet, so the worst case is a sheet for one frame on a
 * desktop rather than a column that appears and vanishes on every phone.
 */
export const SIDE_PANEL_AT = 1000;

/**
 * 360, and the number was measured rather than picked.
 *
 * At 330 the content written for a phone-width sheet did not fit: the
 * health score on each row of the places list was cut by the panel's own
 * edge, and every chip row ended mid-word. 360 is the width at which a
 * place's name, its line of detail and its score sit in one row with the
 * gutter the rest of the app uses on both sides.
 */
export const SIDE_PANEL_WIDTH = 360;

/** The strip left behind when it is folded away, which is one button wide. */
export const SIDE_PANEL_FOLDED = 52;

export const usesSidePanel = (windowWidth: number): boolean => windowWidth >= SIDE_PANEL_AT;

export interface MapSidePanelProps {
  /** The search box. It moves in here rather than floating over a map it no longer covers. */
  search: React.ReactNode;
  /** The sheet's header: the tapped pin's card, or the line that counts what is on the map. */
  header: React.ReactNode;
  /** The sheet's body: the list of places, or the quests. */
  children: React.ReactNode;
  open: boolean;
  onOpen: (next: boolean) => void;
}

export function MapSidePanel({ search, header, children, open, onOpen }: MapSidePanelProps) {
  const fold = (
    <Pressable
      onPress={() => onOpen(!open)}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={open
        ? t({ en: 'Fold the list away and widen the map', th: 'พับรายการเก็บ ให้แผนที่กว้างขึ้น', zh: '收起列表，放大地图' })
        : t({ en: 'Show the list of places', th: 'แสดงรายการสถานที่', zh: '显示地点列表' })}
      style={{
        width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
        backgroundColor: color.surface, borderWidth: 1, borderColor: color.neutral300,
      }}
    >
      {open
        ? <ChevronLeft size={18} color={color.brand} />
        : <ChevronRight size={18} color={color.brand} />}
    </Pressable>
  );

  if (!open) {
    /*
      FOLDED IS A STRIP, NOT NOTHING. A panel that vanishes leaves no way
      back to itself: the button that brings it back has to still be on
      screen, and it has to be where the panel was.
    */
    return (
      <View style={{
        width: SIDE_PANEL_FOLDED, paddingTop: 12, alignItems: 'center',
        backgroundColor: color.surface, borderRightWidth: 1, borderRightColor: color.neutral300,
      }}>
        {fold}
      </View>
    );
  }

  return (
    <View style={{
      width: SIDE_PANEL_WIDTH, backgroundColor: color.surface,
      borderRightWidth: 1, borderRightColor: color.neutral300, ...shadow.sm,
    }}>
      {/*
        The search box first, the way it is first on the map it replaces.
        Its suggestions are absolutely positioned inside it, so they hang
        over the panel's own content rather than pushing it down the page.
      */}
      <View style={{ paddingTop: 10, zIndex: 40 }}>{search}</View>

      <View style={{
        flexDirection: 'row', alignItems: 'center', gap: 8,
        paddingHorizontal: gutter, paddingBottom: 8,
      }}>
        <Label size={10} tracking={0.12} colour={color.neutral600} style={{ flex: 1 }}>
          {t({ en: 'ON THIS MAP', th: 'บนแผนที่นี้', zh: '本图所示' })}
        </Label>
        {fold}
      </View>

      <View style={{ borderTopWidth: 1, borderTopColor: color.neutral200 }}>{header}</View>

      {/*
        The body scrolls and the header does not, which is the one thing the
        sheet could not do: there, the card and the list moved together.
      */}
      <ScrollView
        style={{ flex: 1 }}
        /*
          `width: '100%'` is load-bearing. A scroll view's content does not
          shrink by default, so a row written for a phone-width sheet laid
          itself out at its natural width and hung off the right edge of the
          column - which is how the score on every row of the places list
          came to be cut in half.
        */
        contentContainerStyle={{ width: '100%', paddingBottom: 24 }}
      >
        {children}
      </ScrollView>
    </View>
  );
}

/**
 * EITHER THE COLUMN OR THE SHEET, decided in one place.
 *
 * The screen asks for "the rest of the Map tab" and gets whichever shape
 * the window can carry. Written here rather than as a branch in
 * `MapScreen.tsx` so that the two shapes cannot drift: the header and the
 * body are passed in once, and there is no second call site where one of
 * them could be forgotten.
 */
export function MapAside(props: {
  wide: boolean;
  search: React.ReactNode;
  header: React.ReactNode;
  /**
   * THE ROUTE PLANNER, WHICH TAKES THE WHOLE SURFACE WHILE IT IS OPEN.
   *
   * Not a third thing beside the card and the list: planning a route IS
   * what the traveller is doing, and leaving the list of places underneath
   * it would put two scrollable things in one narrow column with the one
   * being used on top. Closing it brings the list straight back - nothing
   * about it was thrown away.
   */
  plan: React.ReactNode;
  children: React.ReactNode;
  open: boolean;
  onOpen: (next: boolean) => void;
  frame: number;
  topClear: number;
  stop: SheetStop;
  onStop: (stop: SheetStop) => void;
  onPeek: (height: number) => void;
  /** What the raised Sparks button covers at the foot of the sheet. The column has no bar under it. */
  foot: number;
}) {
  const header = props.plan ?? props.header;
  const body = props.plan ? null : props.children;
  if (props.wide) {
    return (
      <MapSidePanel search={props.search} header={header} open={props.open} onOpen={props.onOpen}>
        {body}
      </MapSidePanel>
    );
  }
  return (
    <MapSheet
      frame={props.frame}
      topClear={props.topClear}
      stop={props.stop}
      onStop={props.onStop}
      onPeek={props.onPeek}
      foot={props.foot}
      header={header}
    >
      {body}
    </MapSheet>
  );
}
