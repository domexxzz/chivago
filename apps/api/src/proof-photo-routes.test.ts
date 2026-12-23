/**
 * A proof's photographs, from the volunteer's request to the stored file.
 */
import { strict as assert } from 'node:assert';
import { before, beforeEach, describe, test } from 'node:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

delete process.env.CHIVAGO_OPEN_IDENTITY;
delete process.env.CHIVAGO_FENCE_OFF;
process.env.CHIVAGO_DB = ':memory:';
process.env.CHIVAGO_UPLOADS = mkdtempSync(join(tmpdir(), 'chivago-proof-'));
const { app, db } = await import('./server-node.ts');
const { readPhotoForHost } = await import('./uploads.ts');

const QUEST = 'q-photo';
const SITE = { lat: 13.15, lng: 100.8 };
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)]);

let deviceKey = '';
let userId = '';

const request = async (path: string, body: BodyInit, headers: Record<string, string> = {}) => {
  const res = await app.request(path, { method: 'POST', headers: { ...(deviceKey ? { 'x-chivago-device-key': deviceKey } : {}), ...headers }, body });
  return { status: res.status, body: await res.json() as any };
};
const json = (path: string, body: unknown) => request(path, JSON.stringify(body), { 'content-type': 'application/json' });
const proofForm = (...files: Uint8Array[]) => {
  const form = new FormData();
  files.forEach((bytes, i) => form.append('photo', new File([new Uint8Array(bytes)], `quest-proof-${i + 1}.jpg`, { type: 'image/jpeg' })));
  form.append('meta', JSON.stringify(files.map(() => ({ ...SITE, takenAt: '2026-12-23T07:00:00.000Z' }))));
  form.append('weightKg', '0.5');
  form.append('position', JSON.stringify(SITE));
  return form;
};
const stage = () => (db.prepare('SELECT stage FROM quest_progress WHERE user_id = ? AND quest_id = ?').get(userId, QUEST) as { stage: string }).stage;
const count = (table: 'proofs' | 'proof_files') => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

before(async () => {
  db.prepare('INSERT INTO hosts (id, name, type) VALUES (?,?,?)').run('h-photo', 'Ko Sichang', 'municipality');
  db.prepare(
    `INSERT INTO quests (id, code, name_en, name_th, where_label, duration, reward_points,
       host_id, kind, lat, lng, geofence_radius_m) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(QUEST, 'KS-98', 'Beach Cleanup', 'เก็บขยะชายหาด', 'Tham Phang', '45 min', 150, 'h-photo', 'today', SITE.lat, SITE.lng, 250);
  const made = await json('/devices', { displayName: 'Photo tester', label: 'test phone' });
  deviceKey = made.body.data.deviceKey;
  userId = made.body.data.userId;
});

beforeEach(async () => {
  db.prepare('DELETE FROM proofs').run();
  db.prepare('DELETE FROM quest_progress').run();
  assert.equal((await json(`/quests/${QUEST}/join`, {})).status, 200);
  assert.equal((await json(`/quests/${QUEST}/arrive`, SITE)).status, 200);
  db.prepare('UPDATE quest_progress SET arrived_at = ?').run(new Date(Date.now() - 20 * 60_000).toISOString());
});

describe('a proof with its photographs', () => {
  test('the host can open the very bytes the volunteer sent', async () => {
    const sent = await request(`/quests/${QUEST}/proof`, proofForm(JPEG, JPEG));
    assert.equal(sent.status, 200);
    assert.equal(sent.body.data.progress.stage, 'host_verification');
    const files = db.prepare('SELECT id, lat, taken_at FROM proof_files').all() as { id: string; lat: number; taken_at: string }[];
    assert.equal(files.length, 2);
    assert.equal(files[0]!.lat, SITE.lat);
    const seen = await readPhotoForHost(db, 'h-photo', files[0]!.id);
    assert.deepEqual(Buffer.from(seen!.bytes), JPEG);
    assert.equal((db.prepare('SELECT weight_kg FROM proofs').get() as { weight_kg: number }).weight_kg, 0.5);
  });

  test('a file that is not a photo is refused before the quest moves on, so it can be sent again', async () => {
    // One good and one bad: the good one must not be taken on its own.
    const refused = await request(`/quests/${QUEST}/proof`, proofForm(JPEG, Buffer.from('<html>not a photo</html>')));
    assert.equal(refused.status, 415);
    assert.equal(refused.body.code, 'UNSUPPORTED_UPLOAD');
    assert.equal(stage(), 'arrived');
    assert.equal(count('proofs'), 0);
    assert.equal(count('proof_files'), 0);
    assert.equal((await request(`/quests/${QUEST}/proof`, proofForm(JPEG))).status, 200);
  });
});
