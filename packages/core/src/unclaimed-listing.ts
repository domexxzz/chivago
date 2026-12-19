/**
 * A business page nobody asked us to make, and the rules that keep it lawful.
 *
 * WHY THESE PAGES EXIST. Every marketplace that filled up fast filled up
 * before its supply agreed to anything: Wongnai carried 400,000 restaurants
 * before most of them had heard of it, and a bank's delivery app opened with
 * 20,000 eateries already listed. The shop became a partner later, by claiming
 * a page that was already there. Asking a few hundred owners to fill in a form
 * is a different and much slower business.
 *
 * WHICH MAKES THE LEGAL SHAPE THE WHOLE DESIGN, not a disclaimer bolted on.
 * Four things can go wrong and three of them are easy to avoid:
 *
 *   COPYRIGHT. A name, an address, a phone number and opening hours are
 *   facts. A photograph and a description are the owner's work. So this
 *   module carries `FACT_FIELDS` and nothing else can be stored from a source
 *   the owner did not hand us - see `factsOnly`.
 *
 *   PERSONAL DATA. Thailand's PDPA protects natural persons, not companies -
 *   and the small businesses on an island are mostly natural persons, so a
 *   phone number that identifies an owner IS personal data. `ListingSource`
 *   therefore demands a lawful basis in writing before a row can exist, and
 *   `requestRemoval` is a real path and not a mailbox.
 *
 *   PLATFORM TERMS. Scraping a social network breaches its terms whatever the
 *   law says, and the penalty is losing the account - which on this island is
 *   the channel the whole plan runs through. `SOURCE_KINDS` has no entry for
 *   a social network, deliberately.
 *
 *   AND THE ONE THAT IS NOT EASY: SAYING SOMETHING IS CHECKED. A directory
 *   that lists a shop makes no promise. We sell "you can check this", so a
 *   page of ours that reads as verified when nobody verified it is the one
 *   mistake with a person's deposit on the other end of it. Hence the status
 *   below, and hence `claimedLabel` refusing to call an unclaimed page
 *   anything but unclaimed.
 */

import type { Bilingual } from './types.ts';

/**
 * Where a listing came from, and the only kinds allowed.
 *
 * `osm` is OpenStreetMap, whose ODbL licence permits reuse with attribution -
 * which is why the attribution is a required field and not a nicety.
 * `register` is a list a public body handed over. `owner` is the owner
 * themselves. There is no `social` and no `scrape`: both would trade a
 * channel we need for rows we can get another way.
 */
export const SOURCE_KINDS = ['osm', 'register', 'owner', 'field_survey'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export interface ListingSource {
  kind: SourceKind;
  /** The licence the facts arrived under, written out. */
  licence: string;
  /** What has to appear wherever these facts are shown. */
  attribution: string;
  /** The id in the source, so a correction upstream can be followed. */
  ref: string | null;
  readOn: string;
}

export const SOURCE_PRESETS: Record<'osm', Omit<ListingSource, 'ref' | 'readOn'>> = {
  osm: {
    kind: 'osm',
    licence: 'ODbL 1.0',
    attribution: '© ผู้ร่วมสร้าง OpenStreetMap',
  },
};

/**
 * THE FOUR STATES, and the first one is the honest default.
 *
 * A page starts `unclaimed` and says so in the language the reader is in. It
 * is not "verified", not "pending verification", not a star rating with no
 * stars: it is a page we built from public facts that the owner has not yet
 * seen. That sentence is both the legal position and the reason an owner has
 * something to gain by claiming it.
 */
export const LISTING_CLAIM_STATES = ['unclaimed', 'claim_pending', 'claimed', 'removed'] as const;
export type ListingClaimState = (typeof LISTING_CLAIM_STATES)[number];

export const LISTING_CLAIM_LABEL: Record<ListingClaimState, Bilingual> = {
  unclaimed: {
    en: 'Not confirmed by the owner',
    th: 'เจ้าของยังไม่ได้ยืนยัน',
    zh: '店主尚未确认',
  },
  claim_pending: {
    en: 'Someone has said this is theirs',
    th: 'มีผู้แจ้งว่าเป็นเจ้าของ',
    zh: '已有人声明为其所有',
  },
  claimed: {
    en: 'Confirmed by the owner',
    th: 'เจ้าของยืนยันแล้ว',
    zh: '店主已确认',
  },
  removed: {
    en: 'Taken down at the owner’s request',
    th: 'นำออกตามคำขอของเจ้าของ',
    zh: '已应店主要求下架',
  },
};

export const LISTING_CLAIM_MEANING: Record<ListingClaimState, Bilingual> = {
  unclaimed: {
    en: 'Built from public facts. Nobody has checked it and we are not vouching for it.',
    th: 'สร้างจากข้อมูลสาธารณะ ยังไม่มีใครตรวจสอบ และเราไม่ได้รับรองความถูกต้อง',
    zh: '依据公开信息建立，尚未经过核实，我们不为其背书。',
  },
  claim_pending: {
    en: 'A claim is waiting to be checked. Still not vouched for.',
    th: 'มีคำขอเป็นเจ้าของรอตรวจสอบ ยังไม่ได้รับรอง',
    zh: '认领申请待核实，仍未背书。',
  },
  claimed: {
    en: 'The owner has confirmed these details. It is still their claim, not our audit.',
    th: 'เจ้าของยืนยันรายละเอียดแล้ว ยังเป็นคำยืนยันของเขา ไม่ใช่การตรวจสอบของเรา',
    zh: '店主已确认这些信息。这仍是店主的声明，而非我们的审核。',
  },
  removed: {
    en: 'The owner asked for this page to go, and it went.',
    th: 'เจ้าของขอให้นำหน้านี้ออก และนำออกแล้ว',
    zh: '店主要求下架，已下架。',
  },
};

/**
 * The only fields that may be stored from a source the owner did not give us.
 *
 * Facts about where a business is and how to reach it. No photograph, no
 * description, no menu, no review - those are somebody's work or somebody's
 * opinion, and a page that carries them is a page that borrowed them.
 */
export const FACT_FIELDS = [
  'name',
  'nameTh',
  'category',
  'lat',
  'lng',
  'addressLine',
  'phone',
  'openingHours',
  'website',
] as const;
export type FactField = (typeof FACT_FIELDS)[number];

export interface ListingFacts {
  name: string;
  nameTh?: string | null;
  category: string;
  lat: number;
  lng: number;
  addressLine?: string | null;
  phone?: string | null;
  openingHours?: string | null;
  website?: string | null;
}

/**
 * Strip anything that is not a fact.
 *
 * A guard rather than a convention, because the next person to add a seeding
 * script will reach for the photograph the source happens to carry, and the
 * reason not to is four paragraphs up this file instead of in their head.
 */
export function factsOnly(input: Record<string, unknown>): Partial<ListingFacts> {
  const out: Record<string, unknown> = {};
  for (const field of FACT_FIELDS) {
    if (input[field] !== undefined) out[field] = input[field];
  }
  return out as Partial<ListingFacts>;
}

/** Whether there is enough here to make a page: a name, a kind and a real point. */
export function hasTheFacts(facts: Partial<ListingFacts>): facts is ListingFacts {
  const text = (value: unknown) => typeof value === 'string' && value.trim() !== '';
  return text(facts.name) && text(facts.category) && Number.isFinite(facts.lat) && Number.isFinite(facts.lng);
}

/** A link a page may open, or null. A public map can be edited by anybody. */
export function webLink(value: string | null | undefined): string | null {
  const link = value?.trim() ?? '';
  return /^https?:\/\/\S+$/i.test(link) ? link : null;
}

/** Fields a source offered that this module refuses to store. */
export function refusedFields(input: Record<string, unknown>): string[] {
  const allowed = new Set<string>(FACT_FIELDS);
  return Object.keys(input).filter((key) => !allowed.has(key));
}

export interface UnclaimedRefusal {
  code:
    | 'NO_LAWFUL_BASIS'
    | 'SOURCE_NOT_ALLOWED'
    | 'MISSING_ATTRIBUTION'
    | 'OUTSIDE_THE_AREA'
    | 'ALREADY_CLAIMED'
    | 'ALREADY_REMOVED'
    | 'CLAIMANT_IS_NOT_REACHABLE'
    | 'CLAIM_ALREADY_WAITING'
    | 'NO_CLAIM_WAITING'
    | 'DECIDER_NOT_NAMED'
    | 'SOURCE_REF_MISSING'
    | 'FACTS_INCOMPLETE'
    | 'LISTING_NOT_FOUND';
  message: Bilingual;
}

const REFUSALS: Record<UnclaimedRefusal['code'], Bilingual> = {
  NO_LAWFUL_BASIS: {
    en: 'Say in writing which lawful basis this listing rests on before creating it.',
    th: 'ต้องระบุฐานทางกฎหมายของรายการนี้เป็นลายลักษณ์อักษรก่อนสร้าง',
    zh: '建立此条目前须以书面说明其合法依据。',
  },
  SOURCE_NOT_ALLOWED: {
    en: 'Facts may come from a map under an open licence, a public register, a field survey, or the owner.',
    th: 'ข้อเท็จจริงต้องมาจากแผนที่สัญญาอนุญาตเปิด ทะเบียนราชการ การสำรวจพื้นที่ หรือเจ้าของเท่านั้น',
    zh: '信息须来自开放许可地图、公共登记、实地调查或店主本人。',
  },
  MISSING_ATTRIBUTION: {
    en: 'A source with a licence needs its attribution stored beside the row that uses it.',
    th: 'แหล่งที่มีสัญญาอนุญาตต้องเก็บข้อความให้เครดิตไว้คู่กับรายการที่ใช้',
    zh: '带许可的来源须在使用它的条目旁保存署名。',
  },
  OUTSIDE_THE_AREA: {
    en: 'This point is not inside the area it was filed under.',
    th: 'พิกัดนี้ไม่ได้อยู่ในพื้นที่ที่ยื่นไว้',
    zh: '该坐标不在所填报的区域内。',
  },
  ALREADY_CLAIMED: {
    en: 'An owner has already claimed this listing.',
    th: 'รายการนี้มีเจ้าของยืนยันแล้ว',
    zh: '该条目已被店主认领。',
  },
  ALREADY_REMOVED: {
    en: 'This listing was taken down. It is not brought back by a new claim.',
    th: 'รายการนี้ถูกนำออกแล้ว และไม่กลับมาด้วยคำขอเป็นเจ้าของ',
    zh: '该条目已下架，不会因新的认领而恢复。',
  },
  CLAIMANT_IS_NOT_REACHABLE: {
    en: 'A claim needs a way to reach the person making it.',
    th: 'คำขอเป็นเจ้าของต้องมีช่องทางติดต่อผู้ขอ',
    zh: '认领申请须留下联系方式。',
  },
  CLAIM_ALREADY_WAITING: {
    en: 'Someone has already asked to claim this page. A person has to answer that first.',
    th: 'มีผู้ขอเป็นเจ้าของหน้านี้อยู่แล้ว ต้องมีคนตอบคำขอนั้นก่อน',
    zh: '已有人申请认领此页面，须先由人工答复。',
  },
  NO_CLAIM_WAITING: {
    en: 'There is no claim on this page waiting for an answer.',
    th: 'หน้านี้ไม่มีคำขอเป็นเจ้าของที่รอคำตอบ',
    zh: '此页面没有待答复的认领申请。',
  },
  DECIDER_NOT_NAMED: {
    en: 'Name the person who decided this claim.',
    th: 'ต้องระบุชื่อผู้ตัดสินคำขอนี้',
    zh: '须注明作出决定的人员姓名。',
  },
  SOURCE_REF_MISSING: {
    en: 'This source needs an id for each business, so a page taken down is not put back.',
    th: 'แหล่งนี้ต้องมีรหัสของแต่ละธุรกิจ เพื่อไม่ให้หน้าที่นำออกแล้วกลับขึ้นมา',
    zh: '此来源须为每家商户提供编号，以免已下架的页面再次出现。',
  },
  FACTS_INCOMPLETE: {
    en: 'A page needs a name, a kind of business and a point on the map.',
    th: 'หน้าธุรกิจต้องมีชื่อ ประเภทธุรกิจ และพิกัด',
    zh: '页面须有名称、商户类型和坐标。',
  },
  LISTING_NOT_FOUND: {
    en: 'There is no such page.',
    th: 'ไม่พบหน้านี้',
    zh: '找不到此页面。',
  },
};

export function unclaimedRefusal(code: UnclaimedRefusal['code']): UnclaimedRefusal {
  return { code, message: REFUSALS[code] };
}

/**
 * Whether a source may be written down at all.
 *
 * `lawfulBasis` is free text on purpose: it is a sentence somebody has to be
 * willing to write and to defend, and a dropdown would let it be chosen
 * without being thought about.
 */
export function checkSource(source: ListingSource, lawfulBasis: string): UnclaimedRefusal | null {
  if (!(SOURCE_KINDS as readonly string[]).includes(source.kind)) {
    return unclaimedRefusal('SOURCE_NOT_ALLOWED');
  }
  if (source.kind !== 'owner' && (source.attribution.trim() === '' || source.licence.trim() === '')) {
    return unclaimedRefusal('MISSING_ATTRIBUTION');
  }
  // Without an id a removed page cannot be recognised when the source is read again.
  if (source.kind !== 'owner' && !source.ref?.trim()) return unclaimedRefusal('SOURCE_REF_MISSING');
  if (lawfulBasis.trim().length < 10) return unclaimedRefusal('NO_LAWFUL_BASIS');
  return null;
}

/**
 * What a page may say about itself.
 *
 * The only function any screen should ask, so that no screen can invent a
 * friendlier word for a page nobody has checked.
 */
export function claimedLabel(state: ListingClaimState): { label: Bilingual; meaning: Bilingual; vouched: false } {
  return { label: LISTING_CLAIM_LABEL[state], meaning: LISTING_CLAIM_MEANING[state], vouched: false };
}

/**
 * Whether a listing may be shown to a traveller at all.
 *
 * Removed pages are not shown, ever. Everything else is, with its state beside
 * it - hiding an unclaimed page would hide the whole point of having it.
 */
export function isPublishable(state: ListingClaimState): boolean {
  return state !== 'removed';
}

/** How long an owner should wait for a removal. Ours to keep, not the law's. */
export const REMOVAL_PROMISE_HOURS = 24;
