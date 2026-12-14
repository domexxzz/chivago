/**
 * Open-Meteo answers for drift tests: a uniform current and a steady wind,
 * in exactly the shape the two endpoints return, so a test can change one
 * field and watch it be refused.
 */

import { LATITUDES, LONGITUDES } from './drift-model.ts';
import { MARINE_URL, WEATHER_URL } from './drift-forcing.ts';

const HOUR_MS = 3_600_000;

export interface FakeSea {
  /** km/h, and the compass direction the current flows TOWARDS. */
  currentKmh?: number;
  currentTowards?: number;
  /** m/s, and the compass direction the wind blows FROM. */
  windMs?: number;
  windFrom?: number;
}

/** Every Bangkok hour of the days around `start`, as Open-Meteo lists them. */
export function bangkokHoursAround(start: number, days = 3): string[] {
  const first = Math.floor((start + 7 * HOUR_MS) / 86_400_000) * 86_400_000 - 7 * HOUR_MS;
  return Array.from({ length: days * 24 }, (_, i) =>
    new Date(first + i * HOUR_MS + 7 * HOUR_MS).toISOString().slice(0, 16),
  );
}

export function marineAnswer(start: number, sea: FakeSea = {}): unknown[] {
  const time = bangkokHoursAround(start);
  return LATITUDES.flatMap((latitude) =>
    LONGITUDES.map((longitude) => ({
      latitude,
      longitude,
      hourly_units: { ocean_current_velocity: 'km/h', ocean_current_direction: '°' },
      hourly: {
        time,
        ocean_current_velocity: time.map(() => sea.currentKmh ?? 1.8),
        ocean_current_direction: time.map(() => sea.currentTowards ?? 90),
      },
    })),
  );
}

export function weatherAnswer(start: number, sea: FakeSea = {}): unknown {
  const time = bangkokHoursAround(start);
  return {
    latitude: 13.15,
    longitude: 100.81,
    hourly_units: { wind_speed_10m: 'm/s', wind_direction_10m: '°' },
    hourly: {
      time,
      wind_speed_10m: time.map(() => sea.windMs ?? 4),
      wind_direction_10m: time.map(() => sea.windFrom ?? 270),
    },
  };
}

/** A `fetch` that answers the two Open-Meteo endpoints and records what it was asked. */
export function fakeOpenMeteo(marine: unknown, weather: unknown, status = 200) {
  const asked: string[] = [];
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = String(input);
    asked.push(url);
    const body = url.startsWith(MARINE_URL) ? marine : url.startsWith(WEATHER_URL) ? weather : null;
    if (body === null) return new Response('unexpected', { status: 404 });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { fetchImpl, asked };
}
