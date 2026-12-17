import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';

import { adjustmentsForQuests } from './adjustment-service.ts';
import { openDurableDatabase, transact, type DB } from './db.ts';
import { MAX_BOUND_PARAMETERS } from './do-storage.ts';
import { resetStandInDepth, standInStorage } from './do-storage-stand-in.ts';
import { activityInPeriod } from './esg-service.ts';
import { inquiriesForOperator, inquiriesOfTraveller } from './inquiry-service.ts';
import { openInviteCounts } from './party-invite-service.ts';
import { moderationQueue, summariesFor } from './place-review-service.ts';
import { questCountsFor } from './quest-service.ts';
import { digestOf, statementsIncluding } from './statement-service.ts';
import { createTravelTrip } from './travel-trip-service.ts';
import { awardCheckin } from './wallet-service.ts';
import { balanceInputFor } from './wellness-service.ts';

/**
 * Lists that can grow past what one query may carry.
 *
 * Durable Object storage takes at most 100 bound parameters a query, so a
 * placeholder per id is a page that works until the hundred-and-first row and
 * then answers 500 for good. Node's SQLite allows thousands, which is why
 * nothing local ever showed it. These run on the stand-in that refuses what
 * the real storage refuses, whichever driver the suite was started with.
 */

const MANY = MAX_BOUND_PARAMETERS + 20;
const AT = '2026-12-01T03:00:00.000Z';
const NOW = new Date('2026-12-02T03:00:00.000Z');
const USER = 'traveller';
const numbered = (prefix: string, n = MANY) => Array.from({ length: n }, (_, i) => `${prefix}-${i}`);

let db: DB;

const addHost = (id: string) =>
  db.prepare('INSERT INTO hosts (id, name, type) VALUES (?,?,?)').run(id, id, 'company');

const addUser = (id: string) =>
  db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?,?,?)').run(id, id, AT);

const addPlace = (id: string) => db.prepare(
  `INSERT INTO places (id,name_en,name_th,short,layer,lat,lng,meta,blurb_en,blurb_th,tags,
     safety_label_en,safety_label_th,crowd_density,aqi,safety_index,walkability)
   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
).run(id, id, id, id, 'Quest', 13.15, 100.8, 'm', 'b', 'b', '[]', 'l', 'l', 1, 20, 8, 7);

const addQuest = (id: string, host: string) => db.prepare(
  `INSERT INTO quests (id, code, name_en, name_th, where_label, duration, reward_points,
     host_id, kind, lat, lng, geofence_radius_m, esg_pillar)
   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
).run(id, id, id, id, 'w', '1 hr', 10, host, 'today', 13.1, 100.8, 120, 'environmental');

const verify = (questId: string) => db.prepare(
  `INSERT INTO quest_progress (user_id, quest_id, stage, joined_at, arrived_at, proof_submitted_at, verified_at)
   VALUES (?,?,?,?,?,?,?)`,
).run(USER, questId, 'complete', AT, AT, AT, AT);

beforeEach(() => {
  resetStandInDepth();
  db = openDurableDatabase(standInStorage(new DatabaseSync(':memory:')));
  addUser(USER);
  addHost('host');
});

test('the database these run on does refuse a longer list, so a pass means something', () => {
  const holes = numbered('x').map(() => '?').join(',');
  assert.throws(
    () => db.prepare(`SELECT id FROM users WHERE id IN (${holes})`).all(...numbered('x')),
    /too many SQL variables/,
  );
});

describe('places', () => {
  test('the place list still reads its reviews when the island has more than a hundred places', () => {
    const ids = numbered('place');
    ids.forEach(addPlace);
    db.prepare(
      'INSERT INTO place_reviews (id,place_id,user_id,rating,visited_at,created_at) VALUES (?,?,?,?,?,?)',
    ).run('r', ids[MANY - 1]!, USER, 4, AT, AT);
    const found = summariesFor(db, ids);
    assert.equal(found.size, MANY);
    assert.equal(found.get(ids[MANY - 1]!)!.average, 4);
    assert.equal(found.get(ids[0]!)!.count, 0);
  });

  test('so do the party pins, whose list of places comes from the phone', () => {
    const counts = openInviteCounts(db, numbered('place'), NOW);
    assert.equal(counts.size, MANY);
  });

  test('a moderation page longer than a hundred still carries its reports', () => {
    addPlace('p');
    for (const id of numbered('author')) {
      addUser(id);
      db.prepare(
        'INSERT INTO place_reviews (id,place_id,user_id,rating,visited_at,created_at) VALUES (?,?,?,?,?,?)',
      ).run(`r-${id}`, 'p', id, 1, AT, AT);
    }
    db.prepare(
      'INSERT INTO review_reports (id,review_id,reporter_id,reason_key,created_at) VALUES (?,?,?,?,?)',
    ).run('report', 'r-author-0', USER, 'abusive', AT);
    const page = moderationQueue(db, 'all', MANY);
    assert.equal(page.length, MANY);
    assert.equal(page.filter((item) => item.reports.length > 0).length, 1);
  });
});

describe('an operator with a long history', () => {
  beforeEach(() => {
    db.prepare(
      `INSERT INTO listings (id,operator_id,kind,title_en,title_th,where_label,created_at)
       VALUES ('stay','host','stay','Room','ห้อง','Pier',?)`,
    ).run(AT);
    for (const id of numbered('ask')) {
      db.prepare(
        `INSERT INTO inquiries (id,listing_id,user_id,for_date,party_size,message,state,sent_at,answered_at,answer)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
      ).run(id, 'stay', USER, '2026-12-20', 2, 'hello', 'answered', AT, AT, 'yes');
    }
    db.prepare(
      'INSERT INTO bookings (inquiry_id,agreed_thb,recorded_at,recorded_by) VALUES (?,?,?,?)',
    ).run('ask-7', 1200, AT, 'host');
  });

  test('opens its inquiries past the hundredth, with the booking on the right one', () => {
    const found = inquiriesForOperator(db, 'host', NOW);
    assert.equal(found.length, MANY);
    assert.deepEqual(found.filter((i) => i.booking).map((i) => i.id), ['ask-7']);
  });

  test('and so does the traveller who sent them', () => {
    const found = inquiriesOfTraveller(db, USER, NOW);
    assert.equal(found.length, MANY);
    assert.deepEqual(found.filter((i) => i.booking).map((i) => i.id), ['ask-7']);
  });
});

describe('a partner funding many quests', () => {
  const quests = numbered('quest');
  beforeEach(() => {
    quests.forEach((id) => addQuest(id, 'host'));
    verify(quests[MANY - 1]!);
  });

  test('reads what each one produced', () => {
    const counts = questCountsFor(db, quests);
    assert.equal(counts.find((c) => c.questId === quests[MANY - 1])!.verified, 1);
  });

  test('reads its report and the stand-downs against it', () => {
    db.prepare('INSERT INTO organisations (id,name_en,name_th,kind,created_at) VALUES (?,?,?,?,?)')
      .run('org', 'Org', 'Org', 'company', AT);
    db.prepare(
      `INSERT INTO claim_adjustments (id,org_id,quest_id,effective_from,channel,recorded_at)
       VALUES ('a','org',?,'2026-12-01','entered_by_staff',?)`,
    ).run(quests[MANY - 1]!, AT);
    const funded = quests.map((questId) => ({ questId, fundedTHB: 1, perVerifiedTHB: 1 }));
    const report = activityInPeriod(db, 'org', funded, { from: '2026-12-01', to: '2026-12-31' });
    assert.equal(report.classified.length, MANY);
    assert.deepEqual(report.classified.filter((q) => q.verified > 0).map((q) => q.verified), [1]);
    assert.deepEqual(adjustmentsForQuests(db, quests).map((a) => a.id), ['a']);
  });
});

describe('a traveller with a long history', () => {
  test('puts a hundred journal entries, the most the app allows, into one trip', () => {
    addPlace('p');
    const entries = numbered('entry', 100);
    for (const id of entries) {
      db.prepare(
        `INSERT INTO travel_events (id,user_id,type,source_kind,source_ref,place_id,occurred_at,created_at)
         VALUES (?,?,'CHECK_IN_VERIFIED','ledger',?,'p',?,?)`,
      ).run(`e-${id}`, USER, id, AT, AT);
      db.prepare(
        `INSERT INTO travel_journal_entries (id,user_id,travel_event_id,place_id,kind,created_at,updated_at)
         VALUES (?,?,?,'p','verified_visit',?,?)`,
      ).run(id, USER, `e-${id}`, AT, AT);
    }
    assert.equal(createTravelTrip(db, USER, 'Sichang', entries).entries.length, 100);
  });

  test('reads the balance after more than a hundred check-ins in two weeks', () => {
    const places = numbered('place');
    places.forEach(addPlace);
    transact(db, () => {
      for (const id of places) {
        awardCheckin(db, { userId: USER, placeId: id, placeName: id, points: 0, dayKey: '2026-12-01', occurredAt: AT });
      }
    });
    assert.equal(balanceInputFor(db, USER, NOW).visits.length, MANY);
  });

  test('finds the statement that counts them among the hosts of a hundred and more', () => {
    const hosts = numbered('h');
    for (const id of hosts) {
      addHost(id);
      addQuest(`q-${id}`, id);
      verify(`q-${id}`);
    }
    const last = hosts[MANY - 1]!;
    const body = {
      host: { id: last }, issuedAt: '2026-12-01T04:00:00.000Z', period: { from: '2026-12-01', to: '2026-12-31' },
      lines: [{ day: '2026-12-01', questId: `q-${last}` }],
    } as unknown as Parameters<typeof digestOf>[0];
    db.prepare(
      'INSERT INTO statements (id,host_id,period_from,period_to,issued_at,body,digest) VALUES (?,?,?,?,?,?,?)',
    ).run('s', last, '2026-12-01', '2026-12-31', AT, JSON.stringify(body), digestOf(body));
    assert.equal(statementsIncluding(db, USER).length, 1);
  });
});
