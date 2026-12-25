import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { placeToCallOn } from '@chivago/core';

import type { AirReading } from './air.ts';
import { openArea } from './area-opening.ts';
import { bootstrapKohSichangBusinesses } from './bootstrap-koh-sichang.ts';
import { openTestDb } from './db-node.ts';
import { listScoredPlaces } from './repo.ts';

/**
 * Which of the island's REAL places Home may send somebody to.
 *
 * The rule lives in core, and core's seed holds seven of the island's places.
 * The server plants eleven more, and the first version of this rule passed all
 * its tests while ignoring ten of them. So this reads the list the way the live
 * server builds it, and every place on it has to be in one column or the other.
 */

const INVITED = [
  'sc-atsadang-bridge', 'sc-buddha-footprint', 'sc-chao-pho-khao-yai', 'sc-chong-khao-khat', 'sc-kuan-yin-shrine',
  'sc-palace', 'sc-phra-lueang-chakraphong', 'sc-thamphang', 'sc-wat-atsadang', 'sc-wat-chuthathit', 'sc-wat-tham-yai-prik',
];
const NOT_INVITED = [
  'sc-hospital', 'sc-ko-kham-yai', 'sc-koniix-garden-cottage', 'sc-laem-chakraphong', 'sc-marinestation', 'sc-pier', 'sc-shops',
];

const air = async (_db: unknown, _lat: number, _lng: number, fallbackAqi: number): Promise<AirReading> =>
  ({ aqi: fallbackAqi, pm25: null, provenance: 'live', source: 'test', observedAt: new Date().toISOString() });

/** 10:00 on the island, today: the count is stamped by the wall clock and has to be today's. */
const morning = (): Date => {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
  return new Date(`${day}T10:00:00+07:00`);
};

describe('which island places Home may send somebody to', () => {
  test('every place the live server lists has been decided, one by one', async () => {
    const db = openTestDb();
    bootstrapKohSichangBusinesses(db, { CHIVAGO_BOOTSTRAP_KOH_SICHANG: '1' } as NodeJS.ProcessEnv);
    openArea(db, 'koh-sichang');
    const places = await listScoredPlaces(db, 'nobody', undefined, { air });
    const now = morning();
    const invited = (id: string) => placeToCallOn(places.filter((p) => p.id === id), { now, here: null }) !== null;
    const ids = places.filter((p) => p.id.startsWith('sc-')).map((p) => p.id).sort();

    assert.deepEqual(ids, [...INVITED, ...NOT_INVITED].sort(),
      'the island gained or lost a place: decide whether a stranger may be sent there, and put it in a column');
    assert.deepEqual(ids.filter(invited), INVITED);
    for (const place of places.filter((p) => INVITED.includes(p.id))) {
      assert.ok(place.safetyLabel?.en && place.safetyLabel.th, `${place.id} would be offered with no word on what to mind`);
    }
  });
});
