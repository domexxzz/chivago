/**
 * Every word of the sample that the real pages do not already say.
 *
 * Chinese is a draft nobody who reads it has checked, like the console's own.
 */

import { line } from './review-practice-words.ts';

export const SAMPLE_PATH = '/console/sample';

export const SAMPLE_WORDS = {
  title: line('ดูตัวอย่าง', 'See a sample', '查看示例'),
  offer: line('ดูตัวอย่างตอนมีงานเข้า', 'See this page with work in it', '查看有任务时的页面'),
  offerHint: line('งาน รูป และประวัติ เป็นข้อมูลสมมติทั้งหมด', 'Jobs, pictures and history, all made up', '任务、照片和记录均为虚构'),
  band: line('ตัวอย่าง ข้อมูลสมมติทั้งหมด', 'Sample. Everything here is made up', '示例，内容均为虚构'),
  leave: line('กลับหน้าจริง', 'Back to the real page', '返回真实页面'),
  jobs: line('งานรอตรวจ', 'Waiting', '待审核'),
  history: line('ประวัติ', 'History', '历史记录'),
  coupons: line('คูปอง', 'Coupons', '优惠券'),
  approved: line(
    'ถ้าเป็นงานจริง คนส่งจะได้ {reward} ตรงนี้เป็นตัวอย่าง จึงไม่มีอะไรถูกบันทึก',
    'On a real job the sender would now have {reward}. This is a sample, so nothing was kept.',
    '若为真实任务，提交者将获得 {reward}。这是示例，未保存任何内容。',
  ),
  needReason: line(
    'เลือกเหตุผลหรือเขียนข้อความก่อน แล้วกดไม่อนุมัติอีกครั้ง',
    'Choose a reason or write a note first, then press Reject again.',
    '请先选择理由或填写留言，再点击不通过。',
  ),
  rejected: line(
    'ถ้าเป็นงานจริง คนส่งจะเห็นเหตุผลที่คุณให้ในแอป ตรงนี้เป็นตัวอย่าง จึงไม่มีอะไรถูกบันทึก',
    'On a real job the sender would now see your reason in the app. This is a sample, so nothing was kept.',
    '若为真实任务，提交者会在应用中看到您给出的理由。这是示例，未保存任何内容。',
  ),
  couponsLead: line(
    'ของรางวัลที่ร้านแจกให้คนทำภารกิจผ่าน และจำนวนที่ร้านกดรับแล้ว',
    'What shops give to people whose quest was approved, and how many each shop has taken back.',
    '商家送给任务通过者的奖励，以及商家已核销的数量。',
  ),
  tryIt: line('ลองตัดสินเองพร้อมเฉลย 5 งาน', 'Try deciding five jobs, with answers', '试审五项任务并查看答案'),
} as const;
