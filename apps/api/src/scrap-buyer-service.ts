/**
 * The door a scrap buyer comes in by. CHV-33.
 *
 * Reading order: `packages/core/src/scrap-buyer.ts` says what a buyer is and
 * what a quoted price is not, and `operator-application-service.ts` beside
 * this one is the shape this follows. Two writes either side of a human
 * decision, exactly as there:
 *
 *   SUBMIT  a request, typed by a merchant or by whoever rang them;
 *   DECIDE  a person's yes or no, which creates NOTHING.
 *
 * THAT LAST WORD IS THE DIFFERENCE, AND IT IS DELIBERATE. Approving an
 * operator next door mints a `hosts` row and a console key, because an
 * approved operator answers travellers. An approved scrap buyer answers
 * nobody in this app - there is no login to give them, no listing of theirs
 * to publish, and no screen a traveller could reach them on. What an
 * approval produces is a phone number the debris desk is allowed to ring.
 *
 * There is therefore no `addHost` call in this file, and no column for a key.
 * If one ever appears, the question to ask first is what a glass merchant
 * would do with a console.
 *
 * WHAT THIS FILE REFUSES TO KNOW. Whether the merchant is still trading,
 * whether the price they gave holds today, and whether they will turn up.
 * None of it is checkable from here. The date on a quote is the only thing
 * that lets a reader judge the last one, and `buyerQuoteStanding` in core
 * does the judging - nothing in this file decides a price is still good.
 */

import { randomUUID } from 'node:crypto';
import {
  DEBRIS_KINDS,
  islandDateKey,
  scrapBuyerProblems,
  type BuyerQuote,
  type DebrisKind,
  type ScrapBuyerInput,
} from '@chivago/core';
import { row, rows, transact, type DB } from './db.ts';

export class InvalidScrapBuyer extends Error {
  name: string;
  constructor(message: string) {
    super(message);
    this.name = 'InvalidScrapBuyer';
  }
}

export type ScrapBuyerState = 'pending' | 'approved' | 'rejected';

/** A buyer as stored, with the quotes that are the whole point of the row. */
export interface ScrapBuyer extends ScrapBuyerInput {
  id: string;
  state: ScrapBuyerState;
  submittedAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  reason: string | null;
}

interface BuyerRow {
  id: string;
  business_name: string;
  where_label: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string | null;
  note: string | null;
  state: string;
  submitted_at: string;
  decided_at: string | null;
  decided_by: string | null;
  reason: string | null;
}

interface QuoteRow {
  buyer_id: string;
  kind: string;
  baht_per_kg: number | null;
  stated_on: string;
}

const orNull = (v: unknown): string | null => {
  const text = String(v ?? '').trim();
  return text === '' ? null : text;
};

/**
 * A price off the row.
 *
 * `null` stays `null`. A `?? 0` here would be the service quietly turning
 * "they would not say" into "they pay nothing", which is the one mistake
 * this whole ticket is arranged around.
 */
const price = (v: number | null): number | null => (v === null ? null : Number(v));

function quotesFor(db: DB, buyerId: string): BuyerQuote[] {
  return rows<QuoteRow>(
    db.prepare(
      'SELECT * FROM scrap_buyer_quotes WHERE buyer_id = ? ORDER BY kind',
    ).all(buyerId),
  )
    // A kind the table holds but this build no longer knows is dropped rather
    // than cast: showing a material by its raw column value is how a reader
    // ends up being told the island sorts "net_rope".
    .filter((r): r is QuoteRow & { kind: DebrisKind } =>
      (DEBRIS_KINDS as readonly string[]).includes(r.kind))
    .map((r) => ({ kind: r.kind, bahtPerKg: price(r.baht_per_kg), statedOn: r.stated_on }));
}

const toBuyer = (db: DB, r: BuyerRow): ScrapBuyer => ({
  id: r.id,
  businessName: r.business_name,
  whereLabel: r.where_label,
  contactName: r.contact_name,
  contactPhone: r.contact_phone,
  contactEmail: r.contact_email,
  note: r.note,
  state: r.state as ScrapBuyerState,
  submittedAt: r.submitted_at,
  decidedAt: r.decided_at,
  decidedBy: r.decided_by,
  reason: r.reason,
  quotes: quotesFor(db, r.id),
});

export function scrapBuyerById(db: DB, id: string): ScrapBuyer | null {
  const r = row<BuyerRow>(
    db.prepare('SELECT * FROM scrap_buyer_applications WHERE id = ?').get(id),
  );
  return r ? toBuyer(db, r) : null;
}

/**
 * Take an application.
 *
 * Validated through `scrapBuyerProblems`, which the form also renders, so the
 * page and the write cannot disagree about what is required.
 *
 * IN ONE TRANSACTION, because a buyer with no quotes is a row that says
 * somebody buys something without saying what - and the queue would list it
 * as a business to ring about nothing.
 */
export function submitScrapBuyer(
  db: DB,
  input: {
    businessName: unknown; whereLabel: unknown; contactName: unknown; contactPhone: unknown;
    contactEmail?: unknown; note?: unknown;
    quotes?: readonly { kind?: unknown; bahtPerKg?: unknown; statedOn?: unknown }[];
  },
  now = new Date(),
): ScrapBuyer {
  const quotes: BuyerQuote[] = (input.quotes ?? []).map((q) => ({
    kind: String(q.kind ?? '') as DebrisKind,
    bahtPerKg: q.bahtPerKg === null || q.bahtPerKg === undefined || q.bahtPerKg === ''
      ? null
      : Number(q.bahtPerKg),
    statedOn: String(q.statedOn ?? '').trim(),
  }));

  const candidate: ScrapBuyerInput = {
    businessName: String(input.businessName ?? '').trim(),
    whereLabel: String(input.whereLabel ?? '').trim(),
    contactName: String(input.contactName ?? '').trim(),
    contactPhone: String(input.contactPhone ?? '').trim(),
    contactEmail: orNull(input.contactEmail),
    note: orNull(input.note),
    quotes,
  };

  /*
    The validator is given THIS call's clock, not the wall clock. It refuses
    a price dated in the future, and a service that let it read `new Date()`
    for itself would disagree with its own `now` argument - which is the
    difference between a test that passes and one that passes only today.
  */
  const problems = scrapBuyerProblems(candidate, islandDateKey(now));
  // The Thai half, because the form is Thai-first and this message is read by
  // the applicant. The English is on the page beside it.
  if (problems.length > 0) throw new InvalidScrapBuyer(problems.map((p) => p.th).join(' · '));

  const id = randomUUID();
  transact(db, () => {
    db.prepare(
      `INSERT INTO scrap_buyer_applications
         (id, business_name, where_label, contact_name, contact_phone,
          contact_email, note, state, submitted_at)
       VALUES (?,?,?,?,?,?,?,'pending',?)`,
    ).run(
      id, candidate.businessName, candidate.whereLabel, candidate.contactName,
      candidate.contactPhone, candidate.contactEmail, candidate.note, now.toISOString(),
    );
    const insert = db.prepare(
      'INSERT INTO scrap_buyer_quotes (buyer_id, kind, baht_per_kg, stated_on) VALUES (?,?,?,?)',
    );
    for (const quote of candidate.quotes) {
      insert.run(id, quote.kind, quote.bahtPerKg, quote.statedOn);
    }
  });

  return scrapBuyerById(db, id)!;
}

/** Oldest first: the business that has been waiting longest is answered first. */
export function pendingScrapBuyers(db: DB): ScrapBuyer[] {
  return rows<BuyerRow>(
    db.prepare(
      "SELECT * FROM scrap_buyer_applications WHERE state = 'pending' ORDER BY submitted_at, id",
    ).all(),
  ).map((r) => toBuyer(db, r));
}

/** What has been decided, most recent first. Kept, never deleted. */
export function decidedScrapBuyers(db: DB, limit = 50): ScrapBuyer[] {
  return rows<BuyerRow>(
    db.prepare(
      `SELECT * FROM scrap_buyer_applications WHERE state <> 'pending'
       ORDER BY decided_at DESC, id LIMIT ?`,
    ).all(limit),
  ).map((r) => toBuyer(db, r));
}

function decide(
  db: DB,
  args: { id: string; by: string; state: 'approved' | 'rejected'; reason: string | null; now: Date },
): ScrapBuyer {
  const existing = scrapBuyerById(db, args.id);
  if (!existing) throw new InvalidScrapBuyer('No application has that id.');
  if (existing.state !== 'pending') {
    throw new InvalidScrapBuyer('That application has already been decided.');
  }
  if (args.state === 'rejected' && (args.reason ?? '').trim() === '') {
    // A business that filled in a form is owed a sentence either way. The
    // table CHECKs this too; refusing here means the moderator is told so on
    // the page rather than meeting a constraint error.
    throw new InvalidScrapBuyer('A refusal needs a reason.');
  }

  db.prepare(
    `UPDATE scrap_buyer_applications
        SET state = ?, decided_at = ?, decided_by = ?, reason = ?
      WHERE id = ? AND state = 'pending'`,
  ).run(args.state, args.now.toISOString(), args.by, args.reason, args.id);

  return scrapBuyerById(db, args.id)!;
}

/**
 * Yes.
 *
 * Creates no account, no key and no listing - see the header. The row's new
 * state is the whole of what changed, and it is what `buyersBuying` reads.
 */
export const approveScrapBuyer = (
  db: DB,
  args: { id: string; by: string; now?: Date },
): ScrapBuyer =>
  decide(db, { id: args.id, by: args.by, state: 'approved', reason: null, now: args.now ?? new Date() });

/** No, with the sentence the business is owed. */
export const rejectScrapBuyer = (
  db: DB,
  args: { id: string; by: string; reason: string; now?: Date },
): ScrapBuyer =>
  decide(db, {
    id: args.id, by: args.by, state: 'rejected', reason: (args.reason ?? '').trim() || null,
    now: args.now ?? new Date(),
  });

/**
 * Who takes this material, for a desk looking at a pile of it.
 *
 * APPROVED ONLY. A pending application is a business nobody has rung yet,
 * and listing one here would put a stranger's phone number in front of a
 * crew about to load a boat.
 *
 * NOT SORTED BY PRICE. The obvious ordering would be best price first, and
 * it would be a lie: some of these numbers are months old and some are
 * missing, so ranking by them ranks by how recently somebody was asked. They
 * come back in the order they were approved, and the page says the date
 * beside every figure.
 */
export function buyersBuying(db: DB, kind: DebrisKind): ScrapBuyer[] {
  return rows<BuyerRow>(
    db.prepare(
      `SELECT a.* FROM scrap_buyer_applications a
         JOIN scrap_buyer_quotes q ON q.buyer_id = a.id
        WHERE a.state = 'approved' AND q.kind = ?
        ORDER BY a.decided_at, a.id`,
    ).all(kind),
  ).map((r) => toBuyer(db, r));
}

/**
 * The same question for a whole case, which has more than one kind in it.
 *
 * ONE ENTRY A KIND, AND KINDS WITH NOBODY ARE KEPT. The desk has to be able
 * to say "rope: nobody yet" - dropping the empty ones would make an absence
 * look like a kind that was never there, and the officer would go on
 * wondering whether anybody takes rope at all.
 *
 * Six queries at the very most, because `DebrisKind` has six members. Not
 * worth a single clever query that returns rows the caller has to regroup.
 */
export function buyersForKinds(
  db: DB,
  kinds: readonly DebrisKind[],
): { kind: DebrisKind; who: ScrapBuyer[] }[] {
  const seen = new Set<DebrisKind>();
  const out: { kind: DebrisKind; who: ScrapBuyer[] }[] = [];
  for (const kind of kinds) {
    if (seen.has(kind)) continue;
    seen.add(kind);
    out.push({ kind, who: buyersBuying(db, kind) });
  }
  return out;
}
