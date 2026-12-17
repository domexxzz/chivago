/**
 * Connecting an Instagram account - the half that holds secrets.
 *
 * WHY THIS EXISTS. A web page can hand a clip to the phone's share sheet and
 * nothing more: Instagram decides what it offers there, and on the phones we
 * tried it offers a post or a chat, never a story. The one way to put a clip
 * in a story from here is Meta's own API, acting for an account whose owner
 * connected it. docs/104 is the setup, in the order the owner does it.
 *
 * THIS IS NOT A SIGN-IN. Google and LINE (google-auth.ts, line-auth.ts) answer
 * "who is this"; here the traveller is already known and is adding something
 * to their account. So the note that crosses to Meta and back carries the
 * traveller's id, and it is SIGNED: without that, somebody could finish
 * another person's round and hang their own Instagram on that account.
 *
 * META CALLS THIS ONE "UNIFIED LOGIN". Apps made since late October 2026 get
 * no other. The sign-in page is Facebook's and takes an Instagram sign-in too,
 * and what we ask permission for is not in the address: it is a configuration
 * in Meta's dashboard, named here by its id.
 *
 * THE TOKEN IS ENCRYPTED WHERE IT IS STORED, unlike anything else here. It can
 * post to somebody's Instagram until they disconnect, and the database has a
 * backup route (export-service.ts) whose output lives outside this server. The key
 * comes from the app secret, which is never in the database. Change the secret
 * and every stored token stops opening, which reads as "connect again".
 */

import { createHmac, randomBytes } from 'node:crypto';

import { sameToken } from './line-auth.ts';

const AUTHORIZE = 'https://www.facebook.com/dialog/oauth';

/** The cookie that carries the signed note across the round trip to Meta. */
export const INSTAGRAM_OAUTH_COOKIE = 'chivago_instagram_oauth';
/** Meta may ask for a password and a code on the way, so a little longer than a sign-in gets. */
export const INSTAGRAM_ROUND_MS = 15 * 60_000;

export interface InstagramConfig {
  /** The Meta app's own id and secret, not the pair marked "Instagram app". */
  appId: string;
  appSecret: string;
  /** The list of permissions, kept in Meta's dashboard. Not a secret. */
  configId: string;
  /** Must match the redirect URL saved with that configuration, exactly. */
  redirectUri: string;
  /** Where Instagram comes to collect a clip's file. */
  origin: string;
}

/** The Meta app this deployment connects through, or null when it is not set up. */
export function instagramConfig(env: NodeJS.ProcessEnv = process.env): InstagramConfig | null {
  const appId = env.CHIVAGO_META_APP_ID?.trim();
  const appSecret = env.CHIVAGO_META_APP_SECRET?.trim();
  const configId = env.CHIVAGO_META_CONFIG_ID?.trim();
  const base = env.CHIVAGO_PUBLIC_URL?.trim();
  if (!appId || !appSecret || !configId || !base) return null;
  try {
    const u = new URL(base);
    if (u.protocol !== 'https:' && u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') return null;
    const origin = `${u.origin}${u.pathname}`.replace(/\/+$/, '');
    return { appId, appSecret, configId, origin, redirectUri: `${origin}/auth/instagram/callback` };
  } catch {
    return null;
  }
}

/** One key per use, so a signature made for one can never be shown to the other. */
const keyFor = (cfg: InstagramConfig, use: 'round' | 'token'): Buffer =>
  createHmac('sha256', cfg.appSecret).update(`chivago-instagram-${use}`).digest();

// ---------------------------------------------------------------------------
// The round trip
// ---------------------------------------------------------------------------

export interface InstagramRound {
  state: string;
  /** Whose ChivarGo account the Instagram account is being added to. */
  userId: string;
  next: string;
  expiresAt: number;
}

export const startInstagramRound = (userId: string, next: string, now = new Date()): InstagramRound => ({
  state: randomBytes(24).toString('base64url'), userId, next, expiresAt: now.getTime() + INSTAGRAM_ROUND_MS,
});

export function packInstagramRound(cfg: InstagramConfig, round: InstagramRound): string {
  const body = Buffer.from(JSON.stringify(round)).toString('base64url');
  return `${body}.${createHmac('sha256', keyFor(cfg, 'round')).update(body).digest('base64url')}`;
}

/** The note as it was written, or null when it was not written here, was changed, or is too old. */
export function unpackInstagramRound(cfg: InstagramConfig, raw: string | undefined, now = new Date()): InstagramRound | null {
  const [body, signature, ...more] = (raw ?? '').split('.');
  if (!body || !signature || more.length > 0) return null;
  const expected = createHmac('sha256', keyFor(cfg, 'round')).update(body).digest('base64url');
  if (!sameToken(signature, expected)) return null;
  // Signed by this server, so its shape is the one `packInstagramRound` gave it.
  const round = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as InstagramRound;
  return round.expiresAt > now.getTime() ? round : null;
}

/** Where to send the browser. `prompt` offers the Instagram sign-in even to somebody signed in to Facebook. */
export function instagramAuthorizeUrl(cfg: InstagramConfig, round: InstagramRound): string {
  const p = new URLSearchParams({
    client_id: cfg.appId,
    config_id: cfg.configId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    prompt: 'login',
    state: round.state,
  });
  return `${AUTHORIZE}?${p.toString()}`;
}

// ---------------------------------------------------------------------------
// The token at rest
// ---------------------------------------------------------------------------

const SEAL = 'v1';
const IV_BYTES = 12;
const bytes = (value: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(value);
const tokenKey = (cfg: InstagramConfig): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', bytes(keyFor(cfg, 'token')), 'AES-GCM', false, ['encrypt', 'decrypt']);
/** Bound to the row's owner, so a sealed token copied into another row does not open there. */
const owner = (userId: string): Uint8Array<ArrayBuffer> => bytes(Buffer.from(`user:${userId}`));

export async function sealToken(cfg: InstagramConfig, userId: string, token: string): Promise<string> {
  const iv = bytes(randomBytes(IV_BYTES));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: owner(userId) }, await tokenKey(cfg), bytes(Buffer.from(token)),
  );
  return [SEAL, Buffer.from(iv).toString('base64url'), Buffer.from(sealed).toString('base64url')].join('.');
}

/** The token, or null when this server cannot open it: another secret, another owner, or a changed row. */
export async function openToken(cfg: InstagramConfig, userId: string, sealed: string): Promise<string | null> {
  const [version, iv, body] = sealed.split('.');
  if (version !== SEAL || !iv || !body) return null;
  try {
    const opened = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes(Buffer.from(iv, 'base64url')), additionalData: owner(userId) },
      await tokenKey(cfg), bytes(Buffer.from(body, 'base64url')),
    );
    return Buffer.from(opened).toString('utf8');
  } catch {
    return null;
  }
}
