import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { createElement as h } from 'react';

import { StayDeskScreen } from '../src/screens/StayDeskScreen.tsx';
import { mountScreen, refuses, server, settle } from './interact.ts';
import { __setLocaleForTests } from '../src/i18n/locale.ts';

/*
  THE REST OF THE EXTRANET, IN THE APP.

  These mount the real screen and press the real section bar, because the thing
  worth proving is not that each section renders in isolation - it is that an
  operator can reach it from the desk and that what they then read is the truth
  the server sent. Read in Thai, which is the language the people this was
  built for actually use it in.
*/

const noop = () => {};
let restore = noop;

beforeEach(() => { __setLocaleForTests('th'); });
afterEach(() => { __setLocaleForTests('en'); restore(); restore = noop; });

const PROPERTY = {
  id: 'p-1', nameTh: 'บ้านสวนสีชัง', nameEn: 'Baan Suan Sichang',
  propertyType: 'resort', status: 'published', province: 'ชลบุรี',
};

const DESK = {
  property: PROPERTY, rooms: [], blockers: [], blockerStep: {},
  counts: { confirmed: 2, inHouse: 1, occupancy: 25, roomsOnSale: 1, roomsTotal: 1, waitingNights: 3 },
  stays: [], today: '2026-12-18', suggestedName: 'บ้านสวนสีชัง',
};

/*
  The board now carries a row per room type as well as the total, because
  that is what the server has always sent and what pricing one room type at
  a time needs. The total stays: the desk still reads it.
*/
const NIGHTS = [
  {
    date: '2026-12-18', state: 'available', available: 3, totalRooms: 4,
    manualBooked: 1, channelBooked: 0, stopSell: false,
  },
  {
    date: '2026-12-19', state: 'full', available: 0, totalRooms: 4,
    manualBooked: 4, channelBooked: 0, stopSell: false,
  },
];

const CALENDAR = {
  dates: ['2026-12-18', '2026-12-19'],
  total: { roomTypeId: null, roomTypeName: 'ทั้งหมด', verified: true, days: NIGHTS },
  rooms: [{ roomTypeId: 'rt-1', roomTypeName: 'ห้องวิวทะเล', verified: true, days: NIGHTS }],
};

const stay = (over: Record<string, unknown> = {}) => ({
  id: 'r-1', roomTypeName: 'ห้องวิวทะเล', guestName: 'สมชาย', guestPhone: '0812345678',
  roomNumber: '101', checkInDate: '2026-12-18', checkOutDate: '2026-12-20',
  adults: 2, children: 0, rooms: 1, status: 'confirmed', reference: 'ABC123', totalTHB: 3600,
  ...over,
});

/** Mount the desk, then press a section in the bar by its Thai label. */
async function openSection(label: RegExp, routes: Record<string, unknown>) {
  restore = server({ '/stay': DESK, '/stay/calendar': CALENDAR, ...routes }).restore;
  const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
  await ui.press(label);
  return ui;
}

describe('the section bar', () => {
  /*
    FIVE ON THE BAR, THE REST ON THE PAGE.

    The bar used to carry all ten sections and this test asked for six of them
    by name. Five is the whole point of the change - see `pages.ts` - so what
    it has to hold now is that every section is still REACHABLE, not that
    every section is on the bar. The ones that left the bar are offered on the
    overview, which is the page this mounts on.
  */
  test('THE FIVE DAILY DESTINATIONS ARE ON THE BAR', async () => {
    restore = server({ '/stay': DESK, '/stay/calendar': CALENDAR }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));

    for (const label of [/^ภาพรวม$/, /^การจอง$/, /^ห้องพัก$/, /^ราคาและปฏิทิน$/, /^ผู้เข้าพัก$/]) {
      assert.ok(ui.find(label), `${label} is on the bar`);
    }
    ui.unmount();
  });

  test('AND THE FIVE THAT ARE NOT DAILY ARE STILL REACHABLE, FROM THE OVERVIEW', async () => {
    restore = server({ '/stay': DESK, '/stay/calendar': CALENDAR }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    const text = ui.text();

    for (const section of ['ทะเบียนผู้เข้าพัก', 'สถานะห้อง', 'ข้อความจากลูกค้า', 'รายงาน', 'ตั้งค่าที่พัก']) {
      assert.ok(text.includes(section), `"${section}" can still be opened`);
    }
    ui.unmount();
  });

  /*
    The console draws Finance and dims it. Omitting it on the phone would read
    as the phone being short of something, which is the trip back to a computer
    this whole move was meant to end.
  */
  /*
    "การเงิน · เร็ว ๆ นี้" was drawn here, dimmed, promising a section that did
    not exist. The promise is kept: the money is under reports, and a single
    booking's bill is on its card at the front desk. A dimmed chip that outlives
    the thing it was standing in for is worse than no chip.
  */
  test('THE DIMMED "FINANCE · SOON" CHIP IS GONE, BECAUSE REPORTS IS REAL', async () => {
    restore = server({ '/stay': DESK, '/stay/calendar': CALENDAR }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));

    assert.doesNotMatch(ui.text(), /เร็ว ๆ นี้/, 'nothing is still promised');
    assert.ok(ui.find(/^รายงาน$/), 'reports is there instead');
    ui.unmount();
  });

  /*
    Everything a hotel does after it opens its doors - arrivals, housekeeping,
    the guest book, the month - lived only on the desk computer. The point of
    the whole move was that an owner on their feet can reach it.
  */
  test('RUNNING THE HOTEL IS REACHABLE, NOT ONLY SETTING IT UP', async () => {
    restore = server({ '/stay': DESK, '/stay/calendar': CALENDAR }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));

    for (const label of [/^ผู้เข้าพัก$/, /^สถานะห้อง$/, /^ทะเบียนผู้เข้าพัก$/, /^รายงาน$/]) {
      assert.ok(ui.find(label), `the row offers ${label.source}`);
    }
    ui.unmount();
  });

  /* It rides on the link that opens the messages, which is now on the overview. */
  test('the count of unanswered questions rides on the messages link', async () => {
    restore = server({ '/stay': DESK, '/stay/calendar': CALENDAR }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    assert.ok(ui.find(/ข้อความจากลูกค้า · 3/), 'the badge says how many are waiting');
    ui.unmount();
  });

  /*
    On day one every section would refuse. A bar of six refusals is six ways of
    saying the one thing the opener below already says.
  */
  test('THERE IS NO SECTION BAR BEFORE THERE IS A PROPERTY', async () => {
    restore = server({ '/stay': { ...DESK, property: null } }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    const text = ui.text();

    assert.match(text, /เปิดที่พักของคุณ/, 'the opener is what they get');
    assert.doesNotMatch(text, /ราคาและปฏิทิน/, 'and no destinations they cannot use');
    ui.unmount();
  });
});

describe('the overview', () => {
  test('the 14-day board is on it, with each night counted', async () => {
    restore = server({ '/stay': DESK, '/stay/calendar': CALENDAR }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    const text = ui.text();

    assert.match(text, /ปฏิทินห้องว่าง 14 วัน/);
    assert.match(text, /3\/4/, 'the night with three of four rooms left says so');
    assert.match(text, /เต็ม/, 'and the full night says it is full');
    ui.unmount();
  });

  /*
    A calendar that fails must not take the overview down with it: the
    arrivals and the blockers are still worth reading.
  */
  test('A CALENDAR THAT WILL NOT LOAD LEAVES THE REST OF THE OVERVIEW STANDING', async () => {
    restore = server({ '/stay': DESK }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    const text = ui.text();

    assert.doesNotMatch(text, /ปฏิทินห้องว่าง 14 วัน/, 'no half-drawn panel');
    assert.match(text, /บ้านสวนสีชัง/, 'and the desk is still there');
    ui.unmount();
  });
});

describe('the reservations section', () => {
  test('it lists a stay with its guest, room, dates and nights', async () => {
    const ui = await openSection(/การจอง/, {
      '/stay/bookings': {
        stays: [stay()],
        counts: { confirmed: 1, inHouse: 1, arrivingToday: 1, leavingToday: 0, cancelled: 0 },
        today: '2026-12-18',
      },
    });
    const text = ui.text();

    assert.match(text, /สมชาย/);
    assert.match(text, /ห้องวิวทะเล/);
    assert.match(text, /2026-12-18 → 2026-12-20/);
    assert.match(text, /2 คืน/, 'two nights, counted not guessed');
    ui.unmount();
  });

  /*
    The overview hides cancelled stays. The list that is meant to be complete
    must not, or the desk cannot answer "what happened to that booking?".
  */
  test('A CANCELLED STAY IS SHOWN AND SAID TO BE CANCELLED', async () => {
    const ui = await openSection(/การจอง/, {
      '/stay/bookings': {
        stays: [stay({ status: 'cancelled' })],
        counts: { confirmed: 0, inHouse: 0, arrivingToday: 0, leavingToday: 0, cancelled: 1 },
        today: '2026-12-18',
      },
    });
    const text = ui.text();

    assert.match(text, /สมชาย/, 'the row is still there');
    assert.match(text, /ยกเลิก/, 'and it says what happened');
    ui.unmount();
  });

  test('an empty book says so rather than showing a blank panel', async () => {
    const ui = await openSection(/การจอง/, {
      '/stay/bookings': {
        stays: [],
        counts: { confirmed: 0, inHouse: 0, arrivingToday: 0, leavingToday: 0, cancelled: 0 },
        today: '2026-12-18',
      },
    });
    assert.match(ui.text(), /ยังไม่มีการจอง/);
    ui.unmount();
  });
});

describe('the rooms section', () => {
  const line = (over: Record<string, unknown> = {}) => ({
    room: {
      id: 'rt-1', name: 'ห้องวิวทะเล', totalRooms: 4, roomCountVerified: true,
      maxAdults: 2, maxChildren: 1, bedType: 'Double', bedCount: 1, sizeSqm: 28, photoCount: 2,
      minRateTHB: null,
    },
    sellable: true, needsRatePlan: false, needsOpenNights: false, needsPublish: false,
    openNights: 14, unitsListed: 4, unitsActive: 3, ...over,
  });

  test('a sellable room says it is on sale, with its rooms in service', async () => {
    const ui = await openSection(/ห้องพัก/, {
      '/stay/rooms': { rooms: [line()], today: '2026-12-18' },
    });
    const text = ui.text();

    assert.match(text, /ห้องวิวทะเล/);
    assert.match(text, /เปิดขายแล้ว/);
    assert.match(text, /3\/4 พร้อมใช้/, 'three of four numbered rooms are in service');
    ui.unmount();
  });

  /*
    The gates are checked in order, so a room with no confirmed count is told
    that first - telling it to add a price it cannot yet open would be a dead
    end.
  */
  test('A ROOM SAYS THE FIRST THING STOPPING IT, NOT ALL OF THEM AT ONCE', async () => {
    const ui = await openSection(/ห้องพัก/, {
      '/stay/rooms': {
        rooms: [line({
          room: { ...line().room, roomCountVerified: false },
          sellable: false, needsRatePlan: true, needsOpenNights: true,
        })],
        today: '2026-12-18',
      },
    });
    const text = ui.text();

    assert.match(text, /ยังไม่ยืนยันจำนวนห้อง/, 'the first unmet gate');
    assert.doesNotMatch(text, /ยังไม่มีราคา/, 'and not the one behind it');
    ui.unmount();
  });

  /*
    THIS USED TO SAY THE OPPOSITE.

    The section was a reader, and the test held it to saying so: it asserted
    the words "on a computer" were on screen, so that a screen which could
    not add a room type at least did not leave the owner hunting for a
    button that was not there.

    It can add one now. So the test is turned around rather than deleted -
    what must not come back is the dead end, and the way to prove there
    isn't one is that the button exists and really writes.
  */
  test('A ROOM TYPE CAN BE ADDED HERE, not only on a computer', async () => {
    const ui = await openSection(/ห้องพัก/, {
      '/stay/rooms': { rooms: [], today: '2026-12-18' },
    });

    assert.ok(ui.find(/^เพิ่มประเภทห้อง$/), 'the button is on screen');
    assert.doesNotMatch(ui.text(), /คอมพิวเตอร์/, 'and it no longer sends them away');
    ui.unmount();
  });

  test('the form sends what was typed, and the numbers go over as numbers', async () => {
    const sent: Array<Record<string, unknown>> = [];
    const ui = await openSection(/ห้องพัก/, {
      '/stay/rooms': { rooms: [], today: '2026-12-18' },
      '/stay/rooms/add': (body: Record<string, unknown>) => {
        sent.push(body);
        return { roomTypeId: 'rt-new', rooms: [], today: '2026-12-18' };
      },
    });

    await ui.press(/^เพิ่มประเภทห้อง$/);
    await ui.type('ห้องวิวทะเล', /^ชื่อประเภทห้อง$/);
    await ui.type('เตียงใหญ่', /^ประเภทเตียง$/);
    await ui.type('4', /^จำนวนห้อง$/);
    await ui.type('2', /^รับได้กี่คน$/);
    await ui.type('1200', /^ราคาต่อคืน \(บาท\)$/);
    await ui.press(/^บันทึก$/);
    await settle();

    assert.equal(sent.length, 1, 'it really called the server');
    assert.deepEqual(sent[0], {
      name: 'ห้องวิวทะเล', bedType: 'เตียงใหญ่',
      totalRooms: 4, maxAdults: 2, minRateTHB: 1200,
    }, 'numbers as numbers, not as the strings the fields hold');
    ui.unmount();
  });

  /*
    A blank price is not a free room. 0 would be a claim about the price;
    null is the absence of one, and the two lead to different screens for
    the traveller.
  */
  test('A BLANK PRICE GOES OVER AS NOTHING, NOT AS ZERO', async () => {
    const sent: Array<Record<string, unknown>> = [];
    const ui = await openSection(/ห้องพัก/, {
      '/stay/rooms': { rooms: [], today: '2026-12-18' },
      '/stay/rooms/add': (body: Record<string, unknown>) => {
        sent.push(body);
        return { roomTypeId: 'rt-new', rooms: [], today: '2026-12-18' };
      },
    });

    await ui.press(/^เพิ่มประเภทห้อง$/);
    await ui.type('ห้องสวน', /^ชื่อประเภทห้อง$/);
    await ui.type('เตียงเดี่ยว', /^ประเภทเตียง$/);
    await ui.type('2', /^จำนวนห้อง$/);
    await ui.type('2', /^รับได้กี่คน$/);
    await ui.press(/^บันทึก$/);
    await settle();

    assert.equal(sent[0]!.minRateTHB, null, 'no price yet is null, never 0');
    ui.unmount();
  });

  /*
    A REFUSAL REACHES THE OWNER.

    Note what it says. The server's own sentence - "Enter the room type
    name" - does not get through: the app translates by error CODE, so every
    INVALID_STAY becomes the one general sentence below, in the reader's
    language. That is the app's standing policy and not something this form
    should break on its own, but it does mean a form with five fields can
    only say "check the details" and not which field. Worth fixing by giving
    the setup refusals codes of their own; until then, what matters is that
    the save does not silently do nothing.
  */
  test('a refusal from the server is shown, not swallowed', async () => {
    const ui = await openSection(/ห้องพัก/, {
      '/stay/rooms': { rooms: [], today: '2026-12-18' },
      '/stay/rooms/add': refuses('INVALID_STAY', 'Enter the room type name.'),
    });

    await ui.press(/^เพิ่มประเภทห้อง$/);
    await ui.type('  ', /^ชื่อประเภทห้อง$/);
    await ui.press(/^บันทึก$/);
    await settle();

    assert.match(ui.text(), /ตรวจสอบรายละเอียดที่พัก/, 'the owner is told it did not save');
    ui.unmount();
  });

  test('editing opens on the room it names, with its values already in', async () => {
    const ui = await openSection(/ห้องพัก/, {
      '/stay/rooms': {
        rooms: [line()],
        today: '2026-12-18',
      },
    });

    await ui.press(/^แก้ไข · ห้องวิวทะเล$/);

    const field = ui.find(/^ชื่อประเภทห้อง$/);
    assert.equal(field?.props.value, 'ห้องวิวทะเล', 'the form opened on that room, not an empty one');
    ui.unmount();
  });

  /*
    A REAL BUG, CAUGHT BY WALKING IT RATHER THAN BY A TEST.

    The form was built before the price was on the room view, so it opened
    with the price box empty - and an empty box saves as null. Changing the
    number of rooms from 6 to 8 therefore also deleted the 1,450 baht. The
    owner is given no hint: the field looks empty because the room has no
    price, not because the form forgot it.

    So this holds BOTH halves. The box must open with the real figure in it,
    and a save that did not touch the price must send that same figure back.
  */
  test('EDITING THE ROOM COUNT DOES NOT WIPE THE PRICE', async () => {
    const sent: Array<Record<string, unknown>> = [];
    const ui = await openSection(/ห้องพัก/, {
      '/stay/rooms': { rooms: [line({ room: { ...line().room, minRateTHB: 1450 } })], today: '2026-12-18' },
      '/stay/rooms/edit': (body: Record<string, unknown>) => {
        sent.push(body);
        return { rooms: [], today: '2026-12-18' };
      },
    });

    await ui.press(/^แก้ไข · ห้องวิวทะเล$/);
    assert.equal(ui.find(/^ราคาต่อคืน \(บาท\)$/)?.props.value, '1450', 'the price is in the box to begin with');

    await ui.type('8', /^จำนวนห้อง$/);
    await ui.press(/^บันทึก$/);
    await settle();

    assert.equal(sent[0]!.totalRooms, 8, 'the change went');
    assert.equal(sent[0]!.minRateTHB, 1450, 'AND THE PRICE SURVIVED IT');
    ui.unmount();
  });
});

describe('the rates section', () => {
  test('a plan is shown against its room name, never a bare id', async () => {
    const ui = await openSection(/ราคาและปฏิทิน/, {
      '/stay/rates': {
        plans: [{
          id: 'rp-1', roomTypeId: 'rt-1', name: 'รวมอาหารเช้า',
          breakfastIncluded: true, includedGuests: 2, minNights: 1, maxNights: 14,
        }],
        roomNames: { 'rt-1': 'ห้องวิวทะเล' },
        calendar: CALENDAR,
        prices: { 'rp-1': { '2026-12-18': 1500 } },
        today: '2026-12-18',
      },
    });
    const text = ui.text();

    assert.match(text, /รวมอาหารเช้า/);
    assert.match(text, /ห้องวิวทะเล/, 'the plan names its room');
    assert.doesNotMatch(text, /rt-1/, 'and never shows the raw id');
    ui.unmount();
  });

  const PLAN = {
    id: 'rp-1', roomTypeId: 'rt-1', name: 'ราคาปกติ',
    breakfastIncluded: false, includedGuests: 2, minNights: 1, maxNights: 14,
  };

  const rates = (over: Record<string, unknown> = {}) => ({
    plans: [PLAN], roomNames: { 'rt-1': 'ห้องวิวทะเล' }, calendar: CALENDAR,
    prices: { 'rp-1': { '2026-12-18': 1500 } }, today: '2026-12-18', ...over,
  });

  /*
    THIS PAGE USED TO BE A READER. It said "edited on a computer" and that
    was the whole of it, which for an owner on the island meant the rooms
    stayed unpriced - and an unpriced room cannot be published.
  */
  test('PRICES CAN BE SET HERE, not only on a computer', async () => {
    const ui = await openSection(/ราคาและปฏิทิน/, { '/stay/rates': rates() });

    assert.ok(ui.find(/^แก้ราคาและห้องว่าง$/), 'the button is on screen');
    assert.doesNotMatch(ui.text(), /คอมพิวเตอร์/, 'and it no longer sends them away');
    ui.unmount();
  });

  test('the board shows each room type, with the night price beside the free rooms', async () => {
    const ui = await openSection(/ราคาและปฏิทิน/, { '/stay/rates': rates() });
    const text = ui.text();

    assert.ok(ui.find(/ห้องวิวทะเล 2026-12-18/), 'the row is per room type, not only a total');
    assert.match(text, /1,500/, 'and the night carries its price');
    ui.unmount();
  });

  /*
    A night nobody priced must not read as a night that costs nothing. The
    fixture prices the 18th and not the 19th, so the 19th is the test.
  */
  test('AN UNPRICED NIGHT SHOWS A DASH, NEVER ZERO', async () => {
    const ui = await openSection(/ราคาและปฏิทิน/, { '/stay/rates': rates() });

    const text = ui.text();
    assert.match(text, /—/, 'the unpriced night is a dash');
    assert.doesNotMatch(text, /\b0 บาท\b/, 'and never reads as free');
    ui.unmount();
  });

  test('the form sends the range and the numbers as numbers', async () => {
    const sent: Array<Record<string, unknown>> = [];
    const ui = await openSection(/ราคาและปฏิทิน/, {
      '/stay/rates': rates(),
      '/stay/rates/set': (body: Record<string, unknown>) => {
        sent.push(body);
        return { nights: 5, ...rates() };
      },
    });

    await ui.press(/^แก้ราคาและห้องว่าง$/);
    await ui.type('2026-12-18', /^ตั้งแต่/);
    await ui.type('2026-12-22', /^ถึง/);
    await ui.type('1500', /^ราคาต่อคืน$/);
    await ui.type('4', /^เปิดขายกี่ห้อง$/);
    await ui.press(/^บันทึก$/);
    await settle();

    assert.deepEqual(sent[0], {
      roomTypeId: 'rt-1', ratePlanId: 'rp-1',
      startDate: '2026-12-18', endDate: '2026-12-22',
      roomsForSale: 4, priceTHB: 1500, minStay: 1, stopSell: false,
    });
    ui.unmount();
  });

  /*
    The difference between pricing three nights and three hundred is one
    typed character, so the screen says which it did rather than only that
    it worked.
  */
  test('IT SAYS HOW MANY NIGHTS IT WROTE', async () => {
    const ui = await openSection(/ราคาและปฏิทิน/, {
      '/stay/rates': rates(),
      '/stay/rates/set': () => ({ nights: 5, ...rates() }),
    });

    await ui.press(/^แก้ราคาและห้องว่าง$/);
    await ui.type('2026-12-18', /^ตั้งแต่/);
    await ui.type('2026-12-22', /^ถึง/);
    await ui.type('1500', /^ราคาต่อคืน$/);
    await ui.type('4', /^เปิดขายกี่ห้อง$/);
    await ui.press(/^บันทึก$/);
    await settle();

    assert.match(ui.text(), /บันทึกแล้ว 5 คืน/, 'five nights, said plainly');
    ui.unmount();
  });

  test('closing a run for sale rides along with the price', async () => {
    const sent: Array<Record<string, unknown>> = [];
    const ui = await openSection(/ราคาและปฏิทิน/, {
      '/stay/rates': rates(),
      '/stay/rates/set': (body: Record<string, unknown>) => {
        sent.push(body);
        return { nights: 1, ...rates() };
      },
    });

    await ui.press(/^แก้ราคาและห้องว่าง$/);
    await ui.type('1500', /^ราคาต่อคืน$/);
    await ui.type('4', /^เปิดขายกี่ห้อง$/);
    await ui.press(/^ปิดขายช่วงนี้$/);
    await ui.press(/^บันทึก$/);
    await settle();

    assert.equal(sent[0]!.stopSell, true, 'the nights go over closed');
    assert.equal(sent[0]!.priceTHB, 1500, 'and keep their price for when they reopen');
    ui.unmount();
  });

  test('a refusal from the server is shown, not swallowed', async () => {
    const ui = await openSection(/ราคาและปฏิทิน/, {
      '/stay/rates': rates(),
      '/stay/rates/set': refuses('INVALID_STAY', 'Rooms for sale cannot exceed total rooms.'),
    });

    await ui.press(/^แก้ราคาและห้องว่าง$/);
    await ui.type('99', /^เปิดขายกี่ห้อง$/);
    await ui.press(/^บันทึก$/);
    await settle();

    assert.match(ui.text(), /ตรวจสอบรายละเอียดที่พัก/, 'the owner is told it did not save');
    ui.unmount();
  });

  describe('when there is no price plan yet', () => {
    test('it offers to make one', async () => {
      const ui = await openSection(/ราคาและปฏิทิน/, {
        '/stay/rates': rates({ plans: [], prices: {} }),
      });

      assert.ok(ui.find(/^เพิ่มแผนราคา$/), 'the way forward is on screen');
      ui.unmount();
    });

    /*
      A price plan hangs off a room type. With no room type there is nothing
      to hang one on, so the screen says which job comes first rather than
      offering a button that can only refuse.
    */
    test('WITH NO ROOM TYPE IT SAYS TO ADD ONE FIRST, instead of offering a button that must fail', async () => {
      const ui = await openSection(/ราคาและปฏิทิน/, {
        '/stay/rates': rates({ plans: [], prices: {}, roomNames: {} }),
      });

      assert.match(ui.text(), /เพิ่มประเภทห้องก่อน/, 'it names the job that comes first');
      assert.equal(ui.find(/^เพิ่มแผนราคา$/), undefined, 'and does not offer one that cannot work');
      ui.unmount();
    });
  });
});

describe('the guest messages section', () => {
  const message = (over: Record<string, unknown> = {}) => ({
    id: 'i-1', forDate: '2026-12-28', partySize: 2, message: 'พาหมาไปได้ไหมคะ',
    answer: null, quoteTHB: null, sentAt: '2026-12-18T02:00:00.000Z', answeredAt: null,
    now: 'sent', ...over,
  });

  test('an unanswered question is shown with a box to answer it', async () => {
    const ui = await openSection(/ข้อความจากลูกค้า/, {
      '/stay/messages': { waiting: [message()], open: [], closed: [] },
    });
    const text = ui.text();

    assert.match(text, /พาหมาไปได้ไหมคะ/);
    assert.match(text, /รอคุณตอบ/);
    assert.ok(ui.find(/เขียนคำตอบ/), 'and somewhere to write the answer');
    ui.unmount();
  });

  /*
    An inquiry is not a reservation, and the console says so on every screen
    that shows one. A phone that drops the line is a phone that lets an
    operator believe they have just taken a booking.
  */
  test('IT SAYS A QUESTION IS NOT A BOOKING', async () => {
    const ui = await openSection(/ข้อความจากลูกค้า/, {
      '/stay/messages': { waiting: [message()], open: [], closed: [] },
    });
    assert.match(ui.text(), /ไม่ใช่การจอง/);
    ui.unmount();
  });

  /*
    Three lists, not two: an answered question still has something owed on it,
    and the console splits them the same way for the same reason.
  */
  test('AN ANSWERED QUESTION IS "IN PROGRESS", NOT "CLOSED"', async () => {
    const ui = await openSection(/ข้อความจากลูกค้า/, {
      '/stay/messages': {
        waiting: [],
        open: [message({ now: 'answered', answer: 'พาได้ครับ', quoteTHB: 1800 })],
        closed: [],
      },
    });
    const text = ui.text();

    assert.match(text, /กำลังติดตาม/);
    assert.match(text, /พาได้ครับ/, 'the answer they gave is kept on screen');
    assert.match(text, /1,800/, 'and so is the price they quoted');
    ui.unmount();
  });

  test('no questions reads as a fact, not as a failure', async () => {
    const ui = await openSection(/ข้อความจากลูกค้า/, {
      '/stay/messages': { waiting: [], open: [], closed: [] },
    });
    assert.match(ui.text(), /ยังไม่มีคำถาม/);
    ui.unmount();
  });
});

describe('the settings section', () => {
  const SETTINGS = {
    policies: null,
    blockers: ['policies', 'rate_plan'],
    published: false,
    info: {
      name: 'บ้านสวนสีชัง', description: '', province: 'ชลบุรี',
      propertyType: 'resort', photoCount: 2,
    },
  };

  test('it names what is still blocking publication, in Thai', async () => {
    const ui = await openSection(/ตั้งค่าที่พัก/, { '/stay/settings': SETTINGS });
    const text = ui.text();

    assert.match(text, /ยังต้องทำก่อนเผยแพร่/);
    assert.match(text, /นโยบายที่พัก/);
    assert.match(text, /แผนราคาของแต่ละห้อง/);
    assert.doesNotMatch(text, /rate_plan/, 'codes are translated, never shown raw');
    ui.unmount();
  });

  test('a published property says so', async () => {
    const ui = await openSection(/ตั้งค่าที่พัก/, {
      '/stay/settings': { ...SETTINGS, published: true, blockers: [] },
    });
    const text = ui.text();

    assert.match(text, /เผยแพร่แล้ว/);
    assert.match(text, /ไม่มีอะไรค้างแล้ว/);
    ui.unmount();
  });

  /*
    savePolicies refuses a partial set, and the form says why before the
    operator finds out by being refused.
  */
  test('THE POLICY FORM WARNS THAT A BLANK READS AS "NO RULE"', async () => {
    const ui = await openSection(/ตั้งค่าที่พัก/, { '/stay/settings': SETTINGS });
    const text = ui.text();

    assert.match(text, /ต้องกรอกให้ครบทุกข้อ/);
    for (const field of ['การยกเลิก', 'การชำระเงิน', 'เด็ก', 'เตียงเสริม', 'สัตว์เลี้ยง', 'การสูบบุหรี่', 'เงินมัดจำ']) {
      assert.ok(ui.find(new RegExp(field)), `there is a box for ${field}`);
    }
    ui.unmount();
  });

  test('policies already saved come back in the form, not as empty boxes', async () => {
    const ui = await openSection(/ตั้งค่าที่พัก/, {
      '/stay/settings': {
        ...SETTINGS,
        policies: {
          cancellation: 'ยกเลิกฟรี 7 วัน', payment: 'ชำระที่ที่พัก', children: 'เด็กต่ำกว่า 6 ขวบพักฟรี',
          extraBed: 'เตียงเสริม 500 บาท', pets: 'พาสัตว์เลี้ยงได้', smoking: 'ห้ามสูบในห้อง',
          deposit: 'มัดจำ 1000 บาท',
        },
      },
    });
    assert.match(ui.text(), /ยกเลิกฟรี 7 วัน/);
    ui.unmount();
  });
});
