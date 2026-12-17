/**
 * Getting a clip into an Instagram or Facebook story from a web page.
 *
 * A page cannot open the story editor of either app. Instagram's own hand-off
 * (Meta's "Sharing to Stories") is for installed apps with a Facebook app id.
 * What a page can do is give the phone's share sheet a FILE: the sheet offers
 * Instagram and Facebook for it, and they ask where it goes. So there are two
 * rules here, and breaking either one makes the story quietly disappear:
 *
 * - The file goes ALONE. Words or a link beside it and the apps that answer
 *   are the ones that take a message.
 * - The file is ready BEFORE the press. Safari opens the sheet only from
 *   inside the press itself, and fetching a clip takes longer than that. So
 *   the share sheet here makes the story as it opens and the button waits.
 *   Straight after posting there is nothing to wait for: the file is in hand.
 *
 * WHOSE IT IS DECIDES WHAT IS SENT. Your own clip goes as the clip. Somebody
 * else's goes as a card: its cover, their name, where it is and where to watch
 * it. Handing their video over as a file would put it on another account with
 * nothing on it to say who filmed it.
 */

import { Platform } from 'react-native';

import { mediaUri, type CommunityPost } from '../api/client.ts';
import { drawCard } from './story-card.ts';

export interface Story {
  file: File;
  what: 'clip' | 'photo' | 'card';
}

/** A Spark that has gone up a moment ago, and its file when this app made it. */
export interface JustPosted {
  id: string;
  file: Blob | null;
}

/** What both apps read, and the ending each is known by. A browser's own WebM recording is not here. */
const ENDING: Record<string, string> = { 'video/mp4': 'mp4', 'image/jpeg': 'jpg', 'image/png': 'png' };

const named = (blob: Blob, type: string): File => new File([blob], `chivargo-clip.${ENDING[type]}`, { type });

async function fetched(path: string, signal: AbortSignal): Promise<Blob> {
  const answer = await fetch(mediaUri(path), { signal });
  if (!answer.ok) throw new Error(`the clip could not be read (${answer.status})`);
  return answer.blob();
}

/** `inHand` is the clip's own file, when it has just been posted from here. */
export async function makeStory(clip: CommunityPost, signal: AbortSignal, card = drawCard, inHand: Blob | null = null): Promise<Story> {
  if (clip.mine && clip.media) {
    const blob = inHand ?? await fetched(clip.media.url, signal);
    const type = blob.type.split(';')[0]!.trim();
    if (ENDING[type]) return { file: named(blob, type), what: clip.media.kind === 'video' ? 'clip' : 'photo' };
  }
  return { file: named(await card(clip, signal), 'image/jpeg'), what: 'card' };
}

/**
 * The phone's sheet, or saving the file to add by hand. A computer's share
 * window has neither app in it, and the browser inside LINE has no window at
 * all, so both of those save.
 */
export function storyWay(file: File): 'sheet' | 'save' {
  const byTouch = typeof matchMedia !== 'function' || matchMedia('(pointer: coarse)').matches;
  return byTouch && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] }) ? 'sheet' : 'save';
}

/** Stories are made in a browser. The installed app shares the link. */
export const canMakeStory = (): boolean => Platform.OS === 'web';

/** Whether a story can go straight into another app here, asked before there is one. */
export const canHandOver = (): boolean => canMakeStory() && storyWay(new File(['-'], 'clip.mp4', { type: 'video/mp4' })) === 'sheet';

/** Call it straight from the press, with nothing awaited before it. */
export async function shareStory(file: File): Promise<'sent' | 'cancelled' | 'failed'> {
  try {
    await navigator.share({ files: [file] });
    return 'sent';
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return 'cancelled';
    console.warn('[chivago] story: the share sheet did not open', err);
    return 'failed';
  }
}

const KEEP_ADDRESS_MS = 60_000;

export function saveStory(file: File): void {
  const address = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = address;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(address), KEEP_ADDRESS_MS);
}
