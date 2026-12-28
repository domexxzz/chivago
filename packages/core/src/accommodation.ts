/** Normalised accommodation content managed by a business operator. */

export const PROPERTY_TYPES = [
  'hotel', 'resort', 'hostel', 'villa', 'apartment', 'guesthouse',
] as const;
export type PropertyType = typeof PROPERTY_TYPES[number];

export const PROPERTY_AMENITIES = [
  'wifi', 'parking', 'pool', 'restaurant', 'fitness', 'airport_transfer', 'accessible',
] as const;
export type PropertyAmenity = typeof PROPERTY_AMENITIES[number];

export const ROOM_AMENITIES = [
  'wifi', 'air_conditioning', 'tv', 'refrigerator', 'coffee_maker', 'private_bathroom',
  'safety_box', 'work_desk', 'washing_machine', 'balcony',
] as const;
export type RoomAmenity = typeof ROOM_AMENITIES[number];

export type AccommodationStatus = 'draft' | 'published' | 'archived';

export interface AccommodationProperty {
  id: string;
  operatorId: string;
  listingId: string | null;
  status: AccommodationStatus;
  nameTh: string;
  nameEn: string;
  propertyType: PropertyType;
  descriptionTh: string;
  descriptionEn: string;
  country: string;
  province: string;
  district: string;
  subdistrict: string;
  addressLine: string;
  postalCode: string;
  lat: number | null;
  lng: number | null;
  phone: string;
  email: string;
  website: string;
  checkInFrom: string;
  checkInUntil: string;
  checkOutUntil: string;
  staffLanguages: string[];
  amenities: PropertyAmenity[];
  photoCount: number;
  roomTypeCount: number;
  ratePlanCount: number;
  inventoryDayCount: number;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  /** When this property first became sellable. A record, not the rule. */
  takesBookingsSince: string | null;
  /**
   * Whether travellers can book a room here now: published, and not turned
   * off. THIS is the rule - see accommodation-booking-policy.ts.
   */
  takesBookings: boolean;
}

export interface AccommodationRoomType {
  id: string;
  propertyId: string;
  name: string;
  internalName: string;
  externalCode: string;
  totalRooms: number;
  /** False when a sourced room category is known to exist but its physical inventory awaits operator confirmation. */
  roomCountVerified: boolean;
  minRateTHB: number | null;
  maxRateTHB: number | null;
  maxAdults: number;
  maxChildren: number;
  freeChildren: number;
  extraBedAllowed: boolean;
  maxExtraBeds: number;
  babyCotAllowed: boolean;
  sizeSqm: number | null;
  bathrooms: number;
  bedType: string;
  bedCount: number;
  viewName: string;
  balcony: boolean;
  livingRoom: boolean;
  kitchen: boolean;
  amenities: RoomAmenity[];
  photoCount: number;
}

export interface AccommodationRatePlan {
  id: string;
  propertyId: string;
  roomTypeId: string;
  name: string;
  breakfastIncluded: boolean;
  includedGuests: number;
  cancellationPolicy: string;
  paymentPolicy: string;
  minAdvanceDays: number;
  maxAdvanceDays: number | null;
  minNights: number;
  maxNights: number | null;
  active: boolean;
}

export interface AccommodationInventoryDay {
  roomTypeId: string;
  date: string;
  roomsForSale: number;
  roomsBooked: number;
  roomsClosed: number;
  stopSell: boolean;
  minStay: number;
  maxStay: number | null;
  closedToArrival: boolean;
  closedToDeparture: boolean;
}

export interface AccommodationPolicies {
  propertyId: string;
  cancellation: string;
  payment: string;
  children: string;
  extraBed: string;
  pets: string;
  smoking: string;
  deposit: string;
}

/** A photograph explicitly supplied by the accommodation operator. */
export interface AccommodationPublicPhoto {
  id: string;
  url: string;
  category: string;
  altText: string;
}

/**
 * One sellable rate for one room type.
 *
 * `nightlyPriceTHB`, `totalPriceTHB` and `availableRooms` are only populated
 * when the caller supplied a stay range and every night in that range has
 * verified inventory and a rate. A missing value never means free.
 */
export interface AccommodationPublicRate {
  id: string;
  name: string;
  breakfastIncluded: boolean;
  includedGuests: number;
  cancellationPolicy: string;
  paymentPolicy: string;
  fromTHB: number | null;
  nightlyPriceTHB: number | null;
  totalPriceTHB: number | null;
  availableRooms: number | null;
  available: boolean | null;
  unavailableReason: 'choose_dates' | 'no_inventory' | 'sold_out' | 'stay_restriction' | 'not_published' | null;
}

export interface AccommodationPublicRoomType extends Omit<AccommodationRoomType, 'propertyId' | 'internalName' | 'externalCode' | 'photoCount'> {
  photos: AccommodationPublicPhoto[];
  rates: AccommodationPublicRate[];
}

/** Published accommodation content safe for the traveller-facing app. */
export interface AccommodationPublicDetail {
  /** Null while an operator has published a room catalogue but not sellable availability. */
  listingId: string | null;
  /** The public business profile that opened this catalogue, when there is one. */
  shopId: string | null;
  /** A catalogue may show sourced room facts without claiming rates or inventory are live. */
  catalogStatus: 'catalog' | 'published';
  propertyId: string;
  operatorName: string;
  nameTh: string;
  nameEn: string;
  propertyType: PropertyType;
  descriptionTh: string;
  descriptionEn: string;
  address: string;
  lat: number | null;
  lng: number | null;
  checkInFrom: string;
  checkInUntil: string;
  checkOutUntil: string;
  staffLanguages: string[];
  amenities: PropertyAmenity[];
  photos: AccommodationPublicPhoto[];
  policies: AccommodationPolicies | null;
  rooms: AccommodationPublicRoomType[];
  stay: { checkIn: string; checkOut: string; nights: number } | null;
  /**
   * Whether a room can be booked in the app at all. False shows the rooms and
   * prices and offers a question to the property instead of a Book button.
   */
  bookingOpen: boolean;
}

export const isPropertyType = (value: string): value is PropertyType =>
  (PROPERTY_TYPES as readonly string[]).includes(value);

/** YYYY-MM-DD that also rejects impossible dates such as 2026-02-31. */
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
