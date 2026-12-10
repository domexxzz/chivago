/**
 * Idempotently imports the room facts Novotel publishes for Koh Si Chang.
 *
 * Sources checked 2026-12-03:
 * - https://all.accor.com/hotel/C2F8/index.en.shtml
 * - https://novotelsriracha.com/guest-rooms/https-all-accor-com-hotel-c2f8-index-en-shtml/
 *
 * Neither source publishes the physical room count per category. The required
 * legacy numeric field therefore remains an internal placeholder while
 * roomCountPending prevents availability or publication until the operator
 * confirms the real inventory. No prices or dated availability are invented.
 */

import { addRoomType } from './accommodation-service.ts';
import { openDb } from './db-node.ts';
import { randomUUID } from 'node:crypto';

const OPERATOR_ID = 'op-novotel-koh-sichang';
const SHOP_NAME = 'Novotel Koh Si Chang';
const SOURCE_NOTE = 'Official Accor C2F8 room facts; physical inventory pending operator confirmation';

const propertyPhotos = [
  ['https://m.ahstatic.com/is/image/accorhotels/TEMP_LEGACY_HCM_P_3990318:4by3?$1024_768$=', 'exterior', 'Novotel Koh Si Chang exterior and coastal setting'],
  ['https://m.ahstatic.com/is/image/accorhotels/TEMP_LEGACY_HCM_P_1352849:4by3?$1024_768$=', 'pool', 'Novotel Koh Si Chang swimming pool and sea view'],
  ['https://m.ahstatic.com/is/image/accorhotels/TEMP_LEGACY_HCM_P_1525550:4by3?$1024_768$=', 'other', 'Novotel Koh Si Chang island resort view'],
  ['https://m.ahstatic.com/is/image/accorhotels/TEMP_LEGACY_HCM_P_7194750:4by3?$1024_768$=', 'restaurant', 'Novotel Koh Si Chang hospitality area'],
] as const;

const rooms = [
  {
    name: 'Koh Si Chang Sea View Deluxe — Two Single Beds',
    sizeSqm: 32,
    bathrooms: 1,
    bedType: 'Single',
    bedCount: 2,
    viewName: 'Ocean / Sea view',
    balcony: '1',
    photoUrl: 'https://m.ahstatic.com/is/image/accorhotels/TEMP_LEGACY_HCM_P_3444773:4by3?$1024_768$=',
    photoAlt: 'Koh Si Chang Sea View Deluxe room with two single beds',
  },
  {
    name: 'Koh Si Chang Sea View Premier Villa — Two Single Beds',
    sizeSqm: 40,
    bathrooms: 1,
    bedType: 'Single',
    bedCount: 2,
    viewName: 'Ocean / Sea view',
    balcony: '1',
    photoUrl: 'https://m.ahstatic.com/is/image/accorhotels/TEMP_LEGACY_HCM_P_5029401:4by3?$1024_768$=',
    photoAlt: 'Koh Si Chang Sea View Premier Villa with two single beds',
  },
  {
    name: 'One Bedroom Pool Villa — Ocean Front View',
    sizeSqm: 46,
    bathrooms: 1,
    bedType: 'King',
    bedCount: 1,
    viewName: 'Ocean front / Sea view',
    photoUrl: 'https://m.ahstatic.com/is/image/accorhotels/TEMP_LEGACY_HCM_P_6987079:4by3?$1024_768$=',
    photoAlt: 'One Bedroom Pool Villa with ocean-front view',
  },
  {
    name: 'Two Bedroom Pool Villa — Ocean Front View',
    sizeSqm: 76,
    bathrooms: 2,
    bedType: 'King + Single',
    bedCount: 3,
    viewName: 'Ocean front / Sea view',
    balcony: '1',
    livingRoom: '1',
    photoUrl: 'https://m.ahstatic.com/is/image/accorhotels/TEMP_LEGACY_HCM_P_5613548:4by3?$1024_768$=',
    photoAlt: 'Two Bedroom Pool Villa with ocean-front view',
  },
] as const;

const db = openDb();
const property = db.prepare(
  'SELECT id FROM accommodation_properties WHERE operator_id=? AND status<>\'archived\' ORDER BY updated_at DESC LIMIT 1',
).get(OPERATOR_ID) as { id: string } | undefined;

if (!property) throw new Error(`Accommodation draft for ${OPERATOR_ID} was not found.`);
const shop = db.prepare(`SELECT id FROM local_shops
  WHERE category='ที่พัก' AND active=1 AND lower(trim(name))=lower(trim(?))
  ORDER BY updated_at DESC LIMIT 1`).get(SHOP_NAME) as { id:string } | undefined;
if (!shop) throw new Error(`Active accommodation profile '${SHOP_NAME}' was not found.`);

const existing = new Set((db.prepare(
  'SELECT name FROM accommodation_room_types WHERE property_id=? AND active=1',
).all(property.id) as unknown as { name: string }[]).map((room) => room.name));

let added = 0;
let propertyPhotosAdded = 0;
const knownPropertyPhotos = new Set((db.prepare(
  'SELECT source_url FROM accommodation_property_photos WHERE property_id=?',
).all(property.id) as unknown as { source_url: string }[]).map((photo)=>photo.source_url));
for (const [sourceUrl, category, altText] of propertyPhotos) {
  if (knownPropertyPhotos.has(sourceUrl)) continue;
  db.prepare(`INSERT INTO accommodation_property_photos
    (id,property_id,source_url,category,alt_text,sort_order) VALUES (?,?,?,?,?,?)`).run(
    randomUUID(),property.id,sourceUrl,category,altText,propertyPhotosAdded,
  );
  propertyPhotosAdded += 1;
}

for (const room of rooms) {
  if (existing.has(room.name)) continue;
  addRoomType(db, OPERATOR_ID, property.id, {
    ...room,
    internalName: SOURCE_NOTE,
    totalRooms: 1,
    roomCountPending: '1',
    maxAdults: 4,
    maxChildren: 0,
    freeChildren: 0,
    extraBedAllowed: '1',
    maxExtraBeds: 1,
    babyCotAllowed: '1',
    amenity_wifi: '1',
    amenity_air_conditioning: '1',
    amenity_tv: '1',
    amenity_coffee_maker: '1',
    amenity_private_bathroom: '1',
    amenity_safety_box: '1',
    amenity_work_desk: '1',
    ...('balcony' in room && room.balcony ? { amenity_balcony: '1' } : {}),
    photoCategory: 'wide',
  });
  added += 1;
}

db.prepare(`INSERT INTO accommodation_catalog_links (shop_id,property_id,catalog_visible,linked_at)
  VALUES (?,?,1,?) ON CONFLICT(shop_id) DO UPDATE SET
  property_id=excluded.property_id,catalog_visible=1,linked_at=excluded.linked_at`).run(
  shop.id, property.id, new Date().toISOString(),
);

console.log(JSON.stringify({ propertyId: property.id, shopId: shop.id, catalogVisible: true, propertyPhotosAdded, added, total: rooms.length }, null, 2));
