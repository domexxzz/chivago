/**
 * A photograph as the bytes a request carries.
 *
 * WHY IT IS ITS OWN STEP. A photo in this app is an ADDRESS: a `blob:` on the
 * web, a file path on a phone, or a copy kept for later. None of them means
 * anything to anybody else, and sending the address by itself is how every
 * quest proof reached its reviewer with no photo attached.
 */

import { Platform } from 'react-native';

import { keptPhoto } from '../state/outbox-photo.ts';

/** The server's own limit for one photograph: MAX_BYTES in apps/api/src/uploads.ts. */
export const UPLOAD_MAX_BYTES = 8 * 1024 * 1024;
/** The kinds that server takes. An iPhone's HEIC is not among them. */
const TAKEN = new Set(['image/jpeg', 'image/png', 'image/webp']);

const redrawn = async (photo: Blob): Promise<Blob | null> =>
  (await import('../clips/prepare.ts')).shrinkPhoto(photo);

/**
 * The photo as it is, or a smaller JPEG of it when the server would refuse it.
 *
 * Untouched whenever it can be: redrawing drops the camera's own record of
 * when and where, and the reviewer's checks read that.
 */
export async function fitForUpload(photo: Blob, shrink: (photo: Blob) => Promise<Blob | null> = redrawn): Promise<Blob> {
  if (photo.size <= UPLOAD_MAX_BYTES && TAKEN.has(photo.type)) return photo;
  return (await shrink(photo)) ?? photo;
}

/** Add one photo to a form. Throws when the photo is no longer there to read. */
export async function appendPhoto(
  form: FormData, photo: { uri: string }, name: string,
): Promise<void> {
  if (Platform.OS !== 'web') {
    form.append('photo', (await import('./photo-part-native.ts')).phonePhoto(photo.uri));
    return;
  }
  const kept = await keptPhoto(photo.uri);
  const blob: Blob = kept ?? await (await fetch(photo.uri)).blob();
  form.append('photo', await fitForUpload(blob), name);
}
