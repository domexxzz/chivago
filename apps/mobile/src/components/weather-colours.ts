/**
 * What each colour in the weather strip stands for.
 *
 * Every hour used to have the same blue bar, whatever it measured and however
 * much of it there was (the owner, 28 December 2026: "the bars all look the
 * same"). Now each measure has a scale of its own, on fixed figures, so a
 * colour means the same thing tonight as it does tomorrow.
 *
 * The air follows the bands of Apple's own weather app - blue under 15°,
 * green to 20°, yellow to 25°, orange to 30°, red from there - which is what
 * most phones here already show. The sea, the wind and the rain have one
 * family each that only gets darker. NEVER GREEN TO RED for those: green
 * waves would read as "safe to cross", and nobody here can promise that.
 */
import type { WeatherCategoryKey } from '@chivago/core';

type ColourStop = readonly [figure: number, colour: string];
export type ScaleName = 'temp' | 'waves' | 'wind' | 'rain' | 'rainDepth';

const RAIN_SHADES = ['#93BEF9', '#5593F3', '#2F62DC', '#3A2AA6'] as const;

export const SCALES: Record<ScaleName, readonly ColourStop[]> = {
  /** °C. Each colour sits in the middle of its band; the lime at 20° keeps green to yellow from passing through mud. */
  temp: [[8, '#3E8EF0'], [14, '#35A9DE'], [17.5, '#2FAE66'], [20, '#8CC63A'], [22.5, '#F0BE00'], [27.5, '#F58A1F'], [33, '#E0342F'], [40, '#A3123A']],
  /** Metres. */
  waves: [[0, '#8ADCDD'], [0.5, '#35B8C1'], [1, '#0F8DA5'], [1.5, '#0B5F86'], [2, '#143C6B']],
  /** Knots. Pale throughout, because the figure is printed on it. */
  wind: [[0, '#F1EDFC'], [10, '#DCD3F8'], [20, '#C4B6F2'], [30, '#B3A1EE']],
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

/** One button's own colour: its mark, and the pale tile behind it. */
export const CATEGORY_COLOURS: Record<WeatherCategoryKey, { mark: string; tile: string }> = {
  waves: { mark: '#0B7F96', tile: '#DDF3F5' },
  temp: { mark: '#C24E0C', tile: '#FDEBDD' },
  weather: { mark: '#52749D', tile: '#E6EEF7' },
  rain: { mark: '#2456CF', tile: '#E3ECFD' },
};
