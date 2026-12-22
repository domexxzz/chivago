/**
 * THE ROUTE PLANNER: stops in an order, and the ways through them.
 *
 * WHAT IT IS NOT. It is not turn-by-turn - that already exists and is
 * better than this at its job (`navigation/use-navigation.ts`, which
 * watches the fix, notices going off-route and re-asks). This is the step
 * BEFORE that one: somebody sitting on the ferry working out whether the
 * museum fits in before the beach, and which way round is shorter.
 *
 * So the two hand off rather than overlap: when the plan is settled, "นำทาง"
 * starts the real navigation to the first stop.
 *
 * WHERE THE STOPS COME FROM. The map's own search (`search.ts`), which
 * already finds places, shops and a pasted coordinate, and is the only
 * thing in this app that knows how to turn typing into a point. A separate
 * picker here would be a second, worse search over the same data.
 *
 * NO MADE-UP ROADS. Every line and every minute on screen comes from the
 * router; where it refuses, the panel says what it said. Nothing here
 * estimates a time from a distance.
 */

import React from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Car, ChevronDown, Footprints, Plus, X } from 'lucide-react-native';
import { formatDuration, type Route, type RouteMode } from '@chivago/core';
import type { ScoredPlace } from '@chivago/core';
import type { Shop } from '../../api/shops.ts';
import type { RoutePlanState, RouteStop } from '../../state/route-plan.ts';
import { MAX_HITS, type MapHit, searchMap } from './search.ts';
import { hitSubtitle, hitTitle } from './search-bar.tsx';
import { Body, Label } from '../../components/Type.tsx';
import { color, gutter, shadow } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';

const MODES: { key: RouteMode; label: { en: string; th: string; zh: string } }[] = [
  { key: 'walk', label: { en: 'Walking', th: 'เดิน', zh: '步行' } },
  { key: 'ride', label: { en: 'Riding', th: 'นั่งรถ', zh: '乘车' } },
];

/**
 * How many stops a plan may hold.
 *
 * Six, which is five legs. Not a limit of the router's - it is the point
 * past which a single line on a four-kilometre island stops being readable,
 * and past which somebody is building an itinerary rather than a route.
 */
export const MAX_STOPS = 6;

/** A route's length and time, said the way a person would say it. */
export function routeSummary(route: Route): string {
  const km = route.metres / 1000;
  const far = km >= 1
    ? `${km.toFixed(1)} ${t({ en: 'km', th: 'กม.', zh: '公里' })}`
    // Under a kilometre in metres: "0.4 km" on a four-kilometre island
    // reads as a rounding, and the walk to the next jetty is 400 m.
    : `${Math.round(route.metres)} ${t({ en: 'm', th: 'ม.', zh: '米' })}`;
  return `${t(formatDuration(route.seconds))} · ${far}`;
}

export interface RoutePanelProps {
  stops: RouteStop[];
  onStops: (next: RouteStop[]) => void;
  mode: RouteMode;
  onMode: (next: RouteMode) => void;
  plan: RoutePlanState;
  places: ScoredPlace[];
  shops: Shop[];
  here: { lat: number; lng: number } | null;
  /** Leaves planning and gives the map back. */
  onClose: () => void;
  /**
   * Hands the settled plan to the real turn-by-turn.
   *
   * Only ever called with a stop that came from a place or a shop: see
   * `RouteStop`. A pasted coordinate is a point on a map, not a
   * destination this app can navigate to, and the button is not drawn.
   */
  onNavigate: (stop: RouteStop) => void;
}

export function RoutePanel(props: RoutePanelProps) {
  const [typed, setTyped] = React.useState('');
  const hits = React.useMemo(
    () => (typed.trim() ? searchMap(typed, { places: props.places, shops: props.shops, here: props.here }) : []),
    [typed, props.places, props.shops, props.here],
  );
  const full = props.stops.length >= MAX_STOPS;

  const add = (hit: MapHit) => {
    if (full) return;
    props.onStops([...props.stops, {
      id: `${hit.kind}-${hit.lat},${hit.lng}-${Date.now()}`,
      label: hitTitle(hit), lat: hit.lat, lng: hit.lng,
      placeId: hit.kind === 'place' ? hit.place.id : undefined,
      shopId: hit.kind === 'shop' ? hit.shop.id : undefined,
    }]);
    setTyped('');
  };

  const remove = (id: string) => props.onStops(props.stops.filter((stop) => stop.id !== id));

  /*
    MOVING A STOP IS A SWAP WITH ITS NEIGHBOUR, not a drag. A drag needs a
    gesture handler, a scroll to fight with and a touch target this column
    has no width for; one button that says "move down" does the same job,
    says what it will do, and works from a keyboard and a screen reader.
  */
  const moveDown = (index: number) => {
    const next = [...props.stops];
    const here = next[index];
    const below = next[index + 1];
    if (!here || !below) return;
    next[index] = below;
    next[index + 1] = here;
    props.onStops(next);
  };

  return (
    <View style={{ paddingBottom: 12 }}>
      <View style={{
        flexDirection: 'row', alignItems: 'center', gap: 8,
        paddingHorizontal: gutter, paddingTop: 10, paddingBottom: 8,
      }}>
        <Label size={10} tracking={0.12} colour={color.neutral600} style={{ flex: 1 }}>
          {t({ en: 'PLAN A ROUTE', th: 'วางเส้นทาง', zh: '规划路线' })}
        </Label>
        <Pressable
          onPress={props.onClose}
          accessibilityRole="button"
          accessibilityLabel={t({ en: 'Close the route planner', th: 'ปิดการวางเส้นทาง', zh: '关闭路线规划' })}
          style={{ width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: color.neutral300 }}
        ><X size={16} color={color.brand} /></Pressable>
      </View>

      {/* Walking or riding. The island's real modes; see `RouteMode`. */}
      <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: gutter, paddingBottom: 10 }}>
        {MODES.map((option) => {
          const on = option.key === props.mode;
          return (
            <Pressable
              key={option.key}
              onPress={() => props.onMode(option.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t(option.label)}
              style={{
                flex: 1, minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
                borderRadius: 12, borderWidth: 1,
                borderColor: on ? color.brandDeep : color.neutral300,
                backgroundColor: on ? color.brandDeep : color.surface,
              }}
            >
              {option.key === 'walk'
                ? <Footprints size={15} color={on ? color.surface : color.brand} />
                : <Car size={15} color={on ? color.surface : color.brand} />}
              <Body size={13} colour={on ? color.surface : color.neutral800} style={{ fontWeight: '600' }}>{t(option.label)}</Body>
            </Pressable>
          );
        })}
      </View>

      {/* The stops, in the order they are travelled. */}
      <View style={{ paddingHorizontal: gutter, gap: 6 }}>
        {props.stops.length === 0 ? (
          <Body size={13} colour={color.neutral600}>
            {t({
              en: 'Add at least two stops to plan a route.',
              th: 'เพิ่มอย่างน้อย 2 จุด เพื่อวางเส้นทาง',
              zh: '至少添加两个地点才能规划路线',
            })}
          </Body>
        ) : null}
        {props.stops.map((stop, index) => (
          <View
            key={stop.id}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 8,
              borderRadius: 12, borderWidth: 1, borderColor: color.neutral300,
              backgroundColor: color.surface, paddingLeft: 10, paddingRight: 4, minHeight: 44,
            }}
          >
            {/*
              A NUMBER, NOT A PIN GLYPH. Which stop is third is the one
              thing a reader needs off this row at a glance, and a column of
              identical pins answers it only by counting.
            */}
            <View style={{
              width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center',
              backgroundColor: color.brandDeep,
            }}>
              <Label size={10} tracking={0} colour={color.surface}>{String(index + 1)}</Label>
            </View>
            <Body size={13} colour={color.neutral800} numberOfLines={1} style={{ flex: 1 }}>{stop.label}</Body>
            {index < props.stops.length - 1 ? (
              <Pressable
                onPress={() => moveDown(index)}
                accessibilityRole="button"
                accessibilityLabel={t({
                  en: `Move ${stop.label} one stop later`,
                  th: `เลื่อน ${stop.label} ไปหลังจุดถัดไป`,
                  zh: `将 ${stop.label} 往后移一站`,
                })}
                style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}
              ><ChevronDown size={15} color={color.neutral600} /></Pressable>
            ) : null}
            <Pressable
              onPress={() => remove(stop.id)}
              accessibilityRole="button"
              accessibilityLabel={t({
                en: `Take ${stop.label} out of the route`,
                th: `เอา ${stop.label} ออกจากเส้นทาง`,
                zh: `从路线中移除 ${stop.label}`,
              })}
              style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}
            ><X size={15} color={color.neutral600} /></Pressable>
          </View>
        ))}
      </View>

      {/* Adding one, through the map's own search. */}
      <View style={{ paddingHorizontal: gutter, paddingTop: 10 }}>
        {full ? (
          <Body size={13} colour={color.neutral600}>
            {t({
              en: `A route holds ${MAX_STOPS} stops. Take one out to add another.`,
              th: `เส้นทางหนึ่งเก็บได้ ${MAX_STOPS} จุด เอาออกก่อนจึงเพิ่มใหม่ได้`,
              zh: `一条路线最多 ${MAX_STOPS} 站，移除一站才能再加`,
            })}
          </Body>
        ) : (
          <View style={{
            flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 42,
            borderRadius: 12, borderWidth: 1, borderColor: '#D1E8EE',
            backgroundColor: color.surface, paddingHorizontal: 10, ...shadow.sm,
          }}>
            <Plus size={16} color={color.brand} />
            <TextInput
              value={typed}
              onChangeText={setTyped}
              placeholder={t({ en: 'Add a stop', th: 'เพิ่มจุดแวะ', zh: '添加地点' })}
              placeholderTextColor={color.neutral600}
              accessibilityLabel={t({ en: 'Add a stop to the route', th: 'เพิ่มจุดแวะในเส้นทาง', zh: '为路线添加地点' })}
              style={{ flex: 1, fontSize: 14, color: color.neutral800, paddingVertical: 8, outlineStyle: 'none' } as never}
            />
          </View>
        )}

        {hits.slice(0, MAX_HITS).map((hit) => (
          <Pressable
            key={`${hit.kind}-${hit.lat}-${hit.lng}-${hitTitle(hit)}`}
            onPress={() => add(hit)}
            accessibilityRole="button"
            accessibilityLabel={`${t({ en: 'Add', th: 'เพิ่ม', zh: '添加' })} ${hitTitle(hit)}`}
            style={{ minHeight: 42, justifyContent: 'center', paddingVertical: 6, paddingHorizontal: 4 }}
          >
            <Body size={13} colour={color.neutral800} numberOfLines={1}>{hitTitle(hit)}</Body>
            <Body size={13} colour={color.neutral600} numberOfLines={1}>{hitSubtitle(hit)}</Body>
          </Pressable>
        ))}
      </View>

      <RoutePlanAnswer
        plan={props.plan}
        stops={props.stops}
        onNavigate={props.onNavigate}
      />
    </View>
  );
}

/**
 * WHAT THE ROUTER SAID, and nothing this file worked out for itself.
 *
 * Kept apart from the form above because it is the half that must never
 * invent: a plan with no answer shows what the router refused, not a
 * guessed time, and an empty list of alternatives is explained rather than
 * left looking like a failure.
 */
function RoutePlanAnswer({ plan, stops, onNavigate }: {
  plan: RoutePlanState;
  stops: RouteStop[];
  onNavigate: (stop: RouteStop) => void;
}) {
  const first = stops[0];
  if (stops.length < 2) return null;

  if (plan.loading && plan.routes.length === 0) {
    return (
      <View style={{ paddingHorizontal: gutter, paddingTop: 12 }}>
        <Body size={13} colour={color.neutral600}>
          {t({ en: 'Asking the router…', th: 'กำลังถามเส้นทาง…', zh: '正在查询路线…' })}
        </Body>
      </View>
    );
  }

  if (plan.routes.length === 0) {
    /*
      EACH REFUSAL HAS A DIFFERENT THING THE TRAVELLER CAN DO. "too-far" is
      answered by switching mode, which is a button already on screen;
      collapsing them all into "no route" throws that away.
    */
    const said = plan.refusal === 'too-far'
      ? { en: 'Too far to plan on foot. Try riding.', th: 'ไกลเกินกว่าจะวางเส้นทางเดิน ลองเปลี่ยนเป็นนั่งรถ', zh: '步行路线过远，请改为乘车' }
      : plan.refusal === 'no-path'
        ? { en: 'No road connects these stops.', th: 'ไม่มีถนนเชื่อมจุดเหล่านี้', zh: '这些地点之间没有道路相连' }
        : { en: 'The router has no answer right now.', th: 'ตอนนี้ยังขอเส้นทางไม่ได้', zh: '暂时无法获取路线' };
    return (
      <View style={{ paddingHorizontal: gutter, paddingTop: 12 }}>
        <Body size={13} colour={color.neutral600}>{t(said)}</Body>
      </View>
    );
  }

  return (
    <View style={{ paddingHorizontal: gutter, paddingTop: 12, gap: 6 }}>
      {plan.routes.map((route, index) => {
        const on = index === plan.chosenIndex;
        return (
          <Pressable
            key={`${route.metres}-${route.seconds}-${index}`}
            onPress={() => plan.choose(index)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${index === 0
              ? t({ en: 'Suggested route', th: 'เส้นทางที่แนะนำ', zh: '推荐路线' })
              : t({ en: 'Another way', th: 'อีกเส้นทาง', zh: '其他路线' })}: ${routeSummary(route)}`}
            style={{
              borderRadius: 12, borderWidth: on ? 2 : 1,
              borderColor: on ? color.brandDeep : color.neutral300,
              backgroundColor: color.surface, paddingHorizontal: 12, paddingVertical: 9,
            }}
          >
            <Label size={9} tracking={0.1} colour={color.neutral600}>
              {index === 0
                ? t({ en: 'SUGGESTED', th: 'แนะนำ', zh: '推荐' })
                : t({ en: 'ANOTHER WAY', th: 'อีกเส้นทาง', zh: '其他路线' })}
            </Label>
            <Body size={14} colour={color.neutral800} style={{ fontWeight: '700' }}>{routeSummary(route)}</Body>
          </Pressable>
        );
      })}

      {plan.stopsRuleOutAlternatives ? (
        <Body size={13} colour={color.neutral600}>
          {t({
            en: 'A route with stops has one way through — the router offers no alternatives for it.',
            th: 'เส้นทางที่มีจุดแวะมีทางเดียว · ตัวหาเส้นทางไม่เสนอทางเลือกอื่นให้',
            zh: '带途经点的路线只有一条走法，路线服务不提供备选',
          })}
        </Body>
      ) : null}

      {first && (first.placeId ?? first.shopId) ? (
        <Pressable
          onPress={() => onNavigate(first)}
          accessibilityRole="button"
          accessibilityLabel={`${t({ en: 'Start navigating to', th: 'เริ่มนำทางไปยัง', zh: '开始导航前往' })} ${first.label}`}
          style={{
            minHeight: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
            backgroundColor: color.brandDeep, marginTop: 2,
          }}
        >
          <Body size={14} colour={color.surface} style={{ fontWeight: '700' }}>
            {t({ en: 'Navigate to the first stop', th: 'นำทางไปจุดแรก', zh: '导航到第一站' })}
          </Body>
        </Pressable>
      ) : null}
    </View>
  );
}
