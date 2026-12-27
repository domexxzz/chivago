/**
 * What each of the weather card's four buttons says when it is pressed: the
 * figure for now, and the one or two things that stand out in the hours ahead.
 *
 * FIGURES AND TIMES, NO VERDICTS. Never "calm" and never "safe": the model
 * said half a metre on a night the Meteorological Department was warning of
 * rough seas in the same gulf (28 December 2026). The card prints the official
 * notice right below, and a word of comfort here would argue with it.
 */
import {
  highest, isLevel, lowest, skyAhead, weatherDescription,
  type AreaWeather, type Bilingual, type HourFigure, type HourPick, type WeatherCategoryKey, type WeatherHour,
} from '@chivago/core';

import { formatDecimal, formatTime } from './format.ts';
import { t } from './locale.ts';

const HOUR_MS = 3_600_000;

/** "22:45" on the island's clock, whatever the phone's own is set to. */
export const clock = (iso: string): string =>
  formatTime(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Bangkok' });

export const metres = (m: number): string => {
  const n = formatDecimal(m, 1);
  return t({ en: `${n} m`, th: `${n} ม.`, zh: `${n} 米` });
};
export const millimetres = (mm: number): string => {
  const n = formatDecimal(mm, 1);
  return t({ en: `${n} mm`, th: `${n} มม.`, zh: `${n} 毫米` });
};
export const seconds = (s: number): string => {
  const n = formatDecimal(s, 1);
  return t({ en: `${n} s`, th: `${n} วินาที`, zh: `${n} 秒` });
};
export const knots = (kn: number, digits = 0): string => {
  const n = formatDecimal(kn, digits);
  return t({ en: `${n} kn`, th: `${n} นอต`, zh: `${n} 节` });
};
const wind = (said: string): string => t({ en: `Wind ${said}`, th: `ลม ${said}`, zh: `风速 ${said}` });
const around = (iso: string): string => {
  const at = clock(iso);
  return t({ en: ` around ${at}`, th: ` ราว ${at} น.`, zh: `，约 ${at}` });
};

const NAMES: Record<WeatherCategoryKey, Bilingual> = {
  waves: { en: 'Waves', th: 'คลื่น', zh: '浪高' },
  temp: { en: 'Temperature', th: 'อุณหภูมิ', zh: '气温' },
  weather: { en: 'Sky', th: 'ท้องฟ้า', zh: '天气' },
  rain: { en: 'Rain', th: 'ฝน', zh: '降雨' },
};

/** When a figure was read: now, at a time that is known, or earlier with no time to give. */
export type ReadWhen = 'now' | 'earlier' | { at: string };

const fromStation = (w: AreaWeather): boolean => w.provider === 'tmd-station';

/**
 * One reading can hold figures of two ages. The island's station reports every
 * three hours and gives the temperature and the wind; the sea, the sky and the
 * rain beside them are the model's, for now. `observedAt` is the station's
 * hour, so it dates the first two and says nothing about the rest.
 */
export function readWhen(w: AreaWeather, key: WeatherCategoryKey, isNow: boolean): ReadWhen {
  if (fromStation(w) && key === 'temp') return w.observedAt === null ? 'earlier' : { at: w.observedAt };
  if (isNow) return 'now';
  return fromStation(w) || w.observedAt === null ? 'earlier' : { at: w.observedAt };
}

/** "Waves now", or "Waves at 23:00" when that is when they were read. */
export function panelTitle(key: WeatherCategoryKey, when: ReadWhen): string {
  const name = t(NAMES[key]);
  if (when === 'now') return t({ en: `${name} now`, th: `${name}ตอนนี้`, zh: `当前${name}` });
  if (when === 'earlier') return t({ en: `${name}, last read`, th: `${name}ที่อ่านได้ล่าสุด`, zh: `最近一次${name}` });
  const at = clock(when.at);
  return t({ en: `${name} at ${at}`, th: `${name}เมื่อ ${at} น.`, zh: `${at} 的${name}` });
}

/** The wind beside the waves, with its hour when a station gave it. */
function windBeside(w: AreaWeather): string | null {
  if (w.windKn === null) return null;
  const said = wind(knots(w.windKn, 1));
  if (!fromStation(w) || w.observedAt === null) return said;
  const at = clock(w.observedAt);
  return t({ en: `${said} at ${at}`, th: `${said} เมื่อ ${at} น.`, zh: `${said}（${at}）` });
}

/** The figure itself, and the smaller ones that belong beside it. */
export function panelNow(w: AreaWeather, key: WeatherCategoryKey, isNow: boolean): { figure: string; beside: string[] } | null {
  switch (key) {
    case 'waves': {
      if (w.waveHeightM === null) return null;
      const period = w.wavePeriodS === null ? null : seconds(w.wavePeriodS);
      const beside = [
        period === null ? null : t({ en: `Wave period ${period}`, th: `คาบคลื่น ${period}`, zh: `波浪周期 ${period}` }),
        windBeside(w),
      ].filter((said): said is string => said !== null);
      return { figure: metres(w.waveHeightM), beside };
    }
    case 'temp':
      return w.tempC === null ? null : { figure: `${formatDecimal(w.tempC, 1)}°C`, beside: [] };
    case 'weather': {
      const sky = weatherDescription(w.weatherCode);
      return sky === null ? null : { figure: t(sky), beside: [] };
    }
    case 'rain':
      if (w.rainMm === null) return null;
      return {
        figure: millimetres(w.rainMm),
        beside: w.rainMm === 0 && isNow ? [t({ en: 'No rain right now', th: 'ตอนนี้ไม่มีฝน', zh: '目前无降雨' })] : [],
      };
  }
}

/** The hours that hold a figure for this button. Rain is told by its chance, and by its depth where no chance was given. */
export const hoursOf = (hours: readonly WeatherHour[], key: WeatherCategoryKey): WeatherHour[] =>
  hours.filter((hour) => {
    switch (key) {
      case 'waves': return hour.waveHeightM !== null;
      case 'temp': return hour.tempC !== null;
      case 'weather': return hour.weatherCode !== null;
      case 'rain': return hour.rainChancePct !== null || hour.rainMm !== null;
    }
  });

const line = (pick: HourPick | null, words: (value: string) => Bilingual, print: (n: number) => string): string | null =>
  pick === null ? null : t(words(print(pick.value))) + around(pick.at);

const degrees = (c: number): string => `${formatDecimal(c, 0)}°C`;

/**
 * Said in place of a highest and a lowest when every hour prints the same:
 * "highest 0.5 m around 03:00" names a peak that is not there.
 */
const level = (hours: WeatherHour[], key: HourFigure, digits: number, words: (value: string) => Bilingual, print: (n: number) => string): string | null =>
  (isLevel(hours, key, digits) ? t(words(print(highest(hours, key, digits)!.value))) : null);

function waveLines(hours: WeatherHour[], span: WeatherHour[]): (string | null)[] {
  return [
    level(span, 'waveHeightM', 1, (m) => ({ en: `Waves ${m} in every hour of it`, th: `คลื่น ${m} ทุกชั่วโมง`, zh: `每小时浪高均为 ${m}` }), metres)
      ?? line(highest(hours, 'waveHeightM', 1), (m) => ({ en: `Highest ${m}`, th: `สูงสุด ${m}`, zh: `最高 ${m}` }), metres),
    level(span, 'windKn', 0, (kn) => ({ en: `Wind ${kn} in every hour of it`, th: `ลม ${kn} ทุกชั่วโมง`, zh: `每小时风速均为 ${kn}` }), knots)
      ?? line(highest(hours, 'windKn', 0), (kn) => ({ en: `Strongest wind ${kn}`, th: `ลมแรงสุด ${kn}`, zh: `最大风速 ${kn}` }), knots),
  ];
}

function airLines(hours: WeatherHour[], span: WeatherHour[]): (string | null)[] {
  const alike = level(span, 'tempC', 0, (c) => ({ en: `${c} in every hour of it`, th: `${c} ทุกชั่วโมง`, zh: `每小时均为 ${c}` }), degrees);
  if (alike !== null) return [alike];
  return [
    line(highest(hours, 'tempC', 0), (c) => ({ en: `Warmest ${c}`, th: `ร้อนสุด ${c}`, zh: `最高 ${c}` }), degrees),
    line(lowest(hours, 'tempC', 0), (c) => ({ en: `Coolest ${c}`, th: `เย็นสุด ${c}`, zh: `最低 ${c}` }), degrees),
  ];
}

function rainLines(hours: WeatherHour[], span: WeatherHour[]): (string | null)[] {
  const total = hours.reduce((sum, hour) => sum + (hour.rainMm ?? 0), 0);
  const chance = highest(hours, 'rainChancePct', 0);
  if (total < 0.05 && (chance === null || chance.value === 0)) {
    return [t({ en: 'This forecast has no rain in it', th: 'พยากรณ์ช่วงนี้ไม่มีฝน', zh: '此时段预报无降雨' })];
  }
  // Under a tenth is printed "0 mm", which beside a chance reads as a
  // contradiction; and a sum with an hour missing is not the total.
  const depth = total < 0.05 || hours.some((hour) => hour.rainMm === null) ? null : millimetres(total);
  return [
    chance !== null && chance.value > 0
      ? line(chance, (p) => ({ en: `Highest chance of rain ${p}`, th: `โอกาสฝนสูงสุด ${p}`, zh: `最高降雨概率 ${p}` }), (p) => `${p}%`)
      : null,
    // Nobody gave a chance: the wettest hour is then the one to know.
    chance === null
      ? level(span, 'rainMm', 1, (mm) => ({ en: `Rain ${mm} in every hour of it`, th: `ฝน ${mm} ทุกชั่วโมง`, zh: `每小时降雨量均为 ${mm}` }), millimetres)
        ?? line(highest(hours, 'rainMm', 1), (mm) => ({ en: `Most rain ${mm}`, th: `ฝนมากสุด ${mm}`, zh: `最大降雨量 ${mm}` }), millimetres)
      : null,
    depth === null ? null : t({ en: `About ${depth} in all`, th: `รวมทั้งช่วงราว ${depth}`, zh: `合计约 ${depth}` }),
  ];
}

function skyLines(hours: WeatherHour[], nowCode: number | null): (string | null)[] {
  const next = skyAhead(hours, nowCode);
  if (next === null) return [];
  if (next.kind === 'notable') return next.moments.map(({ code, at }) => {
    const words = weatherDescription(code);
    return words === null ? null : t(words) + around(at);
  });
  const words = weatherDescription(next.code);
  if (words === null) return [];
  const sky = t(words);
  if (next.kind === 'same') return [t({ en: `${sky} in every hour of it`, th: `${sky}ทุกชั่วโมง`, zh: `每小时均为${sky}` })];
  const turned = sky.toLowerCase();
  return [t({ en: `Turning ${turned}`, th: `เปลี่ยนเป็น${turned}`, zh: `转为${turned}` }) + around(next.at)];
}

/**
 * One or two lines: what stands out in the hours ahead, and when. `ahead` is
 * every hour the forecast gave; `hours`, those with a figure for this button.
 *
 * "In every hour" is asked of what the title says it covers. Hours missing at
 * the end shorten the title; missing at the start they do not, and a rough
 * start whose waves nobody gave must not be told as level.
 */
export function panelAhead(key: WeatherCategoryKey, hours: WeatherHour[], nowCode: number | null, ahead: WeatherHour[]): string[] {
  const span = hours[0]?.at === ahead[0]?.at ? hours : ahead;
  const said = (() => {
    switch (key) {
      case 'waves': return waveLines(hours, span);
      case 'temp': return airLines(hours, span);
      case 'weather': return skyLines(hours, nowCode);
      case 'rain': return rainLines(hours, span);
    }
  })();
  return said.filter((words): words is string => words !== null);
}

/** What one hour's column prints, and the smaller figure under it. The sky's column prints a picture instead. */
export function hourFigures(hour: WeatherHour, key: WeatherCategoryKey): { main: string; under: string | null } {
  switch (key) {
    case 'waves': return { main: metres(hour.waveHeightM ?? 0), under: hour.windKn === null ? null : knots(hour.windKn) };
    case 'temp': return { main: `${formatDecimal(hour.tempC ?? 0, 0)}°`, under: null };
    case 'weather': {
      const sky = weatherDescription(hour.weatherCode);
      return { main: sky === null ? '' : t(sky), under: null };
    }
    case 'rain': {
      const depth = hour.rainMm !== null && hour.rainMm >= 0.05 ? millimetres(hour.rainMm) : null;
      return hour.rainChancePct === null
        ? { main: millimetres(hour.rainMm ?? 0), under: null }
        : { main: `${formatDecimal(hour.rainChancePct, 0)}%`, under: depth };
    }
  }
}

/** A scale of colours in words: what it measures, and the figures printed under it from one end to the other. */
export interface ScaleKeyWords { scale: 'temp' | 'waves' | 'wind' | 'rain' | 'rainDepth'; name: string; from: number; to: number; ticks: string[] }

/** What the colours of the hours stand for. The sky's have none: its marks carry their names. */
export function scaleKeys(key: WeatherCategoryKey, isRainByDepth: boolean, hasWind: boolean): ScaleKeyWords[] {
  switch (key) {
    case 'waves': {
      const sea: ScaleKeyWords = { scale: 'waves', name: t(NAMES.waves), from: 0, to: 2, ticks: ['0', '1', t({ en: '2+ m', th: '2+ ม.', zh: '2+ 米' })] };
      if (!hasWind) return [sea];
      return [sea, { scale: 'wind', name: t({ en: 'Wind', th: 'ลม', zh: '风速' }), from: 0, to: 30, ticks: ['0', '15', t({ en: '30+ kn', th: '30+ นอต', zh: '30+ 节' })] }];
    }
    case 'temp': return [{ scale: 'temp', name: t(NAMES.temp), from: 15, to: 35, ticks: ['≤15°', '20°', '25°', '30°', '35°+'] }];
    case 'weather': return [];
    case 'rain': return [isRainByDepth
      ? { scale: 'rainDepth', name: t(NAMES.rain), from: 0, to: 10, ticks: ['0', '5', t({ en: '10+ mm', th: '10+ มม.', zh: '10+ 毫米' })] }
      : { scale: 'rain', name: t({ en: 'Chance of rain', th: 'โอกาสฝน', zh: '降雨概率' }), from: 0, to: 100, ticks: ['0%', '50%', '100%'] }];
  }
}

/** The same column, spoken. */
export function spokenHour(hour: WeatherHour, key: WeatherCategoryKey): string {
  const { main, under } = hourFigures(hour, key);
  return [clock(hour.at), main, key === 'waves' && under !== null ? wind(under) : under].filter(Boolean).join(', ');
}

/** How far the forecast reaches, told by its last hour: one missing in the middle does not shorten it. */
export function hoursTitle(hours: readonly WeatherHour[], now: number): string {
  const count = Math.max(1, Math.ceil((Date.parse(hours[hours.length - 1]!.at) - now) / HOUR_MS));
  if (count === 1) return t({ en: 'Forecast for the next hour', th: 'พยากรณ์ชั่วโมงข้างหน้า', zh: '未来 1 小时预报' });
  return t({ en: `Forecast for the next ${count} hours`, th: `พยากรณ์ ${count} ชั่วโมงข้างหน้า`, zh: `未来 ${count} 小时预报` });
}

export const noHours: Bilingual = {
  en: 'No hour-by-hour forecast right now', th: 'ตอนนี้ยังไม่มีพยากรณ์รายชั่วโมง', zh: '暂无逐小时预报',
};
