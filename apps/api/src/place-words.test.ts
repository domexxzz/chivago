import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { placeWords, safetyWords } from '@chivago/core';

import type { AirReading } from './air.ts';
import { openArea } from './area-opening.ts';
import { bootstrapKohSichangBusinesses } from './bootstrap-koh-sichang.ts';
import { openTestDb } from './db-node.ts';
import { listScoredPlaces } from './repo.ts';

const air = async (_db: unknown, _lat: number, _lng: number, fallbackAqi: number): Promise<AirReading> =>
  ({ aqi: fallbackAqi, pm25: null, provenance: 'live', source: 'test', observedAt: new Date().toISOString() });

/** The server plants places core's seed does not hold, with tags, lines and warnings of their own. */
test('EVERY TAG, LINE AND WARNING ON THE REAL ISLAND CAN BE READ IN THAI AND CHINESE', async () => {
  const db = openTestDb();
  bootstrapKohSichangBusinesses(db, { CHIVAGO_BOOTSTRAP_KOH_SICHANG: '1' } as NodeJS.ProcessEnv);
  openArea(db, 'koh-sichang');
  const places = await listScoredPlaces(db, 'nobody', undefined, { air });
  assert.ok(places.length >= 18, `${places.length} places, so this proves nothing`);
  const missing = places.flatMap((p) => {
    const warning = safetyWords(p.safetyLabel, p.safetyLabel?.en ?? '');
    return [
      ...[...p.tags, ...p.meta.split(' · ')].filter((tag) => !/[฀-๿]/.test(placeWords(tag).th) || !/[㐀-鿿]/.test(placeWords(tag).zh ?? '')),
      ...(/[฀-๿]/.test(warning.th) && /[㐀-鿿]/.test(warning.zh ?? '') ? [] : [`${p.id}: ${p.safetyLabel?.en}`]),
    ];
  });
  assert.deepEqual([...new Set(missing)], []);
  db.close();
});
