import { creatorBrief, type Bilingual } from '@chivago/core';

export interface SichangPilotBrief {
  code: string;
  /** A filming brief, not one of the island pilot's: the panel must not call it one. */
  creator?: boolean;
  summary: Bilingual;
  requirements: Bilingual[];
  note?: Bilingual;
  /**
   * On a quest that is a walk: the check-in it starts with, offered on the quest's own page.
   * `spent` is for somebody already checked in where it ends, which a place takes once a day.
   */
  start?: { press: Bilingual; why: Bilingual; done: Bilingual; spent: Bilingual };
}

/**
 * User-facing pilot criteria transcribed from the signed-off Thai pilot pack.
 *
 * These sit above the server-owned quest workflow as the evidence checklist.
 * GPS arrival and proof submission are checked by the API; the Koh Sichang
 * host reviews the submitted evidence against these criteria before EXP is
 * released. This keeps criteria visible without trusting a client-side tick.
 */
export const SICHANG_PILOT_BRIEFS: Record<string, SichangPilotBrief> = {
  'SG-01': {
    code: 'SG-01',
    summary: {
      en: 'Explore island stories through three places and a six-question quiz.',
      th: 'สำรวจเรื่องราวของเกาะผ่าน 3 จุด และตอบแบบทดสอบ 6 ข้อ',
      zh: '通过三个地点与六道题探索岛屿故事。',
    },
    requirements: [
      { en: 'Check in at 3 designated points', th: 'เช็กอินให้ครบ 3 จุดที่กำหนด', zh: '在 3 个指定地点签到' },
      { en: 'Answer at least 5 of 6 questions correctly', th: 'ตอบถูกอย่างน้อย 5 จาก 6 ข้อ', zh: '6 题中至少答对 5 题' },
    ],
  },
  'SG-02': {
    code: 'SG-02',
    summary: {
      en: 'Discover Koh Sichang flavours through a five-question food challenge.',
      th: 'ตามหารสชาติสีชังผ่านโจทย์อาหาร 5 ข้อ',
      zh: '通过五道美食题发现锡昌岛风味。',
    },
    requirements: [
      { en: 'Answer at least 4 of 5 questions correctly', th: 'ตอบถูกอย่างน้อย 4 จาก 5 ข้อ', zh: '5 题中至少答对 4 题' },
      { en: 'Verify one purchase', th: 'ยืนยันการซื้ออย่างน้อย 1 รายการ', zh: '核验至少 1 笔购买' },
    ],
  },
  'SG-03': {
    code: 'SG-03',
    summary: {
      en: 'Join a supervised island clean-up and submit verified participation.',
      th: 'ร่วมกิจกรรมเก็บขยะที่มีผู้ดูแล และยืนยันการเข้าร่วม',
      zh: '参加有监督的岛屿清洁活动并提交核验。',
    },
    requirements: [
      { en: 'Join a scheduled, supervised clean-up', th: 'เข้าร่วมกิจกรรมเก็บขยะตามรอบที่มีผู้ดูแล', zh: '参加按时段进行且有人监督的清洁活动' },
      { en: 'Have participation verified by the activity team', th: 'ให้ทีมกิจกรรมยืนยันการเข้าร่วม', zh: '由活动团队核验参与情况' },
    ],
    note: {
      en: 'The 0.5 kg and 2-category figures are pilot targets, not mandatory XP conditions.',
      th: 'ตัวเลข 0.5 กก. และ 2 ประเภทเป็นเป้าหมายทดลอง ไม่ใช่เงื่อนไขบังคับในการรับ EXP',
      zh: '0.5 公斤和 2 个类别是试点目标，并非获得 EXP 的强制条件。',
    },
  },
  'SG-04': {
    code: 'SG-04',
    summary: {
      en: 'Visit local shops and learn the stories behind Koh Sichang products.',
      th: 'เยี่ยมร้านท้องถิ่นและเรียนรู้เรื่องราวของดีเกาะสีชัง',
      zh: '走访本地商店，了解锡昌岛好物背后的故事。',
    },
    requirements: [
      { en: 'Visit 2 participating shops', th: 'เยี่ยมร้านที่ร่วมรายการ 2 ร้าน', zh: '走访 2 家参与商店' },
      { en: 'Answer both questions correctly', th: 'ตอบคำถามถูก 2 จาก 2 ข้อ', zh: '2 题全部答对' },
      { en: 'Verify one purchase', th: 'ยืนยันการซื้ออย่างน้อย 1 รายการ', zh: '核验至少 1 笔购买' },
    ],
  },
  'SG-05': {
    code: 'SG-05',
    summary: {
      en: 'Complete a verified low-impact island route and a two-question check.',
      th: 'เดินทางตามเส้นทางเที่ยวเกาะอย่างใส่ใจที่ตรวจสอบแล้ว พร้อมตอบคำถาม 2 ข้อ',
      zh: '完成已核验的低影响环岛路线，并完成两道题。',
    },
    requirements: [
      { en: 'Complete 1 verified route', th: 'ทำเส้นทางที่ตรวจสอบแล้วให้ครบ 1 เส้นทาง', zh: '完成 1 条已核验路线' },
      { en: 'Answer both questions correctly', th: 'ตอบคำถามถูก 2 จาก 2 ข้อ', zh: '2 题全部答对' },
    ],
    note: {
      en: 'The route must be checked before this pilot can open.',
      th: 'ต้องตรวจสอบเส้นทางก่อนจึงจะเปิดทดลองเควสนี้ได้',
      zh: '路线须先完成核验，方可开放此试点任务。',
    },
  },
  'SG-12': {
    code: 'SG-12',
    summary: {
      en: 'Order a drink in your own cup or bottle instead of a single-use cup.',
      th: 'สั่งเครื่องดื่มใส่แก้วหรือขวดของคุณเอง แทนแก้วใช้ครั้งเดียว',
      zh: '用自己的杯子或水瓶装饮料，不用一次性杯子。',
    },
    requirements: [
      { en: 'Ask the shop first if it can fill your own cup', th: 'ถามร้านก่อนว่าใส่แก้วของคุณให้ได้ไหม', zh: '先询问店家能否用你自己的杯子装' },
      { en: 'Photograph the filled cup at the shop, with nobody’s face in it', th: 'ถ่ายรูปแก้วที่ใส่เครื่องดื่มแล้วที่ร้าน โดยไม่ให้ติดหน้าใคร', zh: '在店里拍下装好饮料的杯子，不要拍到他人的脸' },
      { en: 'Send it from the shop row, 10 minutes or more after you press “I’m at the site”', th: 'ส่งรูปขณะยังอยู่ในย่านร้าน หลังกด “ฉันถึงพื้นที่แล้ว” อย่างน้อย 10 นาที', zh: '点“我已到达现场”至少 10 分钟后，在这条街上提交照片' },
    ],
    note: {
      en: 'Any shop on the row, and it may say no. No shop has signed up for this quest yet.',
      th: 'ใช้ร้านไหนในย่านนี้ก็ได้ และร้านปฏิเสธได้ ตอนนี้ยังไม่มีร้านที่ตกลงเข้าร่วมภารกิจนี้',
      zh: '这条街上的任何店家都可以，店家也可以拒绝。目前还没有店家确认参加此任务。',
    },
  },
  'SG-13': {
    code: 'SG-13',
    summary: {
      en: 'Walk about 2 km from Tha Lang pier to Phra Chudadhuj Palace instead of taking a ride.',
      th: 'เดินจากท่าล่างไปพระจุฑาธุชราชฐาน ราว 2 กม. แทนการนั่งรถ',
      zh: '从塔朗码头步行约 2 公里到朱他突王宫，不乘车。',
    },
    requirements: [
      { en: 'Join, then press “Check in at Tha Lang pier” on this page as you set off', th: 'เข้าร่วมแล้ว กด “เช็กอินที่ท่าล่าง” ในหน้านี้ตอนออกเดิน', zh: '加入任务后，出发时点本页的“在塔朗码头签到”' },
      { en: 'Walk to the palace within 4 hours of that check-in, then press “I’m at the site” here, which also checks you in there', th: 'เดินถึงพระราชวังภายใน 4 ชั่วโมงหลังเช็กอิน แล้วกด “ฉันถึงพื้นที่แล้ว” ในหน้านี้ ซึ่งนับเป็นการเช็กอินที่นั่นด้วย', zh: '签到后 4 小时内步行到王宫，然后在本页点“我已到达现场”，同时完成王宫签到' },
      { en: 'Photograph the place, and send it once you have been there 10 minutes', th: 'ถ่ายรูปสถานที่ แล้วส่งได้หลังไปถึง 10 นาที', zh: '拍一张现场照片，到达 10 分钟后即可提交' },
    ],
    note: {
      en: 'Go in daylight, out of the midday heat. Carry water and keep to the edge of the road. Nobody has surveyed its street lights yet. A place takes one check-in a day, so if you checked in at the pier earlier, the 4 hours run from then.',
      th: 'เดินตอนที่ยังมีแสงและเลี่ยงแดดเที่ยง พกน้ำและเดินชิดขอบถนน ไฟถนนช่วงนี้ยังไม่มีใครสำรวจ แต่ละที่เช็กอินได้วันละครั้ง ถ้าเช็กอินท่าล่างไว้ก่อนแล้ว 4 ชั่วโมงจะนับจากตอนนั้น',
      zh: '请在白天前往，避开正午高温。带好饮水，靠路边行走。这段路的路灯尚未勘察。每个地点每天只能签到一次；如果之前已在码头签到，4 小时从那时算起。',
    },
    start: {
      press: { en: 'Check in at Tha Lang pier', th: 'เช็กอินที่ท่าล่าง', zh: '在塔朗码头签到' },
      why: { en: 'Press it at the pier, before you set off. Your walk is measured from there.', th: 'กดตอนอยู่ที่ท่าเรือก่อนออกเดิน แอปจะวัดการเดินจากจุดนั้น', zh: '出发前在码头点击。步行距离从那里开始计算。' },
      done: {
        en: 'Checked in at Tha Lang pier today. Reach the palace within 4 hours of that, then press the button below. If they have passed, start again tomorrow.',
        th: 'วันนี้เช็กอินที่ท่าล่างแล้ว เดินให้ถึงพระราชวังภายใน 4 ชั่วโมงนับจากตอนนั้น แล้วกดปุ่มข้างล่าง ถ้าเกินเวลา พรุ่งนี้เริ่มใหม่ได้',
        zh: '今天已在塔朗码头签到。请在签到后 4 小时内到达王宫，再点下方按钮。如果已超过，请明天重新开始。',
      },
      spent: {
        en: 'Already checked in at the palace today. If you have just walked there, press the button below. If you have not walked yet, start tomorrow: a place takes one check-in a day, so a walk now could not be measured.',
        th: 'วันนี้เช็กอินที่พระราชวังแล้ว ถ้าเพิ่งเดินมาถึง กดปุ่มข้างล่างได้เลย ถ้ายังไม่ได้เดิน ให้เริ่มพรุ่งนี้ เพราะแต่ละที่เช็กอินได้วันละครั้ง เดินตอนนี้แอปจะวัดให้ไม่ได้',
        zh: '今天已在王宫签到。如果刚步行到达，请点下方按钮。如果还没有走，请明天再开始：每个地点每天只能签到一次，现在步行无法计入。',
      },
    },
  },
};

export function sichangPilotBrief(code: string): SichangPilotBrief | null {
  const creator = creatorBrief(code);
  // A creator brief is its own checklist: the shots are what the host reviews.
  if (creator) {
    return {
      code: creator.code, creator: true, summary: creator.caption, requirements: [...creator.shots], note: creator.care,
    };
  }
  return SICHANG_PILOT_BRIEFS[code.toUpperCase()] ?? null;
}
