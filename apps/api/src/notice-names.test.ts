/**
 * The notices that name a quest or a place, sent for real and read in three
 * languages. Eight of the nine here named it in English to somebody reading
 * Thai. The one with a coupon is in quest-coupon-routes.test.ts, and the ones
 * about a stay or a boat are in inquiry-service.test.ts.
 */
import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { APPEAL_SLA_HOURS, PROOF_SLA_HOURS, SEED_PLACES, SEED_QUESTS } from '@chivago/core';
import { openTestDb, type DB } from './db-node.ts';
import { checkIn } from './checkin-service.ts';
import { inbox } from './notification-service.ts';
import { appealTakedown, declineAppeal, dismissReports, hideReview, reportReview, restoreReview, writeReview } from './place-review-service.ts';
import { arriveAtQuest, joinQuest, resolveVerification, submitProof } from './quest-service.ts';
import { sweepOverdue } from './sla-service.ts';
import { ensureWallet } from './wallet-service.ts';

const PLACE = SEED_PLACES.find((p) => p.id === 'chaweng')!;
const QUEST = SEED_QUESTS.find((q) => q.code === 'SG-13')!;
const SITE = { lat: PLACE.lat, lng: PLACE.lng };
const NOW = new Date('2026-08-10T06:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);

let db: DB;
beforeEach(() => {
  db = openTestDb();
  for (const id of ['author', 'reader']) {
    db.prepare('INSERT INTO users (id,display_name,created_at) VALUES (?,?,?)').run(id, id, '2026-08-01T00:00:00Z');
    ensureWallet(db, id);
  }
  db.prepare("INSERT INTO hosts (id,name,type) VALUES ('h1','ChivarGo team','municipality')").run();
  db.prepare(
    `INSERT INTO quests (id,code,name_en,name_th,where_label,duration,reward_points,reward_exp,host_id,kind,lat,lng,geofence_radius_m)
     VALUES ('q1','SG-13',?,?,'x','x',0,150,'h1','today',?,?,250)`,
  ).run(QUEST.name.en, QUEST.name.th, SITE.lat, SITE.lng);
  db.prepare(
    `INSERT INTO places (id,name_en,name_th,short,layer,lat,lng,meta,blurb_en,blurb_th,tags,safety_label_en,safety_label_th,crowd_density,aqi,safety_index,walkability)
     VALUES ('chaweng',?,?,'C','Green',?,?,'x','x','x','[]','P','x',2,42,7,8)`,
  ).run(PLACE.name.en, PLACE.name.th, SITE.lat, SITE.lng);
});

/** The newest notice of this kind names the thing in each reader's language, and in no other. */
function names(userId: string, kind: string, name: { en: string; th: string; zh?: string }) {
  const told = inbox(db, userId).find((n) => n.kind === kind);
  assert.ok(told, `${kind} was not sent`);
  assert.ok(name.zh, 'the test needs a name that has Chinese');
  assert.ok(told.body.en.includes(name.en), told.body.en);
  assert.ok(told.body.th.includes(name.th), told.body.th);
  assert.ok(told.body.zh?.includes(name.zh), told.body.zh);
  assert.ok(!told.body.th.includes(name.en) && !told.body.zh!.includes(name.en), `${told.body.th} / ${told.body.zh}`);
}

describe('quests', () => {
  const decide = (approved: boolean) => {
    joinQuest(db, 'author', 'q1');
    arriveAtQuest(db, 'author', 'q1', SITE);
    const photos = [{ uri: 'file://p.jpg', ...SITE, takenAt: '2026-08-10T03:00:00Z' }];
    const { proofId } = submitProof(db, 'author', 'q1', { photos, weightKg: null }, new Date(Date.now() + 15 * 60_000));
    resolveVerification(db, { userId: 'author', questId: 'q1', proofId, approved, reasonKey: approved ? null : 'not_at_site' });
  };

  test('refused', () => { decide(false); names('author', 'quest_rejected', QUEST.name); });
  test('approved, paying EXP', () => { decide(true); names('author', 'quest_approved_exp', QUEST.name); });
  test('approved, paying points', () => {
    db.prepare("UPDATE quests SET reward_points = 150 WHERE id = 'q1'").run();
    decide(true);
    names('author', 'quest_approved', QUEST.name);
  });
  test('still waiting for the host', () => {
    db.prepare("INSERT INTO proofs (id,user_id,quest_id,photos,submitted_at) VALUES ('p1','author','q1','[]',?)")
      .run(hoursAgo(PROOF_SLA_HOURS + 1).toISOString());
    sweepOverdue(db, NOW);
    names('author', 'quest_review_delayed', QUEST.name);
  });
});

describe('reviews', () => {
  const written = () => {
    checkIn(db, { userId: 'author', placeId: 'chaweng', ...SITE, now: hoursAgo(APPEAL_SLA_HOURS + 9) });
    return writeReview(db, {
      userId: 'author', placeId: 'chaweng', rating: 1,
      body: 'A review long enough to be a real one for the next traveller here.', now: hoursAgo(APPEAL_SLA_HOURS + 8),
    }).review.id;
  };
  const hidden = () => {
    const reviewId = written();
    hideReview(db, { reviewId, reasonKey: 'abusive', moderator: 'desk', now: hoursAgo(APPEAL_SLA_HOURS + 4) });
    return reviewId;
  };
  const appealed = () => {
    const reviewId = hidden();
    appealTakedown(db, { reviewId, authorId: 'author', message: 'I think this was wrong', now: hoursAgo(APPEAL_SLA_HOURS + 1) });
    return reviewId;
  };

  test('taken down', () => { hidden(); names('author', 'review_hidden', PLACE.name); });
  test('put back', () => { restoreReview(db, hidden(), 'desk'); names('author', 'review_restored', PLACE.name); });
  test('a report was looked at', () => {
    const reviewId = written();
    reportReview(db, { reviewId, reporterId: 'reader', reasonKey: 'spam' });
    dismissReports(db, reviewId, 'desk');
    names('reader', 'report_reviewed', PLACE.name);
  });
  test('an appeal was refused', () => {
    declineAppeal(db, { reviewId: appealed(), moderator: 'second' });
    names('author', 'appeal_declined', PLACE.name);
  });
  test('an appeal is still waiting', () => { appealed(); sweepOverdue(db, NOW); names('author', 'appeal_still_open', PLACE.name); });
});
