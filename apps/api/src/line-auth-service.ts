import { createHash, randomBytes } from 'node:crypto';
import { row, transact, type DB } from './db.ts';
import { generateDeviceKey, hashToken } from './account-service.ts';
import { hashPassword, type AccountType } from './user-account-service.ts';
import { ensureWallet, grantOpeningBalance } from './wallet-service.ts';

const TTL_MS = 10 * 60_000;
const TICKET_TTL_MS = 2 * 60_000;
const sha256 = (value: string) => createHash('sha256').update(value).digest('base64url');
const token = (bytes = 32) => randomBytes(bytes).toString('base64url');

export class LineAuthError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

type Config = { channelId: string; channelSecret: string; callbackUrl: string; appUrl: string };
export function lineConfig(): Config {
  const channelId = process.env.LINE_CHANNEL_ID?.trim() ?? '';
  const channelSecret = process.env.LINE_CHANNEL_SECRET?.trim() ?? '';
  const callbackUrl = process.env.LINE_CALLBACK_URL?.trim() ?? '';
  const appUrl = process.env.CHIVAGO_PUBLIC_URL?.trim() || new URL(callbackUrl || 'http://localhost').origin;
  if (!channelId || !channelSecret || !callbackUrl) {
    throw new LineAuthError('LINE_NOT_CONFIGURED', 'LINE Login is not configured on this server.', 503);
  }
  return { channelId, channelSecret, callbackUrl, appUrl };
}

export function startLineAuth(db: DB, input: { intent?: string; accountType?: string; businessName?: string }) {
  const cfg = lineConfig();
  const state = token();
  const nonce = token();
  const verifier = token(48);
  const now = new Date().toISOString();
  const accountType: AccountType = input.accountType === 'operator' ? 'operator' : 'traveller';
  db.prepare('DELETE FROM oauth_states WHERE created_at < ?').run(new Date(Date.now() - TTL_MS).toISOString());
  db.prepare(`INSERT INTO oauth_states
    (state_hash,provider,nonce,code_verifier,intent,account_type,business_name,created_at)
    VALUES (?, 'line', ?, ?, ?, ?, ?, ?)`)
    .run(sha256(state), nonce, verifier, input.intent === 'register' ? 'register' : 'login', accountType,
      input.businessName?.trim() || null, now);
  const url = new URL('https://access.line.me/oauth2/v2.1/authorize');
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', cfg.channelId);
  url.searchParams.set('redirect_uri', cfg.callbackUrl);
  url.searchParams.set('state', state);
  url.searchParams.set('scope', 'openid profile');
  url.searchParams.set('nonce', nonce);
  url.searchParams.set('code_challenge', sha256(verifier));
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

type LineClaims = { sub: string; name?: string; picture?: string; nonce?: string };
export async function finishLineAuth(db: DB, code: string, state: string): Promise<{ redirect: string }> {
  const cfg = lineConfig();
  const auth = row<{ nonce: string; code_verifier: string; intent: string; account_type: AccountType; business_name: string | null; created_at: string }>(
    db.prepare(`SELECT nonce,code_verifier,intent,account_type,business_name,created_at
      FROM oauth_states WHERE state_hash=? AND provider='line'`).get(sha256(state)),
  );
  if (!auth || Date.now() - Date.parse(auth.created_at) > TTL_MS) throw new LineAuthError('INVALID_OAUTH_STATE', 'LINE Login session expired.', 400);
  db.prepare('DELETE FROM oauth_states WHERE state_hash=?').run(sha256(state));

  const form = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: cfg.callbackUrl,
    client_id: cfg.channelId, client_secret: cfg.channelSecret, code_verifier: auth.code_verifier });
  const tokenRes = await fetch('https://api.line.me/oauth2/v2.1/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form });
  const tokenBody = await tokenRes.json() as { id_token?: string; error_description?: string };
  if (!tokenRes.ok || !tokenBody.id_token) throw new LineAuthError('LINE_TOKEN_FAILED', tokenBody.error_description || 'LINE authorization failed.', 401);
  const verify = new URLSearchParams({ id_token: tokenBody.id_token, client_id: cfg.channelId });
  const verifyRes = await fetch('https://api.line.me/oauth2/v2.1/verify', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: verify });
  const claims = await verifyRes.json() as LineClaims & { error_description?: string };
  if (!verifyRes.ok || !claims.sub || claims.nonce !== auth.nonce) throw new LineAuthError('LINE_IDENTITY_INVALID', claims.error_description || 'LINE identity could not be verified.', 401);

  const now = new Date().toISOString();
  let identity = row<{ user_id: string }>(db.prepare("SELECT user_id FROM user_identities WHERE provider='line' AND provider_user_id=?").get(claims.sub));
  let userId = identity?.user_id;
  if (!userId) {
    const createdUserId = `u_${token(9)}`;
    userId = createdUserId;
    const displayName = claims.name?.trim() || 'LINE user';
    const synthetic = sha256(claims.sub).slice(0, 24).toLowerCase();
    transact(db, () => {
      db.prepare('INSERT INTO users (id,display_name,locale,created_at) VALUES (?,?,?,?)').run(createdUserId, displayName, 'th', now);
      db.prepare(`INSERT INTO user_accounts
        (id,email,phone,password_hash,account_type,business_name,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?)`).run(createdUserId, `line-${synthetic}@users.chivago.local`, `line-${synthetic}`,
          hashPassword(token(48)), auth.account_type, auth.account_type === 'operator' ? (auth.business_name || displayName) : null, now, now);
      db.prepare(`INSERT INTO user_identities (provider,provider_user_id,user_id,created_at,updated_at)
        VALUES ('line',?,?,?,?)`).run(claims.sub, createdUserId, now, now);
      ensureWallet(db, createdUserId);
      grantOpeningBalance(db, createdUserId);
    });
  }
  const ticket = token();
  db.prepare('DELETE FROM oauth_login_tickets WHERE created_at < ?').run(new Date(Date.now() - TICKET_TTL_MS).toISOString());
  db.prepare('INSERT INTO oauth_login_tickets (ticket_hash,user_id,created_at) VALUES (?,?,?)').run(sha256(ticket), userId, now);
  const redirect = new URL(cfg.appUrl);
  redirect.searchParams.set('line_ticket', ticket);
  return { redirect: redirect.toString() };
}

export function consumeLineTicket(db: DB, ticket: string) {
  const found = row<{ user_id: string; created_at: string }>(db.prepare('SELECT user_id,created_at FROM oauth_login_tickets WHERE ticket_hash=?').get(sha256(ticket)));
  db.prepare('DELETE FROM oauth_login_tickets WHERE ticket_hash=?').run(sha256(ticket));
  if (!found || Date.now() - Date.parse(found.created_at) > TICKET_TTL_MS) throw new LineAuthError('LINE_TICKET_EXPIRED', 'LINE Login result expired. Please try again.', 401);
  const account = row<{ display_name: string; email: string; phone: string; account_type: AccountType; business_name: string | null }>(db.prepare(`SELECT u.display_name,a.email,a.phone,a.account_type,a.business_name FROM users u JOIN user_accounts a ON a.id=u.id WHERE u.id=?`).get(found.user_id));
  if (!account) throw new LineAuthError('ACCOUNT_NOT_FOUND', 'Account not found.', 404);
  const deviceKey = generateDeviceKey();
  const now = new Date().toISOString();
  db.prepare('INSERT INTO device_keys (key_hash,user_id,label,created_at,last_seen_at) VALUES (?,?,?,?,?)').run(hashToken(deviceKey), found.user_id, 'LINE Login', now, now);
  return { userId: found.user_id, deviceKey, name: account.display_name, email: account.email, phone: account.phone, accountType: account.account_type, businessName: account.business_name };
}
