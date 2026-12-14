import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { fetchDriftForcing } from './drift-forcing.ts';
import { fakeOpenMeteo, marineAnswer, weatherAnswer } from './drift-test-forcing.ts';

// 2026-12-04 09:05 in Bangkok: five minutes past the hour, like a real run.
const START = Date.parse('2026-12-04T02:05:00Z');

describe('fetching currents and wind for a drift run', () => {
  it('turns both answers into east/north vectors in metres per second, from the hour before the start', async () => {
    // Arrange: current 3.6 km/h towards the east, wind 4 m/s from the west.
    const { fetchImpl } = fakeOpenMeteo(
      marineAnswer(START, { currentKmh: 3.6, currentTowards: 90 }),
      weatherAnswer(START, { windMs: 4, windFrom: 270 }),
    );

    // Act
    const forcing = await fetchDriftForcing(START, 6, { fetchImpl });

    // Assert: both blow east, and the run starts a twelfth of the way into its first hour.
    assert.equal(forcing.sea.length, 16);
    assert.equal(forcing.sea[0].length, 8);
    assert.ok(Math.abs(forcing.sea[5][3][0] - 1) < 1e-12);
    assert.ok(Math.abs(forcing.sea[5][3][1]) < 1e-12);
    assert.ok(Math.abs(forcing.wind[0][0] - 4) < 1e-12);
    assert.ok(Math.abs(forcing.elapsedHours - 1 / 12) < 1e-12);
  });

  it('asks for the SMOC currents on the sixteen cells around the island, in Bangkok time', async () => {
    const { fetchImpl, asked } = fakeOpenMeteo(marineAnswer(START), weatherAnswer(START));
    await fetchDriftForcing(START, 6, { fetchImpl });
    const marine = new URL(asked.find((u) => u.includes('marine'))!);
    assert.equal(marine.searchParams.get('models'), 'meteofrance_currents');
    assert.equal(marine.searchParams.get('latitude')!.split(',').length, 16);
    assert.equal(marine.searchParams.get('timezone'), 'Asia/Bangkok');
    assert.equal(marine.searchParams.get('start_date'), '2026-12-04');
  });

  it('refuses a grid with a cell missing', async () => {
    const { fetchImpl } = fakeOpenMeteo(marineAnswer(START).slice(1), weatherAnswer(START));
    await assert.rejects(fetchDriftForcing(START, 6, { fetchImpl }), /Incomplete current model grid/);
  });

  it('refuses a cell that moved, or that came back with no coordinates', async () => {
    const moved = marineAnswer(START) as { latitude?: number }[];
    moved[3] = { ...moved[3], latitude: 13.5 };
    const { fetchImpl } = fakeOpenMeteo(moved, weatherAnswer(START));
    await assert.rejects(fetchDriftForcing(START, 6, { fetchImpl }), /moved out of grid/);

    const blank = marineAnswer(START) as { latitude?: number }[];
    delete blank[3].latitude;
    const second = fakeOpenMeteo(blank, weatherAnswer(START));
    await assert.rejects(fetchDriftForcing(START, 6, { fetchImpl: second.fetchImpl }), /moved out of grid/);
  });

  it('refuses currents reported in different units', async () => {
    const answer = marineAnswer(START) as { hourly_units: Record<string, string> }[];
    answer[0].hourly_units = { ...answer[0].hourly_units, ocean_current_velocity: 'm/s' };
    const { fetchImpl } = fakeOpenMeteo(answer, weatherAnswer(START));
    await assert.rejects(fetchDriftForcing(START, 6, { fetchImpl }), /Unexpected ocean_current_velocity units/);
  });

  it('refuses an hour with no value rather than drifting through it', async () => {
    const weather = weatherAnswer(START) as { hourly: { wind_speed_10m: (number | null)[] } };
    weather.hourly.wind_speed_10m[12] = null;
    const { fetchImpl } = fakeOpenMeteo(marineAnswer(START), weather);
    await assert.rejects(fetchDriftForcing(START, 6, { fetchImpl }), /Missing forecast data/);
  });

  it('refuses a redirect or an error status', async () => {
    const { fetchImpl } = fakeOpenMeteo(marineAnswer(START), weatherAnswer(START), 302);
    await assert.rejects(fetchDriftForcing(START, 6, { fetchImpl }), /HTTP 302/);
  });
});
