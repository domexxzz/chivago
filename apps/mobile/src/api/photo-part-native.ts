import { File } from 'expo-file-system';

/**
 * A photo on this phone, in the one shape Expo's `fetch` will upload.
 *
 * Not React Native's `{ uri, name, type }`: Expo replaces the global fetch, and
 * its FormData refuses a part that cannot hand over its own bytes.
 */
export function phonePhoto(uri: string): Blob {
  const file = new File(uri);
  if (!file.exists) throw new Error('the photo is no longer on this phone');
  return file as unknown as Blob;
}
