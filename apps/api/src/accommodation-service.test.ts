import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import {
  AccommodationNotFound, InvalidAccommodation, accommodationCalendar, addRatePlan, addRoomType, addRoomTypePhoto, cancelReservation,
  confirmRoomCount, createProperty, createReservation, propertiesOf, propertyOf, publishProblems, publishProperty,
  ratePlansOf, reservationsOf, roomTypesOf,
  publicAccommodationCatalogByShop, publicAccommodationDetail, savePolicies, setRateAndAvailability, updateFacilities, updateLocation,
  readAccommodationPhoto, updateRoomTypeBasics,
} from './accommodation-service.ts';
import { quoteStay } from './accommodation-booking.ts';
import type { BlobStore } from './blob-store.ts';

let db: DB;
const NOW = new Date('2026-12-03T03:00:00.000Z');
const count = (sql: string, ...params: unknown[]): number =>
  (db.prepare(sql).get(...params) as { n: number } | undefined)?.n ?? 0;

beforeEach(() => {
  db = openTestDb();
  db.prepare("INSERT INTO hosts (id,name,type) VALUES ('op-stay','Sichang Stay','operator')").run();
  db.prepare("INSERT INTO hosts (id,name,type) VALUES ('op-other','Other Host','operator')").run();
});

const draft = () => createProperty(db, 'op-stay', {
  nameTh: 'สีชังซีวิว', nameEn: 'Sichang Seaview', propertyType: 'resort',
  descriptionTh: 'รีสอร์ตขนาดเล็กริมทะเล', descriptionEn: 'A small seaside resort.',
}, NOW);

function completeProperty() {
  const property = draft();
  updateLocation(db, 'op-stay', property.id, {
    country: 'Thailand', province: 'Chonburi', district: 'Ko Sichang',
    subdistrict: 'Tha Thewawong', addressLine: '1 Seaside Road', postalCode: '20120',
    lat: 13.159, lng: 100.805, phone: '0812345678', email: 'stay@example.com',
  }, NOW);
  updateFacilities(db, 'op-stay', property.id, {
    checkInFrom: '14:00', checkInUntil: '23:00', checkOutUntil: '12:00',
    staffLanguages: 'ไทย, English', amenity_wifi: '1', amenity_pool: '1',
    photoUrl: 'https://example.com/property.webp', photoCategory: 'exterior',
    photoAlt: 'Sichang Seaview exterior',
  }, NOW);
  const roomId = addRoomType(db, 'op-stay', property.id, {
    name: 'Deluxe Sea View', internalName: 'DLX-SV', externalCode: 'D01', totalRooms: 8,
    minRateTHB: 1500, maxRateTHB: 3500, maxAdults: 2, maxChildren: 1, freeChildren: 1,
    maxExtraBeds: 1, sizeSqm: 32, bathrooms: 1, bedType: 'King', bedCount: 1,
    viewName: 'Sea', balcony: '1', amenity_wifi: '1', amenity_air_conditioning: '1',
    photoUrl: 'https://example.com/deluxe.webp', photoCategory: 'wide',
    photoAlt: 'Deluxe sea-view room',
  }, NOW);
  const rateId = addRatePlan(db, 'op-stay', property.id, {
    roomTypeId: roomId, name: 'Breakfast included', breakfastIncluded: '1', includedGuests: 2,
    cancellationPolicy: 'Free cancellation until 3 days before arrival.',
    paymentPolicy: 'Pay at the property.', minAdvanceDays: 0, maxAdvanceDays: 365,
    minNights: 1, maxNights: 14,
  }, NOW);
  setRateAndAvailability(db, 'op-stay', property.id, {
    roomTypeId: roomId, ratePlanId: rateId, startDate: '2026-12-10', endDate: '2026-12-12',
    roomsForSale: 5, priceTHB: 1800, minStay: 1, maxStay: 7,
  });
  savePolicies(db, 'op-stay', property.id, {
    cancellation: 'Free until 3 days before arrival.', payment: 'Pay at property.',
    children: 'Children under 6 stay free.', extraBed: 'THB 500 per night.',
    pets: 'No pets.', smoking: 'No smoking in rooms.', deposit: 'THB 1,000 deposit.',
  }, NOW);
  return { propertyId: property.id, roomId, rateId };
}

describe('accommodation drafts and ownership', () => {
  test('a draft does not create a traveller-facing listing', () => {
    const property = draft();
    assert.equal(property.status, 'draft');
    assert.equal(count('SELECT COUNT(*) n FROM listings'), 0);
  });

  test('another operator cannot read or mutate the property', () => {
    const property = draft();
    assert.throws(() => propertyOf(db, 'op-other', property.id), InvalidAccommodation);
    assert.throws(() => updateLocation(db, 'op-other', property.id, { lat: 1, lng: 1 }), InvalidAccommodation);
    assert.equal(propertiesOf(db, 'op-other').length, 0);
  });

  test('an incomplete graph cannot be published', () => {
    const property = draft();
    assert.ok(publishProblems(db, 'op-stay', property.id).length > 0);
    assert.throws(() => publishProperty(db, 'op-stay', property.id), InvalidAccommodation);
    assert.equal(count('SELECT COUNT(*) n FROM listings'), 0);
  });
});

describe('room types, rate plans and dated inventory', () => {
  test('keeps each layer separate and creates one row for every selected date', () => {
    const { propertyId, roomId } = completeProperty();
    assert.equal(roomTypesOf(db, 'op-stay', propertyId)[0]?.totalRooms, 8);
    assert.equal(ratePlansOf(db, 'op-stay', propertyId)[0]?.name, 'Breakfast included');
    assert.equal(count('SELECT COUNT(*) n FROM accommodation_inventory WHERE room_type_id=?', roomId), 3);
    assert.equal(count('SELECT COUNT(*) n FROM accommodation_room_rates'), 3);
  });

  test('simple setup updates the canonical facts used by the traveller room card', () => {
    const { propertyId, roomId } = completeProperty();
    updateRoomTypeBasics(db, 'op-stay', propertyId, roomId, {
      name: 'Sea View Deluxe', totalRooms: 10, minRateTHB: 2200, maxAdults: 4, maxChildren: 1,
      bedType: 'Single', bedCount: 2, sizeSqm: 32, bathrooms: 1, viewName: 'Ocean / Sea view',
      amenity_wifi: '1', amenity_tv: '1',
      photoUrl: 'https://example.com/sea-view-deluxe.webp',
    }, NOW);
    const room = roomTypesOf(db, 'op-stay', propertyId)[0]!;
    assert.equal(room.name, 'Sea View Deluxe');
    assert.equal(room.totalRooms, 10);
    assert.equal(room.minRateTHB, 2200);
    assert.equal(room.maxAdults, 4);
    assert.equal(room.maxChildren, 1);
    assert.equal(room.bedType, 'Single');
    assert.equal(room.bedCount, 2);
    assert.equal(room.sizeSqm, 32);
    assert.equal(room.bathrooms, 1);
    assert.equal(room.viewName, 'Ocean / Sea view');
    assert.deepEqual([...room.amenities].sort(), ['tv', 'wifi']);
    assert.equal(room.photoCount, 2);
  });

  test('simple setup keeps canonical facts when an older client omits them', () => {
    const { propertyId, roomId } = completeProperty();
    updateRoomTypeBasics(db, 'op-stay', propertyId, roomId, {
      name: 'Legacy edit', totalRooms: 8, minRateTHB: 1800, amenity_wifi: '1',
    }, NOW);
    const room = roomTypesOf(db, 'op-stay', propertyId)[0]!;
    assert.equal(room.bedType, 'King');
    assert.equal(room.maxAdults, 2);
    assert.equal(room.sizeSqm, 32);
  });

  test('stores a selected room photo in the blob adapter and reads it through its public media id', async () => {
    const { propertyId, roomId } = completeProperty();
    const objects=new Map<string,Uint8Array>();
    const store:BlobStore={
      async put(key,bytes){objects.set(key,new Uint8Array(bytes));},
      async get(key){return objects.get(key)??null;},
      async delete(key){objects.delete(key);},
    };
    const jpeg=Buffer.from([0xff,0xd8,0xff,0xe0,1,2,3,4]);
    const photo=await addRoomTypePhoto(db,'op-stay',propertyId,roomId,jpeg,store);
    assert.match(photo.url,/^\/accommodation-media\/[0-9a-f-]{36}\.jpg$/);
    assert.equal(count('SELECT COUNT(*) n FROM accommodation_room_photos WHERE room_type_id=?',roomId),2);
    const media=await readAccommodationPhoto(db,photo.url.split('/').pop()!,store);
    assert.equal(media?.mime,'image/jpeg');
    assert.deepEqual(media?.bytes,new Uint8Array(jpeg));
    assert.equal(await readAccommodationPhoto(db,'../../secret.jpg',store),null);
  });

  test('never opens more rooms than physically exist', () => {
    const { propertyId, roomId, rateId } = completeProperty();
    assert.throws(() => setRateAndAvailability(db, 'op-stay', propertyId, {
      roomTypeId: roomId, ratePlanId: rateId, startDate: '2026-12-20', endDate: '2026-12-20',
      roomsForSale: 9, priceTHB: 1800, minStay: 1,
    }), /cannot exceed total rooms/);
  });

  test('keeps sourced room facts visible without treating an unconfirmed count as sellable inventory', () => {
    const property = draft();
    const roomId = addRoomType(db, 'op-stay', property.id, {
      name: 'Official room category', totalRooms: 1, roomCountPending: '1', maxAdults: 4,
      maxChildren: 0, freeChildren: 0, maxExtraBeds: 1, sizeSqm: 32, bathrooms: 1,
      bedType: 'Twin', bedCount: 2,
    }, NOW);
    const rateId = addRatePlan(db, 'op-stay', property.id, {
      roomTypeId: roomId, name: 'Flexible', includedGuests: 2,
      cancellationPolicy: 'Confirm with the property.', paymentPolicy: 'Pay at property.',
      minAdvanceDays: 0, minNights: 1,
    }, NOW);

    assert.equal(roomTypesOf(db, 'op-stay', property.id)[0]?.roomCountVerified, false);
    assert.ok(publishProblems(db, 'op-stay', property.id).includes('room_count'));
    assert.throws(() => setRateAndAvailability(db, 'op-stay', property.id, {
      roomTypeId: roomId, ratePlanId: rateId, startDate: '2026-12-20', endDate: '2026-12-20',
      roomsForSale: 1, priceTHB: 1800, minStay: 1,
    }), /Confirm the physical room count/);

    confirmRoomCount(db, 'op-stay', property.id, roomId, 4, NOW);
    const confirmed = roomTypesOf(db, 'op-stay', property.id)[0]!;
    assert.equal(confirmed.roomCountVerified, true);
    assert.equal(confirmed.totalRooms, 4);
    assert.doesNotThrow(() => setRateAndAvailability(db, 'op-stay', property.id, {
      roomTypeId: roomId, ratePlanId: rateId, startDate: '2026-12-20', endDate: '2026-12-20',
      roomsForSale: 4, priceTHB: 1800, minStay: 1,
    }));
    assert.throws(() => confirmRoomCount(db, 'op-other', property.id, roomId, 9, NOW), InvalidAccommodation);
  });
});

describe('guest stays and room calendar', () => {
  test('shows every room type and an accurate all-room total', () => {
    const { propertyId, roomId } = completeProperty();
    const familyRoomId = addRoomType(db, 'op-stay', propertyId, {
      name: 'Family Room', totalRooms: 4, maxAdults: 4, maxChildren: 2,
      freeChildren: 1, maxExtraBeds: 1, sizeSqm: 45, bathrooms: 1,
      bedType: 'King + Twin', bedCount: 3,
    }, NOW);

    createReservation(db, 'op-stay', propertyId, {
      roomTypeId: roomId, guestName: 'Verified Guest A', checkInDate: '2026-12-10',
      checkOutDate: '2026-12-12', rooms: 2, adults: 2, children: 0,
    }, NOW);
    createReservation(db, 'op-stay', propertyId, {
      roomTypeId: familyRoomId, guestName: 'Verified Guest B', checkInDate: '2026-12-10',
      checkOutDate: '2026-12-11', rooms: 1, adults: 3, children: 1,
    }, NOW);

    const calendar = accommodationCalendar(db, 'op-stay', propertyId, '2026-12-10', 2);
    assert.equal(calendar.rooms.length, 2);
    assert.deepEqual(calendar.rooms.map((room) => room.roomTypeName), ['Deluxe Sea View', 'Family Room']);
    assert.equal(calendar.total.days[0]?.totalRooms, 12);
    assert.equal(calendar.total.days[0]?.manualBooked, 3);
    assert.equal(calendar.total.days[0]?.available, 9);
    assert.equal(calendar.total.days[1]?.manualBooked, 2);
    assert.equal(calendar.total.days[1]?.available, 10);
  });

  test('prevents overlapping stays from exceeding the physical room count', () => {
    const { propertyId, roomId } = completeProperty();
    createReservation(db, 'op-stay', propertyId, {
      roomTypeId: roomId, guestName: 'First Guest', checkInDate: '2026-12-10',
      checkOutDate: '2026-12-12', rooms: 7, adults: 7, children: 0,
    }, NOW);

    assert.throws(() => createReservation(db, 'op-stay', propertyId, {
      roomTypeId: roomId, guestName: 'Overbooked Guest', checkInDate: '2026-12-11',
      checkOutDate: '2026-12-13', rooms: 2, adults: 2, children: 0,
    }, NOW), /Not enough physical rooms on 2026-12-11/);
    assert.equal(reservationsOf(db, 'op-stay', propertyId).length, 1);
  });

  test('cancellation preserves history, restores availability and enforces ownership', () => {
    const { propertyId, roomId } = completeProperty();
    const reservation = createReservation(db, 'op-stay', propertyId, {
      roomTypeId: roomId, guestName: 'Cancellation Guest', checkInDate: '2026-12-10',
      checkOutDate: '2026-12-12', rooms: 2, adults: 2, children: 0,
    }, NOW);
    assert.equal(accommodationCalendar(db, 'op-stay', propertyId, '2026-12-10', 1).total.days[0]?.available, 6);
    assert.throws(() => cancelReservation(db, 'op-other', reservation.id, NOW), InvalidAccommodation);

    cancelReservation(db, 'op-stay', reservation.id, new Date('2026-12-04T03:00:00.000Z'));
    cancelReservation(db, 'op-stay', reservation.id, new Date('2026-12-05T03:00:00.000Z'));

    const history = reservationsOf(db, 'op-stay', propertyId);
    assert.equal(history.length, 1);
    assert.equal(history[0]?.status, 'cancelled');
    assert.equal(history[0]?.cancelledAt, '2026-12-04T03:00:00.000Z');
    assert.equal(accommodationCalendar(db, 'op-stay', propertyId, '2026-12-10', 1).total.days[0]?.available, 8);
  });

  test('does not invent availability for an unconfirmed room count', () => {
    const property = draft();
    addRoomType(db, 'op-stay', property.id, {
      name: 'Count Pending', totalRooms: 1, roomCountPending: '1', maxAdults: 2,
      maxChildren: 0, freeChildren: 0, maxExtraBeds: 0, bathrooms: 1,
      bedType: 'Twin', bedCount: 2,
    }, NOW);

    const calendar = accommodationCalendar(db, 'op-stay', property.id, '2026-12-10', 1);
    assert.equal(calendar.rooms[0]?.days[0]?.state, 'unverified');
    assert.equal(calendar.rooms[0]?.days[0]?.available, null);
    assert.equal(calendar.total.days[0]?.state, 'unverified');
  });
});

describe('publishing', () => {
  test('a linked map business can expose sourced room facts without inventing rates or inventory', () => {
    const property = draft();
    addRoomType(db, 'op-stay', property.id, {
      name: 'Official sea-view room', totalRooms: 1, roomCountPending: '1', maxAdults: 2,
      maxChildren: 0, freeChildren: 0, maxExtraBeds: 0, sizeSqm: 32, bathrooms: 1,
      bedType: 'Twin', bedCount: 2, viewName: 'Sea',
    }, NOW);
    db.prepare('INSERT INTO users(id,display_name,created_at) VALUES (?,?,?)').run('owner', 'Owner', NOW.toISOString());
    db.prepare(`INSERT INTO local_shops
      (id,owner_id,name,category,area_key,lat,lng,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).run('shop-stay','owner','Sichang Seaview','ที่พัก','koh-sichang',13.159,100.805,NOW.toISOString(),NOW.toISOString());
    db.prepare(`INSERT INTO accommodation_catalog_links
      (shop_id,property_id,catalog_visible,linked_at) VALUES (?,?,1,?)`).run('shop-stay',property.id,NOW.toISOString());

    const detail = publicAccommodationCatalogByShop(db, 'shop-stay', {
      checkIn:'2026-12-10',checkOut:'2026-12-11',
    });
    assert.equal(detail.catalogStatus, 'catalog');
    assert.equal(detail.listingId, null);
    assert.equal(detail.shopId, 'shop-stay');
    assert.equal(detail.rooms[0]?.name, 'Official sea-view room');
    assert.equal(detail.rooms[0]?.roomCountVerified, false);
    assert.deepEqual(detail.rooms[0]?.rates, []);
  });

  test('publishes through the existing stay listing exactly once', () => {
    const { propertyId } = completeProperty();
    assert.deepEqual(publishProblems(db, 'op-stay', propertyId), []);

    const first = publishProperty(db, 'op-stay', propertyId, NOW);
    const again = publishProperty(db, 'op-stay', propertyId, NOW);

    assert.equal(first.status, 'published');
    assert.equal(again.listingId, first.listingId);
    assert.equal(count("SELECT COUNT(*) n FROM listings WHERE operator_id='op-stay' AND kind='stay'"), 1);
    const listing = db.prepare('SELECT from_thb, active FROM listings WHERE id=?').get(first.listingId) as { from_thb: number; active: number };
    assert.equal(listing.from_thb, 1800);
    assert.equal(listing.active, 1);
  });

  test('exposes published room types and date-specific rates without operator-only fields', () => {
    const { propertyId } = completeProperty();
    const published = publishProperty(db, 'op-stay', propertyId, NOW);
    const detail = publicAccommodationDetail(db, published.listingId!, {
      checkIn: '2026-12-10', checkOut: '2026-12-12',
    });

    assert.equal(detail.nameEn, 'Sichang Seaview');
    assert.equal(detail.rooms[0]?.name, 'Deluxe Sea View');
    assert.equal(detail.rooms[0]?.rates[0]?.availableRooms, 5);
    assert.equal(detail.rooms[0]?.rates[0]?.nightlyPriceTHB, 1800);
    assert.equal(detail.rooms[0]?.rates[0]?.totalPriceTHB, 3600);
    assert.ok(!('internalName' in detail.rooms[0]!), 'internal room name leaked');
    assert.ok(!('email' in detail), 'operator contact email leaked');
  });

  test('a draft is not readable through the public accommodation boundary', () => {
    const property = draft();
    assert.throws(() => publicAccommodationDetail(db, property.id), AccommodationNotFound);
  });
});

describe('a draft property never offers a Book button', () => {
  /*
    THE 400 THAT STARTED THIS. A shop catalogue card is reachable before the
    property is published, so an operator can see their own work in the app.
    `quoteStay` refuses anything unpublished - rightly, since an unfinished
    listing has agreed to sell nothing - but this card used to show a rate as
    available anyway, and the Book button answered 400 when pressed.
  */
  const linkedShop = () => {
    const property = draft();
    const roomTypeId = addRoomType(db, 'op-stay', property.id, {
      name: 'Sea-view room', totalRooms: 3, maxAdults: 2, maxChildren: 0, freeChildren: 0,
      maxExtraBeds: 0, sizeSqm: 32, bathrooms: 1, bedType: 'Twin', bedCount: 2, viewName: 'Sea',
      minRateTHB: 1800, maxRateTHB: 3600,
    }, NOW);
    const ratePlanId = addRatePlan(db, 'op-stay', property.id, {
      roomTypeId, name: 'Room only', includedGuests: 2,
      cancellationPolicy: 'Free.', paymentPolicy: 'At the property.',
      minAdvanceDays: 0, minNights: 1,
    }, NOW);
    setRateAndAvailability(db, 'op-stay', property.id, {
      roomTypeId, ratePlanId, startDate: '2026-12-10', endDate: '2026-12-20',
      roomsForSale: 3, priceTHB: 1800, minStay: 1,
    });
    db.prepare('INSERT INTO users(id,display_name,created_at) VALUES (?,?,?)')
      .run('owner2', 'Owner', NOW.toISOString());
    db.prepare(`INSERT INTO local_shops
      (id,owner_id,name,category,area_key,lat,lng,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?)`)
      .run('shop-draft', 'owner2', 'Sichang Bay', 'ที่พัก', 'koh-sichang', 13.159, 100.805,
        NOW.toISOString(), NOW.toISOString());
    db.prepare(`INSERT INTO accommodation_catalog_links
      (shop_id,property_id,catalog_visible,linked_at) VALUES (?,?,1,?)`)
      .run('shop-draft', property.id, NOW.toISOString());
    return { property, roomTypeId, ratePlanId };
  };

  const card = () => publicAccommodationCatalogByShop(db, 'shop-draft', {
    checkIn: '2026-12-11', checkOut: '2026-12-12',
  });

  test('a priced, open room on a draft property is not available, and says why', () => {
    linkedShop();
    const rates = card().rooms.flatMap((room) => room.rates);
    assert.equal(rates.length, 1, 'the rate is still described, just not sellable');
    assert.equal(rates[0]!.available, false, 'available true is what draws a Book button');
    assert.equal(rates[0]!.unavailableReason, 'not_published');
  });

  test('what the card promises is what quoteStay accepts', () => {
    /*
      The whole point: available===true must mean the booking code says yes.
      Walking both sides of the same room is the only way to keep two readers
      of one rule from drifting apart again.
    */
    const { roomTypeId, ratePlanId } = linkedShop();
    assert.equal(card().rooms[0]!.rates[0]!.available, false);
    assert.throws(() => quoteStay(db, {
      roomTypeId, ratePlanId, checkIn: '2026-12-11', checkOut: '2026-12-12',
      rooms: 1, adults: 2, children: 0,
    }, NOW), /not open for booking/);
  });

  test('the price is still shown, because a draft card is still a description', () => {
    linkedShop();
    assert.equal(card().rooms[0]!.rates[0]!.fromTHB, 1800,
      'hiding the price would make the card useless to the operator checking it');
  });
});
