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
import { StyleSheet, View } from 'react-native';
import { hoursAhead, type AreaWeather, type WeatherCategoryKey, type WeatherHour } from '@chivago/core';

import { hoursOf, hoursTitle, noHours, panelAhead, panelNow, panelTitle, readWhen } from '../i18n/weather-hours.ts';
import { t } from '../i18n/locale.ts';
import { Body, Heading, Label } from './Type.tsx';
import { CATEGORY_COLOURS } from './weather-colours.ts';
import { WEATHER_ICONS, skyColours, skyMark, type SkyMoment } from './weather-icons.ts';
import { WeatherHourStrip } from './WeatherHourStrip.tsx';

const INK = '#102F55';
const SOFT = '#506B82';
const ACCENT = '#004C7F';

function HoursAhead({ hours, picked, nowCode, at }: { hours: WeatherHour[]; picked: WeatherCategoryKey; nowCode: number | null; at: number }) {
  return (
    <>
      <View style={styles.aheadHead}>
        <Heading size={13} colour={ACCENT}>{hoursTitle(hours, at)}</Heading>
        <Label size={10} tracking={0} colour={SOFT} style={{ textTransform: 'none' }}>Open-Meteo</Label>
      </View>
      {panelAhead(picked, hours, nowCode).map((said) => (
        <Body key={said} size={14} colour={INK}>{said}</Body>
      ))}
      <WeatherHourStrip hours={hours} picked={picked} />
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
  const isSky = picked === 'weather';
  const Mark = isSky ? skyMark(weather.weatherCode, skyAt) : WEATHER_ICONS[picked];
  const colours = isSky ? skyColours(weather.weatherCode, skyAt) : CATEGORY_COLOURS[picked];
  return (
    <View role="region" aria-label={title} style={styles.panel}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={[styles.mark, { backgroundColor: colours.tile }]}><Mark size={24} color={colours.mark} strokeWidth={2.2} /></View>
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
  mark: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  rule: { height: 1, backgroundColor: '#D9EEF4', marginVertical: 10 },
  aheadHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 8 },
});
