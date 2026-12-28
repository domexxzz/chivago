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
import type { DB } from './db.ts';
import { stayPropertyOf } from './stay-operations.ts';
import { stayRooms, type StayRoomsView } from './stay-sections.ts';
import { addRoomType, removeRoomType, updateRoomTypeBasics } from './accommodation-service.ts';

/** The id a caller named, or a refusal. Never a silent no-op. */
function roomTypeId(input: Record<string, unknown>): string {
  const id = typeof input.roomTypeId === 'string' ? input.roomTypeId.trim() : '';
  if (!id) throw new InvalidStaySetup('Choose which room type to change.');
  return id;
}

/**
 * A refusal shaped like the other stay refusals, so `stayFailure` turns it
 * into the same JSON and the app's error strings already cover it.
 */
export class InvalidStaySetup extends Error {
  readonly status = 400;
  readonly code = 'INVALID_STAY';
  constructor(message: string) {
    super(message);
    this.name = 'InvalidStaySetup';
  }
}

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
