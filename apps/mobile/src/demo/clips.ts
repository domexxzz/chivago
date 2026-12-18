/**
 * Clips, inside the presentation sandbox.
 *
 * A guest's feed is a copy of the live one held in memory. Everything here
 * reads and changes that copy and nothing else, so a visitor can post, save,
 * follow and delete on stage and leave no trace. Same rules as the server
 * (apps/api/src/community-clips.ts), because a sandbox that behaves
 * differently demonstrates a different product.
 */

import { isSoundKey } from '@chivago/core';

type Json = Record<string, unknown>;
interface Person { id: string; displayName: string; accountType: 'traveller' | 'operator'; profilePhotoUrl: string | null }
type Post = Json & { id: string; createdAt: string; author: Person };

export const DEMO_AUTHOR: Person = {
  id: 'demo-user', displayName: 'Demo Traveller', accountType: 'traveller', profilePhotoUrl: null,
};

const posts = (held: Json[]): Post[] => held as Post[];
const newestFirst = (a: Post, b: Post): number => (a.createdAt === b.createdAt
  ? (a.id < b.id ? 1 : -1)
  : (a.createdAt < b.createdAt ? 1 : -1));
const cursor = (post: Post): string => `${post.createdAt}_${post.id}`;

/** An address for a file the visitor picked: in memory on the web, on the phone otherwise. */
export function localAddress(part: unknown): string | null {
  if (part instanceof Blob) return typeof URL.createObjectURL === 'function' ? URL.createObjectURL(part) : null;
  if (part && typeof part === 'object' && 'uri' in part) return String((part as { uri: unknown }).uri);
  return null;
}

export function demoNewPost(body: Json, at: string, id: string, place: Json | null): Json {
  const file = body.file;
  const mime = file instanceof Blob ? file.type : String((file as { type?: unknown } | undefined)?.type ?? '');
  const url = localAddress(file);
  return {
    id, body: String(body.body ?? ''), createdAt: at, updatedAt: at, author: DEMO_AUTHOR,
    media: url ? { kind: mime.startsWith('video/') ? 'video' : 'image', url, cover: localAddress(body.cover) } : null,
    // A clip sound a phone in demo mode filmed to is kept, but none is offered: demo clips are files on this phone.
    place, sound: isSoundKey(body.sound) ? body.sound : null, originalSound: null, music: null, likeCount: 0, commentCount: 0, shareCount: 0,
    likedByMe: false, savedByMe: false, followingAuthor: false, mine: true, comments: [],
  };
}

export function demoClips(held: Json[], query: URLSearchParams): { clips: Json[]; next: string | null } {
  const author = query.get('author');
  const tab = query.get('tab');
  const before = query.get('before');
  const take = Number(query.get('limit')) || 8;
  const found = posts(held)
    .filter((p) => p.media)
    .filter((p) => (author ? p.author.id === author
      : tab === 'mine' ? p.mine
        : tab === 'saved' ? p.savedByMe
          : tab === 'following' ? p.followingAuthor : true))
    .sort(newestFirst)
    .filter((p) => !before || cursor(p) < before);
  const clips = found.slice(0, take);
  return { clips, next: found.length > take ? cursor(clips[clips.length - 1]!) : null };
}

export function demoAuthor(held: Json[], id: string): Json | null {
  const theirs = posts(held).filter((p) => p.author.id === id);
  const author = id === DEMO_AUTHOR.id ? DEMO_AUTHOR : theirs[0]?.author;
  if (!author) return null;
  const following = theirs.some((p) => p.followingAuthor);
  return {
    author,
    clipCount: theirs.filter((p) => p.media).length,
    // Only the follow made in this session is known here, so only it is counted.
    followerCount: following ? 1 : 0,
    followingCount: id === DEMO_AUTHOR.id
      ? new Set(posts(held).filter((p) => p.followingAuthor).map((p) => p.author.id)).size : 0,
    following,
    mine: id === DEMO_AUTHOR.id,
  };
}

/** Follow or stop following, on every post of theirs at once. Null for somebody who is not there. */
export function demoFollow(held: Json[], id: string): { following: boolean; followerCount: number } | null {
  const theirs = posts(held).filter((p) => p.author.id === id && !p.mine);
  if (theirs.length === 0) return null;
  const following = !theirs[0]!.followingAuthor;
  for (const p of theirs) p.followingAuthor = following;
  return { following, followerCount: following ? 1 : 0 };
}
