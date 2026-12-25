/**
 * Getting to the island by boat, and booking a seat on one.
 *
 * CHV-30. The ticket asks for boat booking, and the sprint plan (docs/85 §7)
 * says to copy the thinking in `transit.ts` - which is this, in its own
 * words: *"a route invented from the shape of the roads would be believed -
 * somebody would stand at a stop that is not a stop - and the first thing
 * the app would have taught its users is that it makes things up."*
 *
 * A boat is worse than a bus for exactly this reason. Nobody publishes a
 * timetable for the Si Racha crossing in any form this app can fetch. What
 * exists is a sign at the pier, a man selling tickets, and what passengers
 * remember. Those are three different kinds of fact and the app has no
 * business flattening them into one row of times, because the reader's
 * decision is "do I go to the pier now, or at four" and being wrong means
 * sleeping on the mainland.
 *
 * SO WHO SAID SO IS A FIELD, NOT A FOOTNOTE. `SaidBy` is on every sailing
 * and every fare. `departures` cannot hold a time at all unless somebody who
 * runs the crossing stated it - a passenger's memory goes in `BoatSighting`,
 * the same shape `transit.ts` uses for bus reports, and is never promoted
 * into a schedule by any code in this file.
 *
 * WHAT IS NOT KNOWN IS NULL, AND NULL IS NOT A DEFAULT. Seats, fares and
 * crossing time are each null until somebody says a number. A boat with
 * `seats: null` is not a boat with no seats - it is a boat whose capacity
 * nobody has told us, which is why `seatsLeft` returns null for it rather
 * than a figure, and why `bookability` calls it `request-only`.
 *
 * AND THE APP CANNOT TAKE MONEY. There is no payment channel in this
 * codebase (docs/85 §3, re-checked 10 Dec: the only `promptpay` in the repo
 * describes OTHER people's payment pages). A boat booking is therefore a
 * seat held to be paid for at the pier, and `BoatFare` exists to SHOW a
 * price, never to charge one.
 *
 * THE SEED IS NO LONGER EMPTY, and this paragraph used to say it was. Two
 * piers and one crossing in each direction are in it, with 24 sailing times
 * between them, all read off เทศบาลตำบลเกาะสีชัง's own page on 12 December
 * 2026 and carried with that `saidBy: 'operator'`. What is still missing is
 * every number a seat depends on: `seats` and `fare` are null on both
 * crossings, so `bookability` answers `request-only` and nothing in this file
 * can refuse a seat - the refusal happens at the pier, and `sayBookability`
 * has to say so out loud.
 *
 * The rest arrives from the field trip of 18-20 Dec
 * (docs/87-field-trip-18-20-dec-th.md): the operator's own name, its own
 * times, its capacity and its fare, from the person who runs the boat rather
 * than from a municipal web page about it.
 */

import type { AreaKey } from './areas.ts';
import type { Bilingual } from './types.ts';
import type { BoatPay } from './boat-desk.ts';
import { islandDateKey, ISLAND_TZ } from './wallet.ts';

// ---------------------------------------------------------------------------
// Who said so
// ---------------------------------------------------------------------------

/**
 * Where a stated fact came from.
 *
 * Not a confidence score. Each of these is a different person with a
 * different standing to speak, and the UI says which one out loud:
 *
 *   - `operator`  the business that runs the boat, or whoever sells its tickets
 *   - `sign`      a notice at the pier - the operator publishing, in paint
 *   - `crew`      the people on the boat
 *   - `passenger` somebody who rode it and remembers
 *
 * The first three are the operator speaking in one voice or another. The
 * fourth is a report about the past, and the difference is the whole file.
 */
export type SaidBy = 'operator' | 'sign' | 'crew' | 'passenger';

/** Whether this source is the operator speaking, in any of its voices. */
export const isFromTheOperator = (who: SaidBy): boolean => who !== 'passenger';

/** A stated fact and who stated it, with the day it was heard. */
export interface Stated<T> {
  value: T;
  saidBy: SaidBy;
  /** The island day this was read or heard, `YYYY-MM-DD`. Staleness is visible. */
  readOn: string;
  /** Named so a reader can go and check it, as `transit.ts` requires. */
  source: string;
}

// ---------------------------------------------------------------------------
// The pieces
// ---------------------------------------------------------------------------

/** Which end of the crossing a pier is. */
export type PierSide = 'mainland' | 'island';

export interface BoatPier {
  id: string;
  /**
   * As somebody standing at it would say it.
   *
   * English is optional on purpose: asking a ticket seller at Tha Lang to
   * translate their own pier's name is how a name gets invented. Null means
   * nobody has given one, not that it has none.
   */
  name: { th: string; en: string | null; zh?: string };
  side: PierSide;
  lat: number;
  lng: number;
  /**
   * The OpenStreetMap way or node, so the position can be checked rather
   * than believed. Null for a pier positioned by a phone's own GPS on the
   * field trip, which is honest but not independently checkable.
   */
  osm: string | null;
  area: AreaKey;
  source: string;
}

/**
 * A pier's name in all three languages, Thai standing in for the ones nobody
 * has given.
 *
 * `BoatPier.name.en` is null on purpose - see the field's own note - so every
 * screen that shows a pier has to decide what to do about that. Three of them
 * had each written the same `?? name.th` by hand, which is three chances to
 * fall back to an id or an empty string instead. Falling back to the Thai is
 * the only honest answer: it is the name somebody standing at the pier
 * actually said.
 */
export const pierName = (pier: Pick<BoatPier, 'name'>): { th: string; en: string; zh: string } => ({
  th: pier.name.th,
  en: pier.name.en ?? pier.name.th,
  zh: pier.name.zh ?? pier.name.th,
});

export interface BoatOperator {
  id: string;
  /** As they write it themselves. See `BoatPier.name` for why `en` is nullable. */
  name: { th: string; en: string | null; zh?: string };
  /**
   * A business contact they have published - a shopfront number, a LINE
   * official account. Never a private phone, which the field form forbids
   * collecting at all.
   */
  contact: string | null;
  /**
   * What this boat can carry, in tonnes, and who said so.
   *
   * NULL UNTIL SOMEBODY ASKS, like `seats` and `fare` above and for the same
   * reason. Every tonne-per-trip figure the project has written down so far
   * is an assumption of ours, and an assumption that lives in a field reads
   * as a fact the first time somebody opens the table.
   *
   * CARGO IS NOT PASSENGERS. This is the deck, not the seats: a boat licensed
   * to carry people is not thereby licensed to carry a load, which is what
   * `licence` below is for. A boat may have one number and not the other.
   */
  capacityTonnes: Stated<number> | null;
  /**
   * The Marine Department licence this boat holds, in the operator's words.
   *
   * WHY IT IS A FIELD AND NOT AN ASSUMPTION. The island's rubbish has to
   * cross water, and the obvious idea - fill the empty legs of the passenger
   * ferries - may not be legal at all: a ใบอนุญาตใช้เรือ issued for carrying
   * people does not necessarily permit cargo. That has to be asked before a
   * price is discussed, not after, and a project that cannot write the answer
   * down will discuss the price first.
   *
   * `mayCarryCargo` is null when the operator named a class but could not say
   * whether it covers a load; that is a real answer and not the same as "no".
   */
  licence: {
    /** The class as the operator stated it. Never translated, never guessed. */
    kind: string;
    mayCarryCargo: boolean | null;
    saidBy: SaidBy;
    /** The island day this was heard, `YYYY-MM-DD`. */
    readOn: string;
  } | null;
  source: string;
}

/** What it costs, shown and never charged. See the file header. */
export interface BoatFare {
  adultThb: number;
  childThb: number | null;
  /** Hiring the whole boat, where that is offered. */
  wholeBoatThb: number | null;
  /** What the fare does not cover, in the operator's own words. */
  excludes: Bilingual | null;
}

/** `HH:MM`, 24-hour, island local time. */
export const isSailingTime = (s: unknown): s is string =>
  typeof s === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);

export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

/** One departure the operator has stated. */
export interface BoatSailing {
  /** `HH:MM` island time. */
  at: string;
  /** `'daily'`, or the days it runs. An empty list is not a sailing. */
  days: 'daily' | Weekday[];
  /**
   * Which voice of the operator said it. Never `'passenger'` - the type is
   * narrowed here rather than checked at the call site, so a report cannot
   * become a sailing by being assigned to the wrong field.
   */
  saidBy: Exclude<SaidBy, 'passenger'>;
  readOn: string;
  /** "Cancelled in strong wind", in their words. */
  note: Bilingual | null;
}

/**
 * The timetable, or the stated absence of one.
 *
 * `unpublished` exists for the same reason `transit.ts` gives for its own:
 * so that having no timetable is a recorded fact rather than a gap somebody
 * fills by accident. It carries `asOf` because "nobody had published one" is
 * a claim about a day, and an undated one rots quietly.
 */
export type BoatDepartures =
  | { kind: 'unpublished'; asOf: string; source: string }
  | { kind: 'stated'; sailings: BoatSailing[] };

export interface BoatCrossing {
  id: string;
  operatorId: string;
  fromPierId: string;
  toPierId: string;
  /** The area this crossing serves, for the screen that frames one area. */
  area: AreaKey;
  departures: BoatDepartures;
  /** Minutes, when somebody who runs it said so. */
  crossingMinutes: Stated<number> | null;
  /** Seats per sailing. Null until an operator states a number - see `seatsLeft`. */
  seats: Stated<number> | null;
  /**
   * How many people the boat itself carries, when that is all that is known.
   *
   * NOT `seats`. `seats` is what this app may count down and hold, so putting a
   * hull's capacity there would print "158 left" on a boat that is selling
   * tickets at the pier to people this app never sees. This is only shown.
   */
  carries?: Stated<{ total: number; lowerDeck: number; upperDeck: number }> | null;
  fare: Stated<BoatFare> | null;
  source: string;
}

/** One passenger saying they rode, or saw, a boat leave. Never a schedule. */
export interface BoatSighting {
  crossingId: string;
  pierId: string;
  /** ISO instant. */
  at: string;
}

// ---------------------------------------------------------------------------
// What can honestly be said
// ---------------------------------------------------------------------------

/** The sailings an operator has stated. Empty when none has. */
export const statedSailings = (c: BoatCrossing): BoatSailing[] =>
  c.departures.kind === 'stated' ? c.departures.sailings.filter((s) => runsOnAnyDay(s)) : [];

/** A sailing nobody runs on any day is not a sailing. */
const runsOnAnyDay = (s: BoatSailing): boolean => s.days === 'daily' || s.days.length > 0;

/**
 * The island's day of the week, whatever the phone's clock says.
 *
 * Asked of `Intl` directly rather than computed from a date string. A boat
 * that runs at 06.30 leaves on the island's Monday while a phone in Europe
 * still says Sunday, and deriving the day from UTC gets that backwards for
 * exactly the early sailing somebody is up at dawn to catch.
 */
const islandWeekday = (at: Date): Weekday =>
  new Intl.DateTimeFormat('en-US', { timeZone: ISLAND_TZ, weekday: 'short' })
    .format(at).slice(0, 3).toLowerCase() as Weekday;

const minutesOfDay = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h! * 60 + m!;
};

const islandMinutesNow = (at: Date): number => {
  const hhmm = new Intl.DateTimeFormat('en-GB', {
    timeZone: ISLAND_TZ, hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(at);
  return minutesOfDay(hhmm.replace('24:', '00:'));
};

/** Whether a stated sailing runs on the island's day of `at`. */
export const sailsOn = (s: BoatSailing, at: Date): boolean =>
  s.days === 'daily' || s.days.includes(islandWeekday(at));

/**
 * The next sailing today, from STATED times only.
 *
 * Returns null when there is none left today, and null when nobody has
 * stated any - and those two are deliberately the same answer here, because
 * the difference belongs in words (`sayDepartures`) and not in a time a
 * caller might render. Nothing in this function reads `BoatSighting`: a
 * passenger's report of this morning's boat is not a promise about this
 * afternoon's.
 */
export function nextSailing(c: BoatCrossing, now: Date = new Date()): BoatSailing | null {
  const minutes = islandMinutesNow(now);
  return statedSailings(c)
    .filter((s) => sailsOn(s, now) && minutesOfDay(s.at) >= minutes)
    .sort((a, b) => minutesOfDay(a.at) - minutesOfDay(b.at))[0] ?? null;
}

// ---------------------------------------------------------------------------
// A named day's departures
// ---------------------------------------------------------------------------

/**
 * One departure on a named day, and when it reaches the other pier.
 *
 * `arrives` is null whenever nobody who runs the crossing has said how long
 * it takes. The design for the search screen printed "45 นาที" against every
 * sailing, but that figure came from a blog, and a crossing time nobody
 * stated is not one this app may print beside a departure: somebody planning
 * a connection off it would be planning off a guess.
 */
export interface SailingOnDay {
  at: string;
  /** `HH:MM` at the far pier, or null when the crossing time is not stated. */
  arrives: string | null;
  minutes: number | null;
  note: Bilingual | null;
}

/**
 * Island noon on a date key, which is only ever asked what weekday it is.
 *
 * 05:00Z is noon on the island (UTC+7), so the answer is the same whatever
 * the reading machine's clock is set to. Parsing `YYYY-MM-DD` bare gives UTC
 * midnight, which happens to land on the right day too - but only because
 * the island is EAST of UTC, where midnight Z is already 07:00 the same
 * morning. That is luck, not a reason, and it would quietly invert for a
 * timezone west of UTC. Noon leaves half a day of margin either way.
 */
const islandNoon = (dateKey: string): Date => new Date(`${dateKey}T05:00:00Z`);

/** `HH:MM` that many minutes later, wrapping past midnight. */
function laterBy(hhmm: string, minutes: number): string {
  const total = ((minutesOfDay(hhmm) + minutes) % (24 * 60) + 24 * 60) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Every stated departure on one day, earliest first.
 *
 * Pass `now` to drop the ones that have already gone. That is wanted for
 * today and WRONG for any other day: a 07:00 next Tuesday has not sailed
 * just because it is half past eight this morning. So the cut is applied
 * only when the day asked for is the island's today.
 */
export function sailingsOnDay(c: BoatCrossing, dateKey: string, now?: Date): SailingOnDay[] {
  const day = islandNoon(dateKey);
  if (Number.isNaN(day.getTime())) return [];
  const minutes = c.crossingMinutes?.value ?? null;
  const gone = now && islandDateKey(now) === dateKey ? islandMinutesNow(now) : -1;
  return statedSailings(c)
    .filter((s) => sailsOn(s, day) && minutesOfDay(s.at) >= gone)
    .sort((a, b) => minutesOfDay(a.at) - minutesOfDay(b.at))
    .map((s) => ({
      at: s.at,
      arrives: minutes === null ? null : laterBy(s.at, minutes),
      minutes,
      note: s.note,
    }));
}

/** The most recent passenger report for a crossing today, in whole minutes ago. */
export function lastSeenMinAgo(
  sightings: BoatSighting[], crossingId: string, now: Date = new Date(),
): number | null {
  const today = islandDateKey(now);
  const times = sightings
    .filter((s) => s.crossingId === crossingId)
    .map((s) => new Date(s.at))
    .filter((d) => !Number.isNaN(d.getTime()) && islandDateKey(d) === today && d.getTime() <= now.getTime());
  if (times.length === 0) return null;
  const last = Math.max(...times.map((d) => d.getTime()));
  return Math.floor((now.getTime() - last) / 60_000);
}

/**
 * How a seat on this crossing may be held.
 *
 *   - `reservable`   an operator stated both a timetable and a capacity, so
 *                    seats can be counted and a held seat means something
 *   - `request-only` there are stated sailings but no stated capacity, so the
 *                    app can pass on a request and must not call it a seat
 *   - `not-yet`      nobody who runs it has stated a sailing at all
 *
 * The middle one is the case this island is actually in, and collapsing it
 * into either neighbour is the mistake this type exists to prevent: calling
 * it `reservable` promises a seat nobody counted, and calling it `not-yet`
 * hides a boat that genuinely runs.
 */
export type Bookability = 'reservable' | 'request-only' | 'not-yet';

/**
 * How many seats one traveller may ask for on one sailing.
 *
 * A LIMIT ON THE REQUEST, NOT A STATEMENT ABOUT THE BOAT. No boat here has
 * been counted, so twelve is not a capacity and must never be shown as one -
 * a picker that stops at twelve on an uncounted boat is stopping because
 * this is as large a party as one person may ask for in one go, not because
 * the thirteenth seat is taken. The screen is held to that by a test.
 *
 * It lives in core rather than in the service so that the screen offering
 * the choice and the server checking it read the same number; the mobile app
 * cannot import from `apps/api`.
 */
export const SEATS_PER_HOLD_MAX = 12;

/*
  WHAT THE SERVER SENDS AND THE SCREEN DRAWS.

  These two live here, next to the model, rather than in the service that
  builds them - the same place `Headway` sits beside the bus routes. The
  screen cannot import from `apps/api`, so a type defined there would have to
  be written out a second time in the client, and the second copy is the one
  that goes stale. One definition, both ends.

  `says` travels WITH the data on purpose. The sentences that keep a stated
  sailing apart from a remembered one - and the one that says the app takes
  no money - are composed here in core by `sayDepartures` and
  `sayBookability`. A screen that wrote its own would eventually write a
  friendlier one.
*/
export interface CrossingToday {
  crossing: BoatCrossing;
  /** The next sailing an operator has stated, or null. Never from a report. */
  next: BoatSailing | null;
  /** Seats free on `next`, or null when nobody has counted them. */
  seatsLeft: number | null;
  /** Seats other travellers here already picked on `next` (boat-seats.ts). Absent without a seat plan. */
  seatsPicked?: string[];
  bookability: Bookability;
  /** `fare` is absent when nobody has stated one, and from an older server. */
  says: { departures: Bilingual; holding: Bilingual; fare?: Bilingual };
  /** Who sells the ticket, when they are known by name. Absent from an older server. */
  operator?: { name: BoatOperator['name']; contact: string } | null;
  /**
   * The boat that registered this crossing itself (boat-desk.ts), with the
   * ways it takes payment. Null for the surveyed catalogue, which is paid at
   * the pier and never confirmed in the app.
   */
  boat: {
    name: string;
    pays: BoatPay[];
    contact: string | null;
    /*
      `id` is what a whole-boat request names, and `wholeBoatThb` is whether
      there is one to ask for. Both absent from an older server, so the page
      asks nothing of a boat that has not said.
    */
    id?: string;
    kind?: 'ferry' | 'speedboat';
    wholeBoatThb?: number | null;
  } | null;
}

/** One sailing on a chosen day, with what is left on that sailing. */
export interface DaySailing extends SailingOnDay {
  /**
   * Seats free on THIS sailing, or null when nobody has counted them.
   *
   * Null is not zero and must never be drawn as a number. A crossing whose
   * operator has stated no capacity is still askable - `bookability` says
   * `request-only` - and printing "0 ที่นั่ง" on it would turn "we do not
   * know" into "the boat is full", which is the one mistake that sends a
   * traveller to a different pier for no reason.
   */
  seatsLeft: number | null;
}

/**
 * A crossing and its departures on one named day: what the search screen lists.
 *
 * Deliberately NOT `CrossingToday` with a list bolted on. `CrossingToday` is
 * about now - the next boat, the seats on it, the words for holding it - and
 * a day being planned for is a different question with different answers.
 */
export interface CrossingOnDay {
  crossing: BoatCrossing;
  /** What is still ahead. A sailing that has departed is not in here. */
  sailings: DaySailing[];
  /*
    How many of this day's sailings have already gone. It exists so an empty
    day can say WHICH empty it is: nobody has stated a sailing, or today's
    boats have all left and tomorrow is the question. Those read the same on
    screen otherwise, and they send the traveller to different places.
  */
  gone: number;
  bookability: Bookability;
  /** Absent when nobody has stated a fare. */
  fare?: Bilingual;
  operator?: { name: BoatOperator['name']; contact: string } | null;
  /** The boat that registered this crossing, when one did. */
  /*
    `pays` is how this boat takes money, and it is here because the search
    results hold seats themselves now. A hold on a registered boat has to
    name a way to pay, and offering one the boat does not take is a refusal
    the traveller cannot act on.
  */
  boat: {
    name: string; contact: string | null; pays: BoatPay[];
    id?: string; kind?: 'ferry' | 'speedboat';
  } | null;
}

/** A traveller's held seats on one sailing. */
export interface SeatHold {
  id: string;
  crossingId: string;
  departDate: string;
  departTime: string;
  seats: number;
  /** The seats they would like, by id. A wish, never a reservation: see boat-seats.ts. */
  seatIds?: string[];
  /**
   * Whether an operator had stated a capacity when this was taken.
   *
   * False means it was passed on as a request. It stays false even after
   * somebody surveys the boat: what the traveller was told is a fact about
   * that moment, and a later survey must not quietly promote it.
   */
  wasCounted: boolean;
  status: 'open' | 'cancelled';
  createdAt: string;
  cancelledAt: string | null;
  cancelledBy: 'traveller' | 'operator' | null;
  /**
   * On a registered boat: how the traveller said they would pay, what that
   * came to when they booked, the ticket the seller confirms, and when the
   * seller did. All null on the surveyed catalogue, which is paid at the pier.
   */
  pay: BoatPay | null;
  amountThb: number | null;
  ticket: string | null;
  confirmedAt: string | null;
  /** The registered boat, for its name and its PromptPay id. Null otherwise. */
  boat: { name: string; promptPay: string | null; contact: string | null } | null;
}

export const bookability = (c: BoatCrossing): Bookability =>
  statedSailings(c).length === 0 ? 'not-yet' : c.seats === null ? 'request-only' : 'reservable';

/**
 * Seats still free on a sailing, or null when capacity is unknown.
 *
 * Null is not zero and not "plenty". A screen that reads null has to say it
 * does not know, which is why this returns it rather than a number the
 * reader would act on.
 */
export function seatsLeft(c: BoatCrossing, seatsTaken: number): number | null {
  if (c.seats === null) return null;
  return Math.max(0, c.seats.value - Math.max(0, seatsTaken));
}

/** Whether this many more seats can be held on a sailing. */
export function canHold(c: BoatCrossing, seatsTaken: number, wanted: number): boolean {
  if (!Number.isInteger(wanted) || wanted < 1) return false;
  if (bookability(c) === 'not-yet') return false;
  const left = seatsLeft(c, seatsTaken);
  // `request-only`: nobody counted the seats, so nothing here can refuse one.
  // The refusal, if there is one, happens at the pier - and the words the
  // reader sees must say so.
  return left === null ? true : left >= wanted;
}

// ---------------------------------------------------------------------------
// The words
// ---------------------------------------------------------------------------

const WHO: Record<SaidBy, Bilingual> = {
  operator: { en: 'the operator', th: 'ผู้ประกอบการ', zh: '船家' },
  sign: { en: 'the sign at the pier', th: 'ป้ายที่ท่าเรือ', zh: '码头的告示牌' },
  crew: { en: 'the crew', th: 'ลูกเรือ', zh: '船员' },
  passenger: { en: 'a passenger', th: 'ผู้โดยสาร', zh: '乘客' },
};

/** Who said it, for a line that has to name its source. */
export const sayWho = (who: SaidBy): Bilingual => WHO[who];

/**
 * The sentence to put on screen about this crossing's times.
 *
 * Every branch names who knows it. `transit.ts` gives the reason and it
 * holds here: *"a confident number is exactly when a reader stops asking
 * where it came from."*
 */
export function sayDepartures(c: BoatCrossing, now: Date = new Date()): Bilingual {
  if (c.departures.kind === 'unpublished') {
    return {
      en: 'Nobody who runs this crossing has published a timetable. Ask at the pier.',
      th: 'ยังไม่มีผู้ประกอบการรายไหนประกาศรอบเรือ ถามที่ท่าเรือได้',
      zh: '经营这条航线的人都没有公布班次。请在码头询问。',
    };
  }
  const next = nextSailing(c, now);
  if (next === null) {
    const stated = statedSailings(c);
    if (stated.length === 0) {
      return {
        en: 'No sailing times have been stated for this crossing.',
        th: 'ยังไม่มีใครบอกรอบเรือของเส้นทางนี้',
        zh: '这条航线还没有人说明班次。',
      };
    }
    return {
      en: 'No more sailings stated for today.',
      th: 'วันนี้ไม่มีรอบที่บอกไว้อีกแล้ว',
      zh: '今天没有更多已说明的班次了。',
    };
  }
  const who = sayWho(next.saidBy);
  return {
    en: `Next stated sailing ${next.at}, according to ${who.en} on ${next.readOn}.`,
    th: `รอบถัดไปที่บอกไว้ ${next.at} ตาม${who.th} อ่านเมื่อ ${next.readOn}`,
    zh: `下一班已说明的班次 ${next.at}，据${who.zh}于 ${next.readOn} 所述。`,
  };
}

/** The fare, with who stated it and when. Null when nobody has. */
export function sayFare(c: BoatCrossing): Bilingual | null {
  if (c.fare === null) return null;
  const { value, saidBy, readOn } = c.fare;
  const who = sayWho(saidBy);
  return {
    en: `Fare ฿${value.adultThb}, according to ${who.en} on ${readOn}.`,
    th: `ค่าโดยสาร ${value.adultThb} บาท ตาม${who.th} อ่านเมื่อ ${readOn}`,
    zh: `票价 ${value.adultThb} 泰铢，据${who.zh}于 ${readOn} 所述。`,
  };
}

/**
 * The seller a traveller can ring: a surveyed operator with a published number.
 * Null otherwise, so a screen never shows half a contact.
 */
export function operatorOf(
  c: BoatCrossing, operators: readonly BoatOperator[] = BOAT_OPERATORS,
): { name: BoatOperator['name']; contact: string } | null {
  const found = operators.find((o) => o.id === c.operatorId);
  return found?.contact ? { name: found.name, contact: found.contact } : null;
}

/** A known boat whose seller keeps no seats for this app: the size, then the truth. */
const sayCarries = ({ value, readOn }: NonNullable<BoatCrossing['carries']>): Bilingual => ({
  en: `The boat our team rode on ${readOn} carries ${value.total} people: ${value.lowerDeck} on the lower deck, ${value.upperDeck} on the upper. The boat does not keep seats for this app, so this sends a request, not a reserved seat. Pay at the pier.`,
  th: `เรือที่ทีมเรานั่งเมื่อ ${readOn} รับได้ ${value.total} คน (ชั้นล่าง ${value.lowerDeck} ชั้นบน ${value.upperDeck}) เรือยังไม่ได้กันที่นั่งให้แอปนี้ อันนี้จึงเป็นการแจ้งความต้องการ ไม่ใช่ที่นั่งที่กันไว้แล้ว จ่ายที่ท่าเรือ`,
  zh: `我们团队于 ${readOn} 乘坐的船可载 ${value.total} 人（下层 ${value.lowerDeck} 人，上层 ${value.upperDeck} 人）。船方并未为本应用保留座位，因此这是一次请求，而不是已预留的座位。到码头付款。`,
});

/** What holding a seat on this crossing actually gets you. */
export function sayBookability(c: BoatCrossing): Bilingual {
  switch (bookability(c)) {
    case 'reservable':
      return {
        en: 'Hold a seat here, then pay at the pier. This app takes no payment.',
        th: 'จองที่นั่งได้ที่นี่ แล้วไปจ่ายที่ท่าเรือ แอปนี้ไม่ได้รับเงิน',
        zh: '可在此预留座位，到码头付款。本应用不收款。',
      };
    case 'request-only':
      if (c.carries) return sayCarries(c.carries);
      return {
        en: 'Nobody has stated how many seats this boat takes, so this sends a request, not a reserved seat. Pay at the pier.',
        th: 'ยังไม่มีใครบอกว่าเรือลำนี้รับได้กี่ที่ อันนี้จึงเป็นการแจ้งความต้องการ ไม่ใช่ที่นั่งที่กันไว้แล้ว จ่ายที่ท่าเรือ',
        zh: '没有人说明这艘船能载多少人，因此这是一次请求，而不是已预留的座位。到码头付款。',
      };
    case 'not-yet':
      return {
        en: 'No sailing has been stated for this crossing yet, so there is nothing to hold.',
        th: 'ยังไม่มีรอบเรือที่ใครบอกไว้ จึงยังจองอะไรไม่ได้',
        zh: '这条航线还没有已说明的班次，因此暂时无法预留。',
      };
  }
}

// ---------------------------------------------------------------------------
// What is surveyed today
// ---------------------------------------------------------------------------

/**
 * TWO PIERS, BOTH POSITIONED FROM OPENSTREETMAP.
 *
 * `sc-pier` in `seed.ts` is Tha Lang, positioned from OpenStreetMap way
 * 40354093 and photographed by the team. The Si Racha end is Ko Loy,
 * OpenStreetMap node 4666507805, which carries `amenity=ferry_terminal` and
 * both a Thai and an English name of its own - so the name is read, not
 * translated by us, which is what `BoatPier.name` asks for.
 *
 * Neither pier has been surveyed on foot at the mainland end yet; that is
 * still what the field trip of 18-20 Dec is for (docs/87). An OSM id is a
 * weaker fact than standing there, but it is a CHECKABLE one, and that is
 * the bar this file sets for a position.
 */
export const BOAT_PIERS: readonly BoatPier[] = [
  {
    id: 'pier-tha-lang',
    name: { th: 'ท่าเรือเกาะสีชัง (ท่าล่าง)', en: 'Tha Lang pier', zh: '塔朗码头' },
    side: 'island',
    lat: 13.161443,
    lng: 100.810441,
    osm: 'way/40354093',
    area: 'koh-sichang',
    source: 'OpenStreetMap way 40354093; the same position sc-pier uses in seed.ts',
  },
  {
    /*
      `zh` IS A TRANSLITERATION OF OURS, NOT A NAME ANYBODY PUBLISHED.

      The Thai and the English are both read off OSM, which carries them. No
      Chinese name is published for this pier, so this follows the pattern
      already in the repo - 锡昌岛 for เกาะสีชัง, 塔朗码头 for ท่าล่าง,
      是拉差 for ศรีราชา - rather than inventing a different scheme. It wants
      a native reader's check before anyone leans on it; flagged in docs/85
      so it is not forgotten.
    */
    id: 'pier-ko-loy',
    name: { th: 'ท่าเรือเกาะลอย', en: 'Ko Loy Pier', zh: '罗伊岛码头' },
    side: 'mainland',
    lat: 13.1751969,
    lng: 100.9192485,
    osm: 'node/4666507805',
    area: 'koh-sichang',
    source:
      'OpenStreetMap node 4666507805 (amenity=ferry_terminal, name "ท่าเรือเกาะลอย", name:en "Ko Loy Pier"), read 2026-12-12',
  },
];

/*
  WHERE THE TIMES BELOW CAME FROM, AND THE DECISION THAT PUT THEM HERE.

  Read on 2026-12-12 off the Chonburi provincial website's own travel page,
  which states the page's date as 26 ธันวาคม 2565 - 26 Dec 2022. It is the
  only source found that gives both directions and that belongs to a public
  body rather than a travel blog.

  IT IS NOT THE OPERATOR, AND THE READER IS TOLD SO BY THE DATE, NOT BY THE
  VOICE. The page names no boat company at all. `SaidBy` has four voices and
  a provincial tourism page is none of them, so the owner was asked and chose
  to record these as `operator` rather than add a fifth voice or ship nothing
  (12 Dec 2026). That choice is written down here because the file's whole
  argument is that who said so is a field: a later reader deserves to know
  that this particular `operator` is a government page, not a ticket seller.

  THEN A TICKET ARRIVED. On 19 Dec 2026 the owner, on the boat from Ko Loy,
  sent a photo of two receipts from the company that runs it. A receipt is the
  operator's own word, and it states the first and last sailing each way, the
  fare, the company's name and a number to ring. Those facts carry `TICKET`
  and its date; the hours in between are not printed on it, so they keep the
  provincial page and its 2022 date.

  THE FARE IS ON THE OUTBOUND LEG ONLY. The receipt says 60 baht and does not
  say one way, return, or what a child pays, and it was bought going over.
  Nobody has held a ticket for the way back, so that fare stays null.

  THE BOAT CARRIES 158, AND THAT IS NOT 158 SEATS TO SELL. The owner reported
  79 on each deck from on board, without saying what it was read from, so it is
  recorded as a passenger's word. It lives in `carries`. `seats` stays null and
  `bookability` stays `request-only`: no company has agreed to hold a seat for
  this app, and other boats on the route may be another size.

  THE RETURN LIST IS NOT THE OUTBOUND LIST REVERSED. The page gives 06.30
  and then 08.00 coming back, with no 07.00 - an hour-long gap at exactly the
  time somebody would assume one. Blogs flatten this into "hourly from
  06.00". Transcribed here as printed, because that gap is the difference
  between catching a boat and waiting ninety minutes for one. The ticket says
  "boats leave every hour", which does not settle it: 06.30 plus an hour is
  07.30, and neither that nor 07.00 is printed anywhere. Ask at the island pier.
*/

const KO_LOY_PAGE = 'https://www.chonburi.go.th/travel_guide/detail/3/data.html';

/** The day that page gives as its own: 26 ธันวาคม 2565. */
const KO_LOY_STATED_ON = '2022-12-26';

/** The operator's receipt, and the day its photo was read. */
const TICKET = 'receipt of บริษัท นาวาโชคนำทรัพย์ จำกัด, photographed on board';
const TICKET_READ_ON = '2026-12-19';

/** The boat the owner was on. See the note above for why this is not `seats`. */
const BOAT_WE_RODE = {
  value: { total: 158, lowerDeck: 79, upperDeck: 79 },
  saidBy: 'passenger',
  readOn: TICKET_READ_ON,
  source: 'reported by the project owner from on board; what it was read from was not recorded',
} as const;

/**
 * Transcribe a printed list of times, each carrying the day of its source. The
 * first and the last are the two the ticket prints as well, so they are newer.
 */
const asPrinted = (times: readonly string[]): BoatSailing[] =>
  times.map((at, i) => ({
    at,
    days: 'daily' as const,
    saidBy: 'operator' as const,
    readOn: i === 0 || i === times.length - 1 ? TICKET_READ_ON : KO_LOY_STATED_ON,
    note: null,
  }));

export const BOAT_OPERATORS: readonly BoatOperator[] = [
  {
    id: 'op-ko-loy-ferry',
    /*
      THE NAME ON THE RECEIPT. `en` is null for the same reason
      `BoatPier.name` allows it: inventing an English name for a business that
      has not given one is how a wrong name enters the world. `zh` repeats the
      registered Thai name for the same reason.

      docs/83 counts four companies on this route and names none of them. This
      is the one whose ticket somebody has held, not a claim that it is the
      only one. The number is the one the receipt prints for passengers.
    */
    name: { th: 'บริษัท นาวาโชคนำทรัพย์ จำกัด', en: null, zh: 'บริษัท นาวาโชคนำทรัพย์ จำกัด' },
    contact: '062-629-8915',
    // Nobody has stood at this pier and asked either question. Both stay null
    // until the 18-20 December trip answers them: see docs/87 §1.
    capacityTonnes: null,
    licence: null,
    source: `${TICKET}, read ${TICKET_READ_ON}`,
  },
];

export const BOAT_CROSSINGS: readonly BoatCrossing[] = [
  {
    id: 'xing-ko-loy-to-sichang',
    operatorId: 'op-ko-loy-ferry',
    fromPierId: 'pier-ko-loy',
    toPierId: 'pier-tha-lang',
    area: 'koh-sichang',
    departures: {
      kind: 'stated',
      sailings: asPrinted([
        '07:00', '08:00', '09:00', '10:00', '11:00', '12:00',
        '13:00', '14:00', '15:00', '16:00', '17:00', '18:00',
      ]),
    },
    crossingMinutes: {
      value: 45,
      saidBy: 'operator',
      readOn: KO_LOY_STATED_ON,
      source: `"ใช้เวลาประมาณ 45 นาที" on ${KO_LOY_PAGE}`,
    },
    seats: null,
    carries: BOAT_WE_RODE,
    fare: {
      value: { adultThb: 60, childThb: null, wholeBoatThb: null, excludes: null },
      saidBy: 'operator',
      readOn: TICKET_READ_ON,
      source: TICKET,
    },
    source: `${KO_LOY_PAGE}, list 1 ("เรือเฟอร์รี่จากท่าเทียบเรือเกาะลอย ถึงเกาะสีชัง"), read 2026-12-12; first and last sailing also on the ${TICKET}`,
  },
  {
    id: 'xing-sichang-to-ko-loy',
    operatorId: 'op-ko-loy-ferry',
    fromPierId: 'pier-tha-lang',
    toPierId: 'pier-ko-loy',
    area: 'koh-sichang',
    departures: {
      kind: 'stated',
      // 06:30, then nothing until 08:00. See the note above; do not "fix" this.
      sailings: asPrinted([
        '06:30', '08:00', '09:00', '10:00', '11:00', '12:00',
        '13:00', '14:00', '15:00', '16:00', '17:00', '18:00',
      ]),
    },
    crossingMinutes: {
      value: 45,
      saidBy: 'operator',
      readOn: KO_LOY_STATED_ON,
      source: `"ใช้เวลาประมาณ 45 นาที" on ${KO_LOY_PAGE}`,
    },
    seats: null,
    carries: BOAT_WE_RODE,
    fare: null,
    source: `${KO_LOY_PAGE}, list 2 ("เรือเฟอร์รี่จากเกาะสีชัง ถึงท่าเทียบเรือเกาะลอย"), read 2026-12-12; first and last sailing also on the ${TICKET}`,
  },
];

export const piersIn = (area: AreaKey, piers: readonly BoatPier[] = BOAT_PIERS): BoatPier[] =>
  piers.filter((p) => p.area === area);

export const crossingsIn = (area: AreaKey, crossings: readonly BoatCrossing[] = BOAT_CROSSINGS): BoatCrossing[] =>
  crossings.filter((c) => c.area === area);
