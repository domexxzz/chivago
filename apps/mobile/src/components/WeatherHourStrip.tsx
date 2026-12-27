/**
 * The hours ahead, one column an hour, to slide through.
 *
 * Bars for whatever is measured, each in its own colours: the waves with the
 * wind under them, the air, the rain. The sky, which is not an amount, keeps
 * its own marks. (The air was a line for one evening; the owner wanted the
 * ordinary bars.) The colours are explained in weather-colours.ts and printed
 * under the strip.
 *
 * The hours the sentences above name stand out, so that the eye has somewhere
 * to start. None does when most of them print the same figure; the sky's next
 * turn always does, because it is a moment and not an amount.
 */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { WeatherCategoryKey, WeatherHour } from '@chivago/core';

import { clock, hourFigures, scaleKeys, spokenHour, type ScaleKeyWords } from '../i18n/weather-hours.ts';
import { Heading, Label } from './Type.tsx';
import { ON_SURFACE, colourAt, paled, veil, type PanelColours } from './weather-colours.ts';
import { skyColours, skyMark } from './weather-icons.ts';

const { ink: INK, soft: SOFT } = ON_SURFACE;

const COLUMN = 54;
const COLUMN_PAD = 6;
const SKY_COLUMN = 84;
const SKY_GAP = 6;
const INSET = 8;
const SKY_INSET = 14;
const CLOCK_ROOM = 20;
const PICTURE_ROOM = 84;
const BAR_WIDTH = 26;
const COLUMN_GAP = 5;
const BAR_LEAST = 8;
/** A sea under a metre is drawn against a metre, so that 0.2 m does not stand as tall as 2 m would. */
const WAVE_FULL_M = 1;
/**
 * The air's bars stand on 15° and are full at 35°, the two ends of the scale
 * printed under them. Zero is no floor for a temperature, and from there 21°
 * and 28° would look alike.
 */
const AIR_FLOOR_C = 15;
const AIR_FULL_C = 35;
/** The coolest air is still air: an empty measure would say that none was given. */
const AIR_LEAST = 0.01;
const KEY_STEPS = 20;

const plain = { textTransform: 'none' } as const;

interface Bar { /** How much of its room it fills, 0-1. */ share: number; colour: string }

/** Each hour's bar. Null where the hour gave nothing to measure by the others. */
function barsOf(hours: WeatherHour[], key: Exclude<WeatherCategoryKey, 'weather'>): (Bar | null)[] {
  if (key === 'temp') {
    return hours.map(({ tempC }) => {
      if (tempC === null) return null;
      const c = Math.round(tempC);
      const share = (c - AIR_FLOOR_C) / (AIR_FULL_C - AIR_FLOOR_C);
      return { share: Math.min(1, Math.max(AIR_LEAST, share)), colour: colourAt('temp', c) };
    });
  }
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

function BarMark({ bar, surface }: { bar: Bar; surface: string }) {
  return (
    <View testID="hour-track" style={[styles.track, { backgroundColor: paled(surface, ON_SURFACE.track) }]}>
      {bar.share > 0 && (
        <View testID="hour-bar" style={[styles.bar, { height: Math.max(BAR_LEAST, Math.round(bar.share * PICTURE_ROOM)), backgroundColor: bar.colour }]} />
      )}
    </View>
  );
}

function HourColumn({ hour, picked, bar, surface, isStandout, width }: {
  hour: WeatherHour; picked: WeatherCategoryKey; bar: Bar | null; surface: string; isStandout: boolean; width: number;
}) {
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
    <View accessible role="img" accessibilityLabel={spokenHour(hour, picked)} testID={isStandout ? 'hour-standout' : undefined} style={[styles.hour, { width }, isStandout && styles.standout, isSky && [styles.hourOfSky, { backgroundColor: sky.tile }, isStandout && styles.skyStandout]]}>
      <View style={[styles.clock, isStandout && styles.clockStandout]}><Label size={11} tracking={0} colour={isStandout ? surface : isSky ? INK : SOFT} style={plain}>{clock(hour.at)}</Label></View>
      <View style={isSky ? styles.skyRoom : styles.picture}>
        {isSky && <Sky size={36} color={sky.mark} strokeWidth={2.2} />}
        {bar !== null && <BarMark bar={bar} surface={surface} />}
      </View>
      {isSky
        ? <Label size={11} tracking={0} colour={INK} style={{ ...plain, textAlign: 'center' }}>{main}</Label>
        : <Heading size={isDepth ? 12 : 15} colour={INK}>{main}</Heading>}
      {under ? (
        <View testID={isWind ? 'wind-tag' : undefined} style={isWind && [styles.wind, { backgroundColor: colourAt('wind', Math.round(hour.windKn!)) }]}>
          <Label size={11} tracking={0} colour={isWind ? surface : SOFT} style={plain}>{under}</Label>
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

/**
 * From one column to the next, so that the last one in view is cut in half by
 * the edge: that half is what says the strip slides. At one fixed width the
 * columns ended exactly at the edge of some phones, and looked like all there was.
 */
export function pitchFor(room: number, least: number, count: number): number {
  const whole = Math.floor(room / least - 0.5);
  return whole < 1 || count * least <= room ? least : Math.floor(room / (whole + 0.5));
}

/** `standouts` are the hours (ISO) to look at first. */
export function WeatherHourStrip({ hours, picked, colours, standouts }: {
  hours: WeatherHour[]; picked: WeatherCategoryKey; colours: PanelColours; standouts: readonly string[];
}) {
  const [room, setRoom] = useState<number | null>(null);
  const isSky = picked === 'weather';
  const inset = isSky ? SKY_INSET : INSET;
  const gap = isSky ? SKY_GAP : 0;
  const least = isSky ? SKY_COLUMN + SKY_GAP : COLUMN;
  const width = (room === null ? least : pitchFor(room - inset, least, hours.length)) - gap;
  const bars = isSky ? [] : barsOf(hours, picked);
  const keys = scaleKeys(picked, byDepth(hours), hours.some((hour) => hour.windKn !== null));
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} onLayout={(e) => setRoom(e.nativeEvent.layout.width)} style={styles.strip} contentContainerStyle={{ paddingHorizontal: inset }}>
        <View style={[styles.hours, { gap }]}>
          {hours.map((hour, i) => (
            <HourColumn key={hour.at} hour={hour} picked={picked} bar={bars[i] ?? null} surface={colours.surface} isStandout={standouts.includes(hour.at)} width={width} />
          ))}
        </View>
      </ScrollView>
      {keys.length > 0 && <View style={styles.keys}>{keys.map((words) => <ScaleKey key={words.scale} words={words} />)}</View>}
    </>
  );
}

const styles = StyleSheet.create({
  strip: { marginTop: 10, marginHorizontal: -14 },
  hours: { flexDirection: 'row' },
  hour: { paddingVertical: COLUMN_PAD, borderRadius: 14, alignItems: 'center', gap: COLUMN_GAP },
  standout: { backgroundColor: veil(ON_SURFACE.plate) },
  hourOfSky: { paddingVertical: 8, paddingHorizontal: 4, borderRadius: 16, borderWidth: 2.5, borderColor: veil(ON_SURFACE.edge) },
  skyStandout: { borderColor: '#FFFFFF' },
  clock: { height: CLOCK_ROOM, paddingHorizontal: 6, borderRadius: 10, justifyContent: 'center' },
  clockStandout: { backgroundColor: '#FFFFFF' },
  picture: { height: PICTURE_ROOM, justifyContent: 'flex-end' },
  skyRoom: { height: 46, justifyContent: 'center' },
  track: { width: BAR_WIDTH, height: PICTURE_ROOM, borderRadius: 9, justifyContent: 'flex-end', overflow: 'hidden' },
  bar: { width: BAR_WIDTH, borderTopLeftRadius: 5, borderTopRightRadius: 5 },
  wind: { borderRadius: 9, paddingHorizontal: 5, paddingVertical: 1 },
  keys: { flexDirection: 'row', gap: 18, marginTop: 12 },
  key: { flex: 1, gap: 4 },
  keyBar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden' },
  keyTicks: { flexDirection: 'row', justifyContent: 'space-between' },
});
