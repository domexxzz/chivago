import { randomUUID } from 'node:crypto';

import { inThree } from './chinese.ts';
import { row, rows, type DB } from './db.ts';
import { blobStore, type BlobStore } from './blob-store.ts';
import { cleanJpeg } from './jpeg-clean.ts';
import { mediaBytes, mediaKey } from './media-store.ts';
import { cleanMp4 } from './mp4-clean.ts';
import { cleanPng } from './png-clean.ts';
import { UnknownPlace } from './story-service.ts';
import type { Bilingual } from '@chivago/core';
import { musicConfig, type MusicTrack } from './community-music.ts';
import { soundToKeep } from './community-sounds.ts';

export const COMMUNITY_POST_MAX = 2_000;
export const COMMUNITY_COMMENT_MAX = 500;
export const COMMUNITY_MEDIA_MAX_BYTES = 25 * 1024 * 1024;
/** A cover is one frame drawn small. A megabyte is already generous. */
export const COMMUNITY_COVER_MAX_BYTES = 1024 * 1024;
/**
 * Posts with a file in them, one person, any 24 hours.
 *
 * Words are not counted. Each file may be 25 MB and the button to post one is
 * now on every screen, so without this one person with a script could fill the
 * object store in an afternoon. Twenty is more than anybody films in a day.
 */
export const COMMUNITY_MEDIA_PER_DAY = 20;

export type CommunityMediaKind = 'image' | 'video';

export class InvalidCommunityPost extends Error {}
/** The sound it was filmed to cannot go up with it: taken down, or never one that could. Its own code, so the app can say so. */
export class SoundUnavailable extends Error {}
export class CommunityPostNotFound extends Error {}
export class InvalidCommunityMedia extends Error {}
export class CommunityQuotaReached extends Error {
  constructor() {
    super(`That is ${COMMUNITY_MEDIA_PER_DAY} photos and clips in a day. You can post more tomorrow.`);
  }
}

export interface CommunityAuthor {
  id: string;
  displayName: string;
  accountType: 'traveller' | 'operator';
  profilePhotoUrl: string | null;
}

export interface CommunityComment {
  id: string;
  body: string;
  createdAt: string;
  author: CommunityAuthor;
}

export interface CommunityPost {
  id: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  author: CommunityAuthor;
  /** `cover` is the frame a clip shows before it plays. Null for a photo, and for a clip sent without one. */
  media: { kind: CommunityMediaKind; url: string; cover: string | null } | null;
  /** The place the author tagged. A label they chose, not proof that they were there. */
  place: { id: string; name: Bilingual } | null;
  /**
   * What it was filmed to: the key of a song of ours (`songs.ts` in core), whose maker has to be named beside
   * the clip, or `clip:<id>` for another clip's own sound (`clip-sounds.ts`). Null for its own sound, or none.
   */
  sound: string | null;
  /** The clip sound anybody may film to from here: its own, or the one it was filmed to. Null for a photo, a song of ours, or a sound taken down. */
  originalSound: { clipId: string; by: string; media: string } | null;
  /** The track of Epidemic Sound's it was filmed to (`es:<id>`), named, for anybody to film to in turn. */
  music: MusicTrack | null;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  likedByMe: boolean;
  savedByMe: boolean;
  followingAuthor: boolean;
  /** Written by the person asking, who may delete it and may not report it. */
  mine: boolean;
  comments: CommunityComment[];
}

interface PostRow {
  id: string; body: string; created_at: string; updated_at: string; media_mime: string | null;
  share_count: number; author_id: string; display_name: string; account_type: string | null;
  profile_photo_url: string | null; like_count: number; comment_count: number; liked_by_me: number;
  has_cover: number; place_id: string | null; place_en: string | null; place_th: string | null;
  sound_key: string | null; saved_by_me: number; following_author: number;
  origin_id: string | null; origin_name: string | null;
  music_id: string | null; music_title: string | null; music_artist: string | null; music_cover: string | null; music_seconds: number | null;
}

interface CommentRow {
  id: string; post_id: string; body: string; created_at: string; author_id: string;
  display_name: string; account_type: string | null; profile_photo_url: string | null;
}

const authorOf = (r: { author_id: string; display_name: string; account_type: string | null; profile_photo_url: string | null }): CommunityAuthor => ({
  id: r.author_id,
  displayName: r.display_name,
  accountType: r.account_type === 'operator' ? 'operator' : 'traveller',
  profilePhotoUrl: r.profile_photo_url,
});

/** A clip with its own sound offers it; one filmed to a clip sound offers that one, while it is up. */
function originalSoundOf(p: PostRow): CommunityPost['originalSound'] {
  if (!p.media_mime?.startsWith('video/')) return null;
  const offered = (clipId: string, by: string) => ({ clipId, by, media: `/community/media/${clipId}` });
  if (!p.sound_key) return offered(p.id, p.display_name);
  return p.origin_id ? offered(p.origin_id, p.origin_name ?? '') : null;
}

const musicOf = (p: PostRow): MusicTrack | null => (p.music_id && p.media_mime?.startsWith('video/')
  ? { id: p.music_id, title: p.music_title!, artist: p.music_artist!, cover: p.music_cover, seconds: Number(p.music_seconds) }
  : null);

const mediaKind = (mime: string): CommunityMediaKind => mime.startsWith('video/') ? 'video' : 'image';

export function communityMediaMime(bytes: Buffer): string {
  if (bytes.length > COMMUNITY_MEDIA_MAX_BYTES) throw new InvalidCommunityMedia('Media must be 25 MB or smaller.');
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp') return 'video/mp4';
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'video/webm';
  throw new InvalidCommunityMedia('Use a JPG, PNG, WebP, MP4, MOV or WebM file.');
}

/**
 * The same picture or clip, without where and when it was taken.
 *
 * `/community/media/:id` answers anybody who has the link, and a phone writes
 * its position into every photograph. Stories have always removed it; posts
 * did not, so a picture taken at home said where home is. A file that cannot
 * be read is refused, because the alternative is publishing it unchecked.
 *
 * WebP and WebM still pass through as they arrived: there is no cleaner for
 * either, and no phone camera writes them.
 */
export function withoutMetadata(bytes: Buffer, mime: string): Buffer {
  try {
    if (mime === 'image/jpeg') return Buffer.from(cleanJpeg(bytes));
    if (mime === 'image/png') return Buffer.from(cleanPng(bytes));
    if (mime === 'video/mp4') cleanMp4(bytes); // cleans in place
    return bytes;
  } catch (err) {
    console.error('[chivago] community: media refused, it could not be cleaned', mime, err);
    throw new InvalidCommunityMedia('This photo or video could not be read. Please try another file.');
  }
}

/** A clip's cover, or null for none. A JPEG only: the app draws it, so anything else did not come from the app. */
function cleanCover(bytes: Buffer | null | undefined): Buffer | null {
  if (!bytes || bytes.length === 0) return null;
  if (bytes.length > COMMUNITY_COVER_MAX_BYTES || communityMediaMime(bytes) !== 'image/jpeg') {
    throw new InvalidCommunityMedia('The cover has to be a JPG smaller than 1 MB.');
  }
  return withoutMetadata(bytes, 'image/jpeg');
}

const mediaPostedSince = (db: DB, authorId: string, since: Date): number =>
  row<{ n: number }>(db.prepare(
    'SELECT COUNT(*) AS n FROM community_posts WHERE author_id=? AND media_mime IS NOT NULL AND created_at>?',
  ).get(authorId, since.toISOString()))?.n ?? 0;

const clean = (value: string, max: number): string => value.trim().slice(0, max);

/**
 * Post, with the media in the object store rather than in the row.
 *
 * ASYNC BECAUSE THE STORE IS, and that is the whole reason this signature
 * changed. A post may carry 25 MB and travellers write posts, so this is the
 * fastest way the one Durable Object can reach its 10 GB ceiling - at the
 * worst case 410 posts stop every write on the island, the SOS alert
 * included. See the note on `community_posts` in migrations.ts.
 *
 * The object is written BEFORE the row, like stories and shop media. If the
 * insert then throws, the object belongs to nobody and is removed; the other
 * order would leave a row naming bytes that are not there, which reads to a
 * viewer as a post that lost its photograph.
 *
 * `media_bytes` is written as the SQL literal x'' rather than a bound empty
 * buffer, for the reason media-store.ts gives at length: a zero-length blob
 * with a null data pointer binds as NULL on some runtimes, and NULL here
 * would mean "this post never had media".
 */
export async function createCommunityPost(
  db: DB,
  authorId: string,
  input: { body: string; media?: Buffer | null; cover?: Buffer | null; placeId?: string | null; sound?: string | null },
  now = new Date(),
  store: BlobStore = blobStore(),
  musicOn = musicConfig() !== null,
): Promise<CommunityPost> {
  const body = clean(input.body, COMMUNITY_POST_MAX);
  const picked = input.media && input.media.length > 0 ? input.media : null;
  if (!body && !picked) throw new InvalidCommunityPost('Write something or attach a photo or video.');
  const mime = picked ? communityMediaMime(picked) : null;
  const media = picked && mime ? withoutMetadata(picked, mime) : null;
  const cover = mime?.startsWith('video/') ? cleanCover(input.cover) : null;
  const placeId = input.placeId?.trim() || null;
  if (placeId && !row(db.prepare('SELECT id FROM places WHERE id=? AND admin_hidden_at IS NULL').get(placeId))) {
    throw new UnknownPlace(placeId);
  }
  // Refused and not dropped: a clip that went up without the name could not be put right afterwards.
  const heard = soundToKeep(db, input.sound, musicOn);
  if ('refused' in heard) throw new SoundUnavailable(heard.refused);
  const sound = mime?.startsWith('video/') ? heard.key : null;
  const id = randomUUID();
  const at = now.toISOString();

  if (!media) {
    db.prepare(`INSERT INTO community_posts
      (id,author_id,body,media_mime,media_bytes,place_id,share_count,created_at,updated_at)
      VALUES (?,?,?,NULL,NULL,?,0,?,?)`).run(id, authorId, body, placeId, at, at);
    return communityPost(db, id, authorId)!;
  }

  const withinQuota = () => {
    if (mediaPostedSince(db, authorId, new Date(now.getTime() - 24 * 3_600_000)) >= COMMUNITY_MEDIA_PER_DAY) {
      throw new CommunityQuotaReached();
    }
  };
  withinQuota();
  const key = mediaKey('community_posts', id);
  const coverKey = cover ? `${key}-cover` : null;
  try {
    await store.put(key, media);
    if (cover && coverKey) await store.put(coverKey, cover);
    // Asked again with nothing awaited before the insert: uploads sent together all passed the first time.
    withinQuota();
    db.prepare(`INSERT INTO community_posts
      (id,author_id,body,media_mime,media_bytes,media_storage_key,cover_storage_key,place_id,sound_key,share_count,created_at,updated_at)
      VALUES (?,?,?,?,x'',?,?,?,?,0,?,?)`).run(id, authorId, body, mime, key, coverKey, placeId, sound, at, at);
  } catch (err) {
    for (const orphan of coverKey ? [key, coverKey] : [key]) {
      await store.delete(orphan).catch((cleanup) =>
        console.error('[chivago] community: orphan left in the object store', orphan, cleanup));
    }
    throw err;
  }
  return communityPost(db, id, authorId)!;
}

/**
 * Posts as one reader sees them, newest first.
 *
 * Every list of posts comes through here - the feed, the clips, one author's,
 * the saved ones - so that the two things that must hold everywhere are
 * written once: a hidden post is in no list, and a post somebody reported is
 * not put in front of them again.
 *
 * `where` is SQL from this codebase and never from a request; what a request
 * supplies goes in `params`.
 */
export function selectPosts(
  db: DB, viewerId: string, take: number, where = '', params: readonly string[] = [],
): CommunityPost[] {
  const posts = rows<PostRow>(db.prepare(`SELECT p.id,p.body,p.created_at,p.updated_at,p.media_mime,p.share_count,p.sound_key,
      p.cover_storage_key IS NOT NULL AS has_cover,
      pl.id AS place_id,pl.name_en AS place_en,pl.name_th AS place_th,
      u.id AS author_id,u.display_name,ua.account_type,pr.profile_photo_url,
      o.id AS origin_id,ou.display_name AS origin_name,
      mt.id AS music_id,mt.title AS music_title,mt.artist AS music_artist,mt.cover AS music_cover,mt.seconds AS music_seconds,
      (SELECT COUNT(*) FROM community_likes l WHERE l.post_id=p.id) AS like_count,
      (SELECT COUNT(*) FROM community_comments c WHERE c.post_id=p.id AND c.hidden_at IS NULL) AS comment_count,
      EXISTS(SELECT 1 FROM community_likes mine WHERE mine.post_id=p.id AND mine.user_id=?) AS liked_by_me,
      EXISTS(SELECT 1 FROM community_saves s WHERE s.post_id=p.id AND s.user_id=?) AS saved_by_me,
      EXISTS(SELECT 1 FROM community_follows f WHERE f.author_id=p.author_id AND f.follower_id=?) AS following_author
    FROM community_posts p
    JOIN users u ON u.id=p.author_id
    LEFT JOIN user_accounts ua ON ua.id=u.id
    LEFT JOIN profiles pr ON pr.user_id=u.id
    LEFT JOIN places pl ON pl.id=p.place_id AND pl.admin_hidden_at IS NULL
    LEFT JOIN community_posts o ON p.sound_key LIKE 'clip:%' AND o.id=substr(p.sound_key,6) AND o.hidden_at IS NULL
    LEFT JOIN users ou ON ou.id=o.author_id
    LEFT JOIN music_tracks mt ON p.sound_key LIKE 'es:%' AND mt.id=substr(p.sound_key,4)
    WHERE p.hidden_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM community_reports r WHERE r.post_id=p.id AND r.user_id=?)
      ${where ? `AND ${where}` : ''}
    ORDER BY p.created_at DESC,p.id DESC LIMIT ?`)
    .all(viewerId, viewerId, viewerId, viewerId, ...params, take));
  if (posts.length === 0) return [];
  const comments = rows<CommentRow>(db.prepare(`SELECT c.id,c.post_id,c.body,c.created_at,
      u.id AS author_id,u.display_name,ua.account_type,pr.profile_photo_url
    FROM community_comments c
    JOIN users u ON u.id=c.author_id
    LEFT JOIN user_accounts ua ON ua.id=u.id
    LEFT JOIN profiles pr ON pr.user_id=u.id
    WHERE c.hidden_at IS NULL AND c.post_id IN (${posts.map(() => '?').join(',')})
    ORDER BY c.created_at,c.id`).all(...posts.map((p) => p.id)));
  const byPost = new Map<string, CommunityComment[]>();
  for (const c of comments) {
    const list = byPost.get(c.post_id) ?? [];
    list.push({ id: c.id, body: c.body, createdAt: c.created_at, author: authorOf(c) });
    byPost.set(c.post_id, list);
  }
  return posts.map((p) => ({
    id: p.id,
    body: p.body,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    author: authorOf(p),
    media: p.media_mime ? {
      kind: mediaKind(p.media_mime),
      url: `/community/media/${p.id}`,
      cover: p.has_cover ? `/community/media/${p.id}/cover` : null,
    } : null,
    place: p.place_id ? { id: p.place_id, name: inThree(p.place_en!, p.place_th!) } : null,
    sound: p.sound_key,
    originalSound: originalSoundOf(p),
    music: musicOf(p),
    likeCount: Number(p.like_count),
    commentCount: Number(p.comment_count),
    shareCount: p.share_count,
    likedByMe: Boolean(p.liked_by_me),
    savedByMe: Boolean(p.saved_by_me),
    followingAuthor: Boolean(p.following_author),
    mine: p.author_id === viewerId,
    comments: byPost.get(p.id) ?? [],
  }));
}

export const listCommunityFeed = (db: DB, viewerId: string, limit = 30): CommunityPost[] =>
  selectPosts(db, viewerId, Math.max(1, Math.min(50, Math.trunc(limit))));

export const communityPost = (db: DB, id: string, viewerId: string): CommunityPost | null =>
  selectPosts(db, viewerId, 1, 'p.id=?', [id])[0] ?? null;

export function requirePost(db: DB, id: string): void {
  if (!row(db.prepare('SELECT id FROM community_posts WHERE id=? AND hidden_at IS NULL').get(id))) {
    throw new CommunityPostNotFound('This post is no longer available.');
  }
}

export function toggleCommunityLike(db: DB, postId: string, userId: string, now = new Date()): { liked: boolean; likeCount: number } {
  requirePost(db, postId);
  const existing = row(db.prepare('SELECT 1 FROM community_likes WHERE post_id=? AND user_id=?').get(postId, userId));
  if (existing) db.prepare('DELETE FROM community_likes WHERE post_id=? AND user_id=?').run(postId, userId);
  else db.prepare('INSERT INTO community_likes(post_id,user_id,created_at) VALUES(?,?,?)').run(postId, userId, now.toISOString());
  const count = row<{ n: number }>(db.prepare('SELECT COUNT(*) AS n FROM community_likes WHERE post_id=?').get(postId))?.n ?? 0;
  return { liked: !existing, likeCount: count };
}

export function addCommunityComment(db: DB, postId: string, authorId: string, value: string, now = new Date()): CommunityComment {
  requirePost(db, postId);
  const body = clean(value, COMMUNITY_COMMENT_MAX);
  if (!body) throw new InvalidCommunityPost('Write a comment before posting.');
  const id = randomUUID();
  db.prepare('INSERT INTO community_comments(id,post_id,author_id,body,created_at) VALUES(?,?,?,?,?)')
    .run(id, postId, authorId, body, now.toISOString());
  const saved = row<CommentRow>(db.prepare(`SELECT c.id,c.post_id,c.body,c.created_at,
      u.id AS author_id,u.display_name,ua.account_type,pr.profile_photo_url
    FROM community_comments c
    JOIN users u ON u.id=c.author_id
    LEFT JOIN user_accounts ua ON ua.id=u.id
    LEFT JOIN profiles pr ON pr.user_id=u.id WHERE c.id=?`).get(id))!;
  return { id: saved.id, body: saved.body, createdAt: saved.created_at, author: authorOf(saved) };
}

export function recordCommunityShare(db: DB, postId: string): number {
  requirePost(db, postId);
  db.prepare('UPDATE community_posts SET share_count=share_count+1 WHERE id=?').run(postId);
  return row<{ n: number }>(db.prepare('SELECT share_count AS n FROM community_posts WHERE id=?').get(postId))?.n ?? 0;
}

/** A post's file or its cover: what it is, and where its bytes are. */
export interface CommunityMediaSource {
  mime: string;
  /** The object's key, or null for a row written before the move, whose bytes are in `bytes`. */
  key: string | null;
  bytes: Uint8Array | null;
}

/**
 * Where a post's media is, without reading it.
 *
 * A row written before the move holds its bytes and no key, and still serves
 * from the database - `migrateLegacyMedia` moves those a budgeted handful at
 * a time from the alarm, and until it reaches one the post must not 404.
 *
 * The route streams from this by range. A clip is up to 25 MB, every phone
 * watching asks for it in pieces, and an iPhone will not play one from a
 * server that answers the whole file to every piece.
 */
export function locateCommunityMedia(db: DB, postId: string, which: 'media' | 'cover'): CommunityMediaSource | null {
  if (which === 'cover') {
    const key = row<{ key: string | null }>(db.prepare(
      'SELECT cover_storage_key AS key FROM community_posts WHERE id=? AND hidden_at IS NULL',
    ).get(postId))?.key;
    return key ? { mime: 'image/jpeg', key, bytes: null } : null;
  }
  const stored = row<{ mime: string; bytes: Uint8Array | null; key: string | null }>(db.prepare(
    `SELECT media_mime AS mime, CASE WHEN media_storage_key IS NULL THEN media_bytes END AS bytes,
            media_storage_key AS key
       FROM community_posts WHERE id=? AND hidden_at IS NULL AND media_mime IS NOT NULL`,
  ).get(postId));
  if (!stored || (!stored.key && !stored.bytes?.byteLength)) return null;
  return stored;
}

/**
 * The whole file, for the few callers that want it in hand.
 *
 * Null when a keyed object is missing from the store, which is logged: the
 * database saying it exists while R2 says it does not is something an
 * operator needs to hear about.
 */
export async function readCommunityMedia(
  db: DB,
  postId: string,
  store: BlobStore = blobStore(),
): Promise<{ mime: string; bytes: Uint8Array } | null> {
  const source = locateCommunityMedia(db, postId, 'media');
  if (!source) return null;
  const bytes = await mediaBytes({ bytes: source.bytes, storage_key: source.key }, store);
  if (!bytes) {
    console.error('[chivago] community: object missing from the store', source.key);
    return null;
  }
  return { mime: source.mime, bytes };
}
