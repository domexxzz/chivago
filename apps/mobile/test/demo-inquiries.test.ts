import { strict as assert } from 'node:assert';
import { test, describe } from 'node:test';

import { incompleteInquiry, islandDateKey, listingRefusal } from '@chivago/core';
import { DEMO_LISTINGS, createInquiryDesk } from '../src/demo/inquiries.ts';

/**
 * The demo build's example operator (src/demo/inquiries.ts).
 *
 * What is held here is what the demo must not do even though it is pretend:
 * show an operator that does not say it is made up, answer a question on a
 * person's behalf, or accept a question the real server would refuse.
 */

const opened = new Date('2026-10-01T03:00:00.000Z'); // 10:00 on the island
const hoursLater = (h: number) => new Date(opened.getTime() + h * 3_600_000);
const daysAhead = (n: number) => islandDateKey(new Date(opened.getTime() + n * 86_400_000));
const question = (over: Record<string, unknown> = {}) =>
  ({ forDate: daysAhead(3), partySize: 2, message: 'Two of us, Saturday?', ...over });

describe('the example operator', () => {
  test('EVERY DEMO LISTING SAYS IT IS AN EXAMPLE, AND SO DOES ITS OPERATOR’S NAME', () => {
    const listings = createInquiryDesk(opened).listings();
    assert.ok(listings.length > 0);
    for (const l of listings) {
      assert.equal(l.example, true, l.id);
      assert.match(l.operatorName, /Example/);
    }
  });

  test('the real listing rules pass it, and its licence number is plainly not a real one', () => {
    for (const l of DEMO_LISTINGS) assert.equal(listingRefusal(l), null, l.id);
    const tour = DEMO_LISTINGS.find((l) => l.kind === 'tour');
    assert.ok(tour, 'a tour is what shows the stated-licence line');
    assert.match(tour.licenceNo!, /^0+\/0+$/);
  });

  test('one price is stated and one is not, so both honest readings are on screen', () => {
    assert.ok(DEMO_LISTINGS.some((l) => l.fromTHB === null));
    assert.ok(DEMO_LISTINGS.some((l) => typeof l.fromTHB === 'number' && l.fromTHB > 0));
  });

  test('ITS FACTS AGREE WITH WHAT ITS OWN ANSWER SAYS, AND IT HAS NO STOCK PHOTOGRAPH', () => {
    // The demo's answered question says the boat leaves at 8:00 and is back
    // by noon; a card saying anything else would contradict the reply under it.
    const boat = DEMO_LISTINGS.find((l) => l.id === 'demo-listing-boat')!;
    assert.equal(boat.departsAt, '08:00');
    assert.equal(boat.durationMinutes, 4 * 60);
    // A made-up business has no photograph of its own, and borrowing a real
    // place's would put a real view under an invented name.
    for (const l of DEMO_LISTINGS) assert.equal(l.photoUrl, null, l.id);
  });
});

describe('asking it', () => {
  test('A QUESTION SENT IN THE DEMO STAYS SENT: NOBODY ANSWERS FOR A BUSINESS THAT DOES NOT EXIST', () => {
    const desk = createInquiryDesk(opened);
    const sent = desk.ask('demo-listing-boat', question(), opened);
    assert.ok(sent.ok);
    const later = desk.mine(hoursLater(6)).find((i) => i.id === sent.value.id);
    assert.ok(later);
    assert.equal(later.now, 'sent');
    assert.equal(later.answer, null);
    assert.equal(later.quoteTHB, null);
  });

  test('THE DEMO REFUSES WHAT THE SERVER REFUSES, IN THE SERVER’S OWN WORDS', () => {
    const desk = createInquiryDesk(opened);
    const blank = desk.ask('demo-listing-boat', question({ message: '   ', partySize: 0 }), opened);
    assert.ok(!blank.ok);
    assert.equal(blank.code, 'INVALID_INQUIRY');
    assert.equal(blank.error, incompleteInquiry(['party_size', 'message']));

    const nowhere = desk.ask('no-such-listing', question(), opened);
    assert.ok(!nowhere.ok);
    assert.equal(nowhere.error, 'That listing is not taking questions.');
  });

  test('the message is kept as the server keeps it: trimmed', () => {
    const desk = createInquiryDesk(opened);
    const sent = desk.ask('demo-listing-room', question({ message: '  Two nights?  ' }), opened);
    assert.ok(sent.ok);
    assert.equal(sent.value.message, 'Two nights?');
  });

  test('a question can be withdrawn once, and is closed after that', () => {
    const desk = createInquiryDesk(opened);
    const sent = desk.ask('demo-listing-room', question(), opened);
    assert.ok(sent.ok);
    const first = desk.withdraw(sent.value.id, hoursLater(1));
    assert.ok(first.ok);
    assert.equal(first.value.now, 'withdrawn');
    const again = desk.withdraw(sent.value.id, hoursLater(2));
    assert.ok(!again.ok);
    assert.equal(again.error, 'That inquiry is already closed.');
  });
});

describe('what is already on screen', () => {
  test('THE ONE ANSWERED QUESTION IS HISTORY ABOUT THE EXAMPLE, WITH THE OPERATOR’S QUOTE', () => {
    const answered = createInquiryDesk(opened).mine(opened).filter((i) => i.now === 'answered');
    assert.equal(answered.length, 1);
    const [one] = answered;
    assert.equal(one!.listing.example, true);
    assert.ok(Date.parse(one!.sentAt) < opened.getTime(), 'history is from before the visitor arrived');
    assert.equal(typeof one!.quoteTHB, 'number');
    assert.ok(one!.answer);
  });

  test('the visitor’s own question comes first, newest first as the server orders them', () => {
    const desk = createInquiryDesk(opened);
    const sent = desk.ask('demo-listing-boat', question(), hoursLater(1));
    assert.ok(sent.ok);
    assert.equal(desk.mine(hoursLater(1))[0]!.id, sent.value.id);
  });

  test('NOTHING IS CONFIRMED WHEN THE VISITOR ARRIVES', () => {
    /*
      This used to grep the whole desk for the word "confirm". It cannot any
      more: a booking's own field is called `guestConfirmedAt`, and null is
      how it says nobody has confirmed. So the claim is checked where it
      lives - no stay arrives already answered for the visitor, because the
      state worth showing is the question being ASKED of them.
    */
    const desk = createInquiryDesk(opened);
    desk.ask('demo-listing-room', question(), opened);
    for (const i of desk.mine(opened)) {
      assert.equal(i.booking?.guestConfirmedAt ?? null, null, i.id);
      assert.notEqual(i.now, 'cancelled', i.id);
    }
  });
});

/*
  THE RECORDED STAY, and the one answer a commission is computed from.

  The demo seeds a stay in the past with a figure the example operator wrote
  down and no confirmation, because a button nobody can reach is a button
  nobody can judge. The rules below are the real server's, and the demo must
  not offer a way round any of them.
*/
describe('the stay the visitor is asked about', () => {
  const stayed = (desk: ReturnType<typeof createInquiryDesk>) =>
    desk.mine(opened).find((i) => i.now === 'booked')!;

  test('ONE STAY IS SEEDED, IN THE PAST, UNCONFIRMED, AND MARKED AN EXAMPLE', () => {
    const one = stayed(createInquiryDesk(opened));
    assert.ok(one, 'nothing the visitor can answer about');
    assert.equal(one.listing.example, true);
    assert.ok(one.forDate < islandDateKey(opened), 'a stay that has not happened cannot have happened');
    assert.equal(one.booking?.guestConfirmedAt, null);
    // The agreed figure is its own fact. Equal to the quote, the demo would
    // hide that the two can differ at all.
    assert.notEqual(one.booking?.agreedTHB, one.quoteTHB);
  });

  test('the answer the operator gave is still exactly what it was', () => {
    const one = stayed(createInquiryDesk(opened));
    assert.equal(one.state, 'answered', 'the inquiry row was rewritten by what came of it');
    assert.ok(one.answer);
  });

  test('CONFIRMING MAKES IT CONFIRMED, AND CONFIRMING AGAIN IS NOT AN ERROR', () => {
    const desk = createInquiryDesk(opened);
    const id = stayed(desk).id;
    const first = desk.confirmStay(id, hoursLater(1));
    assert.ok(first.ok);
    assert.equal(first.value.now, 'booked');
    assert.equal(first.value.booking?.guestConfirmedAt, hoursLater(1).toISOString());

    const again = desk.confirmStay(id, hoursLater(2));
    assert.ok(again.ok, 'a retry on one bar of signal read as a failure');
    assert.equal(again.value.booking?.guestConfirmedAt, hoursLater(1).toISOString(), 'the time was rewritten');
  });

  test('A CONFIRMED STAY CANNOT BE CANCELLED, HERE EITHER', () => {
    const desk = createInquiryDesk(opened);
    const id = stayed(desk).id;
    desk.confirmStay(id, hoursLater(1));
    const no = desk.cancelBooking(id, hoursLater(2));
    assert.equal(no.ok, false);
    assert.equal(desk.mine(hoursLater(2)).find((i) => i.id === id)?.booking?.cancelledAt, null);
  });

  test('saying it did not happen cancels it, names the traveller, and is idempotent', () => {
    const desk = createInquiryDesk(opened);
    const id = stayed(desk).id;
    const first = desk.cancelBooking(id, hoursLater(1));
    assert.ok(first.ok);
    assert.equal(first.value.now, 'cancelled');
    assert.equal(first.value.booking?.cancelledBy, 'traveller');
    assert.ok(desk.cancelBooking(id, hoursLater(2)).ok);
    // And it cannot then be confirmed after all.
    assert.equal(desk.confirmStay(id, hoursLater(3)).ok, false);
  });

  test('there is nothing to confirm on a question nobody recorded a stay for', () => {
    const desk = createInquiryDesk(opened);
    const sent = desk.ask('demo-listing-boat', question(), hoursLater(1));
    assert.ok(sent.ok);
    assert.equal(desk.confirmStay(sent.value.id, hoursLater(2)).ok, false);
    assert.equal(desk.cancelBooking(sent.value.id, hoursLater(2)).ok, false);
    assert.equal(desk.confirmStay('demo-inquiry-nobody', hoursLater(2)).ok, false);
  });
});
