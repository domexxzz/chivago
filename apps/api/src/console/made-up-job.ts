/**
 * One made-up job in the shape of a real one, for the pages that show some:
 * the practice (review-practice-jobs.ts) and the sample (sample-data.ts).
 *
 * Nothing it returns is ever written down. The first two checks are worked
 * out by the same code as a real job's, so a made-up job cannot say something
 * a real one would not.
 */

import { SEED_QUESTS } from '@chivago/core';
import { geotagCheck, SLA_HOURS, timingCheck, type ReviewCheck, type ReviewItem, type ReviewPhoto } from '../review-service.ts';

export const MINUTE = 60_000;

/** Minutes before the page is opened; null is a phone that kept nothing. */
export interface MadeUpPhoto { url: string; taken: number | null; distanceM: number | null }
export interface MadeUpJob {
  id: string;
  questCode: string;
  photos: readonly MadeUpPhoto[];
  arrived: number;
  sent: number;
  /** A check only some quests have, shown after the first two. */
  extraCheck?: ReviewCheck;
  priorApprovals?: number;
  priorRejections?: number;
  partyPresent?: readonly string[];
}

/** `from` is the moment the minutes count back from; `now` is when the page is opened. */
export function madeUpItem(job: MadeUpJob, now: Date, from: number = now.getTime()): ReviewItem {
  const quest = SEED_QUESTS.find((q) => q.code === job.questCode);
  if (!quest) throw new Error(`no quest ${job.questCode} to make a job up from`);
  const ago = (minutes: number): string => new Date(from - minutes * MINUTE).toISOString();
  const arrivedAt = ago(job.arrived);
  const submittedAt = ago(job.sent);
  const photos = job.photos.map((photo, i): ReviewPhoto => ({
    id: `${job.id}-${i + 1}`, url: photo.url, lat: null, lng: null,
    takenAt: photo.taken === null ? null : ago(photo.taken), distanceM: photo.distanceM, locationFromFile: false,
  }));
  const waitingHours = (now.getTime() - Date.parse(submittedAt)) / (60 * MINUTE);
  return {
    proofId: job.id, questId: quest.id, questCode: quest.code,
    questName: quest.name.en, questNameTh: quest.name.th, questWhere: quest.where.en, questWhereTh: quest.where.th,
    rewardPoints: quest.rewardPoints, rewardCurrency: quest.rewardCurrency, rewardExp: quest.rewardExp ?? quest.rewardPoints,
    geofenceRadiusM: quest.geofenceRadiusM, userId: job.id, submittedAt, weightKg: null, photos,
    checks: [
      geotagCheck(photos, quest.geofenceRadiusM), timingCheck(photos, arrivedAt), ...(job.extraCheck ? [job.extraCheck] : []),
      { key: 'reuse', status: 'pass', detailKey: 'reuseNone', params: {} },
      { key: 'source', status: 'unknown', detailKey: 'sourceNone', params: {} },
    ],
    waitingHours, overdue: waitingHours > SLA_HOURS,
    priorRejections: job.priorRejections ?? 0, priorApprovals: job.priorApprovals ?? 0,
    arrivedAt, partyPresent: [...(job.partyPresent ?? [])], assist: null,
  };
}
