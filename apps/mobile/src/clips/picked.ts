/** A file somebody chose, and whether it can be posted as it stands. */

import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

import type { PickedMedia } from '../api/client.ts';
import { MAX_CLIP_S, MAX_UPLOAD_BYTES } from './trim.ts';

export interface Picked extends PickedMedia {
  kind: 'video' | 'image';
  /** Seconds, or null when the phone did not say. */
  duration: number | null;
  /** Bytes, or null when the phone did not say. */
  size: number | null;
  /** What it was filmed to: a song of ours by its key, whose maker is named beside the clip, or a clip sound (`clip:<id>`). */
  sound?: string | null;
}

/** The browser reports a video's length in seconds and a phone reports it in thousandths. */
const PER_SECOND = Platform.OS === 'web' ? 1 : 1000;

export function pickedFrom(asset: ImagePicker.ImagePickerAsset, perSecond = PER_SECOND): Picked {
  const file = (asset as { file?: Blob }).file;
  const type = asset.mimeType || file?.type || (asset.type === 'video' ? 'video/mp4' : 'image/jpeg');
  const kind = asset.type === 'video' || type.startsWith('video/') ? 'video' : 'image';
  return {
    uri: asset.uri,
    name: asset.fileName ?? (kind === 'video' ? 'clip.mp4' : 'photo.jpg'),
    type,
    file,
    kind,
    duration: asset.duration && Number.isFinite(asset.duration) ? asset.duration / perSecond : null,
    size: asset.fileSize ?? file?.size ?? null,
  };
}

/**
 * Why a file cannot be sent untouched. Only asked when it cannot be cut here:
 * where it can, a long clip is shortened and a large one is made small.
 */
export function tooMuch({ duration, size }: Pick<Picked, 'duration' | 'size'>): 'long' | 'large' | null {
  // Half a second of grace: a phone's own one-minute limit stops at 60.2.
  if (duration !== null && duration > MAX_CLIP_S + 0.5) return 'long';
  if (size !== null && size > MAX_UPLOAD_BYTES) return 'large';
  return null;
}

/** A finger on the glass. A laptop's `capture` only opens the same file window twice. */
export const canFilmHere = (): boolean => Platform.OS !== 'web'
  || (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true);

export type PickResult = { picked: Picked } | { refused: 'permission' | 'failed' } | null;

/** Null when they changed their mind. */
export async function pick(from: 'camera' | 'library', want: 'video' | 'image' | 'either'): Promise<PickResult> {
  const mediaTypes: ImagePicker.MediaType[] = want === 'either' ? ['videos', 'images'] : want === 'video' ? ['videos'] : ['images'];
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes, quality: 0.85, videoMaxDuration: MAX_CLIP_S,
    // A phone app cuts in the phone's own editor; a browser cuts on the next page.
    allowsEditing: Platform.OS !== 'web' && want === 'video',
  };
  try {
    const asked = from === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!asked.granted) return { refused: 'permission' };
    const result = from === 'camera'
      ? await ImagePicker.launchCameraAsync({ ...options, cameraType: ImagePicker.CameraType.back })
      : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result?.canceled ? null : result?.assets?.[0];
    return asset ? { picked: pickedFrom(asset) } : null;
  } catch (err) {
    console.warn('[chivago] clip: the picker did not open', err);
    return { refused: 'failed' };
  }
}
