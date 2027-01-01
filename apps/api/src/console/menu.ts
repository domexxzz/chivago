/**
 * The console's menu, in one list: what is in it, in which group, for whom.
 *
 * It was 23 buttons of equal weight, in a row that wrapped. On a phone that is
 * half the screen before the first job - and most of them are not for the
 * person looking. Grouped here by the question somebody has, and each line
 * says what it is for, because "ESG" and "ทบทวนไฟล์" say nothing to an officer
 * who opened this page for the first time.
 *
 * The NAMES are the ones already printed on the reviewers' sheets. Change the
 * hint freely; change a name and the paper in somebody's hand is wrong.
 */

import type { Localised } from '@chivago/core';
import type { ConsoleArt } from './console-art.ts';
import { SAMPLE_PATH, SAMPLE_WORDS } from './sample-words.ts';
import type { Viewer } from './viewer.ts';

export type Seen = Pick<Viewer, 'canModerate' | 'canAdmin' | 'debrisDesk' | 'area'>;

export interface MenuItem {
  /** The page's `activeNav`, or a name of its own when it has none. */
  key: string;
  href: string;
  label: Localised;
  hint: Localised;
  show?: (who: Seen) => boolean;
  /** Opens beside the console: a public page, which has no way back. */
  outside?: boolean;
}

export interface MenuGroup { key: string; art: ConsoleArt; label: Localised; items: MenuItem[] }

const w = (th: string, en: string, zh: string): Localised => ({ th, en, zh });
const team = (who: Seen): boolean => who.canModerate;
const admin = (who: Seen): boolean => who.canAdmin;

export const QUEUE: MenuItem = {
  key: 'queue', href: '/console', label: w('คิวรอตรวจ', 'Queue', '队列'),
  hint: w('งานที่คนส่งมา รอคุณเปิดดูรูป', 'Jobs people sent, waiting for you to look', '等待您查看照片的任务'),
};
const PRACTICE: MenuItem = {
  key: 'practice', href: '/console/practice', label: w('ฝึกตรวจงาน', 'Practise reviewing', '练习审核'),
  hint: w('งานสมมติ 5 งาน ไม่มีอะไรถูกบันทึก', 'Five made-up jobs, nothing is kept', '五个虚构任务，不会保存'),
};
const SAMPLE: MenuItem = {
  key: 'sample', href: SAMPLE_PATH, label: SAMPLE_WORDS.title,
  hint: w('หน้าตาตอนมีงานเข้า ข้อมูลสมมติทั้งหมด', 'What it looks like with work in it, all made up', '有任务时的样子，内容均为虚构'),
};
const ACTIVITIES: MenuItem = {
  key: 'questDesk', href: '/console/quest-desk', label: w('สร้างกิจกรรม', 'Write activities', '创建活动'),
  hint: w('ชวนคนมาร่วมงานที่มีวันและเวลา', 'Invite people to something with a date', '邀请大家参加有日期的活动'),
};
const HISTORY: MenuItem = {
  key: 'history', href: '/console/history', label: w('ประวัติ', 'History', '历史记录'),
  hint: w('งานที่ตัดสินไปแล้ว และใครเป็นคนตัดสิน', 'What was decided, and by whom', '已作出的决定及审核人'),
};
const COUPONS: MenuItem = {
  key: 'questCoupons', href: '/console/quest-coupons', label: w('คูปองภารกิจ', 'Quest coupons', '任务优惠券'),
  hint: w('ผูกของรางวัลของร้านกับภารกิจ', 'Tie a shop’s reward to a quest', '将商家奖励与任务关联'), show: team,
};
const ADMIN: MenuItem = {
  key: 'admin', href: '/console/admin', label: w('ระบบผู้ดูแล', 'Administration', '管理系统'),
  hint: w('ผู้ใช้ สถานที่ และใครลงกิจกรรมได้', 'People, places and who may write activities', '用户、地点与活动权限'), show: admin,
};

export const MENU: readonly MenuGroup[] = [
  {
    key: 'daily', art: 'checked', label: w('งานประจำ', 'Everyday', '日常工作'),
    items: [
      QUEUE, HISTORY, ACTIVITIES, PRACTICE, SAMPLE,
      {
        key: 'debris', href: '/console/debris', label: w('รายงานขยะ', 'Debris', '垃圾报告'),
        hint: w('จุดที่คนแจ้งว่ามีขยะติดฝั่ง', 'Where people reported washed-up rubbish', '海岸垃圾报告地点'), show: (who) => who.canModerate || who.debrisDesk,
      },
      {
        key: 'adventure', href: '/console/adventure/reviews', label: w('หลักฐานจากสถานที่', 'Evidence from places', '地点证据'),
        hint: w('รูปจากเส้นทางผจญภัย รอคุณตรวจ', 'Adventure photos waiting for you', '冒险路线照片等待审核'),
      },
      {
        key: 'stories', href: '/console/stories', label: w('สตอรี่', 'Stories', '故事'),
        hint: w('ภาพและคลิปที่ขึ้นอยู่ ซ่อนได้ทันที', 'What is showing now, and how to hide it', '正在展示的内容，可立即隐藏'),
      },
      {
        key: 'sos', href: '/console/sos', label: w('SOS', 'SOS', 'SOS'),
        hint: w('คำขอความช่วยเหลือที่ยังไม่จบ', 'Calls for help still open', '尚未结束的求助'),
      },
    ],
  },
  {
    key: 'team', art: 'person', label: w('ทีมอนุมัติ', 'Team approvals', '团队审批'),
    items: [
      COUPONS,
      { key: 'applications', href: '/console/applications', label: w('ผู้ประกอบการ', 'Operators', '商家'), hint: w('ร้านที่ขอเข้าร่วม รอโทรกลับ', 'Businesses asking to join', '申请加入的商家'), show: team },
      { key: 'guides', href: '/console/guides', label: w('อนุมัติไกด์', 'Guide approvals', '导游审批'), hint: w('ไกด์ที่ส่งใบอนุญาตมา', 'Guides who sent their licence', '已提交执照的导游'), show: team },
      { key: 'boatChecks', href: '/console/boat-checks', label: w('ตรวจเรือ', 'Boat checks', '船只核实'), hint: w('เรือที่รอทีมไปดูของจริง', 'Boats waiting for a real look', '等待实地查看的船只'), show: team },
      { key: 'scrapBuyers', href: '/console/scrap-buyers', label: w('ผู้รับซื้อของเก่า', 'Scrap buyers', '废品收购'), hint: w('คนรับซื้อที่ขอเข้าร่วม', 'Buyers asking to join', '申请加入的收购者'), show: team },
      { key: 'moderation', href: '/console/reviews', label: w('รีวิวสถานที่', 'Place reviews', '地点评价'), hint: w('รีวิวที่ถูกแจ้ง และคำอุทธรณ์', 'Reported reviews and appeals', '被举报的评价与申诉'), show: team },
      { key: 'shopReviews', href: '/console/shop-reviews', label: w('รีวิวร้าน', 'Shop reviews', '商家评价'), hint: w('รีวิวร้านที่มีคนแจ้ง', 'Shop reviews somebody reported', '被举报的商家评价'), show: team },
      { key: 'organisations', href: '/console/organisations', label: w('องค์กร', 'Organisations', '机构'), hint: w('ผู้สนับสนุนและเงินที่ให้ไว้', 'Sponsors and what they gave', '赞助机构与资助'), show: team },
      { key: 'reviewDeclared', href: '/console/review', label: w('ทบทวนไฟล์', 'Review a file', '审核文件'), hint: w('ตรวจตัวเลขในไฟล์ที่องค์กรส่งมา', 'Check figures in a file somebody sent', '核对机构提交的文件'), show: team },
    ],
  },
  {
    key: 'results', art: 'trophy', label: w('ผลและรายงาน', 'Results and reports', '成果与报告'),
    items: [
      {
        key: 'islandResults', href: '/results', label: w('ผลของเกาะสีชัง', 'Ko Sichang results', '锡昌岛成果'),
        hint: w('หน้าสาธารณะ ใครก็เปิดดูได้', 'The public page anybody can open', '任何人都可查看的公开页面'),
        show: (who) => who.canModerate || who.area === 'koh-sichang', outside: true,
      },
      { key: 'quests', href: '/console/quests', label: w('ภารกิจและตัวชี้วัด', 'Quests & KPI', '任务与 KPI'), hint: w('ภารกิจของคุณ เป้าหมาย และผล', 'Your quests, their targets and results', '您的任务、目标与成果') },
      { key: 'sponsor', href: '/console/sponsor', label: w('ผู้สนับสนุน', 'Sponsor', '赞助方'), hint: w('สรุปให้คนที่ออกเงิน', 'A summary for whoever paid', '给赞助方的摘要') },
      { key: 'esg', href: '/console/esg', label: w('รายงาน ESG', 'ESG', 'ESG 报告'), hint: w('ตัวเลขสิ่งแวดล้อมและชุมชนตามช่วงเวลา', 'Environment and community figures by period', '按期间的环境与社区数据') },
      { key: 'coastal', href: '/console/coastal', label: w('ชายฝั่ง', 'Shoreline', '海岸线'), hint: w('งานที่ทำไว้ในแต่ละช่วงหาด', 'What was done on each stretch of shore', '各段海岸的工作') },
      { key: 'statement', href: '/console/statement', label: w('รายการกิจกรรม', 'Statement', '报表'), hint: w('เอกสารรับรองที่ตรวจย้อนได้', 'A statement somebody can check', '可核查的证明文件') },
    ],
  },
  {
    key: 'shops', art: 'stay', label: w('ร้าน ที่พัก ทัวร์', 'Shops, stays, tours', '商家、住宿、旅游'),
    items: [
      { key: 'inquiries', href: '/console/inquiries', label: w('คำสอบถาม', 'Inquiries', '咨询'), hint: w('คำถามจากลูกค้าที่รอคำตอบ', 'Customer questions waiting', '等待回复的客户问题') },
      { key: 'accommodations', href: '/console/accommodations', label: w('ที่พัก', 'Accommodation', '住宿'), hint: w('ห้อง ราคา และการจอง', 'Rooms, prices and bookings', '房间、价格与预订') },
      { key: 'listings', href: '/console/listings', label: w('ทัวร์และกิจกรรม', 'Tours & activities', '旅游团与活动'), hint: w('ทัวร์ที่เปิดขายอยู่', 'Tours on sale', '在售旅游团') },
    ],
  },
  {
    key: 'admin', art: 'bag', label: w('ผู้ดูแลระบบ', 'Administrator', '系统管理员'),
    items: [
      ADMIN,
      { key: 'adventureCms', href: '/console/admin/adventures', label: w('เส้นทางผจญภัย', 'Adventure CMS', '冒险路线'), hint: w('เขียนและเผยแพร่เนื้อเรื่อง', 'Write and publish adventures', '编写并发布路线'), show: admin },
      { key: 'seasonCms', href: '/console/admin/seasons', label: w('ซีซัน', 'Season CMS', '赛季'), hint: w('ช่วงเวลา ภารกิจ และของสะสม', 'Dates, quests and collectables', '日期、任务与收藏品'), show: admin },
    ],
  },
];

/** The groups this person has something in, holding only what is theirs. */
export function menuFor(who: Seen): MenuGroup[] {
  return MENU
    .map((group) => ({ ...group, items: group.items.filter((item) => item.show?.(who) ?? true) }))
    .filter((group) => group.items.length > 0);
}

export interface Tab { item: MenuItem; art: ConsoleArt; label: Localised }

/** What a phone keeps under the thumb. The whole menu is the last one. */
export function tabsFor(who: Seen): Tab[] {
  const tab = (item: MenuItem, art: ConsoleArt, label: Localised = item.label): Tab => ({ item, art, label });
  const short = w('กิจกรรม', 'Activities', '活动');
  if (who.canAdmin) return [tab(QUEUE, 'checked'), tab(ACTIVITIES, 'community', short), tab(COUPONS, 'ticket', w('คูปอง', 'Coupons', '优惠券')), tab(ADMIN, 'bag', w('ผู้ดูแล', 'Admin', '管理'))];
  if (who.canModerate) return [tab(QUEUE, 'checked'), tab(HISTORY, 'scroll'), tab(ACTIVITIES, 'community', short), tab(COUPONS, 'ticket', w('คูปอง', 'Coupons', '优惠券'))];
  return [tab(QUEUE, 'checked'), tab(HISTORY, 'scroll'), tab(ACTIVITIES, 'community')];
}

export const MENU_PATH = '/console/menu';
