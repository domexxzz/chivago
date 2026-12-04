/**
 * The Map tab's header: the bar every tab shares (components/TopBar.tsx),
 * with the Map's one control of its own - the map-or-list switch - in the
 * slot the bar keeps for it, between the area and the language.
 *
 * IT USED TO BE A HERO. A blue band with the greeting, the logo and a points
 * card under them, sticky, 165px of a 844px phone before the map began -
 * and the map is what somebody opens this tab for. The points card was the
 * same two numbers the wallet shows, and the Wallet door on Home is one tap
 * from it, so it went rather than moved.
 *
 * Then it was a row of its own: the area as a heading nobody could press,
 * the switch and the profile, and no language at all. The area is a button
 * now, as it is on every tab, and the language is where it is everywhere.
 *
 * `floating` is the map: the row sits over the map, so each control carries
 * its own surface and the gaps between them stay see-through. Without it
 * (the list) the bar is ordinary page chrome.
 *
 * THE OPEN LIST IS MapScreen's (`panel`, `onPanel`), for two reasons. The
 * list view has to close it when the page scrolls, as every tab does. And
 * over the map, the sheet comes after the bar and paints over it - so while
 * a list hangs from the bar, MapScreen lifts the bar's row above the sheet,
 * or a sheet pulled up to half covers the very list it was opened to read.
 * Only while a list is open: the rest of the time the sheet pulled to full
 * should still cover the rows under the bar.
 */

import { View } from 'react-native';
import { LayoutGrid, List } from 'lucide-react-native';
import { color, shadow } from '../../theme/index.ts';
import { IconButton } from '../../components/Button.tsx';
import type { MapMode } from '../../components/SamuiMap.tsx';
import { TopBar, type TopBarPanel } from '../../components/TopBar.tsx';
import { t } from '../../i18n/locale.ts';

export function MapHeader({
  mode, onToggleMode, onOpenProfile, floating = false, panel, onPanel,
}: {
  mode: MapMode;
  onToggleMode: () => void;
  onOpenProfile?: () => void;
  floating?: boolean;
  /** The bar's open list, held by MapScreen (see `useTopBarPanel`). */
  panel?: TopBarPanel;
  onPanel?: (next: TopBarPanel) => void;
}) {
  return (
    <TopBar
      floating={floating}
      panel={panel}
      onPanel={onPanel}
      onOpenProfile={onOpenProfile}
      action={(
        <View style={{ borderRadius: 999, ...(floating ? shadow.sm : null) }}>
          {/* 40, not 44: the area's name needs the room, and IconButton's hitSlop keeps the target. */}
          <IconButton
            size={40}
            onPress={onToggleMode}
            accessibilityLabel={mode === 'map'
              ? t({ en: 'Switch to list view', th: 'สลับไปมุมมองรายการ', zh: '切换到列表视图' })
              : t({ en: 'Switch to map view', th: 'สลับไปมุมมองแผนที่', zh: '切换到地图视图' })}
          >
            {mode === 'map'
              ? <List size={17} color={color.text} strokeWidth={2} />
              : <LayoutGrid size={17} color={color.text} strokeWidth={2} />}
          </IconButton>
        </View>
      )}
    />
  );
}
