/**
 * The Map tab's header: the area's name, the map-or-list switch and the
 * profile. One row.
 *
 * IT USED TO BE A HERO. A blue band with the greeting, the logo and a points
 * card under them, sticky, 165px of a 844px phone before the map began -
 * and the map is what somebody opens this tab for. The points card was the
 * same two numbers Home already shows (home/carrying.tsx), so it went there
 * rather than nowhere; Home is where progress lives.
 *
 * `floating` is the map: the row sits over the map, so each control carries
 * its own surface and the gaps between them stay see-through. Without it
 * (the list) the row is ordinary page chrome.
 */

import { View } from 'react-native';
import { LayoutGrid, List, MapPin } from 'lucide-react-native';
import { useArea } from '../../state/area.ts';
import { color, gutter, shadow } from '../../theme/index.ts';
import { Heading } from '../../components/Type.tsx';
import { IconButton } from '../../components/Button.tsx';
import type { MapMode } from '../../components/SamuiMap.tsx';
import { ProfileButton } from '../../components/ProfileButton.tsx';
import { t } from '../../i18n/locale.ts';

export function MapHeader({
  mode, onToggleMode, onOpenProfile, floating = false,
}: {
  mode: MapMode;
  onToggleMode: () => void;
  onOpenProfile?: () => void;
  floating?: boolean;
}) {
  const area = useArea();
  return (
    <View
      pointerEvents="box-none"
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 10,
        paddingHorizontal: gutter, paddingTop: 12, paddingBottom: floating ? 8 : 12,
        backgroundColor: floating ? 'transparent' : color.bg,
      }}
    >
      <View
        accessibilityRole="header"
        style={{
          flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6,
          minHeight: 40, paddingHorizontal: 14, borderRadius: 999,
          backgroundColor: color.surface,
          ...(floating ? shadow.sm : null),
        }}
      >
        <MapPin size={16} color={color.brand} strokeWidth={2.2} />
        <Heading size={16} colour={color.text} style={{ fontWeight: '800', flexShrink: 1 }}>
          {t(area.name)}
        </Heading>
      </View>

      <View style={{ flex: 1 }} pointerEvents="none" />

      <View style={{ borderRadius: 999, ...(floating ? shadow.sm : null) }}>
        <IconButton
          onPress={onToggleMode}
          accessibilityLabel={mode === 'map'
            ? t({ en: 'Switch to list view', th: 'สลับไปมุมมองรายการ', zh: '切换到列表视图' })
            : t({ en: 'Switch to map view', th: 'สลับไปมุมมองแผนที่', zh: '切换到地图视图' })}
        >
          {mode === 'map'
            ? <List size={16} color={color.text} strokeWidth={2} />
            : <LayoutGrid size={16} color={color.text} strokeWidth={2} />}
        </IconButton>
      </View>

      <View style={{ borderRadius: 999, ...(floating ? shadow.sm : null) }}>
        <ProfileButton onPress={onOpenProfile} tone="light" />
      </View>
    </View>
  );
}
