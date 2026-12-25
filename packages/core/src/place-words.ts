/**
 * The short words stored beside a place, in the reader's language.
 *
 * Tags are kept in English only, and the server sends a warning's English and
 * Thai but no Chinese, so a Thai page read "Staffed palace grounds" and
 * "Bridge". Keyed by the English because that is what is stored. A word that is
 * not here is shown as it was written: an untranslated tag beats a blank one.
 */

import { SAFETY_PHRASES } from './seed.ts';
import type { Localised } from './types.ts';

const TAGS: readonly (readonly [en: string, th: string, zh: string])[] = [
  ['Accommodation', 'ที่พัก', '住宿'],
  ['Air excellent', 'อากาศดีมาก', '空气极佳'],
  ['Ao Atsadang', 'อ่าวอัษฎางค์', '阿萨当湾'],
  ['Badminton', 'แบดมินตัน', '羽毛球'],
  ['Beach', 'ชายหาด', '海滩'],
  ['Booking', 'จองได้', '可预订'],
  ['Bridge', 'สะพาน', '桥'],
  ['Buddhist site', 'พุทธสถาน', '佛教圣地'],
  ['Busy at noon', 'คนเยอะช่วงเที่ยง', '中午人多'],
  ['By Gate 1', 'ใกล้ประตู 1', '1 号门旁'],
  ['Café', 'คาเฟ่', '咖啡馆'],
  ['Campus', 'มหาวิทยาลัย', '校园'],
  ['Cape', 'แหลม', '海角'],
  ['Cave', 'ถ้ำ', '洞穴'],
  ['Coast', 'ชายฝั่ง', '海岸'],
  ['Community', 'ชุมชน', '社区'],
  ['Convenience', 'ร้านสะดวกซื้อ', '便利店'],
  ['Culture', 'วัฒนธรรม', '文化'],
  ['Event venue', 'สถานที่จัดงาน', '活动场地'],
  ['Exercise', 'ออกกำลังกาย', '锻炼'],
  ['Ferry', 'เรือโดยสาร', '渡轮'],
  ['Fishing community', 'ชุมชนประมง', '渔村'],
  ['Food', 'อาหาร', '美食'],
  ['Food court', 'ศูนย์อาหาร', '美食广场'],
  ['Garden', 'สวน', '花园'],
  ['Green space', 'พื้นที่สีเขียว', '绿地'],
  ['Healthy food', 'อาหารสุขภาพ', '健康餐饮'],
  ['Help', 'จุดช่วยเหลือ', '求助点'],
  ['Hidden gem', 'ที่ลับน่าไป', '小众去处'],
  ['History', 'ประวัติศาสตร์', '历史'],
  ['Hospital', 'โรงพยาบาล', '医院'],
  ['Indoor', 'ในร่ม', '室内'],
  ['Island', 'เกาะ', '岛屿'],
  ['Lake', 'ทะเลสาบ', '湖'],
  ['Landmark', 'จุดสำคัญ', '地标'],
  ['Learning', 'แหล่งเรียนรู้', '学习'],
  ['Library', 'ห้องสมุด', '图书馆'],
  ['Local experience', 'ประสบการณ์ท้องถิ่น', '当地体验'],
  ['Marketplace', 'ตลาด', '市场'],
  ['Meditation', 'ปฏิบัติธรรม', '禅修'],
  ['Meeting point', 'จุดนัดพบ', '集合点'],
  ['Museum', 'พิพิธภัณฑ์', '博物馆'],
  ['Open early', 'เปิดเช้า', '营业早'],
  ['Open space', 'ลานกว้าง', '开阔空间'],
  ['Outdoor', 'กลางแจ้ง', '户外'],
  ['Pier', 'ท่าเรือ', '码头'],
  ['Pitch', 'สนามกีฬา', '球场'],
  ['Pool', 'สระว่ายน้ำ', '泳池'],
  ['Quest here', 'มีภารกิจที่นี่', '此处有任务'],
  ['Quiet', 'เงียบสงบ', '安静'],
  ['Safe area', 'พื้นที่ปลอดภัย', '安全区域'],
  ['Sea life', 'สัตว์ทะเล', '海洋生物'],
  ['Sea view', 'วิวทะเล', '海景'],
  ['Shade', 'ร่มเงา', '树荫'],
  ['Shops', 'ร้านค้า', '商店'],
  ['Shrine', 'ศาลเจ้า', '神庙'],
  ['Sport', 'กีฬา', '运动'],
  ['Student prices', 'ราคานักศึกษา', '学生价'],
  ['Sunset', 'พระอาทิตย์ตก', '日落'],
  ['Swimming', 'ว่ายน้ำ', '游泳'],
  ['Temple', 'วัด', '寺庙'],
  ['Viewpoint', 'จุดชมวิว', '观景点'],
  ['Walking', 'เดินเล่น', '步行'],
  ['Walking route', 'เส้นทางเดิน', '步行路线'],
  ['Wellness', 'สุขภาวะ', '身心健康'],
];

/** The warnings the server plants with the island's own places. The rest are SAFETY_PHRASES. */
const ISLAND_WARNINGS: readonly (readonly [en: string, th: string, zh: string])[] = [
  ['Boat access', 'เดินทางด้วยเรือ', '须乘船前往'],
  ['Cliff edge, keep back', 'ริมหน้าผา ควรอยู่ห่างขอบ', '悬崖边，请勿靠近边缘'],
  ['Hillside temple and cave access', 'วัดบนเขาและทางเข้าถ้ำ', '山坡寺庙与洞穴入口'],
  ['Open coast, no lifeguard', 'ชายฝั่งเปิด ไม่มีไลฟ์การ์ด', '开放海岸，无救生员'],
  ['Religious site', 'ศาสนสถาน', '宗教场所'],
  ['Staffed palace grounds', 'อยู่ในเขตพระราชฐานที่มีเจ้าหน้าที่ดูแล', '行宫园区，有工作人员'],
  ['Steep stair access', 'ทางขึ้นเป็นบันไดสูง', '须登陡峭台阶'],
];

/** A Map, so a tag that happens to be called "constructor" is not found on a prototype. */
const WORDS: ReadonlyMap<string, Localised> = new Map([
  ...Object.values(SAFETY_PHRASES).map((p) => [p.en, p] as const),
  ...[...TAGS, ...ISLAND_WARNINGS].map(([en, th, zh]) => [en, { en, th, zh }] as const),
]);

/** A stored English word or phrase, in every language it has. */
export const placeWords = (stored: string): Localised => WORDS.get(stored) ?? { en: stored, th: stored, zh: stored };

/**
 * What to know before going there. The label the place carries wins; the table
 * fills in the Chinese, and all of it for a snapshot saved before labels were
 * sent, from the phrase its score was printed with.
 */
export const safetyWords = (label: Localised | undefined, printed: string): Localised =>
  ({ ...placeWords(label?.en ?? printed), ...label });
