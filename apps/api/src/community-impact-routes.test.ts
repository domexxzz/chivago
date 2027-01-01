import { strict as assert } from 'node:assert';
import { afterEach, describe, mock, test } from 'node:test';

/**
 * Which year the app is shown when it does not ask for one.
 *
 * The phone never sends a year, so the route's own default is what everybody
 * sees. It is the island's year: the server runs on UTC and would still be in
 * last year for the first seven hours of every 1 January.
 */

// As production runs. On a laptop in Thailand the machine's year and the
// island's are the same, and the test below would pass without the fix.
process.env.TZ = 'UTC';
delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_DB = ':memory:';

const { app, db } = await import('./server-node.ts');

db.prepare(
  `INSERT INTO community_metrics (key, label_en, label_th, actual, target, unit, year)
   VALUES ('activities','Community activities','กิจกรรมชุมชน',0,20,'',2026)
   ON CONFLICT(key) DO UPDATE SET target = 20, year = 2026`,
).run();

interface Community { year: number; metrics: { key: string; target: number }[] }

const communityAt = async (now: string, query = ''): Promise<Community> => {
  mock.timers.enable({ apis: ['Date'], now: new Date(now) });
  const res = await app.request(`/impact/community${query}`);
  assert.equal(res.status, 200);
  return ((await res.json()) as { data: Community }).data;
};

describe('the community block over HTTP', () => {
  afterEach(() => { mock.timers.reset(); });

  test('on New Year\'s Day it is the new year, and it is not blank', async () => {
    const data = await communityAt('2027-01-01T07:18:00.000Z');
    assert.equal(data.year, 2027);
    assert.equal(data.metrics.find((m) => m.key === 'activities')?.target, 20);
  });

  test('the year turns at the island midnight', async () => {
    assert.equal((await communityAt('2026-12-31T16:59:00.000Z')).year, 2026);
    mock.timers.reset();
    assert.equal((await communityAt('2026-12-31T17:01:00.000Z')).year, 2027);
  });

  test('last year can still be asked for', async () => {
    assert.equal((await communityAt('2027-01-01T07:18:00.000Z', '?year=2026')).year, 2026);
  });

  test('a year that is not one, or has not come, is answered with this year', async () => {
    for (const year of ['2026.5', '2028', '999999', '-1', '', 'abc']) {
      const data = await communityAt('2027-01-01T07:18:00.000Z', `?year=${year}`);
      assert.equal(data.year, 2027, year);
      mock.timers.reset();
    }
  });
});
