/**
 * The hours ahead, one column an hour, to slide through.
 *
 * Each button has a picture of its own, so that a glance says which one is
 * open: bars of water for the waves with the wind under them, one warm line
 * for the air, the sky's own marks, and bars filling up for the rain. The
 * colours are explained in weather-colours.ts and printed under the strip.
 */
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { WeatherCategoryKey, WeatherHour } from '@chivago/core';

import { clock, hourFigures, scaleKeys, spokenHour, type ScaleKeyWords } from '../i18n/weather-hours.ts';
import { Heading, Label } from './Type.tsx';
import { CATEGORY_COLOURS, colourAt, type ScaleName } from './weather-colours.ts';
import { skyColours, skyMark } from './weather-icons.ts';
import { WeatherTempCurve } from './WeatherTempCurve.tsx';

const INK = '#102F55';
const SOFT = '#506B82';

const COLUMN = 48;
const SKY_COLUMN = 78;
const CLOCK_ROOM = 18;
const PICTURE_ROOM = 56;
const COLUMN_GAP = 4;
const BAR_LEAST = 6;
/** A sea under a metre is drawn against a metre, so that 0.2 m does not stand as tall as 2 m would. */
const WAVE_FULL_M = 1;
const KEY_STEPS = 20;

const plain = { textTransform: 'none' } as const;

interface Bar { /** How much of its room it fills, 0-1. */ share: number; colour: string }

/** Each hour's bar. Null where the hour gave nothing to measure by the others. */
function barsOf(hours: WeatherHour[], key: 'waves' | 'rain'): (Bar | null)[] {
  if (key === 'waves') {
    // By the figures as printed, so that two hours of "0.5 m" are the same bar.
    const heights = hours.map((hour) => Math.round((hour.waveHeightM ?? 0) * 10) / 10);
    const full = Math.max(WAVE_FULL_M, ...heights);
    return heights.map((m) => ({ share: m / full, colour: colourAt('waves', m) }));
  }
  // By depth only when no hour gave a chance: the two are not one scale.
  if (byDepth(hours)) {
    const full = Math.max(1, ...hours.map((hour) => hour.rainMm ?? 0));
    return hours.map(({ rainMm }) => ({ share: (rainMm ?? 0) / full, colour: colourAt('rainDepth', rainMm ?? 0) }));
  }
  return hours.map(({ rainChancePct }) => (
    rainChancePct === null ? null : { share: rainChancePct / 100, colour: colourAt('rain', rainChancePct) }
  ));
}

const byDepth = (hours: readonly WeatherHour[]): boolean => hours.every((hour) => hour.rainChancePct === null);

function BarMark({ bar, tile }: { bar: Bar; tile: string }) {
  return (
    <View testID="hour-track" style={[styles.track, { backgroundColor: tile }]}>
      {bar.share > 0 && (
        <View testID="hour-bar" style={[styles.bar, { height: Math.max(BAR_LEAST, Math.round(bar.share * PICTURE_ROOM)), backgroundColor: bar.colour }]} />
      )}
    </View>
  );
}

function HourColumn({ hour, picked, bar }: { hour: WeatherHour; picked: WeatherCategoryKey; bar: Bar | null }) {
  const { main, under } = hourFigures(hour, picked);
  const Sky = skyMark(hour.weatherCode, hour.at);
  const isSky = picked === 'weather';
  const sky = skyColours(hour.weatherCode, hour.at);
  const isWind = picked === 'waves' && hour.windKn !== null;
  // "12.5 mm" is as wide as its column at the size of "65%".
  const isDepth = picked === 'rain' && hour.rainChancePct === null;
  return (
    // An image to a screen reader: a plain box may not carry a name on the web,
    // and its three loose figures would be read without what they are.
    <View accessible role="img" accessibilityLabel={spokenHour(hour, picked)} style={[styles.hour, isSky && [styles.hourOfSky, { backgroundColor: sky.tile }]]}>
      <View style={styles.clock}><Label size={11} tracking={0} colour={SOFT} style={plain}>{clock(hour.at)}</Label></View>
      <View style={isSky ? styles.skyRoom : styles.picture}>
        {isSky && <Sky size={30} color={sky.mark} strokeWidth={2.1} />}
        {bar !== null && <BarMark bar={bar} tile={CATEGORY_COLOURS[picked].tile} />}
      </View>
      {isSky
        ? <Label size={11} tracking={0} colour={INK} style={{ ...plain, textAlign: 'center' }}>{main}</Label>
        : <Heading size={isDepth ? 11 : 13} colour={INK}>{main}</Heading>}
      {under ? (
        <View testID={isWind ? 'wind-tag' : undefined} style={isWind && [styles.wind, { backgroundColor: colourAt('wind', Math.round(hour.windKn!)) }]}>
          <Label size={10} tracking={0} colour={isWind ? INK : SOFT} style={plain}>{under}</Label>
        </View>
      ) : null}
    </View>
  );
}

/** What the colours stand for: the scale itself, with its figures under it. */
function ScaleKey({ words: { name, scale, from, to, ticks } }: { words: ScaleKeyWords }) {
  const steps = Array.from({ length: KEY_STEPS }, (_, i) => from + ((to - from) * i) / (KEY_STEPS - 1));
  return (
    <View aria-hidden style={styles.key}>
      <Label size={10} tracking={0} colour={SOFT} style={plain}>{name}</Label>
      <View style={styles.keyBar}>
        {steps.map((figure) => <View key={figure} style={{ flex: 1, backgroundColor: colourAt(scale, figure) }} />)}
      </View>
      <View style={styles.keyTicks}>
        {ticks.map((tick) => <Label key={tick} size={10} tracking={0} colour={SOFT} style={plain}>{tick}</Label>)}
      </View>
    </View>
  );
}

export function WeatherHourStrip({ hours, picked }: { hours: WeatherHour[]; picked: WeatherCategoryKey }) {
  const bars = picked === 'waves' || picked === 'rain' ? barsOf(hours, picked) : [];
  const air = picked === 'temp' ? hours.flatMap(({ at, tempC }) => (tempC === null ? [] : [{ at, tempC }])) : [];
  const keys = scaleKeys(picked, byDepth(hours), hours.some((hour) => hour.windKn !== null));
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={picked === 'weather' ? styles.skiesInside : styles.stripInside}>
        <View style={[styles.hours, picked === 'weather' && { gap: 6 }]}>
          {air.length > 0 && <WeatherTempCurve hours={air} room={{ column: COLUMN, height: PICTURE_ROOM }} top={CLOCK_ROOM + COLUMN_GAP} />}
          {hours.map((hour, i) => <HourColumn key={hour.at} hour={hour} picked={picked} bar={bars[i] ?? null} />)}
        </View>
      </ScrollView>
      {keys.length > 0 && <View style={styles.keys}>{keys.map((words) => <ScaleKey key={words.scale} words={words} />)}</View>}
    </>
  );
}

const styles = StyleSheet.create({
  strip: { marginTop: 10, marginHorizontal: -12 },
  stripInside: { paddingHorizontal: 8 },
  skiesInside: { paddingHorizontal: 12 },
  hours: { flexDirection: 'row' },
  hour: { width: COLUMN, alignItems: 'center', gap: COLUMN_GAP },
  hourOfSky: { width: SKY_COLUMN, paddingVertical: 8, paddingHorizontal: 4, borderRadius: 14 },
  clock: { height: CLOCK_ROOM, justifyContent: 'center' },
  picture: { height: PICTURE_ROOM, justifyContent: 'flex-end' },
  skyRoom: { height: 38, justifyContent: 'center' },
  track: { width: 18, height: PICTURE_ROOM, borderRadius: 7, justifyContent: 'flex-end', overflow: 'hidden' },
  bar: { width: 18, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  wind: { borderRadius: 8, paddingHorizontal: 5, paddingVertical: 1 },
  keys: { flexDirection: 'row', gap: 18, marginTop: 12 },
  key: { flex: 1, gap: 3 },
  keyBar: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden' },
  keyTicks: { flexDirection: 'row', justifyContent: 'space-between' },
});
