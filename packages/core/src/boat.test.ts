import { strict as assert } from 'node:assert';
import { test, describe } from 'node:test';

import {
  BOAT_CROSSINGS, BOAT_OPERATORS, BOAT_PIERS, bookability, canHold, crossingsIn,
  isFromTheOperator, isSailingTime, lastSeenMinAgo, nextSailing, piersIn, sailsOn,
  operatorOf, sailingsOnDay, sayBookability, sayDepartures, sayFare, sayWho, seatsLeft,
  statedSailings,
  type BoatCrossing, type BoatSailing, type BoatSighting,
  pierName,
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
  test('every pier can have its position checked by somebody else', () => {
    assert.equal(BOAT_PIERS.length, 2, 'a pier arrived or left without its reason');
    for (const p of BOAT_PIERS) {
      assert.ok(p.osm, `${p.id} has no OSM id, so its position cannot be checked`);
      assert.match(p.source, /OpenStreetMap/, `${p.id} does not name where its position came from`);
    }
    const island = BOAT_PIERS.find((p) => p.side === 'island');
    const mainland = BOAT_PIERS.find((p) => p.side === 'mainland');
    assert.equal(island?.id, 'pier-tha-lang');
    assert.equal(island?.osm, 'way/40354093');
    assert.equal(mainland?.id, 'pier-ko-loy');
    assert.equal(mainland?.osm, 'node/4666507805');
  });

  test('both directions are seeded, and each names the page it was read off', () => {
    assert.equal(BOAT_CROSSINGS.length, 2, 'the crossing list changed shape');
    const out = BOAT_CROSSINGS.find((c) => c.fromPierId === 'pier-ko-loy');
    const back = BOAT_CROSSINGS.find((c) => c.fromPierId === 'pier-tha-lang');
    assert.ok(out && back, 'a direction went missing');
    for (const c of BOAT_CROSSINGS) {
      assert.match(c.source, /chonburi\.go\.th/, `${c.id} does not say where its times came from`);
      assert.ok(
        BOAT_OPERATORS.some((o) => o.id === c.operatorId),
        `${c.id} points at an operator that is not in the seed`,
      );
    }
  });

  /*
    THE GUARD THAT MATTERS MOST HERE.

    One fare has been stated: 60 baht, on the operator's own receipt, bought
    going over to the island. Blogs give 40 and 50 as well. The way back and
    the number of seats have been stated by nobody, and a figure that turns up
    in either did not come from a ticket.
  */
  test('the one stated fare is the ticket, and nothing was invented beside it', () => {
    const out = BOAT_CROSSINGS.find((c) => c.fromPierId === 'pier-ko-loy')!;
    const back = BOAT_CROSSINGS.find((c) => c.fromPierId === 'pier-tha-lang')!;
    assert.deepEqual(out.fare?.value, { adultThb: 60, childThb: null, wholeBoatThb: null, excludes: null });
    assert.equal(out.fare?.readOn, '2026-12-19');
    assert.match(out.fare?.source ?? '', /receipt/, 'the fare does not say it came off a ticket');
    assert.equal(back.fare, null, 'the return leg grew a fare nobody has held a ticket for');
    for (const c of BOAT_CROSSINGS) {
      assert.equal(c.seats, null, `${c.id} grew a capacity nobody counted`);
      assert.equal(bookability(c), 'request-only',
        `${c.id} is offering something firmer than a request`);
    }
  });

  test('the boat carries 158, and that never becomes 158 seats to hold', () => {
    for (const c of BOAT_CROSSINGS) {
      const boat = c.carries!.value;
      assert.equal(boat.total, 158);
      assert.equal(boat.lowerDeck + boat.upperDeck, boat.total, 'the decks do not add up');
      assert.equal(seatsLeft(c, 0), null, 'a hull size was counted down as seats for sale');
      const said = sayBookability(c);
      for (const line of [said.en, said.th, said.zh]) assert.match(line ?? '', /158.*79.*79/);
      assert.match(said.en, /a request, not a reserved seat\. Pay at the pier/);
      assert.match(said.th, /ไม่ใช่ที่นั่งที่กันไว้แล้ว จ่ายที่ท่าเรือ/);
      assert.doesNotMatch(said.en, /Nobody has stated/);
    }
  });

  test('only the sailings the ticket prints carry its date', () => {
    for (const c of BOAT_CROSSINGS) {
      const sailings = statedSailings(c);
      const fromTicket = sailings.filter((s) => s.readOn === '2026-12-19').map((s) => s.at);
      assert.deepEqual(fromTicket, [c.fromPierId === 'pier-ko-loy' ? '07:00' : '06:30', '18:00']);
      assert.ok(sailings.filter((s) => !fromTicket.includes(s.at)).every((s) => s.readOn === '2022-12-26'),
        `${c.id} dates an hour the ticket does not print as if it did`);
    }
  });

  test('the fare names who said it and when, and an unstated one says nothing', () => {
    const out = BOAT_CROSSINGS.find((c) => c.fromPierId === 'pier-ko-loy')!;
    const said = sayFare(out);
    for (const line of [said?.en, said?.th, said?.zh]) {
      assert.match(line ?? '', /60/);
      assert.match(line ?? '', /2026-12-19/);
    }
    assert.equal(sayFare(crossing({ fare: null })), null);
  });

  test('the seller is named with the number on the ticket, or not at all', () => {
    for (const c of BOAT_CROSSINGS) {
      assert.deepEqual(operatorOf(c), { name: { th: 'บริษัท นาวาโชคนำทรัพย์ จำกัด', en: null, zh: 'บริษัท นาวาโชคนำทรัพย์ จำกัด' }, contact: '062-629-8915' });
    }
    assert.equal(operatorOf(crossing()), null, 'an unknown operator was given a name');
    const silent = [{ ...BOAT_OPERATORS[0]!, id: 'op-1', contact: null }];
    assert.equal(operatorOf(crossing(), silent), null, 'a seller with no number was offered as a contact');
  });

  test('every seeded sailing is dated, and none of them is a passenger talking', () => {
    for (const c of BOAT_CROSSINGS) {
      const sailings = statedSailings(c);
      assert.ok(sailings.length > 0, `${c.id} has no sailing`);
      for (const s of sailings) {
        assert.equal(isSailingTime(s.at), true, `${c.id} has a malformed time ${s.at}`);
        assert.equal(isFromTheOperator(s.saidBy), true,
          `${c.id} has a sailing attributed to a passenger`);
        assert.match(s.readOn, /^\d{4}-\d{2}-\d{2}$/, `${c.id} has an undated sailing`);
      }
    }
  });

  /*
    The source page prints 06.30 and then 08.00 coming back, with no 07.00.
    It reads like a typo and it is not one - see the note in boat.ts. Pinned
    so that nobody smooths it into an hourly list, which is what every travel
    blog covering this crossing has done.
  */
  test('the return leg keeps its 06:30 sailing and its missing 07:00', () => {
    const back = BOAT_CROSSINGS.find((c) => c.fromPierId === 'pier-tha-lang');
    const times = statedSailings(back!).map((s) => s.at);
    assert.ok(times.includes('06:30'), 'the dawn sailing back is gone');
    assert.equal(times.includes('07:00'), false,
      'a 07:00 return appeared; the source page does not print one');
    const out = BOAT_CROSSINGS.find((c) => c.fromPierId === 'pier-ko-loy');
    assert.ok(statedSailings(out!).map((s) => s.at).includes('07:00'),
      'the outbound 07:00 is printed on the page and should be here');
  });

  test('the piers and crossings are framed to their own area', () => {
    assert.equal(piersIn('koh-sichang').length, 2);
    assert.equal(piersIn('samui').length, 0, 'a Sichang pier showed up on Samui');
    assert.equal(crossingsIn('koh-sichang').length, 2);
    assert.deepEqual(crossingsIn('samui'), [], 'a Sichang crossing showed up on Samui');
  });
});

describe('a pier reads as the name somebody said, never as an id', () => {
  test('Thai stands in for the languages nobody has given', () => {
    const noEnglish = { ...BOAT_PIERS[0], name: { th: 'ท่าทดสอบ', en: null } };
    assert.deepEqual(pierName(noEnglish), { th: 'ท่าทดสอบ', en: 'ท่าทดสอบ', zh: 'ท่าทดสอบ' });
  });

  test('a name that was given is used as given', () => {
    const full = { ...BOAT_PIERS[0], name: { th: 'ท่าล่าง', en: 'Tha Lang', zh: '塔朗' } };
    assert.deepEqual(pierName(full), { th: 'ท่าล่าง', en: 'Tha Lang', zh: '塔朗' });
  });

  /*
    The fallback must never be the id. `pier-ko-loy` reads like a name to an
    English speaker and is not one - it is ours, not the pier's.
  */
  test('no pier in the seed falls back to anything resembling its id', () => {
    for (const pier of BOAT_PIERS) {
      const shown = Object.values(pierName(pier));
      for (const value of shown) {
        assert.ok(value.length > 0, `${pier.id} shows an empty name`);
        assert.notEqual(value, pier.id, `${pier.id} shows its own id as a name`);
        assert.ok(!/^pier-/.test(value), `${pier.id} shows an id-shaped name: ${value}`);
      }
    }
  });
});

describe('what a boat can carry, and whether it is allowed to', () => {
  /*
    THE WHOLE POINT OF THESE TWO FIELDS IS THAT THEY ARE EMPTY.

    Every tonnes-per-trip figure this project has written down is ours, not an
    operator's, and the moment one of them is typed into `capacityTonnes` it
    stops reading as an assumption and starts reading as a survey. Nobody has
    stood at the pier and asked. Until somebody has, this test is what keeps
    the guess out of the table.
  */
  test('NO OPERATOR CLAIMS A CAPACITY NOBODY HAS ASKED FOR', () => {
    for (const operator of BOAT_OPERATORS) {
      assert.equal(operator.capacityTonnes, null,
        `${operator.id} states a load nobody has surveyed. `
        + 'A tonnage here must carry saidBy and readOn, from a person, not from us.');
    }
  });

  test('NO OPERATOR CLAIMS A LICENCE NOBODY HAS READ', () => {
    for (const operator of BOAT_OPERATORS) {
      assert.equal(operator.licence, null,
        `${operator.id} states a licence class nobody has been told. `
        + 'A ticket to carry people is not a ticket to carry a load, and '
        + 'guessing which one this boat holds is how the project ends up '
        + 'arranging something that is not allowed.');
    }
  });

  /*
    A stated capacity carries its source like every other stated fact in this
    file, so it ages in the open rather than sitting there looking current.
  */
  test('a surveyed capacity is shaped like every other thing somebody said', () => {
    const surveyed = {
      ...BOAT_OPERATORS[0]!,
      capacityTonnes: { value: 8, saidBy: 'operator', readOn: '2026-12-20' },
    } as const;
    assert.equal(surveyed.capacityTonnes.value, 8);
    assert.ok(isFromTheOperator(surveyed.capacityTonnes.saidBy),
      'a load stated by a passenger is a rumour about a deck, not a capacity');
  });

  /*
    "I do not know whether my licence covers cargo" is a real answer from a
    real person, and it is not the same answer as "no". Null keeps them apart.
  */
  test('a licence class with an unknown cargo answer is not a refusal', () => {
    const partial = {
      ...BOAT_OPERATORS[0]!,
      licence: { kind: 'ใบอนุญาตใช้เรือ', mayCarryCargo: null, saidBy: 'operator', readOn: '2026-12-20' },
    } as const;
    assert.notEqual(partial.licence.mayCarryCargo, false,
      'not knowing is not the same as not being allowed');
    assert.equal(partial.licence.mayCarryCargo, null);
  });
});

/**
 * A named day's departures, which is what the search screen asks for.
 *
 * The screen the owner asked for on 25 December picks a DATE first and then
 * lists that day's sailings. Everything `nextSailing` is careful about still
 * holds - only stated times, never a passenger's report - and one more thing
 * holds on top: a day that is not today has no "already gone".
 */
describe("a chosen day's departures", () => {
  const timetable = crossing({
    departures: {
      kind: 'stated',
      sailings: [
        sailing({ at: '16:00' }),
        sailing({ at: '07:00' }),
        sailing({ at: '11:30', days: ['sat'] }),
      ],
    },
  });

  test('EVERY SAILING THAT DAY, EARLIEST FIRST', () => {
    const sat = sailingsOnDay(timetable, '2026-12-19');
    assert.deepEqual(sat.map((s) => s.at), ['07:00', '11:30', '16:00']);
  });

  test('A SAILING THAT RUNS ON SATURDAYS DOES NOT RUN ON THE MONDAY', () => {
    const mon = sailingsOnDay(timetable, '2026-12-21');
    assert.deepEqual(mon.map((s) => s.at), ['07:00', '16:00'], 'the Saturday boat sailed on a Monday');
  });

  /*
    The half of this that breaks quietly. Dropping what has gone is right for
    today and wrong for every other day, and the wrong version still looks
    fine all morning - it only empties the page for somebody booking ahead in
    the evening, which is when most people book.
  */
  test('TODAY DROPS WHAT HAS ALREADY SAILED; ANOTHER DAY KEEPS IT', () => {
    const today = sailingsOnDay(timetable, '2026-12-19', noon);
    assert.deepEqual(today.map((s) => s.at), ['16:00'], 'noon still offered the morning boat');

    const nextSat = sailingsOnDay(timetable, '2026-12-26', noon);
    assert.deepEqual(
      nextSat.map((s) => s.at), ['07:00', '11:30', '16:00'],
      "a later Saturday lost sailings to this Saturday's clock",
    );
  });

  test('THE ARRIVAL TIME IS SAID ONLY WHERE SOMEBODY STATED THE CROSSING TIME', () => {
    const silent = sailingsOnDay(timetable, '2026-12-19');
    assert.deepEqual(
      silent.map((s) => [s.arrives, s.minutes]), [[null, null], [null, null], [null, null]],
      'an arrival time was printed that nobody stated',
    );

    const stated = sailingsOnDay(
      crossing({
        departures: { kind: 'stated', sailings: [sailing({ at: '09:00' })] },
        crossingMinutes: { value: 45, saidBy: 'operator', readOn: '2026-12-19', source: 'test' },
      }),
      '2026-12-19',
    );
    assert.deepEqual(stated.map((s) => [s.at, s.arrives, s.minutes]), [['09:00', '09:45', 45]]);
  });

  test('a late crossing that lands after midnight wraps rather than reading 24:40', () => {
    const late = sailingsOnDay(
      crossing({
        departures: { kind: 'stated', sailings: [sailing({ at: '23:50' })] },
        crossingMinutes: { value: 50, saidBy: 'operator', readOn: '2026-12-19', source: 'test' },
      }),
      '2026-12-19',
    );
    assert.equal(late[0]?.arrives, '00:40');
  });

  test('a crossing nobody published a timetable for offers nothing', () => {
    const none = crossing({
      departures: { kind: 'unpublished', asOf: '2026-12-19', source: 'test' },
    });
    assert.deepEqual(sailingsOnDay(none, '2026-12-19'), []);
  });

  test('a date that is not a date offers nothing rather than throwing', () => {
    assert.deepEqual(sailingsOnDay(timetable, 'tomorrow'), []);
  });
});
