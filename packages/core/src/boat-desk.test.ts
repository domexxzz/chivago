import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { bookability, statedSailings } from './boat.ts';
import {
  paysOf, readBoatInput, registeredBoatIdOf, registeredCrossings, ticketFromScan, ticketQrText, isTicketCode,
  type RegisteredBoat,
} from './boat-desk.ts';

const BOAT: RegisteredBoat = {
  id: '11111111-2222-3333-4444-555555555555',
  name: 'เรือสีชังทัวร์',
  fromPierId: 'pier-ko-loy',
  toPierId: 'pier-tha-lang',
  timesOut: ['08:00', '10:30'],
  timesBack: ['09:15'],
  seats: 40,
  fareThb: 60,
  promptPay: '0812345678',
  contact: 'LINE @sichangboat',
  kind: 'ferry',
  minutesEach: null,
  wholeBoatThb: null,
  status: 'verified',
  refusedBecause: null,
  createdAt: '2026-12-20T01:00:00.000Z',
  updatedAt: '2026-12-20T01:00:00.000Z',
  verifiedAt: '2026-12-20T03:00:00.000Z',
};

const GOOD = {
  name: '  เรือสีชังทัวร์ ', fromPierId: 'pier-ko-loy', toPierId: 'pier-tha-lang',
  timesOut: ['10:30', '08:00', '08:00'], timesBack: '9:15, 16:00', seats: '40', fareThb: 60,
  promptPay: '081-234-5678', contact: 'LINE @sichangboat',
};

describe('what a boat says when it registers', () => {
  test('a good form is read into one tidy boat', () => {
    const read = readBoatInput(GOOD);
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.boat, {
      name: 'เรือสีชังทัวร์', fromPierId: 'pier-ko-loy', toPierId: 'pier-tha-lang',
      timesOut: ['08:00', '10:30'], timesBack: ['09:15', '16:00'], seats: 40, fareThb: 60,
      promptPay: '0812345678', contact: 'LINE @sichangboat',
      /* A form that says nothing about these is a scheduled ferry that has
         not named a crossing time and is not hired out whole. */
      kind: 'ferry', minutesEach: null, wholeBoatThb: null,
    });
  });

  test('a speedboat that hires out whole says all three, and the form keeps them', () => {
    const read = readBoatInput({ ...GOOD, kind: 'speedboat', minutesEach: '15', wholeBoatThb: '1800' });
    assert.deepEqual(read.problems, []);
    assert.equal(read.boat?.kind, 'speedboat');
    assert.equal(read.boat?.minutesEach, 15);
    assert.equal(read.boat?.wholeBoatThb, 1800);
  });

  /*
    Blank is a fact - "I have not said" - and nonsense is a problem. Storing a
    mistyped box as "not said" would lose the owner's correction silently.
  */
  test('A BLANK CROSSING TIME IS NOT SAID; A MISTYPED ONE IS A PROBLEM', () => {
    assert.equal(readBoatInput({ ...GOOD, minutesEach: '' }).boat?.minutesEach, null);
    assert.ok(readBoatInput({ ...GOOD, minutesEach: 'ยี่สิบ' }).problems.includes('minutes'));
    assert.ok(readBoatInput({ ...GOOD, minutesEach: 1400 }).problems.includes('minutes'), 'a clock time is not a duration');
  });

  test('a whole-boat price left empty means the boat is not hired out whole', () => {
    const read = readBoatInput({ ...GOOD, wholeBoatThb: '' });
    assert.deepEqual(read.problems, []);
    assert.equal(read.boat?.wholeBoatThb, null);
  });

  test('a kind nobody offers is refused rather than quietly read as a ferry', () => {
    assert.ok(readBoatInput({ ...GOOD, kind: 'submarine' }).problems.includes('kind'));
  });

  test('every problem is named at once, so the form is not sent back five times', () => {
    const read = readBoatInput({
      name: 'x', fromPierId: 'pier-ko-loy', toPierId: 'pier-ko-loy', timesOut: ['25:00'], timesBack: [],
      seats: 0, fareThb: -5, promptPay: '12345', contact: 'x'.repeat(200),
    });
    assert.equal(read.boat, null);
    assert.deepEqual(read.problems.sort(), ['contact', 'fare', 'name', 'promptpay', 'route', 'seats', 'times'].sort());
  });

  test('a pier nobody has surveyed is refused rather than added to the map', () => {
    assert.ok(readBoatInput({ ...GOOD, toPierId: 'pier-made-up' }).problems.includes('route'));
  });

  test('no PromptPay is allowed: that boat takes cash only', () => {
    const read = readBoatInput({ ...GOOD, promptPay: '' });
    assert.deepEqual(read.problems, []);
    assert.equal(read.boat?.promptPay, null);
  });

  test('a boat that sails neither way has nothing to book', () => {
    assert.ok(readBoatInput({ ...GOOD, timesOut: [], timesBack: '' }).problems.includes('times'));
  });

  test('a fraction of a seat or of a baht is refused', () => {
    const read = readBoatInput({ ...GOOD, seats: 12.5, fareThb: 59.5 });
    assert.ok(read.problems.includes('seats'));
    assert.ok(read.problems.includes('fare'));
  });
});

describe('a registered boat on the boat page', () => {
  test('it becomes one crossing each way it sails, stated by the operator', () => {
    const [out, back] = registeredCrossings(BOAT);
    assert.equal(out.id, `boat-${BOAT.id}-out`);
    assert.equal(out.fromPierId, 'pier-ko-loy');
    assert.equal(back.fromPierId, 'pier-tha-lang');
    assert.deepEqual(statedSailings(out).map((s) => s.at), ['08:00', '10:30']);
    assert.equal(statedSailings(out)[0].saidBy, 'operator');
    assert.equal(out.seats?.value, 40);
    assert.equal(out.fare?.value.adultThb, 60);
    assert.equal(out.area, 'koh-sichang');
    assert.equal(bookability(out), 'reservable', 'the boat counted its own seats, so a seat can be held');
  });

  test('a boat that only sails one way has one crossing', () => {
    assert.equal(registeredCrossings({ ...BOAT, timesBack: [] }).length, 1);
  });

  test('a boat the team has not checked is on nobody\'s page', () => {
    assert.deepEqual(registeredCrossings({ ...BOAT, status: 'pending' }), []);
    assert.deepEqual(registeredCrossings({ ...BOAT, status: 'refused' }), []);
  });

  test('a crossing id says which boat it is, and a catalogue one says none', () => {
    assert.deepEqual(registeredBoatIdOf(`boat-${BOAT.id}-back`), { boatId: BOAT.id, direction: 'back' });
    assert.equal(registeredBoatIdOf('xing-ko-loy-to-sichang'), null);
  });
});

describe('how a registered boat is paid', () => {
  test('cash always, PromptPay when the boat gave a number', () => {
    assert.deepEqual(paysOf({ promptPay: '0812345678', fareThb: 60 }), ['cash', 'promptpay']);
    assert.deepEqual(paysOf({ promptPay: null, fareThb: 60 }), ['cash']);
  });

  /* A QR for ฿0.00 is refused by many bank apps, and there is nothing to pay. */
  test('a free boat offers no PromptPay', () => {
    assert.deepEqual(paysOf({ promptPay: '0812345678', fareThb: 0 }), ['cash']);
  });
});

describe('the ticket a traveller shows the seller', () => {
  test('the QR carries the code, and a scan reads it back', () => {
    assert.equal(ticketFromScan(ticketQrText('K7MPQR')), 'K7MPQR');
  });

  test('a code typed by hand works too, whatever the case', () => {
    assert.equal(ticketFromScan(' k7mpqr '), 'K7MPQR');
  });

  test('anything else scanned is not a ticket', () => {
    assert.equal(ticketFromScan('https://example.com'), null);
    assert.equal(ticketFromScan(''), null);
    assert.equal(isTicketCode('K7MPQ'), false);
    assert.equal(isTicketCode('K7MPQ0'), false, 'no zero: it reads as the letter O');
  });
});
