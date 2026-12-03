/**
 * The smaller sections: the marketplace card, the bus and the board (each
 * fetching its own data so that Home owns one request for it), and the head
 * every section's title sits in.
 */

import { Pressable, View } from 'react-native';
import { type AreaKey, strings } from '@chivago/core';
import { useArea } from '../../state/area.ts';
import { areaWords } from '../../i18n/area-words.ts';
import { BoardFeed } from '../../components/BoardFeed.tsx';
import { BusStrip } from '../../components/BusStrip.tsx';
import { SeaAndSkyCard } from '../../components/SeaAndSky.tsx';
import { DebrisReportCard } from '../../components/DebrisReportCard.tsx';
import { ChevronRight, Ticket } from 'lucide-react-native';
import { api } from '../../api/client.ts';
import { useAsync } from '../../state/store.tsx';
import { color, gutter, radius, shadow } from '../../theme/index.ts';
import { tint } from '@chivago/tokens';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';

/**
 * The travel marketplace, as a card under the places.
 *
 * Its icon is on a flat tint, not green: a deal is something to spend points
 * on, not something a host verified.
 */
export function MarketPromoCard({ onOpenMarket }: { onOpenMarket: () => void }) {
  const area = useArea();
  return (
    <View style={{ paddingTop: 20, paddingHorizontal: gutter }}>
      <Pressable
        onPress={onOpenMarket}
        accessibilityRole="button"
        accessibilityLabel={t(strings.market.context)}
        style={[
          shadow.card,
          {
            backgroundColor: color.surface, borderRadius: radius.md, padding: 16,
            borderWidth: 1, borderColor: color.neutral300,
            flexDirection: 'row', alignItems: 'center', gap: 12,
          },
        ]}
      >
        <View
          style={{
            width: 48, height: 48, borderRadius: radius.md,
            backgroundColor: tint.peach.fill, alignItems: 'center', justifyContent: 'center',
          }}
        >
          <Ticket size={24} color={tint.peach.ink} strokeWidth={2} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Label size={9} tracking={0.12} colour={color.brand}>
              {t({ en: 'TRAVEL MARKETPLACE', th: 'ตลาดสิทธิพิเศษ', zh: '旅行优惠市集' })}
            </Label>
            <View style={{ backgroundColor: color.goldSoft, paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.lg }}>
              <Label size={9} tracking={0.04} colour={color.goldDeep}>{t({ en: 'NEW', th: 'ใหม่', zh: '新' })}</Label>
            </View>
          </View>
          <Heading size={15} tracking={-0.3} style={{ marginTop: 2 }}>
            {t({ en: 'Redeem local deals and perks', th: 'แลกสิทธิพิเศษร้านค้าชุมชน', zh: '兑换本地商家的优惠' })}
          </Heading>
          <Body size={13} colour={color.neutral700} style={{ marginTop: 2 }}>
            {t(areaWords(area).perksBody)}
          </Body>
        </View>
        <ChevronRight size={18} color={color.brand} strokeWidth={2.2} />
      </Pressable>
    </View>
  );
}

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

/** The area's board, fetched here so Home owns one request for it. */
export function Board({ areaKey, onOpenPlace }: { areaKey: string; onOpenPlace: (placeId: string) => void }) {
  const board = useAsync(() => api.board(areaKey), [areaKey]);
  return (
    <BoardFeed
      entries={board.data?.entries ?? null}
      loading={board.loading}
      error={board.error}
      onRetry={board.reload}
      onOpenPlace={onOpenPlace}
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
 * The sea and the sky, then the rubbish report beneath them. The report card
 * draws itself only where somebody reads the reports, so it comes with its
 * opener or not at all.
 */
export function SeaAndShore({ areaKey, onOpenDebrisReport }: { areaKey: AreaKey; onOpenDebrisReport?: () => void }) {
  return (
    <View style={{ paddingHorizontal: gutter }}>
      <SeaAndSkyCard area={areaKey} />
      {onOpenDebrisReport ? <DebrisReportCard onOpen={onOpenDebrisReport} /> : null}
    </View>
  );
}
