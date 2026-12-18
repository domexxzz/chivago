import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { createElement as h } from 'react';

import { StayDeskScreen } from '../src/screens/StayDeskScreen.tsx';
import { mountScreen, refuses, server, settle } from './interact.ts';
import { __setLocaleForTests } from '../src/i18n/locale.ts';

/*
  RUNNING THE HOTEL, FROM THE SECTION BAR.

  Same approach as stay-sections-screen: mount the real screen, press the real
  chip, read what an operator would read. Thai, because that is the language
  the people this was built for use it in.

  What these are really guarding is the gap between a screen that LOOKS like a
  front desk and one somebody can work a morning from. A card that draws a
  guest's name but whose check-in button does nothing passes a render test and
  fails the only test that matters.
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
  counts: { confirmed: 2, inHouse: 1, occupancy: 25, roomsOnSale: 1, roomsTotal: 1, waitingNights: 0 },
  stays: [], today: '2026-12-18', suggestedName: 'บ้านสวนสีชัง',
};

const CALENDAR = { total: { days: [] }, byRoomType: [] };

function entry(over: Record<string, unknown> = {}) {
  return {
    reservationId: 'r-1', reference: 'CHV-001', guestName: 'สมชาย',
    guestPhone: '0812345678', roomNumber: '', roomTypeId: 'rt-1',
    roomTypeName: 'ห้องวิวทะเล', checkInDate: '2026-12-18', checkOutDate: '2026-12-20',
    adults: 2, children: 0, rooms: 1, totalTHB: 3600, status: 'confirmed',
    source: 'manual', state: 'arrival', checkedInAt: null, checkedOutAt: null,
    note: '', assignedRooms: [], paidTHB: 0, paymentState: 'unpaid',
    ...over,
  };
}

const UNPAID_FOLIO = {
  totalTHB: 3600, paidTHB: 0, refundedTHB: 0, dueTHB: 3600, state: 'unpaid', entries: [],
};

function unit(over: Record<string, unknown> = {}) {
  return {
    id: 'u-1', roomNumber: '101', floor: '1', roomTypeId: 'rt-1',
    roomTypeName: 'ห้องวิวทะเล', status: 'active', housekeeping: 'ready', note: '',
    ...over,
  };
}

async function openSection(label: RegExp, routes: Record<string, unknown>) {
  restore = server({ '/stay': DESK, '/stay/calendar': CALENDAR, ...routes }).restore;
  const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
  await ui.press(label);
  return ui;
}

/* ------------------------------------------------------------- front desk */

describe('the front desk', () => {
  const day = (over: Record<string, unknown> = {}) => ({
    day: '2026-12-18', date: '2026-12-18',
    arrivals: [entry()], departures: [], inHouse: [],
    awaitingCheckIn: 1, awaitingCheckOut: 0,
    ...over,
  });

  test('it shows who is due and offers to check them in', async () => {
    const ui = await openSection(/^แผนกต้อนรับ$/, {
      '/stay/front-desk': day(), '/stay/folio': UNPAID_FOLIO,
    });

    const text = ui.text();
    assert.match(text, /สมชาย/, 'the guest is named');
    assert.match(text, /ห้องวิวทะเล/, 'and what they booked');
    assert.ok(ui.find(/^เช็กอิน$/), 'with a way to check them in');
    ui.unmount();
  });

  /*
    The commonest mistake a desk screen makes: drawing a check-out button for
    somebody who has not arrived. The guest's position in their stay, not the
    booking's status, decides which buttons exist.
  */
  test('A GUEST WHO HAS NOT ARRIVED IS NOT OFFERED CHECK-OUT', async () => {
    const ui = await openSection(/^แผนกต้อนรับ$/, {
      '/stay/front-desk': day(), '/stay/folio': UNPAID_FOLIO,
    });

    assert.ok(ui.find(/^เช็กอิน$/), 'check-in is offered');
    assert.equal(ui.find(/^เช็กเอาต์$/), undefined, 'check-out is not');
    ui.unmount();
  });

  test('a guest already in the room is offered check-out, and the undo', async () => {
    const ui = await openSection(/^แผนกต้อนรับ$/, {
      '/stay/front-desk': day({
        arrivals: [],
        inHouse: [entry({ status: 'checked_in', state: 'in_house', checkedInAt: '2026-12-18T07:00:00.000Z' })],
        awaitingCheckIn: 0,
      }),
      '/stay/folio': UNPAID_FOLIO,
    });

    assert.ok(ui.find(/^เช็กเอาต์$/));
    assert.ok(ui.find(/^ยกเลิกเช็กอิน$/), 'a mis-press can be undone');
    assert.equal(ui.find(/^เช็กอิน$/), undefined, 'and they are not offered it twice');
    ui.unmount();
  });

  test('a quiet day says so rather than drawing an empty desk', async () => {
    const ui = await openSection(/^แผนกต้อนรับ$/, {
      '/stay/front-desk': day({ arrivals: [], awaitingCheckIn: 0 }),
    });
    assert.match(ui.text(), /วันนี้ไม่มีใครเข้าออก/);
    ui.unmount();
  });

  /*
    A desk is worked in a hurry. A button that silently does nothing when the
    server refuses gets pressed again, and again.
  */
  test('A REFUSED CHECK-IN PUTS THE SERVER\'S OWN REASON ON SCREEN', async () => {
    const stub = server({
      '/stay': DESK, '/stay/calendar': CALENDAR,
      '/stay/front-desk': day(), '/stay/folio': UNPAID_FOLIO,
      '/stay/check-in': refuses('ROOM_TAKEN', 'ห้อง 101 ยังไม่ว่าง'),
    });
    restore = stub.restore;
    const ui = await mountScreen(h(StayDeskScreen, { onBack: noop, onOpenAccount: noop }));
    await ui.press(/^แผนกต้อนรับ$/);
    await ui.press(/^เช็กอิน$/);
    await settle();

    assert.match(ui.text(), /ห้อง 101 ยังไม่ว่าง/);
    ui.unmount();
  });
});

/* ------------------------------------------------------------------ folio */

describe('a booking\'s bill', () => {
  const day = {
    day: '2026-12-18', date: '2026-12-18',
    arrivals: [entry()], departures: [], inHouse: [],
    awaitingCheckIn: 1, awaitingCheckOut: 0,
  };

  test('it says what is owed and offers to write down a payment', async () => {
    const ui = await openSection(/^แผนกต้อนรับ$/, {
      '/stay/front-desk': day, '/stay/folio': UNPAID_FOLIO,
    });

    assert.match(ui.text(), /ค้างชำระ/);
    assert.ok(ui.find(/^บันทึกการรับเงิน$/));
    ui.unmount();
  });

  /*
    This writes a note about money that changed hands somewhere else. Saying so
    where the money is entered is the only place it cannot be missed.
  */
  test('IT SAYS ON THE SCREEN THAT IT IS NOT TAKING PAYMENT', async () => {
    const ui = await openSection(/^แผนกต้อนรับ$/, {
      '/stay/front-desk': day, '/stay/folio': UNPAID_FOLIO,
    });
    assert.match(ui.text(), /ไม่ใช่การรับชำระเงินในแอป/);
    ui.unmount();
  });

  /*
    A booking written at the desk arrives with no price. Showing "0 ฿ owed"
    would read as settled, which is the opposite of the truth.
  */
  test('AN UNPRICED BOOKING ASKS FOR A PRICE, IT DOES NOT READ AS PAID', async () => {
    const ui = await openSection(/^แผนกต้อนรับ$/, {
      '/stay/front-desk': day,
      '/stay/folio': { ...UNPAID_FOLIO, totalTHB: null, dueTHB: 0 },
    });

    assert.match(ui.text(), /ยังไม่ได้ตั้งราคา/);
    assert.ok(ui.find(/^ตั้งราคา$/), 'and asks for one');
    assert.equal(ui.find(/^บันทึกการรับเงิน$/), undefined, 'with nothing to collect against yet');
    ui.unmount();
  });
});

/* ------------------------------------------------------- board & cleaning */

describe('the room board', () => {
  test('it lists the rooms and what each one is doing', async () => {
    const ui = await openSection(/^สถานะห้อง$/, {
      '/stay/board': {
        day: '2026-12-18',
        board: [
          { unit: unit(), state: 'available', guest: null },
          {
            unit: unit({ id: 'u-2', roomNumber: '102' }),
            state: 'occupied',
            guest: {
              reservationId: 'r-1', reference: 'CHV-001', guestName: 'สมชาย',
              checkInDate: '2026-12-18', checkOutDate: '2026-12-20', status: 'checked_in',
            },
          },
        ],
        cleaning: [],
      },
    });

    const text = ui.text();
    assert.match(text, /101/);
    assert.match(text, /ว่าง/, 'the free one says so');
    assert.match(text, /มีคนพัก/, 'and the taken one says who is in it');
    assert.match(text, /สมชาย/);
    ui.unmount();
  });

  /*
    The queue exists to answer one question before breakfast: which of these
    has somebody arriving today. A flat list of dirty rooms does not answer it.
  */
  test('THE CLEANING QUEUE MARKS THE ROOMS SOMEBODY ARRIVES INTO TODAY', async () => {
    const ui = await openSection(/^สถานะห้อง$/, {
      '/stay/board': {
        day: '2026-12-18',
        board: [],
        cleaning: [
          { unit: unit({ housekeeping: 'cleaning' }), arrivingToday: null },
          {
            unit: unit({ id: 'u-2', roomNumber: '102', housekeeping: 'cleaning' }),
            arrivingToday: {
              reservationId: 'r-2', reference: 'CHV-002', guestName: 'สมหญิง',
              checkInDate: '2026-12-18', checkOutDate: '2026-12-19', status: 'confirmed',
            },
          },
        ],
      },
    });

    assert.match(ui.text(), /มีคนเข้าพักวันนี้/);
    ui.unmount();
  });

  test('a clean room can be sent to be cleaned, and a dirty one marked done', async () => {
    const ui = await openSection(/^สถานะห้อง$/, {
      '/stay/board': {
        day: '2026-12-18',
        board: [
          { unit: unit(), state: 'available', guest: null },
          {
            unit: unit({ id: 'u-2', roomNumber: '102', housekeeping: 'cleaning' }),
            state: 'cleaning', guest: null,
          },
        ],
        cleaning: [],
      },
    });

    assert.ok(ui.find(/^ส่งทำความสะอาด$/), 'the ready room can be sent');
    assert.ok(ui.find(/^สะอาดแล้ว$/), 'the dirty one can be finished');
    ui.unmount();
  });

  test('with no numbered rooms it says where they are added', async () => {
    const ui = await openSection(/^สถานะห้อง$/, {
      '/stay/board': { day: '2026-12-18', board: [], cleaning: [] },
    });
    assert.match(ui.text(), /เพิ่มเลขห้องได้ที่คอมพิวเตอร์/);
    ui.unmount();
  });
});

/* ---------------------------------------------------------------- reports */

describe('the reports', () => {
  const DASHBOARD = {
    day: '2026-12-18', date: '2026-12-18', arrivals: 2, departures: 1, inHouse: 3,
    awaitingCheckIn: 2, roomsDirty: 1, roomsOutOfService: 0, occupancyPct: 75,
    monthRevenueTHB: 120_000, monthCollectedTHB: 90_000, monthOutstandingTHB: 30_000,
    monthOccupancyPct: 62, pending: 1,
  };
  const REPORT = {
    span: { from: '2026-11-18', to: '2026-12-18' },
    nights: 30, roomNightsSold: 74, roomNightsAvailable: 120, occupancyPct: 62,
    revenueTHB: 120_000, collectedTHB: 90_000, outstandingTHB: 30_000,
    adrTHB: 1621, revparTHB: 1000,
    byRoomType: [{ label: 'ห้องวิวทะเล', roomNights: 74, revenueTHB: 120_000 }],
    bySource: [{ label: 'manual', roomNights: 74, revenueTHB: 120_000 }],
  };

  test('today and the month are both answered', async () => {
    const ui = await openSection(/^รายงาน$/, {
      '/stay/dashboard': DASHBOARD, '/stay/report': REPORT,
    });

    const text = ui.text();
    assert.match(text, /75%/, 'today\'s occupancy');
    assert.match(text, /62%/, 'and the month\'s');
    assert.match(text, /30,000/, 'with what is still to come in');
    ui.unmount();
  });

  /*
    ADR and RevPAR are the two numbers a hotel is judged on and the two most
    often taken for the same thing. A strong ADR on a near-empty hotel is a
    bad month, and only RevPAR says so - so neither is shown bare.
  */
  test('ADR AND REVPAR EACH CARRY A LINE SAYING WHAT THEY MEAN', async () => {
    const ui = await openSection(/^รายงาน$/, {
      '/stay/dashboard': DASHBOARD, '/stay/report': REPORT,
    });

    const text = ui.text();
    assert.match(text, /ราคาเฉลี่ยต่อห้องที่ขายได้/);
    assert.match(text, /ไม่ว่าขายได้หรือไม่/);
    ui.unmount();
  });

  test('it breaks the month down by room type and by where bookings came from', async () => {
    const ui = await openSection(/^รายงาน$/, {
      '/stay/dashboard': DASHBOARD, '/stay/report': REPORT,
    });

    const text = ui.text();
    assert.match(text, /แยกตามประเภทห้อง/);
    assert.match(text, /มาจากช่องทางไหน/);
    ui.unmount();
  });
});

/* ------------------------------------------------------------- guest book */

describe('the guest book', () => {
  test('it names everyone and marks the ones who have been before', async () => {
    const ui = await openSection(/^ทะเบียนผู้เข้าพัก$/, {
      '/stay/guests': {
        guests: [
          {
            key: '0812345678', name: 'สมชาย', phone: '0812345678', email: '',
            stays: 3, nights: 7, spentTHB: 21_000,
            firstStay: '2026-01-02', lastStay: '2026-12-18', returning: true,
          },
          {
            key: '0899999999', name: 'สมหญิง', phone: '0899999999', email: '',
            stays: 1, nights: 2, spentTHB: 3600,
            firstStay: '2026-12-18', lastStay: '2026-12-18', returning: false,
          },
        ],
      },
    });

    const text = ui.text();
    assert.match(text, /สมชาย/);
    assert.match(text, /สมหญิง/);
    assert.match(text, /เคยมาแล้ว/, 'the returning guest is flagged');
    ui.unmount();
  });

  /*
    What a guest has PAID, not what they were quoted. A guest book that counts
    unpaid quotes as spend tells an owner their best customer is whoever
    cancels most expensively.
  */
  test('SPEND IS WHAT CAME IN, AND IS LABELLED AS SUCH', async () => {
    const ui = await openSection(/^ทะเบียนผู้เข้าพัก$/, {
      '/stay/guests': {
        guests: [{
          key: '0812345678', name: 'สมชาย', phone: '0812345678', email: '',
          stays: 2, nights: 4, spentTHB: 7200,
          firstStay: '2026-10-01', lastStay: '2026-12-18', returning: true,
        }],
      },
    });

    assert.match(ui.text(), /จ่ายรวม 7,200 ฿/);
    ui.unmount();
  });

  test('an empty book says so, with the search still there', async () => {
    const ui = await openSection(/^ทะเบียนผู้เข้าพัก$/, { '/stay/guests': { guests: [] } });

    assert.match(ui.text(), /ยังไม่มีผู้เข้าพัก/);
    assert.ok(ui.find(/ค้นหาจากชื่อหรือเบอร์/), 'the search box does not vanish with the results');
    ui.unmount();
  });
});
