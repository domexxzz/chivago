/**
 * The next twelve hours above an area, one row an hour.
 *
 * WHY. The weather card had four buttons - waves, temperature, sky, rain -
 * and pressing one changed the button and nothing else (the owner, 28
 * December 2026: "the numbers do not change"). The figures for now were
 * already on the card, so what each button had left to say is what happens
 * NEXT: whether the sea gets up before the boat home, when the rain comes.
 *
 * THESE ARE A MODEL'S, ALWAYS. On Ko Sichang the figures for now can be the
 * weather station's own; no station has read this afternoon yet. Whoever
 * draws these says "forecast" beside them.
 *
 * Open-Meteo answers them in the same request as now (`hourly=`), so asking
 * costs nothing more. As in weather.ts, a figure nobody gave is null, and
 * nothing here is estimated.
 */

import type { AreaWeather, WeatherCategoryKey } from './weather.ts';
import { weatherDescription } from './weather.ts';
import {
  RAIN_MAX_MM, TEMP_MAX_C, TEMP_MIN_C, WAVE_MAX_M, WIND_MAX_KN, figure, wmoCode,
} from './weather-figures.ts';

const HOUR_MS = 3_600_000;

/** Half a day: a morning on the island and the boat home. */
export const HOURS_SHOWN = 12;
/** One more than is shown, because the hour already begun is answered too and is not ahead. */
export const HOURS_ASKED = HOURS_SHOWN + 1;

export interface WeatherHour {
  /** When the hour strikes (ISO). */
  at: string;
  /** Metres. Null inland. */
  waveHeightM: number | null;
  /** Knots. */
  windKn: number | null;
  tempC: number | null;
  /** Millimetres that fall in the hour up to `at`. */
  rainMm: number | null;
  /** The chance of any rain in the hour up to `at`, 0-100. */
  rainChancePct: number | null;
  /** WMO weather code. */
  weatherCode: number | null;
}

export type HourFigure = Exclude<keyof WeatherHour, 'at' | 'weatherCode'>;

type Rows = Record<string, unknown>;

const rowsOf = (answer: unknown): Rows => {
  const hourly = (answer as { hourly?: unknown } | null | undefined)?.hourly;
  return typeof hourly === 'object' && hourly !== null ? hourly as Rows : {};
};

/** Each hour the answer names, as epoch ms, to its place in the lists. Local wall time, as in `readObservedAt`. */
function placesOf(rows: Rows, offset: string): Map<number, number> {
  const places = new Map<number, number>();
  if (!Array.isArray(rows.time)) return places;
  rows.time.forEach((raw: unknown, i) => {
    if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:00$/.test(raw)) return;
    const at = Date.parse(`${raw}:00${offset}`);
    if (Number.isFinite(at)) places.set(at, i);
  });
  return places;
}

const cell = (rows: Rows, name: string, i: number | undefined): unknown => {
  const list = rows[name];
  return i !== undefined && Array.isArray(list) ? list[i] : undefined;
};

const isEmpty = ({ at: _, ...figures }: WeatherHour): boolean =>
  Object.values(figures).every((value) => value === null);

/**
 * The hours out of Open-Meteo's two answers, from the hour it is now.
 *
 * Matched by the hour each NAMES: the two services answer separately, and a
 * row of waves shifted by one is a wrong forecast that looks right.
 */
export function hoursFromOpenMeteo(forecast: unknown, marine: unknown, offset: string, now: number): WeatherHour[] {
  const air = rowsOf(forecast);
  const sea = rowsOf(marine);
  const inAir = placesOf(air, offset);
  const inSea = placesOf(sea, offset);
  return [...new Set([...inAir.keys(), ...inSea.keys()])]
    .filter((at) => at > now - HOUR_MS)
    .sort((a, b) => a - b)
    .map((at): WeatherHour => {
      const a = inAir.get(at);
      return {
        at: new Date(at).toISOString(),
        waveHeightM: figure(cell(sea, 'wave_height', inSea.get(at)), 0, WAVE_MAX_M),
        windKn: figure(cell(air, 'wind_speed_10m', a), 0, WIND_MAX_KN),
        tempC: figure(cell(air, 'temperature_2m', a), TEMP_MIN_C, TEMP_MAX_C),
        rainMm: figure(cell(air, 'precipitation', a), 0, RAIN_MAX_MM),
        rainChancePct: figure(cell(air, 'precipitation_probability', a), 0, 100),
        weatherCode: wmoCode(cell(air, 'weather_code', a)),
      };
    })
    .filter((hour) => !isEmpty(hour))
    .slice(0, HOURS_ASKED);
}

/** The hours of a reading that have not struck yet. A reading kept too long has none, and that is the answer. */
export const hoursAhead = (w: Pick<AreaWeather, 'hours'>, now: number): WeatherHour[] =>
  (w.hours ?? []).filter((hour) => Date.parse(hour.at) > now).slice(0, HOURS_SHOWN);

export interface HourPick { value: number; at: string }

/**
 * The first hour to reach the furthest figure, as it will be PRINTED.
 *
 * Rounded before comparing: 0.52 m and 0.54 m are both "0.5" on the card, and
 * naming the later one points at a figure that looks like all its neighbours.
 */
function furthest(hours: readonly WeatherHour[], key: HourFigure, digits: number, sign: 1 | -1): HourPick | null {
  const scale = 10 ** digits;
  return hours.reduce<HourPick | null>((best, hour) => {
    const raw = hour[key];
    if (raw === null) return best;
    const value = Math.round(raw * scale) / scale;
    return best === null || sign * value > sign * best.value ? { value, at: hour.at } : best;
  }, null);
}

export const highest = (hours: readonly WeatherHour[], key: HourFigure, digits: number): HourPick | null =>
  furthest(hours, key, digits, 1);
export const lowest = (hours: readonly WeatherHour[], key: HourFigure, digits: number): HourPick | null =>
  furthest(hours, key, digits, -1);

/** Whether every hour was given, one after the other, and prints the same figure: then there is no peak to name. */
export function isLevel(hours: readonly WeatherHour[], key: HourFigure, digits: number): boolean {
  if (hours.length < 2 || hours.some((hour) => hour[key] === null)) return false;
  const reach = Date.parse(hours[hours.length - 1]!.at) - Date.parse(hours[0]!.at);
  return reach === (hours.length - 1) * HOUR_MS && highest(hours, key, digits)!.value === lowest(hours, key, digits)!.value;
}

/** From here up a WMO code is fog, rain, snow or a storm: something to plan around, not a change of cloud. */
const NOTABLE_FROM = 45;

export interface SkyMoment { code: number; at: string }

/** `notable` holds one moment or two, in the order they come. */
export type SkyAhead =
  | { kind: 'notable'; moments: SkyMoment[] }
  | { kind: 'change'; code: number; at: string }
  | { kind: 'same'; code: number };

const sameSky = (a: number, b: number): boolean => weatherDescription(a)?.en === weatherDescription(b)?.en;

/**
 * What is worth saying about the sky ahead.
 *
 * Fog, rain or a storm before a mere change of cloud: a card that said
 * "overcast around 05:00" with a thunderstorm at 09:00 would have hidden the
 * thunderstorm. Both when it starts and when it is worst (the highest code; a
 * thunderstorm is the top of the table), because either alone misleads - the
 * storm at 08:00 says nothing of the rain from 05:00. Failing those, the
 * first hour that reads differently from now; failing that, that nothing
 * changes.
 */
export function skyAhead(hours: readonly WeatherHour[], nowCode: number | null): SkyAhead | null {
  const known = hours.flatMap((hour): SkyMoment[] => (hour.weatherCode === null ? [] : [{ code: hour.weatherCode, at: hour.at }]));
  if (known.length === 0) return null;
  const notable = known.filter((hour) => hour.code >= NOTABLE_FROM);
  if (notable.length > 0) {
    const first = notable[0]!;
    const worst = notable.reduce((a, b) => (b.code > a.code ? b : a));
    return { kind: 'notable', moments: sameSky(first.code, worst.code) ? [first] : [first, worst] };
  }
  const change = known.find((hour) => nowCode === null || !sameSky(hour.code, nowCode));
  if (change) return { kind: 'change', ...change };
  return nowCode === null ? null : { kind: 'same', code: nowCode };
}

/** Where a figure is reached, unless most of the hours print that same one: marking it then points at a difference that is not there. */
function marked(hours: readonly WeatherHour[], key: HourFigure, digits: number, pick: HourPick | null): string[] {
  if (pick === null) return [];
  const scale = 10 ** digits;
  const known = hours.flatMap((hour) => (hour[key] === null ? [] : [Math.round(hour[key] * scale) / scale]));
  return known.filter((value) => value === pick.value).length * 2 > known.length ? [] : [pick.at];
}

/**
 * The hours to look at first (ISO), so that a strip of twelve has somewhere to
 * start: the ones the panel names in words - the highest wave and strongest
 * wind, the warmest and the coolest, the likeliest rain, the sky's next turn.
 * A turn is marked however long the new sky lasts, because it is a moment.
 */
export function standoutHours(hours: readonly WeatherHour[], key: WeatherCategoryKey, nowCode: number | null): string[] {
  const top = (figure: HourFigure, digits: number) => marked(hours, figure, digits, highest(hours, figure, digits));
  switch (key) {
    case 'waves': return [...new Set([...top('waveHeightM', 1), ...top('windKn', 0)])];
    case 'temp': return [...top('tempC', 0), ...marked(hours, 'tempC', 0, lowest(hours, 'tempC', 0))];
    case 'rain': return hours.some((hour) => hour.rainChancePct !== null) ? top('rainChancePct', 0) : top('rainMm', 1);
    case 'weather': {
      const next = skyAhead(hours, nowCode);
      if (next === null || next.kind === 'same') return [];
      return next.kind === 'change' ? [next.at] : next.moments.map((moment) => moment.at);
    }
  }
}
