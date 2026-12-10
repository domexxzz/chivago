/**
 * The three ways to look at an island that has a drawing: the map, the
 * drawn island, and the wind and current.
 */

import { Pressable, View } from 'react-native';
import { Waves } from 'lucide-react-native';
import { color, gutter } from '../../theme/index.ts';
import { Body } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';
import type { CoastalDriftPoint } from '../../components/coastal-drift.ts';

export type MapChoice = 'map' | 'island' | 'drift';

export function ViewChoice({ activeMapChoice, setMapChoice, setSelectedDriftPoint }: {
  activeMapChoice: MapChoice;
  setMapChoice: (choice: MapChoice) => void;
  setSelectedDriftPoint: (point: CoastalDriftPoint | null) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginHorizontal: gutter, marginBottom: 8 }}>
      {([
        ['map', t({ en: 'Map', th: 'แผนที่', zh: '地图' })],
        ['island', t({ en: 'The island', th: 'มุมเกาะ', zh: '岛屿视角' })],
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
        ['drift', t({ en: 'Wind & current', th: 'ลมและกระแสน้ำ', zh: '风与洋流' })],
      ] as const).map(([value, label]) => (
        <Pressable
          key={String(value)}
          onPress={() => { setMapChoice(value); setSelectedDriftPoint(null); }}
          accessibilityRole="button"
          accessibilityState={{ selected: activeMapChoice === value }}
          accessibilityLabel={label}
          style={{
            minHeight: 38, paddingVertical: 7, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1,
            flexDirection: 'row', alignItems: 'center', gap: 6,
            borderColor: activeMapChoice === value ? color.brand : '#D1E8EE',
            backgroundColor: activeMapChoice === value ? color.brand : color.surface,
          }}
        >
          {value === 'drift' ? <Waves size={15} color={activeMapChoice === value ? color.surface : color.brand} /> : null}
          <Body size={13} colour={activeMapChoice === value ? color.surface : color.neutral800}>{label}</Body>
        </Pressable>
      ))}
    </View>
  );
}
