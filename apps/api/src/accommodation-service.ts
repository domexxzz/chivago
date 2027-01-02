import { randomUUID } from 'node:crypto';
import {
  PROPERTY_AMENITIES, ROOM_AMENITIES, isCalendarDate, isPropertyType, islandDateKey,
  type AccommodationPolicies, type AccommodationProperty, type AccommodationRatePlan,
  type AccommodationRoomType, type AccommodationPublicDetail, type AccommodationPublicPhoto,
  type AccommodationPublicRate, type PropertyAmenity, type RoomAmenity,
} from '@chivago/core';
import { row, rows, transact, type DB } from './db.ts';
import { blobStore, type BlobStore } from './blob-store.ts';
import {
  availabilityFor, closedToDepartureOn, MAX_STAY_NIGHTS, nightsBetween, sellableAcross, stayRestriction,
  firstShortNight,
} from './accommodation-availability.ts';
import { bookingOpenFor, closeToBookings } from './accommodation-booking-policy.ts';
import { bookingReference } from './accommodation-reference.ts';
import { endInquiryBookingOf } from './inquiry-stay.ts';
import { sniff } from './uploads.ts';

export class InvalidAccommodation extends Error {}

export class AccommodationNotFound extends Error {}

const accommodationPhotoKey = (id:string, ext:string) => `accommodation-rooms/${id.slice(0,2)}/${id}.${ext}`;

/** Store a public room photograph without trusting its filename or declared MIME type. */
export async function addRoomTypePhoto(
  db:DB, operatorId:string, propertyId:string, roomTypeId:string, bytes:Buffer,
  store:BlobStore=blobStore(),
):Promise<AccommodationPublicPhoto> {
  propertyOf(db, operatorId, propertyId);
  const room=row<{name:string}>(db.prepare(
    'SELECT name FROM accommodation_room_types WHERE id=? AND property_id=? AND active=1',
  ).get(roomTypeId,propertyId));
  if(!room) throw new InvalidAccommodation('Choose a room type from this property.');
  const {mime,ext}=sniff(bytes);
  const id=randomUUID(); const key=accommodationPhotoKey(id,ext);
  const sourceUrl=`/accommodation-media/${id}.${ext}`;
  await store.put(key,bytes);
  try {
    const sort=row<{n:number}>(db.prepare(
      'SELECT COALESCE(MAX(sort_order)+1,0) n FROM accommodation_room_photos WHERE room_type_id=?',
    ).get(roomTypeId))?.n??0;
    db.prepare(`INSERT INTO accommodation_room_photos
      (id,room_type_id,source_url,category,alt_text,sort_order) VALUES (?,?,?,?,?,?)`).run(
      id,roomTypeId,sourceUrl,'wide',`${room.name} room`,sort,
    );
    return {id,url:sourceUrl,category:'wide',altText:`${room.name} room`};
  } catch(error) {
    await store.delete(key).catch(()=>undefined);
    throw error;
  }
}

/*
  THE PROPERTY'S OWN PHOTOGRAPHS, as bytes.

  `updateFacilities` has always taken a `photoUrl`, which is a photograph
  that lives somewhere else and that this app does not hold. That is fine
  for a console where somebody already has the picture on a web server, and
  no use at all to an owner holding a phone with the picture on it. This is
  the same shape as `addRoomTypePhoto` directly above, for the same reason:
  one way in, with the file's own magic bytes deciding what it is.

  The bytes go to the blob store and the ROW HOLDS A URL, never the image
  itself. If the row fails to write, the blob is taken back out, so a
  failure cannot leave a file nobody can reach or delete.
*/
export async function addPropertyPhoto(
  db:DB, operatorId:string, propertyId:string, bytes:Buffer,
  category:unknown='other', store:BlobStore=blobStore(),
):Promise<AccommodationPublicPhoto> {
  const property=propertyOf(db, operatorId, propertyId);
  const {mime,ext}=sniff(bytes);
  void mime;
  const kind=fromSet(category, PROPERTY_PHOTO_CATEGORIES, 'other', 'property photo category');
  const id=randomUUID(); const key=accommodationPhotoKey(id,ext);
  const sourceUrl=`/accommodation-media/${id}.${ext}`;
  await store.put(key,bytes);
  try {
    const sort=row<{n:number}>(db.prepare(
      'SELECT COALESCE(MAX(sort_order)+1,0) n FROM accommodation_property_photos WHERE property_id=?',
    ).get(propertyId))?.n??0;
    const altText=`${property.nameEn||property.nameTh} ${kind}`;
    db.prepare(`INSERT INTO accommodation_property_photos
      (id,property_id,source_url,category,alt_text,sort_order) VALUES (?,?,?,?,?,?)`).run(
      id,propertyId,sourceUrl,kind,altText,sort,
    );
    return {id,url:sourceUrl,category:kind,altText};
  } catch(error) {
    await store.delete(key).catch(()=>undefined);
    throw error;
  }
}

/**
 * Resolve only files that still have a database photo row.
 *
 * BOTH TABLES. This used to look in the room photos alone, which was true
 * while room photos were the only ones with bytes behind them. A property
 * photo uploaded through `addPropertyPhoto` is served on the same path, so
 * a file is reachable while EITHER table still points at it - and gone
 * from the web the moment neither does.
 */
export async function readAccommodationPhoto(
  db:DB, filename:string, store:BlobStore=blobStore(),
):Promise<{bytes:Uint8Array;mime:string}|null> {
  const match=/^([0-9a-f-]{36})\.(jpg|png|webp)$/.exec(filename);
  if(!match) return null;
  const sourceUrl=`/accommodation-media/${filename}`;
  const known=row(db.prepare('SELECT id FROM accommodation_room_photos WHERE source_url=?').get(sourceUrl))
    ?? row(db.prepare('SELECT id FROM accommodation_property_photos WHERE source_url=?').get(sourceUrl));
  if(!known) return null;
  const bytes=await store.get(accommodationPhotoKey(match[1]!,match[2]!));
  if(!bytes) return null;
  const mime=match[2]==='jpg'?'image/jpeg':`image/${match[2]}`;
  return {bytes,mime};
}

export interface AccommodationGalleryPhoto {
  id: string;
  url: string;
  category: string;
  altText: string;
  roomName: string | null;
}

export interface AccommodationReservation {
  id:string;propertyId:string;roomTypeId:string;roomTypeName:string;guestName:string;guestPhone:string;
  roomNumber:string;checkInDate:string;checkOutDate:string;adults:number;children:number;rooms:number;
  status:'confirmed'|'checked_in'|'checked_out'|'cancelled';
  source:'manual'|'inquiry'|'traveller';note:string;
  /** The code the guest reads out at the desk. */
  reference:string;
  /** What the stay is worth, when anything priced it. A walk-in may not be. */
  totalTHB:number|null;
  cancelledReason:string;
  createdAt:string;updatedAt:string;cancelledAt:string|null;
}

export interface AccommodationCalendarCell {
  date:string;totalRooms:number;manualBooked:number;channelBooked:number;roomsClosed:number;held:number;
  available:number|null;stopSell:boolean;verified:boolean;
  state:'available'|'low'|'full'|'closed'|'unverified';
}

export interface AccommodationCalendarRow {
  roomTypeId:string|null;roomTypeName:string;verified:boolean;days:AccommodationCalendarCell[];
}

export interface AccommodationCalendar {
  propertyId:string;from:string;to:string;dates:string[];total:AccommodationCalendarRow;rooms:AccommodationCalendarRow[];
}

interface PropertyRow {
  id: string; operator_id: string; listing_id: string | null; status: AccommodationProperty['status'];
  name_th: string; name_en: string; property_type: AccommodationProperty['propertyType'];
  description_th: string; description_en: string; country: string; province: string; district: string;
  subdistrict: string; address_line: string; postal_code: string; lat: number | null; lng: number | null;
  phone: string; email: string; website: string; check_in_from: string; check_in_until: string;
  check_out_until: string; staff_languages: string; created_at: string; updated_at: string; published_at: string | null;
  takes_bookings_since: string | null;
  operator_name: string;
  photo_count: number; room_count: number; rate_count: number; inventory_count: number;
}

const propertySelect = `SELECT p.*,
  (SELECT h.name FROM hosts h WHERE h.id=p.operator_id) operator_name,
  (SELECT COUNT(*) FROM accommodation_property_photos ph WHERE ph.property_id=p.id) photo_count,
  (SELECT COUNT(*) FROM accommodation_room_types r WHERE r.property_id=p.id AND r.active=1) room_count,
  (SELECT COUNT(*) FROM accommodation_rate_plans rp WHERE rp.property_id=p.id AND rp.active=1) rate_count,
  (SELECT COUNT(*) FROM accommodation_inventory i JOIN accommodation_room_types r ON r.id=i.room_type_id WHERE r.property_id=p.id) inventory_count
  FROM accommodation_properties p`;

const jsonStrings = (value: string): string[] => {
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []; }
  catch { return []; }
};

function amenitiesOf(db: DB, propertyId: string): PropertyAmenity[] {
  return rows<{ amenity_key: string }>(db.prepare(
    'SELECT amenity_key FROM accommodation_property_amenities WHERE property_id=? ORDER BY amenity_key',
  ).all(propertyId)).map((r) => r.amenity_key).filter((v): v is PropertyAmenity =>
    (PROPERTY_AMENITIES as readonly string[]).includes(v));
}

function toProperty(db: DB, r: PropertyRow): AccommodationProperty {
  return {
    id: r.id, operatorId: r.operator_id, listingId: r.listing_id, status: r.status,
    nameTh: r.name_th, nameEn: r.name_en, propertyType: r.property_type,
    descriptionTh: r.description_th, descriptionEn: r.description_en,
    country: r.country, province: r.province, district: r.district, subdistrict: r.subdistrict,
    addressLine: r.address_line, postalCode: r.postal_code, lat: r.lat, lng: r.lng,
    phone: r.phone, email: r.email, website: r.website,
    checkInFrom: r.check_in_from, checkInUntil: r.check_in_until, checkOutUntil: r.check_out_until,
    staffLanguages: jsonStrings(r.staff_languages), amenities: amenitiesOf(db, r.id),
    photoCount: r.photo_count, roomTypeCount: r.room_count, ratePlanCount: r.rate_count,
    inventoryDayCount: r.inventory_count, createdAt: r.created_at, updatedAt: r.updated_at,
    publishedAt: r.published_at, takesBookingsSince: r.takes_bookings_since,
  };
}

export function propertiesOf(db: DB, operatorId: string): AccommodationProperty[] {
  return rows<PropertyRow>(db.prepare(`${propertySelect} WHERE p.operator_id=? ORDER BY p.updated_at DESC`).all(operatorId))
    .map((r) => toProperty(db, r));
}

export function propertyOf(db: DB, operatorId: string, propertyId: string): AccommodationProperty {
  const found = row<PropertyRow>(db.prepare(`${propertySelect} WHERE p.id=? AND p.operator_id=?`).get(propertyId, operatorId));
  if (!found) throw new InvalidAccommodation('That accommodation does not belong to this operator.');
  return toProperty(db, found);
}

const text = (value: unknown, max = 1000): string => String(value ?? '').trim().slice(0, max);
const whole = (value: unknown, name: string, min = 0): number => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min) throw new InvalidAccommodation(`${name} must be a whole number of at least ${min}.`);
  return n;
};
const optionalWhole = (value: unknown, name: string): number | null =>
  text(value) === '' ? null : whole(value, name);

const dateRange = (from:string,to:string):string[] => {
  const dates:string[]=[];
  for(let value=Date.parse(`${from}T00:00:00Z`),end=Date.parse(`${to}T00:00:00Z`);value<end;value+=86_400_000) {
    dates.push(new Date(value).toISOString().slice(0,10));
  }
  return dates;
};
const decimal = (value: unknown, name: string): number | null => {
  if (text(value) === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) throw new InvalidAccommodation(`${name} must be a number.`);
  return n;
};
const clock = (value: unknown, name: string): string => {
  const v = text(value, 5);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw new InvalidAccommodation(`${name} must use HH:MM.`);
  return v;
};
const url = (value: unknown, required: boolean): string => {
  const v = text(value, 1000);
  if (!v && !required) return '';
  try { const parsed = new URL(v); if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error(); }
  catch { throw new InvalidAccommodation('Photo and website URLs must start with http:// or https://.'); }
  return v;
};
const fromSet = (value: unknown, allowed: readonly string[], fallback: string, field: string): string => {
  const candidate = text(value, 30) || fallback;
  if (!allowed.includes(candidate)) throw new InvalidAccommodation(`Choose a supported ${field}.`);
  return candidate;
};

const PROPERTY_PHOTO_CATEGORIES = ['exterior', 'lobby', 'pool', 'restaurant', 'other'] as const;
const ROOM_PHOTO_CATEGORIES = ['wide', 'bed', 'bathroom', 'view', 'amenity'] as const;

export function createProperty(db: DB, operatorId: string, input: Record<string, unknown>, now = new Date()): AccommodationProperty {
  if (!row(db.prepare('SELECT id FROM hosts WHERE id=?').get(operatorId))) throw new InvalidAccommodation('Operator not found.');
  const nameTh = text(input.nameTh, 160); const nameEn = text(input.nameEn, 160);
  const propertyType = text(input.propertyType, 30);
  if (!nameTh || !nameEn) throw new InvalidAccommodation('Property name is required in Thai and English.');
  if (!isPropertyType(propertyType)) throw new InvalidAccommodation('Choose a supported property type.');
  const id = randomUUID(); const at = now.toISOString();
  db.prepare(`INSERT INTO accommodation_properties
    (id,operator_id,name_th,name_en,property_type,description_th,description_en,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(id, operatorId, nameTh, nameEn, propertyType,
      text(input.descriptionTh, 3000), text(input.descriptionEn, 3000), at, at);
  return propertyOf(db, operatorId, id);
}

export function updatePropertyInfo(db: DB, operatorId: string, propertyId: string, input: Record<string, unknown>, now = new Date()): void {
  propertyOf(db, operatorId, propertyId);
  const nameTh = text(input.nameTh, 160); const nameEn = text(input.nameEn, 160); const propertyType = text(input.propertyType, 30);
  if (!nameTh || !nameEn) throw new InvalidAccommodation('Property name is required in Thai and English.');
  if (!isPropertyType(propertyType)) throw new InvalidAccommodation('Choose a supported property type.');
  db.prepare(`UPDATE accommodation_properties SET name_th=?,name_en=?,property_type=?,description_th=?,description_en=?,updated_at=?
    WHERE id=? AND operator_id=?`).run(nameTh, nameEn, propertyType, text(input.descriptionTh, 3000), text(input.descriptionEn, 3000),
      now.toISOString(), propertyId, operatorId);
}

export function updateLocation(db: DB, operatorId: string, propertyId: string, input: Record<string, unknown>, now = new Date()): void {
  propertyOf(db, operatorId, propertyId);
  const lat = decimal(input.lat, 'Latitude'); const lng = decimal(input.lng, 'Longitude');
  if ((lat === null) !== (lng === null) || (lat !== null && (lat < -90 || lat > 90 || lng! < -180 || lng! > 180))) {
    throw new InvalidAccommodation('Latitude and longitude must be a valid pair.');
  }
  const email = text(input.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new InvalidAccommodation('Enter a valid contact email.');
  const website = text(input.website) ? url(input.website, false) : '';
  db.prepare(`UPDATE accommodation_properties SET country=?,province=?,district=?,subdistrict=?,address_line=?,postal_code=?,
    lat=?,lng=?,phone=?,email=?,website=?,updated_at=? WHERE id=? AND operator_id=?`).run(
    text(input.country, 80) || 'Thailand', text(input.province, 120), text(input.district, 120), text(input.subdistrict, 120),
    text(input.addressLine, 500), text(input.postalCode, 20), lat, lng, text(input.phone, 50), email, website,
    now.toISOString(), propertyId, operatorId);
}

export function updateFacilities(db: DB, operatorId: string, propertyId: string, input: Record<string, unknown>, now = new Date()): void {
  propertyOf(db, operatorId, propertyId);
  const requested = (PROPERTY_AMENITIES as readonly string[]).filter((key) => input[`amenity_${key}`] !== undefined);
  const languages = text(input.staffLanguages, 300).split(',').map((v) => v.trim()).filter(Boolean).slice(0, 12);
  transact(db, () => {
    db.prepare(`UPDATE accommodation_properties SET check_in_from=?,check_in_until=?,check_out_until=?,staff_languages=?,updated_at=?
      WHERE id=? AND operator_id=?`).run(clock(input.checkInFrom, 'Check-in start'), clock(input.checkInUntil, 'Check-in end'),
      clock(input.checkOutUntil, 'Check-out'), JSON.stringify(languages), now.toISOString(), propertyId, operatorId);
    db.prepare('DELETE FROM accommodation_property_amenities WHERE property_id=?').run(propertyId);
    for (const key of requested) db.prepare('INSERT INTO accommodation_property_amenities (property_id,amenity_key) VALUES (?,?)').run(propertyId, key);
    if (text(input.photoUrl)) {
      const count = row<{ n: number }>(db.prepare(
        'SELECT COUNT(*) n FROM accommodation_property_photos WHERE property_id=?',
      ).get(propertyId))?.n ?? 0;
      db.prepare(`INSERT INTO accommodation_property_photos
        (id,property_id,source_url,category,alt_text,sort_order) VALUES (?,?,?,?,?,?)`).run(
        randomUUID(), propertyId, url(input.photoUrl, true),
        fromSet(input.photoCategory, PROPERTY_PHOTO_CATEGORIES, 'other', 'property photo category'),
        text(input.photoAlt, 300), count);
    }
  });
}

interface RoomRow {
  id: string; property_id: string; name: string; internal_name: string; external_code: string; total_rooms: number;
  room_count_verified: number;
  min_rate_thb: number | null; max_rate_thb: number | null; max_adults: number; max_children: number; free_children: number;
  extra_bed_allowed: number; max_extra_beds: number; baby_cot_allowed: number; size_sqm: number | null; bathrooms: number;
  bed_type: string; bed_count: number; view_name: string; balcony: number; living_room: number; kitchen: number; photo_count: number;
}

export function roomTypesOf(db: DB, operatorId: string, propertyId: string): AccommodationRoomType[] {
  propertyOf(db, operatorId, propertyId);
  return rows<RoomRow>(db.prepare(`SELECT r.*,
    (SELECT COUNT(*) FROM accommodation_room_photos p WHERE p.room_type_id=r.id) photo_count
    FROM accommodation_room_types r WHERE r.property_id=? AND r.active=1 ORDER BY r.created_at`).all(propertyId)).map((r) => ({
      id:r.id, propertyId:r.property_id, name:r.name, internalName:r.internal_name, externalCode:r.external_code,
      totalRooms:r.total_rooms, roomCountVerified:Boolean(r.room_count_verified),
      minRateTHB:r.min_rate_thb, maxRateTHB:r.max_rate_thb, maxAdults:r.max_adults,
      maxChildren:r.max_children, freeChildren:r.free_children, extraBedAllowed:Boolean(r.extra_bed_allowed),
      maxExtraBeds:r.max_extra_beds, babyCotAllowed:Boolean(r.baby_cot_allowed), sizeSqm:r.size_sqm,
      bathrooms:r.bathrooms, bedType:r.bed_type, bedCount:r.bed_count, viewName:r.view_name,
      balcony:Boolean(r.balcony), livingRoom:Boolean(r.living_room), kitchen:Boolean(r.kitchen),
      amenities: rows<{amenity_key:string}>(db.prepare('SELECT amenity_key FROM accommodation_room_amenities WHERE room_type_id=?').all(r.id))
        .map((a)=>a.amenity_key).filter((v):v is RoomAmenity => (ROOM_AMENITIES as readonly string[]).includes(v)),
      photoCount:r.photo_count,
    }));
}

interface ReservationRow {
  id:string;property_id:string;room_type_id:string;room_type_name:string;guest_name:string;guest_phone:string;
  room_number:string;check_in_date:string;check_out_date:string;adults:number;children:number;rooms:number;
  status:'confirmed'|'checked_in'|'checked_out'|'cancelled';
  source:'manual'|'inquiry'|'traveller';note:string;reference:string;total_thb:number|null;
  cancelled_reason:string;created_at:string;updated_at:string;cancelled_at:string|null;
}

const reservationFrom=(r:ReservationRow):AccommodationReservation=>({
  id:r.id,propertyId:r.property_id,roomTypeId:r.room_type_id,roomTypeName:r.room_type_name,
  guestName:r.guest_name,guestPhone:r.guest_phone,roomNumber:r.room_number,
  checkInDate:r.check_in_date,checkOutDate:r.check_out_date,
  adults:r.adults,children:r.children,rooms:r.rooms,status:r.status,source:r.source,note:r.note,
  reference:r.reference,totalTHB:r.total_thb,cancelledReason:r.cancelled_reason,
  createdAt:r.created_at,updatedAt:r.updated_at,cancelledAt:r.cancelled_at,
});

export function reservationsOf(db:DB,operatorId:string,propertyId:string):AccommodationReservation[]{
  propertyOf(db,operatorId,propertyId);
  return rows<ReservationRow>(db.prepare(`SELECT ar.*,rt.name room_type_name
    FROM accommodation_reservations ar
    JOIN accommodation_room_types rt ON rt.id=ar.room_type_id
    WHERE ar.property_id=?
    ORDER BY CASE ar.status WHEN 'cancelled' THEN 1 ELSE 0 END, ar.check_in_date, ar.created_at DESC`).all(propertyId)).map(reservationFrom);
}

export function createReservation(
  db:DB,operatorId:string,propertyId:string,input:Record<string,unknown>,now=new Date(),
):AccommodationReservation{
  propertyOf(db,operatorId,propertyId);
  const roomTypeId=text(input.roomTypeId,80);
  const room=row<{id:string;name:string;total_rooms:number;room_count_verified:number}>(db.prepare(
    'SELECT id,name,total_rooms,room_count_verified FROM accommodation_room_types WHERE id=? AND property_id=? AND active=1',
  ).get(roomTypeId,propertyId));
  if(!room) throw new InvalidAccommodation('Choose a room type from this property.');
  if(!room.room_count_verified) throw new InvalidAccommodation('Confirm the physical room count before adding reservations.');
  const guestName=text(input.guestName,160); if(guestName.length<2) throw new InvalidAccommodation('Enter the guest name.');
  const checkInDate=text(input.checkInDate,10),checkOutDate=text(input.checkOutDate,10);
  if(!isCalendarDate(checkInDate)||!isCalendarDate(checkOutDate)||checkOutDate<=checkInDate) throw new InvalidAccommodation('Choose valid check-in and check-out dates.');
  if(nightsBetween(checkInDate,checkOutDate)>MAX_STAY_NIGHTS) throw new InvalidAccommodation(`A reservation may cover at most ${MAX_STAY_NIGHTS} nights.`);
  const roomsRequested=whole(input.rooms,'Rooms',1),adults=whole(input.adults,'Adults',1),children=whole(input.children,'Children',0);
  if(roomsRequested>room.total_rooms) throw new InvalidAccommodation('Reserved rooms exceed the physical room count.');
  /*
    ONE AVAILABILITY ANSWER, from accommodation-availability.ts. This used to
    count only this table and `rooms_booked`, so a room a traveller was in the
    middle of paying for could still be given away at the desk.

    Physical rather than sellable: the desk may write a walk-in into a night
    that was never opened for online sale, which is most nights for most
    small operators.
  */
  const nightly=availabilityFor(db,roomTypeId,checkInDate,checkOutDate,{now});
  /*
    NAME THE NIGHT THAT IS FULL, not just the shortfall. An operator looking
    at a two-week booking needs to know which night to move, and "not enough
    rooms" sends them to read the calendar themselves.
  */
  const full=nightly.find((day)=>day.physical<roomsRequested);
  if(full) {
    throw new InvalidAccommodation(
      `Not enough physical rooms on ${full.date}. ${full.physical} free, ${roomsRequested} requested.`,
    );
  }
  const id=randomUUID(),at=now.toISOString();
  db.prepare(`INSERT INTO accommodation_reservations
    (id,property_id,room_type_id,reference,guest_name,guest_phone,room_number,check_in_date,check_out_date,adults,children,rooms,status,source,note,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'confirmed','manual',?,?,?)`).run(
      id,propertyId,roomTypeId,bookingReference(db),guestName,text(input.guestPhone,60),text(input.roomNumber,80),checkInDate,checkOutDate,adults,children,roomsRequested,
      text(input.note,1000),at,at,
    );
  return reservationsOf(db,operatorId,propertyId).find((item)=>item.id===id)!;
}

export function cancelReservation(db:DB,operatorId:string,reservationId:string,now=new Date(),reason=''):void{
  transact(db,()=>{
    const found=row<{id:string;status:string}>(db.prepare(`SELECT ar.id,ar.status FROM accommodation_reservations ar
      JOIN accommodation_properties p ON p.id=ar.property_id WHERE ar.id=? AND p.operator_id=?`).get(reservationId,operatorId));
    if(!found) throw new InvalidAccommodation('Reservation not found.');
    if(found.status==='cancelled') return;
    // A page left open still offers the button after somebody else checked the
    // guest in. Cancelling then would sell the room they are sleeping in.
    if(found.status==='checked_in'||found.status==='checked_out') {
      throw new InvalidAccommodation('That guest has already checked in, so the booking cannot be cancelled.');
    }
    const at=now.toISOString();
    if(!endInquiryBookingOf(db,reservationId,{by:'operator',at})) {
      throw new InvalidAccommodation('The guest has confirmed this stay, so it cannot be cancelled. If nobody arrived, mark it as a no-show.');
    }
    db.prepare(`UPDATE accommodation_reservations SET status='cancelled',cancelled_at=?,cancelled_by=?,cancelled_by_role='operator',cancelled_reason=?,updated_at=? WHERE id=?`)
      .run(at,operatorId,reason.slice(0,300),at,reservationId);
  });
}

export function accommodationCalendar(
  db:DB,operatorId:string,propertyId:string,from:string,days=14,
):AccommodationCalendar{
  propertyOf(db,operatorId,propertyId);
  if(!isCalendarDate(from)) throw new InvalidAccommodation('Choose a valid calendar start date.');
  const span=Math.min(31,Math.max(1,Math.trunc(days)||14));
  const to=new Date(Date.parse(`${from}T00:00:00Z`)+span*86_400_000).toISOString().slice(0,10);
  const dates=dateRange(from,to),roomTypes=roomTypesOf(db,operatorId,propertyId);
  /*
    Availability comes from accommodation-availability.ts, which is also what
    the public room list and the booking path read. The two queries that used
    to live here counted reservations and `rooms_booked` but never a hold, so
    this calendar showed a room as free while a traveller was paying for it.
  */
  const nightly=new Map(roomTypes.map((room)=>[room.id,availabilityFor(db,room.id,from,to)]));
  const rooms:AccommodationCalendarRow[]=roomTypes.map((room)=>({
    roomTypeId:room.id,roomTypeName:room.name,verified:room.roomCountVerified,
    days:nightly.get(room.id)!.map((day)=>{
      const available=room.roomCountVerified?day.physical:null;
      const state:AccommodationCalendarCell['state']=!room.roomCountVerified?'unverified'
        :day.stopSell?'closed':available===0?'full':available!==null&&available<=2?'low':'available';
      return {date:day.date,totalRooms:day.totalRooms,manualBooked:day.reserved,channelBooked:day.channelBooked,
        roomsClosed:day.closed,held:day.held,available,stopSell:day.stopSell,verified:room.roomCountVerified,state};
    }),
  }));
  const totalDays=dates.map((date,index)=>{
    const cells=rooms.map((room)=>room.days[index]!),verified=cells.every((cell)=>cell.verified);
    const totalRooms=cells.reduce((sum,cell)=>sum+cell.totalRooms,0),manualBooked=cells.reduce((sum,cell)=>sum+cell.manualBooked,0);
    const channelBooked=cells.reduce((sum,cell)=>sum+cell.channelBooked,0),roomsClosed=cells.reduce((sum,cell)=>sum+cell.roomsClosed,0);
    const held=cells.reduce((sum,cell)=>sum+cell.held,0);
    const available=verified?cells.reduce((sum,cell)=>sum+(cell.available??0),0):null;
    const stopSell=cells.length>0&&cells.every((cell)=>cell.stopSell);
    const state:AccommodationCalendarCell['state']=!verified?'unverified':stopSell?'closed':available===0?'full':available!==null&&available<=Math.max(2,cells.length)?'low':'available';
    return {date,totalRooms,manualBooked,channelBooked,roomsClosed,held,available,stopSell,verified,state};
  });
  return {propertyId,from,to,dates,total:{roomTypeId:null,roomTypeName:'All room types',verified:totalDays.every((cell)=>cell.verified),days:totalDays},rooms};
}

/**
 * Refuse a room count smaller than what is already promised on some night.
 *
 * ROOMS OUT OF SERVICE ARE NOT ROOMS. Ten rooms with two shut cannot be cut
 * to eight under eight bookings. Saving a confirmed count unchanged is never
 * refused, whatever state the hotel is in: somebody correcting the room's
 * name is not the person to stop.
 */
const assertCountCoversBookings = (db: DB, roomTypeId: string, totalRooms: number, now: Date): void => {
  const room = row<{ total_rooms: number; room_count_verified: number; shut: number }>(db.prepare(`SELECT
    total_rooms,room_count_verified,(SELECT COUNT(*) FROM accommodation_room_units u
      WHERE u.room_type_id=rt.id AND u.status='out_of_service') shut
    FROM accommodation_room_types rt WHERE rt.id=?`).get(roomTypeId));
  if (!room || (room.room_count_verified && totalRooms >= room.total_rooms)) return;
  const spokenFor = row<{ n: number }>(db.prepare(`SELECT COALESCE(MAX(rooms_booked+rooms_closed),0) n
    FROM accommodation_inventory WHERE room_type_id=? AND stay_date>=?`).get(roomTypeId, islandDateKey(now)))?.n ?? 0;
  if (totalRooms < spokenFor || firstShortNight(db, roomTypeId, totalRooms - room.shut, now)) {
    throw new InvalidAccommodation('The room count cannot be lower than rooms already booked or closed.');
  }
};

/**
 * Turn a sourced/imported room count into an operator-confirmed inventory
 * ceiling. Importers intentionally leave this false because a marketing page
 * cannot prove how many physical rooms the property can actually sell.
 */
export function confirmRoomCount(
  db: DB, operatorId: string, propertyId: string, roomTypeId: string,
  totalRoomsInput: unknown, now = new Date(),
): void {
  propertyOf(db, operatorId, propertyId);
  const totalRooms = whole(totalRoomsInput, 'Number of rooms', 1);
  assertCountCoversBookings(db, roomTypeId, totalRooms, now);
  const result = db.prepare(`UPDATE accommodation_room_types
    SET total_rooms=?, room_count_verified=1
    WHERE id=? AND property_id=?`).run(totalRooms, roomTypeId, propertyId);
  if (Number(result.changes) !== 1) throw new InvalidAccommodation('Choose a room type from this property.');
  db.prepare('UPDATE accommodation_properties SET updated_at=? WHERE id=? AND operator_id=?')
    .run(now.toISOString(), propertyId, operatorId);
}

/** Host-scoped media for the accommodation dashboard and editor. */
export function accommodationGalleryOf(
  db: DB, operatorId: string, propertyId: string,
): AccommodationGalleryPhoto[] {
  propertyOf(db, operatorId, propertyId);
  return rows<{id:string;source_url:string;category:string;alt_text:string;room_name:string|null}>(db.prepare(`
    SELECT ph.id,ph.source_url,ph.category,ph.alt_text,NULL room_name,ph.sort_order,0 media_group
    FROM accommodation_property_photos ph WHERE ph.property_id=?
    UNION ALL
    SELECT ph.id,ph.source_url,ph.category,ph.alt_text,r.name room_name,ph.sort_order,1 media_group
    FROM accommodation_room_photos ph
    JOIN accommodation_room_types r ON r.id=ph.room_type_id
    WHERE r.property_id=? AND r.active=1
    ORDER BY media_group,sort_order,id`).all(propertyId,propertyId)).map((photo)=>({
      id:photo.id,url:photo.source_url,category:photo.category,altText:photo.alt_text,roomName:photo.room_name,
    }));
}

export function addRoomType(db: DB, operatorId: string, propertyId: string, input: Record<string, unknown>, now = new Date()): string {
  propertyOf(db, operatorId, propertyId);
  const name=text(input.name,120); const bedType=text(input.bedType,80);
  if (!name || !bedType) throw new InvalidAccommodation('Room name and bed type are required.');
  const total=whole(input.totalRooms,'Number of rooms',1), min=optionalWhole(input.minRateTHB,'Minimum rate'), max=optionalWhole(input.maxRateTHB,'Maximum rate');
  if (min!==null && max!==null && max<min) throw new InvalidAccommodation('Maximum rate cannot be lower than minimum rate.');
  const maxChildren=whole(input.maxChildren,'Maximum children'); const freeChildren=whole(input.freeChildren,'Free children');
  if (freeChildren>maxChildren) throw new InvalidAccommodation('Free children cannot exceed maximum children.');
  const id=randomUUID();
  transact(db,()=>{
    db.prepare(`INSERT INTO accommodation_room_types
      (id,property_id,name,internal_name,external_code,total_rooms,room_count_verified,min_rate_thb,max_rate_thb,max_adults,max_children,free_children,
       extra_bed_allowed,max_extra_beds,baby_cot_allowed,size_sqm,bathrooms,bed_type,bed_count,view_name,balcony,living_room,kitchen,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id,propertyId,name,text(input.internalName,120),text(input.externalCode,80),total,input.roomCountPending?0:1,min,max,
       whole(input.maxAdults,'Maximum adults',1),maxChildren,freeChildren,input.extraBedAllowed?1:0,whole(input.maxExtraBeds,'Maximum extra beds'),
       input.babyCotAllowed?1:0,decimal(input.sizeSqm,'Room size'),whole(input.bathrooms,'Bathrooms',1),bedType,whole(input.bedCount,'Bed count',1),
       text(input.viewName,120),input.balcony?1:0,input.livingRoom?1:0,input.kitchen?1:0,now.toISOString());
    for(const key of (ROOM_AMENITIES as readonly string[]).filter((k)=>input[`amenity_${k}`]!==undefined))
      db.prepare('INSERT INTO accommodation_room_amenities (room_type_id,amenity_key) VALUES (?,?)').run(id,key);
    if(text(input.photoUrl)) db.prepare(`INSERT INTO accommodation_room_photos
      (id,room_type_id,source_url,category,alt_text,sort_order) VALUES (?,?,?,?,?,0)`).run(
      randomUUID(), id, url(input.photoUrl,true),
      fromSet(input.photoCategory, ROOM_PHOTO_CATEGORIES, 'wide', 'room photo category'),
      text(input.photoAlt,300));
  });
  return id;
}

/**
 * The simple operator setup is also the source of truth for the public room
 * card. Older clients may still submit only name/count/price, so omitted room
 * facts deliberately retain their current values.
 */
export function updateRoomTypeBasics(
  db: DB, operatorId: string, propertyId: string, roomTypeId: string,
  input: Record<string, unknown>, now = new Date(),
): void {
  propertyOf(db, operatorId, propertyId);
  const room = row<{id:string;max_rate_thb:number|null;max_adults:number;max_children:number;free_children:number;size_sqm:number|null;
    bathrooms:number;bed_type:string;bed_count:number;view_name:string}>(db.prepare(
    `SELECT id,max_rate_thb,max_adults,max_children,free_children,size_sqm,bathrooms,bed_type,bed_count,view_name
     FROM accommodation_room_types WHERE id=? AND property_id=? AND active=1`,
  ).get(roomTypeId, propertyId));
  if (!room) throw new InvalidAccommodation('Choose a room type from this property.');
  const name = text(input.name, 120);
  if (!name) throw new InvalidAccommodation('Enter the room type name.');
  const totalRooms = whole(input.totalRooms, 'Number of rooms', 1);
  const minRateTHB = optionalWhole(input.minRateTHB, 'Starting nightly price');
  const maxRateTHB = minRateTHB !== null && room.max_rate_thb !== null && room.max_rate_thb < minRateTHB
    ? minRateTHB : room.max_rate_thb;
  const supplied = (key:string) => Object.prototype.hasOwnProperty.call(input, key);
  const maxAdults = supplied('maxAdults') ? whole(input.maxAdults, 'Maximum adults', 1) : room.max_adults;
  const maxChildren = supplied('maxChildren') ? whole(input.maxChildren, 'Maximum children') : room.max_children;
  if (maxChildren < room.free_children) throw new InvalidAccommodation('Maximum children cannot be lower than free children.');
  const sizeSqm = supplied('sizeSqm') ? decimal(input.sizeSqm, 'Room size') : room.size_sqm;
  const bathrooms = supplied('bathrooms') ? whole(input.bathrooms, 'Bathrooms', 1) : room.bathrooms;
  const bedType = supplied('bedType') ? text(input.bedType, 80) : room.bed_type;
  if (!bedType) throw new InvalidAccommodation('Enter the bed type.');
  const bedCount = supplied('bedCount') ? whole(input.bedCount, 'Bed count', 1) : room.bed_count;
  const viewName = supplied('viewName') ? text(input.viewName, 120) : room.view_name;

  assertCountCoversBookings(db, roomTypeId, totalRooms, now);

  const amenities = (ROOM_AMENITIES as readonly string[]).filter((key) => input[`amenity_${key}`] !== undefined);
  const photoUrl = text(input.photoUrl);
  transact(db, () => {
    db.prepare(`UPDATE accommodation_room_types SET name=?,total_rooms=?,room_count_verified=1,min_rate_thb=?,max_rate_thb=?,
      max_adults=?,max_children=?,size_sqm=?,bathrooms=?,bed_type=?,bed_count=?,view_name=?
      WHERE id=? AND property_id=?`).run(name, totalRooms, minRateTHB, maxRateTHB,
      maxAdults, maxChildren, sizeSqm, bathrooms, bedType, bedCount, viewName, roomTypeId, propertyId);
    db.prepare('DELETE FROM accommodation_room_amenities WHERE room_type_id=?').run(roomTypeId);
    for (const key of amenities) db.prepare(
      'INSERT INTO accommodation_room_amenities (room_type_id,amenity_key) VALUES (?,?)',
    ).run(roomTypeId, key);
    if (photoUrl) db.prepare(`INSERT INTO accommodation_room_photos
      (id,room_type_id,source_url,category,alt_text,sort_order)
      SELECT ?,?,?, 'wide',?,COALESCE((SELECT MAX(sort_order)+1 FROM accommodation_room_photos WHERE room_type_id=?),0)
      WHERE NOT EXISTS (SELECT 1 FROM accommodation_room_photos WHERE room_type_id=? AND source_url=?)`).run(
        randomUUID(), roomTypeId, url(photoUrl, true), `${name} room`, roomTypeId, roomTypeId, url(photoUrl, true),
      );
    db.prepare('UPDATE accommodation_properties SET updated_at=? WHERE id=? AND operator_id=?')
      .run(now.toISOString(), propertyId, operatorId);
  });
}

interface RateRow { id:string; property_id:string; room_type_id:string; name:string; breakfast_included:number; included_guests:number;
  cancellation_policy:string; payment_policy:string; min_advance_days:number; max_advance_days:number|null; min_nights:number; max_nights:number|null; active:number }
export function ratePlansOf(db: DB, operatorId: string, propertyId: string): AccommodationRatePlan[] {
  propertyOf(db,operatorId,propertyId);
  return rows<RateRow>(db.prepare('SELECT * FROM accommodation_rate_plans WHERE property_id=? AND active=1 ORDER BY created_at').all(propertyId)).map((r)=>({
    id:r.id,propertyId:r.property_id,roomTypeId:r.room_type_id,name:r.name,breakfastIncluded:Boolean(r.breakfast_included),
    includedGuests:r.included_guests,cancellationPolicy:r.cancellation_policy,paymentPolicy:r.payment_policy,
    minAdvanceDays:r.min_advance_days,maxAdvanceDays:r.max_advance_days,minNights:r.min_nights,maxNights:r.max_nights,active:Boolean(r.active),
  }));
}

export function addRatePlan(db:DB,operatorId:string,propertyId:string,input:Record<string,unknown>,now=new Date()):string{
  propertyOf(db,operatorId,propertyId); const roomId=text(input.roomTypeId,80);
  if(!row(db.prepare('SELECT id FROM accommodation_room_types WHERE id=? AND property_id=?').get(roomId,propertyId))) throw new InvalidAccommodation('Choose a room type from this property.');
  const name=text(input.name,120), cancellation=text(input.cancellationPolicy,1000), payment=text(input.paymentPolicy,1000);
  if(!name||!cancellation||!payment) throw new InvalidAccommodation('Rate name, cancellation and payment policies are required.');
  const minAdvance=whole(input.minAdvanceDays,'Minimum advance days'), maxAdvance=optionalWhole(input.maxAdvanceDays,'Maximum advance days');
  const minNights=whole(input.minNights,'Minimum nights',1), maxNights=optionalWhole(input.maxNights,'Maximum nights');
  if(maxAdvance!==null&&maxAdvance<minAdvance) throw new InvalidAccommodation('Maximum advance days cannot be lower than minimum.');
  if(maxNights!==null&&maxNights<minNights) throw new InvalidAccommodation('Maximum nights cannot be lower than minimum.');
  const id=randomUUID(); db.prepare(`INSERT INTO accommodation_rate_plans
    (id,property_id,room_type_id,name,breakfast_included,included_guests,cancellation_policy,payment_policy,min_advance_days,max_advance_days,min_nights,max_nights,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id,propertyId,roomId,name,input.breakfastIncluded?1:0,whole(input.includedGuests,'Included guests',1),cancellation,payment,minAdvance,maxAdvance,minNights,maxNights,now.toISOString());
  return id;
}

export function setRateAndAvailability(db:DB,operatorId:string,propertyId:string,input:Record<string,unknown>):number{
  propertyOf(db,operatorId,propertyId); const roomId=text(input.roomTypeId,80), rateId=text(input.ratePlanId,80);
  const room=row<{total_rooms:number;room_count_verified:number}>(db.prepare('SELECT total_rooms,room_count_verified FROM accommodation_room_types WHERE id=? AND property_id=?').get(roomId,propertyId));
  if(!room) throw new InvalidAccommodation('Choose a room type from this property.');
  if(!room.room_count_verified) throw new InvalidAccommodation('Confirm the physical room count before opening availability.');
  if(!row(db.prepare('SELECT id FROM accommodation_rate_plans WHERE id=? AND room_type_id=? AND property_id=?').get(rateId,roomId,propertyId))) throw new InvalidAccommodation('Choose a matching rate plan.');
  const start=text(input.startDate,10), end=text(input.endDate,10);
  if(!isCalendarDate(start)||!isCalendarDate(end)||end<start) throw new InvalidAccommodation('Choose a valid start and end date.');
  const days=Math.floor((Date.parse(end)-Date.parse(start))/86_400_000)+1;
  if(days>366) throw new InvalidAccommodation('Update at most 366 days at a time.');
  const sale=whole(input.roomsForSale,'Rooms for sale'); if(sale>room.total_rooms) throw new InvalidAccommodation('Rooms for sale cannot exceed total rooms.');
  const price=whole(input.priceTHB,'Daily price'); const min=whole(input.minStay,'Minimum stay',1), max=optionalWhole(input.maxStay,'Maximum stay');
  if(max!==null&&max<min) throw new InvalidAccommodation('Maximum stay cannot be lower than minimum stay.');
  transact(db,()=>{ for(let i=0;i<days;i+=1){ const day=new Date(Date.parse(start)+i*86_400_000).toISOString().slice(0,10);
    db.prepare(`INSERT INTO accommodation_inventory (room_type_id,stay_date,rooms_for_sale,stop_sell,min_stay,max_stay,closed_to_arrival,closed_to_departure)
      VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(room_type_id,stay_date) DO UPDATE SET rooms_for_sale=excluded.rooms_for_sale,stop_sell=excluded.stop_sell,min_stay=excluded.min_stay,max_stay=excluded.max_stay,closed_to_arrival=excluded.closed_to_arrival,closed_to_departure=excluded.closed_to_departure`).run(roomId,day,sale,input.stopSell?1:0,min,max,input.closedToArrival?1:0,input.closedToDeparture?1:0);
    db.prepare(`INSERT INTO accommodation_room_rates (rate_plan_id,stay_date,price_thb) VALUES (?,?,?)
      ON CONFLICT(rate_plan_id,stay_date) DO UPDATE SET price_thb=excluded.price_thb`).run(rateId,day,price);
  }}); return days;
}

export function policiesOf(db:DB,operatorId:string,propertyId:string):AccommodationPolicies|null{
  propertyOf(db,operatorId,propertyId); const r=row<{property_id:string;cancellation:string;payment:string;children:string;extra_bed:string;pets:string;smoking:string;deposit:string}>(db.prepare('SELECT * FROM accommodation_policies WHERE property_id=?').get(propertyId));
  return r?{propertyId:r.property_id,cancellation:r.cancellation,payment:r.payment,children:r.children,extraBed:r.extra_bed,pets:r.pets,smoking:r.smoking,deposit:r.deposit}:null;
}
export function savePolicies(db:DB,operatorId:string,propertyId:string,input:Record<string,unknown>,now=new Date()):void{
  propertyOf(db,operatorId,propertyId); const values=['cancellation','payment','children','extraBed','pets','smoking','deposit'].map((k)=>text(input[k],1000));
  if(values.some((v)=>!v)) throw new InvalidAccommodation('Complete every policy before publishing.');
  db.prepare(`INSERT INTO accommodation_policies (property_id,cancellation,payment,children,extra_bed,pets,smoking,deposit,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(property_id) DO UPDATE SET cancellation=excluded.cancellation,payment=excluded.payment,children=excluded.children,extra_bed=excluded.extra_bed,pets=excluded.pets,smoking=excluded.smoking,deposit=excluded.deposit,updated_at=excluded.updated_at`).run(propertyId,...values,now.toISOString());
}

/**
 * What is still missing before a property may be published.
 *
 * CODES, NOT SENTENCES. These used to be English sentences, which meant a
 * Thai console told a Thai operator "Every room type needs a rate plan." on
 * an otherwise Thai page - and an operator who cannot read the blocker
 * cannot clear it. The wording now lives next to the rest of the console's
 * wording, in the language the operator chose; this says only what is wrong.
 *
 * Each code also names the step that fixes it, so the panel can offer a way
 * there rather than leaving somebody to guess which of six steps it was.
 */
export type PublishBlocker =
  | 'description' | 'location' | 'property_photo' | 'no_room_type' | 'room_count'
  | 'room_photo' | 'rate_plan' | 'no_availability' | 'room_availability'
  | 'rate_price' | 'policies';

/** Which of the six steps clears each blocker. */
export const BLOCKER_STEP: Record<PublishBlocker, number> = {
  description: 1, location: 2, property_photo: 1, no_room_type: 4, room_count: 4,
  room_photo: 4, rate_plan: 5, no_availability: 5, room_availability: 5,
  rate_price: 5, policies: 6,
};

export function publishProblems(db:DB,operatorId:string,propertyId:string):PublishBlocker[]{
  const p=propertyOf(db,operatorId,propertyId), rooms=roomTypesOf(db,operatorId,propertyId), rates=ratePlansOf(db,operatorId,propertyId), problems:PublishBlocker[]=[];
  if(!p.descriptionTh||!p.descriptionEn) problems.push('description');
  if(!p.addressLine||!p.province||p.lat===null||p.lng===null||(!p.phone&&!p.email)) problems.push('location');
  if(p.photoCount<1) problems.push('property_photo');
  if(rooms.length<1) problems.push('no_room_type');
  if(rooms.some((r)=>!r.roomCountVerified)) problems.push('room_count');
  if(rooms.some((r)=>r.photoCount<1)) problems.push('room_photo');
  if(rooms.some((r)=>!rates.some((plan)=>plan.roomTypeId===r.id))) problems.push('rate_plan');
  if(p.inventoryDayCount<1) problems.push('no_availability');
  else if(rooms.some((room)=>!row(db.prepare(
    'SELECT 1 FROM accommodation_inventory WHERE room_type_id=? LIMIT 1',
  ).get(room.id)))) problems.push('room_availability');
  if(rates.some((rate)=>!row(db.prepare(
    'SELECT 1 FROM accommodation_room_rates WHERE rate_plan_id=? LIMIT 1',
  ).get(rate.id)))) problems.push('rate_price');
  if(!policiesOf(db,operatorId,propertyId)) problems.push('policies');
  return problems;
}

export function publishProperty(db:DB,operatorId:string,propertyId:string,now=new Date()):AccommodationProperty{
  const problems=publishProblems(db,operatorId,propertyId); if(problems.length) throw new InvalidAccommodation(problems.join(' '));
  const p=propertyOf(db,operatorId,propertyId); const at=now.toISOString();
  const from=row<{price:number}>(db.prepare(`SELECT MIN(rr.price_thb) price FROM accommodation_room_rates rr
    JOIN accommodation_rate_plans rp ON rp.id=rr.rate_plan_id WHERE rp.property_id=? AND rp.active=1`).get(propertyId))?.price ?? null;
  const where=[p.addressLine,p.subdistrict,p.district,p.province].filter(Boolean).join(', '); const listingId=p.listingId??randomUUID();
  transact(db,()=>{
    if(p.listingId) db.prepare(`UPDATE listings SET title_en=?,title_th=?,where_label=?,from_thb=?,active=1 WHERE id=? AND operator_id=?`).run(p.nameEn,p.nameTh,where,from,listingId,operatorId);
    else db.prepare(`INSERT INTO listings (id,operator_id,kind,title_en,title_th,where_label,from_thb,licence_no,active,created_at)
      VALUES (?,?, 'stay', ?,?,?,?,NULL,1,?)`).run(listingId,operatorId,p.nameEn,p.nameTh,where,from,at);
    db.prepare(`UPDATE accommodation_properties SET listing_id=?,status='published',published_at=COALESCE(published_at,?),updated_at=? WHERE id=? AND operator_id=?`).run(listingId,at,at,propertyId,operatorId);
  }); return propertyOf(db,operatorId,propertyId);
}

interface PublicPhotoRow { id:string; source_url:string; category:string; alt_text:string }
const publicPhotos = (records: PublicPhotoRow[]): AccommodationPublicPhoto[] => records.map((photo) => ({
  id: photo.id, url: photo.source_url, category: photo.category, altText: photo.alt_text,
}));

const stayDates = (checkIn: string, nights: number): string[] => Array.from({ length: nights }, (_, index) =>
  new Date(Date.parse(`${checkIn}T00:00:00Z`) + index * 86_400_000).toISOString().slice(0, 10));

/**
 * A published property's traveller-safe graph.
 *
 * The listing id is the public capability: drafts and archived properties do
 * not resolve, and operator-only fields (email, phone, internal room names and
 * channel-manager codes) never cross this boundary.
 */
function accommodationDetail(
  db: DB,
  listingId: string | null,
  range?: { checkIn?: string; checkOut?: string },
  shopId: string | null = null,
): AccommodationPublicDetail {
  const requestedCheckIn = text(range?.checkIn, 10);
  const requestedCheckOut = text(range?.checkOut, 10);
  if (Boolean(requestedCheckIn) !== Boolean(requestedCheckOut)) {
    throw new InvalidAccommodation('Choose both check-in and check-out dates.');
  }
  let stay: AccommodationPublicDetail['stay'] = null;
  if (requestedCheckIn) {
    if (!isCalendarDate(requestedCheckIn) || !isCalendarDate(requestedCheckOut) || requestedCheckOut <= requestedCheckIn) {
      throw new InvalidAccommodation('Choose a valid check-in and check-out range.');
    }
    const nights = Math.round((Date.parse(requestedCheckOut) - Date.parse(requestedCheckIn)) / 86_400_000);
    if (nights > 30) throw new InvalidAccommodation('Choose a stay of at most 30 nights.');
    stay = { checkIn: requestedCheckIn, checkOut: requestedCheckOut, nights };
  }

  const property = shopId
    ? row<PropertyRow & { operator_name:string; active:number }>(db.prepare(`${propertySelect}
        JOIN accommodation_catalog_links acl ON acl.property_id=p.id
        JOIN local_shops s ON s.id=acl.shop_id
        JOIN hosts h ON h.id=p.operator_id
        WHERE acl.shop_id=? AND acl.catalog_visible=1 AND s.active=1
          AND s.category='ที่พัก' AND p.status<>'archived'`).get(shopId))
    : row<PropertyRow & { operator_name:string; active:number }>(db.prepare(`${propertySelect}
        JOIN listings l ON l.id=p.listing_id
        JOIN hosts h ON h.id=p.operator_id
        WHERE p.listing_id=? AND p.status='published' AND l.active=1`).get(listingId));
  if (!property) throw new AccommodationNotFound(shopId
    ? 'Accommodation catalogue not found.'
    : 'Published accommodation not found.');

  const propertyPhotos = publicPhotos(rows<PublicPhotoRow>(db.prepare(`SELECT id,source_url,category,alt_text
    FROM accommodation_property_photos WHERE property_id=? ORDER BY sort_order,id`).all(property.id)));
  const policy = row<{property_id:string;cancellation:string;payment:string;children:string;extra_bed:string;pets:string;smoking:string;deposit:string}>(
    db.prepare('SELECT * FROM accommodation_policies WHERE property_id=?').get(property.id),
  );
  const policies: AccommodationPolicies | null = policy ? {
    propertyId: policy.property_id, cancellation: policy.cancellation, payment: policy.payment,
    children: policy.children, extraBed: policy.extra_bed, pets: policy.pets,
    smoking: policy.smoking, deposit: policy.deposit,
  } : null;

  const roomRows = rows<RoomRow>(db.prepare(`SELECT r.*,
    (SELECT COUNT(*) FROM accommodation_room_photos ph WHERE ph.room_type_id=r.id) photo_count
    FROM accommodation_room_types r WHERE r.property_id=? AND r.active=1 ORDER BY r.created_at,r.id`).all(property.id));
  const dates = stay ? stayDates(stay.checkIn, stay.nights) : [];
  const rooms = roomRows.map((room) => {
    const amenities = rows<{amenity_key:string}>(db.prepare(
      'SELECT amenity_key FROM accommodation_room_amenities WHERE room_type_id=? ORDER BY amenity_key',
    ).all(room.id)).map((item) => item.amenity_key).filter((value): value is RoomAmenity =>
      (ROOM_AMENITIES as readonly string[]).includes(value));
    const photos = publicPhotos(rows<PublicPhotoRow>(db.prepare(`SELECT id,source_url,category,alt_text
      FROM accommodation_room_photos WHERE room_type_id=? ORDER BY sort_order,id`).all(room.id)));
    const plans = rows<RateRow>(db.prepare(`SELECT * FROM accommodation_rate_plans
      WHERE property_id=? AND room_type_id=? AND active=1 ORDER BY created_at,id`).all(property.id,room.id));
    const rates: AccommodationPublicRate[] = plans.map((plan) => {
      const fromTHB = row<{price:number|null}>(db.prepare(
        'SELECT MIN(price_thb) price FROM accommodation_room_rates WHERE rate_plan_id=?',
      ).get(plan.id))?.price ?? null;
      const base = {
        id: plan.id, name: plan.name, breakfastIncluded: Boolean(plan.breakfast_included),
        includedGuests: plan.included_guests, cancellationPolicy: plan.cancellation_policy,
        paymentPolicy: plan.payment_policy, fromTHB,
      };
      /*
        A DRAFT PROPERTY CANNOT BE BOOKED, AND MUST NOT OFFER TO BE.

        This card is reachable before the property is published - through the
        shop catalogue - so an operator can see their own work in the app.
        `quoteStay` refuses anything unpublished, which is right: an unfinished
        listing has no policies and nobody has agreed to sell anything. But
        this block never said so, so a room with a rate and open nights drew a
        Book button that answered 400 the moment it was pressed.

        The traveller-facing rule is one rule: a rate is available only where
        the booking code would accept it.
      */
      if (property.status !== 'published') return {
        ...base, nightlyPriceTHB: null, totalPriceTHB: null, availableRooms: null,
        available: false, unavailableReason: 'not_published' as const,
      };
      if (!stay) return {
        ...base, nightlyPriceTHB: null, totalPriceTHB: null, availableRooms: null,
        available: null, unavailableReason: 'choose_dates' as const,
      };
      /*
        THE SAME AVAILABILITY THE OPERATOR SEES. This block used to subtract
        only `rooms_booked`, so every stay an operator wrote at the desk was
        invisible here and the room stayed on sale after it was taken.
      */
      const nightly = availabilityFor(db, room.id, stay.checkIn, stay.checkOut);
      const priceRows = rows<{stay_date:string;price_thb:number}>(db.prepare(`SELECT stay_date,price_thb
        FROM accommodation_room_rates WHERE rate_plan_id=? AND stay_date>=? AND stay_date<? ORDER BY stay_date`).all(
        plan.id, stay.checkIn, stay.checkOut,
      ));
      // A night with no price is not sellable even when a room is free: we
      // would have to invent what to charge for it.
      if (priceRows.length !== dates.length
        || priceRows.some((day, index) => day.stay_date !== dates[index])) {
        return { ...base, nightlyPriceTHB:null,totalPriceTHB:null,availableRooms:null,available:false,unavailableReason:'no_inventory' as const };
      }
      const reason = stayRestriction(nightly, closedToDepartureOn(db, room.id, stay.checkOut));
      if (reason && reason !== 'sold_out') {
        return { ...base,nightlyPriceTHB:null,totalPriceTHB:null,availableRooms:null,available:false,unavailableReason:reason };
      }
      const availableRooms = sellableAcross(nightly);
      const totalPriceTHB = priceRows.reduce((sum, day) => sum + day.price_thb, 0);
      return {
        ...base, nightlyPriceTHB: priceRows[0]!.price_thb, totalPriceTHB,
        availableRooms, available: availableRooms > 0,
        unavailableReason: availableRooms > 0 ? null : 'sold_out' as const,
      };
    });
    return {
      id:room.id, name:room.name, totalRooms:room.total_rooms,
      roomCountVerified:Boolean(room.room_count_verified), minRateTHB:room.min_rate_thb,
      maxRateTHB:room.max_rate_thb, maxAdults:room.max_adults, maxChildren:room.max_children,
      freeChildren:room.free_children, extraBedAllowed:Boolean(room.extra_bed_allowed),
      maxExtraBeds:room.max_extra_beds, babyCotAllowed:Boolean(room.baby_cot_allowed), sizeSqm:room.size_sqm,
      bathrooms:room.bathrooms, bedType:room.bed_type, bedCount:room.bed_count, viewName:room.view_name,
      balcony:Boolean(room.balcony), livingRoom:Boolean(room.living_room), kitchen:Boolean(room.kitchen),
      amenities, photos, rates,
    };
  });

  return {
    listingId: property.listing_id, shopId,
    catalogStatus: property.status === 'published' ? 'published' : 'catalog',
    propertyId: property.id, operatorName: property.operator_name,
    nameTh: property.name_th, nameEn: property.name_en, propertyType: property.property_type,
    descriptionTh: property.description_th, descriptionEn: property.description_en,
    address: [property.address_line,property.subdistrict,property.district,property.province,property.postal_code]
      .filter(Boolean).join(', '),
    lat: property.lat, lng: property.lng, checkInFrom: property.check_in_from,
    checkInUntil: property.check_in_until, checkOutUntil: property.check_out_until,
    staffLanguages: jsonStrings(property.staff_languages), amenities: amenitiesOf(db,property.id),
    photos: propertyPhotos, policies, rooms, stay,
    /*
      Said with the rates rather than looked up separately, so a screen can
      never draw a Book button next to prices this deployment will not sell.
    */
    bookingOpen: bookingOpenFor(db, property.id),
  };
}

/** A complete, published property opened through the stays marketplace. */
export function publicAccommodationDetail(
  db: DB,
  listingId: string,
  range?: { checkIn?: string; checkOut?: string },
): AccommodationPublicDetail {
  return accommodationDetail(db, listingId, range);
}

/**
 * The public room catalogue explicitly linked to a map business.
 *
 * A catalogue can be visible before rates and physical inventory are ready;
 * that state is carried to the client as `catalogStatus='catalog'` and never
 * becomes availability or a booking claim.
 */
export function publicAccommodationCatalogByShop(
  db: DB,
  shopId: string,
  range?: { checkIn?: string; checkOut?: string },
): AccommodationPublicDetail {
  return accommodationDetail(db, null, range, shopId);
}

/* ------------------------------------------------- taking things away -- */
/*
  UNDOING A CATALOGUE MISTAKE.

  None of this existed: a rate plan added by accident was permanent, a room
  type typed twice stayed twice, and a property published early could not be
  taken back. Everything below RETIRES rather than erases wherever a booking
  can point at the thing, because a guest arriving with a reference to a rate
  that no longer exists is a worse problem than a tidy catalogue is a benefit.
*/

/**
 * Whether anything still points at this rate plan or room type: a
 * reservation, live or cancelled, or a hold somebody could still pay for.
 *
 * Booking attempts nobody finished are cleared first. They point at the row
 * too, and the tables enforce it, so one abandoned basket used to make the
 * delete fail with a database error instead of an answer.
 */
const isInUse = (
  db: DB, column: 'rate_plan_id' | 'room_type_id', id: string, now: Date,
): boolean => {
  db.prepare(`DELETE FROM accommodation_booking_holds WHERE ${column}=? AND reservation_id IS NULL
    AND (status IN ('expired','abandoned') OR expires_at<=?)`).run(id, now.toISOString());
  return Boolean(
    row(db.prepare(`SELECT 1 FROM accommodation_reservations WHERE ${column}=? LIMIT 1`).get(id))
    || row(db.prepare(`SELECT 1 FROM accommodation_booking_holds WHERE ${column}=? LIMIT 1`).get(id)),
  );
};

/**
 * Stop offering a rate.
 *
 * Deleted outright when nothing has ever been booked on it - the common case,
 * which is somebody adding the wrong plan a minute ago. Otherwise deactivated,
 * which takes it off sale while the bookings that used it keep resolving.
 */
export function removeRatePlan(
  db: DB, operatorId: string, propertyId: string, ratePlanId: string, now = new Date(),
): 'deleted' | 'retired' {
  propertyOf(db, operatorId, propertyId);
  const plan = row<{ id: string }>(db.prepare(
    'SELECT id FROM accommodation_rate_plans WHERE id=? AND property_id=?',
  ).get(ratePlanId, propertyId));
  if (!plan) throw new InvalidAccommodation('Rate plan not found.');
  if (isInUse(db, 'rate_plan_id', ratePlanId, now)) {
    db.prepare('UPDATE accommodation_rate_plans SET active=0 WHERE id=?').run(ratePlanId);
    return 'retired';
  }
  return transact(db, () => {
    db.prepare('DELETE FROM accommodation_room_rates WHERE rate_plan_id=?').run(ratePlanId);
    db.prepare('DELETE FROM accommodation_rate_plans WHERE id=?').run(ratePlanId);
    return 'deleted' as const;
  });
}

/**
 * Stop offering a room type.
 *
 * Refused outright while it is the property's only active room, because a
 * published property with no rooms is a listing that cannot be booked and
 * says nothing about why.
 */
export function removeRoomType(
  db: DB, operatorId: string, propertyId: string, roomTypeId: string, now = new Date(),
): 'deleted' | 'retired' {
  propertyOf(db, operatorId, propertyId);
  const roomType = row<{ id: string }>(db.prepare(
    'SELECT id FROM accommodation_room_types WHERE id=? AND property_id=?',
  ).get(roomTypeId, propertyId));
  if (!roomType) throw new InvalidAccommodation('Room type not found.');
  const activeCount = row<{ n: number }>(db.prepare(
    'SELECT COUNT(*) n FROM accommodation_room_types WHERE property_id=? AND active=1',
  ).get(propertyId))?.n ?? 0;
  const isActive = Boolean(row(db.prepare(
    'SELECT 1 FROM accommodation_room_types WHERE id=? AND active=1',
  ).get(roomTypeId)));
  const published = row<{ status: string }>(db.prepare(
    'SELECT status FROM accommodation_properties WHERE id=?',
  ).get(propertyId))?.status === 'published';
  if (published && isActive && activeCount <= 1) {
    throw new InvalidAccommodation('A published property needs at least one room type. Unpublish it first.');
  }
  if (isInUse(db, 'room_type_id', roomTypeId, now)) {
    db.prepare('UPDATE accommodation_room_types SET active=0 WHERE id=?').run(roomTypeId);
    db.prepare('UPDATE accommodation_rate_plans SET active=0 WHERE room_type_id=?').run(roomTypeId);
    return 'retired';
  }
  return transact(db, () => {
    db.prepare(`DELETE FROM accommodation_room_rates WHERE rate_plan_id IN
      (SELECT id FROM accommodation_rate_plans WHERE room_type_id=?)`).run(roomTypeId);
    db.prepare('DELETE FROM accommodation_rate_plans WHERE room_type_id=?').run(roomTypeId);
    db.prepare('DELETE FROM accommodation_inventory WHERE room_type_id=?').run(roomTypeId);
    db.prepare('DELETE FROM accommodation_room_types WHERE id=?').run(roomTypeId);
    return 'deleted' as const;
  });
}

/**
 * Take a property back off the marketplace.
 *
 * The listing is deactivated rather than deleted and the property returns to
 * 'draft', so publishing again is the same button it was the first time. Live
 * bookings are NOT cancelled: the guests who hold them are still coming, and
 * withdrawing a listing is a sales decision, not a cancellation.
 */
export function unpublishProperty(
  db: DB, operatorId: string, propertyId: string, now = new Date(),
): AccommodationProperty {
  const property = propertyOf(db, operatorId, propertyId);
  if (property.status !== 'published') return property;
  transact(db, () => {
    if (property.listingId) {
      db.prepare('UPDATE listings SET active=0 WHERE id=? AND operator_id=?')
        .run(property.listingId, operatorId);
    }
    db.prepare("UPDATE accommodation_properties SET status='draft',updated_at=? WHERE id=? AND operator_id=?")
      .run(now.toISOString(), propertyId, operatorId);
    /* What it promised was about the rooms as they were. Published again, it is asked again. */
    closeToBookings(db, propertyId, now);
  });
  return propertyOf(db, operatorId, propertyId);
}

/** Remove one photograph from a property or one of its rooms. */
export function removePhoto(
  db: DB, operatorId: string, propertyId: string, scope: 'property' | 'room', photoId: string,
): void {
  propertyOf(db, operatorId, propertyId);
  const result = scope === 'property'
    ? db.prepare('DELETE FROM accommodation_property_photos WHERE id=? AND property_id=?')
      .run(photoId, propertyId)
    : db.prepare(`DELETE FROM accommodation_room_photos WHERE id=? AND room_type_id IN
        (SELECT id FROM accommodation_room_types WHERE property_id=?)`).run(photoId, propertyId);
  if (!Number(result.changes ?? 0)) throw new InvalidAccommodation('Photo not found.');
}

/* ------------------------------------------------- the rooms themselves -- */
/*
  LISTING ROOM NUMBERS.

  Saying which rooms a property actually has. An addition - nothing here is
  required, and a property that ignores all of it sells exactly as before.

  `total_rooms` IS HOW MANY ROOMS EXIST. Numbering rooms can raise it and
  correcting a typing mistake can lower it; taking a room out of service does
  neither, because the room is still there. What can be sold tonight is worked
  out from both, in `USABLE_ROOMS_SQL`.
*/

export interface AccommodationRoomUnit {
  id: string;
  roomTypeId: string;
  roomNumber: string;
  floor: string;
  status: 'active' | 'out_of_service';
  note: string;
}

interface UnitRow {
  id: string; room_type_id: string; room_number: string; floor: string;
  status: 'active' | 'out_of_service'; note: string;
}

/**
 * Natural order, so 9 comes before 10 and A-2 before A-10.
 *
 * Plain string sort puts "301" next to "30" and a hotel's room list stops
 * being readable at the first two-digit floor.
 */
const byRoomNumber = (a: string, b: string): number =>
  a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });

export function roomUnits(db: DB, operatorId: string, propertyId: string): AccommodationRoomUnit[] {
  propertyOf(db, operatorId, propertyId);
  return rows<UnitRow>(db.prepare(
    'SELECT * FROM accommodation_room_units WHERE property_id=?',
  ).all(propertyId))
    .map((r) => ({
      id: r.id, roomTypeId: r.room_type_id, roomNumber: r.room_number,
      floor: r.floor, status: r.status, note: r.note,
    }))
    .sort((a, b) => byRoomNumber(a.roomNumber, b.roomNumber));
}

/** How many rooms of each type are listed, and how many can be slept in. */
export function roomUnitCounts(
  db: DB, operatorId: string, propertyId: string,
): Record<string, { listed: number; active: number }> {
  const counts: Record<string, { listed: number; active: number }> = {};
  for (const unit of roomUnits(db, operatorId, propertyId)) {
    const entry = counts[unit.roomTypeId] ?? { listed: 0, active: 0 };
    entry.listed += 1;
    if (unit.status === 'active') entry.active += 1;
    counts[unit.roomTypeId] = entry;
  }
  return counts;
}

const MAX_ROOM_NUMBERS = 2000;
const TOO_MANY_ROOM_NUMBERS = 'That is more than 2,000 rooms. Add them a block at a time.';

/**
 * The numbers a pattern would produce, without writing anything.
 *
 * Separated from the write so the console can show an operator the first and
 * last room it is about to create before they commit to a hundred of them.
 * A hotel that discovers it has just made 1101..1150 by mistake has a tedious
 * afternoon ahead; showing the list first costs nothing.
 */
export function previewRoomNumbers(input: Record<string, unknown>): string[] {
  const listed = String(input.numbers ?? '').split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
  if (listed.length) {
    const numbers = [...new Set(listed)];
    if (numbers.length > MAX_ROOM_NUMBERS) throw new InvalidAccommodation(TOO_MANY_ROOM_NUMBERS);
    if (numbers.some((number) => number.length > 20)) {
      throw new InvalidAccommodation('A room number can be at most 20 characters.');
    }
    return numbers;
  }

  const floors = Math.trunc(Number(input.floors ?? 1));
  const perFloor = Math.trunc(Number(input.perFloor ?? 0));
  const firstFloor = Math.trunc(Number(input.firstFloor ?? 1));
  const prefix = String(input.prefix ?? '');
  if (!Number.isFinite(floors) || floors < 1) throw new InvalidAccommodation('Floors must be at least 1.');
  if (!Number.isFinite(perFloor) || perFloor < 1) {
    throw new InvalidAccommodation('Enter how many rooms are on each floor, or list the room numbers.');
  }
  if (floors * perFloor > MAX_ROOM_NUMBERS) throw new InvalidAccommodation(TOO_MANY_ROOM_NUMBERS);
  /*
    101, 102 ... 201, 202: the near-universal hotel convention, floor then a
    two-digit room. Anything that is not this - villas, wings, a building that
    numbers straight through - is the `numbers` list above, which is why that
    is checked first rather than treated as the exotic case.
  */
  const made: string[] = [];
  for (let floor = firstFloor; floor < firstFloor + floors; floor += 1) {
    for (let room = 1; room <= perFloor; room += 1) {
      made.push(`${prefix}${floor}${String(room).padStart(2, '0')}`);
    }
  }
  return made;
}

export interface RoomNumbersAdded {
  added: string[];
  /** Numbers the property already had. Skipped, not an error. */
  skipped: string[];
  totalRooms: number;
}

/**
 * Create the room numbers, and make sure `total_rooms` covers them.
 *
 * `room_count_verified` exists so ChivarGo never guesses how many rooms a
 * property has. Enumerating them one by one is not a guess - it is the
 * operator stating it in the most explicit form there is - so a list that
 * covers the count confirms it.
 *
 * THE COUNT IS ONLY EVER RAISED. Somebody numbering a thirty-room building
 * types the first floor and stops for lunch; writing the length of the list
 * over the count took twenty-five rooms off sale. A list shorter than a count
 * nobody confirmed is two answers to one question, so it stays unconfirmed,
 * and the room stays off sale, until the operator says which is right.
 */
export function addRoomNumbers(
  db: DB, operatorId: string, propertyId: string, input: Record<string, unknown>, now = new Date(),
): RoomNumbersAdded {
  propertyOf(db, operatorId, propertyId);
  const roomTypeId = String(input.roomTypeId ?? '');
  const room = row<{ total_rooms: number }>(db.prepare(
    'SELECT total_rooms FROM accommodation_room_types WHERE id=? AND property_id=? AND active=1',
  ).get(roomTypeId, propertyId));
  if (!room) throw new InvalidAccommodation('Choose a room type for these rooms.');

  const wanted = previewRoomNumbers(input);
  if (!wanted.length) throw new InvalidAccommodation('No room numbers to add.');

  return transact(db, () => {
    const taken = new Set(rows<{ room_number: string }>(db.prepare(
      'SELECT room_number FROM accommodation_room_units WHERE property_id=?',
    ).all(propertyId)).map((r) => r.room_number));
    const added: string[] = [];
    const skipped: string[] = [];
    const insert = db.prepare(`INSERT INTO accommodation_room_units
      (id,property_id,room_type_id,room_number,floor,status,note,created_at)
      VALUES (?,?,?,?,?,'active','',?)`);
    for (const number of wanted) {
      if (taken.has(number)) { skipped.push(number); continue; }
      insert.run(randomUUID(), propertyId, roomTypeId, number, String(input.prefix ?? '') ? '' : number.slice(0, -2), now.toISOString());
      taken.add(number);
      added.push(number);
    }
    const listed = listedRooms(db, roomTypeId);
    if (listed >= room.total_rooms) {
      db.prepare('UPDATE accommodation_room_types SET total_rooms=?, room_count_verified=1 WHERE id=?')
        .run(listed, roomTypeId);
    }
    return { added, skipped, totalRooms: Math.max(room.total_rooms, listed) };
  });
}

const listedRooms = (db: DB, roomTypeId: string): number => row<{ n: number }>(db.prepare(
  'SELECT COUNT(*) n FROM accommodation_room_units WHERE room_type_id=?',
).get(roomTypeId))?.n ?? 0;

/**
 * Refuse to take away a room somebody has been given.
 *
 * The booking is named, because the desk has to do something about it: move
 * them, then close the room. By reference and not by guest: the console carries
 * this sentence in a web address, and those are logged.
 */
const assertNobodyIsPutIn = (db: DB, unit: UnitRow, now: Date): void => {
  const held = row<{ reference: string; check_in_date: string }>(db.prepare(`
    SELECT r.reference,r.check_in_date FROM accommodation_reservation_rooms rr
    JOIN accommodation_reservations r ON r.id=rr.reservation_id
    WHERE rr.room_unit_id=? AND r.status IN ('pending','confirmed','checked_in') AND r.check_out_date>?
    ORDER BY r.check_in_date LIMIT 1`).get(unit.id, islandDateKey(now)));
  if (!held) return;
  throw new InvalidAccommodation(
    `Room ${unit.room_number} is given to booking ${held.reference} from ${held.check_in_date}. Move them to another room first.`,
  );
};

/**
 * A room that exists and cannot be slept in, or one that is back.
 *
 * Only the room's own row is written. Availability takes the rooms out of
 * service off the count when it is read, so closing the last one gives zero
 * and reopening it gives everything back.
 *
 * NOT REFUSED ON A FULL NIGHT. A burst pipe is a fact, and a console that
 * will not record it is one the desk stops using. `shortNightsOf` says which
 * night now has more guests than rooms, beside the button that did it.
 */
export function setRoomUnitStatus(
  db: DB, operatorId: string, propertyId: string, unitId: string,
  status: 'active' | 'out_of_service', note = '', now = new Date(),
): AccommodationRoomUnit {
  propertyOf(db, operatorId, propertyId);
  const unit = row<UnitRow>(db.prepare(
    'SELECT * FROM accommodation_room_units WHERE id=? AND property_id=?',
  ).get(unitId, propertyId));
  if (!unit) throw new InvalidAccommodation('That room is not on this property.');
  if (status === 'out_of_service') assertNobodyIsPutIn(db, unit, now);
  const kept = text(note, 300);
  db.prepare('UPDATE accommodation_room_units SET status=?, note=? WHERE id=?').run(status, kept, unitId);
  return {
    id: unit.id, roomTypeId: unit.room_type_id, roomNumber: unit.room_number,
    floor: unit.floor, status, note: kept,
  };
}

/**
 * A number typed by mistake, before anybody slept in it.
 *
 * The count follows it down only when every room was numbered, because only
 * then was the mistake counted. On a half-numbered building the count came
 * from the operator and one wrong label says nothing about it.
 */
export function removeRoomUnit(
  db: DB, operatorId: string, propertyId: string, unitId: string, now = new Date(),
): void {
  propertyOf(db, operatorId, propertyId);
  const unit = row<UnitRow>(db.prepare(
    'SELECT * FROM accommodation_room_units WHERE id=? AND property_id=?',
  ).get(unitId, propertyId));
  if (!unit) throw new InvalidAccommodation('That room is not on this property.');
  assertNobodyIsPutIn(db, unit, now);
  transact(db, () => {
    const listed = listedRooms(db, unit.room_type_id);
    const total = row<{ total_rooms: number }>(db.prepare(
      'SELECT total_rooms FROM accommodation_room_types WHERE id=?',
    ).get(unit.room_type_id))?.total_rooms ?? 0;
    db.prepare('DELETE FROM accommodation_room_units WHERE id=?').run(unitId);
    if (total !== listed || total <= 1) return;
    assertCountCoversBookings(db, unit.room_type_id, total - 1, now);
    db.prepare('UPDATE accommodation_room_types SET total_rooms=? WHERE id=?').run(total - 1, unit.room_type_id);
  });
}
