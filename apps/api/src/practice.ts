/**
 * What the practice server starts with, what a reset keeps, and what may never
 * be mistaken for one.
 *
 * The team rehearses the whole chain - join, photograph, approval, coupon,
 * counter - in a hall that is not on the island, over and over. Doing that on
 * chivargo.com would fill the pilot's own figures with rehearsals. So there is
 * a second deployment (`practice.wrangler.jsonc`) with its own database and its
 * own bucket, where positions are not checked and one request starts it again.
 *
 * NOTHING `worker.ts` IMPORTS MAY IMPORT THIS FILE. The live site is protected
 * from the wipe by not containing it, and `practice-config.test.ts` walks the
 * imports to keep that true.
 *
 * EVERYTHING HERE IS MADE UP AND SAYS SO: the shop's name carries (สมมติ), its
 * description says it is not a shop, and it has no telephone number to ring.
 */
import { openArea } from './area-opening.ts';
import { upsertAdmin } from './admin-account.ts';
import { row, rows, transact, type DB } from './db.ts';
import { DRIFT_KEY } from './drift-publish.ts';
import { hashApiKey } from './host-auth.ts';
import { setHostCampus } from './host-quest-service.ts';
import { saveShop } from './local-business-service.ts';
import { setQuestCoupon } from './quest-coupon-service.ts';
import { saveShopReward } from './shop-reward-service.ts';
import { constantTimeEqual } from './scrypt.ts';
import { registerUser, verifyPassword } from './user-account-service.ts';

/** The quest that gives the coupon: work for the island, thanked by a shop. */
export const PRACTICE_QUEST = 'q-sg-trash-hero';

/** The console's administrator. The quest's own reviewer signs in with the password alone. */
export const PRACTICE_ADMIN = 'practice';

/** `.invalid` is reserved, so these can never be somebody's address. People type the part before the @. */
const VISITOR_EMAIL = 'visitor@practice.invalid';
const SHOP_EMAIL = 'shop@practice.invalid';

const SHOP_NAME = 'ร้านกาแฟซ้อมเดโม (สมมติ)';

/** Enough for a room to try it in one sitting. A reset starts the count again. */
const COUPONS = 200;

// ---------------------------------------------------------------------------
// Is this a practice server at all?
// ---------------------------------------------------------------------------

/** The least each secret may be. The address is public, so these are all that is in the way. */
const SECRETS = { CHIVAGO_PRACTICE_PASSWORD: 12, CHIVAGO_PRACTICE_KEY: 24 } as const;

/** What `practiceRefusal` reads. Every value may be missing: that is what it is looking for. */
export type PracticeSettings = { [name in keyof typeof SECRETS | 'CHIVAGO_FENCE_OFF' | 'CHIVAGO_PUBLIC_URL']?: string };

export const isLiveHost = (host: string): boolean => /(^|\.)chivargo\.com\.?$/i.test(host);

/**
 * Why this deployment must not run as a practice server, or null.
 *
 * It names a setting and never quotes one: the answer goes to whoever asked.
 */
export function practiceRefusal(env: PracticeSettings, host: string): string | null {
  if (isLiveHost(host)) return 'This is chivargo.com. The practice server never answers here.';
  if (!URL.canParse(env.CHIVAGO_PUBLIC_URL ?? '') || isLiveHost(new URL(env.CHIVAGO_PUBLIC_URL!).hostname)) {
    return 'CHIVAGO_PUBLIC_URL must be the practice server\'s own address, not the live site\'s.';
  }
  if (env.CHIVAGO_FENCE_OFF !== '1') return 'CHIVAGO_FENCE_OFF must be 1: a practice server does not check positions, and says so.';
  for (const [name, least] of Object.entries(SECRETS) as [keyof typeof SECRETS, number][]) {
    if ((env[name] ?? '').length < least) return `The secret ${name} is missing or shorter than ${least} characters.`;
  }
  return null;
}

/** Answer the request that wipes. `reset` runs only for a POST carrying the right key. */
export async function resetAnswer(request: Request, expected: string, reset: () => Promise<object>): Promise<Response> {
  const refuse = (status: number, code: string, error: string) => Response.json({ ok: false, code, error }, { status });
  if (request.method !== 'POST') return refuse(405, 'METHOD_NOT_ALLOWED', 'POST only');
  const utf8 = new TextEncoder();
  const given = request.headers.get('x-practice-key') ?? '';
  if (!constantTimeEqual(utf8.encode(given), utf8.encode(expected))) return refuse(403, 'FORBIDDEN', 'The practice key is wrong');
  try {
    return Response.json({ ok: true, data: await reset() });
  } catch (err) {
    console.error('[practice] reset failed', err);
    // The reason goes back: whoever asked holds the key, and is about to go on stage.
    return refuse(500, 'RESET_FAILED', err instanceof Error ? err.message : String(err));
  }
}

// ---------------------------------------------------------------------------
// The start
// ---------------------------------------------------------------------------

/** Fill an empty database: the island, one shop, one reward, one quest that gives it, three ways in. */
export function seedPractice(db: DB, password: string, now = new Date()): { shopId: string; shopName: string } {
  return transact(db, () => {
    openArea(db, 'koh-sichang', now);

    // The quest's own host reviews it, and writes a dated activity for the administrator to approve.
    const { host_id: host } = row<{ host_id: string }>(db.prepare('SELECT host_id FROM quests WHERE id = ?').get(PRACTICE_QUEST))!;
    db.prepare('UPDATE hosts SET api_key_hash = ? WHERE id = ?').run(hashApiKey(password), host);
    setHostCampus(db, host, 'koh-sichang');
    upsertAdmin(db, { username: PRACTICE_ADMIN, password, now });

    registerUser(db, { fullName: 'นักท่องเที่ยว (สมมติ)', email: VISITOR_EMAIL, phone: '0000000001', password, locale: 'th' }, now);
    const owner = registerUser(db, {
      fullName: 'เจ้าของร้าน (สมมติ)', email: SHOP_EMAIL, phone: '0000000002', password, locale: 'th',
      accountType: 'operator', businessName: SHOP_NAME, businessType: 'restaurant',
    }, now);
    // Signing up hands out a key, and nobody is holding these two.
    db.prepare('DELETE FROM device_keys').run();

    const quest = row<{ lat: number; lng: number }>(db.prepare('SELECT lat, lng FROM quests WHERE id = ?').get(PRACTICE_QUEST))!;
    const shop = saveShop(db, owner.userId, {
      name: SHOP_NAME, category: 'ร้านอาหาร', areaKey: 'koh-sichang', lat: quest.lat, lng: quest.lng,
      address: 'ที่อยู่สมมติ เกาะสีชัง', description: 'ร้านสำหรับซ้อมเดโม ไม่ใช่ร้านจริง', openingHours: '08:00-20:00',
    });
    const reward = saveShopReward(db, owner.userId, shop.id, { name: 'กาแฟเย็น 1 แก้ว (สมมติ)', costPoints: 100, valueTHB: 50 });
    setQuestCoupon(db, {
      questId: PRACTICE_QUEST, offerId: reward.id, expiresDays: 30, limit: COUPONS, fundedByOrg: null, shopAgreed: true,
    }, PRACTICE_ADMIN, now);

    return { shopId: shop.id, shopName: SHOP_NAME };
  });
}

// ---------------------------------------------------------------------------
// Who stays signed in across a reset
// ---------------------------------------------------------------------------

/**
 * The signed-in practice phones and console windows.
 *
 * Typing a password into three devices between two rounds is a minute nobody
 * has on stage. An anonymous phone is not here: it signs itself up again.
 *
 * NOBODY, ONCE THE PASSWORD HAS CHANGED. It is typed in front of people, and
 * changing it then resetting is how a stranger who read it is put out.
 */
export interface SignIns {
  phones: { email: string; keyHash: string; createdAt: string }[];
  consoles: { token: string; hostId: string; createdAt: string; expiresAt: string; reviewer: string | null }[];
}

export function signIns(db: DB, password: string): SignIns {
  const visitor = row<{ hash: string }>(db.prepare('SELECT password_hash AS hash FROM user_accounts WHERE email = ?').get(VISITOR_EMAIL));
  if (!verifyPassword(password, visitor?.hash ?? null)) return { phones: [], consoles: [] };
  return {
    phones: rows(db.prepare(
      `SELECT a.email, k.key_hash AS keyHash, k.created_at AS createdAt
         FROM device_keys k JOIN user_accounts a ON a.id = k.user_id
        WHERE k.revoked_at IS NULL AND a.email IN (?, ?)`,
    ).all(VISITOR_EMAIL, SHOP_EMAIL)),
    consoles: rows(db.prepare(
      `SELECT token, host_id AS hostId, created_at AS createdAt, expires_at AS expiresAt, reviewer FROM host_sessions`,
    ).all()),
  };
}

/** Put them back on a database `seedPractice` has just filled. Answers how many of each. */
export function restoreSignIns(db: DB, kept: SignIns): { phones: number; consoles: number } {
  return transact(db, () => {
    let phones = 0;
    let consoles = 0;
    for (const k of kept.phones) {
      phones += Number(db.prepare(
        'INSERT INTO device_keys (key_hash, user_id, label, created_at) SELECT ?, id, ?, ? FROM user_accounts WHERE email = ?',
      ).run(k.keyHash, 'Practice', k.createdAt, k.email).changes);
    }
    for (const s of kept.consoles) {
      consoles += Number(db.prepare(
        `INSERT INTO host_sessions (token, host_id, created_at, expires_at, reviewer)
         SELECT ?, id, ?, ?, ? FROM hosts WHERE id = ?`,
      ).run(s.token, s.createdAt, s.expiresAt, s.reviewer, s.hostId).changes);
    }
    return { phones, consoles };
  });
}

// ---------------------------------------------------------------------------
// The photographs
// ---------------------------------------------------------------------------

/** Written once into a bucket found empty. Only a bucket holding it is ever emptied. */
export const BUCKET_MARK = 'practice-bucket';

/** The slice of an R2 bucket this file uses. */
export interface PracticeBucket {
  head(key: string): Promise<unknown>;
  put(key: string, value: string): Promise<unknown>;
  delete(keys: string[]): Promise<void>;
  list(options: { cursor?: string }): Promise<{ objects: { key: string }[] } & ({ truncated: true; cursor: string } | { truncated: false })>;
}

/**
 * Take an empty bucket for practice.
 *
 * The tests hold the config to a bucket of its own; this is for the day
 * somebody deploys an edited copy. A bucket with photographs in it was
 * somebody's before this server was.
 */
export async function claimBucket(bucket: PracticeBucket): Promise<void> {
  if (await bucket.head(BUCKET_MARK)) return;
  const { objects, truncated } = await bucket.list({});
  if (truncated || objects.some((o) => o.key !== DRIFT_KEY)) {
    throw new Error('The upload bucket is not empty and is not marked for practice, so it will not be used.');
  }
  await bucket.put(BUCKET_MARK, 'ChivarGo practice server. Everything in this bucket is deleted on a reset.');
}

/** Delete every photograph, and answer how many there were. */
export async function emptyBucket(bucket: PracticeBucket): Promise<number> {
  if (!await bucket.head(BUCKET_MARK)) throw new Error('This bucket is not marked for practice, so nothing was deleted.');
  let deleted = 0;
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ cursor });
    const keys = page.objects.map((o) => o.key).filter((key) => key !== BUCKET_MARK && key !== DRIFT_KEY);
    if (keys.length > 0) await bucket.delete(keys);
    deleted += keys.length;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor !== undefined);
  return deleted;
}
