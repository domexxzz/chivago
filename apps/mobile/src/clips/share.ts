/** Handing somebody the address of a clip. */

import { Platform, Share } from 'react-native';

import type { CommunityPost } from '../api/client.ts';
import { clipLink } from './link.ts';

export type Shared = 'sent' | 'copied' | 'cancelled' | 'not-possible';

/**
 * A clip that exists only in this browser's memory has no address to give.
 * Guest mode keeps its own posts that way, and a link to one would open on
 * nothing for whoever received it.
 */
export const hasAddress = (clip: CommunityPost): boolean => !/^(blob:|file:|data:)/.test(clip.media?.url ?? '');

export async function copyWords(words: string): Promise<Shared> {
  try {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return 'not-possible';
    await navigator.clipboard.writeText(words);
    return 'copied';
  } catch {
    return 'not-possible';
  }
}

export const copyClipLink = async (clip: CommunityPost): Promise<Shared> =>
  (hasAddress(clip) ? copyWords(clipLink(clip.id)) : 'not-possible');

/** Facebook's own page for posting a link, which opens its app on a phone that has it. */
export const facebookLink = (id: string): string =>
  `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(clipLink(id))}`;

/** The phone's own share sheet where there is one, and the clipboard where there is not. */
export async function shareClip(clip: CommunityPost): Promise<Shared> {
  if (!hasAddress(clip)) return 'not-possible';
  const url = clipLink(clip.id);
  const words = clip.body ? `${clip.author.displayName}: ${clip.body.slice(0, 120)}` : clip.author.displayName;
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && !navigator.share) return copyClipLink(clip);
  try {
    const result = await Share.share(Platform.OS === 'android' ? { message: `${words}\n${url}` } : { message: words, url });
    return result.action === Share.dismissedAction ? 'cancelled' : 'sent';
  } catch (err) {
    return (err as Error)?.name === 'AbortError' ? 'cancelled' : copyClipLink(clip);
  }
}
