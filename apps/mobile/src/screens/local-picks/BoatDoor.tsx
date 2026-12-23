/**
 * The boats and piers, on Local Picks, and the door to not missing the last one.
 *
 * They were the last block on Home until 24 December, when the owner gave that
 * place to the community's activities. They stand above the list of shops and
 * not under "Getting around" at the end of it: on an island the boat is the
 * only way in, and ninety places down is not where anybody finds that out.
 *
 * ONLY WHERE THERE IS A PIER. `piersIn` is a shipped fact, checked with no
 * request, so an area nobody has surveyed shows no row rather than an empty one.
 *
 * WHAT IT DELIBERATELY DOES NOT DO is name a time. It is the line somebody
 * reads at a glance and plans their afternoon around, and the times this app
 * holds were read off a page that dates itself to 2022 (docs/85 §18). A row
 * cannot carry that caveat, so it carries none of the authority either: it
 * says how much is known and sends the reader to the screen that says who said
 * it and when.
 *
 * THE LINE IS DERIVED, NOT WRITTEN. It used to read "Sailing times are not
 * written down yet" as a fixed string, and on 12 Dec 2026 that sentence went
 * on being shown for hours after the timetable landed. Anything this row says
 * about how much is known comes from the seed it is describing.
 */

import { Pressable, View } from 'react-native';
import { ChevronRight, Ship } from 'lucide-react-native';
import { crossingsIn, piersIn, statedSailings, type AreaKey } from '@chivago/core';
import { BackDoor } from '../../components/BackDoor.tsx';
import { Body, Label } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';
import { color } from '../../theme/index.ts';

/** What somebody types when it is the boat they are after. */
const BOAT_WORDS = ['boats and piers', 'ferry', 'เรือ', 'ท่าเรือ', '船班与码头'];
export const boatMatches = (query: string): boolean => !query || BOAT_WORDS.some((word) => word.includes(query));

export function BoatDoor({ areaKey, onOpen, onBack }: { areaKey: AreaKey; onOpen?: () => void; onBack?: () => void }) {
  const piers = piersIn(areaKey);
  if (piers.length === 0 || !onOpen) return null;

  const rounds = crossingsIn(areaKey)
    .reduce((n, c) => n + statedSailings(c).length, 0);

  return (
    <View style={{ paddingBottom: 14 }}>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={t({ en: 'Boats and piers', th: 'เรือและท่าเรือ', zh: '船班与码头' })}
        style={({ pressed }) => ({
          flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64,
          backgroundColor: pressed ? color.brandSoft : color.surface,
          borderRadius: 20, paddingHorizontal: 16, paddingVertical: 12,
        })}
      >
        <Ship size={22} color={color.brand} strokeWidth={2.2} />
        <View style={{ flex: 1, flexShrink: 1 }}>
          <Label>{t({ en: 'Boats and piers', th: 'เรือและท่าเรือ', zh: '船班与码头' })}</Label>
          <Body size={13} colour={color.neutral700} numberOfLines={2} style={{ marginTop: 2 }}>
            {rounds === 0
              ? t({
                  en: 'Sailing times are not written down yet. The pier is.',
                  th: 'เวลารอบเรือยังไม่ได้จด แต่รู้ตำแหน่งท่าเรือแล้ว',
                  zh: '班次时间尚未记录，但码头位置已知。',
                })
              : t({
                  en: `${rounds} sailings written down. Open for the times and who said so.`,
                  th: `มีรอบเรือที่จดไว้ ${rounds} รอบ กดดูเวลาและว่าใครบอก`,
                  zh: `已记录 ${rounds} 个班次。点开查看时间和消息来源。`,
                })}
          </Body>
        </View>
        <ChevronRight size={18} color={color.neutral400} strokeWidth={2} />
      </Pressable>
      <BackDoor areaKey={areaKey} onOpen={onBack} />
    </View>
  );
}
