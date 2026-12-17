import { strict as assert } from 'node:assert';
import { test, describe, afterEach, mock } from 'node:test';
import { createElement as h } from 'react';

import { AskScreen, dayChoices } from '../src/screens/AskScreen.tsx';
import { parseDeepLink } from '../src/notifications/push.ts';
import { mountScreen, offline, refuses, server } from './interact.ts';
import { islandDateKey } from '@chivago/core';
import { dayLabel } from '../src/screens/ask/days.ts';

/**
 * Asking an operator a question. docs/61, stage three.
 *
 * What is worth holding here is what the screen refuses to say or invent: it
 * never calls a question a booking, never shows a price nobody stated or a
 * response time built from one reply, never pads an empty list with examples,
 * and never sends a question the server would refuse.
 */

const noop = () => {};

const boat = (over: Record<string, unknown> = {}) => ({
  id: 'l1', operatorId: 'op', operatorName: 'Thong Krut Boat Co-op', kind: 'tour',
  title: { en: 'Longtail to Koh Taen', th: 'เรือหางยาวไปเกาะแตน' }, whereLabel: 'Thong Krut pier',
  fromTHB: null, licenceNo: '31/01234', active: true, responseHours: null,
  photoUrl: null, durationMinutes: null, departsAt: null, includes: null, maxParty: null, ...over,
});

const hotel = (over: Record<string, unknown> = {}) => ({
  id:'s1',name:'Novotel Koh Si Chang',category:'ที่พัก',areaKey:'koh-sichang',
  description:'Seafront island resort',address:'333 Tha Thewawong, Koh Si Chang',lat:13.175,lng:100.807,
  phone:'',email:'',openingHours:'00:00-23:59',amenities:['Wi-Fi','สระว่ายน้ำ'],active:true,
  rating:null,reviewCount:0,coverUrl:null,guideProfilePhotoUrl:null,owner:false,
  createdAt:'2026-01-01T00:00:00.000Z',updatedAt:'2026-01-01T00:00:00.000Z',serviceType:'business',
  guideLanguages:[],guideSkills:[],guideTourStyles:[],guideLineId:'',guideStatus:'not_required',
  hasGuideDocument:false,accommodationCatalog:true,...over,
});

const asked = (over: Record<string, unknown> = {}) => ({
  id: 'i1', listingId: 'l1', userId: 'u1', forDate: '2026-10-04', partySize: 2,
  message: 'Two of us?', state: 'sent', now: 'sent', sentAt: '2026-10-01T02:00:00.000Z',
  answeredAt: null, answer: null, quoteTHB: null,
  listing: { title: boat().title, operatorName: 'Thong Krut Boat Co-op', kind: 'tour', whereLabel: 'Thong Krut pier' },
  ...over,
});

/** What the operator recorded, as the API sends it beside the inquiry. */
const recorded = (over: Record<string, unknown> = {}) => ({
  inquiryId: 'i1', agreedTHB: 2200, recordedBy: 'op', recordedAt: '2026-10-05T04:00:00.000Z',
  guestConfirmedAt: null, cancelledAt: null, cancelledBy: null, ...over,
});

/** An answered inquiry with a stay written down against it. */
const stayed = (booking: Record<string, unknown> = {}, over: Record<string, unknown> = {}) => asked({
  state: 'answered',
  now: booking.cancelledAt ? 'cancelled' : 'booked',
  answer: 'Yes, the garden room is free. 1,200 a night.',
  quoteTHB: 2400,
  booking: recorded(booking),
  ...over,
});

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; });

/** Every image address on screen. */
const photos = (ui: Awaited<ReturnType<typeof mountScreen>>) => ui.root
  .findAll((n) => typeof n.props?.source === 'object' && typeof n.props.source?.uri === 'string')
  .map((n) => String(n.props.source.uri));

describe('what the screen says before anything is asked', () => {
  test('IT OPENS WITH THE SENTENCE THAT SAYS THIS IS NOT A BOOKING', async () => {
    const s = server({ '/listings': [boat()], '/inquiries': [] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /This is a question, not a booking/);
  });

  test('WITH NO OPERATORS IT SAYS SO, AND INVENTS NONE', async () => {
    // No operator is seeded: the businesses on Samui are real, and a listing
    // is a claim made in their name.
    const s = server({ '/listings': [], '/inquiries': [] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /No operator has listed here yet/);
  });

  test('AN UNSTATED PRICE READS AS UNSTATED, NEVER AS FREE', async () => {
    const s = server({ '/listings': [boat()], '/inquiries': [] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /No price stated/);
    assert.doesNotMatch(ui.text(), /0 THB|฿0/);
  });

  test('a stated price is the operator’s, and says so', async () => {
    const s = server({ '/listings': [boat({ fromTHB: 1500 })], '/inquiries': [] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /From 1,500 THB, as the operator states/);
  });

  test('A TOUR’S LICENCE IS SHOWN AS STATED, NOT VERIFIED', async () => {
    const s = server({ '/listings': [boat()], '/inquiries': [] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /31\/01234/);
    assert.match(ui.text(), /ChivarGo has not verified it/);
  });

  test('NO RESPONSE TIME UNTIL THERE IS ENOUGH TO SAY ONE', async () => {
    const s = server({ '/listings': [boat()], '/inquiries': [] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.doesNotMatch(ui.text(), /Usually answers/);
  });

  test('with enough answers, the operator’s usual response time is shown', async () => {
    const s = server({ '/listings': [boat({ responseHours: 2 })], '/inquiries': [] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /Usually answers within 2 hours/);
  });
});

/*
  WHAT A LISTING LEADS WITH (UX review item 4). A boat trip was a compass icon
  on grey: nothing to read before the price. The card now leads with the
  operator's own photograph and the facts they stated - and with neither, it
  shows the kind and nothing invented.
*/
describe('what a listing card leads with', () => {
  test('A LISTING WITH A PHOTOGRAPH LEADS WITH IT, FETCHED FROM THE API', async () => {
    const s = server({ '/listings': [boat({ photoUrl: '/listing-media/abc.jpg' })], '/inquiries': [] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.deepEqual(photos(ui).filter((u) => u.includes('listing-media')).length, 1);
    assert.match(photos(ui).find((u) => u.includes('listing-media'))!, /^https?:\/\/[^/]+\/listing-media\/abc\.jpg$/);
  });

  test('WITHOUT ONE IT SHOWS ITS KIND, NEVER SOMEBODY ELSE’S VIEW', async () => {
    const s = server({ '/listings': [boat()], '/inquiries': [] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.deepEqual(photos(ui), []);
    assert.match(ui.text(), /Tour/);
  });

  test('THE FACTS SHOWN ARE THE ONES THE OPERATOR STATED, AND NO MORE', async () => {
    const stated = boat({
      durationMinutes: 240, departsAt: '08:00',
      includes: { en: 'Snorkel gear', th: 'อุปกรณ์ดำน้ำตื้น' }, maxParty: 8,
    });
    const s = server({ '/listings': [stated], '/inquiries': [] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    for (const fact of ['4 hr', 'Departs 08:00', 'Snorkel gear', 'Up to 8 people']) {
      assert.ok(ui.text().includes(fact), fact);
    }
    s.restore();
    const bare = server({ '/listings': [boat({ maxParty: 2 })], '/inquiries': [] }); restore = bare.restore;
    const ui2 = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui2.text(), /Up to 2 people/);
    assert.doesNotMatch(ui2.text(), /Departs|\bhr\b|\bmin\b/, 'a fact nobody stated is not shown');
  });

  test('A SCREEN READER HEARS THE WHOLE CARD: FACTS, PRICE, LICENCE, AND THAT IT IS NOT A BOOKING', async () => {
    // A labelled button stands in for its children, so whatever the label
    // leaves out, a VoiceOver user never hears.
    const s = server({ '/listings': [boat({ durationMinutes: 90, departsAt: '16:30' })], '/inquiries': [] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    const card = ui.labels().find((l) => l.includes('Longtail to Koh Taen'));
    assert.ok(card, 'the card has a label');
    for (const said of ['Thong Krut pier', '1 hr 30 min', 'Departs 16:30', 'No price stated', '31/01234', 'A question, not a booking']) {
      assert.ok(card.includes(said), `the label leaves out ${said}`);
    }
    assert.doesNotMatch(card, /\.\./, 'no sentence is closed twice');
  });

  test('the card still opens the question form', async () => {
    const s = server({ '/listings': [boat({ photoUrl: '/listing-media/abc.jpg', maxParty: 8 })], '/inquiries': [] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    await ui.pressText('Longtail to Koh Taen');
    assert.match(ui.text(), /Send question/);
  });
});

describe('accommodation directory', () => {
  test('the stays door lists every real accommodation returned by the business directory', async () => {
    const s=server({
      '/shops':[hotel(),hotel({id:'s2',name:'Paree Hut Resort',accommodationCatalog:false})],
      '/listings':[], '/inquiries':[],
    }); restore=s.restore;
    const ui=await mountScreen(h(AskScreen,{onBack:noop,onToast:noop}));
    assert.match(ui.text(),/2 accommodations found/);
    assert.match(ui.text(),/Novotel Koh Si Chang/);
    assert.match(ui.text(),/Paree Hut Resort/);
    assert.match(ui.text(),/View rooms and rates/);
    assert.match(ui.text(),/View details and ask for rates/);
  });

  test('date search checks the real room catalogue and marks availability without leaving the page', async () => {
    const detail={
      listingId:null,shopId:'s1',catalogStatus:'published',bookingOpen:true,propertyId:'p1',operatorName:'Novotel',
      nameTh:'โนโวเทล เกาะสีชัง',nameEn:'Novotel Koh Si Chang',propertyType:'hotel',
      descriptionTh:'ที่พักริมทะเล',descriptionEn:'Seafront stay',address:'Koh Si Chang',
      lat:13.17,lng:100.8,checkInFrom:'14:00',checkInUntil:'23:00',checkOutUntil:'12:00',
      staffLanguages:['ไทย'],amenities:['wifi'],photos:[],policies:null,
      stay:{checkIn:'2026-12-05',checkOut:'2026-12-06',nights:1},
      rooms:[{id:'r1',name:'Sea View',totalRooms:2,roomCountVerified:true,minRateTHB:2500,maxRateTHB:null,
        maxAdults:2,maxChildren:0,freeChildren:0,extraBedAllowed:false,maxExtraBeds:0,babyCotAllowed:false,
        sizeSqm:32,bathrooms:1,bedType:'King',bedCount:1,viewName:'Sea',balcony:true,livingRoom:false,kitchen:false,
        amenities:['wifi'],photos:[],rates:[{id:'rate-1',name:'Room only',breakfastIncluded:false,includedGuests:2,
          cancellationPolicy:'Flexible',paymentPolicy:'Pay at property',fromTHB:2500,nightlyPriceTHB:2500,totalPriceTHB:2500,
          availableRooms:2,available:true,unavailableReason:null}]}],
    };
    const s=server({
      '/shops':[hotel()],'/listings':[],'/inquiries':[],
      '/shops/s1/accommodation':detail,
    }); restore=s.restore;
    const ui=await mountScreen(h(AskScreen,{onBack:noop,onToast:noop}));
    assert.match(ui.text(),/View rates/);
    await ui.pressText('View rates');
    assert.ok(s.calls.some((call)=>call.path.startsWith('/shops/s1/accommodation?checkIn=')));
    assert.match(ui.text(),/Available for selected dates/);
  });
});

describe('published accommodation detail', () => {
  test('a stay opens its real property graph and lists each room type', async () => {
    const stay = boat({ kind: 'stay', title: { en: 'Sichang Seaview', th: 'สีชังซีวิว' } });
    const detail = {
      listingId:'l1',bookingOpen:true,propertyId:'p1',operatorName:'Sichang Stay',nameTh:'สีชังซีวิว',nameEn:'Sichang Seaview',
      propertyType:'resort',descriptionTh:'ที่พักริมทะเล',descriptionEn:'A seaside stay.',address:'1 Seaside Road, Chonburi',
      lat:13.15,lng:100.8,checkInFrom:'14:00',checkInUntil:'23:00',checkOutUntil:'12:00',staffLanguages:['ไทย','English'],
      amenities:['wifi','pool'],photos:[],policies:null,stay:{checkIn:'2026-12-10',checkOut:'2026-12-11',nights:1},
      rooms:[{
        id:'r1',name:'Deluxe Sea View',totalRooms:8,minRateTHB:1500,maxRateTHB:3500,maxAdults:2,maxChildren:1,
        freeChildren:1,extraBedAllowed:true,maxExtraBeds:1,babyCotAllowed:false,sizeSqm:32,bathrooms:1,bedType:'King',bedCount:1,
        viewName:'Sea',balcony:true,livingRoom:false,kitchen:false,amenities:['wifi','air_conditioning'],photos:[],
        rates:[{id:'rp1',name:'Breakfast included',breakfastIncluded:true,includedGuests:2,cancellationPolicy:'Free cancellation.',paymentPolicy:'Pay at property.',fromTHB:1800,nightlyPriceTHB:1800,totalPriceTHB:1800,availableRooms:5,available:true,unavailableReason:null}],
      }],
    };
    const s = server({ '/listings':[stay],'/inquiries':[],'/listings/l1/accommodation':detail }); restore=s.restore;
    const ui=await mountScreen(h(AskScreen,{onBack:noop,onToast:noop}));
    await ui.pressText('Sichang Seaview');
    assert.match(ui.text(),/Deluxe Sea View/);
    assert.match(ui.text(),/Breakfast included/);
    assert.match(ui.text(),/1,800/);
    assert.match(ui.text(),/Information supplied by the accommodation/);
    assert.match(ui.text(),/Booking a room holds it and writes a real reservation\. Asking only sends a question to the operator\./);
    assert.ok(s.calls.some((call)=>call.path.startsWith('/listings/l1/accommodation?checkIn=')));
    assert.match(ui.text(),/Book this room/);
  });

  /*
    A ROOM WITH A PRICE AND NOTHING BEHIND IT.

    `min_rate_thb` is a figure the operator types while describing a room.
    It is not a rate: without a rate plan and dated nights there is nothing
    to sell at any price. The card used to show that number in the same
    orange a real rate uses, under "select dates or contact the operator",
    which reads as an invitation to book. This pins the sentence that
    replaced it, and that no Book button appears beside it.
  */
  test('a starting price is not a Book button, and the screen says why', async () => {
    const stay = boat({ kind: 'stay', title: { en: 'Sichang Seaview', th: 'สีชังซีวิว' } });
    const detail = {
      listingId:'l1',bookingOpen:true,propertyId:'p1',operatorName:'Sichang Stay',nameTh:'สีชังซีวิว',nameEn:'Sichang Seaview',
      propertyType:'resort',descriptionTh:'ที่พักริมทะเล',descriptionEn:'A seaside stay.',address:'1 Seaside Road, Chonburi',
      lat:13.15,lng:100.8,checkInFrom:'14:00',checkInUntil:'23:00',checkOutUntil:'12:00',staffLanguages:['ไทย'],
      amenities:['wifi'],photos:[],policies:null,stay:{checkIn:'2026-12-10',checkOut:'2026-12-11',nights:1},
      rooms:[{
        id:'r9',name:'เทส',totalRooms:100,minRateTHB:499,maxRateTHB:2000,maxAdults:2,maxChildren:0,
        freeChildren:0,extraBedAllowed:false,maxExtraBeds:0,babyCotAllowed:false,sizeSqm:32,bathrooms:1,
        bedType:'Standard',bedCount:4,viewName:'',balcony:true,livingRoom:false,kitchen:false,
        amenities:['wifi'],photos:[],rates:[],
      }],
    };
    const s = server({ '/listings':[stay],'/inquiries':[],'/listings/l1/accommodation':detail }); restore=s.restore;
    const ui=await mountScreen(h(AskScreen,{onBack:noop,onToast:noop}));
    await ui.pressText('Sichang Seaview');
    assert.match(ui.text(),/499/,'the operator figure is still worth showing');
    assert.match(ui.text(),/Not bookable in the app yet\. The accommodation has not opened a rate and nights for this room\./);
    assert.match(ui.text(),/A reference figure the accommodation saved, not a rate you can book at\./);
    assert.ok(!/Book this room/.test(ui.text()),'nothing here can be booked, so nothing offers to');
  });
});

describe('asking', () => {
  test('AN EMPTY QUESTION IS NOT SENT, AND SAYS WHY BESIDE THE FIELD', async () => {
    const s = server({ '/listings': [boat()], '/inquiries': [] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    await ui.pressText('Longtail to Koh Taen');
    await ui.pressText('Send question');
    assert.match(ui.text(), /Write a question for the operator/);
    assert.equal(s.calls.filter((c) => c.method === 'POST').length, 0, 'an incomplete question was sent');
  });

  test('A COMPLETE QUESTION IS SENT WITH THE DAY AND PARTY THE FORM SHOWED', async () => {
    const toasts: string[] = [];
    const s = server({
      '/listings': [boat()], '/inquiries': [],
      'POST /listings/l1/inquiries': asked(),
    }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: (m: string) => toasts.push(m) }));
    await ui.pressText('Longtail to Koh Taen');
    await ui.type('Two of us, morning if possible?');
    await ui.pressText('Send question');

    const sent = s.calls.find((c) => c.method === 'POST' && c.path === '/listings/l1/inquiries');
    assert.ok(sent, 'nothing was posted');
    assert.equal(sent!.body.partySize, 2);
    assert.equal(sent!.body.message, 'Two of us, morning if possible?');
    // Tomorrow by default, in island time - not today, which may be half over.
    assert.equal(sent!.body.forDate, dayChoices()[1]);
    assert.deepEqual(toasts, ['Sent — nothing is reserved']);
  });

  test('the party size moves within its bounds', async () => {
    const s = server({ '/listings': [boat()], '/inquiries': [], 'POST /listings/l1/inquiries': asked() }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    await ui.pressText('Longtail to Koh Taen');
    await ui.press('More people');
    await ui.press('More people');
    await ui.press('Fewer people');
    await ui.type('Three of us?');
    await ui.pressText('Send question');
    const sent = s.calls.find((c) => c.method === 'POST');
    assert.equal(sent!.body.partySize, 3);
  });

  test('A SEND THE SERVER REFUSES SAFELY INSIDE THE SHEET, NOT IN A TOAST BEHIND IT', async () => {
    // The toast draws beneath the sheet's Modal: a refusal sent there was a
    // button that did nothing. A phone whose clock is a day off is the case
    // that reaches here, since the form runs the server's own checks.
    const toasts: string[] = [];
    const s = server({
      '/listings': [boat()], '/inquiries': [],
      'POST /listings/l1/inquiries': refuses('INVALID_INQUIRY', 'The inquiry is not complete. That day has already passed.'),
    }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: (m: string) => toasts.push(m) }));
    await ui.pressText('Longtail to Koh Taen');
    await ui.type('Two of us?');
    await ui.pressText('Send question');
    assert.match(ui.text(), /Check your enquiry and try again\./);
    assert.doesNotMatch(ui.text(), /That day has already passed/, 'the raw server message reached the sheet');
    assert.match(ui.text(), /Send question/, 'the sheet closed on a refusal');
    assert.deepEqual(toasts, []);
  });

  test('OFFLINE ON THE PIER, THE SHEET SAYS SO AND KEEPS THE QUESTION', async () => {
    const s = server({ '/listings': [boat()], '/inquiries': [], 'POST /listings/l1/inquiries': offline() }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    await ui.pressText('Longtail to Koh Taen');
    await ui.type('Is the sea calm enough tomorrow?');
    await ui.pressText('Send question');
    assert.match(ui.text(), /You appear to be offline/);
    assert.match(ui.text(), /Is the sea calm enough tomorrow\?/, 'the typed question was lost');
  });
});

/*
  UX review item 6: the sheet said nothing of what follows a tap on "Send".
  It now says the three steps, until when the operator can answer - the
  real deadline, which for a near day is that day's end and not three days -
  and where the answer will be.
*/
describe('what happens after a question is sent', () => {
  // Friday 4 December 2026, 19:29 on the island. Frozen, so every deadline
  // below is exact to the minute and none can slip past a midnight.
  const NOW = new Date('2026-12-04T12:29:00.000Z');
  afterEach(() => mock.timers.reset());

  const open = async (listing = boat()) => {
    mock.timers.enable({ apis: ['Date'], now: NOW });
    const s = server({ '/listings': [listing], '/inquiries': [] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    await ui.pressText('Longtail to Koh Taen');
    return ui;
  };

  test('THE SHEET SAYS THE THREE STEPS, IN ORDER, AND IN WORDS WHICH ONE THIS IS', async () => {
    const ui = await open();
    assert.match(ui.text(), /1 You ask You are here 2 The operator answers 3 If you go, you confirm it happened/);
    const list = ui.root.findAll((n) => n.props.role === 'list' && n.props.accessibilityLabel === 'What happens next');
    assert.ok(list.length > 0, 'a screen reader meets the steps as a list');
    assert.equal(ui.root.findAll((n) => n.props.role === 'listitem' && typeof n.type === 'string').length, 3);
  });

  test('A QUESTION ABOUT TOMORROW IS ANSWERED BY THE END OF TOMORROW, NOT IN THREE DAYS', async () => {
    const ui = await open();
    assert.ok(ui.text().includes('Thong Krut Boat Co-op has until Sat 5 Dec, 23:59 to answer.'), ui.text());
  });

  test('A DAY FURTHER OFF IS ANSWERED WITHIN THE THREE-DAY WINDOW, TO THE MINUTE', async () => {
    const ui = await open();
    await ui.press(dayLabel('2026-12-10', true));
    assert.ok(ui.text().includes('Thong Krut Boat Co-op has until Mon 7 Dec, 19:29 to answer.'), ui.text());
  });

  test('IT SAYS WHERE THE ANSWER WILL BE, AND WHAT BECOMES OF A QUESTION NOBODY ANSWERS', async () => {
    const ui = await open();
    assert.match(ui.text(), /If they have not answered by then, the question closes\./);
    assert.match(ui.text(), /Their answer will appear here, under Your questions\./);
  });

  test('THE SHEET CARRIES THE CARD’S PHOTOGRAPH, PRICE AND LENGTH', async () => {
    const ui = await open(boat({ photoUrl: '/listing-media/abc.jpg', fromTHB: 900, durationMinutes: 240 }));
    assert.equal(photos(ui).filter((u) => u.includes('listing-media')).length, 2, 'the card and the sheet');
    assert.ok(ui.text().includes('From 900 THB, as the operator states · 4 hr'));
  });

  test('A QUESTION ALREADY SENT SAYS UNTIL WHEN IT CAN BE ANSWERED, AND AN ANSWERED ONE DOES NOT', async () => {
    const s = server({ '/listings': [boat()], '/inquiries': [asked()] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    // Sent 09:00 on Thursday 1 October about Sunday the 4th: the window
    // shuts first, at 09:00 on the Sunday, island time.
    assert.ok(ui.text().includes('Thong Krut Boat Co-op has until Sun 4 Oct, 09:00 to answer.'), ui.text());
    s.restore();
    const later = server({
      '/listings': [boat()],
      '/inquiries': [asked({ state: 'answered', now: 'answered', answer: 'Yes, two seats.', answeredAt: '2026-10-01T05:00:00.000Z' })],
    }); restore = later.restore;
    const ui2 = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.doesNotMatch(ui2.text(), /has until/);
  });
});

describe('your questions', () => {
  test('AN ANSWER IS THE OPERATOR’S, WITH THEIR QUOTE, AND BOOKS NOTHING', async () => {
    const s = server({
      '/listings': [boat()],
      '/inquiries': [asked({ state: 'answered', now: 'answered', answer: 'Yes, 8am from the pier.', quoteTHB: 2400 })],
    }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    const said = ui.text();
    assert.match(said, /Yes, 8am from the pier\./);
    assert.match(said, /Thong Krut Boat Co-op answered and quotes 2,400 THB/);
    assert.match(said, /Nothing is booked until you agree it with them directly/);
  });

  test('a question says how many people it was for, in words', async () => {
    const s = server({ '/listings': [boat()], '/inquiries': [asked(), asked({ id: 'i2', partySize: 1 })] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /· 2 people/);
    assert.match(ui.text(), /· 1 person/);
  });

  test('a question still open can be withdrawn', async () => {
    const s = server({
      '/listings': [boat()], '/inquiries': [asked()],
      'POST /inquiries/i1/withdraw': asked({ state: 'withdrawn', now: 'withdrawn' }),
    }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /Sent — nothing is reserved/);
    await ui.pressText('Withdraw');
    assert.ok(s.calls.some((c) => c.method === 'POST' && c.path === '/inquiries/i1/withdraw'));
  });

  test('a decline shows the operator’s reason', async () => {
    const s = server({
      '/listings': [boat()],
      '/inquiries': [asked({ state: 'declined', now: 'declined', answer: 'Fully booked that day' })],
    }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /Their reason: Fully booked that day/);
  });

  test('AN EXPIRED QUESTION SAYS IT WENT UNANSWERED, AND OFFERS NOTHING TO DO', async () => {
    const s = server({ '/listings': [boat()], '/inquiries': [asked({ now: 'expired' })] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /No answer in time/);
    assert.doesNotMatch(ui.text(), /Withdraw/);
  });

  test('NOTHING ON THE SCREEN, IN ANY STATE, SAYS CONFIRMED OR BOOKED', async () => {
    const all = ['sent', 'answered', 'declined', 'withdrawn', 'expired'].map((now, n) =>
      asked({ id: `i${n}`, now, state: now === 'expired' ? 'sent' : now, answer: now === 'answered' ? 'ok' : null }));
    const s = server({ '/listings': [boat()], '/inquiries': all }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    const said = ui.text();
    assert.doesNotMatch(said, /\bconfirmed\b/i);
    // "booked" appears only inside "Nothing is booked until...", which is the refusal.
    assert.doesNotMatch(said.replace(/Nothing is booked until/g, ''), /\bbooked\b/i);
  });
});

/*
  AFTER THE STAY, on the traveller's own card.

  This is the single answer a commission is computed from: ChivarGo holds none
  of the money, so without it an operator could say nobody came and decide
  their own bill. What is worth holding here is that the traveller is told
  what their answer is FOR and that it cannot be undone BEFORE they tap, and
  that nothing offers a way round a rule the server holds.
*/
describe('a stay the operator recorded', () => {
  test('IT SHOWS THE FIGURE, ASKS WHETHER IT HAPPENED, AND SAYS WHAT THE ANSWER IS FOR', async () => {
    const s = server({ '/listings': [boat()], '/inquiries': [stayed()] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    const said = ui.text();
    assert.match(said, /recorded 2,200 THB for this stay/);
    assert.match(said, /Did this happen\?/);
    // Said before the tap, where it is still a choice.
    assert.match(said, /what ChivarGo charges the operator on/);
    assert.match(said, /cannot be changed afterwards/);
    assert.match(said, /No money moves through the app/);
  });

  test('the reply stays on the card, but the "nothing is booked" note does not', async () => {
    // That note says nothing is booked until the two of them agree directly
    // and that ChivarGo takes no payment for it: true of an answer, stale
    // once a stay is written down, and a flat contradiction of the sentence
    // that says what the confirmation is charged on.
    const s = server({ '/listings': [boat()], '/inquiries': [stayed()] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /the garden room is free/);
    assert.doesNotMatch(ui.text(), /Nothing is booked until/);
    // And the quote they were offered is still there to compare against.
    assert.match(ui.text(), /2,400|Agreed and stayed/);
  });

  test('"YES, IT HAPPENED" IS THE CALL A FEE HANGS ON', async () => {
    const s = server({
      '/listings': [boat()], '/inquiries': [stayed()],
      'POST /inquiries/i1/booking/confirm': stayed({ guestConfirmedAt: '2026-10-06T04:00:00.000Z' }),
    }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    await ui.pressText('Yes, it happened');
    assert.ok(s.calls.some((c) => c.method === 'POST' && c.path === '/inquiries/i1/booking/confirm'));
  });

  test('"NO, IT DID NOT" CANCELS IT, AND NEVER CONFIRMS BY MISTAKE', async () => {
    const s = server({
      '/listings': [boat()], '/inquiries': [stayed()],
      'POST /inquiries/i1/booking/cancel': stayed({ cancelledAt: '2026-10-06T04:00:00.000Z', cancelledBy: 'traveller' }),
    }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    await ui.pressText('No, it did not');
    assert.ok(s.calls.some((c) => c.method === 'POST' && c.path === '/inquiries/i1/booking/cancel'));
    assert.ok(
      !s.calls.some((c) => c.path === '/inquiries/i1/booking/confirm'),
      'saying it did not happen confirmed the stay',
    );
  });

  test('ONCE CONFIRMED, NEITHER ANSWER IS OFFERED AGAIN', async () => {
    // Set once, by the server and by a CHECK on the table. A button that
    // always fails, on the field a fee hangs on, reads as a way out.
    const s = server({
      '/listings': [boat()],
      '/inquiries': [stayed({ guestConfirmedAt: '2026-10-06T04:00:00.000Z' })],
    }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /You confirmed this happened/);
    assert.doesNotMatch(ui.text(), /Did this happen\?/);
    assert.doesNotMatch(ui.text(), /Yes, it happened/);
    assert.doesNotMatch(ui.text(), /No, it did not/);
  });

  test('a cancelled stay says which side cancelled it, and offers nothing', async () => {
    const mine = stayed({ cancelledAt: '2026-10-06T04:00:00.000Z', cancelledBy: 'traveller' });
    const theirs = stayed(
      { cancelledAt: '2026-10-06T04:00:00.000Z', cancelledBy: 'operator' },
      { id: 'i2' },
    );
    const s = server({ '/listings': [boat()], '/inquiries': [mine, theirs] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.match(ui.text(), /You said this did not happen/);
    assert.match(ui.text(), /The operator cancelled this/);
    assert.doesNotMatch(ui.text(), /Did this happen\?/);
    // No figure is dangled beside a stay that is not happening.
    assert.doesNotMatch(ui.text(), /recorded 2,200 THB/);
  });

  test('A REFUSED ANSWER IS SAID, AND THE CARD IS READ AGAIN SO IT SAYS WHICH', async () => {
    /*
      THE ONE REFUSAL A TRAVELLER CAN ACTUALLY REACH. Both calls are
      idempotent, so answering twice is not an error; what is left is a race -
      the operator cancelled while this card sat on screen.

      The toast is the registry's generic sentence by design: UI never renders
      the server's own words (`api-errors.ts`), so it cannot say which race
      happened. "Check your enquiry" is also poor advice when the enquiry is
      not the problem. So the list is reloaded either way and the CARD says
      it, which is the part worth pinning.
    */
    let read = 0;
    const s = server({
      '/listings': [boat()],
      '/inquiries': () => (read++ === 0
        ? [stayed()]
        : [stayed({ cancelledAt: '2026-10-06T04:00:00.000Z', cancelledBy: 'operator' })]),
      'POST /inquiries/i1/booking/confirm': refuses('INVALID_INQUIRY', 'That booking was cancelled.'),
    }); restore = s.restore;
    const said: string[] = [];
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: (m: string) => said.push(m) }));
    await ui.pressText('Yes, it happened');
    assert.equal(said.length, 1, 'a refused answer said nothing at all');
    assert.match(ui.text(), /The operator cancelled this/);
    assert.doesNotMatch(ui.text(), /You confirmed this happened/, 'a refused answer read as confirmed');
  });

  test('AN ANSWERED INQUIRY WITH NOTHING RECORDED ASKS NOTHING', async () => {
    // The question is only asked once an operator has written a figure down.
    // Asked earlier it would be asking a traveller to confirm a stay nobody
    // has claimed happened.
    const s = server({
      '/listings': [boat()],
      '/inquiries': [asked({ state: 'answered', now: 'answered', answer: 'Yes', quoteTHB: 1800 })],
    }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.doesNotMatch(ui.text(), /Did this happen\?/);
    assert.match(ui.text(), /Nothing is booked until/);
  });
});

describe('the demo’s example operator', () => {
  const EXAMPLE = /Example · not a real business/g;

  test('AN EXAMPLE SAYS SO ON ITS ROW, ON A QUESTION ABOUT IT, AND IN THE FORM', async () => {
    const s = server({
      '/listings': [boat({ example: true })],
      '/inquiries': [asked({ listing: { ...asked().listing, example: true } })],
    }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.equal((ui.text().match(EXAMPLE) ?? []).length, 2, 'the row and the question should each say so');
    await ui.pressText('Longtail to Koh Taen');
    assert.equal((ui.text().match(EXAMPLE) ?? []).length, 3, 'the form should say so too');
  });

  test('a real listing carries no such mark', async () => {
    const s = server({ '/listings': [boat()], '/inquiries': [asked()] }); restore = s.restore;
    const ui = await mountScreen(h(AskScreen, { onBack: noop, onToast: noop }));
    assert.doesNotMatch(ui.text(), /not a real business/);
  });
});

describe('an answer, arriving', () => {
  test('TAPPING "THE OPERATOR ANSWERED" OPENS THE SCREEN THE ANSWER IS ON', () => {
    // The server's notification says `inquiry` (pinned in the API's
    // inquiry-service test); the screen is `stays`. Unmapped, the tap fell
    // through to Home, where there is no answer to read.
    assert.equal(parseDeepLink({ screen: 'inquiry', inquiryId: 'i1' })?.screen, 'stays');
  });

  test('a screen the phone does not know is ignored, not guessed at', () => {
    assert.equal(parseDeepLink({ screen: 'booking' }), null);
  });
});

describe('the days offered', () => {
  test('a fortnight of island dates, starting today on the island', () => {
    const now = new Date('2026-10-01T20:00:00.000Z'); // 03:00 on the 2nd, island time
    const days = dayChoices(now);
    assert.equal(days.length, 14);
    assert.equal(days[0], islandDateKey(now));
    assert.equal(days[0], '2026-10-02');
    assert.equal(days[13], '2026-10-15');
  });
});

describe('a listing that has not been published', () => {
  /*
    The operator can reach their own draft through the shop catalogue. The
    card must describe the room and must not offer to book it, because the
    booking call refuses an unpublished property and the only thing a Book
    button could do there is fail.
  */
  test('a draft property describes its rate but offers no Book button', async () => {
    const stay = boat({ kind: 'stay', title: { en: 'Sichang Seaview', th: 'สีชังซีวิว' } });
    const detail = {
      listingId:null,bookingOpen:true,propertyId:'p1',operatorName:'Sichang Stay',nameTh:'สีชังซีวิว',nameEn:'Sichang Seaview',
      propertyType:'resort',descriptionTh:'ที่พักริมทะเล',descriptionEn:'A seaside stay.',address:'1 Seaside Road, Chonburi',
      lat:13.15,lng:100.8,checkInFrom:'14:00',checkInUntil:'23:00',checkOutUntil:'12:00',staffLanguages:['ไทย'],
      amenities:['wifi'],photos:[],policies:null,stay:{checkIn:'2026-12-10',checkOut:'2026-12-11',nights:1},
      rooms:[{
        id:'r1',name:'Deluxe Sea View',totalRooms:3,minRateTHB:1800,maxRateTHB:3600,maxAdults:2,maxChildren:0,
        freeChildren:0,extraBedAllowed:false,maxExtraBeds:0,babyCotAllowed:false,sizeSqm:32,bathrooms:1,
        bedType:'Twin',bedCount:2,viewName:'Sea',balcony:true,livingRoom:false,kitchen:false,
        amenities:['wifi'],photos:[],
        rates:[{ id:'rp1',name:'Room only',breakfastIncluded:false,includedGuests:2,
          cancellationPolicy:'Free.',paymentPolicy:'At the property.',fromTHB:1800,
          nightlyPriceTHB:null,totalPriceTHB:null,availableRooms:null,
          available:false,unavailableReason:'not_published' }],
      }],
    };
    const s = server({ '/listings':[stay],'/inquiries':[],'/listings/l1/accommodation':detail }); restore=s.restore;
    const ui=await mountScreen(h(AskScreen,{onBack:noop,onToast:noop}));
    await ui.pressText('Sichang Seaview');
    assert.match(ui.text(),/Room only/,'the rate is still described');
    assert.match(ui.text(),/This accommodation has not finished its listing yet, so rooms cannot be booked in the app\./);
    assert.ok(!/Book this room/.test(ui.text()),
      'a Book button here would answer 400, so it must not be drawn');
  });
});
