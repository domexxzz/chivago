/**
 * The smaller sections: the bus (fetching its own data so that Home owns one
 * request for it), the rubbish report, and the head every section's title
 * sits in.
 *
 * The marketplace card and the board were here. The card left Home because
 * the Deals door opens the same screen; the board moved to the Community
 * screen, beside the posts (UX review item 5). The boat was here until 24
 * December and is on Local Picks now (`local-picks/BoatDoor.tsx`).
 */

import { Pressable, View } from 'react-native';
import type { AreaKey } from '@chivago/core';
import { BusStrip } from '../../components/BusStrip.tsx';
import { DebrisReportCard } from '../../components/DebrisReportCard.tsx';
import { api } from '../../api/client.ts';
import { useAsync } from '../../state/store.tsx';
import { color, gutter } from '../../theme/index.ts';
import { Heading, Label } from '../../components/Type.tsx';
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
