import { strict as assert } from 'node:assert';
import { test, describe } from 'node:test';

import {
  BOAT_CROSSINGS, BOAT_OPERATORS, BOAT_PIERS, bookability, canHold, crossingsIn,
  isFromTheOperator, isSailingTime, lastSeenMinAgo, nextSailing, piersIn, sailsOn,
  sayBookability, sayDepartures, sayWho, seatsLeft, statedSailings,
  type BoatCrossing, type BoatSailing, type BoatSighting,
} from './boat.ts';

/**
 * CHV-30, and the one thing it must not do.
 *
 * Getting this wrong does not produce a bad screen, it produces somebody
 * standing on a pier at four in the afternoon watching the last boat go.
 * Every test here is about the difference between a time the operator stated
 * and a time somebody remembered, because that difference is the only thing
 * standing between this app and a timetable it made up.
 */

const sailing = (over: Partial<BoatSailing> = {}): BoatSailing => ({
  at: '07:30', days: 'daily', saidBy: 'sign', readOn: '2026-12-19', note: null, ...over,
});

const crossing = (over: Partial<BoatCrossing> = {}): BoatCrossing => ({
  id: 'x-sichang', operatorId: 'op-1', fromPierId: 'pier-ko-loi', toPierId: 'pier-tha-lang',
  area: 'koh-sichang',
  departures: { kind: 'stated', sailings: [sailing()] },
  crossingMinutes: null, seats: null, fare: null,
  source: 'test',
  ...over,
});

/** Island noon, 2026-12-19 (a Saturday on the island). */
const noon = new Date('2026-12-19T05:00:00.000Z');

describe('who said so is a field, not a footnote', () => {
  test('three voices are the operator and one is not', () => {
    for (const who of ['operator', 'sign', 'crew'] as const) {
      assert.equal(isFromTheOperator(who), true, `${who} is the operator speaking`);
    }
    assert.equal(isFromTheOperator('passenger'), false, 'a passenger is reporting, not publishing');
  });

  test('every voice has words of its own, so a line can name its source', () => {
    for (const who of ['operator', 'sign', 'crew', 'passenger'] as const) {
      const said = sayWho(who);
      assert.ok(said.en && said.th, `${who} has no words`);
    }
    // The two that must never read the same, because the whole design is the
    // reader being able to tell them apart at a glance.
    assert.notEqual(sayWho('operator').th, sayWho('passenger').th);
  });
});

describe('a passenger report never becomes a timetable', () => {
  test('a report of this morning says nothing about this afternoon', () => {
    const quiet = crossing({ departures: { kind: 'unpublished', asOf: '2026-12-19', source: 'asked at the pier' } });
    const seen: BoatSighting[] = [
      { crossingId: 'x-sichang', pierId: 'pier-tha-lang', at: '2026-12-19T01:00:00.000Z' },
    ];
    // The report is readable...
    assert.equal(lastSeenMinAgo(seen, 'x-sichang', noon), 240);
    // ...and it has produced no sailing, no next boat, and no bookable seat.
    assert.deepEqual(statedSailings(quiet), []);
    assert.equal(nextSailing(quiet, noon), null);
    assert.equal(bookability(quiet), 'not-yet');
  });

  test('yesterday is not today', () => {
    const seen: BoatSighting[] = [
      { crossingId: 'x-sichang', pierId: 'pier-tha-lang', at: '2026-12-18T05:00:00.000Z' },
    ];
    assert.equal(lastSeenMinAgo(seen, 'x-sichang', noon), null, "yesterday's boat was counted as today's");
  });

  test('a report from another crossing is not this one', () => {
    const seen: BoatSighting[] = [
      { crossingId: 'x-somewhere-else', pierId: 'pier-tha-lang', at: '2026-12-19T04:30:00.000Z' },
    ];
    assert.equal(lastSeenMinAgo(seen, 'x-sichang', noon), null);
  });

  test('a report from the future is not a sighting', () => {
    const seen: BoatSighting[] = [
      { crossingId: 'x-sichang', pierId: 'pier-tha-lang', at: '2026-12-19T09:00:00.000Z' },
    ];
    assert.equal(lastSeenMinAgo(seen, 'x-sichang', noon), null);
  });
});

describe('the next boat, from stated times only', () => {
  test('it is the soonest one still to come today, not the first of the day', () => {
    const c = crossing({
      departures: {
        kind: 'stated',
        sailings: [sailing({ at: '07:00' }), sailing({ at: '16:00' }), sailing({ at: '13:00' })],
      },
    });
    assert.equal(nextSailing(c, noon)?.at, '13:00');
  });

  test('after the last one it says nothing rather than tomorrow', () => {
    const c = crossing({ departures: { kind: 'stated', sailings: [sailing({ at: '07:00' })] } });
    assert.equal(nextSailing(c, noon), null, 'it rolled over to tomorrow and would send somebody to the pier');
    assert.match(sayDepartures(c, noon).en, /No more sailings stated for today/);
  });

  test("a sailing that does not run on the island's day is not offered", () => {
    // 2026-12-19 is a Saturday on the island.
    const weekdaysOnly = crossing({
      departures: { kind: 'stated', sailings: [sailing({ at: '16:00', days: ['mon', 'tue', 'wed', 'thu', 'fri'] })] },
    });
    assert.equal(sailsOn(weekdaysOnly.departures.kind === 'stated' ? weekdaysOnly.departures.sailings[0]! : sailing(), noon), false);
    assert.equal(nextSailing(weekdaysOnly, noon), null);

    const weekend = crossing({
      departures: { kind: 'stated', sailings: [sailing({ at: '16:00', days: ['sat', 'sun'] })] },
    });
    assert.equal(nextSailing(weekend, noon)?.at, '16:00');
  });

  test('a sailing that runs on no day at all is not a sailing', () => {
    const c = crossing({ departures: { kind: 'stated', sailings: [sailing({ days: [] })] } });
    assert.deepEqual(statedSailings(c), [], 'an empty day list was read as "daily"');
    assert.equal(bookability(c), 'not-yet');
  });

  test('a stated sailing at this exact minute has not gone yet', () => {
    const c = crossing({ departures: { kind: 'stated', sailings: [sailing({ at: '12:00' })] } });
    assert.equal(nextSailing(c, noon)?.at, '12:00');
  });

  test('the island clock decides the day, not the reader’s phone', () => {
    // 22:00 UTC on Friday is already Saturday on the island.
    const fridayNight = new Date('2026-12-18T22:00:00.000Z');
    const saturdayOnly = crossing({
      departures: { kind: 'stated', sailings: [sailing({ at: '07:00', days: ['sat'] })] },
    });
    assert.equal(nextSailing(saturdayOnly, fridayNight)?.at, '07:00', 'the island was still on Friday');
  });
});

describe('what the words say, and who they credit', () => {
  test('an unpublished timetable says so, and sends the reader to the pier', () => {
    const c = crossing({ departures: { kind: 'unpublished', asOf: '2026-12-19', source: 'asked at the pier' } });
    const said = sayDepartures(c, noon);
    assert.match(said.en, /Nobody who runs this crossing has published a timetable/);
    assert.match(said.th, /ถามที่ท่าเรือ/);
  });

  test('a stated sailing is credited to the voice that stated it, with the day it was read', () => {
    const c = crossing({ departures: { kind: 'stated', sailings: [sailing({ at: '16:00', saidBy: 'crew', readOn: '2026-12-20' })] } });
    const said = sayDepartures(c, noon);
    assert.match(said.en, /16:00/);
    assert.match(said.en, /the crew/, 'the line does not say who said it');
    assert.match(said.en, /2026-12-20/, 'the line does not say when it was read');
  });
});

describe('seats nobody counted are not seats', () => {
  test('unknown capacity gives null, which is not zero and not plenty', () => {
    const c = crossing({ seats: null });
    assert.equal(seatsLeft(c, 0), null);
    assert.equal(bookability(c), 'request-only');
  });

  test('a stated capacity counts down, and never below zero', () => {
    const c = crossing({ seats: { value: 40, saidBy: 'operator', readOn: '2026-12-19', source: 'ticket seller' } });
    assert.equal(seatsLeft(c, 0), 40);
    assert.equal(seatsLeft(c, 39), 1);
    assert.equal(seatsLeft(c, 40), 0);
    assert.equal(seatsLeft(c, 99), 0, 'an oversold boat reported negative seats');
    assert.equal(bookability(c), 'reservable');
  });

  test('a full boat refuses, an uncounted one cannot', () => {
    const counted = crossing({ seats: { value: 2, saidBy: 'operator', readOn: '2026-12-19', source: 'ticket seller' } });
    assert.equal(canHold(counted, 0, 2), true);
    assert.equal(canHold(counted, 1, 2), false, 'it held more seats than the operator said exist');

    const uncounted = crossing({ seats: null });
    assert.equal(canHold(uncounted, 500, 2), true, 'it refused a seat nobody had counted');
    // ...and the words have to admit that is what happened.
    assert.match(sayBookability(uncounted).en, /a request, not a reserved seat/);
    assert.match(sayBookability(uncounted).th, /ไม่ใช่ที่นั่งที่กันไว้แล้ว/);
  });

  test('nothing can be held on a crossing with no stated sailing', () => {
    const c = crossing({
      departures: { kind: 'unpublished', asOf: '2026-12-19', source: 'asked' },
      seats: { value: 40, saidBy: 'operator', readOn: '2026-12-19', source: 'ticket seller' },
    });
    assert.equal(bookability(c), 'not-yet', 'a capacity with no sailing was read as bookable');
    assert.equal(canHold(c, 0, 1), false);
  });

  test('half a seat, no seats and a negative seat are all refused', () => {
    const c = crossing({ seats: { value: 40, saidBy: 'operator', readOn: '2026-12-19', source: 'ticket seller' } });
    for (const wanted of [0, -1, 1.5, Number.NaN]) {
      assert.equal(canHold(c, 0, wanted), false, `it held ${wanted} seats`);
    }
  });
});

describe('every branch of bookability says the app takes no money', () => {
  test('because it does not, and saying otherwise at a pier is a real problem', () => {
    const uncounted = crossing({ seats: null });
    const counted = crossing({ seats: { value: 40, saidBy: 'operator', readOn: '2026-12-19', source: 'seller' } });
    assert.match(sayBookability(counted).en, /pay at the pier/i);
    assert.match(sayBookability(counted).en, /takes no payment/i);
    assert.match(sayBookability(uncounted).en, /Pay at the pier/i);
    assert.match(sayBookability(counted).th, /จ่ายที่ท่าเรือ/);
    assert.match(sayBookability(uncounted).th, /จ่ายที่ท่าเรือ/);
  });
});

describe('a sailing time is a time', () => {
  test('it takes 24-hour island times and nothing else', () => {
    for (const good of ['00:00', '07:30', '13:05', '23:59']) {
      assert.equal(isSailingTime(good), true, `${good} was refused`);
    }
    for (const bad of ['7:30', '24:00', '23:60', '0730', '7.30am', '', ' 07:30', null, undefined, 730]) {
      assert.equal(isSailingTime(bad), false, `${String(bad)} was accepted`);
    }
  });
});

describe('the seed carries what is surveyed and nothing else', () => {
  test('one pier, positioned from OpenStreetMap, and no invented mainland end', () => {
    assert.equal(BOAT_PIERS.length, 1, 'a pier arrived without a survey behind it');
    const [pier] = BOAT_PIERS;
    assert.equal(pier!.id, 'pier-tha-lang');
    assert.equal(pier!.side, 'island');
    assert.equal(pier!.osm, 'way/40354093', 'the position cannot be checked');
    assert.match(pier!.source, /OpenStreetMap way 40354093/);
    assert.equal(BOAT_PIERS.some((p) => p.side === 'mainland'), false,
      'the Si Racha end is in the seed, but nobody has stood at it (docs/87)');
  });

  test('no operator and no crossing, because the field trip has not happened', () => {
    assert.deepEqual([...BOAT_OPERATORS], [], 'an operator was named without a source');
    assert.deepEqual([...BOAT_CROSSINGS], [], 'a crossing was seeded before anybody surveyed one');
  });

  test('the pier is framed to its own area', () => {
    assert.equal(piersIn('koh-sichang').length, 1);
    assert.equal(piersIn('samui').length, 0, 'a Sichang pier showed up on Samui');
    assert.deepEqual(crossingsIn('koh-sichang'), []);
  });
});
