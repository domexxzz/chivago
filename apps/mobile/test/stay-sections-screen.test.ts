import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { createElement as h } from 'react';

import { StayDeskScreen } from '../src/screens/StayDeskScreen.tsx';
import { mountScreen, server } from './interact.ts';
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

const CALENDAR = {
  total: {
    days: [
      { date: '2026-12-18', state: 'available', available: 3, totalRooms: 4 },
      { date: '2026-12-19', state: 'full', available: 0, totalRooms: 4 },
    ],
  },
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
  test('IT OFFERS EVERY SECTION THE CONSOLE SIDEBAR OFFERS', async () => {
    restore = server({ '/stay': DESK, '/stay/calendar': CALENDAR }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    const text = ui.text();

    for (const section of ['หน้าหลัก', 'การจอง', 'ห้องพัก', 'ราคาและห้องว่าง', 'ข้อความจากลูกค้า', 'ตั้งค่าที่พัก']) {
      assert.ok(text.includes(section), `"${section}" is on the bar`);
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

    for (const label of [/^แผนกต้อนรับ$/, /^สถานะห้อง$/, /^ทะเบียนผู้เข้าพัก$/, /^รายงาน$/]) {
      assert.ok(ui.find(label), `the row offers ${label.source}`);
    }
    ui.unmount();
  });

  test('the count of unanswered questions rides on the messages tab', async () => {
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
    assert.doesNotMatch(text, /ราคาและห้องว่าง/, 'and no sections they cannot use');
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

  test('it says plainly that rooms are added on a computer', async () => {
    const ui = await openSection(/ห้องพัก/, {
      '/stay/rooms': { rooms: [], today: '2026-12-18' },
    });
    assert.match(ui.text(), /คอมพิวเตอร์/, 'no silent dead end');
    ui.unmount();
  });
});

describe('the rates section', () => {
  test('a plan is shown against its room name, never a bare id', async () => {
    const ui = await openSection(/ราคาและห้องว่าง/, {
      '/stay/rates': {
        plans: [{
          id: 'rp-1', roomTypeId: 'rt-1', name: 'รวมอาหารเช้า',
          breakfastIncluded: true, includedGuests: 2, minNights: 1, maxNights: 14,
        }],
        roomNames: { 'rt-1': 'ห้องวิวทะเล' },
        calendar: CALENDAR,
        today: '2026-12-18',
      },
    });
    const text = ui.text();

    assert.match(text, /รวมอาหารเช้า/);
    assert.match(text, /ห้องวิวทะเล/, 'the plan names its room');
    assert.doesNotMatch(text, /rt-1/, 'and never shows the raw id');
    ui.unmount();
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
    takesBookings: false,
    bookingOpen: false,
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

/*
  PUBLISHED IS NOT THE SAME AS TAKING BOOKINGS, and the screen's job is to
  keep those two apart. Published means a traveller can find the rooms and
  ask about them; taking bookings means somebody here will be at the desk
  when one arrives. An operator who reads the first as the second has
  promised a stranger a room without knowing it.
*/
describe('the switch that opens the rooms to app bookings', () => {
  const SHUT = {
    policies: null,
    blockers: [],
    published: true,
    takesBookings: false,
    bookingOpen: true,
    info: {
      name: 'บ้านสวนสีชัง', description: '', province: 'ชลบุรี',
      propertyType: 'resort', photoCount: 2,
    },
  };

  test('a published property that was STOPPED says so, and offers one press back', async () => {
    const ui = await openSection(/ตั้งค่าที่พัก/, { '/stay/settings': SHUT });
    const text = ui.text();

    assert.match(text, /เผยแพร่แล้ว/, 'it is published');
    assert.match(text, /ยังไม่รับจอง/);
    assert.match(text, /คุณหยุดรับจองไว้/, 'it was a decision, not something left undone');
    assert.match(text, /ยังสอบถามได้/);
    ui.unmount();
  });

  test('there is nothing to tick anywhere on the screen', async () => {
    const ui = await openSection(/ตั้งค่าที่พัก/, { '/stay/settings': SHUT });
    const text = ui.text();

    assert.doesNotMatch(text, /เปิดดูการจองใหม่ทุกวัน/);
    assert.doesNotMatch(text, /ตรงกับที่ขายจริง/);
    ui.unmount();
  });

  test('an UNPUBLISHED property is told publishing is what opens the rooms', async () => {
    const ui = await openSection(/ตั้งค่าที่พัก/, {
      '/stay/settings': { ...SHUT, published: false, blockers: ['policies'] },
    });
    const text = ui.text();

    assert.match(text, /เผยแพร่ที่พักก่อน แล้วห้องจะเปิดให้จองทันที/);
    ui.unmount();
  });

  test('a property already taking bookings is offered the way back out', async () => {
    const ui = await openSection(/ตั้งค่าที่พัก/, {
      '/stay/settings': { ...SHUT, takesBookings: true },
    });
    const text = ui.text();

    assert.match(text, /เปิดรับจอง/);
    assert.match(text, /หยุดรับจอง/, 'closing again is one press away');
    assert.doesNotMatch(text, /ยังกดจองไม่ได้/);
    ui.unmount();
  });

  /*
    The property's switch is one of two. While ChivarGo's own is off nobody can
    book anywhere, and a hotel told "guests can book here now" will tell its
    guests the same.
  */
  test('WHILE IN-APP BOOKING IS OFF, nobody is told that guests can book', async () => {
    const ui = await openSection(/ตั้งค่าที่พัก/, {
      '/stay/settings': { ...SHUT, takesBookings: true, bookingOpen: false },
    });
    const text = ui.text();

    assert.match(text, /รอเปิดระบบจอง/);
    assert.match(text, /ระบบจองในแอพยังไม่เปิด/);
    assert.doesNotMatch(text, /จองห้องที่นี่ได้แล้ว/);
    assert.match(text, /หยุดรับจอง/, 'their own switch still works');
    ui.unmount();
  });

  test('and an unpublished property is not promised bookings straight away', async () => {
    const ui = await openSection(/ตั้งค่าที่พัก/, {
      '/stay/settings': { ...SHUT, published: false, blockers: ['policies'], bookingOpen: false },
    });
    const text = ui.text();

    assert.match(text, /เผยแพร่ที่พักก่อน/);
    assert.doesNotMatch(text, /เปิดให้จองทันที/);
    ui.unmount();
  });
});
