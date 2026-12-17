import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createElement as h } from 'react';

import { AccommodationDetailScreen } from '../src/screens/AccommodationDetailScreen.tsx';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { mountScreen, server } from './interact.ts';

beforeEach(() => { __setLocaleForTests('th'); });
afterEach(() => { __setLocaleForTests('en'); });

describe('AccommodationDetailScreen starting price', () => {
  it('shows the operator-saved starting price even before a dated rate plan exists', async () => {
    const s = server({
      '/shops/shop-1/accommodation': {
        listingId:null,shopId:'shop-1',catalogStatus:'catalog',bookingOpen:false,propertyId:'property-1',operatorName:'Novotel Koh Si Chang',
        nameTh:'โนโวเทล เกาะสีชัง',nameEn:'Novotel Koh Si Chang',propertyType:'hotel',descriptionTh:'ที่พักริมทะเล',descriptionEn:'Seafront hotel',
        address:'เกาะสีชัง ชลบุรี',lat:13.15,lng:100.81,checkInFrom:'14:00',checkInUntil:'23:00',checkOutUntil:'12:00',staffLanguages:['ไทย','English'],
        amenities:['wifi'],photos:[],policies:null,stay:null,
        rooms:[{
          id:'room-1',name:'Sea View Premier Villa',totalRooms:10,roomCountVerified:true,minRateTHB:7684,maxRateTHB:null,
          maxAdults:4,maxChildren:0,freeChildren:0,extraBedAllowed:false,maxExtraBeds:0,babyCotAllowed:false,sizeSqm:40,bathrooms:1,
          bedType:'Single',bedCount:2,viewName:'Ocean / Sea view',balcony:true,livingRoom:false,kitchen:false,amenities:['wifi','balcony'],photos:[],rates:[],
        }],
      },
    });
    try {
      const ui = await mountScreen(h(AccommodationDetailScreen, { shopId:'shop-1',onBack:()=>{} }));
      assert.match(ui.text(), /ราคาเริ่มต้น/);
      assert.match(ui.text(), /฿\s*7,684/);
      assert.match(ui.text(), /10 ห้อง/);
      assert.match(ui.text(), /4 ผู้เข้าพัก/);
      assert.match(ui.text(), /2 × Single/);
      assert.match(ui.text(), /40 m²/);
      assert.match(ui.text(), /Ocean \/ Sea view/);
      assert.match(ui.text(), /ระเบียง/);
      assert.doesNotMatch(ui.text(), /ยังไม่ได้เผยแพร่แพ็กเกจราคาและห้องว่าง/);
      ui.unmount();
    } finally {
      s.restore();
    }
  });
});
