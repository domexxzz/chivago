/**
 * The hotel desk, for somebody holding a phone.
 *
 * WHY THIS FILE EXISTS. Everything a property owner could do lived on the web
 * console: a server-rendered extranet meant for an office desk with a keyboard,
 * reached with a console username and an API key that a member of staff issued
 * by hand. Meanwhile an operator could sign up in the app in five fields and
 * then find nothing there for a hotel at all - they were dropped on the shop
 * profile form, which asks for a map pin and a category, because that was the
 * only operator screen the app had.
 *
 * So the two halves never met. This file is the join.
 *
 * THE OWNERSHIP PROBLEM, AND HOW IT IS SOLVED. A property's operator_id is a
 * foreign key into `hosts`, not into `user_accounts`. Those are two different
 * identities: hosts are staff-issued and carry console credentials, app
 * accounts are self-registered and carry a device key. Rather than loosen that
 * foreign key - which would have meant teaching every one of the forty-odd
 * functions in accommodation-service.ts that an operator id might now be one of
 * two things - an app operator is simply GIVEN a host of their own, recorded in
 * user_accounts.host_id. Every existing service function then works unchanged,
 * because what they are handed is still a host id.
 *
 * That host is deliberately credential-less: no console_username, no
 * api_key_hash. It makes its owner the owner of a property; it does not make
 * them staff, and it does not let them sign in to the console. Granting console
 * access is still a decision a person makes, which is the point of the
 * application queue in console/applications.ts, and self-registration must not
 * quietly route around it.
 *
 * It is created lazily, on first use, rather than during registration. Two
 * reasons: operators who registered before this existed get one on their next
 * visit without a backfill, and an account that never opens the stay desk never
 * acquires a host row it has no use for.
 *
 * WHAT THIS FILE IS NOT. It is a reader and an opener, not a second copy of the
 * console's editing forms. Room types, rate plans, photographs and policies are
 * still edited in one place. What the phone adds is the thing the console could
 * never give somebody standing at their own front desk: what is true right now,
 * and what is stopping the rooms from selling.
 */

import { randomUUID } from 'node:crypto';
import { islandDateKey } from '@chivago/core';
import { row, type DB } from './db.ts';
import {
  BLOCKER_STEP, accommodationCalendar, createProperty, propertiesOf, publishProblems,
  reservationsOf, roomTypesOf,
  type AccommodationReservation, type PublishBlocker,
} from './accommodation-service.ts';
import { propertyTakesBookings, stayBookingIsOpen } from './accommodation-booking-policy.ts';
import { roomSaleReadiness } from './accommodation-sale.ts';

/** Refused for a reason the caller should hear, not a bug. */
export class StayDeskRefused extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = 'StayDeskRefused';
    this.code = code;
    this.status = status;
  }
}

interface AccountRow {
  account_type: string;
  business_name: string | null;
  business_type: string | null;
  host_id: string | null;
}

/** The signed-in operator's account row, or a 403. Travellers never get one. */
function operatorAccount(db: DB, userId: string): AccountRow {
  const account = row<AccountRow>(db.prepare(
    'SELECT account_type, business_name, business_type, host_id FROM user_accounts WHERE id=?',
  ).get(userId));
  if (!account) throw new StayDeskRefused('NOT_AN_OPERATOR', 'Sign in as a business to open the stay desk.', 403);
  if (account.account_type !== 'operator') {
    throw new StayDeskRefused('NOT_AN_OPERATOR', 'This is a traveller account.', 403);
  }
  return account;
}

/**
 * The name they already gave, so nothing has to ask them for it twice.
 *
 * An operator types their business name at sign-up - it is the field the
 * business-type guesser reads - so the stay desk asking "ชื่อที่พัก" on a blank
 * line was asking the same question again, four screens later. It is offered
 * as a starting point rather than forced: a sign-up name can be the company
 * and the property can be one of several, so it stays editable.
 */
export function suggestedStayName(db: DB, userId: string): string {
  return (operatorAccount(db, userId).business_name ?? '').trim();
}

/**
 * The host this app operator owns their property as, creating it on first ask.
 *
 * Refuses a traveller outright. A traveller reaching this would be a bug in the
 * caller, but the answer it gets is a plain 403 and not a host row: the whole
 * value of the account_type column is that it is believed.
 */
export function stayHostFor(db: DB, userId: string, now = new Date()): string {
  const account = operatorAccount(db, userId);
  if (account.host_id) return account.host_id;

  /*
    The name is the one they typed at sign-up. It is what they will see at the
    top of their own desk, so an empty one would read as a bug; the fallback is
    deliberately plain rather than clever.
  */
  const hostId = `h_app_${randomUUID().slice(0, 12)}`;
  const name = (account.business_name ?? '').trim() || 'ที่พัก';
  /*
    Always 'operator', whatever business they said they run: that type is what
    keeps a host off the public board of who verifies work (standing-service.ts),
    and signing up here is open to anybody. Their business type stays on
    user_accounts, where sign-up put it.
  */
  db.prepare(
    `INSERT INTO hosts (id, name, type, role, created_at) VALUES (?, ?, 'operator', 'host', ?)`,
  ).run(hostId, name, now.toISOString());
  db.prepare('UPDATE user_accounts SET host_id=?, updated_at=? WHERE id=?')
    .run(hostId, now.toISOString(), userId);
  return hostId;
}

/** One room, and the plain truth about whether it can be sold. */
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

export interface StayDeskView {
  /** Null before they have opened a property at all: the app shows the opener. */
  property: {
    id: string; nameTh: string; nameEn: string; propertyType: string;
    status: string; province: string;
  } | null;
  /** The property's own switch: published, and not stopped. */
  takesBookings: boolean;
  /** ChivarGo's switch, for every property at once. A guest can book only when both are true. */
  bookingOpen: boolean;
  rooms: StayRoomLine[];
  /** Codes, not sentences: the app owns the wording and the language. */
  blockers: PublishBlocker[];
  /** Which setup step each blocker belongs to, so the app can point at one. */
  blockerStep: Record<string, number>;
  counts: {
    confirmed: number;
    inHouse: number;
    /** Null when no room count is confirmed - a percentage of a guess is worse than no number. */
    occupancy: number | null;
    roomsOnSale: number;
    roomsTotal: number;
    waitingNights: number;
  };
  /** The next arrivals and the guests in house, soonest first. */
  stays: AccommodationReservation[];
  today: string;
  /*
    The business name from sign-up, for the opener to start from. Empty when
    they never gave one - then the app asks, which is the old behaviour and
    the only case that still needs it.
  */
  suggestedName: string;
}

const EMPTY: Omit<StayDeskView, 'today' | 'suggestedName'> = {
  property: null, takesBookings: false, bookingOpen: false, rooms: [], blockers: [], blockerStep: BLOCKER_STEP,
  counts: { confirmed: 0, inHouse: 0, occupancy: null, roomsOnSale: 0, roomsTotal: 0, waitingNights: 0 },
  stays: [],
};

/**
 * Everything the phone shows on one screen, read in one pass.
 *
 * An operator with no property is not an error: it is the first day. They get
 * the empty view and the app offers to open one.
 */
export function stayDesk(db: DB, userId: string, now = new Date()): StayDeskView {
  const hostId = stayHostFor(db, userId, now);
  const today = islandDateKey(now);
  const suggestedName = suggestedStayName(db, userId);
  const property = propertiesOf(db, hostId)[0] ?? null;
  if (!property) return { ...EMPTY, today, suggestedName };

  const rooms = roomTypesOf(db, hostId, property.id);
  const readiness = roomSaleReadiness(db, hostId, property.id, today);
  const byRoom = new Map(readiness.map((r) => [r.roomTypeId, r]));
  const lines: StayRoomLine[] = rooms.map((roomType) => {
    const ready = byRoom.get(roomType.id);
    return {
      roomTypeId: roomType.id,
      name: roomType.name,
      totalRooms: roomType.totalRooms,
      roomCountVerified: roomType.roomCountVerified,
      sellable: ready?.sellable ?? false,
      needsRatePlan: ready?.needsRatePlan ?? true,
      needsOpenNights: ready?.needsOpenNights ?? true,
      needsPublish: ready?.needsPublish ?? true,
      openNights: ready?.openNights ?? 0,
      openUntil: ready?.openUntil ?? null,
    };
  });

  const stays = reservationsOf(db, hostId, property.id).filter((s) => s.status !== 'cancelled');
  const inHouse = stays.filter((s) => s.checkInDate <= today && s.checkOutDate > today);
  /*
    Occupancy is counted against confirmed physical rooms only. Dividing by an
    unconfirmed room count produced a percentage out of a guess - an imported
    hotel with "20 rooms" nobody had verified read 25% beside a caption saying
    zero rooms were confirmed. The console learned this the same way.
  */
  const confirmedRooms = rooms.filter((r) => r.roomCountVerified).reduce((sum, r) => sum + r.totalRooms, 0);
  const roomsInHouse = inHouse.reduce((sum, s) => sum + s.rooms, 0);

  return {
    property: {
      id: property.id, nameTh: property.nameTh, nameEn: property.nameEn,
      propertyType: property.propertyType, status: property.status, province: property.province,
    },
    takesBookings: propertyTakesBookings(db, property.id),
    bookingOpen: stayBookingIsOpen(),
    rooms: lines,
    blockers: publishProblems(db, hostId, property.id),
    blockerStep: BLOCKER_STEP,
    counts: {
      confirmed: stays.length,
      inHouse: inHouse.length,
      occupancy: confirmedRooms > 0 ? Math.round((roomsInHouse / confirmedRooms) * 100) : null,
      roomsOnSale: lines.filter((r) => r.sellable).length,
      roomsTotal: lines.length,
      waitingNights: lines.reduce((most, r) => Math.max(most, r.openNights), 0),
    },
    stays: stays.slice(0, 20),
    today,
    suggestedName,
  };
}

/**
 * Open a property from the phone.
 *
 * Only the first one. A second property from the same account is a thing the
 * console does well and a phone does badly, and letting it happen here would
 * mean every screen in the app suddenly needing a property switcher.
 */
export function openStay(db: DB, userId: string, input: Record<string, unknown>, now = new Date()) {
  const hostId = stayHostFor(db, userId, now);
  if (propertiesOf(db, hostId).length > 0) {
    throw new StayDeskRefused('STAY_EXISTS', 'This account already has a property.', 409);
  }
  /*
    Falling back to the sign-up name, rather than refusing, means the app can
    send the type alone. The refusal below is now only for the operator who
    never gave a business name either - the one case where nobody has told us
    what this place is called.
  */
  const typed = typeof input.name === 'string' ? input.name.trim() : '';
  const name = typed || suggestedStayName(db, userId);
  if (!name) throw new StayDeskRefused('STAY_NAME_REQUIRED', 'กรุณากรอกชื่อที่พัก', 400);
  /*
    One name, written once. The console asks for Thai and English separately
    because an office has time to; a person opening their guesthouse on a phone
    does not, and an empty English name would block publishing later with an
    error they never saw coming. The same name goes in both until they edit it.
  */
  return createProperty(db, hostId, {
    nameTh: name, nameEn: name, propertyType: input.propertyType,
  }, now);
}

/** The next fortnight, for the calendar strip. Separate because it is heavier. */
export function stayCalendar(db: DB, userId: string, now = new Date()) {
  const hostId = stayHostFor(db, userId, now);
  const property = propertiesOf(db, hostId)[0];
  if (!property) throw new StayDeskRefused('NO_STAY', 'Open a property first.', 404);
  return accommodationCalendar(db, hostId, property.id, islandDateKey(now), 14);
}
