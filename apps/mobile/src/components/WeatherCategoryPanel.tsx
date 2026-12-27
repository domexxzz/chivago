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
import { hoursAhead, standoutHours, type AreaWeather, type WeatherCategoryKey, type WeatherHour } from '@chivago/core';

import { hoursOf, hoursTitle, noHours, panelAhead, panelNow, panelTitle, readWhen } from '../i18n/weather-hours.ts';
import { t } from '../i18n/locale.ts';
import { Body, Heading, Label } from './Type.tsx';
import { ON_SURFACE, veil, type PanelColours } from './weather-colours.ts';
import { WEATHER_ICONS, panelColours, skyMark, type SkyMoment } from './weather-icons.ts';
import { WeatherHourStrip } from './WeatherHourStrip.tsx';

const { ink: INK, soft: SOFT } = ON_SURFACE;
/** A sky's name is a phrase, and does not fit at the size of a figure. */
const FIGURE_SIZE = 40;
const SKY_SIZE = 28;

/** `ahead` is every hour the forecast gave; `hours`, those with a figure for this button. */
function HoursAhead({ ahead, hours, picked, nowCode, at, colours }: {
  ahead: WeatherHour[]; hours: WeatherHour[]; picked: WeatherCategoryKey; nowCode: number | null; at: number; colours: PanelColours;
}) {
  return (
    <>
      <View style={styles.aheadHead}>
        <Body size={13} colour={SOFT}>{hoursTitle(hours, at)}</Body>
        <Label size={10} tracking={0} colour={SOFT} style={{ textTransform: 'none' }}>Open-Meteo</Label>
      </View>
      {panelAhead(picked, hours, nowCode, ahead).map((said) => (
        <Heading key={said} size={16} colour={INK}>{said}</Heading>
      ))}
      <WeatherHourStrip hours={hours} picked={picked} colours={colours} standouts={standoutHours(hours, picked, nowCode)} />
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
  const ahead = hoursAhead(weather, at);
  const hours = hoursOf(ahead, picked);
  const isSky = picked === 'weather';
  const Mark = isSky ? skyMark(weather.weatherCode, skyAt) : WEATHER_ICONS[picked];
  const colours = panelColours(picked, weather.weatherCode, skyAt);
  return (
    <View role="region" aria-label={title} style={[styles.panel, { backgroundColor: colours.surface }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={[styles.mark, { backgroundColor: colours.tile }]}><Mark size={30} color={colours.surface} strokeWidth={2.3} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Body size={13} colour={SOFT}>{title}</Body>
          <Heading size={isSky ? SKY_SIZE : FIGURE_SIZE} colour={INK}>{now.figure}</Heading>
          {/* Each on a line of its own where they do not fit side by side, so that neither is broken in two. */}
          <View style={styles.beside}>{now.beside.map((said) => <Body key={said} size={13} colour={SOFT}>{said}</Body>)}</View>
        </View>
      </View>
      <View style={styles.rule} />
      {hours.length > 0
        ? <HoursAhead ahead={ahead} hours={hours} picked={picked} nowCode={weather.weatherCode} at={at} colours={colours} />
        : <Body size={13} colour={SOFT}>{t(noHours)}</Body>}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 14, borderRadius: 20, overflow: 'hidden' },
  mark: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  beside: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 },
  rule: { height: 1, backgroundColor: veil(0.2), marginVertical: 12 },
  aheadHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 8 },
});
