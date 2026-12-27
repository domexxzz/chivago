/**
 * Who gets 1669, and who gets lunch.
 *
 * "help me" was asked what kind of trip it wanted. Both readers are held to
 * the same phrases here: the one on the phone, and the one the server uses.
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import { classifyTravel } from './concierge-hybrid.ts';
import { answer, detectLang, emergencyReply } from './concierge.ts';
import { soundsLikeEmergency } from './cry-for-help.ts';

const isEmergency = (said: string) => ({
  shared: soundsLikeEmergency(said),
  phone: answer(said, { places: [], quests: [] }).intent === 'emergency',
  server: classifyTravel(said).intent === 'SAFETY',
});

const BARE_CRIES = [
  'help I am stuck', 'help we are lost', "help I'm lost", 'help im lost', "help, we're stuck", "help i'm scared",
  'help me out', 'help my girlfriend', 'help our son', 'i need help right now',
  'help', 'HELP!!!', 'help me', 'please help me', 'pls help', 'someone help me please', 'help help help',
  'i need help', 'we need help now', 'can someone help me', 'heeelp', 'save us', 'help me…', 'help 🙏', 'help ❤️',
  'help‼️', 'help ⚠️', 'help!!!111', 'I need some help', 'I need help immediately', 'hello help me',
  'excuse me, help', 'help my friend', 'please help my son', 'fire!!', 'mayday',
  'ช่วยด้วย', 'ช่วย', 'ช่วยหน่อย', 'ช่วยหน่อยครับ', 'ช่วยด้วยค่ะ', 'ช่วยผมด้วย', 'ใครก็ได้ช่วยที', 'ช่วยด้วยยยยย!!',
  'ช่วยที ช่วยที', 'ขอความช่วยเหลือ', 'ต้องการความช่วยเหลือด่วน', 'ช่วยเพื่อนด้วยครับ', 'ช่วยน้องด้วย', 'ช่วยคนด้วย',
  'ช่วยดิฉันด้วย', 'ช่วยหน่อยครับผม', 'help ช่วยด้วย', 'ช่วยหน่อยเร็วๆ',
  '帮我', '帮帮我！', '救命啊', '请帮帮我', '快来人啊', '我需要帮助', '谁来帮我', '救救我', '你好，帮帮我', '帮帮我好吗', '求求你救救我的孩子吧',
];

const TROUBLE = [
  'จมน้ำตก', 'เด็กจมน้ำตกครับ', 'เด็กตกน้ำตก', 'เพื่อนของผมตกน้ำ', 'ฝนตกแล้วเพื่อนตกน้ำ', 'he had a stroke',
  'she is not waking up', 'my mom fell', 'he fell from the boat', 'the boat is sinking', 'boat capsized',
  'a monkey bit my son', 'I have food poisoning', 'need doctor', 'doctor please',
  'ไม่รู้สึกตัว', 'เพื่อนชัก', 'หัวแตก', 'โดนตะขาบกัด', 'อาหารเป็นพิษ', '中风了', '我喘不上气', '他不呼吸了', '腿断了', '摔倒了起不来',
  '船翻了', '食物中毒', '被猴子咬了', '看日落的时候有人落水了',
  'someone is hurt', "I'm hurt", 'I’m badly hurt', 'my friend got hurt', 'he is unconscious', 'she fainted',
  'not breathing', "my dad can't breathe", 'he is choking', 'I think it is a heart attack',
  'there is a lot of bleeding', 'there was an accident', 'my phone was stolen', 'broken leg',
  'he was bitten by a snake', 'I need a doctor', 'I need medical help', 'he stopped breathing', "he isn't breathing",
  'cant breath', 'chest pain', 'broken ankle', 'I broke my ankle', 'my leg is broken', 'snake bite', 'a dog bit me',
  'my friend fell in the water', 'someone stole my bag', 'I was attacked', 'there is a fire', 'the hotel is on fire',
  'my child is missing', 'I lost my son', 'help me i need a doctor', 'help!! my mom fell down',
  'where is the police station',
  'มีคนเจ็บ', 'เพื่อนหมดสติ', 'แม่เป็นลม', 'ร้อนจนเป็นลม', 'ลูกหายใจไม่ออก', 'เลือดไหลไม่หยุด', 'ขาหัก',
  'มีเด็กตกน้ำ', 'โดนงูกัด', 'กระเป๋าโดนขโมย', 'พ่อหัวใจวาย', 'ต้องการหมอ', 'เรียกหมอ', 'เจ็บหน้าอก', 'หายใจลำบาก',
  'หมากัด', 'โดนแมงกะพรุน', 'รถชน', 'มอเตอร์ไซค์ล้ม', 'เพื่อนตกน้ำ', 'ตกน้ำ', 'โดนปล้น', 'โดนทำร้าย', 'ไฟไหม้',
  'เด็กหาย', 'เพื่อนตกจากเรือ',
  '有人受伤了', '他晕倒了', '他昏迷了', '呼吸困难', '有人落水了', '我骨折了', '流血不止', '我的手机被偷了', '我需要医生', '报警', '快报警', '帮我报警', '喘不过气', '胸口痛',
  '被狗咬了', '我摔伤了', '掉水里了', '有人掉海里了', '被抢了', '有人偷了我的包', '着火了', '孩子不见了',
];

const ORDINARY = [
  'ดูพระอาทิตย์ตกทะเลที่ไหนดี', 'พระอาทิตย์ตกทะเลกี่โมง', 'อาทิตย์ตกทะเลสวยไหม', 'ดูตะวันตกทะเล',
  'จุดชมพระอาทิตย์ตกน้ำ', 'กระเป๋าตกน้ำ', 'แว่นกันแดดตกน้ำ', 'มือถือของผมตกน้ำ', 'หมากัดคนไหม', 'ลิงกัดคนไหม',
  'เพื่อนชักชวนมาเที่ยว', 'ชักโครกเสีย', 'ฝนตกน้ำตกน้ำเยอะไหม',
  '哪里可以看日落水景', '看日落水上餐厅在哪', '日落水面很美的地方', '太阳掉进海里的地方', '夕阳掉到海里', '被蚊子咬了哪里买药', '被虫子咬了', '咬了一口很好吃的店', '船票被抢完了吗',
  '酒店被抢订了吗', '医生鱼按摩在哪', '这里的狗咬人吗',
  'is there a doctor fish spa', 'there is a fire show tonight?', "there's a fire dance tonight",
  'I fell in love with this island', 'my son fell asleep',
  'help me find lunch', 'can you help me plan a day', 'can you help me?', 'please help me book a room',
  'what can you help with', 'how can i help', 'i want to help', 'cooking class', 'a painted temple', 'stunning view',
  'will the sunscreen hurt the coral', 'what is the cancellation policy', 'is the boat insured', 'save this place',
  'save money', 'is it polite to wear shorts at temples', 'fire show tonight', 'where is the fire dance',
  'any jellyfish?', 'is there anything i am missing', 'crowning glory', 'doctor fish spa',
  'i fell in love with this island',
  'ช่วยแนะนำร้านอาหาร', 'ช่วยวางแผนทริป', 'ช่วยหาที่พักหน่อย', 'ช่วยจัดทริปให้หน่อย', 'ช่วยอะไรได้บ้าง',
  'ก๋วยเตี๋ยวเลือดหมูอยู่ตรงไหน', 'น้ำตกน้ำเยอะไหม', 'วันนี้เป็นลมแรงไหม', 'ขอความช่วยเหลือเรื่องที่พัก',
  'ถ้าตกเรือต้องทำอย่างไร', 'ตกเรือเที่ยวสุดท้ายทำไง', 'อย่าให้ตกเรือ', 'อร่อยจนสลบ', 'สวยจนหายใจไม่ออก',
  'เป็นลมเย็นๆ', 'ลาบเลือด', 'ส้มเลือด', 'ฝนตกน้ำท่วมไหม', 'หาหมอดู', 'หาหมอนวด', 'หาหมอนให้หน่อย', 'หมากัดไหม',
  'มีแมงกะพรุนไหม', 'โทรศัพท์ตกน้ำ', 'ช่วยที่พัก', 'วัดไม่ทำร้ายปะการัง',
  '帮我找个吃饭的地方', '请帮我订房间', '帮我规划行程', '你能帮我什么', '美到无法呼吸', '落水洞怎么去', '房间被抢光了吗', '手机掉海里了',
];

describe('a cry for help', () => {
  for (const [name, phrases, expected] of [
    ['a bare shout is an emergency, however politely it is put', BARE_CRIES, true],
    ['somebody hurt, robbed or in the water is an emergency', TROUBLE, true],
    ['a favour that happens to use the word is not', ORDINARY, false],
  ] as const) {
    test(name, () => {
      const wrong = phrases.flatMap((said) => Object.entries(isEmergency(said))
        .filter(([, got]) => got !== expected).map(([reader]) => `${reader}: ${said}`));
      assert.deepEqual(wrong, []);
    });
  }

  test('a misspelt emergency is still one on the server', () => {
    for (const said of ['emergancy', 'call an ambulence', 'where is the hospitl']) {
      assert.equal(classifyTravel(said).intent, 'SAFETY', said);
    }
  });

  /**
   * Anybody can send this text, and one server answers everybody. Each message
   * is made of words the rule knows and ends in one it does not, which is what
   * makes a careless pattern try every reading.
   */
  test('no message takes long to read, whatever it repeats', () => {
    const known = ['谁来', '来', '谁', '有人', '帮帮', '救救', '求求你', '我们', 'help ', 'can someone ', 'save me ', 'i ',
      'ช่วย', 'ช่วยเหลือ', 'หน่อย', 'ที', 'ครับผม', 'น้ำตก', 'สวยมากจน', 'เลือด', 'fell in the ', 'lost my ', 'is ', '掉进'];
    // Three slow readings in a row are the pattern; a single one is a busy computer.
    const isSlow = (said: string): boolean => [1, 2, 3].every(() => {
      const started = performance.now();
      soundsLikeEmergency(said);
      return performance.now() - started > 100;
    });
    // Short enough to finish, long enough to show: a bad pattern doubles with every repeat.
    const slow = known.flatMap((a) => known.flatMap((b) => ['啦', ' zzz'].map((end) =>
      (a + b).repeat(Math.max(1, Math.floor(52 / (a + b).length))) + end))).filter(isSlow);
    assert.deepEqual(slow, []);
    assert.equal(isSlow(`${'谁来'.repeat(249)}啦`), false);
  });

  test('holds no pattern an older iPhone cannot read', () => {
    // It is built when the app opens, so one look-behind is a page that never does.
    const source = readFileSync(new URL('./cry-for-help.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(source, /\(\?<[!=]/);
  });

  test('one answer, with the numbers to press, in each language', () => {
    for (const lang of ['en', 'th', 'zh'] as const) {
      const reply = emergencyReply(lang);
      assert.match(reply.text, /1669/);
      assert.equal(detectLang(reply.text), lang);
      assert.ok(reply.dial.some((d) => d.dial === '1669'));
      assert.equal(reply.action, 'safety');
    }
  });
});
