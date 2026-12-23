/**
 * The four things every kind of business is asked for, on the two screens an
 * operator can land on.
 *
 * THE BUG THESE PIN. A hotel signing up landed on the booking desk, which
 * listed six things to set up before rooms could be sold and said nothing at
 * all about being found. A reasonable person read that as "nobody can see me
 * until this list is empty", which was never true: the public listing is a
 * separate thing, lives in a separate table, and goes live the moment it is
 * switched on. Weeks of setup happened before anyone was told the place
 * existed.
 *
 * So both screens now carry the same card, built from the same four steps in
 * core, and the booking list says out loud that it is about bookings.
 */

import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createElement as h } from 'react';
import { ShopManageScreen } from '../src/screens/ShopManageScreen.tsx';
import { StayDeskScreen } from '../src/screens/StayDeskScreen.tsx';
import { ShopProfileScreen } from '../src/screens/ShopProfileScreen.tsx';
import { mountScreen, server } from './interact.ts';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { resetControl } from './stubs/native.mjs';

beforeEach(() => { __setLocaleForTests('th'); resetControl(); });
afterEach(() => { __setLocaleForTests('en'); resetControl(); });

const shop = (over: Record<string, unknown> = {}) => ({
  id: 'shop-1',
  name: 'บ้านสวนสีชัง',
  category: 'ที่พัก',
  areaKey: 'sichang',
  description: 'บ้านพักริมทะเลเงียบสงบ มีจักรยานให้ยืมฟรีทุกห้อง',
  address: '44/2 ถนนอัษฎางค์',
  lat: 13.16,
  lng: 100.81,
  phone: '038216123',
  email: '',
  openingHours: '',
  amenities: [],
  active: true,
  rating: null,
  reviewCount: 0,
  coverUrl: '/shops/media/cover-1',
  guideProfilePhotoUrl: null,
  owner: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
  serviceType: 'business',
  guideLanguages: [],
  guideSkills: [],
  guideTourStyles: [],
  lineId: 'baansuan',
  guideStatus: 'not_required',
  hasGuideDocument: false,
  ...over,
});

const deskView = (over: Record<string, unknown> = {}) => ({
  property: {
    id: 'p-1', nameTh: 'ตาต้า โฮเทล', nameEn: 'Tata Hotel',
    propertyType: 'hotel', status: 'draft', province: 'ชลบุรี',
  },
  rooms: [],
  blockers: ['description', 'no_room_type'],
  blockerStep: { description: 1, no_room_type: 4 },
  counts: { confirmed: 0, inHouse: 0, occupancy: null, roomsOnSale: 0, roomsTotal: 0, waitingNights: 0 },
  stays: [],
  today: '2026-12-19',
  suggestedName: 'ตาต้า โฮเทล',
  ...over,
});

describe('the hotel desk says who can see the property', () => {
  it('tells an operator with no listing that travellers cannot find them, and offers to make one', async () => {
    const net = server({ 'GET /stay': deskView(), 'GET /shops': [] });
    try {
      let promoted = 0;
      const ui = await mountScreen(h(StayDeskScreen, {
        onBack: () => {}, onOpenAccount: () => {}, onPromote: () => { promoted += 1; },
      }));

      assert.match(ui.text(), /ยังไม่มีหน้าร้านในแอป/);
      assert.match(ui.text(), /สร้างหน้าร้านของฉัน/);
      await ui.press('สร้างหน้าร้านของฉัน');
      assert.equal(promoted, 1);
      ui.unmount();
    } finally { net.restore(); }
  });

  it('tells an operator who HAS a live listing that travellers already find them', async () => {
    /*
      The sentence that was missing. The property below is still a draft with
      two booking blockers, and travellers can already see it.
    */
    const net = server({ 'GET /stay': deskView(), 'GET /shops': [shop()] });
    try {
      const ui = await mountScreen(h(StayDeskScreen, {
        onBack: () => {}, onOpenAccount: () => {},
      }));

      assert.match(ui.text(), /นักท่องเที่ยวเห็นร้านของคุณแล้ว|โปรไฟล์ครบถ้วนแล้ว/);
      assert.doesNotMatch(ui.text(), /ยังไม่มีหน้าร้านในแอป/);
      ui.unmount();
    } finally { net.restore(); }
  });

  it('says the booking list is about bookings, not about being found', async () => {
    const net = server({ 'GET /stay': deskView(), 'GET /shops': [shop()] });
    try {
      const ui = await mountScreen(h(StayDeskScreen, {
        onBack: () => {}, onOpenAccount: () => {},
      }));

      assert.match(ui.text(), /สิ่งที่ยังต้องทำก่อนเริ่มรับจอง/);
      assert.match(ui.text(), /ไม่ได้ทำให้นักท่องเที่ยวหาคุณไม่เจอ/);
      ui.unmount();
    } finally { net.restore(); }
  });

  it('counts the steps that are still missing rather than only the ones that are done', async () => {
    // No photo and no description: two of the four.
    const net = server({
      'GET /stay': deskView(),
      'GET /shops': [shop({ coverUrl: null, description: '' })],
    });
    try {
      const ui = await mountScreen(h(StayDeskScreen, {
        onBack: () => {}, onOpenAccount: () => {},
      }));

      assert.match(ui.text(), /กรอกแล้ว 2 จาก 4 ข้อ/);
      assert.match(ui.text(), /รูปหลัก 1 รูป/);
      assert.match(ui.text(), /ชื่อและรายละเอียด/);
      ui.unmount();
    } finally { net.restore(); }
  });
});

describe('the listing form asks every kind of business the same four things', () => {
  for (const [type, name] of [
    ['accommodation', 'สีชัง ซันเซ็ท วิลล่า'],
    ['restaurant', 'ครัวเกาะสีชัง'],
    ['retail', 'ร้านป้าหมวย'],
  ] as const) {
    it(`shows the checklist and a LINE field to a ${type} operator`, async () => {
      const net = server({ 'GET /shops': [] });
      try {
        const ui = await mountScreen(h(ShopManageScreen, {
          initialBusinessType: type,
          initialBusinessName: name,
          startNew: true,
          onBack: () => {},
          onOpenShop: () => {},
        }));

        assert.match(ui.text(), /หน้าร้านของคุณ/);
        assert.match(ui.text(), /กรอกแล้ว 0 จาก 4 ข้อ/);
        // A form nobody has saved is neither hidden nor already visible.
        assert.match(ui.text(), /ยังไม่ได้บันทึกข้อมูล/);
        assert.doesNotMatch(ui.text(), /ซ่อนอยู่/);
        // LINE used to be a guide-only field. Every category gets it now.
        assert.match(ui.text(), /LINE ID/);
        assert.match(ui.text(), /ใส่เบอร์โทรหรือ LINE อย่างใดอย่างหนึ่งก็พอ/);
        assert.equal(net.missing.length, 0);
        ui.unmount();
      } finally { net.restore(); }
    });
  }

  it('promises being found, not bookings', async () => {
    /*
      The copy an operator reads before filling anything in. Promising
      bookings here and delivering a contact form would be us misleading
      them, not the app.
    */
    const net = server({ 'GET /shops': [] });
    try {
      const ui = await mountScreen(h(ShopManageScreen, {
        initialBusinessType: 'accommodation',
        initialBusinessName: 'สีชัง ซันเซ็ท วิลล่า',
        startNew: true,
        onBack: () => {},
        onOpenShop: () => {},
      }));

      assert.match(ui.text(), /ส่วนระบบจองในแอปจะตามมาทีหลัง/);
      ui.unmount();
    } finally { net.restore(); }
  });
});

describe('a traveller can reach the business on LINE', () => {
  const profile = (over: Record<string, unknown> = {}) => ({
    ...shop({ owner: false, ...over }),
    images: [],
  });
  const routesFor = (over: Record<string, unknown> = {}) => ({
    'GET /shops/shop-1': profile(over),
    'GET /shops/shop-1/reviews': { reviews: [], nextCursor: null },
    'GET /shops/shop-1/reviews/mine': { review: null },
  });

  it('draws a LINE row beside Call for a business that is not a guide', async () => {
    /*
      LINE used to appear on a guide's profile only, as a line of plain text
      that could not be tapped. Half the businesses here answer LINE and
      nothing else.
    */
    const net = server(routesFor());
    try {
      const ui = await mountScreen(h(ShopProfileScreen, { shopId: 'shop-1', onBack() {}, onEdit() {} }));
      assert.match(ui.text(), /แชทผ่าน LINE/);
      assert.match(ui.text(), /baansuan/);
      ui.unmount();
    } finally { net.restore(); }
  });

  it('draws no LINE row when the business gave no LINE ID', async () => {
    const net = server(routesFor({ lineId: '' }));
    try {
      const ui = await mountScreen(h(ShopProfileScreen, { shopId: 'shop-1', onBack() {}, onEdit() {} }));
      assert.doesNotMatch(ui.text(), /แชทผ่าน LINE/);
      // The phone number is still there, so this is the LINE row missing and
      // not the whole contact card failing to render.
      assert.match(ui.text(), /โทรติดต่อ/);
      ui.unmount();
    } finally { net.restore(); }
  });

  it('a guide has the same LINE button, and its tap is counted', async () => {
    /* #460 took the guide's old line out and drew the new row for everybody but guides. */
    let tapped: unknown = null;
    const net = server({
      ...routesFor({ serviceType: 'guide', category: 'ไกด์นำเที่ยว', lineId: 'somchai.guide' }),
      'POST /shops/shop-1/tap': (body: unknown) => { tapped = body; return { counted: true }; },
    });
    try {
      const ui = await mountScreen(h(ShopProfileScreen, { shopId: 'shop-1', onBack() {}, onEdit() {} }));
      assert.match(ui.text(), /somchai\.guide/);
      await ui.pressText('แชทผ่าน LINE');
      assert.deepEqual(tapped, { kind: 'line' });
      ui.unmount();
    } finally { net.restore(); }
  });

  it("a guide's old LINE link that holds no ID is text, not a dead button", async () => {
    const net = server(routesFor({ serviceType: 'guide', category: 'ไกด์นำเที่ยว', lineId: 'https://line.me/ti/p/AbCdEf123_' }));
    try {
      const ui = await mountScreen(h(ShopProfileScreen, { shopId: 'shop-1', onBack() {}, onEdit() {} }));
      assert.match(ui.text(), /AbCdEf123_/);
      assert.doesNotMatch(ui.text(), /แชทผ่าน LINE/);
      ui.unmount();
    } finally { net.restore(); }
  });

  it('reports the tap, so the owner can see LINE working', async () => {
    let tapped: unknown = null;
    const net = server({
      ...routesFor(),
      'POST /shops/shop-1/tap': (body: unknown) => { tapped = body; return { counted: true }; },
    });
    try {
      const ui = await mountScreen(h(ShopProfileScreen, { shopId: 'shop-1', onBack() {}, onEdit() {} }));
      await ui.pressText('แชทผ่าน LINE');
      assert.deepEqual(tapped, { kind: 'line' });
      ui.unmount();
    } finally { net.restore(); }
  });
});

describe("the owner's numbers", () => {
  const routesFor = (localPicks: unknown) => ({
    'GET /shops/shop-1': { ...shop(), images: [] },
    'GET /shops/shop-1/reviews': { reviews: [], nextCursor: null },
    'GET /shops/shop-1/reviews/mine': { review: null },
    'GET /shops/shop-1/stats': {
      windowDays: 30, since: '2026-11-24', days: [], totals: { view: 41, phone: 6, route: 9, line: 3 }, localPicks,
    },
  });
  const read = async (localPicks: unknown) => {
    const net = server(routesFor(localPicks));
    try {
      const ui = await mountScreen(h(ShopProfileScreen, { shopId: 'shop-1', onBack() {}, onEdit() {} }));
      const said = ui.text();
      ui.unmount();
      return said;
    } finally { net.restore(); }
  };

  it('shows the Local Picks card apart from the profile, and adds nothing together', async () => {
    const said = await read({ phone: 12, route: 27, page: 5 });
    // The name the page has in this language, not ours for it.
    assert.match(said, /จากการ์ดของร้านในหน้า “ร้านเด็ด”/);
    for (const n of [41, 6, 9, 3, 12, 27, 5]) assert.match(said, new RegExp(`(^|\\D)${n}(\\D|$)`), String(n));
    assert.doesNotMatch(said, /(^|\D)(18|36)(\D|$)/, 'one person can press both, so a sum would count them twice');
  });

  it('says nothing about a card when none is tied to the shop, or the server is older', async () => {
    for (const none of [null, undefined]) {
      const said = await read(none);
      assert.match(said, /สถิติ 30 วันล่าสุด/);
      assert.doesNotMatch(said, /ร้านเด็ด/);
    }
  });
});
