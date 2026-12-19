/**
 * The four ways to look at an island that has a drawing: its places, its
 * quests, the road map, and the wind and current. One at a time - places and
 * quests on one map covered each other.
 */

import { Pressable, View } from 'react-native';
import { Waves } from 'lucide-react-native';
import { color, gutter } from '../../theme/index.ts';
import { Body } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';
import type { CoastalDriftPoint } from '../../components/coastal-drift.ts';

export type MapChoice = 'island' | 'quests' | 'map' | 'drift';

export function ViewChoice({ activeMapChoice, setMapChoice, setSelectedDriftPoint }: {
  activeMapChoice: MapChoice;
  setMapChoice: (choice: MapChoice) => void;
  setSelectedDriftPoint: (point: CoastalDriftPoint | null) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginHorizontal: gutter, marginBottom: 8 }}>
      {([
        ['island', t({ en: 'Places', th: 'สถานที่', zh: '地点' }), t({ en: 'Places on the island', th: 'สถานที่บนเกาะ', zh: '岛上地点' })],
        ['quests', t({ en: 'Quests', th: 'เควสต์', zh: '任务' }), t({ en: 'Quests on the island', th: 'เควสต์บนเกาะ', zh: '岛上任务' })],
        ['map', t({ en: 'Map', th: 'แผนที่', zh: '地图' }), t({ en: 'Road map', th: 'แผนที่ถนน', zh: '道路地图' })],
        /*
          IT WAS CALLED "พยากรณ์ขยะลอย" - a forecast of floating
          rubbish - and that is not what the run computes. Its own
          `seeding` field says so: "uniform offshore grid; no
          observed debris mass". The particles start on an even grid
          offshore, not from rubbish anybody saw, so the answer is
          about where the current puts floating things ashore. That
          is a question about the sea, and it is one this model can
          honestly answer.
        */
        ['drift', t({ en: 'Current', th: 'กระแสน้ำ', zh: '洋流' }), t({ en: 'Wind & current', th: 'ลมและกระแสน้ำ', zh: '风与洋流' })],
      ] as const).map(([value, label, spoken]) => (
        <Pressable
          key={String(value)}
          onPress={() => { setMapChoice(value); setSelectedDriftPoint(null); }}
          accessibilityRole="button"
          accessibilityState={{ selected: activeMapChoice === value }}
          accessibilityLabel={spoken}
          style={{
            minHeight: 44, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1,
            flexDirection: 'row', alignItems: 'center', gap: 6,
            // Not the brand blue: that is the colour of the sea this sits on, and the chosen chip vanished into it.
            borderColor: activeMapChoice === value ? color.surface : '#D1E8EE',
            backgroundColor: activeMapChoice === value ? color.brandDeep : color.surface,
          }}
        >
          {value === 'drift' ? <Waves size={15} color={activeMapChoice === value ? color.surface : color.brand} /> : null}
          <Body size={14} style={{ fontWeight: '700' }} colour={activeMapChoice === value ? color.surface : color.neutral800}>{label}</Body>
        </Pressable>
      ))}
    </View>
  );
}
