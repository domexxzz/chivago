/**
 * Arriving at a quest, as the app's "I'm at the site" button asks for it.
 *
 * On a quest that IS a walk the arrival also checks the visitor in at the
 * place where the walk ends. The app measures a walk between two place
 * check-ins and nowhere else (checkin-service.ts), so somebody who walked to
 * the palace and pressed the one button in front of them would otherwise have
 * had their walk go unmeasured, for want of a second button on another page.
 */

import { questWalk, type Fix, type QuestProgress } from '@chivago/core';
import { checkIn } from './checkin-service.ts';
import { row, transact, type DB } from './db.ts';
import { arriveAtQuest } from './quest-service.ts';

export function arriveOnQuest(
  db: DB, userId: string, questId: string, position: Fix | null, now = new Date(),
): QuestProgress {
  return transact(db, () => {
    const progress = arriveAtQuest(db, userId, questId, position, now);
    const code = row<{ code: string }>(db.prepare('SELECT code FROM quests WHERE id = ?').get(questId))?.code;
    const walk = code ? questWalk(code) : null;
    if (walk) checkIn(db, { userId, placeId: walk.toPlaceId, now, ...(position ?? {}) });
    return progress;
  });
}
