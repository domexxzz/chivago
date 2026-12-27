/**
 * Is this somebody in trouble?
 *
 * One rule for both readers of a message: the one on the phone, and the one
 * the server uses. They kept a list each, and "help me" was in neither, so the
 * answer to it was a question about what kind of trip it wanted.
 *
 * A wrong yes costs a wasted answer. A wrong no is worse. But an assistant that
 * answers "help me find lunch" with an ambulance teaches people to ignore it,
 * so the plain words for help count only when nothing else is asked.
 *
 * Anybody can send this text, so every pattern here reads it once from left to
 * right. No group that repeats may hold something that repeats or that can be
 * read two ways: an earlier pattern here took seconds over one short line.
 *
 * No look-behind either. These are built as the app opens, and Safari before
 * 16.4 stops at one, which would leave an older iPhone with a blank page.
 */

const FAMILY = 'friend|girlfriend|boyfriend|child|kid|baby|son|daughter|wife|husband|mom|mum|dad|mother|father|brother|sister';

/** What a sentence says when something has happened. Matched on whole words. */
const TROUBLE_LATIN = new RegExp(`(?:^|[^a-z0-9])(?:${[
  'emergency', 'ambulance', 'accident', 'hospital', 'police', 'sos', 'mayday', 'medical help',
  'a doctor(?! fish)', '(?:need|call|get) doctor', 'doctor please',
  'drowning', 'overboard', 'fell (?:off|from|down|into|in the (?:water|sea|river))',
  `(?:i|he|she|someone|somebody|${FAMILY}) fell(?! (?:in love|for|asleep))`, 'boat is sinking', 'capsized',
  'injured', 'injury', 'bleeding', '(?:is|are|am|i\'m|im|he\'s|she\'s|got|was|been|badly|seriously) hurt', 'hurt myself',
  'unconscious', 'fainted', 'passed out', 'collapsed', 'seizure', 'choking', 'heart attack', 'chest pain',
  '(?:had|having) a stroke', 'unresponsive', '(?:not waking|won\'t wake|wont wake) up', 'food poisoning', 'poisoned',
  '(?:not|stopped|isn\'t|isnt|trouble|difficulty) breathing', '(?:can\'t|cant|cannot|can not) breathe?',
  '(?:broken|broke my|broke his|broke her|fractured) (?:leg|arm|ankle|wrist|hip|bone)', '(?:leg|arm|ankle|wrist) is broken',
  'snake ?bite', 'bitten by', `bit (?:me|him|her|us|my (?:${FAMILY}|leg|arm|hand|foot))`, 'stung',
  'stolen', 'stole (?:my|our|his|her)', 'robbed', 'mugged', 'attacked', 'assaulted', 'raped', 'kill myself', 'suicide',
  'on fire', '(?:is|there\'s) a fire(?! ?(?:show|danc|perform|pit|station))', `(?:${FAMILY}) (?:is|went|has gone) missing`, `lost my (?:${FAMILY})`,
].join('|')})s?(?![a-z0-9])`);

/** The same in Thai and Chinese, which put no spaces between words. */
const TROUBLE_ELSEWHERE = [
  'ช่วยด้วย', 'ฉุกเฉิน', 'รถพยาบาล', 'โรงพยาบาล', 'ตำรวจ', 'ต้องการหมอ', 'เรียกหมอ', 'หาหมอ', 'ตามหมอ',
  'อุบัติเหตุ', 'รถชน', 'รถล้ม', 'รถคว่ำ', 'ไซค์ล้ม', 'เรือล่ม', 'เรือคว่ำ', 'ไฟไหม้',
  'จมน้ำ', 'ตกน้ำ', 'ตกทะเล', 'คนตกเรือ', 'ตกจากเรือ', 'พลัดตก', 'ตกบันได', 'ตกหน้าผา',
  'บาดเจ็บ', 'คนเจ็บ', 'เจ็บหนัก', 'เจ็บหน้าอก', 'แน่นหน้าอก', 'เลือด', 'กระดูกหัก', 'แขนหัก', 'ขาหัก', 'หัวแตก',
  'หมดสติ', 'ไม่รู้สึกตัว', 'สลบ', 'เป็นลม', 'ไม่หายใจ', 'หายใจไม่', 'หายใจลำบาก', 'หัวใจวาย',
  'ชักเกร็ง', 'ลมชัก', 'เพื่อนชัก', 'ลูกชัก', 'คนชัก', 'อาหารเป็นพิษ', 'งูกัด', 'ตะขาบกัด', 'หมากัด', 'สุนัขกัด', 'ลิงกัด', 'โดนแมงกะพรุน',
  'ขโมย', 'โดนปล้น', 'ถูกปล้น', 'โดนทำร้าย', 'ถูกทำร้าย', 'ข่มขืน', 'ฆ่าตัวตาย',
  'เด็กหาย', 'ลูกหาย', 'หลานหาย', 'เพื่อนหาย',

  // Compounds, not single characters: 偷 alone also sits inside 偷懒.
  '救命', '紧急', '救护车', '医院', '医生', '警察', '报警', '事故', '车祸', '翻船', '船翻', '船沉', '沉船', '着火', '失火', '火灾',
  '溺水', '落水', '掉水里', '掉海里', '掉进水', '掉进海', '掉到水', '掉到海',
  '受伤', '摔伤', '摔倒', '摔断', '腿断', '手断', '骨折', '流血', '出血', '狗咬', '猴子咬', '蛇咬', '咬伤', '蜇伤', '水母蜇',
  '晕倒', '昏迷', '昏倒', '失去意识', '没有意识', '抽搐', '中风', '中毒', '心脏病发', '胸口痛', '胸口疼', '胸痛',
  '没有呼吸', '没呼吸', '无法呼吸', '不能呼吸', '不呼吸', '呼吸困难', '喘不过气', '喘不上气',
  '被偷', '小偷', '偷了我', '被抢', '抢劫', '被袭击', '强奸', '自杀', '孩子不见', '孩子丢了', '走丢',
];

/** Ordinary phrases that hold a word from the lists above, taken out before they are read. */
const NOT_TROUBLE = new RegExp([
  // Pork-blood noodles, blood oranges, wind, a fortune teller, a pillow, an invitation, a toilet.
  'เลือด(?=หมู|เป็ด|ไก่|วัว)', '(?:ลาบ|ส้ม|บริจาค)เลือด', 'เป็นลม(?=แรง|ทะเล|หนาว|พิษ|เย็น|บก|อ่อน|มรสุม)',
  'หมอ(?=ดู|นวด|น|ก|ลำ)', 'ชัก(?=ชวน|โครก|ว่าว|จะ)',
  // The sun, the rain and a waterfall all "fall" in Thai.
  '(?:อาทิตย์|ตะวัน)(?:จะ|กำลัง)?ตก', 'ฝนตก', 'น้ำตก', '日落', '(?:太阳|夕阳)掉(?:到|进)海',
  // "So good I passed out", and asking whether dogs bite.
  '(?:อร่อย|สวย|ฟิน|ขำ)(?:มาก)?จน(?:แทบ)?(?:สลบ|หายใจไม่ออก|เป็นลม)', '[美帅](?:到|得)(?:我)?(?:无法|不能)呼吸',
  '(?:หมา|สุนัข|ลิง|งู)กัด(?=(?:คน)?(?:ไหม|มั้ย|หรือ|รึ))', '(?:狗|猴子|蛇)咬(?=人?吗)',
  // A phone in the sea, and tickets that are sold out.
  '(?:มือถือ|โทรศัพท์|กุญแจ|กล้อง|แว่นตา|แว่นกันแดด|แว่น|หมวก|กระเป๋า|รองเท้า|โดรน)(?:ของ)?(?:ผม|ฉัน|หนู|เรา)?ตก(?:น้ำ|ทะเล)',
  'ของตก(?:น้ำ|ทะเล)', '(?:手机|钥匙|相机|眼镜|帽子)掉(?:到|进)?[水海]里', '落水洞', '医生鱼', '被抢(?=光|完|订|购|空)', '出血价',
].join('|'), 'g');

/** Somebody who drowned at the waterfall, or fell into it: the word for it must not take the water away. */
const INTO_THE_WATERFALL = /(จม|ตก)น้ำตก/g;

/** The words that ask for help. */
const CRY = /\bhelp\b|\bsave (?:me|us|him|her|them)\b|^fire$|ช่วย|救命|救我|救救|救人|帮我|帮帮|帮忙|来人|需要帮助/;

/**
 * Everything a message may hold and still be only a cry for help: who, please,
 * now, hello. "You" is not here: "can you help me?" is how people greet an
 * assistant. The longer of two words that start alike comes first.
 */
const PIECES = new RegExp([
  `\\b(?:help|save|fire|needed|please|pls|plz|me|us|him|her|them|i\'m|im|i|we\'re|we|my|our|${FAMILY}|need|want|some|a|out|right|now|quick|quickly|fast|asap`
  + '|immediately|urgent|urgently|am|are|in|here|stuck|lost|trapped|scared|danger|hello|hi|hey|excuse|sorry|oh|god|omg|(?:(?:can|could|will) )?(?:someone|somebody|anyone|anybody))\\b',
  'ขอความช่วยเหลือ|ต้องการความช่วยเหลือ|ช่วยเหลือ|ช่วย|ใครก็ได้|ได้โปรด|โปรด|กรุณา|สวัสดี|มา',
  'พวกเรา|เรา|ดิฉัน|ฉัน|ผม|หนู|เขา|เธอ|น้อง|พี่|ลูก|หลาน|แม่|พ่อ|เพื่อน|แฟน|สามี|ภรรยา|เด็ก|คน',
  'ด้วย|หน่อย|เถอะ|ที|ด่วน|เร็ว|เดี๋ยวนี้|ตอนนี้|นะ|ครับผม|ครับ|คับ|ค่ะ|คะ|ค่า|จ้า|ๆ',
  '救命|救救|救|帮帮|帮忙|帮|来人|需要帮助|需要|有没有人|有人|谁能|谁|来|我们|我|他|她|孩子',
  '求求你|求你|拜托|请|快点|快|一下|好吗|你好|您好|们|人|忙|啊|呀|吧|吗|了|的',
  '\\p{N}+| +',
].join('|'), 'gu');

/** Lower case, without punctuation, emoji or invisible characters, and "heeeelp" back to "help". */
const plain = (said: string): string => said.toLowerCase()
  .replace(/\p{Cf}/gu, '')
  .replace(/[’‘]/g, "'")
  .replace(/(.)\1{2,}/gu, '$1')
  .replace(/[^\p{L}\p{N}'\u0E00-\u0E7F]+/gu, ' ')
  .trim();

const isBareCry = (words: string): boolean => CRY.test(words) && words.replace(PIECES, '') === '';

export function soundsLikeEmergency(said: string): boolean {
  const words = plain(said);
  if (isBareCry(words)) return true;
  const rest = words.replace(INTO_THE_WATERFALL, '$1น้ำ ').replace(NOT_TROUBLE, ' ');
  return TROUBLE_LATIN.test(rest) || TROUBLE_ELSEWHERE.some((w) => rest.includes(w));
}
