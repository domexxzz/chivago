import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { BOAT_CROSSINGS, BOAT_PIERS, crossingsIn, piersIn } from './boat.ts';
import {
  PIER_MARGIN_MIN, backReminders, planBack, sayBack, sayBackSource, stillToSail, walkToPier, wayBack,
} from './boat-back.ts';

/** An island clock time on the day the ticket was read. */
const at = (hhmm: string) => new Date(`2026-12-19T${hhmm}:00+07:00`);
const back = (now: Date) => wayBack(BOAT_CROSSINGS, BOAT_PIERS, now)!;
const plan = (sailing: string, travel: number, now: Date) => {
  const b = back(now);
  return planBack(b.sailings.find((s) => s.at === sailing)!, b.sailings, travel, now);
};

describe('the boat that leaves the island', () => {
  test('it is the one from the island pier, and its last sailing is the one on the ticket', () => {
    const b = back(at('12:00'));
    assert.equal(b.crossing.id, 'xing-sichang-to-ko-loy');
    assert.equal(b.pier.side, 'island');
    assert.equal(b.sailings.at(-1)?.at, '18:00');
    assert.equal(b.sailings.at(-1)?.readOn, '2026-12-19');
    assert.equal(b.tomorrow?.at, '06:30');
  });

  test('an area nobody has surveyed has no way back to show', () => {
    assert.equal(wayBack(crossingsIn('samui'), piersIn('samui')), null);
  });

  test('a sailing that has left is not offered', () => {
    assert.deepEqual(stillToSail(back(at('16:30')), at('16:30')).map((s) => s.at), ['17:00', '18:00']);
    assert.deepEqual(stillToSail(back(at('18:01')), at('18:01')), []);
  });
});

describe('when to leave here', () => {
  test('the way there and the margin both come off the sailing time', () => {
    const p = plan('18:00', 25, at('16:00'));
    assert.equal(PIER_MARGIN_MIN, 15);
    assert.equal(p.leaveAt, '17:20');
    assert.equal(p.minutesLeft, 80);
    assert.equal(p.state, 'relaxed');
  });

  test('an hour out it says to get ready, and at the minute it says to go', () => {
    assert.equal(plan('18:00', 25, at('16:20')).state, 'soon');
    assert.equal(plan('18:00', 25, at('17:19')).state, 'soon');
    assert.equal(plan('18:00', 25, at('17:20')).state, 'go');
    const last = plan('18:00', 25, at('17:35'));
    assert.equal(last.state, 'go');
    assert.equal(last.spareMin, 0);
  });

  test('a boat that cannot be reached offers the next one that can', () => {
    const p = plan('17:00', 25, at('16:40'));
    assert.equal(p.state, 'missed');
    assert.equal(p.instead?.at, '18:00');
  });

  test('missing the last one names tomorrow and says to ring, never a boat tonight', () => {
    const now = at('17:50');
    const p = plan('18:00', 25, now);
    assert.equal(p.state, 'missed');
    assert.equal(p.instead, null);
    const said = sayBack(p, back(now).tomorrow);
    assert.equal(said.big, '06:30');
    assert.match(said.note.en, /tomorrow/);
    assert.match(said.note.th, /พรุ่งนี้/);
    assert.match(said.note.zh ?? '', /明天/);
  });

  test('too late names the guess it rests on, and a boat that has left is not blamed on it', () => {
    const late = sayBack(plan('18:00', 30, at('17:45')), null);
    for (const line of [late.lead.en, late.lead.th, late.lead.zh ?? '']) assert.match(line, /30/);
    assert.equal(plan('18:00', 0, at('17:45')).state, 'go', 'somebody already at the pier is not late');
    assert.match(sayBack(plan('18:00', 30, at('17:20')), null).note.en, /30 min away/);
    assert.equal(sayBack(plan('18:00', 30, at('18:30')), null).lead.en, 'The 18:00 has left');
  });

  test('the clock is the island’s, whatever the phone thinks', () => {
    assert.equal(plan('18:00', 25, new Date('2026-12-19T09:00:00Z')).minutesLeft, 80);
  });
});

describe('how long to the pier', () => {
  const pier = BOAT_PIERS.find((p) => p.id === 'pier-tha-lang')!;

  test('it guesses long, in fives', () => {
    // About 1.1 km in a straight line: 15 minutes as the crow walks.
    const walk = walkToPier({ lat: pier.lat + 0.01, lng: pier.lng }, pier)!;
    assert.equal(walk % 5, 0);
    assert.ok(walk > 15, String(walk));
  });

  test('a phone on the mainland, or with no position, gets no estimate', () => {
    assert.equal(walkToPier(null, pier), null);
    const koLoy = BOAT_PIERS.find((p) => p.side === 'mainland')!;
    assert.equal(walkToPier(koLoy, pier), null);
  });
});

describe('reminders and words', () => {
  test('two reminders, and none for a moment that has passed', () => {
    assert.deepEqual(
      backReminders(plan('18:00', 25, at('16:00')), at('16:00')).map((r) => [r.about, r.at.toISOString()]),
      [['ready', '2026-12-19T09:50:00.000Z'], ['go', '2026-12-19T10:20:00.000Z']],
    );
    assert.deepEqual(backReminders(plan('18:00', 25, at('17:00')), at('17:00')).map((r) => r.about), ['go']);
    assert.deepEqual(backReminders(plan('18:00', 25, at('17:30')), at('17:30')), []);
  });

  test('every state speaks three languages, and the source names who said it and when', () => {
    for (const now of ['15:00', '16:40', '17:25', '17:50']) {
      const said = sayBack(plan('18:00', 25, at(now)), back(at(now)).tomorrow);
      assert.match(said.big, /^\d\d:\d\d$/);
      for (const line of [said.lead, said.note]) assert.ok(line.en && line.th && line.zh, now);
    }
    const [early, last] = [back(at('12:00')).sailings[1]!, back(at('12:00')).sailings.at(-1)!];
    assert.match(sayBackSource(last).th, /2026-12-19/);
    assert.match(sayBackSource(early).th, /2022-12-26/);
  });
});
