/**
 * What an operator says about a listing beyond its title and price: one
 * photograph, how long it takes, when it leaves, what comes with it and how
 * many it takes. UX review item 4: a boat trip was a compass icon on grey.
 *
 * Every fact is the operator's own or absent; nothing is filled in for them.
 * Each is checked here, with a sentence, against the limits in
 * `@chivago/core`'s listing-facts.ts, which the console form shares. A
 * photograph is judged by its bytes, never its name. A replaced or removed
 * one leaves through `media_deletions` (the triggers in migrations.ts), and
 * nobody edits a listing that is not theirs.
 */

import { randomUUID } from 'node:crypto';
import {
  MAX_DURATION_MINUTES, MAX_GROUP_SIZE, MAX_INCLUDES_LENGTH, MIN_DURATION_MINUTES, isDepartureTime,
} from '@chivago/core';
import { row, type DB } from './db.ts';
import { blobStore, type BlobStore } from './blob-store.ts';
import { InvalidListing, listingPhotoUrl } from './inquiry-service.ts';
import { sniff } from './uploads.ts';

export interface ListingDetailsInput {
  durationMinutes: number | null;
  /** "08:00"; null or empty clears it. */
  departsAt: string | null;
  /** Both languages or neither; empty or blank clears it. */
  includesEn: string;
  includesTh: string;
  maxParty: number | null;
}

const NOT_YOURS = 'That is not your listing.';

const photoKey = (id: string, ext: string) => `listing-photos/${id.slice(0, 2)}/${id}.${ext}`;

/** Throws unless the listing exists and belongs to this operator. */
function assertOwned(db: DB, operatorId: string, listingId: string): void {
  const owner = row<{ operator_id: string }>(
    db.prepare('SELECT operator_id FROM listings WHERE id = ?').get(listingId),
  );
  // The same sentence for a listing that does not exist: an operator learns
  // nothing about anybody else's ids by guessing.
  if (owner?.operator_id !== operatorId) throw new InvalidListing(NOT_YOURS);
}

function checkedDuration(minutes: number | null): number | null {
  if (minutes === null) return null;
  if (!Number.isInteger(minutes) || minutes < MIN_DURATION_MINUTES || minutes > MAX_DURATION_MINUTES) {
    throw new InvalidListing('A duration is whole minutes, between 15 minutes and 24 hours.');
  }
  return minutes;
}

function checkedDeparture(at: string | null): string | null {
  const t = (at ?? '').trim();
  if (t === '') return null;
  if (!isDepartureTime(t)) throw new InvalidListing('A departure time is 24-hour time, like 08:00.');
  return t;
}

function checkedIncludes(enRaw: string, thRaw: string): { en: string; th: string } | null {
  const en = enRaw.trim();
  const th = thRaw.trim();
  if (en === '' && th === '') return null;
  if (en === '' || th === '') {
    throw new InvalidListing('Say what is included in both languages, or leave both empty.');
  }
  if (en.length > MAX_INCLUDES_LENGTH || th.length > MAX_INCLUDES_LENGTH) {
    throw new InvalidListing(`Say what is included in ${MAX_INCLUDES_LENGTH} characters or fewer.`);
  }
  return { en, th };
}

function checkedParty(n: number | null): number | null {
  if (n === null) return null;
  if (!Number.isInteger(n) || n < 1 || n > MAX_GROUP_SIZE) {
    throw new InvalidListing(`A group size is a whole number between 1 and ${MAX_GROUP_SIZE}.`);
  }
  return n;
}

/**
 * Replace every fact on a listing with what the operator says now. Each is
 * checked before anything is written, so a refused write leaves nothing.
 */
export function setListingDetails(
  db: DB, operatorId: string, listingId: string, input: ListingDetailsInput,
): void {
  assertOwned(db, operatorId, listingId);
  const duration = checkedDuration(input.durationMinutes);
  const departs = checkedDeparture(input.departsAt);
  const includes = checkedIncludes(input.includesEn, input.includesTh);
  const party = checkedParty(input.maxParty);
  db.prepare(
    `UPDATE listings
        SET duration_minutes = ?, departs_at = ?, includes_en = ?, includes_th = ?, max_party = ?
      WHERE id = ? AND operator_id = ?`,
  ).run(duration, departs, includes?.en ?? null, includes?.th ?? null, party, listingId, operatorId);
}

/**
 * Put up the listing's one photograph, replacing any before it. Returns the
 * public address it is served at.
 *
 * The bytes land first and only a stored photograph is recorded; if the
 * record fails, the bytes go again rather than sit unreferenced.
 */
export async function setListingPhoto(
  db: DB, operatorId: string, listingId: string, bytes: Buffer, store: BlobStore = blobStore(),
): Promise<string> {
  assertOwned(db, operatorId, listingId);
  const { ext } = sniff(bytes);
  const id = randomUUID();
  const key = photoKey(id, ext);
  await store.put(key, bytes);
  try {
    const { changes } = db.prepare('UPDATE listings SET photo_key = ? WHERE id = ? AND operator_id = ?')
      .run(key, listingId, operatorId);
    // The listing went while the bytes were travelling.
    if (Number(changes) === 0) throw new InvalidListing(NOT_YOURS);
  } catch (error) {
    await store.delete(key).catch(() => undefined);
    throw error;
  }
  return listingPhotoUrl(key);
}

/** Take the photograph down. Its bytes are queued for deletion by trigger. */
export function removeListingPhoto(db: DB, operatorId: string, listingId: string): void {
  assertOwned(db, operatorId, listingId);
  db.prepare('UPDATE listings SET photo_key = NULL WHERE id = ? AND operator_id = ?')
    .run(listingId, operatorId);
}

/**
 * The bytes behind a `/listing-media/<file>` address, or null. Only a file
 * some listing holds now is served: a replaced photograph's address answers
 * nothing even before its bytes are drained.
 */
export async function readListingPhoto(
  db: DB, filename: string, store: BlobStore = blobStore(),
): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const match = /^([0-9a-f-]{36})\.(jpg|png|webp)$/.exec(filename);
  if (!match) return null;
  const key = photoKey(match[1]!, match[2]!);
  if (!row(db.prepare('SELECT 1 FROM listings WHERE photo_key = ?').get(key))) return null;
  const bytes = await store.get(key);
  if (!bytes) return null;
  return { bytes, mime: match[2] === 'jpg' ? 'image/jpeg' : `image/${match[2]}` };
}
