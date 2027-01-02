/**
 * What else is waiting on this person, apart from proofs: one number a desk.
 *
 * The team had nine desks and no page that said which of them had somebody in
 * it, so finding out meant opening all nine. Counts only, and only the ones
 * that are not empty - a wall of noughts is how the one that matters is missed.
 */

import type { Localised } from '@chivago/core';
import { pendingEvidenceForHost } from '../activity-verification-service.ts';
import { boatsWaiting } from '../boat-desk-service.ts';
import type { DB } from '../db.ts';
import { row } from '../db.ts';
import { hostQuestsToReview } from '../host-quest-service.ts';
import type { HostSession } from '../host-auth.ts';
import { pendingApplications } from '../operator-application-service.ts';
import { moderationCounts } from '../place-review-service.ts';
import { pendingScrapBuyers } from '../scrap-buyer-service.ts';
import type { ConsoleArt } from './console-art.ts';

export interface Waiting {
  key: string; href: string; art: ConsoleArt; label: Localised; count: number;
  /** The list behind it is read up to a limit, and this is the limit: there may be more. */
  isFull?: boolean;
}

/** Both lists that are read rather than counted stop here (their own LIMITs). */
const READ_AT_ONCE = 50;

const count = (db: DB, sql: string): number => row<{ n: number }>(db.prepare(sql).get())?.n ?? 0;

const pendingGuides = (db: DB): number =>
  count(db, "SELECT COUNT(*) AS n FROM local_shops WHERE service_type = 'guide' AND guide_status = 'pending'");
const reportedShopReviews = (db: DB): number =>
  count(db, "SELECT COUNT(*) AS n FROM local_shop_review_reports WHERE status = 'pending'");
const reportedPlaceReviews = (db: DB): number => {
  const { appeals, reported } = moderationCounts(db);
  return appeals + reported;
};

export function waitingFor(db: DB, session: HostSession): Waiting[] {
  const own: Waiting[] = [{
    key: 'adventure', href: '/console/adventure/reviews', art: 'map', count: pendingEvidenceForHost(db, session.hostId).length,
    label: { th: 'หลักฐานจากสถานที่', en: 'Evidence from places', zh: '地点证据' },
  }];
  const isTeam = session.role === 'moderator' || session.role === 'admin';
  const team: Waiting[] = !isTeam ? [] : [
    { key: 'questDesk', href: '/console/quest-desk', art: 'community', count: hostQuestsToReview(db, session.hostId).length, label: { th: 'กิจกรรมรออนุมัติ', en: 'Activities to approve', zh: '待批准的活动' } },
    { key: 'applications', href: '/console/applications', art: 'pin', count: pendingApplications(db).length, label: { th: 'ร้านที่ขอเข้าร่วม', en: 'Businesses asking to join', zh: '申请加入的商家' } },
    { key: 'guides', href: '/console/guides', art: 'person', count: pendingGuides(db), label: { th: 'ไกด์รออนุมัติ', en: 'Guides to approve', zh: '待批准的导游' } },
    { key: 'boatChecks', href: '/console/boat-checks', art: 'boat', count: boatsWaiting(db).length, label: { th: 'เรือรอตรวจ', en: 'Boats to check', zh: '待核实的船只' } },
    { key: 'scrapBuyers', href: '/console/scrap-buyers', art: 'leaf', count: pendingScrapBuyers(db).length, label: { th: 'ผู้รับซื้อของเก่ารอตอบ', en: 'Scrap buyers waiting', zh: '等待回复的收购者' } },
    { key: 'moderation', href: '/console/reviews', art: 'scroll', count: reportedPlaceReviews(db), label: { th: 'รีวิวสถานที่ที่ถูกแจ้ง', en: 'Reported place reviews', zh: '被举报的地点评价' } },
    { key: 'shopReviews', href: '/console/shop-reviews', art: 'ticket', count: reportedShopReviews(db), label: { th: 'รีวิวร้านที่ถูกแจ้ง', en: 'Reported shop reviews', zh: '被举报的商家评价' } },
  ];
  return [...own, ...team]
    .filter((w) => w.count > 0)
    .map((w) => ({ ...w, isFull: (w.key === 'adventure' || w.key === 'questDesk') && w.count >= READ_AT_ONCE }));
}
