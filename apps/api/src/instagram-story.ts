/**
 * A Spark into its author's Instagram story.
 *
 * Instagram does this in three steps and so does this file: it is told where
 * the file is and collects it (`creating`), it turns the file into a story
 * (`processing`, usually well under a minute), and only when it says FINISHED
 * is it asked to make the story public (`publishing`).
 *
 * THE RULE THAT SHAPES ALL OF IT: NEVER TWICE. A story cannot be taken back
 * from here, and the app, a second phone and the sweep can all be looking at
 * the same one. So every step is claimed with an UPDATE that names the state
 * it expects, and whoever changes the row does the work. When the answer to
 * "publish" is lost, Instagram is ASKED whether the story is up before
 * anything is tried again. And once that answer is lost, nothing that goes
 * wrong later proves the story is not up, so all of it is told as `unsure`:
 * look in Instagram before sending it again.
 *
 * THE APP CAN BE CLOSED after the first step: `advanceOpenStories` runs every
 * minute (sweeps.ts) and carries on from whatever the row says.
 */

import { row, rows, type DB } from './db.ts';
import { CommunityPostNotFound } from './community-service.ts';
import type { InstagramConfig } from './instagram-auth.ts';
import { dropExpiredInstagram, dropInstagram, instagramToken, type InstagramKey } from './instagram-account.ts';
import {
  InstagramRefused, createStoryContainer, publishStoryContainer, storyContainerStatus,
  type InstagramOptions, type StoryProblem,
} from './instagram-api.ts';

const CHECK_EVERY_MS = 10_000;
/** A first step with no answer after this long was lost with the process that made it. */
const LOST_AFTER_MS = 2 * 60_000;
/** How long a "publish" that never answered may still be running at Instagram's end. */
const PUBLISH_PAUSE_MS = 60_000;
const GIVE_UP_MS = 10 * 60_000;
/** A story is gone from Instagram after a day, and then the same clip may go up again. */
const STORY_MS = 24 * 60 * 60_000;
const OPEN_PER_SWEEP = 20;

/** What Instagram takes for a story, of the kinds a Spark can be. */
const STORY_FILES: Readonly<Record<string, 'video' | 'image'>> = { 'video/mp4': 'video', 'image/jpeg': 'image' };

export interface InstagramStory { state: 'sending' | 'posted' | 'failed'; problem: StoryProblem | null }

/** It was not sent, and the app has something to say about why. */
export class StoryRefused extends Error {
  readonly code: 'INSTAGRAM_FILE' | 'INSTAGRAM_NOT_CONNECTED';
  constructor(code: StoryRefused['code'], message: string) {
    super(message);
    this.code = code;
  }
}

interface StoryRow {
  userId: string;
  state: 'creating' | 'processing' | 'publishing' | 'published' | 'failed';
  containerId: string | null;
  problem: StoryProblem | null;
  startedAt: string;
  checkedAt: string;
  publishTriedAt: string | null;
}

type Change = Partial<Pick<StoryRow, 'state' | 'containerId' | 'problem' | 'checkedAt' | 'publishTriedAt'>>;

const read = (db: DB, postId: string): StoryRow | null => row<StoryRow>(db.prepare(
  `SELECT user_id AS userId, state, container_id AS containerId, problem, started_at AS startedAt,
          checked_at AS checkedAt, publish_tried_at AS publishTriedAt
     FROM instagram_stories WHERE post_id=?`,
).get(postId)) ?? null;

/** The person's own post, still up. Somebody else's reads as not there, like every other refusal about a post. */
export function requireOwnPost(db: DB, userId: string, postId: string): { mime: string | null } {
  const post = row<{ mime: string | null }>(db.prepare(
    'SELECT media_mime AS mime FROM community_posts WHERE id=? AND author_id=? AND hidden_at IS NULL',
  ).get(postId, userId));
  if (!post) throw new CommunityPostNotFound('This post is no longer available.');
  return post;
}

const since = (at: string, now: Date): number => now.getTime() - Date.parse(at);

/** Where this post's story stands, or null when it has none up: never sent, or sent yesterday. */
export function storyOf(db: DB, postId: string, now = new Date()): InstagramStory | null {
  const story = read(db, postId);
  if (!story || (story.state === 'published' && since(story.checkedAt, now) >= STORY_MS)) return null;
  if (story.state === 'published') return { state: 'posted', problem: null };
  return story.state === 'failed' ? { state: 'failed', problem: story.problem } : { state: 'sending', problem: null };
}

/** Move the story on, if it is still where the caller last saw it. Only one caller is told yes. */
function claim(db: DB, postId: string, seen: StoryRow, change: Change): boolean {
  const next = { ...seen, ...change };
  return Number(db.prepare(
    `UPDATE instagram_stories SET state=?, container_id=?, problem=?, checked_at=?, publish_tried_at=?
      WHERE post_id=? AND state=? AND container_id IS ? AND started_at=? AND checked_at=?`,
  ).run(
    next.state, next.containerId, next.problem, next.checkedAt, next.publishTriedAt,
    postId, seen.state, seen.containerId, seen.startedAt, seen.checkedAt,
  ).changes) === 1;
}

const stop = (db: DB, postId: string, seen: StoryRow, problem: StoryProblem, now: Date): boolean =>
  claim(db, postId, seen, { state: 'failed', problem, checkedAt: now.toISOString() });

/** What Instagram refused, or null when it did not answer. A connection it no longer honours is let go of. */
function refusal(db: DB, userId: string, account: InstagramKey, err: unknown): InstagramRefused | null {
  console.warn(`[instagram] ${err instanceof Error ? err.message : String(err)}`);
  if (!(err instanceof InstagramRefused)) return null;
  if (err.problem === 'reconnect') dropInstagram(db, userId, account.sealed);
  return err;
}

/**
 * Send a person's own Spark to their own Instagram story.
 *
 * Pressing again while it is on its way, or while it is up, gives the story
 * that is already there. Pressing after a failure starts again.
 */
export async function shareToStory(
  db: DB, cfg: InstagramConfig, userId: string, postId: string, opts: InstagramOptions = {},
): Promise<InstagramStory> {
  const now = opts.now ?? new Date();
  // First, because it waits, and the post has to be there when that is over.
  const account = await instagramToken(db, cfg, userId, now);
  const kind = STORY_FILES[requireOwnPost(db, userId, postId).mime ?? ''];
  if (!kind) throw new StoryRefused('INSTAGRAM_FILE', 'Instagram stories take an MP4 clip or a JPEG photo.');
  if (!account) throw new StoryRefused('INSTAGRAM_NOT_CONNECTED', 'Connect an Instagram account first.');

  if (startAgain(db, postId, userId, now)) {
    const seen = read(db, postId)!;
    try {
      const media = { kind, url: `${cfg.origin}/community/media/${postId}` };
      const containerId = await createStoryContainer(account.token, account.igUserId, media, opts);
      const made: StoryRow = { ...seen, state: 'processing', containerId };
      // A photo is ready as soon as it is collected, so it is not made to wait for the next check.
      if (claim(db, postId, seen, made) && kind === 'image') await look(db, cfg, postId, made, opts);
    } catch (err) {
      stop(db, postId, seen, refusal(db, userId, account, err)?.problem ?? 'offline', now);
    }
  }
  // Nothing to read means the post, and its row with it, was deleted while this ran.
  return storyOf(db, postId, now) ?? { state: 'failed', problem: 'gone' };
}

/** Open a row for this post, unless one is already on its way or up. One caller is told yes. */
function startAgain(db: DB, postId: string, userId: string, now: Date): boolean {
  const at = now.toISOString();
  return Number(db.prepare(
    `INSERT INTO instagram_stories(post_id,user_id,state,started_at,checked_at) VALUES(?,?,'creating',?,?)
     ON CONFLICT(post_id) DO UPDATE SET state='creating', container_id=NULL, problem=NULL, publish_tried_at=NULL,
       started_at=excluded.started_at, checked_at=excluded.checked_at
     WHERE instagram_stories.state='failed'
        OR (instagram_stories.state='published' AND instagram_stories.checked_at<=?)`,
  ).run(postId, userId, at, at, new Date(now.getTime() - STORY_MS).toISOString()).changes) === 1;
}

/** Look at a story that is on its way, at most every ten seconds, and take it one step further. */
export async function advanceStory(
  db: DB, cfg: InstagramConfig, postId: string, opts: InstagramOptions = {},
): Promise<InstagramStory | null> {
  const now = opts.now ?? new Date();
  const seen = read(db, postId);
  if (seen?.state === 'creating' && since(seen.startedAt, now) >= LOST_AFTER_MS) stop(db, postId, seen, 'offline', now);
  const waiting = seen?.state === 'processing' || seen?.state === 'publishing';
  if (seen && waiting && since(seen.checkedAt, now) >= CHECK_EVERY_MS) {
    const looking: StoryRow = { ...seen, checkedAt: now.toISOString() };
    if (claim(db, postId, seen, looking)) await look(db, cfg, postId, looking, opts);
  }
  return storyOf(db, postId, now);
}

/** One look at Instagram for a row the caller holds, and whatever that look allows. */
async function look(db: DB, cfg: InstagramConfig, postId: string, seen: StoryRow, opts: InstagramOptions): Promise<void> {
  const now = opts.now ?? new Date();
  const end = (problem: StoryProblem) => stop(db, postId, seen, seen.publishTriedAt === null ? problem : 'unsure', now);

  const account = await instagramToken(db, cfg, seen.userId, now);
  // A connection made since may be to another Instagram account, and this story is not for that one.
  if (!account || !seen.containerId || account.connectedAt > seen.startedAt) return void end('reconnect');

  const late = since(seen.startedAt, now) >= GIVE_UP_MS;
  let status: string;
  try {
    status = await storyContainerStatus(account.token, seen.containerId, opts);
  } catch (err) {
    const refused = refusal(db, seen.userId, account, err);
    if (refused || late) end(refused?.problem ?? 'slow');
    return;
  }
  if (status === 'PUBLISHED') return void claim(db, postId, seen, { state: 'published', checkedAt: now.toISOString() });
  // Instagram's own word that this one never went up, however often it was tried.
  if (status === 'ERROR' || status === 'EXPIRED') return void stop(db, postId, seen, status === 'ERROR' ? 'file' : 'slow', now);
  if (late) return void end('slow');
  const mayStillBeRunning = seen.publishTriedAt !== null && since(seen.publishTriedAt, now) < PUBLISH_PAUSE_MS;
  if (status !== 'FINISHED' || mayStillBeRunning) return;

  // Asked now and not at the start: a clip can be taken down while Instagram works on it.
  const there = row(db.prepare('SELECT 1 FROM community_posts WHERE id=? AND hidden_at IS NULL').get(postId));
  if (!there) return void end('gone');
  await publish(db, postId, seen, account, opts);
}

async function publish(db: DB, postId: string, seen: StoryRow, account: InstagramKey, opts: InstagramOptions): Promise<void> {
  const at = (opts.now ?? new Date()).toISOString();
  if (!claim(db, postId, seen, { state: 'publishing', publishTriedAt: at })) return;
  /*
    The answer to THIS try, written whatever else the row says by now. It can
    take longer than the ten seconds between looks, and it is the one thing
    that knows: a look that gave up in the meantime was guessing.
  */
  const answered = (state: StoryRow['state'], problem: StoryProblem | null, triedAt: string | null = at) => void db.prepare(
    `UPDATE instagram_stories SET state=?, problem=?, checked_at=?, publish_tried_at=?
      WHERE post_id=? AND started_at=? AND publish_tried_at=?`,
  ).run(state, problem, at, triedAt, postId, seen.startedAt, at);

  try {
    await publishStoryContainer(account.token, account.igUserId, seen.containerId!, opts);
    answered('published', null);
  } catch (err) {
    const refused = refusal(db, seen.userId, account, err);
    // No answer: it may be up. The row stays `publishing`, and the next look asks before trying again.
    if (!refused) return;
    const first = seen.publishTriedAt === null;
    if (refused.early) return first ? answered('processing', null, null) : undefined;
    // Refusing a second try says nothing about the first, whose answer was lost.
    answered('failed', first ? refused.problem : 'unsure');
  }
}

/** The sweep: every story still on its way, whoever has the app open. Together, so one slow answer does not hold up the rest. */
export async function advanceOpenStories(db: DB, cfg: InstagramConfig, opts: InstagramOptions = {}): Promise<void> {
  dropExpiredInstagram(db, opts.now ?? new Date());
  const open = rows<{ id: string }>(db.prepare(
    `SELECT post_id AS id FROM instagram_stories
      WHERE state IN ('creating','processing','publishing') ORDER BY checked_at LIMIT ${OPEN_PER_SWEEP}`,
  ).all());
  await Promise.all(open.map(({ id }) => advanceStory(db, cfg, id, opts)));
}
