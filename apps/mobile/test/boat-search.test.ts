/**
 * Searching for a boat on a day that is not today.
 *
 * The server tests prove the day's sailings and their seat counts are right.
 * These prove the SCREEN does not add anything to them. Three of the tests
 * here guard numbers the design showed but nobody stated, because inventing
 * one of those is the only way this screen can do real harm: somebody plans
 * a connection off a crossing time, or walks past a boat that said "0" when
 * it meant "we never counted".
 */
import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';

import { BoatSearch } from '../src/screens/boat/BoatSearch.tsx';
import { mountScreen, refuses, server, settle } from './interact.ts';

const noop = () => {};
let restore = noop;
afterEach(() => { restore(); restore = noop; });

const PIERS = [
  { id: 'pier-ko-loy', name: { th: 'ท่าเรือเกาะลอย', en: 'Ko Loy pier', zh: '阁罗码头' }, side: 'mainland', lat: 13.17, lng: 100.92, osm: null, area: 'koh-sichang', source: 'test' },
  { id: 'pier-tha-lang', name: { th: 'ท่าล่าง', en: 'Tha Lang pier', zh: '塔朗码头' }, side: 'island', lat: 13.16, lng: 100.81, osm: null, area: 'koh-sichang', source: 'test' },
];

/** A crossing on the chosen day. `over` replaces whatever the test is about. */
const day = (sailings: unknown[], over: Record<string, unknown> = {}) => ({
  date: '2026-12-26',
  piers: PIERS,
  crossings: [{
    crossing: {
      id: 'x-sichang', operatorId: 'op-1',
      fromPierId: 'pier-ko-loy', toPierId: 'pier-tha-lang',
      area: 'koh-sichang',
      departures: { kind: 'stated', sailings: [] },
      crossingMinutes: null, seats: null,
      fare: { value: { adultThb: 60, childThb: null, wholeBoatThb: null, excludes: null }, saidBy: 'operator', readOn: '2026-12-19' },
      source: 'test',
      ...(over.crossing as object ?? {}),
    },
    sailings,
    bookability: 'request-only',
    operator: null,
    boat: { name: 'ชิวามารีน', contact: '0812345678', id: 'b-1', kind: 'ferry' },
  }],
});

const sailing = (over: Record<string, unknown> = {}) => ({
  at: '09:00', arrives: null, minutes: null, note: null, seatsLeft: null, ...over,
});

const search = async (reply: unknown) => {
  const s = server({ 'GET /areas/koh-sichang/boats/day': reply });
  restore = s.restore;
  const ui = await mountScreen(h(BoatSearch, { areaKey: 'koh-sichang', onBack: noop, onToast: noop }));
  await ui.press('Find sailings');
  await settle();
  return { ui, calls: s.calls };
};

describe('finding a boat on another day', () => {
  test('the chosen day is what gets asked for, and its sailings are what come back', async () => {
    const { ui, calls } = await search(day([
      sailing({ at: '07:00' }),
      sailing({ at: '16:00' }),
    ]));

    const asked = calls.find((c) => c.path.includes('/boats/day'));
    assert.ok(asked, 'the screen never asked the server for a day');
    assert.match(asked.path, /date=\d{4}-\d{2}-\d{2}/, 'the day was not sent as a date');

    assert.match(ui.text(), /07:00/, 'the morning sailing is not on the page');
    assert.match(ui.text(), /16:00/, 'the afternoon sailing is not on the page');
    ui.unmount();
  });

  /*
    Caught in the browser, not here, the first time round: the pier name is a
    three-language object, and dropping it straight into a template string
    renders "[object Object]" as the route heading. A test that only reads
    times and fares never sees it.
  */
  test('THE ROUTE IS NAMED BY ITS PIERS, NOT BY [object Object]', async () => {
    const { ui } = await search(day([sailing()]));

    assert.match(ui.text(), /Ko Loy pier → Tha Lang pier/, 'the route heading is missing');
    assert.doesNotMatch(ui.text(), /\[object Object\]/i, 'a raw object reached the screen');
    ui.unmount();
  });

  /*
    The design printed "45 นาที" and an arrival time against every sailing.
    That figure came from a blog. A crossing nobody timed shows neither.
  */
  test('A CROSSING TIME NOBODY STATED IS NOT PRINTED, AND SAYS SO', async () => {
    const { ui } = await search(day([sailing({ at: '09:00' })]));

    assert.match(ui.text(), /Nobody has stated how long the crossing takes/, 'the screen did not admit the crossing time is unknown');
    assert.doesNotMatch(ui.text(), /09:00 →/, 'an arrival time was invented');
    ui.unmount();
  });

  test('a stated crossing time is printed, arrival and all', async () => {
    const { ui } = await search(day([sailing({ at: '09:00', arrives: '09:45', minutes: 45 })]));

    assert.match(ui.text(), /09:00 → 09:45/, 'the stated arrival time is missing');
    assert.match(ui.text(), /45 minutes/, 'the stated duration is missing');
    ui.unmount();
  });

  /*
    THE ONE THAT SENDS SOMEBODY TO THE WRONG PIER. A boat whose operator
    never stated a capacity is still askable; "0 ที่นั่ง" on it reads as full.
  */
  test('SEATS NOBODY COUNTED ARE NOT DRAWN AS ZERO', async () => {
    const { ui } = await search(day([sailing({ seatsLeft: null })]));

    assert.match(ui.text(), /Seats are not counted on this boat/, 'the screen did not say the seats are uncounted');
    assert.doesNotMatch(ui.text(), /Full/, 'an uncounted boat was called full');
    ui.unmount();
  });

  test('a boat that really is full says so, and a nearly empty one gives the figure', async () => {
    const full = await search(day([sailing({ at: '07:00', seatsLeft: 0 })]));
    assert.match(full.ui.text(), /Full/, 'a boat with no seats left did not say it is full');
    full.ui.unmount();
    restore(); restore = noop;

    const roomy = await search(day([sailing({ at: '07:00', seatsLeft: 38 })]));
    assert.match(roomy.ui.text(), /38 seats left/, 'the seat count is missing');
    roomy.ui.unmount();
  });

  test('a sailing that is nearly gone is called out', async () => {
    const { ui } = await search(day([sailing({ seatsLeft: 5 })]));
    assert.match(ui.text(), /Only 5 seats left/, 'a nearly full sailing was not flagged');
    ui.unmount();
  });

  /*
    The design asked for adults and children separately. Children take seats,
    but no operator has stated a child fare, so the screen says that rather
    than quietly charging a child the adult rate.
  */
  test('A CHILD FARE NOBODY STATED IS NOT THE ADULT ONE', async () => {
    const s = server({ 'GET /areas/koh-sichang/boats/day': day([sailing()]) });
    restore = s.restore;
    const ui = await mountScreen(h(BoatSearch, { areaKey: 'koh-sichang', onBack: noop, onToast: noop }));

    await ui.press('Children +');
    await ui.press('Find sailings');
    await settle();
  await settle();

    assert.match(ui.text(), /฿60 per adult/, 'the stated adult fare is missing');
    assert.match(ui.text(), /No child fare has been stated/, 'the screen charged a child without a stated child fare');
    ui.unmount();
  });

  test('with no child aboard the child line is not there at all', async () => {
    const { ui } = await search(day([sailing()]));
    assert.doesNotMatch(ui.text(), /No child fare has been stated/, 'a child fare line with no child');
    ui.unmount();
  });

  /*
    A refusal and a quiet day look identical as an empty list. They must not
    read the same, so the server's own sentence is what gets shown.
  */
  test("A REFUSED DAY SHOWS THE SERVER'S REASON, NOT AN EMPTY DAY", async () => {
    const s = server({
      'GET /areas/koh-sichang/boats/day': refuses('DAY_GONE', 'That day has passed'),
    });
    restore = s.restore;
    const ui = await mountScreen(h(BoatSearch, { areaKey: 'koh-sichang', onBack: noop, onToast: noop }));
    await ui.press('Find sailings');
    await settle();
  await settle();

    assert.match(ui.text(), /That day has passed/, "the server's reason was swallowed");
    ui.unmount();
  });

  test('a day with nothing stated says that, rather than looking broken', async () => {
    const { ui } = await search(day([]));
    assert.match(ui.text(), /No operator has stated a sailing on this day/, 'an empty day gave the traveller nothing to read');
    ui.unmount();
  });

  test('searching does not promise a booking', async () => {
    const { ui } = await search(day([sailing()]));
    assert.match(ui.text(), /Searching holds nothing/, 'the screen let searching look like booking');
    ui.unmount();
  });

  /*
    A return trip is a second question about a different day. One request per
    leg, so one day's timetable can never be drawn under the other's heading.
  */
  test('A RETURN TRIP ASKS FOR BOTH DAYS, NOT ONE', async () => {
    const s = server({ 'GET /areas/koh-sichang/boats/day': day([sailing()]) });
    restore = s.restore;
    const ui = await mountScreen(h(BoatSearch, { areaKey: 'koh-sichang', onBack: noop, onToast: noop }));

    await ui.press('Return');
    await ui.press('Find sailings');
    await settle();
  await settle();

    const asked = s.calls.filter((c) => c.path.includes('/boats/day'));
    assert.equal(asked.length, 2, 'a return trip asked the server once');
    assert.match(ui.text(), /Going out/, 'the outbound heading is missing');
    assert.match(ui.text(), /Coming back/, 'the return heading is missing');
    ui.unmount();
  });

  test('one way asks once, and draws no return heading', async () => {
    const { ui, calls } = await search(day([sailing()]));
    assert.equal(calls.filter((c) => c.path.includes('/boats/day')).length, 1);
    assert.doesNotMatch(ui.text(), /Coming back/, 'a one-way search drew a return leg');
    ui.unmount();
  });
});
