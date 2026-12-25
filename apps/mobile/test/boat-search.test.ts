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
    gone: (over.gone as number) ?? 0,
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

  test('searching alone commits the traveller to nothing', async () => {
    const { ui } = await search(day([sailing()]));
    assert.doesNotMatch(ui.text(), /Confirm these seats/, 'a search confirmed something by itself');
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
    await ui.press(/Take the \d\d:\d\d sailing/);
    await settle();
    await ui.press('Confirm these seats');
    await settle();

    const asked = s.calls.find((c) => c.method === 'POST' && c.path.includes('/holds'));
    assert.ok(asked, 'pressing the sailing never asked for seats');
    assert.equal(asked.body.departTime, '09:00', 'the hold was for a different sailing');
    assert.equal(asked.body.departDate, '2026-12-26', 'the hold was for a different day');
    assert.equal(asked.body.seats, 2, 'the child was not counted as a seat');
    ui.unmount();
  });

  /*
    The visible button is two words, because twelve of them stack down a day
    and a count repeated twelve times is noise next to the times. The count
    still has to reach somebody who cannot see the header that carries it, so
    it lives in the accessible name - which is also what names the sailing,
    so a screen reader never reads twelve identical buttons.
  */
  test("THE BUTTON'S ACCESSIBLE NAME SAYS WHICH SAILING, AND FOR HOW MANY", async () => {
    const { ui } = await search(day([sailing({ at: '09:00', seatsLeft: 20 })]));
    assert.ok(
      ui.find('Take the 09:00 sailing for 1 seat'),
      'the button does not name its sailing or its seats to a screen reader',
    );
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
    await ui.press(/Take the \d\d:\d\d sailing/);
    await settle();
    await ui.press('Confirm these seats');
    await settle();

    assert.match(ui.text(), /Pay the boat at the pier/, "the server's words were replaced");
    assert.match(ui.text(), /Seats asked for/, 'the sailing does not show as asked for');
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
    await ui.press(/Take the \d\d:\d\d sailing/);
    await settle();
    await ui.press('Confirm these seats');
    await settle();

    assert.match(ui.text(), /You already hold seats on that sailing/, 'the reason was swallowed');
    assert.doesNotMatch(
      ui.text(), /Seats asked for/,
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
    assert.doesNotMatch(ui.text(), /Take the \d\d:\d\d sailing/, 'a full sailing offered a button');
    ui.unmount();
  });

  test('a boat that has not counted its seats can still be asked', async () => {
    const { ui } = await search(day([sailing({ at: '09:00', seatsLeft: null })]));
    assert.ok(
      ui.find('Take the 09:00 sailing for 1 seat'),
      'an uncounted boat could not be asked at all',
    );
    ui.unmount();
  });

  /*
    The counts on screen were read BEFORE these seats were taken. Leaving
    them shows a figure no longer true of any sailing on the page.
  */
  test('THE DAY IS READ AGAIN ON THE WAY BACK FROM A HOLD', async () => {
    const s = server({
      'GET /areas/koh-sichang/boats/day': day([sailing({ at: '09:00', seatsLeft: 20 })]),
      'POST /boats/x-sichang/holds': held(),
    });
    restore = s.restore;
    const ui = await mountScreen(h(BoatSearch, { areaKey: 'koh-sichang', onBack: noop, onToast: noop }));
    await ui.press('Find sailings');
    await settle();
    const before = s.calls.filter((c) => c.path.includes('/boats/day')).length;

    await ui.press(/Take the \d\d:\d\d sailing/);
    await settle();
    await ui.press('Confirm these seats');
    await settle();
    await ui.press('Back to the sailings');
    await settle();

    const after = s.calls.filter((c) => c.path.includes('/boats/day')).length;
    assert.equal(after, before + 1, 'the seat counts on screen were left stale after a hold');
    ui.unmount();
  });

  /*
    This has to be said where the traveller is about to commit, which is the
    confirm step now, not the list they were browsing.
  */
  test('THE STEP THAT TAKES THE COMMITMENT SAYS IT IS NOT A PAYMENT', async () => {
    const { ui } = await search(day([sailing({ at: '09:00', seatsLeft: 20 })]));
    await ui.press(/Take the \d\d:\d\d sailing/);
    await settle();
    assert.match(ui.text(), /does not pay for them/, 'the screen let confirming look like paying');
    assert.match(ui.text(), /ChivarGo never takes the money/, 'the screen did not say who takes the money');
    ui.unmount();
  });

  /*
    The number the traveller is agreeing to. It was never on screen before:
    the fare was per-adult, and nobody multiplied it by the party.
  */
  test('THE CONFIRM STEP SHOWS WHAT THE WHOLE PARTY COMES TO', async () => {
    const s = server({ 'GET /areas/koh-sichang/boats/day': day([sailing({ at: '09:00', seatsLeft: 20 })]) });
    restore = s.restore;
    const ui = await mountScreen(h(BoatSearch, { areaKey: 'koh-sichang', onBack: noop, onToast: noop }));
    await ui.press('Adults +');
    await ui.press('Find sailings');
    await settle();
    await ui.press(/Take the \d\d:\d\d sailing/);
    await settle();

    assert.match(ui.text(), /฿120/, 'two adults at ฿60 did not total ฿120');
    ui.unmount();
  });

  /*
    A child nobody priced makes the sum unknowable. Adding the adult fare for
    them, or quietly leaving them out, both put a number on screen the
    traveller could be asked to pay against.
  */
  test('A PARTY WITH AN UNPRICED CHILD IS GIVEN NO TOTAL AT ALL', async () => {
    const s = server({ 'GET /areas/koh-sichang/boats/day': day([sailing({ at: '09:00', seatsLeft: 20 })]) });
    restore = s.restore;
    const ui = await mountScreen(h(BoatSearch, { areaKey: 'koh-sichang', onBack: noop, onToast: noop }));
    await ui.press('Children +');
    await ui.press('Find sailings');
    await settle();
    await ui.press(/Take the \d\d:\d\d sailing/);
    await settle();

    assert.doesNotMatch(ui.text(), /฿60\b/, 'an unpriced child was totalled anyway');
    assert.doesNotMatch(ui.text(), /฿120/, 'an unpriced child was charged as an adult');
    assert.match(ui.text(), /No child fare has been stated/, 'the screen did not say why there is no total');
    ui.unmount();
  });
});

/**
 * Reading a day without reading the same sentence twelve times.
 *
 * Asked for on 25 December: "ขอ UI การจองเรือให้ใช้งานง่ายกว่านี้". The day
 * that prompted it drew twelve sailings, and every one of them repeated the
 * crossing time, the fare and the seat policy - so the page was five-sixths
 * identical text, and the departure times, the only thing that differed,
 * were the hardest thing on it to find.
 */
describe('reading a day of sailings', () => {
  test('WHAT IS TRUE OF THE WHOLE CROSSING IS SAID ONCE, NOT PER SAILING', async () => {
    const { ui } = await search(day([
      sailing({ at: '07:00', minutes: 45 }),
      sailing({ at: '08:00', minutes: 45 }),
      sailing({ at: '09:00', minutes: 45 }),
    ]));
    const text = ui.text();
    assert.match(text, /45 minutes/, 'the crossing time is not stated at all');
    assert.equal(
      (text.match(/45 minutes/g) ?? []).length, 1,
      'the crossing time is repeated under every sailing',
    );
    assert.equal(
      (text.match(/฿60 per adult/g) ?? []).length, 1,
      'the fare is repeated under every sailing',
    );
    ui.unmount();
  });

  /*
    One figure over a list that disagrees would be a lie told for tidiness,
    so a crossing whose sailings differ keeps them apart.
  */
  test('A CROSSING WHOSE SAILINGS DISAGREE IS NOT GIVEN ONE DURATION', async () => {
    const { ui } = await search(day([
      sailing({ at: '07:00', minutes: 45 }),
      sailing({ at: '08:00', minutes: 20 }),
    ]));
    assert.doesNotMatch(ui.text(), /45 minutes/, 'one sailing\'s time was told of the whole crossing');
    ui.unmount();
  });

  test('the times themselves are still each their own row', async () => {
    const { ui } = await search(day([
      sailing({ at: '07:00', arrives: '07:45', minutes: 45 }),
      sailing({ at: '08:00', arrives: '08:45', minutes: 45 }),
    ]));
    assert.match(ui.text(), /07:00 → 07:45/, 'a departure lost its own line');
    assert.match(ui.text(), /08:00 → 08:45/, 'a departure lost its own line');
    ui.unmount();
  });
});

/**
 * The two empty days.
 *
 * Found live at 20:27 island time: every ferry had sailed, and the screen
 * said nobody had stated a sailing - which reads as "there is no ferry to Ko
 * Sichang". They are different facts and they send the traveller to
 * different places.
 */
describe('a day with nothing left on it', () => {
  test('A DAY WHOSE BOATS HAVE GONE SAYS SO, AND DOES NOT CLAIM NOBODY STATED ONE', async () => {
    const { ui } = await search(day([], { gone: 12 }));
    assert.match(ui.text(), /boats have all left/, 'a finished day did not say the boats had gone');
    assert.match(ui.text(), /12 sailings/, 'the day did not say how many had run');
    assert.doesNotMatch(
      ui.text(), /No operator has stated a sailing/,
      'a finished day was reported as an unstated one',
    );
    ui.unmount();
  });

  test('a day nobody has stated still says exactly that', async () => {
    const { ui } = await search(day([], { gone: 0 }));
    assert.match(ui.text(), /No operator has stated a sailing/, 'an unstated day lost its sentence');
    assert.doesNotMatch(ui.text(), /boats have all left/, 'an unstated day claimed boats had run');
    ui.unmount();
  });

  test('THE WAY OUT OF A FINISHED DAY IS THE NEXT DAY, AND IT ASKS FOR IT', async () => {
    const s = server({ 'GET /areas/koh-sichang/boats/day': day([], { gone: 12 }) });
    restore = s.restore;
    const ui = await mountScreen(h(BoatSearch, { areaKey: 'koh-sichang', onBack: noop, onToast: noop }));
    await ui.press('Find sailings');
    await settle();

    await ui.press('Look at tomorrow');
    await settle();

    const asked = s.calls.filter((c) => c.path.includes('/boats/day'));
    assert.ok(
      asked.some((c) => c.path.includes('date=2026-12-27')),
      `the next day was never asked for; asked ${asked.map((c) => c.path).join(', ')}`,
    );
    ui.unmount();
  });

  test('a day that still has boats is not offered tomorrow instead', async () => {
    const { ui } = await search(day([sailing({ seatsLeft: 20 })], { gone: 4 }));
    assert.doesNotMatch(ui.text(), /Look at tomorrow/, 'a day with boats left pushed the traveller on');
    ui.unmount();
  });
});
