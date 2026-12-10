/**
 * Boat runs for the cases nobody can walk to. CHV-36.
 *
 * The desk has listed `boat_only` cases since it was written, and until now
 * that list was where they stopped: nothing could say which boat was coming
 * or where the rubbish went ashore. These tests are mostly about the two
 * ways that could go wrong - the app sounding as though it commands a boat,
 * and the desk showing a case as "on a boat" after the boat has gone.
 */
import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { setBlobStore, type BlobStore } from './blob-store.ts';
import { openTestDb, type DB } from './db-node.ts';
import { debrisCaseForDesk, debrisDesk, dismissDebrisCase } from './debris-desk-service.ts';
import { debrisReportFor, submitDebrisReport } from './debris-report-service.ts';
import {
  DebrisRunError, cancelDebrisRun, carryCaseOnRun, dropCaseFromRun, landDebrisRun,
  openDebrisRun, runsForDesk, runForCase,
} from './debris-boat-service.ts';

const NOW = new Date('2026-12-18T03:30:00.000Z'); // 10:30 on the island
const at = (h: number) => new Date(NOW.getTime() + h * 3_600_000);

const NORTH_COAST = { lat: 13.177361, lng: 100.808091 };
const THAM_PHANG = { lat: 13.1454, lng: 100.806835 };
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

const blobs = new Map<string, Uint8Array>();
const store: BlobStore = {
  async put(key, bytes) { blobs.set(key, bytes); },
  async get(key) { return blobs.get(key) ?? null; },
  async delete(key) { blobs.delete(key); },
};

let db: DB;
const SICHANG = ['koh-sichang'] as const;

const send = (userId: string, where: { lat: number; lng: number }, over: Record<string, unknown> = {}, when = NOW) =>
  submitDebrisReport(db, {
    userId,
    raw: {
      position: { ...where, accuracyM: 8 }, takenAt: new Date(when.getTime() - 60_000).toISOString(),
      kinds: ['foam'], amount: 'pile', access: 'boat_only', ...over,
    },
    photo: JPEG,
  }, when);

/** A boat_only case on the island, as the desk sees it. */
const boatCase = async (where = NORTH_COAST, over: Record<string, unknown> = {}) => {
  await send('ana', where, over);
  const desk = debrisDesk(db, SICHANG, NOW);
  const found = desk.boat[0] ?? desk.land[0];
  assert.ok(found, 'no case was opened');
  return found;
};

const openRun = (over: Record<string, unknown> = {}, when = NOW) =>
  openDebrisRun(db, SICHANG, {
    area: 'koh-sichang',
    plannedFor: '2026-12-19',
    boatName: 'เรือพี่ชาติ',
    saidBy: 'officer',
    landingName: 'ท่าเรือเกาะลอย ศรีราชา',
    arrangedBy: 'สุชาติ (เทศบาล)',
    ...over,
  }, when);

beforeEach(() => {
  blobs.clear();
  setBlobStore(store);
  db = openTestDb();
  for (const u of ['ana', 'bo', 'chai']) {
    db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?,?,?)').run(u, u, NOW.toISOString());
  }
});

describe('writing down the boat somebody arranged', () => {
  test('a run records the boat’s name, who arranged it, and where it lands', () => {
    const run = openRun();
    assert.equal(run.boat.name, 'เรือพี่ชาติ');
    assert.equal(run.arrangedBy, 'สุชาติ (เทศบาล)');
    assert.equal(run.status, 'planned');
    // Nobody has surveyed this boat into BOAT_OPERATORS, so there is no id
    // for it, and the run must not invent one.
    assert.equal(run.boat.operatorId, null);
  });

  test('A RUN NEEDS A NAME BEHIND IT: an arrangement nobody made is a rumour', () => {
    assert.throws(() => openRun({ arrangedBy: '   ' }), (e: DebrisRunError) => e.code === 'ARRANGED_BY_REQUIRED');
  });

  test('and it needs to say which boat', () => {
    assert.throws(() => openRun({ boatName: '' }), (e: DebrisRunError) => e.code === 'BOAT_REQUIRED');
  });

  test('a run cannot be planned for a day that has already gone', () => {
    assert.throws(
      () => openRun({ plannedFor: '2026-12-01' }),
      (e: DebrisRunError) => e.code === 'DAY_HAS_PASSED',
    );
  });

  test('a landing place is allowed to be unknown, because often it is', () => {
    const run = openRun({ landingName: '' });
    assert.equal(run.landingName, '');
  });

  test('another island’s run is refused, the same way its cases are', () => {
    assert.throws(
      () => openRun({ area: 'samui' }),
      (e: DebrisRunError) => e.code === 'NOT_YOUR_ISLAND',
    );
  });
});

describe('ONLY A CASE NOBODY CAN WALK TO GOES ON THE BOAT', () => {
  test('a boat_only case is carried, and the desk can then say which run', async () => {
    const found = await boatCase();
    const run = openRun();
    carryCaseOnRun(db, SICHANG, run.id, found.id, 'สุชาติ', NOW);

    const on = runForCase(db, SICHANG, found.id);
    assert.ok(on, 'the case is not on any run');
    assert.equal(on.id, run.id);
    assert.equal(on.boat.name, 'เรือพี่ชาติ');
  });

  test('a case somebody can walk to is refused, and stays on the land list', async () => {
    const walkable = await boatCase(THAM_PHANG, { access: 'walk' });
    const run = openRun();
    assert.throws(
      () => carryCaseOnRun(db, SICHANG, run.id, walkable.id, 'สุชาติ', NOW),
      (e: DebrisRunError) => e.code === 'REACHABLE_ON_FOOT',
    );
    assert.equal(runForCase(db, SICHANG, walkable.id), null);
    assert.ok(debrisDesk(db, SICHANG, NOW).land.some((c) => c.id === walkable.id));
  });

  test('a case is on one run at a time, not two', async () => {
    const found = await boatCase();
    const first = openRun();
    const second = openRun({ plannedFor: '2026-12-20' });
    carryCaseOnRun(db, SICHANG, first.id, found.id, 'สุชาติ', NOW);
    assert.throws(
      () => carryCaseOnRun(db, SICHANG, second.id, found.id, 'สุชาติ', NOW),
      (e: DebrisRunError) => e.code === 'ALREADY_ON_A_RUN',
    );
  });

  test('taking a case off a run puts it back on the boat list', async () => {
    const found = await boatCase();
    const run = openRun();
    carryCaseOnRun(db, SICHANG, run.id, found.id, 'สุชาติ', NOW);
    dropCaseFromRun(db, SICHANG, run.id, found.id, 'สุชาติ', at(1));
    assert.equal(runForCase(db, SICHANG, found.id), null);
    assert.ok(debrisDesk(db, SICHANG, NOW).boat.some((c) => c.id === found.id));
  });

  test('nothing is added to a run that has landed', async () => {
    const first = await boatCase();
    const run = openRun();
    carryCaseOnRun(db, SICHANG, run.id, first.id, 'สุชาติ', NOW);
    landDebrisRun(db, SICHANG, run.id, { weightKg: 240, landingName: 'ท่าเรือเกาะลอย' }, 'สุชาติ', at(26));

    const second = await boatCase({ lat: 13.1779, lng: 100.8087 });
    assert.throws(
      () => carryCaseOnRun(db, SICHANG, run.id, second.id, 'สุชาติ', at(27)),
      (e: DebrisRunError) => e.code === 'RUN_IS_OVER',
    );
  });
});

describe('A CASE ON A BOAT IS ARRANGED FOR, AND THE DESK MUST STOP ASKING ABOUT IT', () => {
  /*
    `desk.boat` is the list of piles nobody has arranged anything for. If a
    case stayed on it after going on Thursday's boat, an officer reading that
    list would keep arranging boats for rubbish that already has one.
  */
  test('it leaves the waiting list and appears among the cases somebody is going to', async () => {
    const found = await boatCase();
    const run = openRun();
    carryCaseOnRun(db, SICHANG, run.id, found.id, 'สุชาติ', NOW);

    const desk = debrisDesk(db, SICHANG, at(1));
    assert.equal(desk.boat.some((c) => c.id === found.id), false, 'still on the list of piles nobody has arranged a boat for');
    assert.ok(desk.assigned.some((c) => c.id === found.id), 'nobody is recorded as going');
  });

  test('EVERY DECISION IS WRITTEN DOWN WITH A NAME, and this one names the boat too', async () => {
    const found = await boatCase();
    const run = openRun();
    carryCaseOnRun(db, SICHANG, run.id, found.id, 'สุชาติ', NOW);

    const detail = debrisCaseForDesk(db, SICHANG, found.id)!;
    const event = detail.events.at(-1)!;
    assert.equal(event.actor, 'สุชาติ');
    assert.equal(event.action, 'assigned');
    assert.match(event.note, /เรือพี่ชาติ/, 'the trail does not say which boat');
    assert.match(event.note, /2026-12-19/, 'the trail does not say when');
  });

  test('a case taken off Thursday’s boat is free to go on Friday’s', async () => {
    const found = await boatCase();
    const thursday = openRun();
    const friday = openRun({ plannedFor: '2026-12-20' });
    carryCaseOnRun(db, SICHANG, thursday.id, found.id, 'สุชาติ', NOW);
    dropCaseFromRun(db, SICHANG, thursday.id, found.id, 'สุชาติ', at(1));
    carryCaseOnRun(db, SICHANG, friday.id, found.id, 'สุชาติ', at(2));

    assert.equal(runForCase(db, SICHANG, found.id)?.id, friday.id);
  });

  test('and the island keeps who took it off, rather than losing the decision', async () => {
    const found = await boatCase();
    const run = openRun();
    carryCaseOnRun(db, SICHANG, run.id, found.id, 'สุชาติ', NOW);
    dropCaseFromRun(db, SICHANG, run.id, found.id, 'ปรีชา', at(1));

    const off = db.prepare(
      'SELECT removed_by, removed_at FROM debris_run_cases WHERE run_id = ? AND case_id = ?',
    ).get(run.id, found.id) as { removed_by: string | null; removed_at: string | null };
    assert.equal(off.removed_by, 'ปรีชา', 'the row was deleted instead of marked off');
    assert.ok(off.removed_at);
  });

  test('LANDING A BOAT DOES NOT OVERWRITE A DECISION ABOUT A DIFFERENT PILE', async () => {
    const found = await boatCase();
    const run = openRun();
    carryCaseOnRun(db, SICHANG, run.id, found.id, 'สุชาติ', NOW);
    // Somebody looks again and decides this one was never really there.
    dismissDebrisCase(db, SICHANG, found.id, 'ปรีชา', 'ไปดูแล้วไม่มีกองขยะ', at(2));
    landDebrisRun(db, SICHANG, run.id, { weightKg: 240, landingName: 'ท่าเรือเกาะลอย' }, 'สุชาติ', at(26));

    assert.equal(
      debrisCaseForDesk(db, SICHANG, found.id)!.status, 'dismissed',
      'landing the boat closed a case somebody had dismissed, erasing their decision',
    );
  });
});

describe('what came off the boat', () => {
  test('landing records the weight and where it went ashore', async () => {
    const found = await boatCase();
    const run = openRun();
    carryCaseOnRun(db, SICHANG, run.id, found.id, 'สุชาติ', NOW);
    const landed = landDebrisRun(
      db, SICHANG, run.id, { weightKg: 240, landingName: 'ท่าเรือเกาะลอย ศรีราชา' }, 'สุชาติ', at(26),
    );
    assert.equal(landed.status, 'landed');
    assert.equal(landed.weightKg, 240);
    assert.equal(landed.landingName, 'ท่าเรือเกาะลอย ศรีราชา');
  });

  test('a landing weight past what a boat carries is a typo, not a landing', async () => {
    const run = openRun();
    assert.throws(
      () => landDebrisRun(db, SICHANG, run.id, { weightKg: 50_000, landingName: 'x' }, 'สุชาติ', at(26)),
      (e: DebrisRunError) => e.code === 'WEIGHT_OUT_OF_RANGE',
    );
  });

  test('A LANDED RUN CLOSES ITS CASES: the rubbish is off the beach', async () => {
    const found = await boatCase();
    const run = openRun();
    carryCaseOnRun(db, SICHANG, run.id, found.id, 'สุชาติ', NOW);
    landDebrisRun(db, SICHANG, run.id, { weightKg: 240, landingName: 'ท่าเรือเกาะลอย' }, 'สุชาติ', at(26));

    const desk = debrisDesk(db, SICHANG, at(27));
    assert.equal(desk.boat.some((c) => c.id === found.id), false, 'the case is still waiting for a boat');
  });

  test('a run that is called off does NOT close its cases: the rubbish is still there', async () => {
    const found = await boatCase();
    const run = openRun();
    carryCaseOnRun(db, SICHANG, run.id, found.id, 'สุชาติ', NOW);
    cancelDebrisRun(db, SICHANG, run.id, 'เรือเสีย', 'สุชาติ', at(20));

    assert.equal(runForCase(db, SICHANG, found.id), null, 'the case is still tied to a run that is not coming');
    assert.ok(
      debrisDesk(db, SICHANG, at(21)).boat.some((c) => c.id === found.id),
      'a cancelled run silently swallowed the case',
    );
  });

  test('calling a run off needs words, the same as dismissing a case does', () => {
    const run = openRun();
    assert.throws(
      () => cancelDebrisRun(db, SICHANG, run.id, '  ', 'สุชาติ', at(20)),
      (e: DebrisRunError) => e.code === 'REASON_REQUIRED',
    );
  });
});

describe('A PLAN WHOSE DAY HAS PASSED IS SHOWN AS ONE, NOT AS A BOAT THAT IS COMING', () => {
  test('the desk marks a planned run stale once its day has gone', async () => {
    const found = await boatCase();
    const run = openRun();
    carryCaseOnRun(db, SICHANG, run.id, found.id, 'สุชาติ', NOW);

    const soon = runsForDesk(db, SICHANG, at(10));
    assert.equal(soon[0]?.stale, false);

    // Two days later nobody has closed it.
    const later = runsForDesk(db, SICHANG, at(48));
    assert.equal(later[0]?.stale, true, 'a run whose day has gone still reads as a boat that is coming');
  });

  test('a landed run is never stale, however long ago it was', async () => {
    const run = openRun();
    landDebrisRun(db, SICHANG, run.id, { weightKg: 100, landingName: 'x' }, 'สุชาติ', at(26));
    assert.equal(runsForDesk(db, SICHANG, at(2000))[0]?.stale, false);
  });
});

describe('an island sees its own, at sea as on land', () => {
  test('another island’s desk cannot read, load, land or cancel this run', async () => {
    const found = await boatCase();
    const run = openRun();
    const SAMUI = ['samui'] as const;

    assert.equal(runForCase(db, SAMUI, found.id), null);
    assert.deepEqual(runsForDesk(db, SAMUI, NOW), []);
    for (const act of [
      () => carryCaseOnRun(db, SAMUI, run.id, found.id, 'x', NOW),
      () => landDebrisRun(db, SAMUI, run.id, { weightKg: 10, landingName: 'x' }, 'x', at(26)),
      () => cancelDebrisRun(db, SAMUI, run.id, 'because', 'x', at(20)),
    ]) {
      assert.throws(act, (e: DebrisRunError) => e.code === 'NOT_YOUR_ISLAND' || e.code === 'NO_SUCH_RUN');
    }
  });
});

describe('WHAT THE PERSON WHO REPORTED THE PILE SEES', () => {
  /*
    The gap this closes: the island knew a pile was on Saturday's boat while
    the reporter saw only "a team is assigned" - true, and read as somebody
    walking there today. Two of these tests are about the boat appearing; the
    other three are about it disappearing when it must.
  */
  const reportOf = async (): Promise<{ reportId: string; caseId: string }> => {
    const view = await send('ana', NORTH_COAST);
    const caseId = (db.prepare('SELECT case_id FROM debris_reports WHERE id = ?').get(view.id) as { case_id: string }).case_id;
    return { reportId: view.id, caseId };
  };

  test('a pile with no boat arranged shows no boat, rather than an empty one', async () => {
    const { reportId } = await reportOf();
    assert.equal(debrisReportFor(db, 'ana', reportId, NOW)!.case!.boat, null);
  });

  test('once a boat is arranged the reporter is told the day', async () => {
    const { reportId, caseId } = await reportOf();
    const run = openRun();
    carryCaseOnRun(db, SICHANG, run.id, caseId, 'สุชาติ', NOW);

    const boat = debrisReportFor(db, 'ana', reportId, NOW)!.case!.boat!;
    assert.equal(boat.plannedFor, '2026-12-19');
    assert.match(boat.says.th, /19/);
  });

  test('THE REPORTER IS NOT TOLD THE BOAT’S NAME NOR WHO ARRANGED IT', async () => {
    const { reportId, caseId } = await reportOf();
    const run = openRun();
    carryCaseOnRun(db, SICHANG, run.id, caseId, 'สุชาติ', NOW);

    const whole = JSON.stringify(debrisReportFor(db, 'ana', reportId, NOW));
    assert.doesNotMatch(whole, /เรือพี่ชาติ/, 'the boat’s name, which is hearsay, reached a traveller');
    assert.doesNotMatch(whole, /สุชาติ/, 'a municipality officer’s name reached a traveller');
  });

  test('a run that was called off leaves no boat behind: the pile is waiting again', async () => {
    const { reportId, caseId } = await reportOf();
    const run = openRun();
    carryCaseOnRun(db, SICHANG, run.id, caseId, 'สุชาติ', NOW);
    cancelDebrisRun(db, SICHANG, run.id, 'เรือเสีย', 'สุชาติ', at(20));

    const view = debrisReportFor(db, 'ana', reportId, at(21))!;
    assert.equal(view.case!.boat, null, 'the reporter is still waiting for a boat that is not coming');
    assert.equal(view.case!.status, 'open');
  });

  test('A DAY THAT HAS GONE BY IS NOT SHOWN AS A BOAT THAT IS COMING', async () => {
    const { reportId, caseId } = await reportOf();
    const run = openRun();
    carryCaseOnRun(db, SICHANG, run.id, caseId, 'สุชาติ', NOW);

    // The day itself: still today's boat.
    assert.ok(debrisReportFor(db, 'ana', reportId, at(26))!.case!.boat, 'the boat vanished on its own day');
    // Two days later, nobody closed it. The reporter must not read a past date as news.
    assert.equal(
      debrisReportFor(db, 'ana', reportId, at(72))!.case!.boat, null,
      'the reporter is shown a boat for a day that has already passed',
    );
  });

  test('and a landed run stops showing a boat, because the rubbish is gone', async () => {
    const { reportId, caseId } = await reportOf();
    const run = openRun();
    carryCaseOnRun(db, SICHANG, run.id, caseId, 'สุชาติ', NOW);
    landDebrisRun(db, SICHANG, run.id, { weightKg: 240, landingName: 'ท่าเรือเกาะลอย' }, 'สุชาติ', at(26));

    const view = debrisReportFor(db, 'ana', reportId, at(27))!;
    assert.equal(view.case!.status, 'closed');
    assert.equal(view.case!.boat, null, 'a collected pile still advertises a boat');
  });
});
