/**
 * What is counted about a Local Picks card, and who may read it.
 *
 * A pick is not a shop. It is a line in the team's survey of the island, most
 * of them for businesses that have never opened this app, so it has no owner
 * to ask and no row in `local_shops`. What it does have is the most visible
 * place on the island's screen, and until this nothing there was counted.
 *
 * The rules are the shop counter's (`local-business-service.ts`): one row per
 * day and kind, never one per tap; how many, never who; and the owner trying
 * their own button is not a customer. What differs is who is asking. The list
 * is read by people with no account, so the tap arrives with no name on it -
 * which is why the id is checked against the list itself, and why the only
 * way a shop gets to read a card's numbers is the team saying the card is
 * theirs.
 */
import {
  LOCAL_PICK_TAP_KINDS, localPickIds, localPickName, type LocalPickTapKind, type LocalPickTaps,
} from '@chivago/core';

import { type DB, row, rows, transact } from './db.ts';
import { STATS_WINDOW_DAYS, ShopError, dayOf, statsSince } from './local-business-service.ts';

const isTapKind = (kind: unknown): kind is LocalPickTapKind =>
  (LOCAL_PICK_TAP_KINDS as readonly unknown[]).includes(kind);

const noTaps = (): LocalPickTaps => ({ phone: 0, route: 0, page: 0 });

function requirePick(pickId: string): void {
  if (localPickName(pickId) === null) throw new ShopError('NOT_FOUND', 'ไม่พบรายการนี้ใน Local Picks', 404);
}

export interface LocalPickTap { pickId: string; kind: LocalPickTapKind }

/** A tap on a card and a button that exist, or a refusal. Nothing past here has to doubt either. */
export function localPickTap(pickId: string, kind: unknown): LocalPickTap {
  requirePick(pickId);
  if (!isTapKind(kind)) throw new ShopError('INVALID_KIND', 'ชนิดการกดไม่ถูกต้อง', 400);
  return { pickId, kind };
}

/** Add one to today's count. `viewer` is null for a visitor with no account, and they count. */
export function recordLocalPickTap(db: DB, { pickId, kind }: LocalPickTap, viewer: string | null, when = new Date()): void {
  if (viewer !== null && ownerOf(db, pickId) === viewer) return;
  db.prepare(
    `INSERT INTO local_pick_daily_stats(pick_id, day, kind, count) VALUES(?, ?, ?, 1)
     ON CONFLICT(pick_id, day, kind)
     DO UPDATE SET count = local_pick_daily_stats.count + 1`,
  ).run(pickId, dayOf(when), kind);
}

function ownerOf(db: DB, pickId: string): string | null {
  return row<{ owner_id: string }>(db.prepare(
    `SELECT s.owner_id FROM local_pick_shops p JOIN local_shops s ON s.id = p.shop_id WHERE p.pick_id = ?`,
  ).get(pickId))?.owner_id ?? null;
}

/** Taps per pick over the window. A pick nobody tapped is absent. */
function tapsSince(db: DB, since: string): ReadonlyMap<string, LocalPickTaps> {
  const counted = rows<{ pick_id: string; kind: string; n: number }>(db.prepare(
    `SELECT pick_id, kind, SUM(count) AS n FROM local_pick_daily_stats
     WHERE day >= ? GROUP BY pick_id, kind`,
  ).all(since));
  return counted.reduce((taps, { pick_id: id, kind, n }) => (
    isTapKind(kind) ? taps.set(id, { ...(taps.get(id) ?? noTaps()), [kind]: n }) : taps
  ), new Map<string, LocalPickTaps>());
}

/**
 * The card's numbers for a shop's own panel, or null when the team has not
 * said which card is theirs. Null and not zeros: "nobody tapped" is a claim
 * about a card, and there is no card here to make it about.
 *
 * It checks no permission. The caller has already been through `shopStats`,
 * which refuses anybody but the owner.
 */
export function localPickTapsForShop(db: DB, shopId: string, now = new Date()): LocalPickTaps | null {
  const link = row<{ pick_id: string }>(
    db.prepare('SELECT pick_id FROM local_pick_shops WHERE shop_id = ?').get(shopId),
  );
  return link ? tapsSince(db, statsSince(now)).get(link.pick_id) ?? noTaps() : null;
}

export interface LocalPickRow {
  pickId: string;
  /** Null for a card that has left the list and is still tied to a shop. */
  name: string | null;
  taps: LocalPickTaps;
  shopId: string | null;
  shopName: string | null;
}

export interface LocalPickReport {
  windowDays: number;
  since: string;
  picks: LocalPickRow[];
  /** The island's shops with no card yet: a shop's id is shown nowhere in the app, and a tie needs one. */
  untiedShops: { id: string; name: string }[];
}

/** Every card on the list with its numbers and whose it is, for the team. */
export function localPickReport(db: DB, now = new Date()): LocalPickReport {
  const since = statsSince(now);
  const taps = tapsSince(db, since);
  const links = new Map(rows<{ pick_id: string; shop_id: string; name: string }>(db.prepare(
    `SELECT p.pick_id, p.shop_id, s.name FROM local_pick_shops p JOIN local_shops s ON s.id = p.shop_id`,
  ).all()).map((link) => [link.pick_id, link] as const));
  /*
    An id is made from the business's name in the survey, so correcting a name
    moves it. A tie to the old id would hold the shop where nobody could see
    why, so it is listed until it is undone.
  */
  const leftTheList = [...links.keys()].filter((pickId) => localPickName(pickId) === null);
  return {
    windowDays: STATS_WINDOW_DAYS,
    since,
    picks: [...localPickIds(), ...leftTheList].map((pickId) => ({
      pickId,
      name: localPickName(pickId),
      taps: taps.get(pickId) ?? noTaps(),
      shopId: links.get(pickId)?.shop_id ?? null,
      shopName: links.get(pickId)?.name ?? null,
    })),
    untiedShops: rows<{ id: string; name: string }>(db.prepare(
      `SELECT id, name FROM local_shops WHERE area_key = 'koh-sichang'
       AND id NOT IN (SELECT shop_id FROM local_pick_shops) ORDER BY name`,
    ).all()),
  };
}

/**
 * The team saying whose card this is, or (null) that it is nobody's.
 *
 * Moving a card from one shop to another takes two steps on purpose. The
 * second shop would start reading numbers the first was reading yesterday, and
 * that should not be possible to do by mistyping one id.
 */
export function linkLocalPick(db: DB, pickId: string, shopId: unknown, now = new Date()): { pickId: string; shopId: string | null } {
  // Before the id is checked: a card that left the list must still be possible to untie.
  if (shopId === null) {
    db.prepare('DELETE FROM local_pick_shops WHERE pick_id = ?').run(pickId);
    return { pickId, shopId: null };
  }
  requirePick(pickId);
  if (typeof shopId !== 'string' || !shopId.trim()) {
    throw new ShopError('BAD_REQUEST', 'ต้องระบุ shopId หรือส่ง null เพื่อยกเลิก', 400);
  }
  const wanted = shopId.trim();
  return transact(db, () => {
    if (!row(db.prepare('SELECT id FROM local_shops WHERE id = ?').get(wanted))) {
      throw new ShopError('NOT_FOUND', 'ไม่พบร้านค้า', 404);
    }
    const ties = rows<{ pick_id: string; shop_id: string }>(
      db.prepare('SELECT pick_id, shop_id FROM local_pick_shops WHERE pick_id = ? OR shop_id = ?').all(pickId, wanted),
    );
    if (ties.some((tie) => tie.pick_id !== pickId || tie.shop_id !== wanted)) {
      throw new ShopError('ALREADY_LINKED', 'รายการหรือร้านนี้ผูกไว้แล้ว ยกเลิกอันเดิมก่อน', 409);
    }
    if (ties.length === 0) {
      db.prepare('INSERT INTO local_pick_shops(pick_id, shop_id, linked_at) VALUES(?, ?, ?)')
        .run(pickId, wanted, now.toISOString());
    }
    return { pickId, shopId: wanted };
  });
}
