/**
 * The rest of the hotel desk, for somebody holding a phone.
 *
 * WHAT CHANGED, AND WHY. stay-desk-service.ts says, in its own header, that it
 * is "a reader and an opener, not a second copy of the console's editing
 * forms". That was the right line to hold while only the overview had moved.
 * It is not the line any more: the operator asked for the whole extranet in
 * the app, because the half-move left them reading their numbers on a phone
 * and then having to find a computer to act on what they had just read.
 *
 * So the sections the console's sidebar lists - reservations, rooms, rates and
 * availability, guest messages, property settings - are readable here too.
 *
 * WHAT IS STILL NOT HERE, DELIBERATELY. Writes stay narrow. This file answers
 * a guest's message and saves the policy text, because those are the two
 * things that go stale while somebody is away from their desk. It does not
 * re-implement the console's creation forms: adding a room type means
 * photographs, bed configurations, occupancy rules and codes, and a second
 * implementation of a form that long is a second set of rules to keep in step
 * with the first. Those screens link out, and say they do.
 *
 * EVERY READER IS SCOPED THE SAME WAY. stayHostFor turns the signed-in app
 * account into its host id, and every service function below is handed that
 * id. None of them takes a property id from the caller. An operator therefore
 * cannot ask for a property that is not theirs, because there is nowhere in
 * the request to name one - the same shape the overview already had.
 */

import {
  accommodationCalendar, policiesOf, propertiesOf, publishProblems, ratePlansOf,
  reservationsOf, roomTypesOf, roomUnitCounts, savePolicies,
  type AccommodationCalendar, type AccommodationReservation, type PublishBlocker,
} from './accommodation-service.ts';
import { roomSaleReadiness } from './accommodation-sale.ts';
import {
  islandDateKey,
  type AccommodationPolicies, type AccommodationRatePlan, type AccommodationRoomType,
  type InquiryView,
} from '@chivago/core';
import type { DB } from './db.ts';
import { answerInquiry, inquiriesForOperator } from './inquiry-service.ts';
import { StayDeskRefused, stayHostFor } from './stay-desk-service.ts';
import { startTakingBookings, stopTakingBookings } from './accommodation-opening.ts';
import { propertyTakesBookings, stayBookingIsOpen } from './accommodation-booking-policy.ts';

/** The one property this operator owns, or a refusal naming what to do first. */
function theProperty(db: DB, userId: string, now: Date): { hostId: string; propertyId: string } {
  const hostId = stayHostFor(db, userId, now);
  const property = propertiesOf(db, hostId)[0];
  if (!property) {
    throw new StayDeskRefused('NO_STAY_YET', 'เปิดที่พักของคุณก่อน แล้วหน้านี้จะมีข้อมูล', 404);
  }
  return { hostId, propertyId: property.id };
}

/* ---------------------------------------------------------------- bookings */

export interface StayBookingsView {
  stays: AccommodationReservation[];
  counts: { confirmed: number; inHouse: number; arrivingToday: number; leavingToday: number; cancelled: number };
  today: string;
}

/**
 * Every reservation, newest arrival first, with today's movements counted.
 *
 * Cancelled stays are included rather than filtered out. A desk needs to be
 * able to answer "what happened to that booking?", and a row that silently
 * vanishes is the one thing that cannot answer it - the overview already hides
 * them, which is the right call for a summary and the wrong one for the list
 * that is meant to be complete.
 */
export function stayBookings(db: DB, userId: string, now = new Date()): StayBookingsView {
  const { hostId, propertyId } = theProperty(db, userId, now);
  const today = islandDateKey(now);
  const stays = reservationsOf(db, hostId, propertyId);
  const live = stays.filter((s) => s.status !== 'cancelled');
  return {
    stays,
    counts: {
      confirmed: live.length,
      inHouse: live.filter((s) => s.checkInDate <= today && s.checkOutDate > today).length,
      arrivingToday: live.filter((s) => s.checkInDate === today).length,
      leavingToday: live.filter((s) => s.checkOutDate === today).length,
      cancelled: stays.length - live.length,
    },
    today,
  };
}

/* ------------------------------------------------------------------- rooms */

export interface StayRoomLineFull {
  room: AccommodationRoomType;
  sellable: boolean;
  needsRatePlan: boolean;
  needsOpenNights: boolean;
  needsPublish: boolean;
  openNights: number;
  /** Numbered rooms on the board: listed, and of those how many are in service. */
  unitsListed: number;
  unitsActive: number;
}

export interface StayRoomsView { rooms: StayRoomLineFull[]; today: string }

export function stayRooms(db: DB, userId: string, now = new Date()): StayRoomsView {
  const { hostId, propertyId } = theProperty(db, userId, now);
  const today = islandDateKey(now);
  const readiness = roomSaleReadiness(db, hostId, propertyId, today);
  const units = roomUnitCounts(db, hostId, propertyId);
  const byId = new Map(roomTypesOf(db, hostId, propertyId).map((r) => [r.id, r]));
  return {
    rooms: readiness.flatMap((line) => {
      const room = byId.get(line.roomTypeId);
      if (!room) return [];
      const count = units[line.roomTypeId] ?? { listed: 0, active: 0 };
      return [{
        room,
        sellable: line.sellable,
        needsRatePlan: line.needsRatePlan,
        needsOpenNights: line.needsOpenNights,
        needsPublish: line.needsPublish,
        openNights: line.openNights,
        unitsListed: count.listed,
        unitsActive: count.active,
      }];
    }),
    today,
  };
}

/* ------------------------------------------------------- rates and nights */

export interface StayRatesView {
  plans: AccommodationRatePlan[];
  roomNames: Record<string, string>;
  calendar: AccommodationCalendar;
  today: string;
}

export function stayRates(db: DB, userId: string, now = new Date()): StayRatesView {
  const { hostId, propertyId } = theProperty(db, userId, now);
  const today = islandDateKey(now);
  const roomNames: Record<string, string> = {};
  for (const room of roomTypesOf(db, hostId, propertyId)) roomNames[room.id] = room.name;
  return {
    plans: ratePlansOf(db, hostId, propertyId),
    roomNames,
    calendar: accommodationCalendar(db, hostId, propertyId, today, 14),
    today,
  };
}

/* ---------------------------------------------------------------- messages */

export interface StayMessagesView {
  waiting: InquiryView[];
  open: InquiryView[];
  closed: InquiryView[];
}

/**
 * Guest messages, split the way the console splits them.
 *
 * These hang off `listings`, not off the property, so an operator with no
 * listing simply has none - which is an empty desk, not a refusal. That is why
 * this one reader does not call theProperty: a hotel that has not finished its
 * property can still have been asked a question.
 */
export function stayMessages(db: DB, userId: string, now = new Date()): StayMessagesView {
  const hostId = stayHostFor(db, userId, now);
  const all = inquiriesForOperator(db, hostId, now);
  /*
    The same three-way split the console makes, and for the same reason it
    gives: an answered question is not a closed one, because recording what
    came of it is still the operator's to do. Splitting them differently here
    would mean the phone and the desk disagree about how much is outstanding.
  */
  return {
    waiting: all.filter((i) => i.now === 'sent'),
    open: all.filter((i) => i.now === 'answered' || i.now === 'booked' || i.now === 'cancelled'),
    closed: all.filter((i) => i.now === 'declined' || i.now === 'expired' || i.now === 'withdrawn'),
  };
}

/** Answer one. The quote is optional, and whole baht when given. */
export function answerStayMessage(
  db: DB,
  userId: string,
  input: { inquiryId?: unknown; answer?: unknown; quoteTHB?: unknown },
  now = new Date(),
): InquiryView {
  const hostId = stayHostFor(db, userId, now);
  const inquiryId = typeof input.inquiryId === 'string' ? input.inquiryId.trim() : '';
  const answer = typeof input.answer === 'string' ? input.answer.trim() : '';
  if (!inquiryId) throw new StayDeskRefused('MESSAGE_REQUIRED', 'เลือกข้อความที่จะตอบ', 400);
  if (!answer) throw new StayDeskRefused('ANSWER_REQUIRED', 'เขียนคำตอบก่อนส่ง', 400);
  /*
    An empty quote field and a quote of zero are different answers, so the
    blank is carried through as null rather than coerced to a number - "no
    price yet" must not reach the traveller as "free".
  */
  const quote = input.quoteTHB === null || input.quoteTHB === undefined || input.quoteTHB === ''
    ? null
    : Number(input.quoteTHB);
  if (quote !== null && !Number.isInteger(quote)) {
    throw new StayDeskRefused('QUOTE_INVALID', 'ราคาต้องเป็นจำนวนเต็มบาท หรือเว้นว่าง', 400);
  }
  return answerInquiry(db, { operatorId: hostId, inquiryId, answer, quoteTHB: quote }, now);
}

/* ---------------------------------------------------------------- settings */

export interface StaySettingsView {
  policies: AccommodationPolicies | null;
  blockers: PublishBlocker[];
  published: boolean;
  /** Whether the property takes bookings made in the app. Not the same as published. */
  takesBookings: boolean;
  /** Whether ChivarGo has opened in-app booking at all. Both must be true before a guest can book. */
  bookingOpen: boolean;
  /* Everything the phone cannot edit, shown so the operator can check it. */
  info: { name: string; description: string; province: string; propertyType: string; photoCount: number };
}

export function staySettings(db: DB, userId: string, now = new Date()): StaySettingsView {
  const hostId = stayHostFor(db, userId, now);
  const property = propertiesOf(db, hostId)[0];
  if (!property) throw new StayDeskRefused('NO_STAY_YET', 'เปิดที่พักของคุณก่อน แล้วหน้านี้จะมีข้อมูล', 404);
  return {
    policies: policiesOf(db, hostId, property.id),
    blockers: publishProblems(db, hostId, property.id),
    published: property.status === 'published',
    /*
      Two switches, and the screen is told both. The first is the property's:
      published, and not stopped. The second is ChivarGo's, for every property
      at once. Sending only the first had the phone telling a hotel its guests
      could book while nobody could book anywhere.
    */
    takesBookings: propertyTakesBookings(db, property.id),
    bookingOpen: stayBookingIsOpen(),
    info: {
      name: property.nameTh || property.nameEn,
      description: property.descriptionTh || property.descriptionEn || '',
      province: property.province ?? '',
      propertyType: property.propertyType,
      photoCount: property.photoCount ?? 0,
    },
  };
}

/**
 * Save the policy text.
 *
 * This is the one settings write the phone takes, because policy wording is
 * what an operator is asked about while away from their desk ("can we bring a
 * dog?") and it is plain prose with no photograph, no map pin and no
 * cross-checking against anything else. savePolicies already refuses a partial
 * set, so a half-filled form cannot land here and leave a policy blank.
 */
export function saveStayPolicies(
  db: DB, userId: string, input: Record<string, unknown>, now = new Date(),
): StaySettingsView {
  const { hostId, propertyId } = theProperty(db, userId, now);
  savePolicies(db, hostId, propertyId, input, now);
  return staySettings(db, userId, now);
}

/* ------------------------------------------------- taking bookings, or not */

/**
 * The property's own switch for app bookings, reachable from the phone.
 *
 * WHY THIS IS NEW AND THE RULE BEHIND IT IS NOT. `startTakingBookings` has
 * been in `accommodation-opening.ts` the whole time, with the promises an
 * operator makes and the published-first check, and one caller: the web
 * console (console/accommodation-routes.ts, `/accommodations/:id/take-
 * bookings`). An operator who runs their hotel from the app could not reach
 * it, so the second of the two switches stayed off for them however ready
 * they were - and the app is where the extranet now lives.
 *
 * The rule stays where it is, and the console keeps its own door. This adds
 * the one the phone can reach, and it is the operator's own session:
 * `theProperty` resolves the one hotel they own, so nobody can open or close
 * somebody else's.
 */
export function setStayTakesBookings(
  db: DB, userId: string, input: Record<string, unknown>, now = new Date(),
): StaySettingsView {
  const { propertyId } = theProperty(db, userId, now);
  const hostId = stayHostFor(db, userId, now);
  if (input.open === true || input.open === '1') {
    /*
      The three promises are passed through as the operator ticked them.
      startTakingBookings refuses unless all three are there, and that
      refusal is the point: each one is a way a guest ends up at a desk with
      no room, so a form that skipped one would be opening on a promise
      nobody made.
    */
    startTakingBookings(db, hostId, propertyId, input, now);
  } else {
    stopTakingBookings(db, hostId, propertyId, now);
  }
  return staySettings(db, userId, now);
}
