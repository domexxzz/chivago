/**
 * HTTP helpers: the response envelope and the error mapping.
 *
 * Every route returns the same shape so the client has exactly one branch to
 * write. Errors are mapped to codes the app can act on - `OUTSIDE_GEOFENCE`
 * drives a specific message, `INSUFFICIENT_POINTS` drives another.
 */

import type { Context } from 'hono';
import {
  StoriesClosed, StoryNotFound, StoryQuotaReached, StoryTooLarge, UnknownPlace, UnsupportedStory,
  WrongEventToken,
} from './story-service.ts';
import { TranscoderUnavailable } from './transcode.ts';
import {
  AlreadyHave, IdempotencyConflict, InvalidRewardPool, NoCharms, NoEligibleRewards,
  DailyPullLimit, NotEnoughDust, NotEnoughPoints, UnknownSpirit,
} from './summon-service.ts';
import type { ApiFailure, ApiSuccess } from '@chivago/core';
import { InsufficientPoints } from './wallet-service.ts';
import { InvalidTransition, OutsideGeofence } from './quest-service.ts';
import { OutsideQuestHours, QuestNotJoinable } from './host-quest-service.ts';
import { InvalidStudent } from './student-service.ts';
import { SelfVisitQuotaReached } from './visit-service.ts';
import { FixTooCoarse, ImpossibleTravel, MockedLocation } from './presence-service.ts';
import { TooSoonAfterArrival } from './quest-service.ts';
import {
  AlreadyReported, AppealAlreadyOpen, CannotReportOwn, InvalidRating, NeverVisited,
  NothingToAppeal, NotYourReview, ReportRateLimited, TakedownRateLimited,
} from './place-review-service.ts';
import {
  CommunityPostNotFound, CommunityQuotaReached, InvalidCommunityMedia, InvalidCommunityPost, SoundUnavailable,
} from './community-service.ts';
import { StoryRefused } from './instagram-story.ts';

/**
 * What the auth middleware puts on the context.
 *
 * Declared here rather than in server.ts because `userId` below is the only
 * thing that reads it, and a variable whose shape lives away from its reader
 * drifts from it.
 */
export type AppEnv = { Variables: { userId?: string } };

export const ok = <T>(c: Context, data: T, meta?: ApiSuccess<T>['meta']) =>
  c.json<ApiSuccess<T>>({ ok: true, data, ...(meta ? { meta } : {}) });

export const fail = (c: Context, code: string, error: string, status = 400) =>
  c.json<ApiFailure>({ ok: false, code, error }, status as 400);

/** A request body past the ceiling a route set for it. Mapped to 413 below. */
export class BodyTooLarge extends Error {
  readonly maxBytes: number;
  constructor(maxBytes: number) {
    super(`The upload must be under ${Math.ceil(maxBytes / 1024 / 1024)} MB.`);
    this.name = 'BodyTooLarge';
    this.maxBytes = maxBytes;
  }
}

/**
 * A multipart body, read with a ceiling.
 *
 * `c.req.parseBody()` buffers the whole request before any route code runs,
 * so a size check after it was a check on memory already spent: on the day
 * of the pitch, one phone in the room posting a 2 GB file to the story route
 * would have held the API in `formData()` with the file in RAM, and the
 * story limit of 25 MB would have been consulted afterwards. Two refusals
 * here, both before a byte is kept:
 *
 *  - the declared `content-length`, which every browser and both mobile
 *    runtimes send for a FormData body, refuses an honest oversize at once;
 *  - a chunked body with no declaration is counted as it arrives and cut
 *    the moment it passes the ceiling, so an oversize that lies about its
 *    size costs at most the ceiling.
 *
 * What comes back is the same `FormData` `parseBody` would have produced.
 */
export async function boundedForm(c: Context, maxBytes: number): Promise<FormData> {
  const declared = Number(c.req.header('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) throw new BodyTooLarge(maxBytes);
  const stream = c.req.raw.body;
  if (!stream) return new FormData();
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new BodyTooLarge(maxBytes);
    }
    chunks.push(value);
  }
  const contentType = c.req.header('content-type') ?? '';
  const body = Buffer.concat(chunks);
  // Let the pieces go before the form is parsed. A 25 MB clip is otherwise in
  // memory three times at once, in a Worker that has 128 MB for everything.
  chunks.length = 0;
  return new Response(body, { headers: { 'content-type': contentType } }).formData();
}

/**
 * Read JSON without ever buffering more than the route's byte ceiling.
 *
 * `content-length` is only an early refusal: chunked requests may omit it and
 * a hostile client may lie. Counting the stream itself keeps that metadata
 * from becoming the memory limit.
 */
export async function boundedJson(c: Context, maxBytes: number): Promise<unknown> {
  const declared = Number(c.req.header('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) throw new BodyTooLarge(maxBytes);

  const stream = c.req.raw.body;
  if (!stream) return JSON.parse('');
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new BodyTooLarge(maxBytes);
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

/**
 * Turn a thrown error into a response.
 *
 * Unknown errors return a generic message and log the detail server-side: an
 * error string is an information leak, and the user cannot act on a stack
 * trace anyway.
 */
export function handleError(c: Context, err: unknown) {
  if (err instanceof OutsideGeofence) {
    return fail(
      c,
      'OUTSIDE_GEOFENCE',
      `You need to be within ${err.radiusM} m of the site to check in. You are about ${Math.round(err.distanceM)} m away.`,
      403,
    );
  }
  // The second signal on the geofence - docs/30. All 403 like the fence
  // itself, and all of them land on the recorded-not-scored path in the app.
  if (err instanceof MockedLocation) return fail(c, 'MOCK_LOCATION', err.message, 403);
  if (err instanceof FixTooCoarse) return fail(c, 'FIX_TOO_COARSE', err.message, 403);
  if (err instanceof ImpossibleTravel) return fail(c, 'IMPOSSIBLE_TRAVEL', err.message, 403);
  if (err instanceof TooSoonAfterArrival) return fail(c, 'TOO_SOON', err.message, 409);
  if (err instanceof StoriesClosed) return fail(c, 'STORIES_CLOSED', err.message, 403);
  if (err instanceof WrongEventToken) return fail(c, 'EVENT_TOKEN', err.message, 403);
  if (err instanceof StoryQuotaReached) return fail(c, 'STORY_QUOTA', err.message, 429);
  if (err instanceof StoryTooLarge) return fail(c, 'STORY_TOO_LARGE', err.message, 413);
  // `code` names the one case the app has its own words for: an iPhone's
  // HEIC photograph on a server whose ffmpeg cannot read HEIF.
  if (err instanceof UnsupportedStory) return fail(c, err.code, err.message, 400);
  /*
    503, not 400. The upload was fine and the file was fine; this machine has
    no ffmpeg. A 4xx here tells the traveller to fix something they cannot
    see, and tells the operator nothing - which on an event day is the whole
    room concluding the app is broken while the one fixable fault is silent.
  */
  if (err instanceof TranscoderUnavailable) {
    console.error('[chivago] story transcoder unavailable:', err.message);
    return fail(
      c,
      'STORY_TRANSCODER_DOWN',
      'Stories cannot be processed on this server right now. Nothing is wrong with your clip - try again shortly.',
      503,
    );
  }
  // The summoning (docs/68). None of these is a payment failure, because
  // nothing here is bought: a charm is earned and stardust comes from
  // duplicates. 409, not 402.
  /*
    409, not 402. A 402 would be the interface saying this is a purchase
    somebody could complete by paying, and a pull cannot be: Trip Points are
    earned by walking and checking in, and no amount of money buys one.
  */
  if (err instanceof NotEnoughPoints) return fail(c, 'NOT_ENOUGH_TRIP_POINTS', err.message, 409);
  if (err instanceof DailyPullLimit) return fail(c, 'DAILY_PULL_LIMIT', err.message, 429);
  if (err instanceof NoCharms) return fail(c, 'NO_CHARMS', err.message, 409);
  if (err instanceof NotEnoughDust) return fail(c, 'NOT_ENOUGH_DUST', err.message, 409);
  if (err instanceof AlreadyHave) return fail(c, 'ALREADY_HAVE', err.message, 409);
  if (err instanceof UnknownSpirit) return fail(c, 'NOT_FOUND', err.message, 404);
  if (err instanceof NoEligibleRewards) return fail(c, 'NO_ELIGIBLE_REWARDS', err.message, 409);
  if (err instanceof InvalidRewardPool) return fail(c, 'INVALID_REWARD_POOL', 'The reward pool needs operator attention.', 503);
  if (err instanceof IdempotencyConflict) return fail(c, 'IDEMPOTENCY_CONFLICT', err.message, 409);
  if (err instanceof BodyTooLarge) return fail(c, 'BODY_TOO_LARGE', err.message, 413);
  if (err instanceof InvalidCommunityMedia) return fail(c, 'INVALID_COMMUNITY_MEDIA', err.message, 415);
  if (err instanceof SoundUnavailable) return fail(c, 'SOUND_UNAVAILABLE', err.message, 409);
  if (err instanceof InvalidCommunityPost) return fail(c, 'INVALID_COMMUNITY_POST', err.message, 400);
  if (err instanceof CommunityQuotaReached) return fail(c, 'COMMUNITY_QUOTA', err.message, 429);
  if (err instanceof CommunityPostNotFound) return fail(c, 'NOT_FOUND', err.message, 404);
  if (err instanceof StoryRefused) return fail(c, err.code, err.message, 409);
  if (err instanceof UnknownPlace) return fail(c, 'NOT_FOUND', err.message, 404);
  if (err instanceof StoryNotFound) return fail(c, 'NOT_FOUND', err.message, 404);
  if (err instanceof SelfVisitQuotaReached) {
    // 429, not 400: the request was well-formed, and the traveller can simply
    // come back next year.
    return fail(c, 'VISIT_QUOTA', err.message, 429);
  }
  if (err instanceof TakedownRateLimited) {
    return fail(
      c,
      'TAKEDOWN_RATE_LIMITED',
      `Take-down limit reached for now. Try again in about ${err.retryAfterMinutes} minutes, `
      + 'or ask a second moderator to look.',
      429,
    );
  }
  if (err instanceof NotYourReview) {
    return fail(c, 'NOT_YOUR_REVIEW', 'Only the author can appeal a review.', 403);
  }
  if (err instanceof NothingToAppeal) {
    return fail(c, 'NOTHING_TO_APPEAL', 'This review is published — there is nothing to appeal.');
  }
  if (err instanceof AppealAlreadyOpen) {
    return fail(c, 'APPEAL_OPEN', 'Your appeal is already waiting for a moderator.', 409);
  }
  if (err instanceof ReportRateLimited) {
    return fail(
      c,
      'REPORT_RATE_LIMITED',
      `You have reported a lot recently. Try again in about ${err.retryAfterMinutes} minutes.`,
      429,
    );
  }
  if (err instanceof AlreadyReported) {
    // 409, not 400. They did nothing wrong - they already did this.
    return fail(c, 'ALREADY_REPORTED', 'You have already reported this review.', 409);
  }
  if (err instanceof CannotReportOwn) {
    return fail(
      c,
      'CANNOT_REPORT_OWN',
      'This is your own review — you can edit or delete it instead.',
      400,
    );
  }
  if (err instanceof NeverVisited) {
    return fail(
      c,
      'NEVER_VISITED',
      // Says what to do, not just what went wrong. The user can act on this.
      'Check in at this place before reviewing it — reviews here come from people who were actually there.',
      403,
    );
  }
  if (err instanceof InvalidRating) {
    return fail(c, 'INVALID_RATING', 'A rating must be a whole number from 1 to 5.');
  }
  if (err instanceof QuestNotJoinable) {
    const said = {
      full: 'Every place is taken. Somebody may give one up, so look again later.',
      ended: 'This activity is over.',
      closed: 'The organiser has closed this activity.',
    }[err.reason];
    return fail(c, `QUEST_${err.reason.toUpperCase()}`, said, 409);
  }
  if (err instanceof InvalidStudent) {
    return fail(c, 'STUDENT_INVALID', 'Choose a faculty and a year, and agree to how they are used.', 400);
  }
  if (err instanceof OutsideQuestHours) {
    return fail(c, 'OUTSIDE_QUEST_HOURS', 'Check-in opens half an hour before the activity and closes when it ends.', 409);
  }
  if (err instanceof InvalidTransition) {
    return fail(c, 'INVALID_TRANSITION', err.message, 409);
  }
  if (err instanceof InsufficientPoints) {
    return fail(
      c,
      'INSUFFICIENT_POINTS',
      // Name the currency. With two balances "not enough points" is not an
      // answer - the other one may be full, and the user cannot act without
      // knowing which.
      `You need ${err.required - err.balance} more ${err.currency === 'green' ? 'Green' : 'Trip'} Points.`,
      402,
    );
  }
  console.error('[chivago] unhandled', err);
  return fail(c, 'INTERNAL', 'Something went wrong on our side.', 500);
}

/**
 * Identify the caller.
 *
 * Accounts have landed, and this is where they arrive: the auth middleware in
 * server.ts resolves a device key and stores the user on the context, so every
 * route that already read the caller through this one function got
 * authentication without changing a line.
 *
 * The `x-chivago-user` header behind it is the PILOT path, kept alive only
 * while no account exists — see `openIdentityAllowed` in server.ts, which
 * closes it automatically the moment the first device registers. Under
 * Thailand's PDPA the least personal data you can collect is the safest
 * amount, and a header was the least; it was also unauthenticated, which is
 * why it is now on a timer rather than a promise.
 */
export function userId(c: Context): string {
  const authenticated = (c as unknown as Context<AppEnv>).get('userId');
  return authenticated ?? c.req.header('x-chivago-user') ?? 'demo-user';
}

/** Parse a numeric query param, or return the fallback. */
export function num(v: string | undefined, fallback: number): number {
  const n = v === undefined ? NaN : Number(v);
  return Number.isFinite(n) ? n : fallback;
}
