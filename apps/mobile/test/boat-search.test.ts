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
    boat: { name: 'ชิวามารีน', contact: '0812345678', pays: ['cash'], id: 'b-1', kind: 'ferry' },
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
    assert.match(ui.text(), /does not pay for them/, 'the screen let asking look like paying');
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

/**
 * Taking a sailing straight from the search results.
 *
 * Asked for on 25 December, after the search itself. The thing these guard
 * is the gap between "asked for seats" and "paid for a ticket": the app
 * takes no money, so the button asks and the server's own sentence is what
 * tells the traveller where to pay. A screen that wrote its own line here
 * could promise a paid seat the whole stack cannot sell.
 */
describe('taking a sailing from the search results', () => {
  const held = (over: Record<string, unknown> = {}) => ({
    hold: {
      id: 'h-1', crossingId: 'x-sichang', departDate: '2026-12-26', departTime: '09:00',
      seats: 2, counted: false,
    },
    because: null,
    says: { en: 'Seats asked for. Pay the boat at the pier.', th: 'ขอที่นั่งแล้ว จ่ายให้เรือที่ท่า', zh: '已申请座位，请在码头付给船家。' },
    ...over,
  });

  test('THE HOLD CARRIES THE DAY, THE SAILING AND EVERYONE GOING', async () => {
    const s = server({
      'GET /areas/koh-sichang/boats/day': day([sailing({ at: '09:00', seatsLeft: 20 })]),
      'POST /boats/x-sichang/holds': held(),
    });
    restore = s.restore;
    const ui = await mountScreen(h(BoatSearch, { areaKey: 'koh-sichang', onBack: noop, onToast: noop }));

    await ui.press('Children +');
    await ui.press('Find sailings');
    await settle();
    await ui.press(/Take this sailing/);
    await settle();

    const asked = s.calls.find((c) => c.method === 'POST' && c.path.includes('/holds'));
    assert.ok(asked, 'pressing the sailing never asked for seats');
    assert.equal(asked.body.departTime, '09:00', 'the hold was for a different sailing');
    assert.equal(asked.body.departDate, '2026-12-26', 'the hold was for a different day');
    assert.equal(asked.body.seats, 2, 'the child was not counted as a seat');
    ui.unmount();
  });

  /*
    The button says how many seats it is asking for, because the number comes
    from a counter further up the page that the traveller may have forgotten.
  */
  test('the button says how many seats it will ask for', async () => {
    const { ui } = await search(day([sailing({ seatsLeft: 20 })]));
    assert.match(ui.text(), /Take this sailing · 1 seat/, 'the button hides what it will do');
    ui.unmount();
  });

  test("THE SERVER'S OWN SENTENCE IS WHAT THE TRAVELLER READS", async () => {
    const s = server({
      'GET /areas/koh-sichang/boats/day': day([sailing({ at: '09:00', seatsLeft: 20 })]),
      'POST /boats/x-sichang/holds': held(),
    });
    restore = s.restore;
    const ui = await mountScreen(h(BoatSearch, { areaKey: 'koh-sichang', onBack: noop, onToast: noop }));
    await ui.press('Find sailings');
    await settle();
    await ui.press(/Take this sailing/);
    await settle();

    assert.match(ui.text(), /Pay the boat at the pier/, "the server's words were replaced");
    assert.match(ui.text(), /You have asked for seats on this sailing/, 'the sailing does not show as asked for');
    ui.unmount();
  });

  /*
    A refusal that is not a failure. "You already hold seats on that sailing"
    comes back with `hold: null` and a sentence, and the sentence is the
    useful part - it must land on the page, not vanish into a toast.
  */
  test('A REFUSAL WITH A REASON IS SHOWN, AND THE SAILING IS NOT MARKED TAKEN', async () => {
    const s = server({
      'GET /areas/koh-sichang/boats/day': day([sailing({ at: '09:00', seatsLeft: 20 })]),
      'POST /boats/x-sichang/holds': held({
        hold: null,
        because: 'already-held',
        says: { en: 'You already hold seats on that sailing.', th: 'คุณถือที่นั่งของรอบนั้นอยู่แล้ว', zh: '您已持有该班次的座位。' },
      }),
    });
    restore = s.restore;
    const ui = await mountScreen(h(BoatSearch, { areaKey: 'koh-sichang', onBack: noop, onToast: noop }));
    await ui.press('Find sailings');
    await settle();
    await ui.press(/Take this sailing/);
    await settle();

    assert.match(ui.text(), /You already hold seats on that sailing/, 'the reason was swallowed');
    assert.doesNotMatch(
      ui.text(), /You have asked for seats on this sailing/,
      'a refused sailing was marked as taken',
    );
    ui.unmount();
  });

  /*
    A button that can only ever be refused is worse than no button: it reads
    as "try again" to somebody who should be looking at the next sailing.
  */
  test('A FULL SAILING OFFERS NO BUTTON AT ALL', async () => {
    const { ui } = await search(day([sailing({ at: '09:00', seatsLeft: 0 })]));
    assert.match(ui.text(), /Full/, 'a full sailing did not say so');
    assert.doesNotMatch(ui.text(), /Take this sailing/, 'a full sailing offered a button');
    ui.unmount();
  });

  test('a boat that has not counted its seats can still be asked', async () => {
    const { ui } = await search(day([sailing({ seatsLeft: null })]));
    assert.match(ui.text(), /Take this sailing/, 'an uncounted boat could not be asked at all');
    ui.unmount();
  });

  /*
    The counts on screen were read BEFORE these seats were taken. Leaving
    them shows a figure no longer true of any sailing on the page.
  */
  test('THE DAY IS READ AGAIN ONCE SEATS ARE ACTUALLY TAKEN', async () => {
    const s = server({
      'GET /areas/koh-sichang/boats/day': day([sailing({ at: '09:00', seatsLeft: 20 })]),
      'POST /boats/x-sichang/holds': held(),
    });
    restore = s.restore;
    const ui = await mountScreen(h(BoatSearch, { areaKey: 'koh-sichang', onBack: noop, onToast: noop }));
    await ui.press('Find sailings');
    await settle();
    const before = s.calls.filter((c) => c.path.includes('/boats/day')).length;

    await ui.press(/Take this sailing/);
    await settle();

    const after = s.calls.filter((c) => c.path.includes('/boats/day')).length;
    assert.equal(after, before + 1, 'the seat counts on screen were left stale after a hold');
    ui.unmount();
  });

  test('the screen says asking is not paying', async () => {
    const { ui } = await search(day([sailing({ seatsLeft: 20 })]));
    assert.match(ui.text(), /does not pay for them/, 'the screen let asking look like paying');
    assert.match(ui.text(), /ChivarGo never takes the money/, 'the screen did not say who takes the money');
    ui.unmount();
  });
});
