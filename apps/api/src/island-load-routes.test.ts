import { strict as assert } from 'node:assert';
import { test } from 'node:test';

delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_DB = ':memory:';

const { app, db } = await import('./server-node.ts');
const { awardQuestReward, ensureWallet } = await import('./wallet-service.ts');
const { islandDateKey } = await import('@chivago/core');

/*
  `/impact/island` over HTTP. The three readings a collection round or a water
  plant would be planned from, and the two things the route must not do: hand
  them to a caller with no device key, and answer an unbounded `days`.
*/

const json = async (res: Response) => (await res.json()) as {
  ok: boolean; data?: any; code?: string;
};

test('the island load is counted, bounded, and not public', async () => {
  const created = await json(await app.request('/devices', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ displayName: 'Ana' }),
  }));
  const { userId, deviceKey } = created.data;
  // Registering the first device closes the pilot's open-identity path.
  assert.equal((await app.request('/impact/island')).status, 401, 'not a public figure');

  const get = (path: string) => app.request(path, {
    headers: { 'x-chivago-device-key': deviceKey },
  });

  const empty = (await json(await get('/impact/island'))).data;
  assert.deepEqual(empty.visitors, { since: null, days: [] }, 'nothing recorded says so');
  assert.deepEqual(empty.pressure.places, []);
  assert.deepEqual(empty.waste.sites, []);
  assert.equal(empty.waste.totalKg, 0);

  const now = new Date();
  const iso = now.toISOString();
  db.prepare(
    `INSERT INTO ledger (id, user_id, label, occurred_at, host, amount, kind, currency, exp, source_ref)
     VALUES (?, ?, 'Check-in', ?, 'island', 20, 'checkin', 'trip', 0, ?)`,
  ).run('l-1', userId, iso, `checkin:sc-palace:user:${userId}:${iso.slice(0, 10)}`);

  db.prepare('INSERT INTO hosts (id, name, type) VALUES (?,?,?)')
    .run('h-sichang', 'Sichang team', 'community');
  db.prepare(
    `INSERT INTO quests (id, code, name_en, name_th, where_label, duration,
      reward_points, host_id, kind, lat, lng, geofence_radius_m)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run('q-sg-trash-hero', 'SG-03', 'Trash Hero', 'ฮีโร่พิทักษ์เกาะ', 'Koh Sichang',
    '2 hr', 100, 'h-sichang', 'weekend', 13.1454, 100.806835, 120);
  db.prepare(
    `INSERT INTO quest_progress (user_id, quest_id, stage, joined_at, arrived_at,
      proof_submitted_at, verified_at) VALUES (?,?,'complete',?,?,?,?)`,
  ).run(userId, 'q-sg-trash-hero', iso, iso, iso, iso);
  db.prepare(
    `INSERT INTO proofs (id, user_id, quest_id, photos, weight_kg, submitted_at, reviewed_at, approved, reviewed_by)
     VALUES (?,?,?,?,?,?,?,1,?)`,
  ).run('p-1', userId, 'q-sg-trash-hero', '[]', 4.5, iso, iso, 'h-sichang');
  ensureWallet(db, userId);
  awardQuestReward(db, {
    userId, questId: 'q-sg-trash-hero', questName: 'Trash Hero',
    host: 'Sichang team', points: 100, currency: 'green',
  });

  const year = now.getUTCFullYear();
  const loaded = (await json(await get(`/impact/island?year=${year}`))).data;

  assert.deepEqual(loaded.visitors.days, [
    { day: islandDateKey(now), travellers: 1, checkins: 1 },
  ], 'one traveller, on the island’s own day');
  assert.equal(loaded.visitors.since, iso);
  assert.deepEqual(loaded.pressure.places, [
    { placeId: 'sc-palace', travellers: 1, checkins: 1 },
  ], 'where the pressure fell, which is how a bin gets chosen');

  assert.equal(loaded.waste.totalKg, 4.5);
  assert.equal(loaded.waste.unweighed, 0, 'and the denominator, always');
  assert.equal(loaded.waste.sites.length, 1);
  assert.equal(loaded.waste.sites[0].code, 'SG-03');
  assert.equal(loaded.waste.sites[0].participants, 1);
  assert.equal(loaded.waste.sites[0].weighed, 1);

  /*
    An unbounded window on a path anybody signed in can call is a scan of
    this object's whole history. The clamp is reported back so a caller can
    see it was not given the window it asked for.
  */
  const huge = (await json(await get('/impact/island?days=100000'))).data;
  assert.equal(huge.days, 365, 'clamped, and said so');
  const tiny = (await json(await get('/impact/island?days=0'))).data;
  assert.equal(tiny.days, 1, 'and clamped the other way');
});
