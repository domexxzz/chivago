import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { NO_WEATHER } from './weather.ts';
import {
  HOURS_ASKED, HOURS_SHOWN, highest, hoursAhead, hoursFromOpenMeteo, lowest, skyAhead, type WeatherHour,
} from './weather-hours.ts';

const OFFSET = '+07:00';
const at = (clock: string) => Date.parse(`2026-12-28T${clock}:00+07:00`);
const NOW = at('01:15');

/** The shape Open-Meteo answered with for Ko Sichang on 28 December 2026, cut to four hours. */
const TIMES = ['2026-12-28T01:00', '2026-12-28T02:00', '2026-12-28T03:00', '2026-12-28T04:00'];
const air = (over: Record<string, unknown> = {}) => ({
  current: { time: '2026-12-28T01:15', temperature_2m: 22.2 },
  hourly: {
    time: TIMES,
    temperature_2m: [22.4, 21.8, 21.1, 20.7],
    precipitation: [0, 0, 0.4, 1.1],
    precipitation_probability: [0, 5, 40, 65],
    wind_speed_10m: [10.1, 9.6, 9.1, 12.4],
    weather_code: [0, 1, 2, 61],
    ...over,
  },
});
const sea = (over: Record<string, unknown> = {}) => ({
  current: { time: '2026-12-28T01:15', wave_height: 0.48 },
  hourly: { time: TIMES, wave_height: [0.48, 0.5, 0.52, 0.7], ...over },
});
const read = (f: unknown, m: unknown) => hoursFromOpenMeteo(f, m, OFFSET, NOW);
const hour = (clock: string, over: Partial<WeatherHour> = {}): WeatherHour => ({
  at: new Date(at(clock)).toISOString(),
  waveHeightM: null, windKn: null, tempC: null, rainMm: null, rainChancePct: null, weatherCode: null, ...over,
});

describe('reading the hours', () => {
  test('the sky and the sea are laid on the same hours, on the Thai clock', () => {
    const hours = read(air(), sea());
    assert.equal(hours.length, 4);
    assert.deepEqual(hours[2], {
      at: '2026-12-27T20:00:00.000Z',
      waveHeightM: 0.52, windKn: 9.1, tempC: 21.1, rainMm: 0.4, rainChancePct: 40, weatherCode: 2,
    });
  });

  test('they are matched by the hour they name, not by their place in the list', () => {
    const hours = read(air(), sea({ time: TIMES.slice(1), wave_height: [0.5, 0.52, 0.7] }));
    assert.equal(hours[0]!.waveHeightM, null, 'the sea said nothing about 01:00');
    assert.equal(hours[1]!.waveHeightM, 0.5);
    assert.equal(hours[3]!.waveHeightM, 0.7);
  });

  test('either service may be missing without taking the other down', () => {
    for (const gone of [null, undefined, {}, 'busy', { hourly: null }, { hourly: { time: 'x' } }]) {
      assert.deepEqual(read(air(), gone).map((h) => [h.tempC, h.waveHeightM]), [[22.4, null], [21.8, null], [21.1, null], [20.7, null]]);
      assert.deepEqual(read(gone, sea()).map((h) => [h.tempC, h.waveHeightM]), [[null, 0.48], [null, 0.5], [null, 0.52], [null, 0.7]]);
      assert.deepEqual(read(gone, gone), []);
    }
  });

  test('inland the sea is null for every hour, never a nought', () => {
    const hours = read(air(), sea({ wave_height: [null, null, null, null] }));
    assert.ok(hours.length > 0 && hours.every((h) => h.waveHeightM === null));
  });

  test('a figure out of range, text, or a list that is too short is absent, and its hour still stands', () => {
    const hours = read(air({ temperature_2m: [22.4, 900, 'warm'], precipitation_probability: [0, 140, -3, 65], weather_code: [0, 1.5, 2, 61] }), sea());
    assert.deepEqual(hours.map((h) => h.tempC), [22.4, null, null, null]);
    assert.deepEqual(hours.map((h) => h.rainChancePct), [0, null, null, 65]);
    assert.deepEqual(hours.map((h) => h.weatherCode), [0, null, 2, 61]);
  });

  test('an hour that is not one is dropped, and so is an hour with nothing in it', () => {
    const hours = read(
      air({ time: ['2026-12-28T01:00', 'soon', null, '2026-12-28T04:00'], temperature_2m: [22.4, 1, 1, null], precipitation: [], precipitation_probability: [], wind_speed_10m: [], weather_code: [] }),
      null,
    );
    assert.deepEqual(hours.map((h) => h.at), ['2026-12-27T18:00:00.000Z']);
  });

  test('a week of hours is cut to the ones asked for, starting with the hour it is', () => {
    const time = Array.from({ length: 72 }, (_, i) => {
      const local = new Date(Date.parse('2026-12-27T00:00:00Z') + i * 3_600_000).toISOString();
      return local.slice(0, 16);
    });
    const hours = read({ hourly: { time, temperature_2m: time.map(() => 25) } }, null);
    assert.equal(hours.length, HOURS_ASKED);
    assert.equal(hours[0]!.at, new Date(at('01:00')).toISOString());
  });
});

describe('the hours still ahead', () => {
  const w = (hours?: WeatherHour[]) => ({ ...NO_WEATHER, ...(hours ? { hours } : {}) });

  test('the hour already begun is not ahead, and one that starts this minute is not either', () => {
    const hours = [hour('01:00', { tempC: 22 }), hour('02:00', { tempC: 21 }), hour('03:00', { tempC: 20 })];
    assert.deepEqual(hoursAhead(w(hours), NOW).map((h) => h.tempC), [21, 20]);
    assert.deepEqual(hoursAhead(w(hours), at('02:00')).map((h) => h.tempC), [20]);
    assert.deepEqual(hoursAhead(w(hours), at('09:00')), [], 'yesterday’s answer says nothing about now');
  });

  test('never more than are shown, and an older server that sends none is no error', () => {
    const many = Array.from({ length: 13 }, (_, i) => hour(`${String(i + 1).padStart(2, '0')}:00`, { tempC: i }));
    assert.equal(hoursAhead(w(many), NOW).length, HOURS_SHOWN);
    assert.deepEqual(hoursAhead(w(), NOW), []);
  });
});

describe('what stands out in them', () => {
  const hours = [
    hour('02:00', { waveHeightM: 0.46, tempC: 21.8 }), hour('03:00', { waveHeightM: 0.52, tempC: 19.6 }),
    hour('04:00', { waveHeightM: 0.54, tempC: 19.64 }), hour('05:00', { waveHeightM: null, tempC: 27.2 }),
  ];

  test('the highest and the lowest, with the hour each is first reached', () => {
    // 0.52 and 0.54 are both shown as 0.5, and so is 0.46: naming 04:00 would
    // point at a figure that looks like its neighbours.
    assert.deepEqual(highest(hours, 'waveHeightM', 1), { value: 0.5, at: hours[0]!.at });
    assert.deepEqual(highest(hours, 'tempC', 0), { value: 27, at: hours[3]!.at });
    assert.deepEqual(lowest(hours, 'tempC', 1), { value: 19.6, at: hours[1]!.at });
  });

  test('nothing read is nothing found, never a nought', () => {
    assert.equal(highest(hours, 'rainMm', 1), null);
    assert.equal(lowest([], 'tempC', 0), null);
  });
});

describe('what the sky does next', () => {
  const sky = (...codes: (number | null)[]) => codes.map((c, i) => hour(`0${i + 2}:00`, { weatherCode: c }));

  test('rain, fog or a storm comes before a mere change of cloud, from when it starts to when it is worst', () => {
    const hours = sky(1, 3, 61, 95, 80);
    assert.deepEqual(skyAhead(hours, 1), { kind: 'notable', moments: [{ code: 61, at: hours[2]!.at }, { code: 95, at: hours[3]!.at }] });
    assert.equal(skyAhead(sky(3, 45), 1)?.kind, 'notable', 'fog matters to a boat');
  });

  test('and once, when its worst reads the same as its start', () => {
    const hours = sky(1, 61, 63, 65);
    assert.deepEqual(skyAhead(hours, 1), { kind: 'notable', moments: [{ code: 61, at: hours[1]!.at }] });
  });

  test('otherwise the first hour whose words differ from now', () => {
    const hours = sky(2, 3, 0);
    assert.deepEqual(skyAhead(hours, 1), { kind: 'change', code: 3, at: hours[1]!.at }, '1 and 2 are the same words');
  });

  test('or that nothing changes', () => {
    assert.deepEqual(skyAhead(sky(1, 2, 1), 1), { kind: 'same', code: 1 });
    // It is raining now and goes on raining: the rain is still the thing to say.
    assert.equal(skyAhead(sky(61, 61), 61)?.kind, 'notable');
  });

  test('with no code now, or none ahead, it says nothing', () => {
    assert.equal(skyAhead(sky(null, null), 1), null);
    assert.equal(skyAhead([], 1), null);
    assert.equal(skyAhead(sky(1, 1), null)?.kind, 'change', 'the first hour is news when now is not known');
  });
});
