import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { parseDriftRun } from './coastal-calibration.ts';
import { DRIFT_KEY, publishDriftRun, publishedDriftResponse, type DriftBucket } from './drift-publish.ts';
import { HOURLY_SOURCE } from './drift-island-file.ts';
import { fakeOpenMeteo, marineAnswer, weatherAnswer } from './drift-test-forcing.ts';

// 09:07 in Bangkok, when the cron fires.
const NOW = Date.parse('2026-12-04T02:07:00Z');

function memoryBucket(): DriftBucket & { stored: Map<string, string> } {
  const stored = new Map<string, string>();
  return {
    stored,
    async put(key, value) {
      stored.set(key, value);
      return null;
    },
    async get(key) {
      const value = stored.get(key);
      return value === undefined ? null : { text: async () => value };
    },
  };
}

describe('publishing the hourly drift run', () => {
  it('stores a six hour run that the console parser accepts, issued at the start of what it simulated', async () => {
    // Arrange: a current setting west, onto the island's east coast.
    const bucket = memoryBucket();
    const { fetchImpl } = fakeOpenMeteo(
      marineAnswer(NOW, { currentKmh: 1.8, currentTowards: 270 }),
      weatherAnswer(NOW, { windMs: 5, windFrom: 90 }),
    );

    // Act
    const run = await publishDriftRun(bucket, NOW, { fetchImpl });

    // Assert
    const stored = JSON.parse(bucket.stored.get(DRIFT_KEY)!);
    assert.deepEqual(stored, run);
    assert.equal(run.issued, '2026-12-04T09:05+07:00');
    assert.equal(run.window, 6);
    assert.equal(run.calibrated, false);
    assert.equal(run.source, HOURLY_SOURCE);
    assert.equal(run.segments.length, 43);
    assert.ok(run.contacts > 0, 'a westward set reaches the island');
    assert.equal(run.contacts + run.afloat + run.outOfArea <= run.simulations, true);
    assert.ok(parseDriftRun(stored));
  });

  it('stores nothing when Open-Meteo fails, so the previous run stays', async () => {
    const bucket = memoryBucket();
    bucket.stored.set(DRIFT_KEY, '{"previous":true}');
    const { fetchImpl } = fakeOpenMeteo(marineAnswer(NOW), weatherAnswer(NOW), 503);

    await assert.rejects(publishDriftRun(bucket, NOW, { fetchImpl }), /HTTP 503/);

    assert.equal(bucket.stored.get(DRIFT_KEY), '{"previous":true}');
  });
});

// A run issued at 09:05 Bangkok and good until 15:05.
const CURRENT = '{"issued":"2026-12-04T09:05+07:00","window":6}\n';

describe('serving the published run', () => {
  it("serves a current run with a short cache and the island's cross-origin header", async () => {
    const bucket = memoryBucket();
    bucket.stored.set(DRIFT_KEY, CURRENT);

    const response = await publishedDriftResponse(bucket, 'GET', NOW);

    assert.ok(response);
    assert.equal(await response.text(), CURRENT);
    assert.equal(response.headers.get('cache-control'), 'public, max-age=300');
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
    assert.match(response.headers.get('content-type') ?? '', /application\/json/);
  });

  it('answers HEAD with headers and no body', async () => {
    const bucket = memoryBucket();
    bucket.stored.set(DRIFT_KEY, CURRENT);
    const response = await publishedDriftResponse(bucket, 'HEAD', NOW);
    assert.equal(await response!.text(), '');
  });

  it('falls through to the committed file once the stored run has expired', async () => {
    // Arrange: 15:05 Bangkok is the end of the window, to the minute.
    const bucket = memoryBucket();
    bucket.stored.set(DRIFT_KEY, CURRENT);
    const ends = Date.parse('2026-12-04T08:05:00Z');

    // Act and assert
    assert.ok(await publishedDriftResponse(bucket, 'GET', ends - 1));
    assert.equal(await publishedDriftResponse(bucket, 'GET', ends), null);
  });

  it('falls through when the stored run cannot say when it was issued, or is not JSON', async () => {
    const bucket = memoryBucket();
    bucket.stored.set(DRIFT_KEY, '{"window":6}\n');
    assert.equal(await publishedDriftResponse(bucket, 'GET', NOW), null);
    bucket.stored.set(DRIFT_KEY, 'not json');
    assert.equal(await publishedDriftResponse(bucket, 'GET', NOW), null);
  });

  it('falls through to the committed file when nothing has been published', async () => {
    assert.equal(await publishedDriftResponse(memoryBucket(), 'GET', NOW), null);
  });

  it('falls through, rather than failing the island, when R2 cannot be read', async () => {
    const broken: DriftBucket = {
      put: async () => null,
      get: async () => {
        throw new Error('r2 down');
      },
    };
    const originalError = console.error;
    console.error = () => {};
    try {
      assert.equal(await publishedDriftResponse(broken, 'GET', NOW), null);
    } finally {
      console.error = originalError;
    }
  });
});
