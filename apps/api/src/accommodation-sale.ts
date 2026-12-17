/**
 * Putting a room on sale, taking nights off it, and saying which of the two
 * it is in.
 *
 * Apart from `accommodation-service.ts`, which describes the property. These
 * three belong together because they have to agree: what "open for sale"
 * writes is what "can this be sold?" reads back, and both leave alone the
 * nights an operator closed on purpose.
 */

import { isCalendarDate, islandDateKey } from '@chivago/core';
import { row, rows, transact, type DB } from './db.ts';
import { firstShortNight, usableRooms, type ShortNight } from './accommodation-availability.ts';
import {
  addRatePlan, InvalidAccommodation, policiesOf, propertyOf, roomTypesOf,
} from './accommodation-service.ts';

/** A year. Further out, nobody knows the price yet. */
export const MAX_OPEN_DAYS = 366;
const DEFAULT_OPEN_DAYS = 90;
const DAY_MS = 86_400_000;

const text = (value: unknown, max: number): string => String(value ?? '').trim().slice(0, max);
const isBlank = (value: unknown): boolean => value === undefined || value === null || value === '';
const dayAfter = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/* ------------------------------------------- can this room be sold? -- */
/*
  WHY A ROOM WITH A PRICE ON IT STILL CANNOT BE BOOKED.

  `min_rate_thb` is a figure the operator types while describing a room. It
  is not a rate: a bookable night needs a rate plan AND a dated row in
  `accommodation_inventory` with rooms for sale. An operator who fills in the
  description, sees a price appear on the public page, and is then told by a
  guest that the Book button is missing has no way of knowing which of those
  two things they skipped - the console used to show them the price they
  typed and nothing else.

  So this answers the operator's actual question, per room: can it be sold,
  and if not, what is missing.
*/

export interface RoomSaleReadiness {
  roomTypeId: string;
  sellable: boolean;
  /** No rate plan at all: nothing to attach a price to. */
  needsRatePlan: boolean;
  /** A plan, but no dated nights on sale from today onwards. */
  needsOpenNights: boolean;
  /*
    The last gate, and the one that caught everybody out: a room can have a
    rate and a full calendar and still refuse every booking, because the
    property itself was never published. `quoteStay` enforces that; this is
    how the console says so before a traveller finds out by tapping Book.
  */
  needsPublish: boolean;
  /** Every room of this type is out of service, so no night can be sold. */
  allOutOfService: boolean;
  /** How many nights from today are open, and how far ahead they run. */
  openNights: number;
  openUntil: string | null;
  /** Nights from today the operator closed on purpose. Not a fault to fix. */
  stoppedNights: number;
  /** The lowest price a traveller would be quoted on those open nights. */
  fromTHB: number | null;
}

/**
 * Counted the way a booking is, so a room this calls sellable is one a
 * traveller can actually reach: rooms for sale above zero, the night not
 * stopped, AND a price on it. A night opened without a price used to count,
 * and the console said "on sale" while every quote answered "not priced yet".
 */
const openNightsOf = (db: DB, roomTypeId: string, from: string): {
  open: number; last: string | null; lowest: number | null; stopped: number;
} => {
  const open = row<{ n: number; last: string | null; lowest: number | null }>(db.prepare(`
    SELECT COUNT(DISTINCT i.stay_date) n, MAX(i.stay_date) last, MIN(rr.price_thb) lowest
    FROM accommodation_inventory i
    JOIN accommodation_rate_plans rp ON rp.room_type_id=i.room_type_id AND rp.active=1
    JOIN accommodation_room_rates rr ON rr.rate_plan_id=rp.id AND rr.stay_date=i.stay_date
    WHERE i.room_type_id=? AND i.stay_date>=? AND i.rooms_for_sale>0 AND i.stop_sell=0`)
    .get(roomTypeId, from));
  const stopped = row<{ n: number }>(db.prepare(`SELECT COUNT(*) n FROM accommodation_inventory
    WHERE room_type_id=? AND stay_date>=? AND stop_sell=1`).get(roomTypeId, from));
  return {
    open: open?.n ?? 0, last: open?.last ?? null, lowest: open?.lowest ?? null, stopped: stopped?.n ?? 0,
  };
};

export function roomSaleReadiness(
  db: DB, operatorId: string, propertyId: string, from = islandDateKey(new Date()),
): RoomSaleReadiness[] {
  const published = propertyOf(db, operatorId, propertyId).status === 'published';
  return roomTypesOf(db, operatorId, propertyId).map((room) => {
    const hasPlan = Boolean(row(db.prepare(
      'SELECT 1 FROM accommodation_rate_plans WHERE room_type_id=? AND active=1 LIMIT 1',
    ).get(room.id)));
    const nights = openNightsOf(db, room.id, from);
    const allOutOfService = usableRooms(db, room.id) < 1;
    const ready = hasPlan && nights.open > 0 && !allOutOfService;
    return {
      roomTypeId: room.id,
      sellable: ready && published,
      needsRatePlan: !hasPlan,
      needsOpenNights: hasPlan && nights.open === 0,
      needsPublish: ready && !published,
      allOutOfService,
      openNights: nights.open,
      openUntil: nights.last,
      stoppedNights: nights.stopped,
      fromTHB: nights.lowest,
    };
  });
}

/* ------------------------------------------------------ put it on sale -- */

export interface OpenedForSale {
  roomTypeId: string;
  ratePlanId: string;
  /** True when this call had to create the plan, so the page can say so. */
  ratePlanCreated: boolean;
  nights: number;
  from: string;
  toInclusive: string;
  priceTHB: number;
  roomsForSale: number;
  /** Nights in the span the operator had closed, and which are still closed. */
  stoppedNights: number;
}

interface RoomToOpen {
  id: string; name: string; total_rooms: number; room_count_verified: number; min_rate_thb: number | null;
}

/** A price in whole baht, from the form or from the room's own card. */
const openingPrice = (room: RoomToOpen, asked: unknown): number => {
  const price = isBlank(asked) ? room.min_rate_thb : Math.trunc(Number(asked));
  if (price === null || !Number.isFinite(price) || price < 1) {
    throw new InvalidAccommodation(
      `${room.name} has no nightly price yet. Fill in the price on the room itself, then open it for sale.`,
    );
  }
  return price;
};

const openingRooms = (room: RoomToOpen, asked: unknown): number => {
  const requested = isBlank(asked) ? room.total_rooms : Math.trunc(Number(asked));
  if (!Number.isFinite(requested) || requested < 1) {
    throw new InvalidAccommodation('Enter how many rooms to put on sale.');
  }
  if (requested > room.total_rooms) {
    throw new InvalidAccommodation(
      `${room.name} has ${room.total_rooms} rooms, so ${requested} cannot go on sale.`,
    );
  }
  return requested;
};

/** The room's oldest plan, or a new plain one when it has none. */
const planToOpen = (
  db: DB, operatorId: string, propertyId: string, roomTypeId: string,
  input: Record<string, unknown>, now: Date,
): { id: string; created: boolean } => {
  const existing = row<{ id: string }>(db.prepare(
    'SELECT id FROM accommodation_rate_plans WHERE room_type_id=? AND active=1 ORDER BY created_at LIMIT 1',
  ).get(roomTypeId));
  if (existing) return { id: existing.id, created: false };
  /*
    THE TERMS ARE THE PROPERTY'S, NEVER OURS. This used to write "free
    cancellation until 3 days before arrival" into the plan, which is a promise
    a guest can hold a hotel to and which no hotel had made.
  */
  const policies = policiesOf(db, operatorId, propertyId);
  const asTheProperty = 'ตามนโยบายของที่พัก / As set out in the property’s policies.';
  return {
    created: true,
    id: addRatePlan(db, operatorId, propertyId, {
      roomTypeId,
      name: text(input.ratePlanName, 120) || 'Standard rate',
      breakfastIncluded: input.breakfastIncluded ? '1' : '',
      includedGuests: 2,
      cancellationPolicy: text(input.cancellationPolicy, 1000) || policies?.cancellation || asTheProperty,
      paymentPolicy: text(input.paymentPolicy, 1000) || policies?.payment || asTheProperty,
      minAdvanceDays: 0,
      minNights: 1,
    }, now),
  };
};

/**
 * Open a span of nights, changing only what was asked.
 *
 * A night that is already there keeps everything the operator decided about
 * it: closed stays closed, a two-night minimum stays, and so do its price and
 * its number of rooms unless this call was told to replace them. A night with
 * no rooms for sale was never open, so it is filled like a new one.
 */
const openNights = (db: DB, span: {
  roomTypeId: string; ratePlanId: string; from: string; days: number;
  rooms: number; replaceRooms: boolean; priceTHB: number; replacePrice: boolean;
}): void => {
  const inventory = db.prepare(`INSERT INTO accommodation_inventory
      (room_type_id,stay_date,rooms_for_sale,stop_sell,min_stay,max_stay,closed_to_arrival,closed_to_departure)
    VALUES (?,?,?,0,1,NULL,0,0)
    ON CONFLICT(room_type_id,stay_date) DO UPDATE SET rooms_for_sale=excluded.rooms_for_sale
      ${span.replaceRooms ? '' : 'WHERE accommodation_inventory.rooms_for_sale=0'}`);
  const rate = db.prepare(`INSERT INTO accommodation_room_rates (rate_plan_id,stay_date,price_thb) VALUES (?,?,?)
    ON CONFLICT(rate_plan_id,stay_date) ${span.replacePrice ? 'DO UPDATE SET price_thb=excluded.price_thb' : 'DO NOTHING'}`);
  for (let index = 0; index < span.days; index += 1) {
    const date = dayAfter(span.from, index);
    inventory.run(span.roomTypeId, date, span.rooms);
    rate.run(span.ratePlanId, date, span.priceTHB);
  }
};

/**
 * ONE FORM INSTEAD OF THREE: put a room on sale from today.
 *
 * ONE PRICE, NOT TWO. `min_rate_thb` started life as a description figure -
 * what a room costs, roughly, for a traveller reading the card - while the
 * price that is actually sold lives per night. An operator does not see two
 * concepts; they see the price box they filled in on the room. So this opens
 * at the room's own figure, and only an explicit `priceTHB` overrides it.
 *
 * PRESSING IT AGAIN ADDS NIGHTS; IT DOES NOT START OVER. It used to rewrite
 * the whole span, so extending the calendar by a month reopened the weekend
 * an operator had closed for a wedding and put the New Year price back to the
 * ordinary one, with nothing on screen to say so. Nights that are already
 * there are left as they are, and `reprice` is how to say "use the new price
 * on those too".
 */
export function openForSale(
  db: DB, operatorId: string, propertyId: string, input: Record<string, unknown>, now = new Date(),
): OpenedForSale {
  propertyOf(db, operatorId, propertyId);
  const roomTypeId = text(input.roomTypeId, 80);
  const room = row<RoomToOpen>(db.prepare(`SELECT id,name,total_rooms,room_count_verified,min_rate_thb
    FROM accommodation_room_types WHERE id=? AND property_id=? AND active=1`).get(roomTypeId, propertyId));
  if (!room) throw new InvalidAccommodation('Choose a room type to open for sale.');
  if (!room.room_count_verified) {
    throw new InvalidAccommodation('Confirm the physical room count before opening availability.');
  }
  const priceTHB = openingPrice(room, input.priceTHB);
  const days = Math.trunc(Number(input.days ?? DEFAULT_OPEN_DAYS));
  if (!Number.isFinite(days) || days < 1 || days > MAX_OPEN_DAYS) {
    throw new InvalidAccommodation(`Open between 1 and ${MAX_OPEN_DAYS} nights at a time.`);
  }
  const roomsForSale = openingRooms(room, input.roomsForSale);
  const asked = text(input.from, 10);
  const from = isCalendarDate(asked) ? asked : islandDateKey(now);
  const toInclusive = dayAfter(from, days - 1);

  return transact(db, () => {
    const plan = planToOpen(db, operatorId, propertyId, roomTypeId, input, now);
    openNights(db, {
      roomTypeId, ratePlanId: plan.id, from, days,
      rooms: roomsForSale, replaceRooms: !isBlank(input.roomsForSale),
      priceTHB, replacePrice: Boolean(input.reprice) || !isBlank(input.priceTHB),
    });
    const stopped = row<{ n: number }>(db.prepare(`SELECT COUNT(*) n FROM accommodation_inventory
      WHERE room_type_id=? AND stay_date>=? AND stay_date<=? AND stop_sell=1`)
      .get(roomTypeId, from, toInclusive));
    return {
      roomTypeId, ratePlanId: plan.id, ratePlanCreated: plan.created,
      nights: days, from, toInclusive, priceTHB, roomsForSale, stoppedNights: stopped?.n ?? 0,
    };
  });
}

/* ------------------------------------------------- take nights off sale -- */

/**
 * Close or reopen nights without touching their prices.
 *
 * Stop-sell is the switch an operator reaches for most often - "not this
 * weekend" - and nothing else undoes it: opening more nights leaves a closed
 * one closed, so this is also the only way back.
 */
export function setStopSell(
  db: DB, operatorId: string, propertyId: string, input: Record<string, unknown>,
): number {
  propertyOf(db, operatorId, propertyId);
  const roomTypeId = text(input.roomTypeId, 80);
  if (!row(db.prepare('SELECT 1 FROM accommodation_room_types WHERE id=? AND property_id=?')
    .get(roomTypeId, propertyId))) {
    throw new InvalidAccommodation('Choose a room type from this property.');
  }
  const start = text(input.startDate, 10);
  const end = text(input.endDate, 10);
  if (!isCalendarDate(start) || !isCalendarDate(end) || end < start) {
    throw new InvalidAccommodation('Choose a valid start and end date.');
  }
  const days = Math.floor((Date.parse(end) - Date.parse(start)) / DAY_MS) + 1;
  if (days > MAX_OPEN_DAYS) throw new InvalidAccommodation(`Update at most ${MAX_OPEN_DAYS} days at a time.`);
  // Only nights that already exist are touched: closing a night that was never
  // opened would invent an allocation of zero rooms and call it a decision.
  const result = db.prepare(`UPDATE accommodation_inventory SET stop_sell=?
    WHERE room_type_id=? AND stay_date>=? AND stay_date<=?`)
    .run(input.stopSell ? 1 : 0, roomTypeId, start, end);
  const changed = Number(result.changes ?? 0);
  if (!changed) throw new InvalidAccommodation('None of those nights are open for sale yet, so there is nothing to change.');
  return changed;
}

/** Per room type, the first night with more guests than rooms to put them in. */
export function shortNightsOf(
  db: DB, operatorId: string, propertyId: string, now = new Date(),
): Record<string, ShortNight> {
  return Object.fromEntries(roomTypesOf(db, operatorId, propertyId)
    .filter((room) => room.roomCountVerified)
    .flatMap((room) => {
      const short = firstShortNight(db, room.id, usableRooms(db, room.id), now);
      return short ? [[room.id, short] as const] : [];
    }));
}
