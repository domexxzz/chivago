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

/**
 * The parts of the one line under a place, where a tag does not already say it.
 * The map searches these. "วัด" is a temple as well as to measure, so the air
 * is said without it, or a search for temples finds libraries.
 */
const LINE_PARTS: readonly (readonly [en: string, th: string, zh: string])[] = [
  ['695 m from the stadium', 'ห่างจากสนามกีฬา 695 ม.', '距体育场 695 米'],
  ['Air good', 'อากาศดี', '空气良好'],
  ['Air measured 1 km away, roadside', 'ตรวจค่าอากาศริมถนน ห่าง 1 กม.', '空气监测点在 1 公里外路边'],
  ['Air measured 1.3 km away, roadside', 'ตรวจค่าอากาศริมถนน ห่าง 1.3 กม.', '空气监测点在 1.3 公里外路边'],
  ['Air measured 1.5 km away, roadside', 'ตรวจค่าอากาศริมถนน ห่าง 1.5 กม.', '空气监测点在 1.5 公里外路边'],
  ['Air measured 300 m away', 'ตรวจค่าอากาศห่าง 300 ม.', '空气监测点在 300 米外'],
  ['Air modelled', 'อากาศจากแบบจำลอง', '空气为模型估算'],
  ['Air modelled, not measured', 'อากาศจากแบบจำลอง ไม่ได้ตรวจจริง', '空气为模型估算，非实测'],
  ['Auditorium', 'หอประชุม', '礼堂'],
  ['Book online', 'จองออนไลน์ได้', '可在线预订'],
  ['Busiest at midday', 'คนเยอะสุดช่วงเที่ยง', '中午人最多'],
  ['Cafés', 'คาเฟ่', '咖啡馆'],
  ['Campus landmark', 'จุดสำคัญในมหาวิทยาลัย', '校园地标'],
  ['Campus park', 'สวนในมหาวิทยาลัย', '校园公园'],
  ['Central campus', 'กลางมหาวิทยาลัย', '校园中心'],
  ['Convenience store', 'ร้านสะดวกซื้อ', '便利店'],
  ['Crowded now', 'คนเยอะ', '人多'],
  ['East side', 'ฝั่งตะวันออก', '东侧'],
  ['Evening', 'ช่วงเย็น', '傍晚'],
  ['Ferry pier', 'ท่าเรือเฟอร์รี', '渡轮码头'],
  ['Ko Sichang attraction', 'ที่เที่ยวบนเกาะสีชัง', '锡昌岛景点'],
  ['Lakeside', 'ริมทะเลสาบ', '湖畔'],
  ['Local', 'ของท้องถิ่น', '本地'],
  ['Official coordinates', 'พิกัดทางการ', '官方坐标'],
  ['Palace grounds', 'เขตพระราชฐาน', '行宫园区'],
  ['Park', 'สวนสาธารณะ', '公园'],
  ['Pool in building 20', 'สระว่ายน้ำในอาคาร 20', '泳池在 20 号楼'],
  ['Position from the property', 'ตำแหน่งจากที่พัก', '位置由住宿方提供'],
  ['Quest active', 'มีภารกิจเปิดอยู่', '任务进行中'],
  ['Quest site', 'จุดทำภารกิจ', '任务地点'],
  ['Restoration site', 'พื้นที่ฟื้นฟู', '修复区'],
  ['Sea and island nature', 'ธรรมชาติทะเลและเกาะ', '海洋与岛屿自然'],
  ['Shops and food', 'ร้านค้าและอาหาร', '商店与餐饮'],
  ['South end', 'ฝั่งใต้สุด', '南端'],
  ['Sports', 'กีฬา', '运动'],
  ['Sports hall', 'โรงยิม', '体育馆'],
  ['Stadium', 'สนามกีฬา', '体育场'],
  ['Temple and cave', 'วัดและถ้ำ', '寺庙与洞穴'],
  ['Thailand Digital Tourism Center attraction 21351', 'ข้อมูลจาก Thailand Digital Tourism Center หมายเลข 21351', '数据来自 Thailand Digital Tourism Center，编号 21351'],
  ['Thailand Digital Tourism Center attraction 21533', 'ข้อมูลจาก Thailand Digital Tourism Center หมายเลข 21533', '数据来自 Thailand Digital Tourism Center，编号 21533'],
  ['Three pitches', 'สนาม 3 สนาม', '3 个球场'],
  ['Viewpoint park', 'สวนจุดชมวิว', '观景公园'],
  ['West side', 'ฝั่งตะวันตก', '西侧'],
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
  ...[...TAGS, ...LINE_PARTS, ...ISLAND_WARNINGS].map(([en, th, zh]) => [en, { en, th, zh }] as const),
]);

/** A stored English word or phrase, in every language it has. */
export const placeWords = (stored: string): Localised => WORDS.get(stored) ?? { en: stored, th: stored, zh: stored };

/** The one line under a place ("Ferry pier · Outdoor · Air modelled"), part by part. Empty where a place has none. */
export function placeLine(meta: string | null | undefined): Localised {
  const parts = (meta ?? '').split(' · ').map(placeWords);
  const say = (lang: 'en' | 'th' | 'zh') => parts.map((part) => part[lang] ?? part.en).join(' · ');
  return { en: say('en'), th: say('th'), zh: say('zh') };
}

/**
 * What to know before going there. The label the place carries wins; the table
 * fills in the Chinese, and all of it for a snapshot saved before labels were
 * sent, from the phrase its score was printed with.
 */
export const safetyWords = (label: Localised | undefined, printed: string): Localised =>
  ({ ...placeWords(label?.en ?? printed), ...label });
