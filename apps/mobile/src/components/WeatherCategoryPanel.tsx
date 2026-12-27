/**
 * What a press on one of the weather card's four buttons opens.
 *
 * The buttons were a row of tabs with nothing under them: a press changed the
 * button's colour and no figure on the card, and what the chosen one held was
 * only in the label a screen reader hears (the owner, 28 December 2026). So
 * this says it on the page - now, large; what stands out in the hours ahead;
 * and the hours themselves to slide through.
 *
 * The hours are always a model's, including when the figures for now came off
 * the island's own station, so they are headed as a forecast with whose it is.
 */

import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { hoursAhead, type AreaWeather, type WeatherCategoryKey, type WeatherHour } from '@chivago/core';

import {
  clock, hourFigures, hoursOf, hoursTitle, noHours, panelAhead, panelNow, panelTitle, readWhen, spokenHour,
} from '../i18n/weather-hours.ts';
import { t } from '../i18n/locale.ts';
import { Body, Heading, Label } from './Type.tsx';
import { WEATHER_ICONS, skyMark, type SkyMoment } from './weather-icons.ts';

const INK = '#102F55';
const SOFT = '#506B82';
const ACCENT = '#004C7F';

const BAR_ROOM = 44;
const BAR_LEAST = 4;
/** A sea under a metre is drawn against a metre, so that 0.2 m does not stand as tall as 2 m would. */
const WAVE_FULL_M = 1;
/** Air has no nought worth drawing from. A little room below the coolest hour keeps its bar a bar. */
const TEMP_ROOM_C = 3;

/** How much of its room each hour's bar fills, 0-1. Null where the hour has nothing to measure by the others. */
function shares(hours: WeatherHour[], key: WeatherCategoryKey): (number | null)[] {
  if (key === 'waves') {
    const heights = hours.map((hour) => hour.waveHeightM ?? 0);
    const full = Math.max(WAVE_FULL_M, ...heights);
    return heights.map((height) => height / full);
  }
  if (key === 'temp') {
    const air = hours.map((hour) => hour.tempC ?? 0);
    const floor = Math.min(...air) - TEMP_ROOM_C;
    return air.map((c) => (c - floor) / (Math.max(...air) - floor));
  }
  // By depth only when no hour gave a chance: the two are not one scale.
  if (hours.every((hour) => hour.rainChancePct === null)) {
    const depths = hours.map((hour) => hour.rainMm ?? 0);
    return depths.map((depth) => depth / Math.max(1, ...depths));
  }
  return hours.map((hour) => (hour.rainChancePct === null ? null : hour.rainChancePct / 100));
}

function HourColumn({ hour, picked, share }: { hour: WeatherHour; picked: WeatherCategoryKey; share: number | null }) {
  const { main, under } = hourFigures(hour, picked);
  const Sky = skyMark(hour.weatherCode, hour.at);
  const sky = picked === 'weather';
  return (
    // An image to a screen reader: a plain box may not carry a name on the web,
    // and its three loose figures would be read without what they are.
    <View accessible role="img" accessibilityLabel={spokenHour(hour, picked)} style={[styles.hour, sky && styles.hourOfSky]}>
      <Label size={11} tracking={0} colour={SOFT} style={{ textTransform: 'none' }}>{clock(hour.at)}</Label>
      <View style={styles.barRoom}>
        {sky
          ? <Sky size={26} color="#0A8FBF" strokeWidth={1.9} />
          : share !== null && <View style={[styles.bar, { height: Math.max(BAR_LEAST, Math.round(share * BAR_ROOM)) }]} />}
      </View>
      {sky
        ? <Label size={11} tracking={0} colour={INK} style={{ textTransform: 'none', textAlign: 'center' }}>{main}</Label>
        : <Heading size={13} colour={INK}>{main}</Heading>}
      {under ? <Label size={10} tracking={0} colour={SOFT} style={{ textTransform: 'none' }}>{under}</Label> : null}
    </View>
  );
}

function HoursAhead({ hours, picked, nowCode, at }: { hours: WeatherHour[]; picked: WeatherCategoryKey; nowCode: number | null; at: number }) {
  const sizes = picked === 'weather' ? [] : shares(hours, picked);
  return (
    <>
      <View style={styles.aheadHead}>
        <Heading size={13} colour={ACCENT}>{hoursTitle(hours, at)}</Heading>
        <Label size={10} tracking={0} colour={SOFT} style={{ textTransform: 'none' }}>Open-Meteo</Label>
      </View>
      {panelAhead(picked, hours, nowCode).map((said) => (
        <Body key={said} size={14} colour={INK}>{said}</Body>
      ))}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8, marginHorizontal: -12 }} contentContainerStyle={{ paddingHorizontal: 12, gap: 6 }}>
        {hours.map((hour, i) => <HourColumn key={hour.at} hour={hour} picked={picked} share={sizes[i] ?? null} />)}
      </ScrollView>
    </>
  );
}

/** `isNow` is the card's own answer to whether what it holds is still the latest; `skyAt`, when its sky was read. */
export function WeatherCategoryPanel({ weather, picked, isNow, skyAt }: {
  weather: AreaWeather; picked: WeatherCategoryKey; isNow: boolean; skyAt: SkyMoment;
}) {
  const now = panelNow(weather, picked, isNow);
  if (now === null) return null;
  const title = panelTitle(picked, readWhen(weather, picked, isNow));
  const at = Date.now();
  const hours = hoursOf(hoursAhead(weather, at), picked);
  const Mark = picked === 'weather' ? skyMark(weather.weatherCode, skyAt) : WEATHER_ICONS[picked];
  return (
    <View role="region" aria-label={title} style={styles.panel}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={styles.mark}><Mark size={24} color={ACCENT} strokeWidth={2} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Label size={11} tracking={0} colour={SOFT} style={{ textTransform: 'none' }}>{title}</Label>
          <Heading size={26} colour={INK}>{now.figure}</Heading>
          {now.beside ? <Body size={13} colour={SOFT}>{now.beside}</Body> : null}
        </View>
      </View>
      <View style={styles.rule} />
      {hours.length > 0
        ? <HoursAhead hours={hours} picked={picked} nowCode={weather.weatherCode} at={at} />
        : <Body size={13} colour={SOFT}>{t(noHours)}</Body>}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 12, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: ACCENT, overflow: 'hidden' },
  mark: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#E1F1FA', alignItems: 'center', justifyContent: 'center' },
  rule: { height: 1, backgroundColor: '#D9EEF4', marginVertical: 10 },
  aheadHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 8 },
  hour: { width: 52, paddingVertical: 7, borderRadius: 12, backgroundColor: '#EFF9FC', alignItems: 'center', gap: 2 },
  hourOfSky: { width: 78, paddingHorizontal: 4 },
  barRoom: { height: BAR_ROOM, justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 2 },
  bar: { width: 14, borderRadius: 5, backgroundColor: '#12A5CC' },
});
