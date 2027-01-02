/**
 * The shapes the stay desk speaks in.
 *
 * These mirror `apps/api/src/stay-desk-service.ts`. They are deliberately thin:
 * the server sends what is true, and the screen decides what to say about it.
 *
 * BLOCKERS ARE CODES, NOT SENTENCES. The API returns `rate_plan`, not "add a
 * price to this room". The app speaks three languages and the console speaks
 * three languages, and the day those two sets of wording drift apart is the day
 * an operator is told two different things about the same room. One list of
 * codes, translated at each end, keeps them honest.
 */

import type { AccommodationProperty } from '@chivago/core';

/** Why a property cannot be published yet. Matches PublishBlocker in the API. */
export type StayBlocker =
  | 'description' | 'location' | 'property_photo' | 'no_room_type' | 'room_count'
  | 'room_photo' | 'rate_plan' | 'no_availability' | 'room_availability'
  | 'rate_price' | 'policies';

export interface StayRoomLine {
  roomTypeId: string;
  name: string;
  totalRooms: number;
  roomCountVerified: boolean;
  sellable: boolean;
  needsRatePlan: boolean;
  needsOpenNights: boolean;
  needsPublish: boolean;
  openNights: number;
  openUntil: string | null;
}

export interface StayProperty {
  id: string;
  nameTh: string;
  nameEn: string;
  propertyType: string;
  status: string;
  province: string;
}

export interface StayReservation {
  id: string;
  roomTypeName: string;
  guestName: string;
  guestPhone: string;
  roomNumber: string;
  checkInDate: string;
  checkOutDate: string;
  adults: number;
  children: number;
  rooms: number;
  status: 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled';
  reference: string;
  totalTHB: number | null;
}

export interface StayDeskView {
  /** Null on the first day: the screen offers to open a property instead. */
  property: StayProperty | null;
  rooms: StayRoomLine[];
  blockers: StayBlocker[];
  blockerStep: Record<string, number>;
  counts: {
    confirmed: number;
    inHouse: number;
    /** Null when no room count is confirmed. A percentage of a guess is worse than none. */
    occupancy: number | null;
    roomsOnSale: number;
    roomsTotal: number;
    waitingNights: number;
  };
  stays: StayReservation[];
  today: string;
  /** The business name from sign-up, so the opener never asks for it twice. */
  suggestedName: string;
}

/** What a property can be. The console's list, in the app's words. */
export const STAY_TYPES = [
  { value: 'hotel', th: 'โรงแรม', en: 'Hotel', zh: '酒店' },
  { value: 'resort', th: 'รีสอร์ต', en: 'Resort', zh: '度假村' },
  { value: 'guesthouse', th: 'เกสต์เฮาส์', en: 'Guesthouse', zh: '民宿' },
  { value: 'hostel', th: 'โฮสเทล', en: 'Hostel', zh: '青年旅舍' },
  { value: 'villa', th: 'วิลล่า', en: 'Villa', zh: '别墅' },
  { value: 'apartment', th: 'อพาร์ตเมนต์', en: 'Apartment', zh: '公寓' },
] as const;

export type StayType = (typeof STAY_TYPES)[number]['value'];

/* ================================================================ sections

   The rest of the extranet: the sections the console's sidebar lists. These
   mirror `apps/api/src/stay-sections.ts`.

   NONE OF THESE CARRIES A PROPERTY ID, and that is on purpose. The server
   works out which property is the caller's from the signed-in account, so
   there is no id for the app to hold, pass back, or get wrong - and no shape
   of request that could name somebody else's hotel.
*/

export interface StayBookingsView {
  stays: StayReservation[];
  counts: {
    confirmed: number;
    inHouse: number;
    arrivingToday: number;
    leavingToday: number;
    cancelled: number;
  };
  today: string;
}

/** A room type as the rooms section shows it: the room, and what blocks it. */
export interface StayRoomFull {
  room: {
    id: string;
    name: string;
    totalRooms: number;
    roomCountVerified: boolean;
    maxAdults: number;
    maxChildren: number;
    bedType: string;
    bedCount: number;
    sizeSqm: number;
    photoCount: number;
    /*
      The server has always sent this; the type did not declare it, so the
      edit form opened with the price box empty and saving put that emptiness
      back - an edit to the room COUNT silently cleared the PRICE. Declared
      here so the form can start from the real value.
    */
    minRateTHB: number | null;
  };
  sellable: boolean;
  needsRatePlan: boolean;
  needsOpenNights: boolean;
  needsPublish: boolean;
  openNights: number;
  unitsListed: number;
  unitsActive: number;
}

export interface StayRoomsView { rooms: StayRoomFull[]; today: string }

/*
  WHAT THE PHONE ASKS FOR WHEN IT ADDS A ROOM TYPE.

  Five fields, not the thirty the web console collects. The rest - extra
  beds, bathrooms, the free children allowance - are filled in server-side
  with the same values the console's own inputs start at, so this can grow
  a field later without the server changing. See `stay-setup.ts`.
*/
export interface StayRoomDraft {
  name: string;
  bedType: string;
  totalRooms: number;
  maxAdults: number;
  minRateTHB: number | null;
}

export interface StayRatePlan {
  id: string;
  roomTypeId: string;
  name: string;
  breakfastIncluded: boolean;
  includedGuests: number;
  minNights: number;
  maxNights: number | null;
}

/** One night on the 14-day board. `state` is the server's word, not ours. */
export interface StayCalendarDay {
  date: string;
  state: 'available' | 'low' | 'full' | 'closed' | 'pending' | 'unverified';
  available: number | null;
  totalRooms: number;
  /** How many of those rooms are already taken, so the board can say so. */
  manualBooked: number;
  channelBooked: number;
  stopSell: boolean;
}

/*
  THE BOARD, PER ROOM TYPE.

  The server has always sent one row per room type as well as the total; the
  type declared only the total, so the screen could say the hotel was half
  full but not WHICH rooms were. That is the view an owner needs to price
  one room type and leave the others alone.
*/
export interface StayCalendarRow {
  roomTypeId: string | null;
  roomTypeName: string;
  verified: boolean;
  days: StayCalendarDay[];
}

export interface StayRatesView {
  plans: StayRatePlan[];
  /** roomTypeId → name, so a plan never shows as a bare id. */
  roomNames: Record<string, string>;
  calendar: { total: StayCalendarRow; rooms: StayCalendarRow[]; dates: string[] };
  /** ratePlanId → date → baht. A night nobody priced is absent, never 0. */
  prices: Record<string, Record<string, number>>;
  today: string;
}

/** What the phone sends to price a run of nights and say how many are open. */
export interface StayRateEdit {
  roomTypeId: string;
  ratePlanId: string;
  startDate: string;
  endDate: string;
  roomsForSale: number;
  priceTHB: number;
  minStay: number;
  stopSell: boolean;
}

/** A traveller's question, as the operator's desk sees it. */
export interface StayMessage {
  id: string;
  forDate: string;
  partySize: number;
  message: string;
  answer: string | null;
  quoteTHB: number | null;
  sentAt: string;
  answeredAt: string | null;
  now: 'sent' | 'answered' | 'declined' | 'withdrawn' | 'expired' | 'booked' | 'cancelled';
}

export interface StayMessagesView {
  waiting: StayMessage[];
  /** Answered but not finished: recording what came of it is still theirs. */
  open: StayMessage[];
  closed: StayMessage[];
}

export interface StayPolicies {
  cancellation: string;
  payment: string;
  children: string;
  extraBed: string;
  pets: string;
  smoking: string;
  deposit: string;
}

export interface StaySettingsView {
  policies: StayPolicies | null;
  blockers: StayBlocker[];
  published: boolean;
  info: {
    name: string;
    description: string;
    province: string;
    propertyType: string;
    photoCount: number;
  };
}

/*
  THE SIX-STEP EDITOR.

  The property as it can be edited, plus what still stands between it and
  being published. The shape is the server's own AccommodationProperty, not
  a trimmed copy: a form that edits a field has to be able to read it back,
  and every trimmed version of this that has existed so far lost a field
  the form then wiped on save.
*/
export interface StayProfileView {
  property: AccommodationProperty;
  blockers: StayBlocker[];
  published: boolean;
}

/** One photograph the operator has put up. */
export interface StayPhoto {
  id: string;
  url: string;
  category: string;
  /** Null for a photo of the property itself. */
  roomTypeId: string | null;
  roomName: string | null;
}

export interface StayPhotosView {
  property: StayPhoto[];
  rooms: StayPhoto[];
  roomNames: Record<string, string>;
}

/** The sidebar. `soon` is drawn but not reachable, as the console draws it. */
export type StaySection =
  | 'desk' | 'frontdesk' | 'board' | 'bookings' | 'rooms' | 'rates' | 'guests' | 'messages'
  | 'reports' | 'settings' | 'editor';

/* ============================================ running the hotel, day to day

   These mirror `apps/api/src/stay-operations.ts`, which is itself a door onto
   the services the web console has always used. Same rule as above: no
   property id travels in a request, because the server reads it from the
   signed-in account.
*/

/** Where a guest is in their stay today, which is not the booking's status. */
export type DeskState = 'arrival' | 'in_house' | 'departure' | 'stayover';

export type StayPaymentState = 'unpaid' | 'partially_paid' | 'paid' | 'refunded';

export interface StayRoomUnit {
  id: string;
  roomNumber: string;
  floor: string;
  roomTypeId: string;
  roomTypeName: string;
  status: 'active' | 'out_of_service';
  housekeeping: 'ready' | 'cleaning';
  note: string;
}

export interface StayDeskEntry {
  reservationId: string;
  reference: string;
  guestName: string;
  guestPhone: string;
  roomNumber: string;
  roomTypeId: string;
  roomTypeName: string;
  checkInDate: string;
  checkOutDate: string;
  adults: number;
  children: number;
  rooms: number;
  totalTHB: number | null;
  status: string;
  source: string;
  state: DeskState;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  note: string;
  assignedRooms: StayRoomUnit[];
  paidTHB: number;
  paymentState: StayPaymentState;
}

export interface StayFrontDeskView {
  day: string;
  date: string;
  arrivals: StayDeskEntry[];
  departures: StayDeskEntry[];
  inHouse: StayDeskEntry[];
  /** Arrivals nobody has checked in yet: the morning's to-do list. */
  awaitingCheckIn: number;
  awaitingCheckOut: number;
}

export type StayRoomState = 'available' | 'reserved' | 'occupied' | 'cleaning' | 'maintenance';

export interface StayRoomOccupancy {
  reservationId: string;
  reference: string;
  guestName: string;
  checkInDate: string;
  checkOutDate: string;
  status: string;
}

export interface StayBoardEntry {
  unit: StayRoomUnit;
  state: StayRoomState;
  guest: StayRoomOccupancy | null;
}

export interface StayBoardView {
  day: string;
  board: StayBoardEntry[];
  cleaning: { unit: StayRoomUnit; arrivingToday: StayRoomOccupancy | null }[];
}

export interface StayFolio {
  /** Null when nothing priced the booking - a walk-in written at the desk. */
  totalTHB: number | null;
  paidTHB: number;
  refundedTHB: number;
  dueTHB: number;
  state: StayPaymentState;
  entries: {
    id: string;
    method: string;
    amountTHB: number;
    kind: string;
    status: string;
    at: string;
  }[];
}

/** What a desk may write down. None of these moves money; see the API header. */
export const DESK_METHODS = ['cash_on_arrival', 'promptpay', 'bank_transfer', 'card'] as const;
export type DeskMethod = (typeof DESK_METHODS)[number];

export interface StayDashboardView {
  day: string;
  date: string;
  arrivals: number;
  departures: number;
  inHouse: number;
  awaitingCheckIn: number;
  roomsDirty: number;
  roomsOutOfService: number;
  occupancyPct: number;
  monthRevenueTHB: number;
  monthCollectedTHB: number;
  monthOutstandingTHB: number;
  monthOccupancyPct: number;
  pending: number;
}

export interface StayReportView {
  span: { from: string; to: string };
  nights: number;
  roomNightsSold: number;
  roomNightsAvailable: number;
  occupancyPct: number;
  revenueTHB: number;
  collectedTHB: number;
  outstandingTHB: number;
  /** Average rate per room night sold. */
  adrTHB: number;
  /** Revenue per available room night - the one that catches a quiet hotel
   *  selling a handful of rooms at a flattering price. */
  revparTHB: number;
  byRoomType: { label: string; roomNights: number; revenueTHB: number }[];
  bySource: { label: string; roomNights: number; revenueTHB: number }[];
}

export interface StayGuest {
  key: string;
  name: string;
  phone: string;
  email: string;
  stays: number;
  nights: number;
  spentTHB: number;
  firstStay: string;
  lastStay: string;
  returning: boolean;
}

export interface StayGuestsView { guests: StayGuest[] }
