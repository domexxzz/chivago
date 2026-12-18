/**
 * Reading a business type out of a business name.
 *
 * A Thai business name usually says what the business is. "บ้านสวนสีชัง
 * รีสอร์ท" is a place to stay; "สีชัง สปีดโบ๊ท ทัวร์" takes people out on a
 * boat. Asking somebody to scroll a list of seven chips and pick the one
 * their own shop sign already says is a question we can answer ourselves.
 *
 * SO THE GUESS IS A SUGGESTION, NEVER A DECISION. It fills the chips in as
 * the name is typed and stops the moment somebody picks for themselves -
 * see `RegisterScreen`. A wrong guess costs one tap; a guess that overrode
 * a person's own choice would cost them an account filed under the wrong
 * kind of business, which nothing later in the app asks them to confirm.
 *
 * Pure, so `test/business-type.test.ts` can read every rule without
 * mounting a screen.
 */

import type { OperatorBusinessType } from '../../api/client.ts';

/**
 * Words that name a kind of business.
 *
 * Generous on purpose. A word missing here is not a wrong guess but a
 * silent one, and silence is what makes somebody type their name, watch
 * nothing happen, and decide the form is broken. The cost of a word too
 * many is one tap; the cost of a word too few is that.
 */
const SIGNS: readonly (readonly [OperatorBusinessType, readonly string[]])[] = [
  ['accommodation', [
    'โรงแรม', 'รีสอร์ท', 'รีสอร์ต', 'ที่พัก', 'บ้านพัก', 'เกสต์เฮ้าส์', 'เกสต์เฮาส์',
    'โฮมสเตย์', 'โฮมสเตย์', 'โฮสเทล', 'บังกะโล', 'วิลล่า', 'วิลลา', 'ห้องพัก',
    'แมนชั่น', 'อพาร์ทเม้นท์', 'อพาร์ตเมนต์', 'เรือนพัก', 'ค้างคืน', 'พูลวิลล่า',
    'บ้านสวน', 'บ้านทะเล', 'บ้านริมทะเล', 'แคมป์', 'ลานกางเต็นท์', 'เต็นท์',
    'hotel', 'resort', 'hostel', 'guesthouse', 'guest house', 'homestay',
    'bungalow', 'villa', 'inn', 'lodge', 'apartment', 'suites', 'camping',
    'campground', 'bed and breakfast', 'b&b',
  ]],
  ['restaurant', [
    'ร้านอาหาร', 'อาหารทะเล', 'ซีฟู้ด', 'ซีฟูด', 'คาเฟ่', 'คาเฟ', 'กาแฟ', 'ก๋วยเตี๋ยว',
    'ครัว', 'ภัตตาคาร', 'เบเกอรี่', 'เบเกอรี', 'ขนม', 'ชาบู', 'หมูกระทะ', 'ส้มตำ',
    'ข้าวต้ม', 'ข้าวแกง', 'ของกิน', 'เครื่องดื่ม', 'ไอศกรีม', 'ชานม', 'อาหาร',
    'สเต็ก', 'พิซซ่า', 'บุฟเฟ่ต์', 'ก๋วยจั๊บ', 'โรตี', 'น้ำปั่น',
    'restaurant', 'cafe', 'café', 'coffee', 'kitchen', 'seafood', 'bakery',
    'bistro', 'eatery', 'grill', 'noodle', 'dining', 'tea house', 'ice cream',
    'pizza', 'steak', 'buffet', 'brunch',
  ]],
  ['tour', [
    'ทัวร์', 'นำเที่ยว', 'ดำน้ำ', 'ไดฟ์วิ่ง', 'ไดวิ่ง', 'สน็อกเกิล', 'สปีดโบ๊ท',
    'สปีดโบ๊ต', 'สปีดโบ๊ก', 'เรือนำเที่ยว', 'ไกด์', 'แพ็คเกจทัวร์', 'แพ็กเกจทัวร์',
    'ท่องเที่ยว', 'เที่ยวเกาะ', 'ดำน้ำตื้น', 'ดำน้ำลึก', 'ทริป',
    'tour', 'tours', 'travel', 'diving', 'dive', 'snorkel', 'snorkeling',
    'speedboat', 'excursion', 'guide', 'trip', 'island hopping', 'sightseeing',
  ]],
  ['transport', [
    'รถเช่า', 'เช่ารถ', 'มอเตอร์ไซค์', 'มอไซค์', 'มอไซ', 'จักรยานยนต์', 'จักรยาน',
    'เรือรับจ้าง', 'เรือข้ามฟาก', 'เรือเช่า', 'เช่าเรือ', 'เรือเหมาลำ', 'เหมาลำ',
    'แท็กซี่', 'ขนส่ง', 'รับส่ง', 'สองแถว', 'ตุ๊กตุ๊ก', 'รถรับจ้าง', 'รับจ้าง',
    'ท่าเรือ', 'เฟอร์รี่', 'สกูตเตอร์', 'แพลอยน้ำ', 'แพ',
    'rent', 'rental', 'hire', 'taxi', 'transfer', 'transport', 'ferry',
    'shuttle', 'motorbike', 'scooter', 'boat',
  ]],
  ['activity', [
    'สปา', 'นวด', 'ฟิตเนส', 'โยคะ', 'พิพิธภัณฑ์', 'สวนสนุก', 'กิจกรรม', 'เวิร์คช็อป',
    'เวิร์กช็อป', 'ตกปลา', 'พายเรือ', 'คายัค', 'ซับบอร์ด', 'เรียน', 'สอน',
    'จุดชมวิว', 'สวนสาธารณะ', 'วัด', 'ศาลเจ้า', 'อุทยาน',
    'spa', 'massage', 'fitness', 'gym', 'yoga', 'museum', 'activity',
    'adventure', 'workshop', 'fishing', 'kayak', 'paddle', 'class', 'studio',
    'viewpoint', 'park', 'temple',
  ]],
  ['retail', [
    'ของฝาก', 'ของที่ระลึก', 'ร้านค้า', 'ร้านขาย', 'มินิมาร์ท', 'มาร์ท', 'สินค้า',
    'ตลาด', 'แผงลอย', 'สหกรณ์', 'โชห่วย', 'ผลิตภัณฑ์', 'otop', 'โอทอป',
    'shop', 'store', 'souvenir', 'market', 'mart', 'boutique', 'goods', 'gift',
  ]],
];

/**
 * Words that say a business exists without saying what it sells.
 *
 * "ร้าน" is the biggest: it opens the name of almost every small business
 * in Thailand, and taken at face value it would make "ร้านกาแฟ" a shop
 * rather than a cafe - because it sits one character earlier in the name
 * than the word that actually means something.
 *
 * SO THESE ARE ONLY READ WHEN NOTHING ABOVE MATCHED. "ร้านกาแฟ" is a cafe;
 * "ร้านป้าหมวย", which says nothing else at all, is a shop.
 */
const WEAK: readonly (readonly [OperatorBusinessType, readonly string[]])[] = [
  ['retail', ['ร้าน', 'shop']],
];

/** The earliest, longest match in the name, or null when there is none. */
const bestIn = (
  name: string,
  table: readonly (readonly [OperatorBusinessType, readonly string[]])[],
): OperatorBusinessType | null => {
  /*
    Earliest match in the NAME wins, not earliest in the table: a name is
    read left to right, and "ร้านอาหารบ้านสวน" is a restaurant that happens
    to be called Baan Suan, not a place to stay called Restaurant. Where two
    words start at the same spot the longer one wins, so "ร้านอาหาร" beats
    the "ร้าน" inside it; where even that ties, the table's order decides.
  */
  let best: { type: OperatorBusinessType; at: number; length: number } | null = null;
  for (const [type, words] of table) {
    for (const word of words) {
      const at = name.indexOf(word);
      if (at < 0) continue;
      const better = !best
        || at < best.at
        || (at === best.at && word.length > best.length);
      if (better) best = { type, at, length: word.length };
    }
  }
  return best?.type ?? null;
};

/**
 * The business type this name points at, or null when nothing in it does.
 *
 * Null rather than `'other'` on purpose: the caller needs to tell "the name
 * says nothing yet" from "the name says this is something else", because the
 * first leaves the chips alone and the second fills one in. A name like
 * "Novotel" or "ChivarGo" genuinely says nothing about what it sells, and
 * the honest answer there is to let somebody pick.
 */
export function guessBusinessType(businessName: string): OperatorBusinessType | null {
  const name = businessName.trim().toLowerCase();
  if (!name) return null;
  return bestIn(name, SIGNS) ?? bestIn(name, WEAK);
}
