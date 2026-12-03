/**
 * The Map tab's header: the greeting, the area's name, the logo, the
 * profile, the map-or-list switch, and the points card under them.
 */

import { Image, Pressable, Text, View } from 'react-native';
import { ChevronRight, LayoutGrid, List } from 'lucide-react-native';
import chivagoLogo from '../../../assets/chivago-logo.png';
import { greetingFor, strings, type Balances } from '@chivago/core';
import { useArea } from '../../state/area.ts';
import { gutter } from '../../theme/index.ts';
import { Heading, Label } from '../../components/Type.tsx';
import { IconButton } from '../../components/Button.tsx';
import { TravelHeroBackdrop } from '../../components/Shell.tsx';
import type { MapMode } from '../../components/SamuiMap.tsx';
import { WaveSymbolBadge } from '../../components/MarineEmblem.tsx';
import { ProfileButton } from '../../components/ProfileButton.tsx';
import { t } from '../../i18n/locale.ts';
import { formatInteger } from '../../i18n/format.ts';

export function MapHeader({
  balances, mode, onToggleMode, onOpenWallet, onOpenProfile,
}: {
  balances: Balances; mode: MapMode;
  onToggleMode: () => void; onOpenWallet: () => void;
  onOpenProfile?: () => void;
}) {
  const area = useArea();
  return (
    <View
      style={{
        backgroundColor: '#097097',
        borderBottomLeftRadius: 32,
        borderBottomRightRadius: 32,
        paddingHorizontal: gutter,
        paddingTop: 20,
        paddingBottom: 20,
        shadowColor: '#00263E',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.18,
        shadowRadius: 12,
        elevation: 4,
        overflow: 'hidden',
      }}
    >
      <TravelHeroBackdrop compact focalPoint="right" />

      {/* Row 1: Greeting & Area Name on Left, ChivarGo Logo + Profile on Right (matching Home screen) */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#D5F6FF', fontSize: 12, fontWeight: '500', letterSpacing: 1.8, textTransform: 'uppercase' }}>
            {t(greetingFor(new Date()))}
          </Text>
          <Heading size={28} colour="#FFFFFF" style={{ marginTop: 4, fontWeight: '800' }}>
            {t(area.name)}
          </Heading>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Image
            source={chivagoLogo}
            resizeMode="contain"
            accessibilityLabel="ChivarGo"
            style={{ width: 68, height: 48 }}
          />

          <ProfileButton onPress={onOpenProfile} />

          <IconButton
            inverted
            onPress={onToggleMode}
            accessibilityLabel={mode === 'map'
              ? t({ en: 'Switch to list view', th: 'สลับไปมุมมองรายการ', zh: '切换到列表视图' })
              : t({ en: 'Switch to map view', th: 'สลับไปมุมมองแผนที่', zh: '切换到地图视图' })}
          >
            {mode === 'map'
              ? <List size={16} color="#FFFFFF" strokeWidth={2} />
              : <LayoutGrid size={16} color="#FFFFFF" strokeWidth={2} />}
          </IconButton>
        </View>
      </View>

      {/* Row 2: Floating Card "คลื่นลมวันนี้" */}
      <Pressable
        onPress={onOpenWallet}
        accessibilityRole="button"
        accessibilityLabel={
          `${formatInteger(balances.green)} ${t(strings.common.greenPoints)}, `
          + `${t(strings.common.greenPointsNote)}. `
          + `${formatInteger(balances.trip)} ${t(strings.common.tripPoints)}, `
          + `${t(strings.common.tripPointsNote)}. ${t({ en: 'Open wallet.', th: 'เปิดกระเป๋าแต้ม', zh: '打开钱包。' })}`
        }
        style={{
          marginTop: 16,
          backgroundColor: '#FFFFFF',
          borderRadius: 20,
          paddingVertical: 10,
          paddingHorizontal: 14,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderWidth: 1,
          borderColor: '#D8ECF5',
          shadowColor: '#002C45',
          shadowOffset: { width: 0, height: 3 },
          shadowOpacity: 0.12,
          shadowRadius: 6,
          elevation: 3,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <WaveSymbolBadge size={40} />
          <View>
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#004B7E' }}>
              {t({ en: 'Your points', th: 'แต้มของคุณ', zh: '你的积分' })}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 3 }}>
                <Heading size={16} colour="#004B7E" style={{ fontWeight: '800' }}>
                  {formatInteger(balances.green)}
                </Heading>
                <Label size={10} tracking={0.1} colour="#006EA8" style={{ fontWeight: '700' }}>
                  {t(strings.wallet.green)}
                </Label>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 3 }}>
                <Heading size={13} colour="#396184" style={{ fontWeight: '700' }}>
                  {formatInteger(balances.trip)}
                </Heading>
                <Label size={9} tracking={0.1} colour="#52749D" style={{ fontWeight: '600' }}>
                  {t(strings.wallet.trip)}
                </Label>
              </View>
            </View>
          </View>
        </View>

        <ChevronRight size={18} color="#006EA8" strokeWidth={2.4} />
      </Pressable>
    </View>
  );
}
