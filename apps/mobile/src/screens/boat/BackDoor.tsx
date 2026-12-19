/**
 * The door to "when do I leave for the boat back", on Home and on the boats page.
 *
 * It names no time: Home's boat row says why (home/sections.tsx). Drawn only
 * where somebody has stated a sailing off the island.
 */
import { Pressable, View } from 'react-native';
import { ChevronRight, Clock } from 'lucide-react-native';
import { crossingsIn, piersIn, wayBack, type AreaKey } from '@chivago/core';
import { Body, Label } from '../../components/Type.tsx';
import { color } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';

export function BackDoor({ areaKey, onOpen }: { areaKey: AreaKey; onOpen?: () => void }) {
  if (!onOpen || wayBack(crossingsIn(areaKey), piersIn(areaKey)) === null) return null;
  const title = t({ en: 'Do not miss the boat back', th: 'ไม่ตกเรือกลับ', zh: '别错过返程船' });
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={title} onPress={onOpen}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, marginTop: 10, borderRadius: 20,
        paddingHorizontal: 16, paddingVertical: 12, backgroundColor: pressed ? color.brandSoft : color.surface,
      })}
    >
      <Clock size={22} color={color.brand} strokeWidth={2.2} />
      <View style={{ flex: 1 }}>
        <Label>{title}</Label>
        <Body size={13} colour={color.neutral700} style={{ marginTop: 2 }}>
          {t({ en: 'See when to leave for the pier', th: 'ดูว่าต้องออกไปท่าเรือกี่โมง', zh: '查看何时出发去码头' })}
        </Body>
      </View>
      <ChevronRight size={18} color={color.neutral400} strokeWidth={2} />
    </Pressable>
  );
}
