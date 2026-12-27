import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { SEED_QUESTS, AREAS, SEED_PLACES, inArea } from '@chivago/core';
import { changChangFor } from './changchang-service.ts';
import { openTestDb, type DB } from './db-node.ts';
import { awardCheckin, awardQuestReward, awardWalk, reverseMovement } from './wallet-service.ts';

let db: DB;

/** The real pins of every area, inserted by hand: `seed-db.ts` is a script that opens the dev database. */
function plantContent(): void {
  const place = db.prepare(
    `INSERT INTO places (id, name_en, name_th, short, layer, lat, lng, meta, blurb_en, blurb_th,
       safety_label_en, safety_label_th, crowd_density, aqi, safety_index, walkability)
     VALUES (?,?,?,?,?,?,?,'m','en','th','ok','ok',0.5,30,8,8)`,
  );
  for (const p of SEED_PLACES) place.run(p.id, p.name.en, p.name.th, p.short, p.layer, p.lat, p.lng);
  db.prepare("INSERT INTO hosts (id, name, type) VALUES ('h1', 'ChivarGo team', 'community')").run();
  const quest = db.prepare(
    `INSERT INTO quests (id, code, name_en, name_th, where_label, duration, reward_points, host_id, kind, lat, lng, geofence_radius_m)
     VALUES (?,?,?,?,'w','1 h',40,'h1','k',?,?,120)`,
  );
  for (const q of SEED_QUESTS) quest.run(q.id, q.id, q.name.en, q.name.th, q.lat, q.lng);
}

const checkin = (placeId: string, dayKey: string, userId = 'u1') => awardCheckin(db, {
  userId, placeId, placeName: placeId, points: 20, dayKey, occurredAt: `${dayKey}T03:00:00.000Z`,
});
const walk = (fromId: string, toId: string, dayKey: string) => awardWalk(db, {
  userId: 'u1', fromId, fromName: fromId, toId, toName: toId, points: 10, dayKey, occurredAt: `${dayKey}T04:00:00.000Z`,
});
const quest = (questId: string, userId = 'u1') => awardQuestReward(db, {
  userId, questId, questName: questId, host: 'ChivarGo team', points: 40, currency: 'green',
});

beforeEach(() => {
  db = openTestDb();
  plantContent();
  for (const id of ['u1', 'u2']) {
    db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?,?,?)').run(id, id, '2026-12-01T00:00:00.000Z');
  }
});

describe('ChangChang is read out of the ledger', () => {
  test('somebody who has done nothing has an egg and an empty shelf', () => {
    const room = changChangFor(db, 'u1');
    assert.equal(room.stage, 'egg');
    assert.deepEqual(room.keepsakes, []);
    assert.equal(room.next?.stage, 'hatched');
  });

  test('two check-ins in one day with no walk measured between them is still an egg', () => {
    checkin('sc-pier', '2026-12-19'); checkin('sc-shops', '2026-12-19');
    const room = changChangFor(db, 'u1');
    assert.equal(room.evidence.visitDays, 1);
    assert.equal(room.stage, 'egg');
    assert.deepEqual(room.keepsakes.map((k) => [k.kind, k.on]), [['postcard', '2026-12-19']]);
  });

  test('it reads one traveller through their own index, not every row of a kind', () => {
    const seen: string[] = [];
    const watched = new Proxy(db, {
      get: (target, key) => (key === 'prepare'
        ? (sql: string) => { seen.push(sql); return target.prepare(sql); }
        : Reflect.get(target, key)),
    });
    changChangFor(watched, 'u1');
    const ledgerReads = seen.filter((sql) => sql.includes('FROM ledger l'));
    assert.equal(ledgerReads.length, 3);
    for (const sql of ledgerReads) {
      const plan = JSON.stringify(db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all('u1'));
      assert.match(plan, /SEARCH l USING [A-Z ]*idx_ledger_user/i, plan);
    }
  });

  test('a second day hatches it, and so does one walked leg', () => {
    checkin('sc-pier', '2026-12-19');
    walk('sc-pier', 'sc-shops', '2026-12-19');
    assert.equal(changChangFor(db, 'u1').stage, 'hatched');
    checkin('sc-palace', '2026-12-20', 'u2'); checkin('sc-palace', '2026-12-21', 'u2');
    assert.equal(changChangFor(db, 'u2').stage, 'hatched');
  });

  test('an approved quest grows it and leaves an item that says who approved it', () => {
    quest('q-sg-trash-hero');
    const room = changChangFor(db, 'u1');
    assert.equal(room.stage, 'grown');
    assert.deepEqual(room.evidence.habitatsVerified, ['Green']);
    assert.equal(room.keepsakes[0]!.kind, 'plant');
    assert.equal(room.keepsakes[0]!.approvedBy, 'ChivarGo team');
    assert.match(room.keepsakes[0]!.on, /^\d{4}-\d{2}-\d{2}$/);
  });

  test('an item approved before the app was renamed says the name it has now', () => {
    quest('q-sg-trash-hero');
    db.prepare("UPDATE ledger SET host = 'ChivaGo team · Koh Sichang' WHERE kind = 'quest_reward'").run();
    assert.equal(changChangFor(db, 'u1').keepsakes[0]!.approvedBy, 'ChivarGo team · Koh Sichang');
  });

  test('the four kinds of place make it know the island, and eight quests a guardian', () => {
    for (const id of ['q-sg-explorer', 'q-sg-secret-recipe', 'q-sg-trash-hero', 'q-sg-green-journey']) quest(id);
    assert.equal(changChangFor(db, 'u1').stage, 'knowsIsland');
    for (const id of ['q-sg-shore-36', 'q-sg-shore-37', 'q-sg-shore-32', 'q-sg-shore-31']) quest(id);
    const room = changChangFor(db, 'u1');
    assert.equal(room.stage, 'guardian');
    assert.equal(room.next, null);
    assert.equal(room.keepsakes.filter((k) => k.kind === 'bottle').length, 4);
  });

  test('every stretch of shoreline is beach work, whichever place its pin is near', () => {
    for (const id of ['q-sg-shore-29', 'q-sg-shore-30', 'q-sg-shore-31', 'q-sg-shore-32', 'q-sg-shore-36', 'q-sg-shore-37']) quest(id);
    const room = changChangFor(db, 'u1');
    assert.deepEqual(room.evidence.habitatsVerified, ['Green']);
    assert.ok(room.keepsakes.every((k) => k.kind === 'bottle'));
    assert.equal(room.next?.have, 1);
  });

  test('a quest or a visit on the mainland across the water teaches nobody Koh Sichang', () => {
    // KU Sriracha is in the same province, which is why this is asked by frame and not by province.
    const away = AREAS.find((area) => area.key === 'ku-sriracha')!;
    const task = SEED_QUESTS.find((q) => inArea(away, q))!;
    const spots = SEED_PLACES.filter((p) => inArea(away, p));
    quest(task.id);
    checkin(spots[0]!.id, '2026-12-01'); checkin(spots[1]!.id, '2026-12-02');
    walk(spots[0]!.id, spots[1]!.id, '2026-12-02');
    walk('sc-pier', spots[0]!.id, '2026-12-03');
    const room = changChangFor(db, 'u1');
    assert.equal(room.stage, 'egg');
    assert.deepEqual(room.keepsakes, []);
  });

  test('an approval taken back takes the stage and the item with it', () => {
    const paid = quest('q-sg-trash-hero');
    assert.equal(changChangFor(db, 'u1').stage, 'grown');
    reverseMovement(db, { userId: 'u1', originalSourceRef: paid.entry!.sourceRef, reason: 'approved by mistake' });
    const room = changChangFor(db, 'u1');
    assert.equal(room.stage, 'egg');
    assert.deepEqual(room.keepsakes, []);
  });

  test('one traveller never sees another\'s', () => {
    quest('q-sg-trash-hero', 'u2');
    assert.equal(changChangFor(db, 'u1').stage, 'egg');
  });

  test('a quest pin moved a few metres keeps its habitat', () => {
    db.prepare("UPDATE quests SET lat = lat + 0.0005 WHERE id = 'q-sg-trash-hero'").run();
    quest('q-sg-trash-hero');
    assert.deepEqual(changChangFor(db, 'u1').evidence.habitatsVerified, ['Green']);
  });
});
