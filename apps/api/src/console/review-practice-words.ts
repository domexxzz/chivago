/**
 * Every word of the practice pages that the real review page does not
 * already say. Thai first, as the rest of the console is written.
 *
 * Chinese is a draft nobody who reads it has checked, like the console's own.
 */

import type { Localised } from '@chivago/core';

type Line = Localised & { zh: string };
export const line = (th: string, en: string, zh: string): Line => ({ th, en, zh });

export const PRACTICE_PATH = '/console/practice';

export const PRACTICE_WORDS = {
  title: line('ฝึกตรวจงาน', 'Practise reviewing', '审核练习'),
  offer: line(
    'ยังไม่เคยตรวจงาน ลองกับงานสมมติ 5 งานก่อน',
    'New to reviewing? Try five made-up jobs first.',
    '第一次审核？先用五份虚构任务练习。',
  ),
  intro: line(
    'งานสมมติ 5 งาน หน้าจอเหมือนงานจริง ตัดสินเสร็จแล้วเห็นเฉลยพร้อมเหตุผลทันที',
    'Five made-up jobs on the same page as a real one. Decide, and the answer comes with its reason straight away.',
    '五份虚构的任务，页面与真实任务相同。做出决定后，立即看到答案和理由。',
  ),
  nothingKept: line(
    'ไม่มีใครได้แต้มหรือคูปอง ไม่เข้าคิวงานจริง ไม่นับในผลของเกาะ และระบบไม่เก็บคะแนนของคุณ',
    'Nobody gets points or a coupon, nothing enters the real queue or the island’s results, and your score is not kept.',
    '不会有人获得积分或优惠券，不进入真实队列，也不计入岛屿成果，系统不保存您的得分。',
  ),
  ruleHeading: line('งานพกแก้วไปเองผ่านเมื่อครบสามข้อ', 'A cup job passes when all three are true', '自带水杯任务需同时满足三点才算通过'),
  rules: [
    line('เครื่องดื่มอยู่ในแก้วหรือขวดที่ใช้ซ้ำได้', 'The drink is in a cup or bottle that can be used again', '饮料装在可重复使用的杯子或水瓶里'),
    line('ถ่ายในพื้นที่ภารกิจ', 'The picture was taken at the quest site', '照片在任务现场拍摄'),
    line('ถ่ายวันเดียวกับที่ทำภารกิจ', 'The picture was taken on the day of the quest', '照片在任务当天拍摄'),
  ],
  start: line('เริ่มงานแรก', 'Start the first job', '开始第一份任务'),
  jobOf: line('งานฝึก {n} จาก {all}', 'Practice job {n} of {all}', '练习任务 {n}，共 {all} 份'),
  madeUp: line(
    'งานนี้สมมติขึ้น รูปวาดด้วยคอมพิวเตอร์ กดปุ่มไหนก็ไม่มีอะไรถูกส่งออกไป',
    'This job is made up and its picture was drawn by computer. Nothing is sent, whichever button you press.',
    '此任务为虚构，图片由电脑绘制。无论按哪个按钮，都不会发送任何内容。',
  ),
  needReason: line(
    'เลือกเหตุผลก่อน แล้วกดไม่อนุมัติอีกครั้ง งานจริงเขียนข้อความแทนได้ แต่งานฝึกต้องเลือกจากรายการ',
    'Choose a reason, then press Reject again. On a real job a note will do instead, but practice needs one from the list.',
    '请先选择理由，再按“不通过”。真实任务可以改为留言，但练习必须从列表中选择。',
  ),
  right: line('ตรงกับเฉลย', 'That is right', '与答案一致'),
  reason: line('ตัดสินถูก แต่มีเหตุผลที่ตรงกว่า', 'Right button, but another reason fits better', '决定正确，但有更贴切的理由'),
  wrong: line('ยังไม่ตรงกับเฉลย', 'Not what the answer says', '与答案不一致'),
  yours: line('คุณตอบ', 'You answered', '您的选择'),
  answer: line('เฉลย', 'The answer', '答案'),
  because: line('เพราะ', 'Because', '原因'),
  lesson: line('จำไว้ใช้กับงานจริง', 'Keep this for real jobs', '用于真实任务的要点'),
  approve: line('อนุมัติ', 'Approve', '通过'),
  reject: line('ไม่อนุมัติ ({why})', 'Reject ({why})', '不通过（{why}）'),
  next: line('งานถัดไป', 'Next job', '下一份任务'),
  seeScore: line('ดูผลรวม', 'See how you did', '查看总结果'),
  score: line('ตรงกับเฉลย {right} จาก {all} งาน', '{right} of {all} jobs right', '{all} 份任务中答对 {right} 份'),
  allRight: line(
    'พร้อมตรวจงานจริงแล้ว งานจริงงานแรกลองตรวจกับเพื่อนร่วมทีมสักงาน',
    'You are ready for real jobs. Review the first one with somebody from your team.',
    '您可以审核真实任务了。第一份建议和同事一起审核。',
  ),
  notAllRight: line(
    'กดดูเฉลยของงานที่ยังไม่ตรง แล้วลองใหม่ได้เลย',
    'Open the answers you missed, then try again.',
    '请查看答错任务的答案，然后再试一次。',
  ),
  writeDown: line(
    'ระบบไม่ได้เก็บคะแนนนี้ ถ้าต้องใช้ให้จดไว้ก่อนปิดหน้า',
    'This score is not kept. Write it down before you close the page if you need it.',
    '系统不保存此得分。如需使用，请在关闭页面前记下。',
  ),
  seeAnswer: line('ดูเฉลย', 'See the answer', '查看答案'),
  moreHeading: line('อีกสามเรื่องที่ไม่มีในงานฝึก', 'Three more things the practice leaves out', '练习未包含的三种情况'),
  more: [
    line(
      'รูปมืดจนมองไม่ออกว่าเป็นแก้วอะไร ไม่อนุมัติ เพราะภาพไม่เพียงพอต่อการตรวจสอบ',
      'Too dark to see what the cup is: reject, not enough photos to verify the work.',
      '照片太暗，看不清是什么杯子：不通过，照片不足以验证工作。',
    ),
    line(
      'ช่อง “เคยส่งภาพนี้มาก่อนหรือไม่” ขึ้นจุดแดง ไม่อนุมัติ เพราะซ้ำกับหลักฐานที่ส่งมาก่อน',
      'A red dot at the check for a picture sent before: reject, it repeats an earlier submission.',
      '“是否曾提交过此照片”显示红点：不通过，与之前提交的证据重复。',
    ),
    line(
      'คนส่งเป็นคนในครอบครัวหรือเป็นตัวคุณเอง ให้คนอื่นในทีมตรวจแทน',
      'Sent by your own family, or by you: let somebody else on the team review it.',
      '提交者是您的家人或您本人：请让团队中的其他人审核。',
    ),
  ],
  again: line('ทำใหม่ตั้งแต่งานแรก', 'Start again from the first job', '从第一份任务重新开始'),
  toQueue: line('ไปที่คิวงานจริง', 'Go to the real queue', '前往真实队列'),
} satisfies Record<string, Line | Line[]>;
