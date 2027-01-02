/**
 * SETTING THE PLACE UP, FROM THE PHONE.
 *
 * Until now the stay console could RUN a hotel from a phone - check people
 * in, take payment, mark a room clean - but not SET ONE UP. Every setup
 * screen ended in the same sentence: add this on a computer, in the web
 * console. For an owner on Koh Si Chang that sentence means the room type
 * stays unlisted until they are next at a desk.
 *
 * NOTHING HERE DECIDES ANYTHING. Every rule already existed and still lives
 * in accommodation-service.ts: who owns the property, what a room type must
 * have, that the number of rooms cannot be cut below the nights already
 * sold. This module only carries the caller's identity to those functions
 * and hands back the view the screen redraws from, so a phone and the web
 * console are two doors onto one set of rules rather than two sets.
 *
 * It takes no property id, for the reason given on `stayPropertyOf`: the
 * property is whichever one the signed-in operator owns. A property id in
 * the request body would be a way to ask about somebody else's hotel.
 */
import { rows, type DB } from './db.ts';
import { stayPropertyOf } from './stay-operations.ts';
import { stayRates, stayRooms, type StayRatesView, type StayRoomsView } from './stay-sections.ts';
import {
  addPropertyPhoto, addRatePlan, addRoomType, addRoomTypePhoto, InvalidAccommodation,
  policiesOf, propertyOf,
  publishProblems, publishProperty, removeRatePlan, removeRoomType,
  setRateAndAvailability, updateFacilities, updateLocation, updatePropertyInfo,
  removePhoto, roomTypesOf, updateRoomTypeBasics, type PublishBlocker,
} from './accommodation-service.ts';
import type { AccommodationProperty } from '@chivago/core';

/** The id a caller named, or a refusal. Never a silent no-op. */
function roomTypeId(input: Record<string, unknown>): string {
  const id = typeof input.roomTypeId === 'string' ? input.roomTypeId.trim() : '';
  if (!id) throw new InvalidAccommodation('Choose which room type to change.');
  return id;
}

/*
  REFUSALS ARE THE CONSOLE'S OWN, not a second kind.

  This module first had a class of its own, with a `code` and a `status` that
  looked right. They did nothing: `stayFailure` in server.ts recognises
  `StayDeskRefused` and `InvalidAccommodation` and sends everything else
  through the generic handler, so a perfectly good refusal - "write your
  policies first" - reached the owner as "the system is down, try again".
  Caught by pressing the button, not by a test; the unit tests were asserting
  that it threw, and it did.

  So setup refusals ARE `InvalidAccommodation`, the same class the services
  underneath throw. One kind of refusal, one place that renders it.
*/
export { InvalidAccommodation } from './accommodation-service.ts';

/**
 * Each of these ends by returning the whole rooms view rather than just the
 * row that changed. The screen then redraws from server truth instead of
 * patching its own copy, which is how the count of rooms on sale, the
 * blockers and the photo counts stay honest after an edit - they are all
 * derived, and a client that patched one row would quietly leave the rest
 * showing the state before the edit.
 */
/*
  WHAT A SHORT FORM LEAVES OUT.

  `addRoomType` asks for every fact the web console's long form collects,
  including ones with no sensible blank - extra beds, bathrooms, the free
  children allowance. A phone form that asked all of them would be the long
  form again, which is the thing an owner on the island cannot get through.

  These are not decisions about the room. They are the same zeroes and ones
  the console's own inputs start at, written down here instead of in a form
  the owner has to scroll past. Anything the caller DID send wins, so the
  phone can grow more fields later without this changing.
*/
const SHORT_FORM_DEFAULTS = {
  maxExtraBeds: 0, extraBedAllowed: false, babyCotAllowed: false,
  bathrooms: 1, bedCount: 1, maxChildren: 0, freeChildren: 0,
  balcony: false, livingRoom: false, kitchen: false,
} as const;

export function stayAddRoomType(
  db: DB, userId: string, input: Record<string, unknown>, now = new Date(),
): StayRoomsView & { roomTypeId: string } {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  const id = addRoomType(db, hostId, propertyId, { ...SHORT_FORM_DEFAULTS, ...input }, now);
  return { roomTypeId: id, ...stayRooms(db, userId, now) };
}

export function stayEditRoomType(
  db: DB, userId: string, input: Record<string, unknown>, now = new Date(),
): StayRoomsView {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  updateRoomTypeBasics(db, hostId, propertyId, roomTypeId(input), input, now);
  return stayRooms(db, userId, now);
}

export function stayRemoveRoomType(
  db: DB, userId: string, input: Record<string, unknown>, now = new Date(),
): StayRoomsView {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  removeRoomType(db, hostId, propertyId, roomTypeId(input));
  return stayRooms(db, userId, now);
}

/* ------------------------------------------------- rates and availability */

/**
 * WHAT A RATE PLAN IS FOR, and why a short form can make one.
 *
 * A price does not hang off a room type - it hangs off a rate plan, which is
 * the thing a traveller actually books: this room, on these cancellation and
 * payment terms, with breakfast or without. The console asks for all of that
 * because a hotel with four plans per room needs to tell them apart.
 *
 * Most owners on the island have one plan per room and no intention of ever
 * having two. So the phone makes that one, with the property's own policies
 * carried onto it rather than invented here: an owner who has written their
 * cancellation policy once should not be made to write it again to get a
 * price on screen. If they have not written one, this refuses rather than
 * making a policy up, because a cancellation policy nobody wrote is a
 * promise nobody made.
 */
const PLAN_DEFAULTS = {
  breakfastIncluded: false, includedGuests: 2, minAdvanceDays: 0, minNights: 1,
} as const;

export function stayAddRatePlan(
  db: DB, userId: string, input: Record<string, unknown>, now = new Date(),
): StayRatesView & { ratePlanId: string } {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  const policies = policiesOf(db, hostId, propertyId);
  if (!policies) {
    throw new InvalidAccommodation('Write your cancellation and payment policies before adding a price.');
  }
  const id = addRatePlan(db, hostId, propertyId, {
    ...PLAN_DEFAULTS,
    cancellationPolicy: policies.cancellation,
    paymentPolicy: policies.payment,
    ...input,
  }, now);
  return { ratePlanId: id, ...stayRates(db, userId, now) };
}

/**
 * Price and how many rooms are open, over a run of dates.
 *
 * This is the one an owner uses weekly - high season, a long weekend, a week
 * they want to close - so it takes a range rather than a day. Every rule
 * about what may go in it is `setRateAndAvailability`'s: that the rooms for
 * sale cannot exceed the rooms that exist, that the physical count must be
 * confirmed first, that the plan must belong to the room. It returns the
 * number of nights it wrote so the screen can say what it did rather than
 * only that it worked.
 */
export function staySetRates(
  db: DB, userId: string, input: Record<string, unknown>, now = new Date(),
): StayRatesView & { nights: number } {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  const nights = setRateAndAvailability(db, hostId, propertyId, input);
  return { nights, ...stayRates(db, userId, now) };
}

export function stayRemoveRatePlan(
  db: DB, userId: string, input: Record<string, unknown>, now = new Date(),
): StayRatesView & { outcome: 'deleted' | 'retired' } {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  const id = typeof input.ratePlanId === 'string' ? input.ratePlanId.trim() : '';
  if (!id) throw new InvalidAccommodation('Choose which rate plan to remove.');
  /*
    `removeRatePlan` RETIRES a plan a booking still points at instead of
    deleting it, and says which it did. That word is passed on rather than
    swallowed: an owner who pressed delete and got "retired" needs to know
    the plan is still attached to somebody's booking.
  */
  const outcome = removeRatePlan(db, hostId, propertyId, id, now);
  return { outcome, ...stayRates(db, userId, now) };
}

/* --------------------------------------------------- the six-step editor

   Steps four and five of the designed wizard - room types, and prices with
   availability - are already whole pages of this console, built and walked
   through. The wizard does NOT get its own copies of them: a second room
   form would be a second place for the rules to drift, and the one that
   drifted would be the one an operator was looking at. The screen shows the
   existing sections in those two steps, and what follows here is only what
   had no way in from the phone at all: the property's own details, where it
   is, what it has, and the act of publishing.
*/

export interface StayProfileView {
  property: AccommodationProperty;
  /** What still stands between this property and being published. */
  blockers: PublishBlocker[];
  published: boolean;
}

export function stayProfile(db: DB, userId: string, now = new Date()): StayProfileView {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  const property = propertyOf(db, hostId, propertyId);
  return {
    property,
    blockers: publishProblems(db, hostId, propertyId),
    published: property.status === 'published',
  };
}

export function staySaveInfo(
  db: DB, userId: string, input: Record<string, unknown>, now = new Date(),
): StayProfileView {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  updatePropertyInfo(db, hostId, propertyId, input, now);
  return stayProfile(db, userId, now);
}

export function staySaveLocation(
  db: DB, userId: string, input: Record<string, unknown>, now = new Date(),
): StayProfileView {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  updateLocation(db, hostId, propertyId, input, now);
  return stayProfile(db, userId, now);
}

export function staySaveFacilities(
  db: DB, userId: string, input: Record<string, unknown>, now = new Date(),
): StayProfileView {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  updateFacilities(db, hostId, propertyId, input, now);
  return stayProfile(db, userId, now);
}

/*
  PUBLISHING IS THE SERVER'S DECISION, not the button's.

  The screen draws the checklist and greys the button out while anything is
  missing, which is kindness, not a control: a greyed button is a picture.
  `publishProperty` runs `publishProblems` again and refuses if anything is
  outstanding, so a request that skipped the screen is refused on the same
  rules. Nothing here re-checks what it already checks.
*/
export function stayPublish(db: DB, userId: string, now = new Date()): StayProfileView {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  publishProperty(db, hostId, propertyId, now);
  return stayProfile(db, userId, now);
}

/* ----------------------------------------------------------- photographs

   THE FIRST WAY IN FOR AN ACCOMMODATION PHOTOGRAPH, anywhere.

   `addRoomTypePhoto` has existed for a while and was wired to no route at
   all - not in this console, not in the web one. So "a photo for each
   room" sat on the publish checklist with nothing in any interface able to
   clear it, and the only property photos possible were ones already
   hosted somewhere else, passed to `updateFacilities` as a URL.

   The bytes are checked by their own magic bytes in `sniff`, go to the
   blob store, and the row holds a URL. Nothing base64 goes near the
   database. Both writes read the property from the signed-in operator, so
   no request can name somebody else's.
*/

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
  /** roomTypeId → name, so a room's photos can be headed without a second fetch. */
  roomNames: Record<string, string>;
}

export function stayPhotos(db: DB, userId: string, now = new Date()): StayPhotosView {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  const names: Record<string, string> = {};
  for (const room of roomTypesOf(db, hostId, propertyId)) names[room.id] = room.name;
  return {
    property: rows<{ id: string; source_url: string; category: string }>(db.prepare(
      'SELECT id,source_url,category FROM accommodation_property_photos WHERE property_id=? ORDER BY sort_order',
    ).all(propertyId)).map((p) => ({
      id: p.id, url: p.source_url, category: p.category, roomTypeId: null, roomName: null,
    })),
    rooms: rows<{ id: string; source_url: string; category: string; room_type_id: string }>(db.prepare(
      `SELECT p.id,p.source_url,p.category,p.room_type_id FROM accommodation_room_photos p
       JOIN accommodation_room_types r ON r.id=p.room_type_id
       WHERE r.property_id=? ORDER BY p.sort_order`,
    ).all(propertyId)).map((p) => ({
      id: p.id, url: p.source_url, category: p.category,
      roomTypeId: p.room_type_id, roomName: names[p.room_type_id] ?? null,
    })),
    roomNames: names,
  };
}

export async function stayAddPropertyPhoto(
  db: DB, userId: string, bytes: Buffer, category: unknown, now = new Date(),
): Promise<StayPhotosView> {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  await addPropertyPhoto(db, hostId, propertyId, bytes, category);
  return stayPhotos(db, userId, now);
}

export async function stayAddRoomPhoto(
  db: DB, userId: string, roomTypeId: unknown, bytes: Buffer, now = new Date(),
): Promise<StayPhotosView> {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  const id = typeof roomTypeId === 'string' ? roomTypeId.trim() : '';
  if (!id) throw new InvalidAccommodation('Choose which room type this photo is of.');
  await addRoomTypePhoto(db, hostId, propertyId, id, bytes);
  return stayPhotos(db, userId, now);
}

/*
  Deleting takes the ROW out, and the file stops being served the moment it
  does - `readAccommodationPhoto` resolves nothing without a row. The blob
  is left where it is rather than deleted here, which is what `removePhoto`
  has always done: a blob with no row is unreachable, and deleting it would
  be a second write that can fail on its own and leave the two disagreeing.
*/
export function stayRemovePhoto(
  db: DB, userId: string, input: Record<string, unknown>, now = new Date(),
): StayPhotosView {
  const { hostId, propertyId } = stayPropertyOf(db, userId, now);
  const photoId = typeof input.photoId === 'string' ? input.photoId.trim() : '';
  if (!photoId) throw new InvalidAccommodation('Choose which photo to remove.');
  const scope = input.scope === 'property' ? 'property' : 'room';
  removePhoto(db, hostId, propertyId, scope, photoId);
  return stayPhotos(db, userId, now);
}
