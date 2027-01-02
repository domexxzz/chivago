import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { createElement as h } from 'react';

import { StayDeskScreen } from '../src/screens/StayDeskScreen.tsx';
import { mountScreen, server, settle } from './interact.ts';
import { __setLocaleForTests } from '../src/i18n/locale.ts';

const noop = () => {};
let restore = noop;

// The desk is read in Thai by the people it was built for.
beforeEach(() => { __setLocaleForTests('th'); });
afterEach(() => { __setLocaleForTests('en'); restore(); restore = noop; });

const EMPTY = {
  property: null, rooms: [], blockers: [], blockerStep: {},
  counts: { confirmed: 0, inHouse: 0, occupancy: null, roomsOnSale: 0, roomsTotal: 0, waitingNights: 0 },
  stays: [], today: '2026-12-18', suggestedName: '',
};

const room = (over: Record<string, unknown> = {}) => ({
  roomTypeId: 'rt-1', name: 'ห้องวิวทะเล', totalRooms: 4, roomCountVerified: true,
  sellable: false, needsRatePlan: false, needsOpenNights: false, needsPublish: false,
  openNights: 0, openUntil: null, ...over,
});

const desk = (over: Record<string, unknown> = {}) => ({
  ...EMPTY,
  property: {
    id: 'p-1', nameTh: 'บ้านสวนสีชัง', nameEn: 'Baan Suan Sichang',
    propertyType: 'resort', status: 'draft', province: 'ชลบุรี',
  },
  ...over,
});

describe('the stay desk on the first day', () => {
  test('AN OPERATOR WITH NO PROPERTY IS OFFERED ONE, NOT SHOWN AN ERROR', async () => {
    restore = server({ '/stay': EMPTY }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    const text = ui.text();

    assert.match(text, /เปิดที่พักของคุณ/);
    assert.match(text, /ชื่อที่พัก/);
    assert.match(text, /โรงแรม/, 'the kinds of place are offered');
    assert.match(text, /รีสอร์ต/);
    assert.doesNotMatch(text, /การจองยืนยันแล้ว/, 'and no empty dashboard is shown');
    ui.unmount();
  });

  /*
    They typed this name at sign-up. An empty box here asks the same question
    four screens later, which is what sent us back to this screen.
  */
  test('THE NAME FROM SIGN-UP IS ALREADY FILLED IN, NOT ASKED FOR AGAIN', async () => {
    restore = server({ '/stay': { ...EMPTY, suggestedName: 'บ้านสวนสีชัง' } }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    const text = ui.text();

    assert.match(text, /บ้านสวนสีชัง/, 'the name they already gave is on the screen');
    assert.match(text, /ชื่อจากตอนสมัคร/, 'and it says where it came from, so it reads as editable');
    assert.match(text, /เลือกแค่ว่าเป็นที่พักแบบไหน/, 'all that is left to choose is the kind of place');
    ui.unmount();
  });

  test('with no name from sign-up it simply asks, with no stray explanation', async () => {
    restore = server({ '/stay': EMPTY }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    assert.doesNotMatch(ui.text(), /ชื่อจากตอนสมัคร/);
    ui.unmount();
  });
});

describe('an operator is never stranded', () => {
  /*
    A business account has no tab bar, so this button is the only way to their
    own account and to signing out. If it ever disappears, an operator who
    signs in on a new phone can never sign out of it again.
  */
  test('THE WAY TO THEIR OWN ACCOUNT IS ALWAYS ON THE SCREEN', async () => {
    restore = server({ '/stay': EMPTY }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    assert.ok(ui.find(/บัญชีของฉัน/), 'the account control is reachable on the empty desk');
    ui.unmount();

    restore();
    restore = server({ '/stay': desk() }).restore;
    const withProperty = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    assert.ok(withProperty.find(/บัญชีของฉัน/), 'and on a desk with a property');
    withProperty.unmount();
  });
});

describe('the stay desk once there is a property', () => {
  test('it leads with the name and whether the place can be booked', async () => {
    restore = server({ '/stay': desk() }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    const text = ui.text();

    assert.match(text, /บ้านสวนสีชัง/);
    assert.match(text, /ชลบุรี/);
    assert.match(text, /ยังจองไม่ได้/, 'a draft property says so plainly');
    ui.unmount();
  });

  const said = async (over: Record<string, unknown>, status = 'published'): Promise<string> => {
    restore = server({ '/stay': desk({ property: { ...desk().property, status }, blockers: [], ...over }) }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    const text = ui.text();
    ui.unmount();
    return text;
  };

  test('a published property reads as bookable', async () => {
    assert.match(await said({ takesBookings: true, bookingOpen: true }), /จองได้แล้ว/);
  });

  test('BUT NOT WHILE IN-APP BOOKING IS OFF, WHEN NOBODY CAN BOOK ANYWHERE', async () => {
    const text = await said({ takesBookings: true, bookingOpen: false });
    assert.match(text, /รอเปิดระบบจอง/);
    assert.doesNotMatch(text, /จองได้แล้ว/);
  });

  test('nor after the property stopped taking bookings', async () => {
    const text = await said({ takesBookings: false, bookingOpen: true });
    assert.match(text, /หยุดรับจองอยู่/);
    assert.doesNotMatch(text, /จองได้แล้ว/);
  });

  test('a finished draft is promised bookings only when booking is open', async () => {
    assert.match(await said({ bookingOpen: true }, 'draft'), /กดเผยแพร่เพื่อเริ่มรับจอง/);
    const text = await said({ bookingOpen: false }, 'draft');
    assert.match(text, /ข้อมูลครบแล้ว/);
    assert.doesNotMatch(text, /เพื่อเริ่มรับจอง/);
  });

  /*
    The question this whole screen exists to answer: everything is filled in and
    the rooms still will not sell. Each blocker is named, in Thai, with the step
    that fixes it.
  */
  test('IT NAMES WHAT IS BLOCKING THE ROOMS, AND WHICH STEP FIXES IT', async () => {
    restore = server({
      '/stay': desk({
        blockers: ['rate_plan', 'policies'],
        blockerStep: { rate_plan: 5, policies: 6 },
      }),
    }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    const text = ui.text();

    assert.match(text, /สิ่งที่ยังต้องทำ/);
    assert.match(text, /เพิ่มแพ็กเกจราคา/);
    assert.match(text, /กรอกนโยบายของที่พัก/);
    assert.match(text, /ขั้นตอนที่ 5/);
    assert.match(text, /ขั้นตอนที่ 6/);
    ui.unmount();
  });

  test('with nothing left to do it says so instead of showing an empty list', async () => {
    restore = server({ '/stay': desk({ blockers: [] }) }).restore;
    assert.match((await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }))).text(), /ข้อมูลครบแล้ว/);
  });

  test('EACH ROOM SAYS THE FIRST THING STOPPING IT, NOT JUST THAT IT IS STUCK', async () => {
    restore = server({
      '/stay': desk({
        rooms: [
          room({ roomTypeId: 'a', name: 'ห้องเตียงคู่', needsRatePlan: true }),
          room({ roomTypeId: 'b', name: 'ห้องครอบครัว', needsOpenNights: true }),
          room({ roomTypeId: 'c', name: 'ห้องวิวทะเล', needsPublish: true, openNights: 90 }),
          room({ roomTypeId: 'd', name: 'ห้องสวน', roomCountVerified: false }),
        ],
        counts: { ...EMPTY.counts, roomsOnSale: 0, roomsTotal: 4 },
      }),
    }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    const text = ui.text();

    assert.match(text, /ยังไม่ได้ตั้งราคา/);
    assert.match(text, /ยังไม่ได้เปิดคืนขาย/);
    assert.match(text, /รอเผยแพร่ที่พักก่อน/);
    assert.match(text, /ยังไม่ได้ยืนยันจำนวนห้อง/);
    assert.match(text, /เปิดไว้ 90 คืน/, 'nights already opened are still counted on a stuck room');
    ui.unmount();
  });

  test('a sellable room reads as on sale', async () => {
    restore = server({
      '/stay': desk({
        rooms: [room({ sellable: true, openNights: 90, openUntil: '2027-03-17' })],
        counts: { ...EMPTY.counts, roomsOnSale: 1, roomsTotal: 1 },
      }),
    }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    const text = ui.text();
    assert.match(text, /เปิดขายอยู่/);
    assert.match(text, /2027-03-17/);
    ui.unmount();
  });

  /*
    A percentage worked out from an unconfirmed room count is a number nobody
    should act on. The console learned this the hard way; the app must not
    reinvent it.
  */
  test('OCCUPANCY IS BLANK, NOT ZERO, WHEN NO ROOM COUNT IS CONFIRMED', async () => {
    restore = server({
      '/stay': desk({ counts: { ...EMPTY.counts, occupancy: null }, rooms: [room({ roomCountVerified: false })] }),
    }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    const text = ui.text();
    assert.match(text, /ยืนยันจำนวนห้องก่อน/);
    assert.doesNotMatch(text, /0%/, 'no percentage is invented from an unconfirmed count');
    ui.unmount();
  });

  test('it shows who is in house and who is coming', async () => {
    restore = server({
      '/stay': desk({
        counts: { ...EMPTY.counts, confirmed: 2, inHouse: 1, occupancy: 25 },
        stays: [{
          id: 's-1', roomTypeName: 'ห้องวิวทะเล', guestName: 'สมชาย ใจดี', guestPhone: '0812345678',
          roomNumber: '101', checkInDate: '2026-12-17', checkOutDate: '2026-12-20',
          adults: 2, children: 0, rooms: 1, status: 'checked_in', reference: 'ABC123', totalTHB: 5400,
        }],
      }),
    }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    const text = ui.text();

    assert.match(text, /สมชาย ใจดี/);
    assert.match(text, /2026-12-17/);
    assert.match(text, /101/);
    assert.match(text, /เช็กอินแล้ว/);
    assert.match(text, /25%/);
    ui.unmount();
  });

  test('with no bookings it says so rather than showing nothing', async () => {
    restore = server({ '/stay': desk({ stays: [] }) }).restore;
    assert.match((await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }))).text(), /ยังไม่มีการจอง/);
  });
});

/*
  THE BLOCKER LIST IS A SET OF DOORS, NOT A SET OF SENTENCES.

  Naming the fault and hiding the remedy is the original complaint -
  "ตั้งหมดแล้วก็ยังจองไม่ได้" - repeated one level up: the dashboard agreed that
  the rooms had no price and then left the owner to guess which of ten
  sections held the prices. Each line now goes where it is fixed.
*/
describe('getting from the blocker to the fix', () => {
  const RATES = { plans: [], roomNames: {}, calendar: { total: { days: [] } }, today: '2026-12-18' };
  const ROOMS = { rooms: [], today: '2026-12-18' };
  const SETTINGS = {
    info: { name: 'บ้านสวนสีชัง', province: 'ชลบุรี', photoCount: 0 },
    published: false, takesBookings: false, bookingOpen: false, blockers: ['policies'], policies: null,
  };

  const deskWith = (blockers: string[]) => server({
    '/stay': desk({ blockers, blockerStep: {} }),
    '/stay/rates': RATES,
    '/stay/rooms': ROOMS,
    '/stay/settings': SETTINGS,
  });

  /*
    WHICH SECTION IS OPEN, read off the bar rather than off the page.

    Asserting on the section's own heading looked right and proved nothing:
    every section's title is also the word on its chip, and all ten chips are
    on screen at all times now that the bar wraps. So a test that looked for
    "ราคาและห้องว่าง" passed whether or not the press had gone anywhere. The
    selected chip is the one thing that moves.
  */
  const openSectionName = (ui: { find: (l: RegExp) => { props: Record<string, unknown> } | undefined }) => {
    for (const [name, label] of Object.entries({
      desk: /^หน้าหลัก$/, frontdesk: /^แผนกต้อนรับ$/, board: /^สถานะห้อง$/, bookings: /^การจอง$/,
      rooms: /^ห้องพัก$/, rates: /^ราคาและห้องว่าง$/, guests: /^ทะเบียนผู้เข้าพัก$/,
      messages: /^ข้อความจากลูกค้า/, reports: /^รายงาน$/, settings: /^ตั้งค่าที่พัก$/,
    })) {
      const chip = ui.find(label);
      const state = chip?.props.accessibilityState as { selected?: boolean } | undefined;
      if (state?.selected) return name;
    }
    return 'none';
  };

  test('every blocker says it can be pressed, rather than only naming the fault', async () => {
    restore = deskWith(['rate_plan', 'policies']).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));

    assert.match(ui.text(), /กดเพื่อไปแก้/);
    assert.ok(ui.find(/เพิ่มแพ็กเกจราคา.*กดเพื่อไปแก้/), 'the price line is a button');
    assert.ok(ui.find(/กรอกนโยบายของที่พัก.*กดเพื่อไปแก้/), 'and so is the policy line');
    ui.unmount();
  });

  test('A PRICE BLOCKER OPENS THE PRICES, not some other section', async () => {
    restore = deskWith(['rate_plan']).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));

    assert.equal(openSectionName(ui), 'desk', 'it starts on the dashboard');
    await ui.press(/เพิ่มแพ็กเกจราคา.*กดเพื่อไปแก้/);
    await settle();

    assert.equal(openSectionName(ui), 'rates');
    assert.doesNotMatch(ui.text(), /สิ่งที่ยังต้องทำ/, 'and the dashboard is behind it');
    ui.unmount();
  });

  test('a room blocker opens the rooms', async () => {
    restore = deskWith(['no_room_type']).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));

    await ui.press(/เพิ่มห้องพักอย่างน้อย.*กดเพื่อไปแก้/);
    await settle();

    assert.equal(openSectionName(ui), 'rooms');
    ui.unmount();
  });

  test('a policy blocker opens the settings, where policies really are editable', async () => {
    restore = deskWith(['policies']).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));

    await ui.press(/กรอกนโยบายของที่พัก.*กดเพื่อไปแก้/);
    await settle();

    assert.equal(openSectionName(ui), 'settings');
    ui.unmount();
  });

  /*
    description, location and property_photo are console-only today. Sending
    them to settings is still right, because that page says so in those words
    - which is more than the dashboard could tell them.
  */
  test('a console-only blocker still lands somewhere that explains itself', async () => {
    restore = deskWith(['description']).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));

    await ui.press(/เขียนคำอธิบายที่พัก.*กดเพื่อไปแก้/);
    await settle();

    assert.equal(openSectionName(ui), 'settings');
    assert.match(ui.text(), /คอมพิวเตอร์/, 'and that page is the one that says where it is done');
    ui.unmount();
  });

  test('with nothing blocking, there is nothing to press', async () => {
    restore = deskWith([]).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));

    assert.doesNotMatch(ui.text(), /กดเพื่อไปแก้/);
    ui.unmount();
  });
});

/*
  THE SECTION BAR SHOWS ALL TEN SECTIONS AT ONCE.

  It used to scroll sideways, which on a phone meant about three were visible
  and the last - "ตั้งค่าที่พัก" - could only be found by dragging the row and
  reading as it went past.
*/
describe('the section bar', () => {
  test('every section is on screen, the last one included', async () => {
    restore = server({ '/stay': desk({}) }).restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));

    for (const label of [
      /^หน้าหลัก$/, /^แผนกต้อนรับ$/, /^สถานะห้อง$/, /^การจอง$/, /^ห้องพัก$/,
      /^ราคาและห้องว่าง$/, /^ทะเบียนผู้เข้าพัก$/, /^ข้อความจากลูกค้า/, /^รายงาน$/, /^ตั้งค่าที่พัก$/,
    ]) {
      assert.ok(ui.find(label), `${label} is reachable without scrolling sideways`);
    }
    ui.unmount();
  });
});
