import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { consoleRoutes, __csrfFor } from './console/routes.ts';
import { openTestDb, type DB } from './db-node.ts';
import { hashApiKey, resolveSession, SESSION_COOKIE } from './host-auth.ts';
import { acceptInvite, createInvite } from './host-invite-service.ts';
import { getAllProgress, getProgress, resolveVerification } from './quest-service.ts';
import { ensureWallet } from './wallet-service.ts';

/*
  The phone says who checked the work, as a role. It is kept when the button
  is pressed: a quest moves to another organisation the day somebody accepts
  an invitation, so its owner today says nothing about who checked last week.
*/

const TEAM = 'h-sichang-chivago';
const KEYS: Record<string, string> = { [TEAM]: 'chv_TEAMX-SAMPL-EKEYS-FORUS', 'h-village': 'chv_VILLA-GESAM-PLEKE-YFORU' };
const iso = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();

let db: DB;
let app: ReturnType<typeof consoleRoutes>;

function addHost(id: string, type: string): void {
  db.prepare('INSERT OR REPLACE INTO hosts (id,name,type,api_key_hash,created_at) VALUES (?,?,?,?,?)')
    .run(id, `Name of ${id}`, type, hashApiKey(KEYS[id]!), iso(0));
}

function addQuest(id: string, host: string): void {
  db.prepare(
    `INSERT INTO quests (id,code,name_en,name_th,where_label,duration,reward_points,reward_exp,reward_currency,
       host_id,kind,lat,lng,geofence_radius_m) VALUES (?,?,?,?,'Beach','45 min',0,100,'trip',?,'today',13.15,100.81,120)`,
  ).run(id, id.toUpperCase(), `Quest ${id}`, `ภารกิจ ${id}`, host);
}

/** Somebody's work, waiting for a decision, with whoever was there beside them. */
function sent(user: string, questId: string, alongside: string[] = []): string {
  for (const uid of [user, ...alongside]) {
    db.prepare('INSERT OR IGNORE INTO users (id,display_name,created_at) VALUES (?,?,?)').run(uid, uid, iso(90));
    ensureWallet(db, uid);
    db.prepare(
      `INSERT INTO quest_progress (user_id,quest_id,stage,joined_at,arrived_at,proof_submitted_at)
       VALUES (?,?,'host_verification',?,?,?)`,
    ).run(uid, questId, iso(60), iso(45), iso(5));
  }
  const id = `p-${user}-${questId}`;
  db.prepare('INSERT INTO proofs (id,user_id,quest_id,photos,submitted_at,party_present) VALUES (?,?,?,?,?,?)')
    .run(id, user, questId, '[]', iso(5), alongside.length ? JSON.stringify(alongside) : null);
  return id;
}

/** Signs in with `key` and presses a button, as a reviewer does. */
async function decide(key: string, proofId: string, decision: Record<string, string> = { decision: 'approve' }): Promise<void> {
  const headers = { 'content-type': 'application/x-www-form-urlencoded' };
  const login = await app.request('/login', { method: 'POST', headers, body: new URLSearchParams({ key, reviewer: 'Somchai Sample' }) });
  const token = /chivago_host=([^;]+)/.exec(login.headers.get('set-cookie') ?? '')?.[1];
  assert.ok(token, 'signed in');
  const res = await app.request('/decide', {
    method: 'POST', headers: { ...headers, cookie: `${SESSION_COOKIE}=${token}` },
    body: new URLSearchParams({ csrf: __csrfFor(resolveSession(db, token)!), proofId, ...decision }),
  });
  assert.equal(res.status, 303);
}

const roleOf = (user: string, questId: string) => {
  const one = getProgress(db, user, questId)!.verifiedBy ?? null;
  assert.equal(getAllProgress(db, user)[questId]!.verifiedBy ?? null, one, 'the list and the page agree');
  return one;
};

beforeEach(() => {
  db = openTestDb();
  app = consoleRoutes(db);
  addHost(TEAM, 'community');
  addHost('h-village', 'community');
  addQuest('q-team', TEAM);
  addQuest('q-village', 'h-village');
});

describe('the role on a job that passed', () => {
  test('two organisations, two roles, and our own team is never called the community', async () => {
    await decide(KEYS[TEAM]!, sent('u1', 'q-team'));
    await decide(KEYS['h-village']!, sent('u1', 'q-village'));
    assert.equal(roleOf('u1', 'q-team'), 'team');
    assert.equal(roleOf('u1', 'q-village'), 'community');
  });

  test('stays what it was after the quest moves to another organisation', async () => {
    await decide(KEYS[TEAM]!, sent('u1', 'q-team'));
    const { token } = createInvite(db, { hostId: 'h-town', name: 'เทศบาล (ตัวอย่าง)', type: 'municipality', questIds: ['q-team'] });
    const { key } = acceptInvite(db, token, 'Somchai Sample');
    await decide(key, sent('u2', 'q-team'));
    assert.equal(roleOf('u1', 'q-team'), 'team');
    assert.equal(roleOf('u2', 'q-team'), 'municipality');
  });

  test('everybody in the group is told the same', async () => {
    await decide(KEYS['h-village']!, sent('u1', 'q-village', ['u2', 'u3']));
    for (const user of ['u1', 'u2', 'u3']) assert.equal(roleOf(user, 'q-village'), 'community', user);
  });

  test('work passed before this was kept says nothing', () => {
    const proofId = sent('u1', 'q-village');
    resolveVerification(db, { userId: 'u1', questId: 'q-village', proofId, approved: true, reviewedBy: 'Somchai Sample' });
    assert.equal(getProgress(db, 'u1', 'q-village')!.stage, 'complete');
    assert.equal(roleOf('u1', 'q-village'), null);
  });
});

describe('work that was turned down', () => {
  test('keeps who decided, and shows no role', async () => {
    const proofId = sent('u1', 'q-village');
    await decide(KEYS['h-village']!, proofId, { decision: 'reject', reason: 'too_few_photos' });
    const kept = db.prepare('SELECT approved, reviewed_by_host FROM proofs WHERE id = ?').get(proofId);
    assert.deepEqual({ ...(kept as object) }, { approved: 0, reviewed_by_host: 'h-village' });
    assert.equal(roleOf('u1', 'q-village'), null);
  });
});

describe('what the phone is sent', () => {
  test('a role and nothing else: no name of a person or an organisation', async () => {
    await decide(KEYS['h-village']!, sent('u1', 'q-village'));
    for (const told of [getProgress(db, 'u1', 'q-village'), getAllProgress(db, 'u1')]) {
      assert.doesNotMatch(JSON.stringify(told), /Somchai|h-village|Name of/);
    }
  });
});
