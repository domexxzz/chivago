/**
 * The photographs of a proof that is waiting for signal.
 *
 * A camera result lives in a cache on a phone, and as a `blob:` address in a
 * browser that ends with the page. Either can be gone by the time there is
 * signal, so what is queued is a copy the app owns: a file on a phone, a record
 * of its own in IndexedDB on the web. The queue itself holds only the address.
 */

import { offlineStorage } from '../offline/storage.ts';

const KEPT = 'chivago.outboxPhoto.';
const isNative = (): boolean => typeof navigator !== 'undefined' && navigator.product === 'ReactNative';

const dataUrl = (blob: Blob): Promise<string> => blob.arrayBuffer().then((buffer) => {
  const bytes = new Uint8Array(buffer);
  let text = '';
  // In pieces: spreading a whole photograph into one call overflows the stack.
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type || 'image/jpeg'};base64,${btoa(text)}`;
});

async function copyOf(uri: string, requestId: string, index: number): Promise<string> {
  if (isNative()) return (await import('./outbox-photo-native.ts')).persistOutboxPhoto(uri, requestId, index);
  const key = `${KEPT}${requestId}.${index}`;
  await (await offlineStorage()).set(key, await dataUrl(await fetch(uri).then((res) => res.blob())));
  return key;
}

/**
 * Keep a copy of each photo, and point at the copy.
 *
 * One that cannot be copied keeps its first address. It can still be sent for
 * as long as the page or the cache lasts, which is better than losing the rest.
 */
export async function persistEvidencePhotos<T extends { uri: string }>(photos: T[], requestId: string): Promise<T[]> {
  return Promise.all(photos.map(async (photo, index) => {
    try {
      return { ...photo, uri: await copyOf(photo.uri, requestId, index) };
    } catch (err) {
      console.warn('[chivago] outbox: a photo could not be kept for later', err);
      return photo;
    }
  }));
}

/** The kept copy behind an address, or null when the address is not one of ours. */
export async function keptPhoto(uri: string): Promise<Blob | null> {
  if (!uri.startsWith(KEPT)) return null;
  const record = await (await offlineStorage()).get(uri);
  const parts = /^data:([^;,]+);base64,(.*)$/s.exec(record ?? '');
  if (!parts) throw new Error('the kept photo is gone');
  return new Blob([Uint8Array.from(atob(parts[2]!), (c) => c.charCodeAt(0))], { type: parts[1] });
}

export async function deletePersistedEvidencePhotos(photos: { uri: string }[]): Promise<void> {
  if (isNative()) {
    const { deleteOutboxPhoto } = await import('./outbox-photo-native.ts');
    await Promise.all(photos.map((photo) => deleteOutboxPhoto(photo.uri)));
    return;
  }
  const kept = photos.filter((photo) => photo.uri.startsWith(KEPT));
  if (kept.length === 0) return;
  const storage = await offlineStorage();
  await Promise.all(kept.map((photo) => storage.delete(photo.uri)));
}
