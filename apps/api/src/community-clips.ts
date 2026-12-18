/**
 * Clips: the community's photos and videos, one at a time and full screen.
 *
 * A clip is a community post with a file in it, so posting, liking and
 * commenting are in community-service.ts and this file holds only what a feed
 * of clips adds: pages, saving, following, reporting and taking your own down.
 *
 * NEWEST FIRST AND NOTHING CLEVERER. The app has no signal worth ranking on
 * yet, and calling a list "for you" when it is the same list for everybody
 * would be a claim about the reader that nobody has measured.
 */

import { row, type DB } from './db.ts';
import {
  CommunityPostNotFound, InvalidCommunityPost, communityPost, requirePost, selectPosts,
  type CommunityAuthor, type CommunityPost,
} from './community-service.ts';

export const CLIP_TABS = ['latest', 'following', 'saved', 'mine'] as const;
export type ClipTab = (typeof CLIP_TABS)[number];
export const isClipTab = (value: string | undefined): value is ClipTab => CLIP_TABS.includes(value as ClipTab);

/** `copyright`: somebody else's song or film in it. The law asks that a rights holder can say so (docs/106). */
export const REPORT_REASONS = ['danger', 'harassment', 'privacy', 'nudity', 'copyright', 'spam', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
const isReportReason = (value: string): value is ReportReason => REPORT_REASONS.includes(value as ReportReason);

const PAGE_DEFAULT = 8;
const PAGE_MAX = 30;

/** Where a page ended: the last post's instant and id, because two posts may share an instant. */
const CURSOR = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)_([0-9a-z-]{1,64})$/;
const cursorOf = (post: CommunityPost): string => `${post.createdAt}_${post.id}`;

export interface ClipPage {
  clips: CommunityPost[];
  /** Pass back as `before` for the next page. Null when this was the last. */
  next: string | null;
}

export function listClips(
  db: DB, viewerId: string,
  opts: { tab?: ClipTab; author?: string | null; before?: string | null; limit?: number } = {},
): ClipPage {
  const take = Math.max(1, Math.min(PAGE_MAX, Math.trunc(opts.limit ?? PAGE_DEFAULT) || PAGE_DEFAULT));
  const where = ['p.media_mime IS NOT NULL'];
  const params: string[] = [];
  const author = opts.author ?? (opts.tab === 'mine' ? viewerId : null);
  if (author) {
    where.push('p.author_id=?');
    params.push(author);
  } else if (opts.tab === 'following') {
    where.push('p.author_id IN (SELECT author_id FROM community_follows WHERE follower_id=?)');
    params.push(viewerId);
  } else if (opts.tab === 'saved') {
    where.push('p.id IN (SELECT post_id FROM community_saves WHERE user_id=?)');
    params.push(viewerId);
  }
  const from = CURSOR.exec(opts.before ?? '');
  if (from) {
    where.push('(p.created_at,p.id)<(?,?)');
    params.push(from[1]!, from[2]!);
  }
  // One more than asked for, which is how the last page knows it is the last.
  const found = selectPosts(db, viewerId, take + 1, where.join(' AND '), params);
  const clips = found.slice(0, take);
  return { clips, next: found.length > take ? cursorOf(clips[clips.length - 1]!) : null };
}

/** One clip, for a link somebody shared. */
export function clipById(db: DB, viewerId: string, id: string): CommunityPost {
  const post = communityPost(db, id, viewerId);
  if (!post?.media) throw new CommunityPostNotFound('This clip is no longer available.');
  return post;
}

export function toggleSave(db: DB, postId: string, userId: string, now = new Date()): { saved: boolean } {
  requirePost(db, postId);
  const removed = Number(db.prepare('DELETE FROM community_saves WHERE post_id=? AND user_id=?').run(postId, userId).changes);
  if (removed > 0) return { saved: false };
  db.prepare('INSERT INTO community_saves(post_id,user_id,created_at) VALUES(?,?,?)').run(postId, userId, now.toISOString());
  return { saved: true };
}

const count = (db: DB, sql: string, id: string): number => row<{ n: number }>(db.prepare(sql).get(id))?.n ?? 0;
const followersOf = (db: DB, id: string): number =>
  count(db, 'SELECT COUNT(*) AS n FROM community_follows WHERE author_id=?', id);

function requireAuthor(db: DB, id: string): CommunityAuthor {
  const found = row<{ id: string; display_name: string; account_type: string | null; profile_photo_url: string | null }>(
    db.prepare(`SELECT u.id,u.display_name,ua.account_type,pr.profile_photo_url
      FROM users u LEFT JOIN user_accounts ua ON ua.id=u.id LEFT JOIN profiles pr ON pr.user_id=u.id
      WHERE u.id=?`).get(id),
  );
  if (!found) throw new CommunityPostNotFound('This person is no longer here.');
  return {
    id: found.id,
    displayName: found.display_name,
    accountType: found.account_type === 'operator' ? 'operator' : 'traveller',
    profilePhotoUrl: found.profile_photo_url,
  };
}

export function toggleFollow(
  db: DB, authorId: string, followerId: string, now = new Date(),
): { following: boolean; followerCount: number } {
  if (authorId === followerId) throw new InvalidCommunityPost('You cannot follow yourself.');
  requireAuthor(db, authorId);
  const removed = Number(db.prepare('DELETE FROM community_follows WHERE author_id=? AND follower_id=?')
    .run(authorId, followerId).changes);
  if (removed === 0) {
    db.prepare('INSERT INTO community_follows(author_id,follower_id,created_at) VALUES(?,?,?)')
      .run(authorId, followerId, now.toISOString());
  }
  return { following: removed === 0, followerCount: followersOf(db, authorId) };
}

export interface ClipAuthorPage {
  author: CommunityAuthor;
  clipCount: number;
  followerCount: number;
  followingCount: number;
  following: boolean;
  mine: boolean;
}

export function clipAuthor(db: DB, viewerId: string, authorId: string): ClipAuthorPage {
  const author = requireAuthor(db, authorId);
  return {
    author,
    clipCount: count(db, `SELECT COUNT(*) AS n FROM community_posts
      WHERE author_id=? AND media_mime IS NOT NULL AND hidden_at IS NULL`, authorId),
    followerCount: followersOf(db, authorId),
    followingCount: count(db, 'SELECT COUNT(*) AS n FROM community_follows WHERE follower_id=?', authorId),
    following: Boolean(row(db.prepare('SELECT 1 FROM community_follows WHERE author_id=? AND follower_id=?').get(authorId, viewerId))),
    mine: authorId === viewerId,
  };
}

/**
 * Say something is wrong with a post.
 *
 * It leaves the reporter's own lists at once, whatever anybody decides later.
 * For everybody else it stays until an admin hides it: one report taking a
 * post down would hand every reader a delete button for other people's work.
 */
export function reportPost(db: DB, postId: string, userId: string, reason: string, now = new Date()): void {
  if (!isReportReason(reason)) throw new InvalidCommunityPost('Choose what is wrong with this post.');
  requirePost(db, postId);
  const own = row(db.prepare('SELECT 1 FROM community_posts WHERE id=? AND author_id=?').get(postId, userId));
  if (own) throw new InvalidCommunityPost('This post is yours. You can delete it instead.');
  db.prepare(`INSERT INTO community_reports(post_id,user_id,reason,created_at) VALUES(?,?,?,?)
    ON CONFLICT(post_id,user_id) DO UPDATE SET reason=excluded.reason`).run(postId, userId, reason, now.toISOString());
}

/**
 * Take your own post down, for good.
 *
 * The row goes, its likes and comments go by CASCADE, and triggers queue the
 * file and the cover for removal from the object store. Somebody else's post
 * answers as though it did not exist.
 */
export function deleteOwnPost(db: DB, postId: string, userId: string): void {
  const gone = Number(db.prepare('DELETE FROM community_posts WHERE id=? AND author_id=?').run(postId, userId).changes);
  if (gone === 0) throw new CommunityPostNotFound('This post is no longer available.');
}
