/**
 * Thai has no spaces, so a browser finds the words in a line with a
 * dictionary, and a word that is not in it is cut wherever the pieces happen
 * to look like others. "เช็กอิน" was printed as "เช็" on one line and "กอิน"
 * on the next, and the word before it lost its last letter to the guess.
 *
 * Two marks with no width settle it: one that forbids a break inside the word,
 * and one that offers a break beside it. Only for text on its way to the
 * screen. Never for text that is stored, sent or compared.
 */

const HOLD = '\u2060';
const MAY_BREAK = '\u200b';

/**
 * The words Chrome was measured cutting, 27 December 2026, in the pieces to
 * hold together. Most were cut mid-syllable. Those in the first line,
 * "วันที่" and "วันนี้" were cut between their parts, which reads as two other
 * words.
 *
 * A word that begins with another one here must stand before it.
 */
const PIECES = [
  'นัก-เดิน-ทาง', 'การ-เดิน-ทาง', 'เดิน-ทาง', 'ผู้-ประกอบ-การ',
  'เช็-ก-อิ-น-เท-อ-ร์-เน็-ต', 'เช็-ก-อิ-น', 'เช็-ก-เอา-ต์', 'แล-น-ด์-มา-ร์-ก', 'ส-ติ-ก-เก-อ-ร์', 'ค-รี-เอ-เต-อ-ร์',
  'ส-ตอ-รี่', 'ท-ริ-ป', 'เค-ว-ส-ต์', 'เค-ว-ส', 'แต้-ม-ก-รี-น', 'กด-ลอง', 'ซิ-ง-ก์', 'แอ-พ',
  'อิ-น-เท-อ-ร์-เน็-ต', 'ผล-กระ-ทบ', 'วัน-ที่', 'วัน-นี้', 'รี-สอ-ร์-ต', 'เก-ส-ต์-เฮา-ส์', 'ฟิ-ว-ชั-น',
];
const HELD: ReadonlyMap<string, string> = new Map(
  PIECES.map((word) => [word.replaceAll('-', ''), word.replaceAll('-', HOLD)] as const),
);
const ANY_WORD = new RegExp([...HELD.keys()].join('|'), 'g');
const THAI = /[ก-๎]/;
/** What a word can begin with: a consonant, or a vowel written before one. Not the repeat mark. */
const THAI_START = /[ก-ฮเ-ไ]/;

/** The same words to read, with these never split over two lines. */
export function wholeWords(text: string): string {
  return text.replace(ANY_WORD, (word, at: number) => {
    const before = THAI.test(text.charAt(at - 1)) ? MAY_BREAK : '';
    const after = THAI_START.test(text.charAt(at + word.length)) ? MAY_BREAK : '';
    return `${before}${HELD.get(word)}${after}`;
  });
}
