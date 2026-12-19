/**
 * The outbox uses the same durable adapter as Offline Lite: IndexedDB on Web
 * and SQLite on Android/iOS. Evidence photos remain in the platform file/blob
 * store; this record contains only their storage references.
 */

import { memoryStore, ownedBy, type OutboxItem, type OutboxStore } from './outbox.ts';
import { knownDeviceUser } from '../api/client.ts';
import { offlineStorage } from '../offline/storage.ts';

const KEY = 'chivago.proofOutbox';

function durableStore(): OutboxStore {
  return {
    read: async () => {
      try { const raw = await (await offlineStorage()).get(KEY); return raw ? (JSON.parse(raw) as OutboxItem[]) : []; } catch { return []; }
    },
    write: async (items) => { try { await (await offlineStorage()).set(KEY, JSON.stringify(items)); } catch { /* unavailable: memory fallback below remains safe */ } },
  };
}

let whole: OutboxStore | null = null;
const fallback = memoryStore();

export function deviceOutbox(): OutboxStore {
  return ownedBy(wholeOutbox(), knownDeviceUser);
}

/**
 * The outbox as one person sees it, whoever is signed in by the time it writes.
 *
 * For a flush, which reads, sends for a while, then writes back what is left.
 * If the phone changes hands in between, the writing must still be about the
 * same person's items, or one already sent is put back and sent again.
 */
export const outboxOf = (owner: string | null): OutboxStore => ownedBy(wholeOutbox(), () => owner);

function wholeOutbox(): OutboxStore {
  whole ??= typeof indexedDB !== 'undefined' || (typeof navigator !== 'undefined' && navigator.product === 'ReactNative') ? durableStore() : fallback;
  return whole;
}
