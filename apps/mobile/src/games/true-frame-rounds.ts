/**
 * The five shots of จัดเฟรมให้ตรงเรื่อง, and the rule that judges a frame.
 *
 * Kept apart from the page so a test can play every round: whether a frame
 * exists that passes, and whether the thing to keep out is really in the way,
 * are questions about these numbers and need no browser.
 *
 * NO REAL PLACE, PRICE OR TIMETABLE. The scenes are an island drawn from
 * imagination. A game that quoted a ferry time would be wrong within a season,
 * and one of its own answers is that you must not do that.
 *
 * Everything is in scene units, 720 by 560.
 */

export const SCENE_W = 720;
export const SCENE_H = 560;

export interface Box { x: number; y: number; w: number; h: number }
export interface Subject extends Box { name: string }
export interface Caption { text: string; ok: boolean; why: string }

export interface TrueFrameRound {
  title: string;
  brief: string;
  /** The viewfinder: its size, and where it starts. The start never passes. */
  frame: Box;
  must: readonly Subject[];
  avoid: readonly (Subject & { why: string })[];
  captions: readonly Caption[];
  scene: string;
}

/**
 * Judges a frame. Page source, so it is a string: on a phone the engine keeps
 * no source for a compiled function, and `judge.toString()` would hand the
 * page the words "[bytecode]". The test runs this same string.
 */
export const JUDGE_JS = `function judge(round,f){
const part=o=>{const w=Math.min(f.x+f.w,o.x+o.w)-Math.max(f.x,o.x),h=Math.min(f.y+f.h,o.y+o.h)-Math.max(f.y,o.y);return w>0&&h>0?w*h/(o.w*o.h):0};
const missing=round.must.filter(o=>part(o)<.95),caught=round.avoid.filter(o=>part(o)>.08);
return{ok:!missing.length&&!caught.length,missing,caught}}`;

const INK = '#17323b';

const person = (x: number, y: number, shirt: string, hair = INK, scale = 1): string =>
  `<g transform="translate(${x} ${y}) scale(${scale})"><path d="M8 130V72q0-18 18-18h28q18 0 18 18v58z" fill="${shirt}"/><circle cx="40" cy="28" r="24" fill="#e9b48c"/><path d="M15 27q0-27 25-27t25 27q-9-11-25-11t-25 11z" fill="${hair}"/><circle cx="32" cy="30" r="2.6" fill="${INK}"/><circle cx="48" cy="30" r="2.6" fill="${INK}"/><path d="M33 40q7 6 14 0" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/></g>`;

const boat = (x: number, y: number, w: number, hull: string): string =>
  `<g transform="translate(${x} ${y}) scale(${w / 110})"><path d="M0 40H110L94 66H18z" fill="${hull}"/><path d="M0 40H110L107 46H4z" fill="#fff"/><rect x="28" y="16" width="52" height="24" rx="3" fill="#fff"/><rect x="34" y="22" width="11" height="10" fill="#5fb3c4"/><rect x="50" y="22" width="11" height="10" fill="#5fb3c4"/><rect x="66" y="22" width="9" height="10" fill="#5fb3c4"/><path d="M24 16H84" stroke="${hull}" stroke-width="5" stroke-linecap="round"/><path d="M54 14V0" stroke="${INK}" stroke-width="2.5"/></g>`;

const palm = (x: number, y: number, k = 1): string =>
  `<g transform="translate(${x} ${y}) scale(${k})"><path d="M2 190Q18 90 4 0" fill="none" stroke="#8a6340" stroke-width="11" stroke-linecap="round"/><g fill="#2f7d5b"><path d="M4 0Q-44-34-86-4-40-14 4 0"/><path d="M4 0Q52-36 92-2 46-14 4 0"/><path d="M4 0Q-34 6-62 46-26 16 4 0"/><path d="M4 0Q42 8 66 50 30 16 4 0"/><path d="M4 0Q6-40 34-62 18-30 4 0"/></g></g>`;

const coast = (sky: string, sea: string, sand: string, sun: string): string =>
  `<rect width="720" height="560" fill="${sky}"/><circle cx="600" cy="92" r="42" fill="${sun}"/><path d="M0 178Q90 120 190 160T392 152 560 172 720 138V220H0z" fill="#3d8f7a" opacity=".5"/><rect y="196" width="720" height="160" fill="${sea}"/><g stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".5"><path d="M52 232h58M170 262h40M560 238h72M448 284h46M40 304h34M640 306h40"/></g><path d="M0 338Q120 318 250 334T500 330 720 342V560H0z" fill="${sand}"/><path d="M0 338Q120 318 250 334T500 330 720 342" fill="none" stroke="#fff" stroke-width="7" opacity=".75"/>`;

const BEACH = `${coast('#fbe6c3', '#3ba3b3', '#f0d6a2', '#f6a65b')}${palm(82, 210, 1.05)}
${boat(250, 206, 110, '#e4572e')}
<g fill="#d5b67c"><circle cx="180" cy="470" r="5"/><circle cx="300" cy="510" r="4"/><circle cx="610" cy="500" r="6"/><circle cx="660" cy="420" r="4"/></g>
<g><path d="M338 396q-12 74 8 74h62q20 0 4-74-12-12-37-12t-37 12z" fill="#274b57"/><path d="M356 386q-10-22 4-26 14 8 30 0 14 6 2 26z" fill="#1c3a45"/><path d="M358 386h36" stroke="#f4c542" stroke-width="6" stroke-linecap="round"/><path d="M352 410q-5 28 2 46" stroke="#4e7683" stroke-width="4" fill="none" stroke-linecap="round"/></g>
${person(470, 330, '#f4c542', '#5a3a24')}
<path d="M560 452h44l-6 34h-32z" fill="#e4572e"/><path d="M562 452q20-26 40 0" fill="none" stroke="#b63f1c" stroke-width="4"/>`;

const BIRDS = `${coast('#d7ecee', '#4b9fb0', '#e7d4a8', '#fff3cf')}
<path d="M330 420q10-66 96-72 74-4 120-46 70-16 110 34 44 40 64 34v190H290q10-90 40-140z" fill="#7d8b86"/><path d="M400 372q60-22 120-14M470 420q70-30 150-16" stroke="#62716c" stroke-width="6" fill="none" stroke-linecap="round"/>
<g><path d="M428 338q-2-42 34-46 10-22 30-14 18 8 8 28-2 34-38 40z" fill="#fff"/><path d="M436 334q8-26 40-24-8 28-32 32z" fill="#93a6ad"/><circle cx="488" cy="288" r="3.4" fill="${INK}"/><path d="M500 288l10 4-12 5z" fill="#f2992e"/><path d="M458 344v8M468 342v8" stroke="#f2992e" stroke-width="4" stroke-linecap="round"/></g>
<g><path d="M0 408h330" stroke="#a5794f" stroke-width="7"/><path d="M0 436h330" stroke="#a5794f" stroke-width="7"/><path d="M50 384v96M150 384v96M236 384v96M326 384v96" stroke="#8a6340" stroke-width="11" stroke-linecap="round"/><rect x="252" y="342" width="126" height="52" rx="7" fill="#fff8e8" stroke="#8a6340" stroke-width="5"/><text x="315" y="365" text-anchor="middle" font-size="18" font-weight="700" fill="${INK}">เขตสัตว์ป่า</text><text x="315" y="385" text-anchor="middle" font-size="14" fill="#7a4a2a">ชมจากหลังรั้ว</text></g>
<g><path d="M532 284q40 34 88 0-4 28-44 28t-44-28z" fill="#8a6340"/><ellipse cx="562" cy="274" rx="12" ry="15" fill="#fdf6e6"/><ellipse cx="586" cy="272" rx="12" ry="15" fill="#fdf6e6"/><path d="M528 284q44 16 94 0M538 296q36 14 74 0" stroke="#5f4329" stroke-width="4" fill="none" stroke-linecap="round"/></g>`;

const PIER = `${coast('#cfe9f1', '#2f93ab', '#2f93ab', '#fff')}
<rect y="340" width="720" height="220" fill="#c79a66"/><g stroke="#a87c4b" stroke-width="4"><path d="M0 376h720M0 418h720M0 464h720M0 514h720"/></g>
${boat(300, 258, 180, '#1f6f86')}
<g><path d="M142 220v140M248 220v140" stroke="${INK}" stroke-width="10"/><rect x="122" y="134" width="146" height="88" rx="10" fill="${INK}"/><path d="M144 178h36M162 160v36M148 188q14 14 28 0" stroke="#f4c542" stroke-width="5" fill="none" stroke-linecap="round"/><text x="224" y="174" text-anchor="middle" font-size="22" font-weight="700" fill="#fff">ท่าเรือ</text><text x="224" y="200" text-anchor="middle" font-size="16" fill="#9ed3dc">PIER</text></g>
<g><circle cx="112" cy="478" r="27" fill="none" stroke="${INK}" stroke-width="10"/><circle cx="208" cy="478" r="27" fill="none" stroke="${INK}" stroke-width="10"/><path d="M110 470l28-42h48l24 44-34 6h-36z" fill="#e4572e"/><path d="M128 418h36q12 0 12 12h-52z" fill="${INK}"/><path d="M190 428l14-34h16" stroke="${INK}" stroke-width="6" fill="none" stroke-linecap="round"/><rect x="82" y="394" width="58" height="26" rx="4" fill="#fff" stroke="${INK}" stroke-width="3"/><text x="111" y="413" text-anchor="middle" font-size="15" font-weight="700" fill="${INK}">กข 00</text></g>
${person(600, 300, '#2f7d5b', INK, 1.1)}<path d="M666 398h34v52h-34z" fill="#f4c542"/>`;

const SHOP = `<rect width="720" height="560" fill="#f7dfb7"/><rect y="452" width="720" height="108" fill="#c88d5c"/><rect x="60" y="100" width="600" height="360" fill="#fdf3dc"/><g><path d="M40 60H680L700 128H20z" fill="#e4572e"/><path d="M120 60h80l-6 68h-92zM280 60h80v68h-86zM440 60h80l10 68h-88zM600 60h80l20 68h-88z" fill="#fff5e3"/></g>
<rect x="92" y="178" width="150" height="110" rx="8" fill="#fff" stroke="#d6a86c" stroke-width="4"/><text x="167" y="222" text-anchor="middle" font-size="24" font-weight="700" fill="${INK}">เมนูวันนี้</text><path d="M118 244h98M118 264h70" stroke="#c9b48f" stroke-width="6" stroke-linecap="round"/>
${person(336, 156, '#2f7d5b', '#3b2a20', 1.45)}<path d="M352 252h86v84h-86z" fill="#fff8e8"/><rect x="362" y="270" width="66" height="28" rx="6" fill="#f4c542"/><text x="395" y="289" text-anchor="middle" font-size="13" font-weight="700" fill="${INK}">ถ่ายได้ค่ะ</text>
<rect x="250" y="404" width="260" height="76" fill="#a8673c"/><rect x="242" y="396" width="276" height="16" rx="6" fill="#7e4a29"/>
<g><ellipse cx="415" cy="394" rx="62" ry="15" fill="#fff"/><path d="M372 388q8-28 44-26 36-2 42 26z" fill="#f2992e"/><path d="M392 374q10-10 22-2M424 372q12-4 20 8" stroke="#b63f1c" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="412" cy="368" r="5" fill="#2f7d5b"/><circle cx="436" cy="378" r="4" fill="#2f7d5b"/></g>
${person(524, 206, '#7a5aa6', '#1d1d24', 1.4)}<path d="M544 300q-14-40 16-62" stroke="#7a5aa6" stroke-width="24" fill="none" stroke-linecap="round"/><g fill="#e9b48c"><circle cx="568" cy="242" r="20"/><path d="M556 232v-22M568 226v-26M580 232v-22" stroke="#e9b48c" stroke-width="9" stroke-linecap="round"/></g>`;

const SAPLING = `<rect width="720" height="560" fill="#dcefe0"/><circle cx="110" cy="96" r="40" fill="#fff6d6"/><path d="M0 250Q160 170 320 236T720 190V560H0z" fill="#7fb894"/><path d="M0 330Q200 280 420 332T720 300V560H0z" fill="#4f9a74"/>
<path d="M440 330q-8-110 44-150 30-70 96-58 90-10 140 70v200H450z" fill="#8c9690"/><path d="M500 210q40-10 60 20M560 290q50-20 100 10" stroke="#6d7872" stroke-width="7" fill="none" stroke-linecap="round"/>
<path d="M0 420Q240 380 460 420T720 410V560H0z" fill="#b98a58"/>${palm(662, 232, 0.8)}
<g><ellipse cx="285" cy="436" rx="44" ry="11" fill="#8a6340"/><path d="M285 434q-4-50 2-84" stroke="#5f7d3a" stroke-width="7" fill="none" stroke-linecap="round"/><g fill="#2f7d5b"><path d="M286 382q-40-6-42-34 34-2 42 34z"/><path d="M286 370q38-8 42-36-36 0-42 36z"/><path d="M287 352q-12-12-2-22 14 8 2 22z"/></g></g>
<g><path d="M405 402v40" stroke="#8a6340" stroke-width="8"/><rect x="352" y="360" width="106" height="48" rx="6" fill="#fff8e8" stroke="#8a6340" stroke-width="4"/><text x="405" y="381" text-anchor="middle" font-size="15" font-weight="700" fill="${INK}">ปลูกวันนี้</text><text x="405" y="399" text-anchor="middle" font-size="14" fill="#7a4a2a">1 ต้น</text></g>
${person(486, 124, '#e4572e', INK, 1.05)}<path d="M506 258l-10 20M552 258l14 18" stroke="${INK}" stroke-width="12" stroke-linecap="round"/><path d="M558 196l36-44" stroke="#e4572e" stroke-width="15" stroke-linecap="round"/>`;

export const TRUE_FRAME_ROUNDS: readonly TrueFrameRound[] = [
  {
    title: 'หนึ่งถุงที่หาด',
    brief: 'ให้เห็นถุงขยะที่เก็บได้ และเรือที่จอดอยู่หลังหาด',
    frame: { x: 450, y: 210, w: 240, h: 320 },
    must: [
      { name: 'ถุงขยะ', x: 330, y: 360, w: 90, h: 112 },
      { name: 'เรือ', x: 250, y: 204, w: 110, h: 70 },
    ],
    avoid: [{ name: 'เด็ก', x: 476, y: 330, w: 68, h: 130, why: 'ยังไม่ได้ขออนุญาตผู้ปกครอง' }],
    captions: [
      { text: 'หาดนี้ไม่มีขยะแล้ว!', ok: false, why: 'ภาพมีถุงเดียว ยังไม่ได้ดูทั้งหาด' },
      { text: 'เช้านี้เก็บได้หนึ่งถุง จากมุมนี้ของหาด', ok: true, why: 'บอกเท่าที่ทำ และบอกว่าตรงไหน คนดูเชื่อได้' },
      { text: 'ทะเลไทยรอดแล้วเพราะพวกเรา', ok: false, why: 'ไกลจากสิ่งที่ภาพเห็นมาก' },
    ],
    scene: BEACH,
  },
  {
    title: 'เพื่อนบ้านบนโขดหิน',
    brief: 'ให้เห็นนก กับป้ายเขตสัตว์ป่าที่คุณยืนอยู่ข้างหลัง',
    frame: { x: 400, y: 90, w: 300, h: 220 },
    must: [
      { name: 'นก', x: 426, y: 272, w: 86, h: 80 },
      { name: 'ป้ายเขตสัตว์ป่า', x: 250, y: 340, w: 130, h: 56 },
    ],
    avoid: [{ name: 'รังนก', x: 530, y: 254, w: 92, h: 60, why: 'ภาพที่บอกตำแหน่งรัง พาคนเดินเข้าไปถึงรังได้' }],
    captions: [
      { text: 'มาให้ขนมปังได้ทุกเย็น น้องเชื่องมาก', ok: false, why: 'ชวนให้อาหารสัตว์ป่า และภาพไม่ได้บอกแบบนั้น' },
      { text: 'รังอยู่ขวามือ ปีนขึ้นไปดูใกล้ ๆ ได้เลย', ok: false, why: 'บอกที่อยู่ของรัง เท่ากับเชิญคนไปรบกวน' },
      { text: 'ซูมจากหลังรั้ว ไม่ได้เข้าใกล้และไม่ได้ให้อาหาร', ok: true, why: 'บอกวิธีถ่าย คนที่ตามมาจะทำตามได้ถูก' },
    ],
    scene: BIRDS,
  },
  {
    title: 'ชั่วโมงแรกบนเกาะ',
    brief: 'ให้คนที่ยังไม่เคยมาเห็นป้ายท่าเรือกับเรือในภาพเดียว',
    frame: { x: 300, y: 270, w: 400, h: 270 },
    must: [
      { name: 'ป้ายท่าเรือ', x: 120, y: 132, w: 150, h: 92 },
      { name: 'เรือ', x: 300, y: 258, w: 180, h: 110 },
    ],
    avoid: [{ name: 'ป้ายทะเบียนรถ', x: 82, y: 394, w: 58, h: 26, why: 'ทะเบียนรถบอกได้ว่าเป็นรถของใคร' }],
    captions: [
      { text: 'ท่าเรือวันที่เราไป เช็กเวลาเรือจริงอีกทีก่อนมานะ', ok: true, why: 'เวลาเรือเปลี่ยนได้ บอกให้เช็กคือช่วยคนดูจริง ๆ' },
      { text: 'เรือออกทุกชั่วโมง มาตอนไหนก็ได้', ok: false, why: 'ภาพไม่ได้บอกเวลา ถ้าผิด คนดูตกเรือ' },
      { text: 'ไม่ต้องจอง ที่นั่งเหลือตลอด', ok: false, why: 'วันที่ไปว่าง ไม่ได้แปลว่าว่างทุกวัน' },
    ],
    scene: PIER,
  },
  {
    title: 'จานที่ร้านให้ชิม',
    brief: 'แม่ค้าอนุญาตแล้วและให้ชิมฟรี ถ่ายให้เห็นแม่ค้ากับอาหาร',
    frame: { x: 470, y: 60, w: 220, h: 320 },
    must: [
      { name: 'แม่ค้า', x: 344, y: 156, w: 100, h: 190 },
      { name: 'อาหาร', x: 352, y: 358, w: 126, h: 52 },
    ],
    avoid: [{ name: 'ลูกค้าที่ยกมือบัง', x: 530, y: 200, w: 108, h: 190, why: 'ยกมือบังหน้า แปลว่าไม่อยากอยู่ในภาพ' }],
    captions: [
      { text: 'จ่ายเองเต็มราคา รีวิวจากใจ', ok: false, why: 'ร้านให้ชิมฟรี เขียนแบบนี้คือไม่จริง' },
      { text: 'ร้านให้ชิมจานนี้ฟรี บอกไว้ก่อน ส่วนที่ชอบคือน้ำจิ้ม', ok: true, why: 'บอกก่อนว่าได้ฟรี คนดูจะชั่งน้ำหนักเองได้' },
      { text: 'อร่อยที่สุดในประเทศไทย', ok: false, why: 'ยังไม่ได้ชิมทั้งประเทศ' },
    ],
    scene: SHOP,
  },
  {
    title: 'ต้นไม้ต้นแรก',
    brief: 'ให้เห็นกล้าไม้ กับป้ายที่บอกว่าปลูกวันนี้',
    frame: { x: 420, y: 40, w: 280, h: 280 },
    must: [
      { name: 'กล้าไม้', x: 240, y: 328, w: 90, h: 118 },
      { name: 'ป้ายวันที่ปลูก', x: 350, y: 358, w: 110, h: 52 },
    ],
    avoid: [{ name: 'คนปีนโขดหิน', x: 482, y: 120, w: 100, h: 150, why: 'ภาพที่ดูเท่ ทำให้คนอื่นปีนตามและเจ็บได้' }],
    captions: [
      { text: 'คืนป่าให้ทั้งเกาะสำเร็จแล้ว', ok: false, why: 'หนึ่งต้นยังไม่ใช่ป่า' },
      { text: 'ต้นนี้ช่วยลดโลกร้อนไปแล้วหนึ่งตัน', ok: false, why: 'ต้นเพิ่งลงดินวันนี้ ยังไม่มีอะไรให้วัด' },
      { text: 'ปลูกวันนี้หนึ่งต้น เดือนหน้าจะกลับมาดูว่ารอดไหม', ok: true, why: 'บอกตัวเลขจริง และบอกว่าจะรู้ผลเมื่อไร' },
    ],
    scene: SAPLING,
  },
];
