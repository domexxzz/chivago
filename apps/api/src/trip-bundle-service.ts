/**
 * Tying a held seat to a question about a bed. CHV-31.
 *
 * The rules and every sentence live in `packages/core/src/trip-bundle.ts`;
 * this file is the part that reads rows. Three of those rules decide the
 * shape of everything below and are worth repeating where the SQL is:
 *
 *   NOTHING HERE CANCELS A HALF. There is no function in this file that
 *   touches `seat_holds.status` or the `inquiries` state machine, and that is
 *   the answer to the ticket's question - half a package can be cancelled,
 *   through that half's own door (`cancelHold`, `withdrawInquiry`), and
 *   neither door is behind this one. A tie that cascaded a cancellation
 *   would mean a hotel's decline silently releasing a seat on what may be
 *   the island's only crossing that day.
 *
 *   UNTYING CANCELS NOTHING EITHER. `untie` writes one timestamp. Both
 *   halves survive it untouched, which is what `BUNDLE_CANCELS_NEITHER_HALF`
 *   says out loud wherever the action appears.
 *
 *   THE STATE IS READ, NEVER STORED. A half can end with nobody touching
 *   the package - an operator who never answers expires the stay half by
 *   silence - so every read re-derives it through `bundleView`.
 */

import { randomUUID } from 'node:crypto';
import {
  BUNDLE_IS_NOT_A_BOOKING, BUNDLE_PROBLEM_LABEL, HALF_LABEL,
  boatStanding, bundleProblems, bundleView, stayStanding,
  BOAT_CROSSINGS, goesToIsland, hasLeft,
  type BoatCrossing, type BundleProblem, type Localised, type SeatHold, type TripBundle, type TripBundleView,
} from '@chivago/core';

import { row, rows, transact, type DB } from './db.ts';
import { allCrossings, holdSeats, holdsFor, type HoldRefusal } from './boat-service.ts';
import { inquiryById, listingById, sendInquiry } from './inquiry-service.ts';

export type { TripBundle, TripBundleView };

export type BundleRefusal =
  /** No hold of this traveller's has that id. */
  | 'unknown-hold'
  /** No question of this traveller's has that id. */
  | 'unknown-inquiry'
  /** The question is about a tour or a transfer, not somewhere to sleep. */
  | 'not-a-stay'
  /** One of the halves is already half of another live package. */
  | 'already-tied'
  /** Something the model refuses: see `bundleProblems`. */
  | BundleProblem;

export interface TieResult {
  tied: TripBundleView | null;
  because: BundleRefusal | null;
  /**
   * Every problem the model found, not just the first, so a screen can show
   * them together. Empty when the refusal came from this file instead.
   */
  problems: BundleProblem[];
  /** What to tell the traveller either way, composed in core. */
  says: Localised;
}

const NO_SUCH_HOLD: Localised = {
  en: 'No held seats of yours have that id.',
  th: 'ไม่มีที่นั่งที่คุณถือไว้ตามรหัสนี้',
  zh: '你持有的座位中没有这个编号。',
};

const NO_SUCH_INQUIRY: Localised = {
  en: 'No question of yours has that id.',
  th: 'ไม่มีคำถามของคุณตามรหัสนี้',
  zh: '你的咨询中没有这个编号。',
};

const NOT_A_STAY: Localised = {
  en: 'That question is not about somewhere to stay, so there is no bed to tie to the crossing.',
  th: 'คำถามนั้นไม่ใช่เรื่องที่พัก จึงไม่มีที่นอนให้ผูกกับเรือ',
  zh: '那条咨询不是关于住宿的，没有床位可以与渡船绑定。',
};

const ALREADY_TIED: Localised = {
  en: 'One of these two is already part of another trip. Untie that one first.',
  th: 'หนึ่งในสองส่วนนี้เป็นส่วนหนึ่งของการเดินทางอื่นอยู่แล้ว ให้แยกอันนั้นออกก่อน',
  zh: '这两者之中已有一项属于另一趟行程。请先解除那一项的关联。',
};

interface BundleRow {
  id: string; user_id: string; hold_id: string; inquiry_id: string;
  created_at: string; untied_at: string | null;
}

const toBundle = (r: BundleRow): TripBundle => ({
  id: r.id,
  userId: r.user_id,
  holdId: r.hold_id,
  inquiryId: r.inquiry_id,
  createdAt: r.created_at,
  untiedAt: r.untied_at,
});

/**
 * Tie one held seat to one question about a bed.
 *
 * Both halves must already be this traveller's: this function creates neither
 * (`askTrip` below does, then ends here). Somebody else's hold reads as
 * `unknown-hold` rather than as a refusal of its own, the same discipline
 * `cancelHold` keeps - telling a caller that a hold exists but is not theirs
 * is an answer about another person's travel.
 */
export function tieTrip(
  db: DB,
  args: { userId: string; holdId: string; inquiryId: string },
  now: Date = new Date(),
): TieResult {
  const refuse = (because: BundleRefusal, says: Localised, problems: BundleProblem[] = []): TieResult =>
    ({ tied: null, because, problems, says });

  const hold = holdsFor(db, args.userId).find((h) => h.id === args.holdId) ?? null;
  if (hold === null) return refuse('unknown-hold', NO_SUCH_HOLD);

  const stay = inquiryById(db, args.inquiryId, now);
  if (stay === null || stay.userId !== args.userId) return refuse('unknown-inquiry', NO_SUCH_INQUIRY);

  const listing = listingById(db, stay.listingId);
  // A tour on the island is a fine thing to arrange and not this ticket: the
  // sentences in core talk about arriving with nowhere to sleep, and saying
  // that about a snorkelling trip would be saying something false.
  if (listing === null || listing.kind !== 'stay') return refuse('not-a-stay', NOT_A_STAY);

  const problems = bundleProblems({
    departDate: hold.departDate,
    forDate: stay.forDate,
    boat: boatStanding(hold),
    stay: stayStanding(stay.now),
  });
  if (problems.length > 0) {
    return refuse(problems[0]!, BUNDLE_PROBLEM_LABEL[problems[0]!], problems);
  }

  return transact(db, (): TieResult => {
    /*
      Asked rather than left to the two partial unique indexes, because the
      answer a traveller needs is "that seat is already in another trip", and
      a constraint violation surfacing as a 500 is not that answer. The
      indexes stay as the backstop for any path that skips this service.
    */
    const taken = row<{ id: string }>(
      db.prepare(`SELECT id FROM trip_bundles
        WHERE untied_at IS NULL AND (hold_id = ? OR inquiry_id = ?) LIMIT 1`)
        .get(args.holdId, args.inquiryId),
    );
    if (taken) return refuse('already-tied', ALREADY_TIED);

    const bundle: TripBundle = {
      id: randomUUID(),
      userId: args.userId,
      holdId: args.holdId,
      inquiryId: args.inquiryId,
      createdAt: now.toISOString(),
      untiedAt: null,
    };
    db.prepare(`INSERT INTO trip_bundles (id, user_id, hold_id, inquiry_id, created_at)
      VALUES (?,?,?,?,?)`)
      .run(bundle.id, bundle.userId, bundle.holdId, bundle.inquiryId, bundle.createdAt);

    return {
      tied: bundleView({ bundle, boat: hold, stay, stayName: listing.operatorName }),
      because: null,
      problems: [],
      says: BUNDLE_IS_NOT_A_BOOKING,
    };
  });
}

/** New seats on a stated sailing, or seats this traveller already asked for. */
export type TripBoatAsk =
  | { holdId: string }
  | { crossingId: string; departDate: string; departTime: string; seats: number; pay?: unknown };

export type TripAskRefusal =
  | { from: 'boat'; because: HoldRefusal | 'not-to-island' | 'left' }
  | { from: 'trip'; because: BundleRefusal };

export type TripAskResult =
  | { tied: TripBundleView; refused: null; says: Localised }
  | { tied: null; refused: TripAskRefusal; says: null };

/** Thrown to undo the half already written, and caught by `askTrip` alone. */
class TripNotAsked extends Error {
  readonly refused: TripAskRefusal;

  constructor(refused: TripAskRefusal) {
    super(refused.because);
    this.refused = refused;
  }
}

/**
 * Ask for the seats and ask about the bed, then tie the two.
 *
 * ALL OF IT OR NONE OF IT. A traveller pressed one button, so a question that
 * cannot be sent must not leave seats held that they were never shown, and a
 * full boat must not leave a property answering about a trip that is off.
 * Each half goes through its own door and keeps every one of its own checks.
 *
 * A bad question throws `InvalidInquiry`, as `sendInquiry` does for everybody.
 */
export function askTrip(
  db: DB,
  args: {
    userId: string;
    boat: TripBoatAsk;
    stay: { listingId: string; forDate: string; partySize: number; message: string };
  },
  now: Date = new Date(),
  catalogue: readonly BoatCrossing[] = BOAT_CROSSINGS,
): TripAskResult {
  try {
    return transact(db, (): TripAskResult => {
      const holdId = 'holdId' in args.boat
        ? args.boat.holdId : holdForTrip(db, args.userId, args.boat, now, catalogue);
      const hold = holdsFor(db, args.userId).find((h) => h.id === holdId);
      if (hold) checkItGetsThere(db, hold, now, catalogue);
      // Before the question is written, so a tour is named as one rather than
      // found out by the tie.
      const listing = listingById(db, args.stay.listingId);
      if (listing !== null && listing.kind !== 'stay') throw new TripNotAsked({ from: 'trip', because: 'not-a-stay' });

      const stay = sendInquiry(db, { ...args.stay, userId: args.userId }, now);
      const result = tieTrip(db, { userId: args.userId, holdId, inquiryId: stay.id }, now);
      if (result.tied === null) throw new TripNotAsked({ from: 'trip', because: result.because! });
      return { tied: result.tied, refused: null, says: result.says };
    });
  } catch (err) {
    if (err instanceof TripNotAsked) return { tied: null, refused: err.refused, says: null };
    throw err;
  }
}

function holdForTrip(
  db: DB, userId: string, boat: Exclude<TripBoatAsk, { holdId: string }>, now: Date, catalogue: readonly BoatCrossing[],
): string {
  const held = holdSeats(db, { ...boat, userId, now }, catalogue);
  if (held.hold === null) throw new TripNotAsked({ from: 'boat', because: held.because! });
  return held.hold.id;
}

/**
 * `holdSeats` checks the day and not the clock, and sells the way home too.
 * Neither a boat that left this morning nor one leaving the island is a way to
 * a room on it tonight. A crossing no longer offered has no direction to read.
 */
function checkItGetsThere(db: DB, hold: SeatHold, now: Date, catalogue: readonly BoatCrossing[]): void {
  const crossing = allCrossings(db, catalogue).find((c) => c.id === hold.crossingId);
  if (crossing && !goesToIsland(crossing)) throw new TripNotAsked({ from: 'boat', because: 'not-to-island' });
  if (hasLeft(hold.departDate, hold.departTime, now)) throw new TripNotAsked({ from: 'boat', because: 'left' });
}

/**
 * This traveller's packages, newest first, each with both halves as they are
 * right now.
 *
 * Untied ones are left out: the row survives as history, but a package
 * somebody untied is not one of their trips any more. A package whose halves
 * have BOTH ended is still listed - that is the state a traveller needs to
 * see rather than have quietly disappear - and `state` says `neither`.
 */
export function bundlesFor(db: DB, userId: string, now: Date = new Date()): TripBundleView[] {
  const mine = rows<BundleRow>(
    db.prepare(`SELECT id, user_id, hold_id, inquiry_id, created_at, untied_at FROM trip_bundles
      WHERE user_id = ? AND untied_at IS NULL ORDER BY created_at DESC, id`).all(userId),
  ).map(toBundle);
  if (mine.length === 0) return [];

  const holds = new Map(holdsFor(db, userId).map((h) => [h.id, h]));
  const views: TripBundleView[] = [];
  for (const bundle of mine) {
    const boat = holds.get(bundle.holdId);
    const stay = inquiryById(db, bundle.inquiryId, now);
    // Both halves are foreign keys with ON DELETE CASCADE, so a missing one
    // means the row is gone and so is this package. Skipped rather than
    // rendered half-empty: half a package shown as a whole one is the one
    // thing this ticket exists to prevent.
    if (!boat || !stay) continue;
    const listing = listingById(db, stay.listingId);
    views.push(bundleView({
      bundle, boat, stay, stayName: listing?.operatorName ?? '',
    }));
  }
  return views;
}

export type UntieRefusal = 'unknown-bundle';

export interface UntieResult {
  untied: boolean;
  because: UntieRefusal | null;
  says: Localised;
}

/**
 * Stop reading the two halves together. CANCELS NEITHER OF THEM.
 *
 * A state change rather than a deleted row, the rule the cancellation
 * columns of `seat_holds` and `bookings` already share, and the partial
 * unique indexes are partial so the same two halves can be tied again
 * afterwards without that history being thrown away.
 *
 * Untying one that is already untied answers `untied: false` with no
 * refusal, the way `cancelHold` answers an already-cancelled hold: the
 * caller asked for a state that already holds.
 */
export function untie(
  db: DB, args: { userId: string; bundleId: string }, now: Date = new Date(),
): UntieResult {
  const found = row<{ untied_at: string | null }>(
    db.prepare('SELECT untied_at FROM trip_bundles WHERE id = ? AND user_id = ?')
      .get(args.bundleId, args.userId),
  );
  if (!found) {
    return {
      untied: false,
      because: 'unknown-bundle',
      says: {
        en: 'No trip of yours has that id.',
        th: 'ไม่มีการเดินทางของคุณตามรหัสนี้',
        zh: '你的行程中没有这个编号。',
      },
    };
  }
  if (found.untied_at !== null) return { untied: false, because: null, says: untied() };

  db.prepare('UPDATE trip_bundles SET untied_at = ? WHERE id = ?').run(now.toISOString(), args.bundleId);
  return { untied: true, because: null, says: untied() };
}

/**
 * What a traveller is told when a package comes apart, with both halves
 * named so neither is mistaken for gone.
 */
function untied(): Localised {
  return {
    en: `${HALF_LABEL.boat.en} and ${HALF_LABEL.stay.en.toLowerCase()} are no longer read together. `
      + 'Neither was cancelled: the seats are still held and the question is still open.',
    th: `${HALF_LABEL.boat.th}และ${HALF_LABEL.stay.th}ไม่ได้ถูกอ่านรวมกันแล้ว `
      + 'แต่ไม่มีอะไรถูกยกเลิก — ที่นั่งยังถูกถือไว้และคำถามยังค้างอยู่',
    zh: `${HALF_LABEL.boat.zh ?? ''}与${HALF_LABEL.stay.zh ?? ''}不再一起显示，`
      + '但两者都没有被取消：座位仍被保留，咨询仍在等待回复。',
  };
}
