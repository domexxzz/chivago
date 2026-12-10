/**
 * Currents and wind for one drift run, from Open-Meteo.
 *
 * The same two requests upstream's `forecast-worker.js` makes: Copernicus SMOC
 * surface currents (Open-Meteo's `meteofrance_currents`) on a 4 x 4 grid of
 * cells around the island, and 10 m wind at one point beside it. Each answer
 * is refused rather than repaired if it is not what the model was written
 * against - a cell that moved, a unit that changed, an hour with no value -
 * because a run computed from half a grid looks exactly like a real one.
 *
 * The fetch discipline is `coastal-intelligence.ts`'s: a timeout, a capped
 * body, and a refused redirect.
 */

import { LATITUDES, LONGITUDES, type Vector } from './drift-model.ts';

export const MARINE_URL = 'https://marine-api.open-meteo.com/v1/marine';
export const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast';

const HOUR_MS = 3_600_000;
const TIMEOUT_MS = 18_000;
/** Sixteen cells over two days is about 50 KB; a megabyte is something else. */
const MAX_BODY_BYTES = 1024 * 1024;
const RAD = Math.PI / 180;

export interface DriftForcing {
  /** Hourly vectors per SMOC cell, from the hour at or before the start. */
  sea: Vector[][];
  wind: Vector[];
  /** How far into its first hour the run starts. */
  elapsedHours: number;
}

export interface ForcingOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** `2026-11-17T04:00`, Bangkok wall time: what Open-Meteo returns for `timezone=Asia/Bangkok`. */
const bangkokHour = (ms: number): string => new Date(ms + 7 * HOUR_MS).toISOString().slice(0, 16);

async function readCapped(response: Response): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new Error('Open-Meteo answer too large');
    }
    text += decoder.decode(value, { stream: true });
  }
}

async function getJson(url: string, params: Record<string, string>, opts: ForcingOptions): Promise<unknown> {
  const full = new URL(url);
  full.search = new URLSearchParams(params).toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? TIMEOUT_MS);
  try {
    const response = await (opts.fetchImpl ?? fetch)(full.toString(), {
      signal: controller.signal,
      redirect: 'manual',
      headers: { accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} from ${full.hostname}`);
    return JSON.parse(await readCapped(response));
  } finally {
    clearTimeout(timer);
  }
}

interface HourlyAnswer {
  latitude?: number;
  longitude?: number;
  hourly_units?: Record<string, string>;
  hourly?: Record<string, unknown[]>;
}

/**
 * One location's answer as east/north vectors in m/s, one per requested hour.
 * `offset` is 180 for wind, which is reported as where it blows FROM.
 */
export function hourlyVectors(
  row: HourlyAnswer,
  [speedKey, directionKey]: [string, string],
  unit: 'km/h' | 'm/s',
  times: string[],
  offset: number,
): Vector[] {
  if (row.hourly_units?.[speedKey] !== unit) throw new Error(`Unexpected ${speedKey} units`);
  const h = row.hourly ?? {};
  const time = (h.time ?? []) as string[];
  const speeds = (h[speedKey] ?? []) as unknown[];
  const directions = (h[directionKey] ?? []) as unknown[];
  const index = new Map(time.map((value, i) => [value, i]));
  const ratio = unit === 'km/h' ? 1 / 3.6 : 1;
  return times.map((t): Vector => {
    const i = index.get(t);
    const speed = i === undefined ? NaN : speeds[i];
    const direction = i === undefined ? NaN : directions[i];
    if (
      typeof speed !== 'number' || typeof direction !== 'number' ||
      !Number.isFinite(speed) || !Number.isFinite(direction) ||
      speed < 0 || direction < 0 || direction > 360
    ) {
      throw new Error(`Missing forecast data for ${t}`);
    }
    return [Math.sin((direction + offset) * RAD) * speed * ratio, Math.cos((direction + offset) * RAD) * speed * ratio];
  });
}

/** The forcing a run of `hours` starting at `start` needs, or a thrown reason why not. */
export async function fetchDriftForcing(start: number, hours: number, opts: ForcingOptions = {}): Promise<DriftForcing> {
  const hourStart = Math.floor(start / HOUR_MS) * HOUR_MS;
  const last = Math.ceil((start + hours * HOUR_MS) / HOUR_MS) * HOUR_MS;
  const times: string[] = [];
  for (let t = hourStart; t <= last; t += HOUR_MS) times.push(bangkokHour(t));
  const range = { start_date: times[0].slice(0, 10), end_date: times[times.length - 1].slice(0, 10), timezone: 'Asia/Bangkok' };
  const cells = LATITUDES.flatMap((lat) => LONGITUDES.map((lon) => [lat, lon] as const));

  const [marine, weather] = await Promise.all([
    getJson(MARINE_URL, {
      ...range,
      latitude: cells.map((c) => c[0]).join(','),
      longitude: cells.map((c) => c[1]).join(','),
      models: 'meteofrance_currents',
      cell_selection: 'nearest',
      hourly: 'ocean_current_velocity,ocean_current_direction',
    }, opts),
    getJson(WEATHER_URL, {
      ...range,
      latitude: '13.15',
      longitude: '100.81',
      cell_selection: 'sea',
      wind_speed_unit: 'ms',
      hourly: 'wind_speed_10m,wind_direction_10m',
    }, opts),
  ]);

  if (!Array.isArray(marine) || marine.length !== cells.length) throw new Error('Incomplete current model grid');
  const sea = (marine as HourlyAnswer[]).map((cell, i) => {
    const [lat, lon] = cells[i];
    // `!(x <= limit)` rather than `x > limit`, so a missing coordinate (NaN) is refused too.
    if (!(Math.abs((cell.latitude ?? NaN) - lat) <= 0.005) || !(Math.abs((cell.longitude ?? NaN) - lon) <= 0.005)) {
      throw new Error('Current data moved out of grid');
    }
    return hourlyVectors(cell, ['ocean_current_velocity', 'ocean_current_direction'], 'km/h', times, 0);
  });
  const wind = hourlyVectors(weather as HourlyAnswer, ['wind_speed_10m', 'wind_direction_10m'], 'm/s', times, 180);
  return { sea, wind, elapsedHours: (start - hourStart) / HOUR_MS };
}
