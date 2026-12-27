/**
 * The ranges a weather figure has to sit in, shared by the reading of now
 * (weather.ts) and of the hours ahead (weather-hours.ts).
 *
 * A figure outside one is refused rather than clamped: a clamped reading is a
 * number nobody gave. The bounds are generous on purpose - they are here to
 * catch a feed that changed shape or units, not to second-guess the weather.
 */
export const WAVE_MAX_M = 30;
export const PERIOD_MAX_S = 30;
export const TEMP_MIN_C = -50;
export const TEMP_MAX_C = 60;
export const RAIN_MAX_MM = 500;
export const WIND_MAX_KN = 250;
export const WMO_MAX = 99;

/** A finite number inside its range, or null. Absent, text and NaN all read as "not given". */
export function figure(raw: unknown, min: number, max: number): number | null {
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= min && raw <= max ? raw : null;
}

/** A WMO code is a whole number or it is not a code. */
export function wmoCode(raw: unknown): number | null {
  const code = figure(raw, 0, WMO_MAX);
  return code !== null && Number.isInteger(code) ? code : null;
}
