/**
 * What each colour on the weather panel stands for.
 *
 * Every hour used to have the same blue bar (the owner, 28 December 2026: "the
 * bars all look the same"). Given colours, on white, they still sank into the
 * card: "too little contrast, as if there were nothing to look at". Measured,
 * half a metre of sea stood 2.4 to 1 from the white and its empty measure 1.15.
 *
 * So each button now opens a dark panel of its own, as Apple's weather app
 * does, and what is on it is bright: the more sea, wind or rain, the brighter.
 *
 * The air follows the bands of that same app - blue under 15°, green to 20°,
 * yellow to 25°, orange to 30°, red from there - which is what most phones here
 * already show. The sea, the wind and the rain have one family each. NEVER
 * GREEN TO RED for those: green waves would read as "safe to cross", and
 * nobody here can promise that.
 */
import type { WeatherCategoryKey } from '@chivago/core';

type ColourStop = readonly [figure: number, colour: string];
export type ScaleName = 'temp' | 'waves' | 'wind' | 'rain' | 'rainDepth';

const RAIN_SHADES = ['#4A8BF5', '#6FB1FF', '#A9D4FF', '#EAF5FF'] as const;

export const SCALES: Record<ScaleName, readonly ColourStop[]> = {
  /** °C. Each colour sits in the middle of its band; the lime at 20° keeps green to yellow from passing through mud. */
  temp: [[8, '#5AA9FF'], [14, '#4CC7F5'], [17.5, '#3FD68A'], [20, '#A6E04A'], [22.5, '#FFD60A'], [27.5, '#FF9F0A'], [33, '#FF6257'], [40, '#FF6088']],
  /** Metres. Nearly white from two up, as the sea itself is. */
  waves: [[0, '#1FA3BA'], [0.5, '#2ED0E0'], [1, '#6AE4EF'], [1.5, '#A8F1F6'], [2, '#F2FEFF']],
  /** Knots. Light throughout, because the figure is printed on it. */
  wind: [[0, '#7FA8FA'], [10, '#9FBFFC'], [20, '#C2D8FE'], [30, '#EAF2FF']],
  /** Per cent. */
  rain: [[0, RAIN_SHADES[0]], [35, RAIN_SHADES[1]], [70, RAIN_SHADES[2]], [100, RAIN_SHADES[3]]],
  /** Millimetres in the hour, for a forecast that gave no chance. */
  rainDepth: [[0, RAIN_SHADES[0]], [2, RAIN_SHADES[1]], [6, RAIN_SHADES[2]], [10, RAIN_SHADES[3]]],
};

const channels = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The colour of a figure on its scale, blended between the two it stands between. */
export function colourAt(scale: ScaleName, figure: number): string {
  const stops = SCALES[scale];
  const above = stops.findIndex(([at]) => at >= figure);
  if (above === 0) return stops[0]![1].toLowerCase();
  if (above === -1) return stops[stops.length - 1]![1].toLowerCase();
  const [[lowAt, low], [highAt, high]] = [stops[above - 1]!, stops[above]!];
  const share = (figure - lowAt) / (highAt - lowAt);
  const to = channels(high);
  return `#${channels(low).map((c, i) => Math.round(c + (to[i]! - c) * share).toString(16).padStart(2, '0')).join('')}`;
}

/** What is written on a panel, and how much white is laid over it for an empty measure and for the hour that stands out. */
export const ON_SURFACE = { ink: '#FFFFFF', soft: '#CFE0EA', track: 0.12, plate: 0.18, edge: 0.4 } as const;
export const veil = (share: number): string => `rgba(255,255,255,${share})`;

/** The same white mixed in, for what must not show the plate through it: a measure on the marked hour was paler than its neighbours. */
export const paled = (hex: string, share: number): string =>
  `#${channels(hex).map((c) => Math.round(c * (1 - share) + 255 * share).toString(16).padStart(2, '0')).join('')}`;

/** A panel: its own dark colour, and the bright tile whose mark is cut out in it. */
export interface PanelColours { surface: string; tile: string }

/**
 * Four even steps from the green of the sea on the left to the blue of the
 * rain on the right. The owner turned down a plum and a violet in the middle
 * for this (28 December 2026). The sky's tile is only what it is until the sky
 * is known: weather-icons.ts gives it the sun's gold or the moon's cream.
 */
export const CATEGORY_COLOURS: Record<WeatherCategoryKey, PanelColours> = {
  waves: { surface: '#053A50', tile: '#2ED0E0' },
  temp: { surface: '#093459', tile: '#FF9F0A' },
  weather: { surface: '#0D2E61', tile: '#FFFFFF' },
  rain: { surface: '#11286A', tile: '#8CC4FF' },
};

/** Each button's mark while it is not pressed, on white. */
export const ON_WHITE: Record<WeatherCategoryKey, string> = { waves: '#0B7F96', temp: '#C24E0C', weather: '#3F6190', rain: '#2456CF' };
