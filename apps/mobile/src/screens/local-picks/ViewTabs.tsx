/**
 * The two halves of Local Picks, as tabs: the island's own businesses, and
 * technology for the community.
 *
 * Owner's call, 22 December: technology gets its own tab rather than a heading
 * under all 96 places, where nobody scrolled to it. It stays a tab and never
 * becomes a category chip, because what it shows is a paid placement. A chip
 * would put a partner among Food and Stay, where it reads as a recommendation.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import { Cpu, Store, type LucideIcon } from 'lucide-react-native';
import { color, shadow } from '../../theme/index.ts';
import { Heading } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';

export type LocalPicksView = 'shops' | 'tech';

const TABS: ReadonlyArray<{ key: LocalPicksView; icon: LucideIcon; label: () => string }> = [
  { key: 'shops', icon: Store, label: () => t({ en: 'Local shops', th: 'ร้านในพื้นที่', zh: '本地商家' }) },
  { key: 'tech', icon: Cpu, label: () => t({ en: 'Technology for the community', th: 'เทคโนโลยีเพื่อชุมชน', zh: '社区科技' }) },
];

export function ViewTabs({ value, onChange }: { value: LocalPicksView; onChange: (next: LocalPicksView) => void }) {
  return (
    <View accessibilityRole="tablist" style={[shadow.card, { marginTop: 16, flexDirection: 'row', padding: 4, borderRadius: 26, backgroundColor: '#FFFFFF', gap: 4 }]}>
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const active = tab.key === value;
        return (
          <Pressable
            key={tab.key}
            onPress={() => onChange(tab.key)}
            accessibilityRole="tab"
            accessibilityLabel={tab.label()}
            accessibilityState={{ selected: active }}
            style={({ pressed }) => ({
              flex: 1, minHeight: 44, paddingHorizontal: 10, borderRadius: 22,
              backgroundColor: active ? color.brand : 'transparent',
              flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
              opacity: pressed ? 0.76 : 1,
            })}
          >
            <Icon size={18} color={active ? '#FFFFFF' : '#00A4B8'} strokeWidth={2} />
            <Heading size={14} colour={active ? '#FFFFFF' : color.text} numberOfLines={1}>{tab.label()}</Heading>
          </Pressable>
        );
      })}
    </View>
  );
}
