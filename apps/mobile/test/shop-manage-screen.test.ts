import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createElement as h } from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { ShopManageScreen } from '../src/screens/ShopManageScreen.tsx';
import { mountScreen, refuses, server, settle, type Mounted } from './interact.ts';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { control, resetControl } from './stubs/native.mjs';

beforeEach(() => { __setLocaleForTests('th'); resetControl(); });
afterEach(() => { __setLocaleForTests('en'); resetControl(); });

describe('operator dashboard after registration', () => {
  it('opens a restaurant operator directly in a prefilled restaurant workspace', async () => {
    const net = server({ 'GET /shops': [] });
    try {
      const ui = await mountScreen(h(ShopManageScreen, {
        initialBusinessType: 'restaurant',
        initialBusinessName: 'ครัวเกาะสีชัง',
        startNew: true,
        onBack: () => {},
        onOpenShop: () => {},
      }));

      assert.match(ui.text(), /หลังบ้านร้านอาหาร \/ คาเฟ่/);
      assert.match(ui.text(), /ประเภทผู้ประกอบการที่เลือก/);
      assert.match(ui.text(), /ร้านอาหาร \/ คาเฟ่/);
      assert.match(ui.text(), /ชื่อร้านอาหาร \/ คาเฟ่/);
      assert.match(ui.text(), /รายละเอียดอาหาร เครื่องดื่ม และเมนูเด่น/);
      assert.doesNotMatch(ui.text(), /เลือกประเภทบริการ/);
      assert.equal(net.missing.length, 0);
      ui.unmount();
    } finally { net.restore(); }
  });

  it('uses accommodation-specific fields for hotel operators', async () => {
    const net = server({ 'GET /shops': [] });
    try {
      const ui = await mountScreen(h(ShopManageScreen, {
        initialBusinessType: 'accommodation',
        initialBusinessName: 'สีชัง ซันเซ็ท วิลล่า',
        startNew: true,
        onBack: () => {},
        onOpenShop: () => {},
      }));

      assert.match(ui.text(), /หลังบ้านที่พัก \/ โรงแรม/);
      assert.match(ui.text(), /ชื่อที่พัก/);
      assert.match(ui.text(), /รายละเอียดที่พัก/);
      assert.match(ui.text(), /พิกัดที่พัก/);
      assert.match(ui.text(), /เช็กอิน–เช็กเอาต์/);
      assert.equal(net.missing.length, 0);
      ui.unmount();
    } finally { net.restore(); }
  });

  it('keeps hotel operators in the signed-in app and opens the visual hotel workspace', async () => {
    const hotel = {
      id: 'hotel-1', name: 'สีชัง ซันเซ็ท วิลล่า', category: 'ที่พัก', areaKey: 'sichang', description: '', address: '',
      lat: 13.16, lng: 100.81, phone: '', email: '', openingHours: '', amenities: [], active: true,
      rating: null, reviewCount: 3, coverUrl: null, guideProfilePhotoUrl: null, owner: true,
      createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-04T00:00:00.000Z', serviceType: 'business',
      guideLanguages: [], guideSkills: [], guideTourStyles: [], lineId: '', guideStatus: 'not_required', hasGuideDocument: false,
    };
    const net = server({ 'GET /shops': [hotel] });
    try {
      const ui = await mountScreen(h(ShopManageScreen, {
        initialBusinessType: 'accommodation', initialBusinessName: hotel.name,
        onBack: () => {}, onOpenShop: () => {},
      }));

      assert.match(ui.text(), /บัญชีเดียว · ใช้ทั้งแอปและหลังบ้านพาร์ตเนอร์/);
      assert.match(ui.text(), /ภาพรวมที่พัก พร้อมต้อนรับทุกการเดินทาง/);
      assert.match(ui.text(), /ปฏิทินห้องว่าง 14 วัน/);
      assert.match(ui.text(), /ประเภทห้องพัก/);
      /*
        NOTHING INVENTED ON THIS SCREEN. The panel used to list three room
        types nobody had entered - a deluxe sea view, a pool villa, a family
        villa - each over stock art. An owner opening the page on their first
        day could not tell those from their own. With no rooms entered, the
        panel now says there are none.
      */
      assert.match(ui.text(), /ยังไม่ได้เพิ่มประเภทห้องพัก/);
      for (const invented of [/ห้องดีลักซ์วิวทะเล/, /พูลวิลลาส่วนตัว/, /วิลลาสำหรับครอบครัว/, /ภาพประกอบ/, /พร้อมตั้งค่า/]) {
        assert.doesNotMatch(ui.text(), invented, `${invented} is not this operator's own`);
      }
      assert.doesNotMatch(ui.text(), /เข้าสู่ระบบ Console/);
      assert.equal(net.missing.length, 0);
      ui.unmount();
    } finally { net.restore(); }
  });

  it('scopes the dashboard to the registered type, and leaves the other shops reachable', async () => {
    // The scoping is the point of the workspace. What was missing is any trace of the rest:
    // a shop of another category left the list, the counts and the review manager with no
    // way back to it. The names stay out; a count and a way in do not.
    let opened = '';
    const baseShop = {
      description: '', address: '', lat: 13.16, lng: 100.81, phone: '', email: '', openingHours: '09:00-18:00', amenities: [],
      active: true, rating: null, reviewCount: 4, coverUrl: null, guideProfilePhotoUrl: null, owner: true,
      createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', serviceType: 'business',
      guideLanguages: [], guideSkills: [], guideTourStyles: [], lineId: '', guideStatus: 'not_required', hasGuideDocument: false,
    };
    const net = server({ 'GET /shops': [
      { ...baseShop, id: 'restaurant-1', name: 'ครัวเกาะสีชัง', category: 'ร้านอาหาร', areaKey: 'sichang' },
      { ...baseShop, id: 'hotel-1', name: 'โรงแรมที่ไม่ควรแสดง', category: 'ที่พัก', areaKey: 'sichang' },
    ] });
    try {
      const ui = await mountScreen(h(ShopManageScreen, {
        initialBusinessType: 'restaurant', initialBusinessName: 'ครัวเกาะสีชัง', onBack: () => {},
        onOpenShop: (id: string) => { opened = id; },
      }));

      assert.match(ui.text(), /ภาพรวม/);
      assert.match(ui.text(), /พร้อมรับนักเดินทางมาที่ร้าน/);
      assert.match(ui.text(), /ร้านอาหารและคาเฟ่ของคุณ · 1/);
      assert.match(ui.text(), /ครัวเกาะสีชัง/);
      assert.match(ui.text(), /4 รีวิว/);
      assert.doesNotMatch(ui.text(), /โรงแรมที่ไม่ควรแสดง/);

      assert.match(ui.text(), /ในบัญชีนี้ยังมีรายการนอกพื้นที่ทำงานนี้/);
      assert.match(ui.text(), /ที่พัก · 1/);
      await ui.press('เปิดที่พัก');
      assert.equal(opened, 'hotel-1', 'the shop outside this workspace could not be reached');
      assert.equal(net.missing.length, 0);
      ui.unmount();
    } finally { net.restore(); }
  });

  it('lets a new operator choose one main photo and multiple detail photos', async () => {
    const net = server({ 'GET /shops': [] });
    try {
      const ui = await mountScreen(h(ShopManageScreen, {
        initialBusinessType: 'restaurant', initialBusinessName: 'ครัวเกาะสีชัง', startNew: true,
        onBack: () => {}, onOpenShop: () => {},
      }));
      assert.match(ui.text(), /รูปหลัก/);
      assert.match(ui.text(), /รูปภาพรายละเอียด/);
      assert.match(ui.text(), /0 จาก 12 รูป/);

      control.camera = { canceled: false, assets: [
        { uri: 'file:///menu-1.jpg', assetId: 'menu-1', mimeType: 'image/jpeg' },
        { uri: 'file:///menu-2.jpg', assetId: 'menu-2', mimeType: 'image/jpeg' },
      ] };
      await ui.press('เพิ่มรูปภาพรายละเอียดหลายรูป');
      assert.match(ui.text(), /2 จาก 12 รูป/);
      assert.equal(net.missing.length, 0);
      ui.unmount();
    } finally { net.restore(); }
  });

  it('confirms a successful save in a popup', async () => {
    const savedShop = {
      id: 'saved-restaurant', name: 'ครัวเกาะสีชัง', category: 'ร้านอาหาร', areaKey: 'samui', description: '', address: '',
      lat: null, lng: null, phone: '', email: '', openingHours: '', amenities: [], active: true, rating: null, reviewCount: 0,
      coverUrl: null, guideProfilePhotoUrl: null, owner: true, createdAt: '2026-12-04T00:00:00.000Z', updatedAt: '2026-12-04T00:00:00.000Z',
      serviceType: 'business', guideLanguages: [], guideSkills: [], guideTourStyles: [], lineId: '', guideStatus: 'not_required', hasGuideDocument: false,
    };
    const net = server({
      'GET /shops': [],
      'POST /shops': savedShop,
      'GET /shops/saved-restaurant': { ...savedShop, images: [] },
    });
    try {
      const ui = await mountScreen(h(ShopManageScreen, {
        initialBusinessType: 'restaurant', initialBusinessName: 'ครัวเกาะสีชัง', startNew: true,
        onBack: () => {}, onOpenShop: () => {},
      }));
      await ui.press('บันทึกข้อมูลโปรไฟล์');

      assert.match(ui.text(), /บันทึกข้อมูลแล้ว/);
      assert.match(ui.text(), /บันทึกข้อมูลสถานประกอบการเรียบร้อยแล้ว/);
      assert.ok(ui.find('ปิดข้อความบันทึกสำเร็จ'));
      await ui.press('ปิดข้อความบันทึกสำเร็จ');
      assert.equal(ui.find('ปิดข้อความบันทึกสำเร็จ'), undefined);
      assert.equal(net.missing.length, 0);
      ui.unmount();
    } finally { net.restore(); }
  });

  /*
    #408 showed three invented reviewers whenever `reviews.length === 0`, which is
    true for a new shop, while the request is in flight, and after it fails. Their
    ratings were averaged into the header, so a shop with no reviews advertised 4.7,
    and the notice saying the rows were samples sat below that number rather than on
    it. These three tests pin the three states apart: none yet, a real one, and a
    load that failed.
  */
  const reviewShop = {
    id: 'restaurant-1', name: 'ครัวเกาะสีชัง', category: 'ร้านอาหาร', areaKey: 'sichang', description: '', address: '',
    lat: 13.16, lng: 100.81, phone: '', email: '', openingHours: '09:00-18:00', amenities: [], active: true,
    rating: null, reviewCount: 0, coverUrl: null, guideProfilePhotoUrl: null, owner: true,
    createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', serviceType: 'business',
    guideLanguages: [], guideSkills: [], guideTourStyles: [], lineId: '', guideStatus: 'not_required', hasGuideDocument: false,
  };
  const openReviews = async () => {
    const ui = await mountScreen(h(ShopManageScreen, {
      initialBusinessType: 'restaurant', initialBusinessName: 'ครัวเกาะสีชัง', onBack: () => {}, onOpenShop: () => {},
    }));
    await ui.press('ดูรีวิวจากนักเดินทาง');
    await settle();
    return ui;
  };

  it('a shop with no reviews says so, and invents none', async () => {
    const net = server({
      'GET /shops': [reviewShop],
      'GET /shops/restaurant-1/reviews': { reviews: [], nextCursor: null },
    });
    try {
      const ui = await openReviews();
      assert.match(ui.text(), /จัดการรีวิวจากนักเดินทาง/);
      assert.match(ui.text(), /ยังไม่มีรีวิวจากนักเดินทาง/);
      assert.match(ui.text(), /0 รีวิว/);
      for (const invented of ['พิมพ์ชนก', 'Daniel W.', 'Mei Lin', '4.7', 'Mockup']) {
        assert.equal(ui.text().includes(invented), false, `a shop with no reviews still shows ${invented}`);
      }
      assert.equal(net.missing.length, 0);
      ui.unmount();
    } finally { net.restore(); }
  });

  it('a reply reaches the server, and only then says it was published', async () => {
    let replied = false;
    const net = server({
      'GET /shops': [reviewShop],
      'GET /shops/restaurant-1/reviews': () => ({
        reviews: [{
          id: 'r1', rating: 5, body: 'อาหารสด บริการดี', author: 'ชลธิชา', mine: false,
          ownerReply: replied ? 'ขอบคุณที่มาอุดหนุนค่ะ' : null,
          createdAt: '2026-12-02T10:30:00.000Z', updatedAt: '2026-12-02T10:30:00.000Z', photoUrl: null,
        }],
        nextCursor: null,
      }),
      'PUT /shops/restaurant-1/reviews/r1/reply': () => { replied = true; return { replied: true }; },
      'POST /shops/restaurant-1/reviews/r1/reports': { reported: true },
    });
    try {
      const ui = await openReviews();
      assert.match(ui.text(), /ชลธิชา/);
      assert.match(ui.text(), /5.0 คะแนนเฉลี่ย|5.0/);

      await ui.press('ตอบรีวิวของ ชลธิชา');
      await ui.type('ขอบคุณที่มาอุดหนุนค่ะ', 'คำตอบถึง ชลธิชา');
      await ui.press('เผยแพร่คำตอบถึง ชลธิชา');
      await settle();
      assert.equal(replied, true, 'the reply never left the device');
      assert.match(ui.text(), /เผยแพร่คำตอบแล้ว/);
      assert.equal(ui.text().includes('บันทึกคำตอบตัวอย่างแล้ว'), false);

      await ui.press('รายงานรีวิวของ ชลธิชา');
      await ui.type('เนื้อหาไม่เกี่ยวข้อง', 'เหตุผลรายงานรีวิวของ ชลธิชา');
      await ui.press('ส่งรายงานรีวิวของ ชลธิชา');
      await settle();
      assert.match(ui.text(), /ส่งรายงานให้ทีมตรวจสอบแล้ว/);
      assert.equal(ui.labels().some((label) => /ลบรีวิว/.test(label)), false);
      assert.equal(net.missing.length, 0);
      ui.unmount();
    } finally { net.restore(); }
  });

  it('a failed load shows the error, not three invented reviews', async () => {
    // The reviews route is left out on purpose, so the fetch is refused.
    const net = server({ 'GET /shops': [reviewShop] });
    try {
      const ui = await openReviews();
      assert.ok(net.missing.length > 0, 'the screen never asked for the reviews');
      assert.match(ui.text(), /ลองใหม่/);
      assert.equal(ui.text().includes('พิมพ์ชนก'), false);
      // an empty shop and a broken request are different things, and must read differently
      assert.equal(ui.text().includes('ยังไม่มีรีวิวจากนักเดินทาง'), false);
      ui.unmount();
    } finally { net.restore(); }
  });
});

/*
  THE LIST OF AREAS, ON A PHONE. The name and the area sit side by side on a
  wide screen and one above the other on a phone. Both used to be told to take
  an equal share of the height, so the open list was cut to half of it and the
  rest ran under the description box. The row underneath was Ko Sichang: a shop
  on the island could not say where it was.
*/
describe('choosing where the business is', () => {
  const before = Dimensions.get('window');
  const onScreen = (width: number): void => Dimensions.set({ window: { ...before, width, height: 812 } });
  afterEach(() => Dimensions.set({ window: before }));

  const openForm = async (): Promise<Mounted> => {
    const ui = await mountScreen(h(ShopManageScreen, {
      initialBusinessType: 'restaurant', initialBusinessName: 'ร้านทดลอง', startNew: true,
      onBack: () => {}, onOpenShop: () => {},
    }));
    await ui.press('พื้นที่ให้บริการ: เกาะสีชัง');
    return ui;
  };

  /** The two halves of the row that holds the name and the area. */
  const halves = (ui: Mounted) => {
    let node = ui.find('พื้นที่ให้บริการ: เกาะสีชัง')!.parent;
    while (node && StyleSheet.flatten(node.props.style)?.gap !== 12) node = node.parent;
    assert.ok(node, 'the row with the name and the area');
    const row = StyleSheet.flatten(node.props.style);
    const children = [node.props.children].flat() as { props: { style?: unknown } }[];
    return { direction: row.flexDirection, styles: children.map((child) => StyleSheet.flatten(child.props.style as never) ?? {}) };
  };

  it('ON A PHONE THE OPEN LIST KEEPS ITS OWN HEIGHT, so its last row can be pressed', async () => {
    onScreen(375);
    const net = server({ 'GET /shops': [] });
    try {
      const ui = await openForm();
      const { direction, styles } = halves(ui);
      assert.equal(direction, 'column');
      assert.equal(styles.length, 2);
      for (const style of styles) assert.equal((style as { flex?: number }).flex, undefined, 'a share of the height cuts the list');
      ui.unmount();
    } finally { net.restore(); }
  });

  it('a wide screen still shows the two side by side, in equal halves', async () => {
    onScreen(1100);
    const net = server({ 'GET /shops': [] });
    try {
      const ui = await openForm();
      const { direction, styles } = halves(ui);
      assert.equal(direction, 'row');
      assert.deepEqual(styles.map((style) => (style as { flex?: number }).flex), [1, 1]);
      ui.unmount();
    } finally { net.restore(); }
  });

  /* The same fault on the hotel's page: the last tiles hung out of their card. */
  it('THE HOTEL CARDS, STACKED, ARE AS TALL AS WHAT IS IN THEM', async () => {
    for (const [width, shares] of [[375, [undefined, undefined, undefined, undefined]], [1100, [0.88, 1.12, 1.35, 0.65]]] as const) {
      onScreen(width);
      const net = server({ 'GET /shops': [] });
      try {
        const ui = await mountScreen(h(ShopManageScreen, {
          initialBusinessType: 'accommodation', initialBusinessName: 'ที่พักทดลอง', onBack: () => {}, onOpenShop: () => {},
        }));
        const cards = ui.root.findAll((n) => typeof n.type !== 'string')
          .flatMap((n) => [n.props.children].flat())
          .map((child) => StyleSheet.flatten((child as { props?: { style?: never } } | null)?.props?.style))
          .map((style) => style as { borderRadius?: number; padding?: number; flex?: number } | undefined)
          .filter((style) => style?.borderRadius === 21 && style.padding === 18);
        assert.deepEqual(cards.map((style) => style!.flex), shares, `at ${width} px`);
        ui.unmount();
      } finally { net.restore(); }
    }
  });

  /*
    The businesses being signed up are on Ko Sichang. The form used to start on
    Samui, and a shop that missed the field was filed, and pinned, 400 km away.
  */
  it('A NEW BUSINESS STARTS ON KO SICHANG, and that is what is saved', async () => {
    const net = server({ 'GET /shops': [], 'POST /shops': refuses('INVALID_SHOP', 'not in this test') });
    try {
      const ui = await mountScreen(h(ShopManageScreen, {
        initialBusinessType: 'restaurant', initialBusinessName: 'ร้านทดลอง', startNew: true,
        onBack: () => {}, onOpenShop: () => {},
      }));
      assert.ok(ui.find('พื้นที่ให้บริการ: เกาะสีชัง'));
      await ui.press('บันทึกข้อมูลโปรไฟล์');
      const sent = net.calls.find((call) => call.method === 'POST' && call.path.startsWith('/shops'));
      assert.equal((sent?.body as { areaKey?: string } | undefined)?.areaKey, 'koh-sichang');
      ui.unmount();
    } finally { net.restore(); }
  });

  it('a business anywhere else can still say so', async () => {
    const net = server({ 'GET /shops': [] });
    try {
      const ui = await openForm();
      await ui.pressText('เกาะสมุย');
      assert.ok(ui.find('พื้นที่ให้บริการ: เกาะสมุย'));
      ui.unmount();
    } finally { net.restore(); }
  });

  it('A BUSINESS ALREADY ON SAMUI IS NOT MOVED when it is opened and saved', async () => {
    const onSamui = {
      id: 'samui-1', name: 'ร้านบนสมุย', category: 'ร้านอาหาร', areaKey: 'samui', description: '', address: '',
      lat: 9.53, lng: 100.06, phone: '', email: '', openingHours: '', amenities: [], active: true, rating: null, reviewCount: 0,
      coverUrl: null, guideProfilePhotoUrl: null, owner: true, createdAt: '2026-12-04T00:00:00.000Z', updatedAt: '2026-12-04T00:00:00.000Z',
      serviceType: 'business', guideLanguages: [], guideSkills: [], guideTourStyles: [], lineId: '', guideStatus: 'not_required', hasGuideDocument: false,
    };
    const net = server({
      'GET /shops': [onSamui], 'GET /shops/samui-1': { ...onSamui, images: [] }, 'PUT /shops/samui-1': refuses('INVALID_SHOP', 'not in this test'),
    });
    try {
      const ui = await mountScreen(h(ShopManageScreen, {
        initialShopId: 'samui-1', initialBusinessType: 'restaurant', initialBusinessName: 'ร้านบนสมุย', onBack: () => {}, onOpenShop: () => {},
      }));
      await settle();
      assert.ok(ui.find('พื้นที่ให้บริการ: เกาะสมุย'));
      await ui.press('บันทึกข้อมูลโปรไฟล์');
      const sent = net.calls.find((call) => call.method === 'PUT')?.body as { areaKey?: string; lat?: number; lng?: number } | undefined;
      assert.deepEqual([sent?.areaKey, sent?.lat, sent?.lng], ['samui', 9.53, 100.06]);
      ui.unmount();
    } finally { net.restore(); }
  });
});
