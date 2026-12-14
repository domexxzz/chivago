import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createElement as h } from 'react';
import { ShopManageScreen } from '../src/screens/ShopManageScreen.tsx';
import { mountScreen, server, settle } from './interact.ts';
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
      guideLanguages: [], guideSkills: [], guideTourStyles: [], guideLineId: '', guideStatus: 'not_required', hasGuideDocument: false,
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
      assert.match(ui.text(), /ห้องดีลักซ์วิวทะเล/);
      assert.doesNotMatch(ui.text(), /เข้าสู่ระบบ Console/);
      assert.equal(net.missing.length, 0);
      ui.unmount();
    } finally { net.restore(); }
  });

  it('shows a dashboard for the registered business type and hides other business types', async () => {
    const baseShop = {
      description: '', address: '', lat: 13.16, lng: 100.81, phone: '', email: '', openingHours: '09:00-18:00', amenities: [],
      active: true, rating: null, reviewCount: 4, coverUrl: null, guideProfilePhotoUrl: null, owner: true,
      createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', serviceType: 'business',
      guideLanguages: [], guideSkills: [], guideTourStyles: [], guideLineId: '', guideStatus: 'not_required', hasGuideDocument: false,
    };
    const net = server({ 'GET /shops': [
      { ...baseShop, id: 'restaurant-1', name: 'ครัวเกาะสีชัง', category: 'ร้านอาหาร', areaKey: 'sichang' },
      { ...baseShop, id: 'hotel-1', name: 'โรงแรมที่ไม่ควรแสดง', category: 'ที่พัก', areaKey: 'sichang' },
    ] });
    try {
      const ui = await mountScreen(h(ShopManageScreen, {
        initialBusinessType: 'restaurant', initialBusinessName: 'ครัวเกาะสีชัง', onBack: () => {}, onOpenShop: () => {},
      }));

      assert.match(ui.text(), /ภาพรวม/);
      assert.match(ui.text(), /พร้อมรับนักเดินทางมาที่ร้าน/);
      assert.match(ui.text(), /ร้านอาหารและคาเฟ่ของคุณ · 1/);
      assert.match(ui.text(), /ครัวเกาะสีชัง/);
      assert.match(ui.text(), /4 รีวิว/);
      assert.doesNotMatch(ui.text(), /โรงแรมที่ไม่ควรแสดง/);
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
      serviceType: 'business', guideLanguages: [], guideSkills: [], guideTourStyles: [], guideLineId: '', guideStatus: 'not_required', hasGuideDocument: false,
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

  it('opens review management with mockups, reply and report actions but no delete action', async () => {
    const shop = {
      id: 'restaurant-1', name: 'ครัวเกาะสีชัง', category: 'ร้านอาหาร', areaKey: 'sichang', description: '', address: '',
      lat: 13.16, lng: 100.81, phone: '', email: '', openingHours: '09:00-18:00', amenities: [], active: true,
      rating: null, reviewCount: 0, coverUrl: null, guideProfilePhotoUrl: null, owner: true,
      createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', serviceType: 'business',
      guideLanguages: [], guideSkills: [], guideTourStyles: [], guideLineId: '', guideStatus: 'not_required', hasGuideDocument: false,
    };
    const net = server({
      'GET /shops': [shop],
      'GET /shops/restaurant-1/reviews': { reviews: [], nextCursor: null },
    });
    try {
      const ui = await mountScreen(h(ShopManageScreen, {
        initialBusinessType: 'restaurant', initialBusinessName: 'ครัวเกาะสีชัง', onBack: () => {}, onOpenShop: () => {},
      }));
      await ui.press('ดูรีวิวจากนักเดินทาง');
      await settle();

      assert.match(ui.text(), /จัดการรีวิวจากนักเดินทาง/);
      assert.match(ui.text(), /ข้อมูลตัวอย่างสำหรับดูหน้าจอ \(Mockup\)/);
      assert.match(ui.text(), /พิมพ์ชนก/);
      assert.match(ui.text(), /ตอบรีวิว/);
      assert.match(ui.text(), /รายงานรีวิว/);
      assert.equal(ui.labels().some((label) => /ลบรีวิว/.test(label)), false);

      await ui.press('ตอบรีวิวของ พิมพ์ชนก');
      await ui.type('ขอบคุณที่มาอุดหนุนค่ะ', 'คำตอบถึง พิมพ์ชนก');
      await ui.press('เผยแพร่คำตอบถึง พิมพ์ชนก');
      assert.match(ui.text(), /คำตอบจากร้าน/);
      assert.match(ui.text(), /ขอบคุณที่มาอุดหนุนค่ะ/);

      await ui.press('รายงานรีวิวของ Daniel W.');
      await ui.type('เนื้อหาไม่เกี่ยวข้อง', 'เหตุผลรายงานรีวิวของ Daniel W.');
      await ui.press('ส่งรายงานรีวิวของ Daniel W.');
      assert.match(ui.text(), /บันทึกรายงานตัวอย่างแล้ว/);
      assert.match(ui.text(), /รายงานแล้ว/);
      assert.equal(net.missing.length, 0);
      ui.unmount();
    } finally { net.restore(); }
  });
});
