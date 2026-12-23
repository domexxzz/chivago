/**
 * Trip itinerary - a day the server planned.
 *
 * The prototype hard-codes six rows; the first build assembled them on the
 * client from saved places. Neither could answer the question that matters,
 * which is WHY this place at this hour. The plan now comes from
 * `POST /trip/plan`, where the traveller's profile, live air per place and
 * the quest geofences all are, and every row carries its own reason.
 *
 * The reason is the feature. A day plan nobody can argue with is a day plan
 * nobody can correct.
 */

import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import {
  strings,
  type AreaKey, type Bilingual,
  type ItineraryItem, type MonthOutlook, type PlanItem, type PriceForecast, type TripPlan,
} from '@chivago/core';
import { api } from '../api/client.ts';
import { useArea } from '../state/area.ts';
import { useAsync } from '../state/store.tsx';
import { color, gutter, layout, onFill, radius, shadow } from '../theme/index.ts';
import { tint } from '@chivago/tokens';
import { CLIPS_DOOR_CLEAR } from '../components/ClipsDoor.tsx';
import { Body, Heading, Label } from '../components/Type.tsx';
import { Tag } from '../components/Button.tsx';
import { OceanBackdrop, PushHeader } from '../components/Shell.tsx';
import { EmptyState, ErrorState, LoadingState } from '../components/States.tsx';
import { t } from '../i18n/locale.ts';
import { formatInteger } from '../i18n/format.ts';

export interface TripState {
  dayNumber: number;
  dateLabel: string;
  walkingKm: number;
  pointsToday: number;
  airLabel: string;
  items: ItineraryItem[];
}

type Energy = 'gentle' | 'moderate' | 'full';

const ENERGY_LABEL: Record<Energy, { en: string; th: string; zh?: string }> = {
  gentle: { en: 'Gentle', th: 'เบา', zh: '轻松' },
  moderate: { en: 'Moderate', th: 'ปานกลาง', zh: '适中' },
  full: { en: 'Full day', th: 'เต็มวัน', zh: '整天' },
};

export function TripScreen({
  trip, onBack, onOpenPlace, onOpenQuest, onOpenStays,
}: {
  /** Day number and date only; every row now comes from the server. */
  trip: TripState;
  onBack: () => void;
  onOpenPlace?: (id: string) => void;
  onOpenQuest?: (id: string) => void;
  /** Stays, boats and tours - where a traveller asks an operator. docs/61. */
  onOpenStays?: () => void;
}) {
  const [energy, setEnergy] = React.useState<Energy | null>(null);
  const area = useArea();
  const plan = useAsync(() => api.planTrip(energy ?? undefined, area.key), [energy, area.key]);
  const prices = useAsync(() => api.prices('stay', area.key), [area.key]);

  return (
    <View style={{ flex: 1 }}>
      <PushHeader
        context={t(strings.trip.context(trip.dayNumber, trip.dateLabel))}
        onBack={onBack}
      />

      <ScrollView showsVerticalScrollIndicator={false}>
        <EnergyPicker
          value={energy ?? plan.data?.energy ?? 'moderate'}
          onChange={setEnergy}
        />

        {/*
          The way to ask a person, near the top and hard to miss. It used to sit
          dead last - under the itinerary, the dropped list and a six-month
          price chart - which is a strange place for the one door that reaches a
          real operator. It stays OUTSIDE the plan's branch, so a plan that
          failed to load still shows it: the planner books nothing, and asking a
          person is the thing to do when the plan is not enough.
        */}
        {onOpenStays ? (
          <Pressable
            onPress={onOpenStays}
            accessibilityRole="button"
            accessibilityLabel={t(strings.ask.door)}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 12,
              marginHorizontal: gutter, marginTop: 16, padding: 14,
              borderRadius: radius.md, backgroundColor: color.brandSoft,
            }}
          >
            <View style={{ flex: 1 }}>
              <Heading size={15} colour={color.brandDeep}>{t(strings.ask.door)}</Heading>
              <Body size={13} colour={color.brand} style={{ marginTop: 4 }}>{t(strings.ask.doorSub)}</Body>
            </View>
            <ChevronRight size={20} color={color.brand} strokeWidth={2} />
          </Pressable>
        ) : null}

        {plan.loading ? <LoadingState /> : null}
        {plan.error ? <ErrorState message={plan.error} onRetry={plan.reload} /> : null}

        {plan.data ? (
          <>
            <View
              style={[shadow.card, {
                flexDirection: 'row',
                gap: 14,
                marginHorizontal: gutter,
                marginTop: 14,
                padding: 16,
                backgroundColor: color.surface,
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: '#DCEFF5',
                overflow: 'hidden',
              }]}
            >
              <OceanBackdrop subtle />
              <Stat
                label={t(strings.trip.walking)}
                value={`${plan.data.walkingKm.toFixed(1)} km`}
              />
              <Stat
                label={t(strings.trip.pointsToday)}
                value={`+${plan.data.pointsAvailable}`}
                accent
              />
              <Stat label={t({ en: 'Fares', th: 'ค่าเดินทาง', zh: '车资' })} value={`฿${plan.data.fareTHB}`} />
            </View>

            {/* The inputs, before the output: what this day was planned from. */}
            <View style={{ marginHorizontal: gutter, marginTop: 12, padding: 12, borderRadius: radius.md, backgroundColor: color.brandSoft }}>
              <Body size={13} colour={color.brandDeep}>{t(plan.data.basis)}</Body>
            </View>
            {plan.data.items.length === 0 ? (
              <EmptyState en={t(strings.trip.empty)} th={strings.trip.empty.th} />
            ) : null}

            {plan.data.items.map((item, i) => (
              <PlanRow
                key={`${item.time}-${i}`}
                item={item}
                onPress={
                  item.placeId && onOpenPlace ? () => onOpenPlace(item.placeId!)
                  : item.questId && onOpenQuest ? () => onOpenQuest(item.questId!)
                  : undefined
                }
              />
            ))}

            <Dropped dropped={plan.data.dropped} />
            <PriceOutlook data={prices.data} />
          </>
        ) : null}

        <View style={{ height: CLIPS_DOOR_CLEAR }} />
      </ScrollView>
    </View>
  );
}

/** How much walking the traveller is up for TODAY, whatever their profile says. */
function EnergyPicker({
  value, onChange,
}: { value: Energy; onChange: (e: Energy) => void }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 8,
        paddingHorizontal: gutter,
        paddingTop: 14,
      }}
    >
      {(Object.keys(ENERGY_LABEL) as Energy[]).map((key) => {
        const active = key === value;
        return (
          <Pressable
            key={key}
            onPress={() => onChange(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${t(ENERGY_LABEL[key])} day`}
            style={{
              flex: 1,
              paddingVertical: 10,
              alignItems: 'center',
              borderRadius: 22,
              borderWidth: 1,
              borderColor: active ? color.brand : '#CBE7F0',
              backgroundColor: active ? color.brand : color.surface,
            }}
          >
            <Label size={10} tracking={0.12} colour={active ? onFill.brand : color.neutral700}>
              {t(ENERGY_LABEL[key])}
            </Label>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * One row of the day.
 *
 * Transit legs are drawn quieter and indented: they are how you get there,
 * not somewhere you go, and a plan that gives a songthaew the same weight as
 * a waterfall reads as a bus timetable.
 */
function PlanRow({ item, onPress }: { item: PlanItem; onPress?: () => void }) {
  const transit = item.kind === 'transit';
  const body = (
    <View
      style={transit
        ? {
            flexDirection: 'row',
            gap: 14,
            paddingVertical: 9,
            paddingHorizontal: gutter,
            paddingLeft: gutter + 22,
            opacity: 0.72,
          }
        : [shadow.card, {
            flexDirection: 'row',
            gap: 14,
            marginHorizontal: gutter,
            marginTop: 10,
            padding: 14,
            backgroundColor: color.surface,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: '#DCEFF5',
          }]}
    >
      {/* A stop's time on a flat tint; a leg between stops stays plain, so
          the eye lands on the places and passes over the travel. */}
      <View style={{ width: 52 }}>
        {transit ? (
          <Heading size={11} colour={color.neutral600}>{item.time}</Heading>
        ) : (
          <View
            style={{
              alignSelf: 'flex-start', paddingVertical: 3, paddingHorizontal: 7,
              borderRadius: radius.sm, backgroundColor: tint.sky.fill,
            }}
          >
            <Heading size={13} colour={tint.sky.ink}>{item.time}</Heading>
          </View>
        )}
      </View>
      <View style={{ flex: 1 }}>
        <Heading size={transit ? 12 : 15} colour={transit ? color.neutral600 : color.text}>
          {transit ? `${t(item.name)} · ${item.km} km` : t(item.name)}
        </Heading>

        {/*
          Moving, waiting and paying, split apart.
          The deck promises "เวลาต่อรถ" and a total that folds the wait into
          the ride is the lie that makes a plan wrong: a twelve-minute
          songthaew is not a twelve-minute journey when it comes every eight.
        */}
        {transit ? (
          <Body size={13} colour={color.neutral600} style={{ marginTop: 2 }}>
            {[
              t({
                en: `${item.minutes - (item.waitMinutes ?? 0)} min moving`,
                th: `เดินทาง ${item.minutes - (item.waitMinutes ?? 0)} นาที`,
                zh: `行程 ${item.minutes - (item.waitMinutes ?? 0)} 分钟`,
              }),
              (item.waitMinutes ?? 0) > 0
                ? t({ en: `${item.waitMinutes} min wait`, th: `รอ ${item.waitMinutes} นาที`, zh: `等候 ${item.waitMinutes} 分钟` })
                : null,
              (item.fareTHB ?? 0) > 0 ? `฿${item.fareTHB}` : t({ en: 'free', th: 'ฟรี', zh: '免费' }),
            ].filter(Boolean).join(' · ')}
          </Body>
        ) : null}

        {/* The reason. This is the whole point of planning it server-side. */}
        <Body size={13} colour={color.neutral600} style={{ marginTop: transit ? 2 : 6 }}>
          {t(item.why)}
        </Body>

        {!transit ? (
          <View style={{ flexDirection: 'row', marginTop: 8 }}>
            <Tag points={item.isPointsRelated}>{item.tag}</Tag>
          </View>
        ) : null}
      </View>
    </View>
  );

  return onPress ? <Pressable onPress={onPress}>{body}</Pressable> : body;
}

/**
 * What the planner refused to schedule, and why.
 *
 * Leaving it out would make "we watched the air for you" unfalsifiable: a day
 * with no mention of a place looks the same whether we considered it or never
 * knew it existed.
 */
function Dropped({ dropped }: { dropped: TripPlan['dropped'] }) {
  if (dropped.length === 0) return null;
  return (
    <View style={{ paddingHorizontal: gutter, paddingTop: 20 }}>
      <Label size={10} tracking={0.14} colour={color.neutral600}>
        {t({ en: 'Left out of today', th: 'ไม่ได้อยู่ในแผนวันนี้', zh: '未排进今天' })}
      </Label>
      {dropped.map((d) => (
        <View
          key={t(d.name)}
          style={[shadow.card, {
            marginTop: 10,
            padding: 14,
            backgroundColor: color.surface,
            borderWidth: 1,
            borderColor: '#DCEFF5',
            borderRadius: radius.md,
          }]}
        >
          <Heading size={13} colour={color.neutral700}>{t(d.name)}</Heading>
          <Body size={13} colour={color.neutral600} style={{ marginTop: 4 }}>
            {t(d.reason)}
          </Body>

        </View>
      ))}
    </View>
  );
}

function Stat({
  label, value, accent = false,
}: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      <Label size={10} tracking={0.12}>{label}</Label>
      <Heading size={18} colour={accent ? color.accent700 : color.text} style={{ marginTop: 4 }}>
        {value}
      </Heading>
    </View>
  );
}

/**
 * What a night costs, and when it costs least.
 *
 * A band, never a number, with its confidence and its caveat both on screen.
 * People budget against this, so the two things it must never do are quote a
 * price and hide how sure it is.
 */
function PriceOutlook({
  data,
}: {
  data: {
    today: PriceForecast | null;
    outlook: MonthOutlook[];
    cheapest: MonthOutlook | null;
    unsourced: { area: AreaKey; reason: Bilingual } | null;
  } | null;
}) {
  if (!data) return null;
  const { today, outlook, cheapest } = data;

  /*
    NO BAND, AND THE CARD SAYS SO RATHER THAN DISAPPEARING.

    `BASELINE` in `price-forecast.ts` is Samui's - a Donsak ferry fare and a
    flight into Samui's own airport - and the app opens on Koh Sichang, which
    has neither and no published room rate anybody on this team has read. The
    old card showed Samui's numbers under a Sichang heading.

    Rendering nothing would have been the easy fix and the wrong one: a screen
    that quietly loses a block teaches nobody, and on the stage this is the
    difference between a product that knows what it does not know and one that
    guesses. `esg.ts` prints no carbon figure and `boat.ts` keeps `fare: null`
    on the Ko Loy crossings for the same reason.
  */
  if (today === null) {
    return (
      <View
        style={[shadow.card, {
          marginTop: 22,
          marginHorizontal: gutter,
          padding: 16,
          backgroundColor: color.surface,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: color.neutral400,
        }]}
      >
        <Label size={10} tracking={0.16} colour={color.neutral600}>
          {t({ en: 'Per night', th: 'ราคาที่พักต่อคืน', zh: '每晚住宿' })}
        </Label>
        <Heading size={18} colour={color.text} style={{ marginTop: 6 }}>
          {t({ en: 'Not known yet', th: 'ยังไม่รู้', zh: '尚不清楚' })}
        </Heading>
        {data.unsourced !== null && (
          <Body size={13} colour={color.neutral700} style={{ marginTop: 6 }}>
            {t(data.unsourced.reason)}
          </Body>
        )}
      </View>
    );
  }

  const peak = Math.max(...outlook.map((m) => m.band.high), 1);

  return (
    <View
      style={[shadow.card, {
        marginTop: 22,
        marginHorizontal: gutter,
        paddingBottom: 18,
        backgroundColor: color.surface,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: '#DCEFF5',
      }]}
    >
      <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
        {/* The Thai already said only "per night". The other two named an
            island, on a screen that is shown wherever the traveller is. */}
        <Label size={10} tracking={0.16}>{t({ en: 'Per night', th: 'ราคาที่พักต่อคืน', zh: '每晚住宿' })}</Label>

        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 8 }}>
          {/*
            Ink, not green. This is a PREDICTION - it ships with a confidence
            level and a caveat two blocks below it - and green in this app is
            reserved for things a host checked. A forecast wearing the verified
            colour is the most expensive kind of lie this palette could tell,
            because the traveller books on it.
          */}
          <Heading size={30} colour={color.text}>
            {`฿${formatInteger(today.band.low)}–${formatInteger(today.band.high)}`}
          </Heading>
          <Label size={9} tracking={0.12} colour={color.neutral600} style={{ marginBottom: 8 }}>
            {today.confidence.toUpperCase()}
          </Label>
        </View>

        {/* What moved it. A forecast nobody can argue with cannot be corrected. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {today.drivers.map((d) => (
            <View
              key={t(d.label)}
              style={{
                paddingVertical: 5,
                paddingHorizontal: 10,
                borderWidth: 1,
                borderColor: d.effect > 1.25 ? color.accent2 : color.neutral400,
                borderRadius: radius.lg,
              }}
            >
              <Label size={9} tracking={0.08} colour={color.neutral700}>
                {`${t(d.label)} ${d.effect > 1 ? '+' : '−'}${Math.abs(Math.round((d.effect - 1) * 100))}%`}
              </Label>
            </View>
          ))}
        </View>
      </View>

      {/* Six months, so somebody can see WHEN to come, not only what today costs. */}
      <View style={{ paddingHorizontal: gutter, paddingTop: 18 }}>
        {outlook.map((m) => {
          const best = cheapest?.month === m.month;
          return (
            <View key={m.month} style={{ marginTop: 9 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <Body size={13} colour={best ? color.brand : color.neutral700}>
                  {`${m.month}  ${t(m.label)}${m.hasFestival ? ' · festival' : ''}`}
                </Body>
                <Body size={13} colour={best ? color.brand : color.neutral600}>
                  {`฿${formatInteger(m.band.typical)}`}
                </Body>
              </View>
              <View style={{ height: 4, backgroundColor: color.neutral300, marginTop: 4 }}>
                <View
                  style={{
                    width: `${Math.round((m.band.typical / peak) * 100)}%`,
                    height: '100%',
                    // "Cheapest month" is the app's recommendation, not a
                    // measurement of the island. Brand.
                    backgroundColor: best ? color.brand : color.neutral500,
                  }}
                />
              </View>
            </View>
          );
        })}
      </View>

      <View style={{ paddingHorizontal: gutter, paddingTop: 16 }}>
        <Body size={13} colour={color.neutral600}>{t(today.caveat)}</Body>

      </View>
    </View>
  );
}
