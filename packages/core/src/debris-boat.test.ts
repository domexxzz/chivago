/**
 * The boat half of a debris case. CHV-36.
 *
 * `ACCESS_WEIGHT` in `debris-report.ts` scores a `boat_only` case at ZERO,
 * with a comment saying it "goes to the boat team's list instead". The list
 * existed; the boat did not. A case could sit on it for ever, because
 * nothing in the app could say which boat was coming or where the rubbish
 * would be put ashore.
 *
 * These are the rules for that, and most of them are about not overclaiming:
 * this app does not dispatch anybody's boat, and a run is a note of an
 * arrangement somebody made by phone, with the name of whoever made it.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_LANDED_KG, canCarry, landingPlace, plannedRunIsStale, runRefusalReason,
  sayRun, sayWhoArranged, type DebrisBoatRun,
} from './debris-boat.ts';

const run = (over: Partial<DebrisBoatRun> = {}): DebrisBoatRun => ({
  id: 'run-1',
  area: 'koh-sichang',
  plannedFor: '2026-12-19',
  boat: { name: 'เรือพี่ชาติ', operatorId: null, saidBy: 'officer', readOn: '2026-12-18' },
  landingPierId: null,
  landingName: 'ท่าเรือเกาะลอย ศรีราชา',
  status: 'planned',
  arrangedBy: 'สุชาติ (เทศบาล)',
  ...over,
});

describe('ONLY A CASE NOBODY CAN WALK TO BELONGS ON A BOAT', () => {
  test('a boat_only case can be carried', () => {
    assert.equal(canCarry('boat_only', 'planned'), null);
  });

  test('a case somebody can walk to is refused, because the truck already does that', () => {
    assert.equal(canCarry('walk', 'planned'), 'reachable-on-foot');
    assert.equal(canCarry('climb', 'planned'), 'reachable-on-foot');
  });

  test('nothing is added to a run that has already landed, or been called off', () => {
    assert.equal(canCarry('boat_only', 'landed'), 'run-is-over');
    assert.equal(canCarry('boat_only', 'cancelled'), 'run-is-over');
  });

  test('every refusal has words of its own, and none of them blames the reporter', () => {
    for (const because of ['reachable-on-foot', 'run-is-over'] as const) {
      const said = runRefusalReason(because);
      assert.ok(said.th.length > 0 && said.en.length > 0, `${because} has no words`);
      assert.doesNotMatch(said.en, /\byou (did|should|must)\b/i, `${because} blames somebody`);
    }
  });
});

describe('THE APP DOES NOT SEND ANYBODY’S BOAT, AND THE WORDS MUST NOT PRETEND IT DOES', () => {
  test('a planned run reads as an arrangement somebody made, not an order the app gave', () => {
    const said = sayRun(run());
    for (const lang of ['en', 'th'] as const) {
      assert.doesNotMatch(
        said[lang], /dispatch|we will send|เราจะส่ง|สั่งเรือ/i,
        `${lang} reads as though the app commands a boat`,
      );
    }
    assert.match(said.en, /arranged|agreed/i);
  });

  test('it names who arranged it, because a run with no name behind it is a rumour', () => {
    assert.match(sayWhoArranged(run()), /สุชาติ/);
  });

  test('a run whose boat was only named by an officer says so, rather than implying a surveyed operator', () => {
    const said = sayWhoArranged(run());
    assert.match(said, /เรือพี่ชาติ/);
    // `operatorId` is null: nobody has surveyed this boat. The words must not
    // read as though the app knows the operator, only the name it was given.
    assert.doesNotMatch(said, /verified|ยืนยันแล้ว|ตรวจสอบแล้ว/i);
  });
});

describe('where it goes ashore', () => {
  test('a surveyed pier is named by its id, so the place is a checkable one', () => {
    const landed = landingPlace(run({ landingPierId: 'pier-tha-lang', landingName: 'anything' }));
    assert.deepEqual(landed, { kind: 'pier', pierId: 'pier-tha-lang' });
  });

  test('a place nobody has surveyed is carried as the words the officer wrote, marked as such', () => {
    const landed = landingPlace(run());
    assert.deepEqual(landed, { kind: 'stated', name: 'ท่าเรือเกาะลอย ศรีราชา' });
  });

  test('and a run with no landing place yet says so rather than guessing one', () => {
    assert.deepEqual(landingPlace(run({ landingName: '' })), { kind: 'unknown' });
    assert.deepEqual(landingPlace(run({ landingName: '   ' })), { kind: 'unknown' });
  });
});

describe('A PLAN THAT THE DAY HAS PASSED IS NOT A PLAN', () => {
  /*
    A run planned for last Tuesday that nobody closed is the single way this
    table could lie to an officer: the desk would go on showing the case as
    "on a boat" long after the boat went without it. So a planned run whose
    day has gone is called stale and the desk is expected to say so.
  */
  test('a run planned for today is not stale', () => {
    assert.equal(plannedRunIsStale(run(), new Date('2026-12-19T09:00:00.000Z')), false);
  });

  test('a run planned for today is still not stale late at night, island time', () => {
    assert.equal(plannedRunIsStale(run(), new Date('2026-12-19T16:30:00.000Z')), false);
  });

  test('a run whose day has passed is stale', () => {
    assert.equal(plannedRunIsStale(run(), new Date('2026-12-20T02:00:00.000Z')), true);
  });

  test('a landed or cancelled run is never stale: it is finished, not forgotten', () => {
    const late = new Date('2027-03-01T00:00:00.000Z');
    assert.equal(plannedRunIsStale(run({ status: 'landed' }), late), false);
    assert.equal(plannedRunIsStale(run({ status: 'cancelled' }), late), false);
  });
});

describe('what came off the boat', () => {
  test('a boat landing may be far heavier than a beach scale, but not absurd', () => {
    assert.ok(MAX_LANDED_KG > 1000, 'a boat carries more than one beach weighing');
    assert.ok(MAX_LANDED_KG <= 20000, 'past this it is a typo, not a landing');
  });
});
