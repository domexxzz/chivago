/**
 * The smaller sections: the bus (fetching its own data so that Home owns one
 * request for it), the rubbish report, and the head every section's title
 * sits in.
 *
 * The marketplace card and the board were here. The card left Home because
 * the Deals door opens the same screen; the board moved to the Community
 * screen, beside the posts (UX review item 5).
 */

import { Pressable, View } from 'react-native';
import { ChevronRight, Ship } from 'lucide-react-native';
import { piersIn, type AreaKey } from '@chivago/core';
import { BusStrip } from '../../components/BusStrip.tsx';
import { DebrisReportCard } from '../../components/DebrisReportCard.tsx';
import { api } from '../../api/client.ts';
import { useAsync } from '../../state/store.tsx';
import { color, gutter } from '../../theme/index.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';

/** What runs to this area, fetched here so Home owns one request for it. */
export function Bus({ areaKey, onToast }: { areaKey: AreaKey; onToast?: (m: string) => void }) {
  const transit = useAsync(() => api.transit(areaKey), [areaKey]);
  return (
    <BusStrip
      areaKey={areaKey}
      routes={transit.data?.routes ?? null}
      campus={transit.data?.campus ?? null}
      loading={transit.loading}
      error={transit.error}
      onToast={onToast}
    />
  );
}

/**
 * THE BOAT, BESIDE THE BUS, AND ONLY WHERE THERE IS A PIER.
 *
 * It sits in the "how to get here" part of Home because on an island that is
 * exactly what it is - there is no other way to Ko Sichang. The bus strip
 * above draws nothing in an area with no route, and this follows the same
 * rule: `piersIn` is a shipped fact, checked with no request, so an area
 * nobody has surveyed shows no row rather than an empty one.
 *
 * WHAT IT DELIBERATELY DOES NOT DO is name a time. The sailings are not
 * written down yet (docs/87, the 18-20 December trip), and a row on Home is
 * the worst place to guess at one - it is the line somebody reads at a glance
 * and plans their afternoon around. So the row says what it has, which today
 * is the pier, and the screen behind it says the rest in the server's own
 * careful words.
 */
export function Boat({ areaKey, onOpen }: { areaKey: AreaKey; onOpen?: () => void }) {
  const piers = piersIn(areaKey);
  if (piers.length === 0 || !onOpen) return null;

  return (
    <View style={{ paddingHorizontal: gutter, paddingTop: 18 }}>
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
            {t({
              en: 'Sailing times are not written down yet. The pier is.',
              th: 'เวลารอบเรือยังไม่ได้จด แต่รู้ตำแหน่งท่าเรือแล้ว',
              zh: '班次时间尚未记录，但码头位置已知。',
            })}
          </Body>
        </View>
        <ChevronRight size={18} color={color.neutral400} strokeWidth={2} />
      </Pressable>
    </View>
  );
}

/** A section's title, and the reference's "See all" beside it when there is a place to go. */
export function SectionHead({
  en, th, zh, note, onSeeAll,
}: { en: string; th: string; zh?: string; note?: string; onSeeAll?: () => void }) {
  return (
    <View style={{ paddingHorizontal: gutter, paddingBottom: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <View>
        <Heading size={20} colour={color.text}>{t({ en, th, zh })}</Heading>
        {note ? <Label size={10} tracking={0.08} colour={color.brand} style={{ marginTop: 2 }}>{note}</Label> : null}
      </View>
      {onSeeAll ? (
        <Pressable onPress={onSeeAll} accessibilityRole="button" accessibilityLabel={`${t({ en: 'See all', th: 'ดูทั้งหมด', zh: '查看全部' })}: ${t({ en, th, zh })}`} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Label size={11} tracking={0.08} colour={color.brand} style={{ fontWeight: '600' }}>{t({ en: 'See all', th: 'ดูทั้งหมด', zh: '查看全部' })}</Label>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * The rubbish report. The sea and sky that sat above it are behind the
 * weather mark in the bar now (docs/86); the report draws itself only where
 * somebody reads the reports, so it comes with its opener or not at all.
 */
export function Shore({ onOpenDebrisReport }: { onOpenDebrisReport?: () => void }) {
  if (!onOpenDebrisReport) return null;
  return (
    <View style={{ paddingHorizontal: gutter }}>
      <DebrisReportCard onOpen={onOpenDebrisReport} />
    </View>
  );
}
