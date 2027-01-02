/**
 * Booking a room, on the screens a traveller reads.
 *
 * Three things these hold: "booked" is only said about a booking that exists,
 * money that was pretended is still owed and the screen says so, and no Book
 * button appears while the server is not taking bookings.
 */

import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createElement as h } from 'react';

import { AccommodationDetailScreen } from '../src/screens/AccommodationDetailScreen.tsx';
import { MyStaysScreen } from '../src/screens/MyStaysScreen.tsx';
import { StayBookingScreen } from '../src/screens/StayBookingScreen.tsx';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { mountScreen, refuses, server, settle, type Mounted } from './interact.ts';

beforeEach(() => { __setLocaleForTests('en'); });
afterEach(() => { __setLocaleForTests('en'); });

const STAY = {
  roomTypeId: 'room-1', ratePlanId: 'rate-1', checkIn: '2027-01-10', checkOut: '2027-01-12',
  rooms: 1, adults: 2, children: 0,
};
const QUOTE = {
  ...STAY, propertyId: 'p1', propertyName: 'Seaview', roomTypeName: 'Deluxe', ratePlanName: 'Breakfast',
  nights: 2, nightlyTHB: [{ date: '2027-01-10', priceTHB: 1800 }, { date: '2027-01-11', priceTHB: 1800 }],
  totalTHB: 3600, availableRooms: 2, breakfastIncluded: true,
  cancellationPolicy: 'Free until 3 days before.', paymentPolicy: 'At the property.',
};
const hold = () => ({
  id: 'hold-1', status: 'pending', expiresAt: new Date(Date.now() + 900_000).toISOString(), quote: QUOTE,
  guestName: 'Ana', guestPhone: '', guestEmail: '', reservationId: null,
});
const payment = (method: string) => ({
  id: 'pay-1', holdId: 'hold-1', method, amountTHB: 3600, status: 'pending', reference: 'DEMO-1',
  demo: method !== 'cash_on_arrival', instruction: '', createdAt: '2026-12-18T00:00:00Z', paidAt: null,
});
const booking = (overrides: Record<string, unknown> = {}) => ({
  reservationId: 'res-1', reference: 'CHV-ABC123', propertyId: 'p1', propertyName: 'Seaview',
  roomTypeName: 'Deluxe', guestName: 'Ana', guestPhone: '', checkInDate: STAY.checkIn, checkOutDate: STAY.checkOut,
  nights: 2, rooms: 1, adults: 2, children: 0, totalTHB: 3600, dueTHB: 3600, status: 'confirmed', source: 'app',
  payment: payment('promptpay'), cancellationPolicy: 'Free until 3 days before.', cancelledReason: '',
  createdAt: '2026-12-18T00:00:00Z', ...overrides,
});

const flow = (settled: unknown) => server({
  'POST /accommodation/quote': QUOTE,
  'POST /accommodation/holds': hold(),
  'POST /accommodation/holds/hold-1/payment': (body: unknown) => payment((body as { method: string }).method),
  'POST /accommodation/payments/pay-1/settle': settled,
});

/** From the price to the payment step, with a name typed in. */
const openPayment = async (done: () => void = () => {}): Promise<Mounted> => {
  const ui = await mountScreen(h(StayBookingScreen, {
    stay: STAY, propertyName: 'Seaview', roomName: 'Deluxe', onBack: () => {}, onDone: done, onToast: () => {},
  }));
  await ui.press('Continue');
  await ui.type('Ana', 'Name on the booking');
  await ui.press('Hold this room');
  await settle();
  return ui;
};

describe('paying for a room', () => {
  it('starts on paying at the property, and says how much', async () => {
    const s = flow(booking({ payment: payment('cash_on_arrival') }));
    try {
      const ui = await openPayment();
      assert.match(ui.text(), /Nothing to pay now\. Pay ฿\s*3,600 at the property/);
      assert.doesNotMatch(ui.text(), /demo/i);
      await ui.press('Confirm, pay at the property');
      await settle();
      assert.match(ui.text(), /Booking confirmed/);
      assert.match(ui.text(), /CHV-ABC123/);
      assert.doesNotMatch(ui.text(), /rooms left at this rate/, 'the hurry is over once a room is theirs');
      assert.match(ui.text(), /฿\s*3,600 to pay at the property/);
      assert.deepEqual(s.calls.find((call) => call.path.endsWith('/payment'))?.body, { method: 'cash_on_arrival' });
      ui.unmount();
    } finally { s.restore(); }
  });

  it('says a demo payment is a demo, and that the whole price is still owed', async () => {
    const s = flow(booking());
    try {
      const ui = await openPayment();
      await ui.pressText('PromptPay');
      assert.match(ui.text(), /This payment is a demo/);
      assert.match(ui.text(), /you still pay ฿\s*3,600 at the property/);
      ui.unmount();
    } finally { s.restore(); }
  });

  it('a declined payment stays on the payment step and is never "booked"', async () => {
    const s = flow(refuses('PAYMENT_DECLINED', 'The payment was declined.'));
    try {
      const ui = await openPayment();
      await ui.press('Confirm, pay at the property');
      await settle();
      assert.match(ui.text(), /the room is not booked/);
      assert.match(ui.text(), /How would you like to pay/);
      assert.doesNotMatch(ui.text(), /Booking confirmed/);
      ui.unmount();
    } finally { s.restore(); }
  });

  it('an answer with no reservation in it is not a booking either', async () => {
    const s = flow(booking({ reservationId: '', reference: '' }));
    try {
      const ui = await openPayment();
      await ui.press('Confirm, pay at the property');
      await settle();
      assert.match(ui.text(), /The room was not booked/);
      assert.doesNotMatch(ui.text(), /Booking confirmed/);
      ui.unmount();
    } finally { s.restore(); }
  });

  it('a room that was lost goes back to the price, asked for again', async () => {
    const s = flow(refuses('HOLD_EXPIRED', 'Out of time.'));
    try {
      const ui = await openPayment();
      await ui.press('Confirm, pay at the property');
      await settle();
      assert.match(ui.text(), /Time ran out and the room went back on sale/);
      assert.match(ui.text(), /Review your stay/);
      assert.equal(s.calls.filter((call) => call.path === '/accommodation/quote').length, 2);
      ui.unmount();
    } finally { s.restore(); }
  });

  it('a lost answer to a payment that worked leads to the booking, not to paying again', async () => {
    const s = flow(refuses('ALREADY_PAID', 'Already booked.'));
    let opened = false;
    try {
      const ui = await openPayment(() => { opened = true; });
      await ui.press('Confirm, pay at the property');
      await settle();
      assert.equal(opened, true);
      ui.unmount();
    } finally { s.restore(); }
  });
});

describe('my bookings', () => {
  const list = async (rows: unknown[], check: (text: string) => void) => {
    const s = server({ 'GET /accommodation/bookings': rows });
    try {
      const ui = await mountScreen(h(MyStaysScreen, { onBack: () => {}, onToast: () => {} }));
      check(ui.text());
      ui.unmount();
    } finally { s.restore(); }
  };

  it('shows what is still to pay after a demo payment', () => list([booking()], (text) => {
    assert.match(text, /฿\s*3,600 to pay at the property/);
    assert.match(text, /was a demo\. No money was taken/);
  }));

  it('does not call paying on arrival a demo', () => list(
    [booking({ payment: payment('cash_on_arrival') })],
    (text) => {
      assert.match(text, /฿\s*3,600 to pay at the property/);
      assert.doesNotMatch(text, /demo/i);
    },
  ));

  it('has words for a booking that is waiting and for one nobody turned up to', () => list(
    [booking({ status: 'pending' }), booking({ reservationId: 'res-2', status: 'no_show' })],
    (text) => {
      assert.match(text, /Waiting for the property/);
      assert.match(text, /Did not arrive/);
      assert.equal(text.match(/to pay at the property/g)?.length, 1, 'nothing is asked of a stay that is over');
      assert.equal(text.match(/Cancel this booking/g)?.length, 1);
    },
  ));
});

describe('the Book button', () => {
  const detail = (bookingOpen: boolean) => ({
    listingId: 'l1', shopId: 'shop-1', catalogStatus: 'published', propertyId: 'p1', bookingOpen, operatorName: 'Seaview',
    nameTh: 'ซีวิว', nameEn: 'Seaview', propertyType: 'hotel', descriptionTh: 'ริมทะเล', descriptionEn: 'By the sea',
    address: 'Ko Sichang', lat: 13.15, lng: 100.81, checkInFrom: '14:00', checkInUntil: '23:00', checkOutUntil: '12:00',
    staffLanguages: ['ไทย'], amenities: [], photos: [], policies: null,
    stay: { checkIn: STAY.checkIn, checkOut: STAY.checkOut, nights: 2 },
    rooms: [{
      id: 'room-1', name: 'Deluxe', totalRooms: 2, roomCountVerified: true, minRateTHB: 1500, maxRateTHB: null,
      maxAdults: 2, maxChildren: 0, freeChildren: 0, extraBedAllowed: false, maxExtraBeds: 0, babyCotAllowed: false,
      sizeSqm: 30, bathrooms: 1, bedType: 'King', bedCount: 1, viewName: 'Sea', balcony: false, livingRoom: false,
      kitchen: false, amenities: [], photos: [],
      rates: [{
        id: 'rate-1', name: 'Breakfast', breakfastIncluded: true, includedGuests: 2, cancellationPolicy: 'Free.',
        paymentPolicy: 'At the property.', fromTHB: 1800, nightlyPriceTHB: 1800, totalPriceTHB: 3600,
        availableRooms: 2, available: true, unavailableReason: null,
      }],
    }],
  });
  const open = async (bookingOpen: boolean): Promise<string> => {
    const s = server({ '/shops/shop-1/accommodation': detail(bookingOpen) });
    try {
      const ui = await mountScreen(h(AccommodationDetailScreen, {
        shopId: 'shop-1', onBack: () => {}, onBook: () => {},
      }));
      const text = ui.text();
      ui.unmount();
      return text;
    } finally { s.restore(); }
  };

  it('is there when the server takes bookings', async () => {
    assert.match(await open(true), /Book this room/);
  });

  it('is not there when it does not, and the page says what to do instead', async () => {
    const text = await open(false);
    assert.doesNotMatch(text, /Book this room/);
    assert.match(text, /does not take bookings in the app yet\. Please contact it to book/);
    assert.match(text, /฿\s*1,800/, 'the price is still worth reading');
  });
});

/*
  THE FORM OPENS WITH WHAT THEY ALREADY TOLD US.

  Asking somebody to type their own name, phone and email again, at the
  moment they are trying to hold a room before it goes, is three chances to
  mistype and one more reason to give up. What these hold is that it is
  filled in, that it is still a form, and that a booking for somebody else is
  still the easy thing to do.
*/
describe('who the booking is for', () => {
  const ACCOUNT = {
    userId: 'u1', accountType: 'traveller', businessName: null, businessType: null,
    fullName: 'Pim Srisai', displayName: 'Pim', email: 'pim@example.com', phone: '0899998888',
    username: 'pim', bio: null, profilePhotoUrl: null, devices: [],
  };

  const open = async (account: unknown = ACCOUNT) => {
    const s = server({
      'GET /account': account,
      'POST /accommodation/quote': QUOTE,
      'POST /accommodation/holds': hold(),
    });
    const ui = await mountScreen(h(StayBookingScreen, {
      stay: STAY, propertyName: 'Seaview', roomName: 'Deluxe', onBack: () => {}, onDone: () => {}, onToast: () => {},
    }));
    await settle();
    await ui.press('Continue');
    return { ui, s };
  };

  it('the name, phone and email are already there', async () => {
    const { ui, s } = await open();
    try {
      const text = ui.text();
      assert.match(text, /Pim Srisai/);
      assert.match(text, /0899998888/);
      assert.match(text, /pim@example\.com/);
      ui.unmount();
    } finally { s.restore(); }
  });

  it('and it says where they came from, and that they can be changed', async () => {
    const { ui, s } = await open();
    try {
      assert.match(ui.text(), /Filled in from your account/);
      assert.match(ui.text(), /somebody else/, 'booking for a friend is the normal case, not an edge one');
      ui.unmount();
    } finally { s.restore(); }
  });

  it('TYPING OVER IT IS WHAT GETS SENT - the room can be in another name', async () => {
    const { ui, s } = await open();
    try {
      await ui.type('Somchai Jaidee', 'Name on the booking');
      await ui.press('Hold this room');
      await settle();
      const held = s.calls.find((call) => call.path.endsWith('/accommodation/holds'));
      assert.equal((held?.body as { guestName: string }).guestName, 'Somchai Jaidee');
      assert.equal(
        (held?.body as { guestPhone: string }).guestPhone, '0899998888',
        'the rest of the account details stand unless they are changed too',
      );
      ui.unmount();
    } finally { s.restore(); }
  });

  it('an account with nothing in it leaves an empty form, and no claim about it', async () => {
    const { ui, s } = await open({ ...ACCOUNT, fullName: null, displayName: null, email: null, phone: null });
    try {
      assert.doesNotMatch(ui.text(), /Filled in from your account/);
      ui.unmount();
    } finally { s.restore(); }
  });

  /*
    Not being able to read the account is a reason to leave the form blank,
    which is where it started, and never a reason to stop somebody booking.
  */
  it('a refusal from the account is silent, and the room can still be held', async () => {
    const s = server({
      'GET /account': refuses('UNAUTHENTICATED', 'Sign in on this device to continue.'),
      'POST /accommodation/quote': QUOTE,
      'POST /accommodation/holds': hold(),
    });
    try {
      const ui = await mountScreen(h(StayBookingScreen, {
        stay: STAY, propertyName: 'Seaview', roomName: 'Deluxe', onBack: () => {}, onDone: () => {}, onToast: () => {},
      }));
      await settle();
      await ui.press('Continue');
      assert.doesNotMatch(ui.text(), /Sign in on this device/, 'the booking form says nothing about it');
      await ui.type('Ana', 'Name on the booking');
      await ui.press('Hold this room');
      await settle();
      assert.ok(s.calls.some((call) => call.path.endsWith('/accommodation/holds')));
      ui.unmount();
    } finally { s.restore(); }
  });
});
