import { randomUUID } from 'node:crypto';
import {
  PROPERTY_AMENITIES, ROOM_AMENITIES, isCalendarDate, isPropertyType,
  type AccommodationPolicies, type AccommodationProperty, type AccommodationRatePlan,
  type AccommodationRoomType, type AccommodationPublicDetail, type AccommodationPublicPhoto,
  type AccommodationPublicRate, type PropertyAmenity, type RoomAmenity,
} from '@chivago/core';
import { row, rows, transact, type DB } from './db.ts';
import { blobStore, type BlobStore } from './blob-store.ts';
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

/** Resolve only files that still have a database photo row. */
export async function readAccommodationPhoto(
  db:DB, filename:string, store:BlobStore=blobStore(),
):Promise<{bytes:Uint8Array;mime:string}|null> {
  const match=/^([0-9a-f-]{36})\.(jpg|png|webp)$/.exec(filename);
  if(!match) return null;
  const sourceUrl=`/accommodation-media/${filename}`;
  if(!row(db.prepare('SELECT id FROM accommodation_room_photos WHERE source_url=?').get(sourceUrl))) return null;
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
  status:'confirmed'|'cancelled';source:'manual'|'inquiry';note:string;
  createdAt:string;updatedAt:string;cancelledAt:string|null;
}

export interface AccommodationCalendarCell {
  date:string;totalRooms:number;manualBooked:number;channelBooked:number;roomsClosed:number;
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
    publishedAt: r.published_at,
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
  status:'confirmed'|'cancelled';source:'manual'|'inquiry';note:string;created_at:string;updated_at:string;cancelled_at:string|null;
}

const reservationFrom=(r:ReservationRow):AccommodationReservation=>({
  id:r.id,propertyId:r.property_id,roomTypeId:r.room_type_id,roomTypeName:r.room_type_name,
  guestName:r.guest_name,guestPhone:r.guest_phone,roomNumber:r.room_number,
  checkInDate:r.check_in_date,checkOutDate:r.check_out_date,
  adults:r.adults,children:r.children,rooms:r.rooms,status:r.status,source:r.source,note:r.note,
  createdAt:r.created_at,updatedAt:r.updated_at,cancelledAt:r.cancelled_at,
});

export function reservationsOf(db:DB,operatorId:string,propertyId:string):AccommodationReservation[]{
  propertyOf(db,operatorId,propertyId);
  return rows<ReservationRow>(db.prepare(`SELECT ar.*,rt.name room_type_name
    FROM accommodation_reservations ar
    JOIN accommodation_room_types rt ON rt.id=ar.room_type_id
    WHERE ar.property_id=?
    ORDER BY CASE ar.status WHEN 'confirmed' THEN 0 ELSE 1 END, ar.check_in_date, ar.created_at DESC`).all(propertyId)).map(reservationFrom);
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
  const dates=dateRange(checkInDate,checkOutDate); if(dates.length>60) throw new InvalidAccommodation('A reservation may cover at most 60 nights.');
  const roomsRequested=whole(input.rooms,'Rooms',1),adults=whole(input.adults,'Adults',1),children=whole(input.children,'Children',0);
  if(roomsRequested>room.total_rooms) throw new InvalidAccommodation('Reserved rooms exceed the physical room count.');
  for(const date of dates){
    const manual=row<{n:number}>(db.prepare(`SELECT COALESCE(SUM(rooms),0) n FROM accommodation_reservations
      WHERE room_type_id=? AND status='confirmed' AND check_in_date<=? AND check_out_date>?`).get(roomTypeId,date,date))?.n??0;
    const inventory=row<{rooms_booked:number;rooms_closed:number}>(db.prepare(
      'SELECT rooms_booked,rooms_closed FROM accommodation_inventory WHERE room_type_id=? AND stay_date=?',
    ).get(roomTypeId,date));
    if(manual+(inventory?.rooms_booked??0)+(inventory?.rooms_closed??0)+roomsRequested>room.total_rooms) {
      throw new InvalidAccommodation(`Not enough physical rooms on ${date}.`);
    }
  }
  const id=randomUUID(),at=now.toISOString();
  db.prepare(`INSERT INTO accommodation_reservations
    (id,property_id,room_type_id,guest_name,guest_phone,room_number,check_in_date,check_out_date,adults,children,rooms,status,source,note,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,'confirmed','manual',?,?,?)`).run(
      id,propertyId,roomTypeId,guestName,text(input.guestPhone,60),text(input.roomNumber,80),checkInDate,checkOutDate,adults,children,roomsRequested,
      text(input.note,1000),at,at,
    );
  return reservationsOf(db,operatorId,propertyId).find((item)=>item.id===id)!;
}

export function cancelReservation(db:DB,operatorId:string,reservationId:string,now=new Date()):void{
  const found=row<{id:string;status:string}>(db.prepare(`SELECT ar.id,ar.status FROM accommodation_reservations ar
    JOIN accommodation_properties p ON p.id=ar.property_id WHERE ar.id=? AND p.operator_id=?`).get(reservationId,operatorId));
  if(!found) throw new InvalidAccommodation('Reservation not found.');
  if(found.status==='cancelled') return;
  db.prepare(`UPDATE accommodation_reservations SET status='cancelled',cancelled_at=?,cancelled_by=?,updated_at=? WHERE id=?`)
    .run(now.toISOString(),operatorId,now.toISOString(),reservationId);
}

export function accommodationCalendar(
  db:DB,operatorId:string,propertyId:string,from:string,days=14,
):AccommodationCalendar{
  propertyOf(db,operatorId,propertyId);
  if(!isCalendarDate(from)) throw new InvalidAccommodation('Choose a valid calendar start date.');
  const span=Math.min(31,Math.max(1,Math.trunc(days)||14));
  const to=new Date(Date.parse(`${from}T00:00:00Z`)+span*86_400_000).toISOString().slice(0,10);
  const dates=dateRange(from,to),roomTypes=roomTypesOf(db,operatorId,propertyId);
  const reservationRows=rows<{room_type_id:string;check_in_date:string;check_out_date:string;rooms:number}>(db.prepare(`SELECT room_type_id,check_in_date,check_out_date,rooms
    FROM accommodation_reservations WHERE property_id=? AND status='confirmed' AND check_in_date<? AND check_out_date>?`).all(propertyId,to,from));
  const inventoryRows=rows<{room_type_id:string;stay_date:string;rooms_booked:number;rooms_closed:number;stop_sell:number}>(db.prepare(`SELECT i.room_type_id,i.stay_date,i.rooms_booked,i.rooms_closed,i.stop_sell
    FROM accommodation_inventory i JOIN accommodation_room_types rt ON rt.id=i.room_type_id
    WHERE rt.property_id=? AND i.stay_date>=? AND i.stay_date<?`).all(propertyId,from,to));
  const inventory=new Map(inventoryRows.map((item)=>[`${item.room_type_id}:${item.stay_date}`,item]));
  const rooms:AccommodationCalendarRow[]=roomTypes.map((room)=>({
    roomTypeId:room.id,roomTypeName:room.name,verified:room.roomCountVerified,
    days:dates.map((date)=>{
      const manualBooked=reservationRows.filter((item)=>item.room_type_id===room.id&&item.check_in_date<=date&&item.check_out_date>date).reduce((sum,item)=>sum+item.rooms,0);
      const live=inventory.get(`${room.id}:${date}`),channelBooked=live?.rooms_booked??0,roomsClosed=live?.rooms_closed??0;
      const available=room.roomCountVerified?Math.max(0,room.totalRooms-manualBooked-channelBooked-roomsClosed):null;
      const stopSell=Boolean(live?.stop_sell);
      const state:AccommodationCalendarCell['state']=!room.roomCountVerified?'unverified':stopSell?'closed':available===0?'full':available!==null&&available<=2?'low':'available';
      return {date,totalRooms:room.totalRooms,manualBooked,channelBooked,roomsClosed,available,stopSell,verified:room.roomCountVerified,state};
    }),
  }));
  const totalDays=dates.map((date,index)=>{
    const cells=rooms.map((room)=>room.days[index]!),verified=cells.every((cell)=>cell.verified);
    const totalRooms=cells.reduce((sum,cell)=>sum+cell.totalRooms,0),manualBooked=cells.reduce((sum,cell)=>sum+cell.manualBooked,0);
    const channelBooked=cells.reduce((sum,cell)=>sum+cell.channelBooked,0),roomsClosed=cells.reduce((sum,cell)=>sum+cell.roomsClosed,0);
    const available=verified?cells.reduce((sum,cell)=>sum+(cell.available??0),0):null;
    const stopSell=cells.length>0&&cells.every((cell)=>cell.stopSell);
    const state:AccommodationCalendarCell['state']=!verified?'unverified':stopSell?'closed':available===0?'full':available!==null&&available<=Math.max(2,cells.length)?'low':'available';
    return {date,totalRooms,manualBooked,channelBooked,roomsClosed,available,stopSell,verified,state};
  });
  return {propertyId,from,to,dates,total:{roomTypeId:null,roomTypeName:'All room types',verified:totalDays.every((cell)=>cell.verified),days:totalDays},rooms};
}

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

  const confirmed = rows<{check_in_date:string;check_out_date:string;rooms:number}>(db.prepare(`SELECT
    check_in_date,check_out_date,rooms FROM accommodation_reservations
    WHERE room_type_id=? AND status='confirmed'`).all(roomTypeId));
  const committedByDate = new Map<string, number>();
  for (const stay of confirmed) for (const date of dateRange(stay.check_in_date, stay.check_out_date)) {
    committedByDate.set(date, (committedByDate.get(date) ?? 0) + stay.rooms);
  }
  const manualMaximum = Math.max(0, ...committedByDate.values());
  const inventoryMaximum = row<{n:number}>(db.prepare(`SELECT COALESCE(MAX(rooms_booked+rooms_closed),0) n
    FROM accommodation_inventory WHERE room_type_id=?`).get(roomTypeId))?.n ?? 0;
  if (totalRooms < Math.max(manualMaximum, inventoryMaximum)) {
    throw new InvalidAccommodation('The room count cannot be lower than rooms already booked or closed.');
  }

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

export function publishProblems(db:DB,operatorId:string,propertyId:string):string[]{
  const p=propertyOf(db,operatorId,propertyId), rooms=roomTypesOf(db,operatorId,propertyId), rates=ratePlansOf(db,operatorId,propertyId), problems:string[]=[];
  if(!p.descriptionTh||!p.descriptionEn) problems.push('Add the property description in Thai and English.');
  if(!p.addressLine||!p.province||p.lat===null||p.lng===null||(!p.phone&&!p.email)) problems.push('Complete the address, map coordinates and contact details.');
  if(p.photoCount<1) problems.push('Add at least one property photo URL.');
  if(rooms.length<1) problems.push('Add at least one room type.');
  if(rooms.some((r)=>!r.roomCountVerified)) problems.push('Confirm the physical room count for every room type.');
  if(rooms.some((r)=>r.photoCount<1)) problems.push('Every room type needs at least one photo URL.');
  if(rooms.some((r)=>!rates.some((plan)=>plan.roomTypeId===r.id))) problems.push('Every room type needs a rate plan.');
  if(p.inventoryDayCount<1) problems.push('Open availability for at least one date.');
  else if(rooms.some((room)=>!row(db.prepare(
    'SELECT 1 FROM accommodation_inventory WHERE room_type_id=? LIMIT 1',
  ).get(room.id)))) problems.push('Every room type needs dated availability.');
  if(rates.some((rate)=>!row(db.prepare(
    'SELECT 1 FROM accommodation_room_rates WHERE rate_plan_id=? LIMIT 1',
  ).get(rate.id)))) problems.push('Every rate plan needs a dated price.');
  if(!policiesOf(db,operatorId,propertyId)) problems.push('Complete the property policies.');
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
      if (!stay) return {
        ...base, nightlyPriceTHB: null, totalPriceTHB: null, availableRooms: null,
        available: null, unavailableReason: 'choose_dates' as const,
      };
      const inventory = rows<{stay_date:string;rooms_for_sale:number;rooms_booked:number;rooms_closed:number;stop_sell:number;min_stay:number;max_stay:number|null;closed_to_arrival:number}>(db.prepare(`SELECT stay_date,rooms_for_sale,rooms_booked,rooms_closed,stop_sell,min_stay,max_stay,closed_to_arrival
        FROM accommodation_inventory WHERE room_type_id=? AND stay_date>=? AND stay_date<? ORDER BY stay_date`).all(
        room.id, stay.checkIn, stay.checkOut,
      ));
      const priceRows = rows<{stay_date:string;price_thb:number}>(db.prepare(`SELECT stay_date,price_thb
        FROM accommodation_room_rates WHERE rate_plan_id=? AND stay_date>=? AND stay_date<? ORDER BY stay_date`).all(
        plan.id, stay.checkIn, stay.checkOut,
      ));
      if (inventory.length !== dates.length || priceRows.length !== dates.length
        || inventory.some((day, index) => day.stay_date !== dates[index])
        || priceRows.some((day, index) => day.stay_date !== dates[index])) {
        return { ...base, nightlyPriceTHB:null,totalPriceTHB:null,availableRooms:null,available:false,unavailableReason:'no_inventory' as const };
      }
      const restricted = inventory[0]!.closed_to_arrival || inventory.some((day) =>
        day.min_stay > stay!.nights || (day.max_stay !== null && day.max_stay < stay!.nights));
      if (restricted) return { ...base,nightlyPriceTHB:null,totalPriceTHB:null,availableRooms:null,available:false,unavailableReason:'stay_restriction' as const };
      const availableRooms = Math.min(...inventory.map((day) => day.stop_sell
        ? 0 : Math.max(0, day.rooms_for_sale - day.rooms_booked - day.rooms_closed)));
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
