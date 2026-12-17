/**
 * The calls this server makes to Instagram, and what its refusals mean.
 *
 * Meta's "Instagram API with Unified Login": an account its owner connected,
 * no Facebook Page needed. Shapes and codes are from Meta's own pages, listed
 * in docs/104.
 *
 * Two kinds of failure, kept apart because what comes next differs.
 * `InstagramRefused` is an answer: asking again gets the same one.
 * `InstagramUnreachable` is no answer: the request may even have worked.
 *
 * THE TOKEN GOES IN A HEADER wherever Meta allows it, and no address is ever
 * logged: the first of these calls has to carry our secret in its own.
 */

import type { InstagramConfig } from './instagram-auth.ts';

const GRAPH = 'https://graph.facebook.com/v27.0';
const TIMEOUT_MS = 8_000;
/** Instagram fetches the file from us while it answers these two. */
const SLOW_TIMEOUT_MS = 20_000;

/** Why a clip did not become a story, in the words the app has a sentence for. */
export type StoryProblem =
  | 'file' | 'fetch' | 'limit' | 'account' | 'permission' | 'reconnect' | 'gone' | 'slow' | 'offline' | 'unsure' | 'other';

export interface InstagramOptions { now?: Date; fetchImpl?: typeof fetch }

export class InstagramUnreachable extends Error {}
export class InstagramRefused extends Error {
  readonly problem: StoryProblem;
  /** Meta says the file is not ready, or is not there yet: the same call will work in a moment. */
  readonly early: boolean;
  constructor(message: string, problem: StoryProblem, early = false) {
    super(message);
    this.problem = problem;
    this.early = early;
  }
}

type Answer = Record<string, unknown>;

const BY_SUBCODE: Readonly<Record<number, StoryProblem>> = {
  2207026: 'file', 2207005: 'file', 2207004: 'file', 2207009: 'file', 2207023: 'file',
  2207052: 'fetch', 2207003: 'fetch',
  2207042: 'limit',
  2207050: 'account', 2207051: 'account',
};
const EARLY = new Set([2207027, 2207008]);
/** "Does not exist, or you may not": what Graph says of an account the connection does not cover. */
const NOT_COVERED = 33;
/** Meta's own trouble, or our app asking too often: the answer may differ in a minute. */
const PASSING = new Set([-1, 1, 2, 4, 17, 32, 613]);

function refusal(what: string, status: number, body: Answer | null): Error {
  const error = (body?.error ?? body ?? {}) as Answer;
  const code = Number(error.code ?? 0);
  const subcode = Number(error.error_subcode ?? 0);
  const said = String(error.message ?? '').slice(0, 200);
  const message = `${what}: ${status} code ${code}${subcode ? `/${subcode}` : ''} ${said}`;
  const known = BY_SUBCODE[subcode];
  if (known) return new InstagramRefused(message, known);
  if (EARLY.has(subcode)) return new InstagramRefused(message, 'other', true);
  if (status >= 500 || error.is_transient === true || PASSING.has(code)) return new InstagramUnreachable(message);
  if (code === 190) return new InstagramRefused(message, 'reconnect');
  if (code === 10 || (code >= 200 && code < 300) || (code === 100 && subcode === NOT_COVERED)) return new InstagramRefused(message, 'permission');
  return new InstagramRefused(message, 'other');
}

/** JSON with its ids kept as written: some are sent as numbers longer than JavaScript holds. */
function parse(text: string): Answer | null {
  try {
    const body = JSON.parse(text.replace(/("id"\s*:\s*)(\d+)/g, '$1"$2"')) as unknown;
    return body && typeof body === 'object' && !Array.isArray(body) ? body as Answer : null;
  } catch {
    return null;
  }
}

async function call(
  what: string, url: string, init: RequestInit, opts: InstagramOptions, timeoutMs = TIMEOUT_MS,
): Promise<Answer> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  let status: number;
  let text: string;
  try {
    // 'manual', never 'error': workerd refuses 'error' (scripts/edge-fetch.test.mjs).
    const res = await fetchImpl(url, { ...init, signal: ctl.signal, redirect: 'manual' });
    status = res.status;
    text = await res.text();
  } catch (err) {
    throw new InstagramUnreachable(`${what}: ${err instanceof Error ? err.name : 'no answer'}`);
  } finally {
    clearTimeout(timer);
  }
  const body = parse(text);
  if (status < 200 || status >= 300 || body?.error) throw refusal(what, status, body);
  if (!body) throw new InstagramUnreachable(`${what}: the answer was not JSON`);
  return body;
}

const bearer = (token: string): Record<string, string> => ({ authorization: `Bearer ${token}` });
const form = (fields: Record<string, string>): string => new URLSearchParams(fields).toString();
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };

/** A field this server cannot go on without. */
function textIn(body: Answer, field: string, what: string): string {
  const value = body[field];
  if (typeof value !== 'string' || value.length === 0) throw new InstagramRefused(`${what}: no ${field} in the answer`, 'other');
  return value;
}

/** An id goes into the path of a later call, so it is digits or it is nothing. */
function idIn(body: Answer, field: string, what: string): string {
  const value = textIn(body, field, what);
  if (!/^\d+$/.test(value)) throw new InstagramRefused(`${what}: ${field} is not an id`, 'other');
  return value;
}

/** The code the browser brought back, for the connection itself. `expiresInS` is null when Meta gives it no end. */
export async function exchangeInstagramCode(
  cfg: InstagramConfig, code: string, opts: InstagramOptions,
): Promise<{ token: string; expiresInS: number | null }> {
  const what = 'instagram code';
  const body = await call(what, `${GRAPH}/oauth/access_token?${form({
    client_id: cfg.appId, client_secret: cfg.appSecret, redirect_uri: cfg.redirectUri, code,
  })}`, {}, opts);
  const s = Number(body.expires_in);
  return { token: textIn(body, 'access_token', what), expiresInS: Number.isFinite(s) && s > 0 ? s : null };
}

export interface InstagramPerson { igUserId: string; username: string }

/** The Instagram accounts the person chose on Meta's page. `/me` is not one of them: it is a system user of theirs. */
export async function sharedInstagramAccounts(token: string, opts: InstagramOptions): Promise<InstagramPerson[]> {
  const what = 'instagram accounts';
  const body = await call(what, `${GRAPH}/me/assigned_instagram_accounts?fields=id,username`, { headers: bearer(token) }, opts);
  if (!Array.isArray(body.data)) throw new InstagramRefused(`${what}: no list in the answer`, 'other');
  return (body.data as Answer[]).map((one) => ({ igUserId: idIn(one, 'id', what), username: textIn(one, 'username', what) }));
}

/** Ask Instagram to collect the file and make a story of it. Nothing is public yet. */
export async function createStoryContainer(
  token: string, igUserId: string, media: { kind: 'video' | 'image'; url: string }, opts: InstagramOptions,
): Promise<string> {
  const what = 'instagram story';
  return idIn(await call(what, `${GRAPH}/${igUserId}/media`, {
    method: 'POST', headers: { ...FORM, ...bearer(token) },
    body: form({ media_type: 'STORIES', [media.kind === 'video' ? 'video_url' : 'image_url']: media.url }),
  }, opts, SLOW_TIMEOUT_MS), 'id', what);
}

/** IN_PROGRESS, FINISHED, PUBLISHED, ERROR or EXPIRED. */
export async function storyContainerStatus(token: string, containerId: string, opts: InstagramOptions): Promise<string> {
  const what = 'instagram story status';
  const body = await call(what, `${GRAPH}/${containerId}?fields=status_code`, { headers: bearer(token) }, opts);
  return textIn(body, 'status_code', what);
}

/** Make it public. Once, for one container: see instagram-story.ts for what happens when the answer is lost. */
export async function publishStoryContainer(
  token: string, igUserId: string, containerId: string, opts: InstagramOptions,
): Promise<void> {
  await call('instagram publish', `${GRAPH}/${igUserId}/media_publish`, {
    method: 'POST', headers: { ...FORM, ...bearer(token) }, body: form({ creation_id: containerId }),
  }, opts, SLOW_TIMEOUT_MS);
}
