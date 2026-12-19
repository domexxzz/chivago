/**
 * Putting an unclaimed business page up, and handing it over when its owner asks.
 *
 * THE ORDER MATTERS AND IT IS NOT THE OBVIOUS ONE. A page goes up first and is
 * claimed later. That sounds backwards until you count: asking a few hundred
 * owners to fill in a form takes a sales team and a year, while a page already
 * standing there turns the owner into the one making the request. Every
 * directory that filled up fast worked this way round.
 *
 * WHAT MAKES IT SAFE IS THE STATE IT STARTS IN. `unclaimed` says on the page,
 * in the reader's language, that the owner has not confirmed it and we are not
 * vouching for it. That is the honest position and the hook at once: the owner
 * is the only person who can change it.
 *
 * CLAIMING IS NOT PROOF OF OWNERSHIP, and this file does not pretend it is.
 * `askToClaim` records a request; a human settles it. Anyone who builds an
 * automatic approval on top of this has undone the only thing the page
 * promises - see `settleClaim`, which refuses to be called without a decider.
 */

import {
  REMOVAL_PROMISE_HOURS,
  AREAS,
  checkSource,
  claimedLabel,
  factsOnly,
  hasTheFacts,
  inArea,
  isPublishable,
  unclaimedRefusal,
  refusedFields,
  webLink,
  type ListingClaimState,
  type ListingFacts,
  type UnclaimedRefusal,
  type ListingSource,
} from '@chivago/core';

import { rows, type DB } from './db.ts';

export class ListingRefused extends Error {
  readonly refusal: UnclaimedRefusal;

  constructor(refusal: UnclaimedRefusal) {
    super(refusal.message.en);
    this.name = 'ListingRefused';
    this.refusal = refusal;
  }
}

export interface ListingRow {
  id: string;
  area_key: string;
  name: string;
  name_th: string | null;
  category: string;
  lat: number;
  lng: number;
  address_line: string | null;
  phone: string | null;
  opening_hours: string | null;
  website: string | null;
  source_kind: string;
  source_licence: string;
  source_attribution: string;
  source_ref: string | null;
  claim_state: ListingClaimState;
  claimed_shop_id: string | null;
  claimant_contact: string | null;
  removed_at: string | null;
  created_at: string;
}

const SELECT = `SELECT id, area_key, name, name_th, category, lat, lng, address_line, phone,
  opening_hours, website, source_kind, source_licence, source_attribution, source_ref,
  claim_state, claimed_shop_id, claimant_contact, removed_at, created_at FROM unclaimed_listings`;

export interface PutUpInput {
  areaKey: string;
  facts: ListingFacts & Record<string, unknown>;
  source: ListingSource;
  /** The sentence somebody is willing to defend about why we may hold this. */
  lawfulBasis: string;
}

export interface PutUpResult {
  id: string;
  /** Fields the source offered and this service dropped. */
  refused: string[];
  /** True when the row already existed and was left exactly as it was. */
  alreadyThere: boolean;
}

/**
 * Put a page up, or leave the one that is there alone.
 *
 * REMOVED ROWS ARE NOT RESURRECTED. The same map will still carry the shop
 * next month, so a seeding run that happily re-created a page somebody asked
 * us to take down would make the removal a formality. A removed row is found
 * by `(source_kind, source_ref)` and skipped.
 */
export function putUpListing(
  db: DB,
  input: PutUpInput,
  now: string = new Date().toISOString(),
  id: string = crypto.randomUUID(),
): PutUpResult {
  const refusal = checkSource(input.source, input.lawfulBasis);
  if (refusal) throw new ListingRefused(refusal);

  const dropped = refusedFields(input.facts);
  const facts = factsOnly(input.facts);
  if (!hasTheFacts(facts)) throw new ListingRefused(unclaimedRefusal('FACTS_INCOMPLETE'));
  const area = AREAS.find((one) => one.key === input.areaKey);
  if (!area || !inArea(area, facts)) throw new ListingRefused(unclaimedRefusal('OUTSIDE_THE_AREA'));

  if (input.source.ref !== null) {
    const seen = db.prepare(
      'SELECT id FROM unclaimed_listings WHERE source_kind = ? AND source_ref = ?',
    ).get(input.source.kind, input.source.ref) as { id: string } | undefined;
    if (seen) return { id: seen.id, refused: dropped, alreadyThere: true };
  }

  db.prepare(
    `INSERT INTO unclaimed_listings
       (id, area_key, name, name_th, category, lat, lng, address_line, phone, opening_hours,
        website, source_kind, source_licence, source_attribution, source_ref, source_read_on,
        lawful_basis, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    id, input.areaKey, facts.name, facts.nameTh ?? null, facts.category, facts.lat, facts.lng,
    facts.addressLine ?? null, facts.phone ?? null, facts.openingHours ?? null,
    webLink(facts.website), input.source.kind, input.source.licence, input.source.attribution,
    input.source.ref, input.source.readOn, input.lawfulBasis.trim(), now,
  );
  return { id, refused: dropped, alreadyThere: false };
}

export type PublicListing = Omit<ListingRow, 'claimant_contact'> & { state: ReturnType<typeof claimedLabel> };

/**
 * What a traveller may see, with its state beside it. Removed pages never appear,
 * and neither does how to reach whoever is claiming one: they told us, not everybody.
 */
export function listingsInArea(db: DB, areaKey: string): PublicListing[] {
  return rows<ListingRow>(
    db.prepare(`${SELECT} WHERE area_key = ? AND claim_state <> 'removed' ORDER BY name`).all(areaKey),
  ).map(({ claimant_contact: _private, ...row }) => ({ ...row, state: claimedLabel(row.claim_state) }));
}

/** Every attribution that has to appear wherever this area's listings are shown. */
export function attributionsInArea(db: DB, areaKey: string): string[] {
  const seen = rows<{ source_attribution: string }>(
    db.prepare(
      `SELECT DISTINCT source_attribution FROM unclaimed_listings
        WHERE area_key = ? AND claim_state <> 'removed' AND trim(source_attribution) <> ''`,
    ).all(areaKey),
  );
  return seen.map((row) => row.source_attribution).sort();
}

export interface ClaimInput {
  /** How to reach whoever says this is theirs. Required: a claim nobody can answer is noise. */
  contact: string;
  note?: string | null;
}

/**
 * Somebody says a page is theirs.
 *
 * This writes a REQUEST. It does not grant anything, and it does not change
 * what the page says about itself beyond "someone has said this is theirs".
 */
export function askToClaim(
  db: DB,
  listingId: string,
  input: ClaimInput,
  now: string = new Date().toISOString(),
): { state: ListingClaimState } {
  const row = db.prepare('SELECT claim_state FROM unclaimed_listings WHERE id = ?')
    .get(listingId) as { claim_state: ListingClaimState } | undefined;
  if (!row) throw new ListingRefused(unclaimedRefusal('LISTING_NOT_FOUND'));
  if (row.claim_state === 'removed') throw new ListingRefused(unclaimedRefusal('ALREADY_REMOVED'));
  if (row.claim_state === 'claimed') throw new ListingRefused(unclaimedRefusal('ALREADY_CLAIMED'));
  // A second request must not write over the first one's contact before anybody answers it.
  if (row.claim_state === 'claim_pending') throw new ListingRefused(unclaimedRefusal('CLAIM_ALREADY_WAITING'));
  if (input.contact.trim() === '') {
    throw new ListingRefused(unclaimedRefusal('CLAIMANT_IS_NOT_REACHABLE'));
  }

  db.prepare(
    `UPDATE unclaimed_listings
        SET claim_state = 'claim_pending', claimant_contact = ?, claimant_note = ?,
            claim_asked_at = ?
      WHERE id = ?`,
  ).run(input.contact.trim(), input.note?.trim() || null, now, listingId);
  return { state: 'claim_pending' };
}

/**
 * A person decides a claim. A person, named, every time.
 *
 * `decidedBy` has no default. An automatic approval would turn "the owner
 * confirmed this" into "somebody typed a phone number", which is the one
 * sentence on the page that has a deposit riding on it.
 */
export function settleClaim(
  db: DB,
  listingId: string,
  decidedBy: string,
  outcome: { granted: true; shopId: string | null } | { granted: false; reason: string },
  now: string = new Date().toISOString(),
): { state: ListingClaimState } {
  if (decidedBy.trim() === '') throw new ListingRefused(unclaimedRefusal('DECIDER_NOT_NAMED'));
  const row = db.prepare('SELECT claim_state FROM unclaimed_listings WHERE id = ?')
    .get(listingId) as { claim_state: ListingClaimState } | undefined;
  if (!row) throw new ListingRefused(unclaimedRefusal('LISTING_NOT_FOUND'));
  if (row.claim_state === 'removed') throw new ListingRefused(unclaimedRefusal('ALREADY_REMOVED'));
  // Only a waiting claim can be decided: no page becomes "confirmed by the owner" with no owner asking.
  if (row.claim_state !== 'claim_pending') throw new ListingRefused(unclaimedRefusal('NO_CLAIM_WAITING'));

  const state: ListingClaimState = outcome.granted ? 'claimed' : 'unclaimed';
  db.prepare(
    `UPDATE unclaimed_listings
        SET claim_state = ?, claimed_shop_id = ?, claim_settled_at = ?,
            claimant_contact = CASE WHEN ? = 'claimed' THEN claimant_contact END,
            claimant_note = coalesce(claimant_note || ' | ', '') || ?
      WHERE id = ?`,
  ).run(
    state,
    outcome.granted ? outcome.shopId : null,
    now,
    state,
    outcome.granted ? `granted by ${decidedBy.trim()}` : `refused by ${decidedBy.trim()}: ${outcome.reason}`,
    listingId,
  );
  return { state };
}

/**
 * The owner asks for the page to go, and it goes.
 *
 * No approval step and no reason required from them: a right that needs
 * permission is not a right. The row stays so the next seeding run knows not
 * to put it back, but only as a name and a source id: the phone, the address
 * and whoever claimed it are the personal data the owner is asking us to drop.
 *
 * IT DOES NOT CHECK WHO IS ASKING. A route on top of this has to.
 */
export function requestRemoval(
  db: DB,
  listingId: string,
  reason: string,
  now: string = new Date().toISOString(),
): { state: ListingClaimState; promisedWithinHours: number } {
  const row = db.prepare('SELECT claim_state FROM unclaimed_listings WHERE id = ?')
    .get(listingId) as { claim_state: ListingClaimState } | undefined;
  if (!row) throw new ListingRefused(unclaimedRefusal('LISTING_NOT_FOUND'));
  if (row.claim_state === 'removed') {
    return { state: 'removed', promisedWithinHours: REMOVAL_PROMISE_HOURS };
  }
  db.prepare(
    `UPDATE unclaimed_listings
        SET claim_state = 'removed', removed_at = ?, removal_reason = ?,
            phone = NULL, website = NULL, address_line = NULL, opening_hours = NULL,
            claimant_contact = NULL, claimant_note = NULL
      WHERE id = ?`,
  ).run(now, reason.trim() || 'asked by the owner', listingId);
  return { state: 'removed', promisedWithinHours: REMOVAL_PROMISE_HOURS };
}

/**
 * One listing, for the page an owner opens.
 *
 * Returns a removed row too, so the page can say it is gone rather than
 * answering 404 to the owner who just asked for it to be taken down.
 */
export function claimListing(db: DB, id: string): (ListingRow & {
  source_licence: string;
}) | null {
  const row = db.prepare(
    `SELECT id, area_key, name, name_th, category, lat, lng, address_line, phone,
            opening_hours, website, source_kind, source_licence, source_attribution,
            source_ref, claim_state, claimed_shop_id, claimant_contact, removed_at, created_at
       FROM unclaimed_listings WHERE id = ?`,
  ).get(id) as (ListingRow & { source_licence: string }) | undefined;
  return row ?? null;
}

/** Claims waiting on a person. */
export function claimsAwaitingDecision(db: DB, limit = 100): ListingRow[] {
  return rows<ListingRow>(
    db.prepare(
      `${SELECT} WHERE claim_state = 'claim_pending' ORDER BY claim_asked_at ASC LIMIT ?`,
    ).all(limit),
  );
}

export interface AreaListingCount {
  areaKey: string;
  total: number;
  unclaimed: number;
  claimPending: number;
  claimed: number;
  removed: number;
  /** Of the pages still up, the share an owner has confirmed. Null before there are any. */
  claimedSharePct: number | null;
}

/**
 * The one number this whole idea lives or dies by.
 *
 * Not how many pages are up - anybody can put pages up. The share of them an
 * owner has come back and claimed is what says whether a page was worth
 * having, and it is the figure to report rather than the total.
 */
export function areaListingCount(db: DB, areaKey: string): AreaListingCount {
  const all = rows<{ claim_state: ListingClaimState }>(
    db.prepare('SELECT claim_state FROM unclaimed_listings WHERE area_key = ?').all(areaKey),
  );
  const count = (state: ListingClaimState) => all.filter((row) => row.claim_state === state).length;
  const up = all.filter((row) => isPublishable(row.claim_state)).length;
  const claimed = count('claimed');
  return {
    areaKey,
    total: all.length,
    unclaimed: count('unclaimed'),
    claimPending: count('claim_pending'),
    claimed,
    removed: count('removed'),
    claimedSharePct: up === 0 ? null : Number(((claimed / up) * 100).toFixed(1)),
  };
}
