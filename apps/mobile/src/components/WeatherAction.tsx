/**
 * The weather, moved off the page and onto the bar.
 *
 * WHY IT MOVED. On Home the sea and sky were a folded line inside the score
 * card, and the score card itself has left (docs/86). The owner's instruction
 * was not to drop the weather but to raise it: a small readable mark in the
 * top corner, and whoever wants the figures presses it. That buys back the
 * band under the hero on every ordinary day, which is most days.
 *
 * THE ONE RULE THAT HAD TO SURVIVE THE MOVE. `SeaAndSky.tsx` carries a
 * comment worth more than the card it is in: "a calm line with no word on
 * warnings reads as none". A picture is better at that lie than a sentence is.
 * A sun in the corner on a day when the forecast could not be reached, or
 * when TMD's warning feed was down, tells a reader the sea is fine - and they
 * may be about to board a boat on it.
 *
 * So the mark has FOUR states, and two of them are not quiet:
 *
 *   quiet    checked, nothing to say   the sky's own icon and the temperature,
 *                                      and NOTHING on the page
 *   warned   an official warning       a warning mark on the bar AND a band
 *                                      across the page - never behind a press
 *   unknown  could not read, or could  a struck-through cloud, no temperature,
 *            not check the warnings    AND a band saying which of the two
 *   loading  nothing known yet         a dashed ring; judges nothing either way
 *
 * A stale reading keeps its temperature but goes grey: it is a reading, so it
 * is not "unknown", and the sheet behind the press dates it the way the card
 * always did. It earns no band, the same way the card only ever gave it a chip.
 *
 * WHO FETCHES. `useWeatherAction` is called once by the screen, and the mark
 * and the band share that one answer, so the bar and the page can never
 * disagree about what is known. The sheet mounts the real `SeaAndSkyCard`,
 * which reads for itself - on demand, when somebody actually asks.
 */

import React from 'react';
import { Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { AlertTriangle, CircleDashed, Cloud, CloudOff, CloudRain, CloudSun, Waves, X } from 'lucide-react-native';
import { areaByKey, categoriesFor, strings, weatherDescription, type AreaKey, type AreaWeather } from '@chivago/core';
import { api } from '../api/client.ts';
import { useAsync } from '../state/store.tsx';
import { color, shadow } from '../theme/index.ts';
import { Body, Heading } from './Type.tsx';
import { topBarShowsMarkFace } from './bar-fit.ts';
import { LIVE_FOR_MS, SeaAndSkyCard, useReceivedAt } from './SeaAndSky.tsx';
import { t } from '../i18n/locale.ts';
import { areaWords } from '../i18n/area-words.ts';
import { formatDecimal } from '../i18n/format.ts';

/*
  THE WARNED PAIR. `packages/tokens` has `accent2` for the red line and the
  red border, but no red-soft fill and no red ink dark enough to read on one:
  gold has `goldSoft`/`goldDeep`, red does not. Named here rather than left
  inline, so the day the tokens grow a red pair there are two places to
  change and a grep that finds them.
*/
/*
  WHAT THE MARK COSTS THE BAR. Exported because `top-bar.test.ts` adds them up
  against the row's budget: this pill sits next to a name of unbounded length,
  and a roomier pill is a shorter name rather than a wider bar.
*/
export const WEATHER_PILL_PAD = 9;
export const WEATHER_PILL_GAP = 4;
/** Icon, gap, padding, border and the widest face ("27°"). */
export const WEATHER_PILL_WIDTH = WEATHER_PILL_PAD * 2 + 2 + 19 + WEATHER_PILL_GAP + 28;
/**
 * The same pill with the icon alone, which is what it wears below
 * `NARROW_PHONE`. See the ladder in TopBar.tsx for why the temperature is the
 * first thing this row gives up.
 */
export const WEATHER_PILL_ICON_WIDTH = WEATHER_PILL_PAD * 2 + 2 + 19;

const WARNED_FILL = '#FFECEB';
const WARNED_INK = '#8A1B14';

type OfficialAlert = NonNullable<AreaWeather['officialAlerts']>[number];

export type WeatherKind = 'loading' | 'warned' | 'unknown' | 'stale' | 'quiet';

export interface WeatherAction {
  kind: WeatherKind;
  /** The temperature for the bar, or null when there is no reading to show one from. */
  temp: string | null;
  /** The sky, in words, for the spoken label. */
  summary: string | null;
  /** The active warning, when there is one. */
  alert: OfficialAlert | null;
  /**
   * What the PAGE must say, in two lines that are each either said or absent.
   * `reading` is the forecast that could not be reached; `alerts` is the
   * warning, or the fact that warnings could not be checked. Both null is the
   * only case in which the page gets nothing - that is the whole saving.
   */
  mustSay: { reading: string | null; alerts: string | null };
  /** The card's own name here: a campus has no sea in its title. */
  title: string;
  /** "Alerts & ferry status", or just the alerts on a campus. */
  alertsTitle: string;
  /** The sky's code, for the mark. Null when nothing was read. */
  code: number | null;
  /** A coast has a sea to report; a university does not. */
  sea: boolean;
}

/**
 * One read of the weather, turned into the four states.
 *
 * `liveForMs` is the card's own freshness window, passed through so a test can
 * age a reading without waiting a quarter of an hour.
 */
export function useWeatherAction(area: AreaKey, liveForMs: number = LIVE_FOR_MS): WeatherAction {
  const res = useAsync(() => api.weather(area), [area]);
  const here = areaByKey(area);
  const words = areaWords(here);
  const sea = here.university !== true;
  const data = res.data;
  const receivedAt = useReceivedAt(data);

  const alert = data?.officialAlerts?.[0] ?? null;
  // 'estimated' is a reading that arrived just now that TMD disagrees with:
  // as fresh as 'live', and never an outage. Same rule as the card.
  const live = data?.provenance === 'live' || data?.provenance === 'estimated';
  const fresh = live && Date.now() - receivedAt < liveForMs;
  /*
    NO READING AT ALL, decided the way the card decides it - `categoriesFor`
    included. Two answers to "is anything known?" would let the band say the
    forecast could not be reached while the sheet behind it dated a reading,
    or the other way round, and the pair of them is the whole design.
  */
  const empty = !data || categoriesFor(data).length === 0;
  const nothing = empty || !data.observedAt;
  const condition = data ? weatherDescription(data.weatherCode) : null;

  /*
    WHETHER THE WARNINGS WERE CHECKED, which is not the same question as
    whether the weather was read. TMD's warning feed can be down while the
    forecast answers, and that case has to look different from a quiet one.
    While the request is still out nothing has failed yet, so it says nothing.
  */
  const checkedAndQuiet = data?.officialAlertStatus === 'none';
  const couldNotCheck = !res.loading && alert === null && !checkedAndQuiet;

  const kind: WeatherKind = res.loading && !data
    ? 'loading'
    : alert !== null
      ? 'warned'
      : nothing || couldNotCheck
        ? 'unknown'
        : fresh
          ? 'quiet'
          : 'stale';

  return {
    kind,
    temp: data?.tempC !== null && data?.tempC !== undefined && !nothing ? `${formatDecimal(data.tempC, 0)}°` : null,
    summary: data && !nothing ? summaryFor(data, condition, sea) : null,
    alert,
    mustSay: {
      // The card's own wording, branch for branch: "could not reach it" when
      // something went wrong, "not read here" when nothing is read here.
      reading: res.loading
        ? null
        : empty
          ? t(res.error !== null || data ? strings.place.weatherDown : strings.place.weatherNoStatus)
          : !data.observedAt ? t(strings.place.weatherNoStatus) : null,
      alerts: alert !== null
        ? `${t({ en: 'TMD: ', th: 'กรมอุตุนิยมวิทยา: ', zh: '泰国气象局：' })}${alert.title}`
        : couldNotCheck ? t(words.alertsUnavailable) : null,
    },
    title: t(words.weatherTitle),
    alertsTitle: t(words.alertsTitle),
    code: nothing ? null : data?.weatherCode ?? null,
    sea,
  };
}

/** "24°C Overcast · Waves 0.1 m": enough to know the sky without opening anything. */
function summaryFor(data: AreaWeather, condition: ReturnType<typeof weatherDescription> | null, sea: boolean): string {
  return [
    data.tempC !== null ? `${formatDecimal(data.tempC, 1)}°C` : null,
    condition ? t(condition) : null,
    sea && data.waveHeightM !== null ? `${t({ en: 'Waves', th: 'คลื่น', zh: '浪高' })} ${formatDecimal(data.waveHeightM, 1)} m` : null,
  ].filter(Boolean).join(' · ');
}

/** The sky's own mark, by code - the same mapping the card uses. */
function markFor(kind: WeatherKind, code: number | null, sea: boolean) {
  if (kind === 'loading') return CircleDashed;
  if (kind === 'warned') return AlertTriangle;
  if (kind === 'unknown') return CloudOff;
  if (code === null) return sea ? Waves : CloudSun;
  return code >= 51 ? CloudRain : code <= 2 ? CloudSun : Cloud;
}

/**
 * The mark on the bar. Goes in `TopBar`'s `action`, which its own header
 * names as the one place a tab may put a control of its own.
 *
 * It is a 44pt target with the state written into its colour AND its shape,
 * because a reader who cannot tell the gold from the grey still has to be
 * able to tell "28°" from "—".
 */
export function WeatherPill({ state, onOpen }: { state: WeatherAction; onOpen: () => void }) {
  const Mark = markFor(state.kind, state.code, state.sea);
  /*
    THE FACE IS THE FIRST THING THE ROW GIVES UP, and on a narrow phone it is
    already gone. `topBarShowsMarkFace` is the bar's rule, not this pill's: the
    pill sits in a row with a name of unbounded length and it is the row that
    knows when there is no width left. Everything the face said is one tap
    away in the sheet, the band under the bar still interrupts for a warning
    or a reading that could not be taken, and the spoken label is unchanged -
    which is the same trade this file already made when the warned face
    stopped saying the word "Alert".
  */
  const { width } = useWindowDimensions();
  const showFace = topBarShowsMarkFace(width);
  const warned = state.kind === 'warned';
  const unsure = state.kind === 'unknown';
  const faded = state.kind === 'stale' || state.kind === 'loading';

  /*
    THE FACE IS A TEMPERATURE OR A DASH, AND NEVER A WORD.

    It used to say "Alert" when warned, which made the warned mark the widest
    thing in the bar - and the bar pays for width out of the area's name (see
    the budget in TopBar.tsx). So the one state where you most want to read
    BOTH the warning and where you are was the state that mangled the name.

    Nothing is lost by dropping the word: the mark turns red and carries a
    warning triangle, the band directly under the bar says it in full
    sentences, and the spoken label here still opens with the warning. A
    fourth telling, two characters wide, was not worth the name.
  */
  const face = unsure ? '—' : state.temp ?? '—';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        state.title,
        state.summary,
        state.mustSay.alerts,
        state.mustSay.reading,
        state.kind === 'stale' ? t({ en: 'earlier data', th: 'ข้อมูลก่อนหน้า', zh: '较早数据' }) : null,
        state.kind === 'loading' ? t({ en: 'reading now', th: 'กำลังอ่าน', zh: '正在读取' }) : null,
      ].filter(Boolean).join(' · ')}
      onPress={onOpen}
      style={({ pressed }) => ({
        minHeight: 44, borderRadius: 22, paddingHorizontal: WEATHER_PILL_PAD,
        flexDirection: 'row', alignItems: 'center', gap: showFace ? WEATHER_PILL_GAP : 0,
        backgroundColor: warned ? color.accent2 : pressed ? color.bg : unsure ? color.neutral200 : color.brandSoft,
        borderWidth: 1,
        borderColor: warned ? color.accent2 : unsure ? color.neutral400 : color.brandSoft,
        // The one case with nothing to show is also the one that must not look
        // settled: a dashed edge reads as "not in yet" rather than "fine".
        borderStyle: state.kind === 'loading' ? 'dashed' : 'solid',
      })}
    >
      <Mark
        size={19}
        color={warned ? color.surface : unsure || faded ? color.neutral700 : color.gold}
        strokeWidth={warned ? 2.4 : 2}
      />
      {showFace ? (
        <Text style={{
          color: warned ? color.surface : faded || unsure ? color.neutral700 : color.text,
          fontSize: 14,
          fontWeight: '800',
        }}>{face}</Text>
      ) : null}
    </Pressable>
  );
}

/**
 * The band across the page, for the two things a mark in the corner is too
 * small to carry: a warning, and not knowing.
 *
 * It draws NOTHING when the check ran and found nothing, which is the whole
 * point of the move. When it does draw it is full width, above everything
 * else on the page, and it opens the same sheet the mark does.
 */
export function WeatherBand({ state, onOpen }: { state: WeatherAction; onOpen: () => void }) {
  const { reading, alerts } = state.mustSay;
  if (reading === null && alerts === null) return null;
  const warned = state.alert !== null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[state.alertsTitle, alerts, reading].filter(Boolean).join(' · ')}
      onPress={onOpen}
      style={({ pressed }) => ({
        marginHorizontal: 16, marginTop: 12, padding: 12, borderRadius: 16,
        backgroundColor: warned ? WARNED_FILL : color.goldSoft,
        borderWidth: 1.5, borderColor: warned ? color.accent2 : color.gold,
        flexDirection: 'row', alignItems: 'flex-start', gap: 10,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <AlertTriangle size={20} color={warned ? color.accent2 : color.goldDeep} strokeWidth={2.3} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Heading size={13} colour={warned ? WARNED_INK : color.goldDeep}>{state.alertsTitle}</Heading>
        {alerts ? <Body size={13} colour={color.neutral800} style={{ marginTop: 2 }}>{alerts}</Body> : null}
        {reading ? <Body size={13} colour={color.neutral800} style={{ marginTop: 2 }}>{reading}</Body> : null}
      </View>
    </Pressable>
  );
}

/**
 * What the press opens: the card exactly as it was, unfolded, in a sheet.
 *
 * Nothing about `SeaAndSkyCard` changed for this. The figures, the source
 * line, the "not a forecast for navigation" note and the TMD link are the
 * ones that were already written and already tested; they are a press away
 * now instead of under the hero.
 */
export function WeatherSheet({ area, open, onClose }: { area: AreaKey; open: boolean; onClose: () => void }) {
  const here = areaByKey(area);
  const words = areaWords(here);

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        {/*
          The dimmed area closes the sheet, as a sheet's dimmed area does -
          but it is NOT announced. Hidden from the reader it would leave two
          buttons both called "Close" in the same sheet, which is worse than
          one: a reader hearing the first has no way to know the second is
          the same door.
        */}
        <Pressable
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          onPress={onClose}
          style={{ flex: 1, backgroundColor: 'rgba(5,32,54,0.48)' }}
        />
        <View style={[shadow.card, {
          backgroundColor: color.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24,
          paddingHorizontal: 16, paddingBottom: 24, paddingTop: 10, maxHeight: '86%',
        }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Heading size={17} colour={color.text} style={{ flex: 1, minWidth: 0 }}>{t(words.weatherTitle)}</Heading>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t({ en: 'Close', th: 'ปิด', zh: '关闭' })}
              onPress={onClose}
              style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <X size={20} color={color.neutral700} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            <SeaAndSkyCard area={area} />
            <View style={{ height: 8 }} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export type { OfficialAlert };
