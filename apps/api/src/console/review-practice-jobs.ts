/**
 * The five made-up jobs a new reviewer practises on, and how an answer is
 * marked. The same five as the paper pack, with the same answers.
 *
 * They live here and nowhere else. No row is ever written for them, so there
 * is nothing for the queue, a ledger, a coupon or the island's results to
 * pick up by mistake. What a reviewer has answered so far travels in the
 * page's own address.
 */

import { SEED_QUESTS, isRejectionReasonKey, type RejectionReasonKey } from '@chivago/core';
import { geotagCheck, timingCheck, type ReviewItem, type ReviewPhoto } from '../review-service.ts';
import { line } from './review-practice-words.ts';

export type Answer = 'approve' | RejectionReasonKey;
/** 'reason': the right button, pressed for a reason that is not the best one. */
export type Mark = 'right' | 'reason' | 'wrong';

interface Lesson { right: Answer; because: ReturnType<typeof line>; lesson: ReturnType<typeof line> }
export interface PracticeJob extends Lesson { item: ReviewItem }

/** Minutes before the page is opened; null is a phone that kept nothing. */
interface Sample extends Lesson { arrived: number; taken: number | null; sent: number; distanceM: number | null }

const MINUTE = 60_000;
const QUEST_CODE = 'SG-12';
/** More than a day, so it is another date whatever the hour the page is opened. */
const A_DAY_BEFORE = 24 * 60 + 35;
/** Longer than any sample takes from arriving to being looked at. */
const LONGEST_JOB = 75;
const DAY_MS = 24 * 60 * MINUTE;
/** Bangkok is UTC+7 the whole year. The console prints every time there. */
const BANGKOK_MS = 7 * 60 * MINUTE;

const SAMPLES: readonly Sample[] = [
  {
    arrived: 42, taken: 27, sent: 25, distanceM: 14, right: 'no_work_shown',
    because: line(
      'ในรูปเป็นแก้วพลาสติกใช้ครั้งเดียว ไม่ใช่แก้วของตัวเอง',
      'The picture shows a single-use plastic cup, not their own.',
      '照片中是一次性塑料杯，不是自带的杯子。',
    ),
    lesson: line(
      'ตำแหน่งกับเวลาขึ้นจุดเขียวก็ยังไม่ผ่านได้ เครื่องไม่รู้ว่าในรูปคือแก้วอะไร คนต้องดูเอง',
      'Place and time can both be green and the job still fail. The machine cannot tell which cup it is; you can.',
      '地点和时间都是绿点，也可能不通过。机器分不清是什么杯子，要由您来看。',
    ),
  },
  {
    arrived: 50, taken: 36, sent: 34, distanceM: 23, right: 'approve',
    because: line(
      'เป็นแก้วใช้ซ้ำ ถ่ายในพื้นที่ และถ่ายหลังเช็กอิน',
      'A reusable cup, pictured at the site, after checking in.',
      '可重复使用的杯子，在现场拍摄，且在签到之后。',
    ),
    lesson: line(
      'ครบสามข้อแล้วอนุมัติได้เลย ไม่ต้องหาเหตุผลเพิ่ม',
      'When all three are true, approve. There is no need to look for more.',
      '三点都满足就可以通过，无需再找其他理由。',
    ),
  },
  {
    arrived: 70, taken: 30, sent: 6, distanceM: 1536, right: 'not_at_site',
    because: line(
      'รูปถ่ายห่างจากพื้นที่ภารกิจ 1,536 เมตร เกินระยะ 120 เมตรไปมาก',
      'The picture was taken 1,536 metres from the site, far past the 120 allowed.',
      '照片拍摄地点距任务现场 1,536 米，远超 120 米的范围。',
    ),
    lesson: line(
      'รูปที่ดูดีอาจถ่ายคนละที่ อ่านระยะใต้รูปทุกครั้ง',
      'A good picture can be from somewhere else. Read the distance under it every time.',
      '照片好看，也可能是在别处拍的。每次都要看照片下方的距离。',
    ),
  },
  {
    arrived: 33, taken: null, sent: 15, distanceM: null, right: 'approve',
    because: line(
      'เป็นแก้วใช้ซ้ำและอยู่ที่ร้าน จุดเทาแปลว่าเครื่องไม่มีข้อมูล ไม่ได้แปลว่าผิด',
      'A reusable cup, at a shop. A grey dot means the machine has nothing to read, not that something is wrong.',
      '可重复使用的杯子，在店里。灰点表示机器没有数据，并不代表有问题。',
    ),
    lesson: line(
      'โทรศัพท์หลายรุ่นตัดตำแหน่งกับเวลาออกจากรูปเอง อย่าไม่อนุมัติเพราะจุดเทาอย่างเดียว ให้ดูที่รูป',
      'Many phones strip the place and time by themselves. Never reject for a grey dot alone; judge the picture.',
      '许多手机会自动去掉照片的位置和时间。不要仅因灰点就不通过，请看照片判断。',
    ),
  },
  {
    arrived: 28, taken: 28 + A_DAY_BEFORE, sent: 13, distanceM: 18, right: 'wrong_day',
    because: line(
      'รูปถ่ายก่อนเช็กอินราวหนึ่งวัน จึงไม่ใช่รูปของวันที่ทำภารกิจ',
      'The picture was taken about a day before checking in, so it is not from the day of the quest.',
      '照片比签到早了约一天，因此不是任务当天拍的。',
    ),
    lesson: line(
      'เทียบวันที่ใต้รูปกับวันที่ส่ง ถ้าเครื่องบอกเป็นนาที 1,440 นาทีคือหนึ่งวัน',
      'Compare the date under the picture with the date it was sent. When the machine counts in minutes, 1,440 is a day.',
      '比较照片下方的日期和提交日期。机器以分钟计算时，1,440 分钟就是一天。',
    ),
  },
];

export const PRACTICE_COUNT = SAMPLES.length;

/**
 * The moment the samples count back from. Soon after midnight that is the
 * last minute of yesterday: otherwise a picture taken at 23:58 and sent at
 * 00:04 reads as two different days, which is what the fifth job teaches
 * people to turn down.
 */
function countedFrom(now: Date): number {
  const sinceMidnight = (now.getTime() + BANGKOK_MS) % DAY_MS;
  return sinceMidnight < LONGEST_JOB * MINUTE ? now.getTime() - sinceMidnight - MINUTE : now.getTime();
}

function itemFor(sample: Sample, index: number, now: Date): ReviewItem {
  const quest = SEED_QUESTS.find((q) => q.code === QUEST_CODE);
  if (!quest) throw new Error(`no quest ${QUEST_CODE} to practise on`);
  const from = countedFrom(now);
  const ago = (minutes: number): string => new Date(from - minutes * MINUTE).toISOString();
  const arrivedAt = ago(sample.arrived);
  const submittedAt = ago(sample.sent);
  const photo: ReviewPhoto = {
    id: `practice-${index + 1}`, url: `/media/practice/job-${index + 1}.webp`, lat: null, lng: null,
    takenAt: sample.taken === null ? null : ago(sample.taken), distanceM: sample.distanceM, locationFromFile: false,
  };
  return {
    proofId: photo.id, questId: quest.id, questCode: quest.code,
    questName: quest.name.en, questNameTh: quest.name.th, questWhere: quest.where.en, questWhereTh: quest.where.th,
    rewardPoints: quest.rewardPoints, rewardCurrency: quest.rewardCurrency, rewardExp: quest.rewardExp ?? quest.rewardPoints,
    geofenceRadiusM: quest.geofenceRadiusM, userId: photo.id, submittedAt, weightKg: null, photos: [photo],
    // The first two are worked out by the same code as a real job's.
    checks: [
      geotagCheck([photo], quest.geofenceRadiusM), timingCheck([photo], arrivedAt),
      { key: 'reuse', status: 'pass', detailKey: 'reuseNone', params: {} },
      { key: 'source', status: 'unknown', detailKey: 'sourceNone', params: {} },
    ],
    waitingHours: (now.getTime() - Date.parse(submittedAt)) / (60 * MINUTE), overdue: false, priorRejections: 0, priorApprovals: 0, arrivedAt, partyPresent: [], assist: null,
  };
}

export const practiceJobs = (now: Date): PracticeJob[] => SAMPLES.map((sample, i) => ({
  item: itemFor(sample, i, now), right: sample.right, because: sample.because, lesson: sample.lesson,
}));

const isAnswer = (v: string): v is Answer => v === 'approve' || isRejectionReasonKey(v);

/** What the address says was answered so far. Null when it holds anything else. */
export function readGiven(text: string | undefined): Answer[] | null {
  if (!text) return [];
  const given = text.split('.');
  return given.length <= PRACTICE_COUNT && given.every(isAnswer) ? given : null;
}

export const writeGiven = (given: readonly Answer[]): string => given.join('.');

function markFor(answer: Answer, right: Answer): Mark {
  if (answer === right) return 'right';
  return answer === 'approve' || right === 'approve' ? 'wrong' : 'reason';
}

export const marksFor = (given: readonly Answer[], jobs: readonly PracticeJob[]): Mark[] =>
  given.map((answer, i) => markFor(answer, jobs[i]!.right));
