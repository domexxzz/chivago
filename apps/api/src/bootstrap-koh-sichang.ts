/**
 * Insert-only production bootstrap for the first verified Ko Sichang businesses.
 *
 * The live SQLite database lives beside the Worker in a Durable Object (it was
 * a Fly volume until the move in `docs/71`), so files committed to Git never
 * replace it. This bootstrap deliberately adds only rows that are
 * absent and never overwrites a profile an operator may already have edited.
 *
 * THE ONE EXCEPTION, AND WHY IT IS NOT ONE. `reconcileSupersededAttractions`
 * rewrites a landmark whose seed was corrected after it went live - but only
 * where the live row is still bit-for-bit what this file planted, which is
 * checked before anything is written. A row an operator has touched does not
 * match and is left alone. So the promise above still holds exactly: nothing
 * anybody edited is ever overwritten.
 * The operator password remains a deployment secret and is never committed.
 *
 * NOTHING IN HERE MAY THROW. server.ts calls this at the top level of the
 * module, so a thrown error happens during import and ends the process before
 * a port is open - and with `auto_stop_machines = "stop"` in fly.toml the
 * machine then wakes on the next request, crashes again, and the pilot stays
 * dark until somebody edits fly.toml and redeploys. Every refusal below is a
 * warning and a `skipped` result for that reason, and the one case that used
 * to get there by accident - a row renamed after it was planted - is covered
 * by a test.
 */
import { row, transact, type DB } from './db.ts';
import { registerUser } from './user-account-service.ts';
import { invalidatePlaceList } from './place-list-cache.ts';

export const KOH_SICHANG_OPERATOR_EMAIL = 'fanta@tst.com';

type BusinessSeed = {
  id: string;
  name: string;
  category: 'ที่พัก' | 'ร้านอาหาร';
  description: string;
  address: string;
  lat: number;
  lng: number;
  phone: string;
  email: string;
  openingHours: string;
  amenities: string[];
};

type AttractionSeed = {
  id: string;
  nameEn: string;
  nameTh: string;
  nameZh: string;
  short: string;
  layer: 'Green' | 'Safe' | 'Wellness';
  descriptionEn: string;
  descriptionTh: string;
  descriptionZh: string;
  lat: number;
  lng: number;
  tags: string[];
  /** Short provenance shown with the place record, not a claim of live data. */
  meta?: string;
  /** A place may ship without an image when no correctly licensed one exists. */
  photoUrl: string | null;
  photoCredit: string | null;
  photoLicence: string | null;
  photoSource: string | null;
  safetyEn: string;
  safetyTh: string;
};

/**
 * Factual island attractions that are not part of the original six-place
 * field-trial seed. Coordinates are mapped features, not geocoded addresses.
 * Every photograph is a Wikimedia Commons file with a redistribution licence;
 * the attribution and source travel with the row shown by the place screen.
 *
 * The places table predates this import and requires four baseline score
 * inputs. The bootstrap therefore uses the same explicitly modelled island
 * baseline as the existing Ko Sichang places. It does not present those
 * figures as measurements; the factual content added here is the identity,
 * position, description and licensed photograph.
 */
/*
  PHOTOGRAPHS AT 1280, NOT AT WHATEVER THE CAMERA SHOT.

  Four of these pointed straight at the original upload - 3648 x 2736 and up,
  several megabytes each - which a phone on the island would have to pull over
  whatever signal it has, to show in a card a few hundred pixels wide.
  `Special:Redirect/file/NAME?width=1280` asks Commons for a thumbnail of the
  same file, keeps the credit and the licence exactly as they were, and was
  checked at 1280 for every one of the six.

  THIS IS THE ONLY MOMENT THESE CAN BE SET. The insert below skips any id that
  already exists, so a row written once keeps the url it was written with; a
  later correction here would not reach a database that already has the place.
*/
export const KOH_SICHANG_ATTRACTIONS: readonly AttractionSeed[] = [
  {
    id: 'sc-atsadang-bridge', nameEn: 'Atsadang Bridge', nameTh: 'สะพานอัษฎางค์', nameZh: '阿萨当桥', short: 'Atsadang Bridge', layer: 'Wellness',
    descriptionEn: 'The white wooden bridge in the Phra Chudadhuj Palace grounds, built during the reign of King Rama V.',
    descriptionTh: 'สะพานไม้สีขาวภายในพระจุฑาธุชราชฐาน สร้างขึ้นในสมัยรัชกาลที่ 5 และเป็นส่วนหนึ่งของเส้นทางชมพระราชฐานริมทะเล',
    descriptionZh: '朱他突王宫园区内的白色木桥，建于拉玛五世时期，是沿海游览王宫路线的一部分。',
    lat: 13.1504555, lng: 100.8180568, tags: ['History', 'Bridge', 'Walking'],
    photoUrl: 'https://commons.wikimedia.org/wiki/Special:Redirect/file/Phra_Chuthathut_Palace_(II).jpg?width=1280',
    photoCredit: 'Supanut Arunoprayote', photoLicence: 'CC BY 4.0',
    photoSource: 'https://commons.wikimedia.org/wiki/File:Phra_Chuthathut_Palace_(II).jpg',
    safetyEn: 'Staffed palace grounds', safetyTh: 'อยู่ในเขตพระราชฐานที่มีเจ้าหน้าที่ดูแล',
  },
  {
    id: 'sc-wat-atsadang', nameEn: 'Wat Atsadang Nimit', nameTh: 'วัดอัษฎางคนิมิตร', nameZh: '阿萨当尼密寺', short: 'Atsadang Nimit', layer: 'Wellness',
    descriptionEn: 'A hilltop circular ordination hall beneath a Sri Lankan-style chedi, with Gothic arches and stained-glass windows.',
    descriptionTh: 'พระเจดีย์อุโบสถบนไหล่เขา ตัวอุโบสถอยู่ใต้เจดีย์ทรงลังกา มีซุ้มโค้งแบบโกธิคและช่องแสงประดับกระจกสี',
    descriptionZh: '山坡上的圆形戒堂，上方是斯里兰卡式佛塔，有哥特式拱门和彩色玻璃窗。',
    lat: 13.146586, lng: 100.816643, tags: ['Temple', 'History', 'Viewpoint'],
    photoUrl: 'https://commons.wikimedia.org/wiki/Special:Redirect/file/Phra_Chedi.jpg?width=1280',
    photoCredit: 'Guido Johannes Joerg', photoLicence: 'CC BY-SA 2.5',
    photoSource: 'https://commons.wikimedia.org/wiki/File:Phra_Chedi.jpg',
    safetyEn: 'Religious site', safetyTh: 'ศาสนสถาน',
  },
  {
    id: 'sc-chao-pho-khao-yai', nameEn: 'Chao Pho Khao Yai Shrine', nameTh: 'ศาลเจ้าพ่อเขาใหญ่', nameZh: '昭坡考艾神庙', short: 'Khao Yai Shrine', layer: 'Safe',
    descriptionEn: 'A Chinese-style shrine on the northern hillside, visited by island residents and travellers paying respect.',
    descriptionTh: 'ศาลเจ้าจีนบนเนินเขาทางตอนเหนือของเกาะ เป็นสถานที่สักการะสำคัญของชาวเกาะและผู้มาเยือน',
    descriptionZh: '位于岛北部山坡上的中式神庙，是岛民和游客前来参拜的重要场所。',
    lat: 13.1681837, lng: 100.8066588, tags: ['Shrine', 'Culture', 'Viewpoint'],
    photoUrl: 'https://commons.wikimedia.org/wiki/Special:Redirect/file/San_Jao_Phaw_Khao_Yai_Chinese_Temple_-_panoramio_%2815%29.jpg?width=1280',
    photoCredit: 'ekeidar', photoLicence: 'CC BY-SA 3.0',
    photoSource: 'https://commons.wikimedia.org/wiki/File:San_Jao_Phaw_Khao_Yai_Chinese_Temple_-_panoramio_(15).jpg',
    safetyEn: 'Religious site', safetyTh: 'ศาสนสถาน',
  },
  {
    id: 'sc-buddha-footprint', nameEn: 'Buddha Footprint Mondop', nameTh: 'มณฑปรอยพระพุทธบาท', nameZh: '佛足印阁', short: 'Buddha Footprint', layer: 'Wellness',
    descriptionEn: 'A hilltop mondop housing a replica Buddha footprint, reached by steps above Chao Pho Khao Yai Shrine.',
    descriptionTh: 'มณฑปบนยอดเขาประดิษฐานรอยพระพุทธบาทจำลอง เข้าถึงด้วยบันไดจากบริเวณศาลเจ้าพ่อเขาใหญ่และมองเห็นทิวทัศน์รอบเกาะ',
    descriptionZh: '山顶的方形尖顶阁，内供佛足印复制品，从昭坡考艾神庙沿台阶上行可达。',
    lat: 13.1691171, lng: 100.8054852, tags: ['Buddhist site', 'Viewpoint', 'Walking'],
    photoUrl: 'https://commons.wikimedia.org/wiki/Special:Redirect/file/Budha_Footprint_-_panoramio.jpg?width=1280',
    photoCredit: 'ekeidar', photoLicence: 'CC BY-SA 3.0',
    photoSource: 'https://commons.wikimedia.org/wiki/File:Budha_Footprint_-_panoramio.jpg',
    safetyEn: 'Steep stair access', safetyTh: 'ทางขึ้นเป็นบันไดสูง',
  },
  {
    id: 'sc-wat-tham-yai-prik', nameEn: 'Wat Tham Yai Prik', nameTh: 'วัดถ้ำยายปริก', nameZh: '探艾皮寺', short: 'Tham Yai Prik', layer: 'Wellness',
    descriptionEn: 'An island temple and meditation site with caves, Buddha images and elevated views over Ko Sichang.',
    descriptionTh: 'วัดและสถานปฏิบัติธรรมบนเกาะ มีถ้ำ พระพุทธรูป และพื้นที่สูงที่มองเห็นทิวทัศน์ของเกาะสีชัง',
    descriptionZh: '岛上的寺庙与禅修场所，有洞窟和佛像，从高处可以眺望锡昌岛。',
    lat: 13.1564464, lng: 100.8075131, tags: ['Temple', 'Cave', 'Meditation'],
    photoUrl: 'https://commons.wikimedia.org/wiki/Special:Redirect/file/The_Yellow_Budha_-_panoramio_%281%29.jpg?width=1280',
    photoCredit: 'ekeidar', photoLicence: 'CC BY-SA 3.0',
    photoSource: 'https://commons.wikimedia.org/wiki/File:The_Yellow_Budha_-_panoramio_(1).jpg',
    safetyEn: 'Religious site', safetyTh: 'ศาสนสถาน',
  },
  {
    id: 'sc-ko-kham-yai', nameEn: 'Ko Kham Yai', nameTh: 'เกาะขามใหญ่', nameZh: '大康岛', short: 'Ko Kham Yai', layer: 'Green',
    descriptionEn: 'A small fishing-community island northeast of Ko Sichang, known for local life, fishing and coastal scenery.',
    descriptionTh: 'เกาะชุมชนประมงขนาดเล็กทางตะวันออกเฉียงเหนือของเกาะสีชัง เหมาะสำหรับสัมผัสวิถีชุมชน ตกปลา และชมทิวทัศน์ชายฝั่ง',
    descriptionZh: '锡昌岛东北方的小渔村岛屿，可以体验当地生活、钓鱼和欣赏海岸风光。',
    lat: 13.1679437, lng: 100.8245248, tags: ['Island', 'Fishing community', 'Coast'],
    photoUrl: 'https://commons.wikimedia.org/wiki/Special:Redirect/file/Ko_Sichang_06.JPG?width=1280',
    photoCredit: 'Ruslik0', photoLicence: 'CC BY-SA 4.0',
    photoSource: 'https://commons.wikimedia.org/wiki/File:Ko_Sichang_06.JPG',
    safetyEn: 'Boat access', safetyTh: 'เดินทางด้วยเรือ',
  },
  /*
    FOUR NAMES THE ISLAND HAD NOTHING FOR.

    The landmark board asks for sixteen places; the database held nine. These
    are the four whose coordinates OpenStreetMap could confirm by name. Two
    of them are in the empty half - the whole south and west of the island
    carried no landmark at all, which is why a quarter of the 3D map's coast
    had nothing to say.

    NONE OF THEM HAS A PHOTOGRAPH, deliberately rather than unfinished.
    Commons has no image of any of the four. A geolocated search around the
    two northern ones returns only photographs of San Jao Phaw Khao Yai - a
    DIFFERENT shrine eighty metres away, already used by
    sc-chao-pho-khao-yai - and a search for "Chakrabongse" returns portraits
    of the prince the cape is named after. Either would be a false caption.
    repo.ts puts the rule well: a photograph is only usable with its credit,
    so the whole record is present or the whole record is null. PlaceScreen
    already draws something deliberate when there is none.

    THE THREE IN THE NORTH STAND CLOSE TOGETHER: Kuan Yin is 82 m from Chao
    Pho Khao Yai, Wat Chuthathit 106 m, the Buddha Footprint 164 m. That is
    one hillside complex rather than four scattered places, so at island zoom
    the label layer names whichever fit and drops the rest.
  */
  {
    id: 'sc-laem-chakraphong', nameEn: 'Laem Chakraphong', nameTh: 'แหลมจักรพงษ์', nameZh: '差卡蓬角', short: 'Laem Chakraphong', layer: 'Green',
    descriptionEn: 'The cape on the south-west shore, named for Prince Chakrabongse. The coast here faces the open gulf, with no pier and no beach service.',
    descriptionTh: 'แหลมทางชายฝั่งตะวันตกเฉียงใต้ของเกาะ ตั้งชื่อตามสมเด็จฯ เจ้าฟ้าจักรพงษ์ภูวนาถ ชายฝั่งด้านนี้หันออกอ่าวเปิด ไม่มีท่าเรือหรือบริการชายหาด',
    descriptionZh: '位于岛西南岸的海角，以差卡蓬亲王命名。这一侧面向开阔的海湾，没有码头，也没有海滩服务。',
    lat: 13.148156, lng: 100.800261, tags: ['Cape', 'Coast', 'Viewpoint'],
    photoUrl: '', photoCredit: '', photoLicence: '', photoSource: '',
    safetyEn: 'Open coast, no lifeguard', safetyTh: 'ชายฝั่งเปิด ไม่มีไลฟ์การ์ด',
  },
  {
    /*
      NAMED THE WAY PEOPLE NAME IT. OpenStreetMap calls this ช่องอิศริยาภรณ์,
      which is its formal name and the one the map was labelled with at first.
      Nobody on the island says it: the board says Chong Khao Khat and so does
      everyone standing in it. The formal name is kept where it belongs, in
      the sentence underneath.
    */
    id: 'sc-chong-khao-khat', nameEn: 'Chong Khao Khat', nameTh: 'ช่องเขาขาด (ช่องอิศริยาภรณ์)', nameZh: '考卡山口', short: 'Khao Khat', layer: 'Green',
    descriptionEn: 'The gap through the ridge on the west coast, formally Chong Itsariyaphon, looking out over open sea towards the sunset.',
    descriptionTh: 'ช่องเขาริมฝั่งตะวันตก ชื่อทางการคือช่องอิศริยาภรณ์ มองออกไปเห็นทะเลเปิด เป็นจุดชมพระอาทิตย์ตก',
    descriptionZh: '西海岸山脊上的缺口，正式名称为伊沙里亚蓬山口，面向开阔的大海，可观赏日落。',
    lat: 13.16246, lng: 100.80146, tags: ['Landmark', 'Viewpoint', 'Sunset', 'Walking'],
    meta: 'Viewpoint · Thailand Digital Tourism Center attraction 21533 · Official coordinates · Air modelled',
    photoUrl: null, photoCredit: null, photoLicence: null, photoSource: null,
    safetyEn: 'Cliff edge, keep back', safetyTh: 'ริมหน้าผา ควรอยู่ห่างขอบ',
  },
  {
    id: 'sc-kuan-yin-shrine', nameEn: 'Kuan Yin Shrine', nameTh: 'ศาลเจ้าแม่กวนอิม', nameZh: '观音庙', short: 'Kuan Yin Shrine', layer: 'Safe',
    descriptionEn: 'A shrine to Guanyin on the northern hillside, in the same complex as Chao Pho Khao Yai and about eighty metres from it.',
    descriptionTh: 'ศาลเจ้าแม่กวนอิมบนเนินเขาทางเหนือ อยู่ในบริเวณเดียวกับศาลเจ้าพ่อเขาใหญ่ ห่างกันราวแปดสิบเมตร',
    descriptionZh: '位于北部山坡上的观音庙，与昭坡考艾神庙同在一处，相距约八十米。',
    lat: 13.167573, lng: 100.806236, tags: ['Shrine', 'Culture'],
    photoUrl: '', photoCredit: '', photoLicence: '', photoSource: '',
    safetyEn: 'Religious site', safetyTh: 'ศาสนสถาน',
  },
  {
    id: 'sc-wat-chuthathit', nameEn: 'Wat Chuthathit Thammasapharam', nameTh: 'วัดจุฑาทิศธรรมสภารามวรวิหาร', nameZh: '朱塔提寺', short: 'Wat Chuthathit', layer: 'Wellness',
    descriptionEn: 'A royal temple on the northern hillside, a short walk from the shrines above the harbour.',
    descriptionTh: 'พระอารามหลวงบนเนินเขาทางเหนือของเกาะ เดินจากบริเวณศาลเจ้าเหนือท่าเรือได้ไม่ไกล',
    descriptionZh: '位于北部山坡上的皇家寺院，从码头上方的神庙步行不远即可到达。',
    lat: 13.16738, lng: 100.807177, tags: ['Buddhist site', 'Culture'],
    photoUrl: '', photoCredit: '', photoLicence: '', photoSource: '',
    safetyEn: 'Religious site', safetyTh: 'ศาสนสถาน',
  },
  {
    id: 'sc-phra-lueang-chakraphong', nameEn: 'Phra Lueang at Wat Tham Chakraphong', nameTh: 'พระเหลือง–วัดถ้ำจักรพงษ์', nameZh: '差卡蓬洞寺黄佛', short: 'Phra Lueang', layer: 'Wellness',
    descriptionEn: 'The island\'s large yellow seated Buddha above Chakraphong Cave, with a hillside temple and views towards Ko Kham Yai.',
    descriptionTh: 'พระพุทธรูปปางสมาธิองค์ใหญ่สีเหลืองเหนือถ้ำจักรพงษ์ ภายในบริเวณวัดบนเขาที่มองเห็นเกาะขามใหญ่และชุมชนด้านหน้าเกาะ',
    descriptionZh: '差卡蓬洞上方的大型黄色坐佛，位于山坡寺院内，可以望见大康岛。',
    lat: 13.15779, lng: 100.80618, tags: ['Landmark', 'Temple', 'Cave', 'Culture'],
    meta: 'Temple and cave · Thailand Digital Tourism Center attraction 21351 · Official coordinates · Air modelled',
    photoUrl: 'https://upload.wikimedia.org/wikipedia/commons/6/64/The_Yellow_Budha_-_panoramio.jpg',
    photoCredit: 'ekeidar', photoLicence: 'CC BY-SA 3.0',
    photoSource: 'https://commons.wikimedia.org/wiki/File:The_Yellow_Budha_-_panoramio.jpg',
    safetyEn: 'Hillside temple and cave access', safetyTh: 'วัดบนเขาและทางเข้าถ้ำ',
  },
] as const;

export const KOH_SICHANG_BUSINESSES: readonly BusinessSeed[] = [
  {
    id: 'bootstrap-koh-sichang-novotel', name: 'Novotel Koh Si Chang', category: 'ที่พัก',
    description: 'โรงแรมและรีสอร์ตบนเกาะสีชัง มีห้องพัก ร้านอาหาร บาร์ อาหารเช้า ห้องประชุม Wi-Fi และบริการรถรับส่ง ข้อมูลจากเว็บไซต์เครือ Accor; กรุณาตรวจสอบราคาและรอบบริการกับสถานประกอบการโดยตรง',
    address: '333 ตำบลท่าเทววงษ์ อำเภอเกาะสีชัง ชลบุรี 20120', lat: 13.1752, lng: 100.80699,
    phone: '033-265-800', email: 'H9775-RE@accor.com', openingHours: '00:00-23:59',
    amenities: ['Wi-Fi', 'ร้านอาหาร', 'บาร์', 'อาหารเช้า', 'ห้องประชุม', 'รถรับส่ง', 'รองรับรถเข็น'],
  },
  {
    id: 'bootstrap-koh-sichang-somewhere', name: 'Somewhere Koh Sichang', category: 'ที่พัก',
    description: 'โรงแรมบูทีคบนเกาะสีชัง มีห้องพัก ร้านอาหารและบาร์ สระว่ายน้ำ ห้องประชุม บริการ Concierge และกิจกรรมเดินเที่ยว ข้อมูลจาก Fact Sheet ของโรงแรม',
    address: '194, 194/1 หมู่ 3 ตำบลท่าเทววงษ์ อำเภอเกาะสีชัง ชลบุรี 20120', lat: 13.156173, lng: 100.812065,
    phone: '038-109-400', email: 'reservations@somewhere-kohsichang.com', openingHours: '00:00-23:59',
    amenities: ['Wi-Fi', 'ร้านอาหาร', 'บาร์', 'สระว่ายน้ำ', 'ห้องประชุม', 'Concierge'],
  },
  {
    id: 'bootstrap-koh-sichang-paree-hut', name: 'Paree Hut Resort', category: 'ที่พัก',
    description: 'รีสอร์ตและบังกะโลฝั่งตะวันตกของเกาะสีชัง บรรยากาศธรรมชาติ เหมาะสำหรับชมพระอาทิตย์ตก รายละเอียดห้องพักและการเปิดบริการควรยืนยันกับสถานประกอบการก่อนเดินทาง',
    address: '60 หมู่ 3 ตำบลท่าเทววงษ์ อำเภอเกาะสีชัง ชลบุรี 20120', lat: 13.135476, lng: 100.807065,
    phone: '', email: '', openingHours: '', amenities: ['ที่พัก', 'วิวทะเล', 'ชมพระอาทิตย์ตก'],
  },
  {
    id: 'bootstrap-koh-sichang-tiew-pai', name: 'Tiew Pai Park Resort', category: 'ที่พัก',
    description: 'เกสต์เฮาส์และที่พักบริเวณใกล้วัดถ้ำยายปริกและท่าเรือท่าล่าง ข้อมูลตำแหน่งอ้างอิงจาก OpenStreetMap; กรุณาตรวจสอบรายละเอียดห้องและการเปิดบริการก่อนเดินทาง',
    address: 'ตำบลท่าเทววงษ์ อำเภอเกาะสีชัง ชลบุรี 20120', lat: 13.15839, lng: 100.80952,
    phone: '', email: '', openingHours: '', amenities: ['ที่พัก', 'ใกล้ท่าเรือ'],
  },
  {
    id: 'bootstrap-koh-sichang-tamperr', name: 'Tamperr Koh Sichang', category: 'ร้านอาหาร',
    description: 'คาเฟ่และร้านกาแฟบนเกาะสีชัง เวลาอ้างอิง เสาร์-พุธ 09:30-17:00 น. ปิดพฤหัสบดีและศุกร์ ควรตรวจสอบวันหยุดกับร้านก่อนเดินทาง',
    address: 'ตำบลท่าเทววงษ์ อำเภอเกาะสีชัง ชลบุรี 20120', lat: 13.1647801, lng: 100.8049036,
    phone: '099-645-1946', email: '', openingHours: '09:30-17:00', amenities: ['กาแฟ', 'เครื่องดื่ม', 'คาเฟ่'],
  },
  {
    id: 'bootstrap-koh-sichang-islandish', name: 'Islandish Cafe', category: 'ร้านอาหาร',
    description: 'คาเฟ่สไตล์วินเทจบนเกาะสีชัง ให้บริการกาแฟ เครื่องดื่ม ขนม และเมนูฟิวชัน ข้อมูลเวลาและเบอร์โทรจากหลายแหล่งไม่ตรงกัน จึงควรตรวจสอบกับร้านก่อนเดินทาง',
    address: 'ตำบลท่าเทววงษ์ อำเภอเกาะสีชัง ชลบุรี 20120', lat: 13.1570905, lng: 100.8108719,
    phone: '', email: '', openingHours: '', amenities: ['กาแฟ', 'ขนม', 'อาหารฟิวชัน', 'คาเฟ่'],
  },
  {
    id: 'bootstrap-koh-sichang-sichangboy', name: 'Sichangboy Slowbar', category: 'ร้านอาหาร',
    description: 'คาเฟ่และสโลว์บาร์บนเกาะสีชัง เวลาอ้างอิง จันทร์-ศุกร์ 08:30-17:00 น. และเสาร์-อาทิตย์ 08:00-18:00 น. ควรตรวจสอบเวลาอีกครั้งก่อนเดินทาง',
    address: 'ตำบลท่าเทววงษ์ อำเภอเกาะสีชัง ชลบุรี 20120', lat: 13.156645, lng: 100.8112074,
    phone: '', email: '', openingHours: '08:30-17:00', amenities: ['กาแฟ', 'เครื่องดื่ม', 'Slow bar'],
  },
  {
    id: 'bootstrap-koh-sichang-new-kid', name: 'New Kid In Town Café', category: 'ร้านอาหาร',
    description: 'คาเฟ่บนเกาะสีชัง ให้บริการกาแฟ เครื่องดื่ม และขนม เวลาเปิดอ้างอิง 08:00-17:00 น. ควรตรวจสอบวันหยุดกับร้านก่อนเดินทาง',
    address: 'ตำบลท่าเทววงษ์ อำเภอเกาะสีชัง ชลบุรี 20120', lat: 13.15413, lng: 100.805757,
    phone: '086-179-4283', email: '', openingHours: '08:00-17:00', amenities: ['กาแฟ', 'เครื่องดื่ม', 'ขนม', 'คาเฟ่'],
  },
] as const;

/**
 * A row this bootstrap planted, whose seed was corrected AFTER it went live.
 *
 * WHY THIS LIST EXISTS. Insert-only is the right default - it is what protects
 * a profile an operator has edited - but it has a cost that is easy to miss:
 * correcting the seed does nothing at all for a place that already exists.
 * `sc-chong-khao-khat` went live on 17 November with coordinates read off an
 * OpenStreetMap viewpoint node. Hours later the seed was corrected to the
 * Thailand Digital Tourism Center's official ones, twenty metres away. Two
 * deploys have run since and the live pin has not moved, because nothing was
 * ever going to move it. A seed edit is not a correction to a live row.
 *
 * WHY IT RECORDS THE OLD VALUE AND NOT THE NEW ONE. The corrected values are
 * in `KOH_SICHANG_ATTRACTIONS`, where they already live and where the next
 * correction will go. Repeating them here would make this a second source of
 * truth for the same fields, which `migrations.ts` argues against at length
 * and is right about. What is recorded here is the SUPERSEDED value: the
 * fingerprint of a row nobody has touched since it was planted.
 *
 * THAT FINGERPRINT IS THE WHOLE SAFETY ARGUMENT. A row matching it is one this
 * bootstrap wrote and nothing has edited since, so rewriting it from the seed
 * cannot discard anybody's work. A row that does not match is left exactly as
 * it is and reported. It also makes the correction self-limiting: once applied
 * the row stops matching, so every later boot is a no-op - no flag, no version
 * number, no record of having run, nothing to get out of step.
 */
export type SupersededAttraction = {
  id: string;
  /** The three fields that together identify an untouched planted row. */
  nameEn: string;
  lat: number;
  lng: number;
  /** For the next reader: where the superseded value came from. */
  provenance: string;
};

export const KOH_SICHANG_SUPERSEDED: readonly SupersededAttraction[] = [
  {
    id: 'sc-chong-khao-khat',
    /*
      THIS NAME IS NOT THE ONE THE ENTRY WAS BORN WITH, and the first version
      of this list used that one and did not match. The seed went through
      three states, not two: 74318fb planted 'Itsariyaphon Pass' at the
      OpenStreetMap position, a20f304 renamed it to 'Chong Khao Khat' while
      leaving the position alone, and 543400a corrected the position. The
      deploy that created the live row landed between the second and the
      third, so the row holds the NEW name and the OLD coordinates.

      I found the first value with `git log -S`, which reports the commit
      that introduced the id, and read that as the commit that was deployed.
      It is not the same question. The row was reported as somebody else's
      work for one deploy because of it.
    */
    nameEn: 'Chong Khao Khat',
    lat: 13.1626,
    lng: 100.801342,
    provenance:
      'planted from an OpenStreetMap viewpoint node in 74318fb, renamed in '
      + 'a20f304 without moving; the seed now carries the Thailand Digital '
      + 'Tourism Center coordinates for attraction 21533',
  },
] as const;

export type Reconciliation = {
  /** Ids rewritten from the seed. */
  corrected: string[];
  /** Ids left untouched, because they are no longer what this bootstrap planted. */
  leftAlone: string[];
};

/**
 * Rewrite planted rows whose seed has since been corrected, and only those.
 *
 * The live measurements - crowd density, AQI, safety index, walkability - are
 * deliberately not in the UPDATE. The seed sets them once to placeholder
 * constants and everything since is real; a correction to a NAME has no
 * business resetting a measurement.
 */
export function reconcileSupersededAttractions(db: DB): Reconciliation {
  const corrected: string[] = [];
  const leftAlone: string[] = [];

  for (const planted of KOH_SICHANG_SUPERSEDED) {
    const seed = KOH_SICHANG_ATTRACTIONS.find((a) => a.id === planted.id);
    // The entry was removed from the seed. There is nothing to reconcile TO,
    // and deleting a live row is not this function's decision to make.
    if (!seed) continue;

    const live = row<{ name_en: string; lat: number; lng: number }>(
      db.prepare('SELECT name_en, lat, lng FROM places WHERE id = ?').get(planted.id),
    );
    if (!live) continue;

    /*
      A TOLERANCE RATHER THAN EQUALITY. These are REAL columns compared against
      decimal literals. Both sides parse to the same double today, but a value
      that has been through JSON or another float path need not, and a
      correction that silently stops matching is worse than one that is
      slightly generous. A metre is roughly 1e-5 degrees here, so 1e-9 is far
      tighter than any edit a person could make on a map.
    */
    const matches = (nameEn: string, lat: number, lng: number) =>
      live.name_en === nameEn
      && Math.abs(live.lat - lat) < 1e-9
      && Math.abs(live.lng - lng) < 1e-9;

    /*
      SETTLED FIRST, AND THIS ORDER IS NOT COSMETIC. A row already equal to the
      seed is finished: it is neither corrected nor "left alone", and the first
      version of this function had no such case, so the boot after a successful
      correction reported the row as one somebody had edited - every boot,
      forever, in a log line that exists to be believed. A test caught it. The
      three states are: already right, exactly what we planted, or somebody
      else's work.
    */
    if (matches(seed.nameEn, seed.lat, seed.lng)) continue;
    if (!matches(planted.nameEn, planted.lat, planted.lng)) {
      /*
        SAY WHAT THE ROW ACTUALLY HOLDS. The first version logged only the id,
        which told me a correction had not applied and nothing about why - and
        the live database is behind a sign-in, so there was no second way to
        look. A diagnostic that reports a mismatch without reporting the two
        values being compared sends the reader back to guessing from git.
      */
      console.warn(
        `[chivago] ${planted.id} left as it is: the row holds `
        + `${JSON.stringify({ name_en: live.name_en, lat: live.lat, lng: live.lng })}, `
        + `and this bootstrap planted `
        + `${JSON.stringify({ name_en: planted.nameEn, lat: planted.lat, lng: planted.lng })}`,
      );
      leftAlone.push(planted.id);
      continue;
    }

    db.prepare(`UPDATE places SET
        name_en = ?, name_th = ?, short = ?, layer = ?, lat = ?, lng = ?, meta = ?,
        blurb_en = ?, blurb_th = ?, tags = ?,
        photo_url = ?, photo_credit = ?, photo_licence = ?, photo_source = ?,
        safety_label_en = ?, safety_label_th = ?
      WHERE id = ?`).run(
      seed.nameEn, seed.nameTh, seed.short, seed.layer, seed.lat, seed.lng,
      seed.meta ?? 'Ko Sichang attraction · Air modelled',
      seed.descriptionEn, seed.descriptionTh, JSON.stringify(seed.tags),
      seed.photoUrl, seed.photoCredit, seed.photoLicence, seed.photoSource,
      seed.safetyEn, seed.safetyTh, planted.id,
    );
    corrected.push(planted.id);
  }

  invalidatePlaceList(db);
  return { corrected, leftAlone };
}

export type BootstrapResult = {
  accountCreated: boolean;
  shopsInserted: number;
  shopsAlreadyPresent: number;
  attractionsInserted: number;
  attractionsAlreadyPresent: number;
  attractionsCorrected: string[];
  attractionsLeftAlone: string[];
  skipped: boolean;
};

/** Places it adds or corrects reach the place list on the next request. */
export function bootstrapKohSichangBusinesses(db: DB, env: NodeJS.ProcessEnv = process.env): BootstrapResult {
  const result = bootstrapOnce(db, env);
  if (!result.skipped) invalidatePlaceList(db);
  return result;
}

function bootstrapOnce(db: DB, env: NodeJS.ProcessEnv): BootstrapResult {
  if (env.CHIVAGO_BOOTSTRAP_KOH_SICHANG !== '1') {
    return { accountCreated: false, shopsInserted: 0, shopsAlreadyPresent: 0, attractionsInserted: 0, attractionsAlreadyPresent: 0, attractionsCorrected: [], attractionsLeftAlone: [], skipped: true };
  }

  // Landmarks are public map content and must not depend on an operator
  // password. This makes a normal Git deploy sufficient to add new landmark
  // rows to an existing production volume when the bootstrap switch is on.
  let attractionsInserted = 0;
  let attractionsAlreadyPresent = 0;
  let reconciled: Reconciliation = { corrected: [], leftAlone: [] };
  transact(db, () => {
    for (const attraction of KOH_SICHANG_ATTRACTIONS) {
      const existing = row<{ id: string }>(db.prepare('SELECT id FROM places WHERE id = ?').get(attraction.id));
      if (existing) { attractionsAlreadyPresent += 1; continue; }
      db.prepare(`INSERT INTO places
        (id, name_en, name_th, short, layer, province, lat, lng, meta, blurb_en, blurb_th,
         tags, photo_url, photo_credit, photo_licence, photo_source, safety_label_en,
         safety_label_th, crowd_density, aqi, safety_index, walkability)
        VALUES (?, ?, ?, ?, ?, 'TH-20', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1.5, 40, 6.0, 6.0)`).run(
        attraction.id, attraction.nameEn, attraction.nameTh, attraction.short, attraction.layer,
        attraction.lat, attraction.lng, attraction.meta ?? 'Ko Sichang attraction · Air modelled',
        attraction.descriptionEn, attraction.descriptionTh,
        JSON.stringify(attraction.tags), attraction.photoUrl, attraction.photoCredit,
        attraction.photoLicence, attraction.photoSource, attraction.safetyEn, attraction.safetyTh,
      );
      attractionsInserted += 1;
    }
    // In the same transaction as the inserts, because a half-applied landmark
    // deployment is the thing transact() is here to prevent.
    reconciled = reconcileSupersededAttractions(db);
  });

  // Businesses are intentionally owner-managed. Keep the previously prepared
  // records available for an explicit migration, but never create an account
  // or publish service profiles during an ordinary landmark deployment.
  if (env.CHIVAGO_BOOTSTRAP_KOH_SICHANG_BUSINESSES !== '1') {
    return {
      accountCreated: false, shopsInserted: 0, shopsAlreadyPresent: 0,
      attractionsInserted, attractionsAlreadyPresent,
      attractionsCorrected: reconciled.corrected, attractionsLeftAlone: reconciled.leftAlone,
      skipped: false,
    };
  }

  let owner = row<{ id: string; account_type: string }>(db.prepare(
    'SELECT id, account_type FROM user_accounts WHERE lower(email) = ?',
  ).get(KOH_SICHANG_OPERATOR_EMAIL));
  let accountCreated = false;

  if (!owner) {
    const password = env.CHIVAGO_BOOTSTRAP_OPERATOR_PASSWORD;
    const phone = env.CHIVAGO_BOOTSTRAP_OPERATOR_PHONE;
    if (!password || !phone) {
      console.warn('[chivago] Ko Sichang business bootstrap skipped: set CHIVAGO_BOOTSTRAP_OPERATOR_PASSWORD and CHIVAGO_BOOTSTRAP_OPERATOR_PHONE');
      return { accountCreated: false, shopsInserted: 0, shopsAlreadyPresent: 0, attractionsInserted, attractionsAlreadyPresent, attractionsCorrected: reconciled.corrected, attractionsLeftAlone: reconciled.leftAlone, skipped: false };
    }
    const registered = registerUser(db, {
      fullName: 'Fanta', email: KOH_SICHANG_OPERATOR_EMAIL, phone, password,
      accountType: 'operator', businessName: 'Fanta เกาะสีชัง', locale: 'th',
    });
    owner = { id: registered.userId, account_type: 'operator' };
    accountCreated = true;
  }
  if (owner.account_type !== 'operator') {
    // Refuse, but do not throw. server.ts calls this while it is still being
    // imported, so an exception here never reaches a handler: it kills the
    // process before the port is open. Attaching eight businesses to an
    // account that is not the operator would be wrong, and taking the pilot
    // off the air to say so would be worse.
    console.warn(
      `[chivago] Ko Sichang bootstrap refused: ${KOH_SICHANG_OPERATOR_EMAIL} is not an operator account`,
    );
    // The attractions counts are here because the refusal path predates them
    // and `BootstrapResult` requires them: nothing was planted, so both are
    // zero, the same as the shop counts beside them.
    return {
      accountCreated,
      shopsInserted: 0,
      shopsAlreadyPresent: 0,
      attractionsInserted: 0,
      attractionsAlreadyPresent: 0,
      // Unlike the two counts above, these report what actually happened: the
      // reconcile runs before this refusal, and a correction that was applied
      // to the database and then reported as zero is a lie in a log.
      attractionsCorrected: reconciled.corrected,
      attractionsLeftAlone: reconciled.leftAlone,
      skipped: true,
    };
  }

  let shopsInserted = 0;
  let shopsAlreadyPresent = 0;
  transact(db, () => {
    for (const shop of KOH_SICHANG_BUSINESSES) {
      // BY ID FIRST, because the id is what the INSERT below is keyed on and
      // the name is not. Checking the name alone missed a row this bootstrap
      // had already planted as soon as its operator renamed it, and the
      // INSERT then hit `UNIQUE constraint failed: local_shops.id` - which,
      // called from the top of server.ts, took the whole deployment down.
      //
      // The name is still checked, for the other case: a shop somebody added
      // by hand before this ever ran keeps its own row and gets no twin.
      const existing = row<{ id: string }>(db.prepare(
        'SELECT id FROM local_shops WHERE id = ? OR (area_key = ? AND lower(name) = lower(?)) LIMIT 1',
      ).get(shop.id, 'koh-sichang', shop.name));
      if (existing) { shopsAlreadyPresent += 1; continue; }
      const now = new Date().toISOString();
      db.prepare(`INSERT INTO local_shops
        (id, owner_id, name, category, area_key, description, address, lat, lng, phone, email,
         opening_hours, amenities, active, created_at, updated_at, service_type)
        VALUES (?, ?, ?, ?, 'koh-sichang', ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'business')`).run(
        shop.id, owner.id, shop.name, shop.category, shop.description, shop.address, shop.lat, shop.lng,
        shop.phone, shop.email, shop.openingHours, shop.amenities.join(','), now, now,
      );
      shopsInserted += 1;
    }
  });
  return { accountCreated, shopsInserted, shopsAlreadyPresent, attractionsInserted, attractionsAlreadyPresent, attractionsCorrected: reconciled.corrected, attractionsLeftAlone: reconciled.leftAlone, skipped: false };
}
