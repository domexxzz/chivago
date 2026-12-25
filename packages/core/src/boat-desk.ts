/**
 * A boat that registered itself, and the ticket its seller confirms.
 *
 * WHY THIS EXISTS. Every number a seat depends on - how many the boat takes,
 * what it costs - was null in `boat.ts`, because nobody who runs a boat had
 * said. The way to get it said is to let the boat say it: the owner registers
 * on their own phone, and what they type is `saidBy: 'operator'`, which is
 * exactly the voice `boat.ts` has been waiting for.
 *
 * THE TEAM CHECKS A BOAT BEFORE ANY TRAVELLER SEES IT. Registering is open to
 * anybody who signs up as a business, and a registered boat shows a PromptPay
 * code that travellers pay. A boat that is not the boat it says it is would be
 * a way to take a stranger's fare, so `registeredCrossings` returns nothing
 * until the team has stood at the pier and marked it `verified`.
 *
 * THE APP STILL TAKES NO MONEY. Cash is paid at the pier; PromptPay is paid
 * to the boat's own account (promptpay.ts). Either way the seller confirms
 * the booking by hand, with one tap or by scanning the traveller's ticket,
 * because nothing here can see whether money changed hands.
 */

import { BOAT_PIERS, type BoatCrossing, type BoatPier, type BoatSailing, type Stated } from './boat.ts';
import type { Bilingual } from './types.ts';
import { islandDateKey } from './wallet.ts';
import { isPromptPayId, normalisePromptPayId } from './promptpay.ts';

export type BoatPay = 'cash' | 'promptpay';

/**
 * A scheduled crossing, or the fast one.
 *
 * Two values, not a free-text label, because the traveller's page lists them
 * under separate headings and a third spelling of "speedboat" would quietly
 * fall out of both.
 */
export type BoatKind = 'ferry' | 'speedboat';
export const BOAT_KINDS: readonly BoatKind[] = ['ferry', 'speedboat'];
export const BOAT_KIND_WORDS: Record<BoatKind, Bilingual> = {
  ferry: { en: 'Scheduled ferry', th: 'เรือข้ามฟากตามรอบ', zh: '班次渡轮' },
  speedboat: { en: 'Speedboat', th: 'เรือเร็ว', zh: '快艇' },
};

/** What sort of boat it is and how long it takes, in the owner's voice. No time when they gave none. */
export function sayBoatKind(kind: BoatKind, minutes: number | null): Bilingual {
  const word = BOAT_KIND_WORDS[kind];
  if (minutes === null) return word;
  return {
    en: `${word.en} · about ${minutes} minutes, says the boat's owner`,
    th: `${word.th} · ประมาณ ${minutes} นาที ตามที่เจ้าของเรือบอก`,
    zh: `${word.zh} · 约 ${minutes} 分钟（船主提供）`,
  };
}
export type BoatStatus = 'pending' | 'verified' | 'refused';

/** A boat as its owner registered it. */
export interface RegisteredBoat {
  id: string;
  name: string;
  fromPierId: string;
  toPierId: string;
  /** `HH:MM`, daily, from `fromPierId`. */
  timesOut: string[];
  /** `HH:MM`, daily, back from `toPierId`. Empty when it does not come back. */
  timesBack: string[];
  /** Passenger seats per sailing, as the owner counted them. */
  seats: number;
  /** One adult, one way, in whole baht. */
  fareThb: number;
  /** Ten-digit mobile or thirteen-digit id, digits only. Null: cash only. */
  promptPay: string | null;
  /** A business contact they chose to publish. */
  contact: string | null;
  /*
    WHAT SORT OF BOAT. A ferry leaves on its printed times whoever turns up;
    a speedboat is the fast, dearer crossing. They are listed apart because a
    traveller choosing between 45 minutes at 60 baht and 15 at several hundred
    is choosing between two different things, and one list of times would hide
    that. It changes nothing a seat does - both still sell seats the same way.
  */
  kind: BoatKind;
  /*
    How long the crossing takes, in minutes, as the OWNER counted it - the
    `saidBy: 'operator'` voice this whole file exists to collect. Null while
    they have not said: an empty line, never a guess from the boat's kind.
  */
  minutesEach: number | null;
  /*
    What the whole boat costs for one sailing, in whole baht. Null means this
    boat is not for hire as a whole, which is the default and most boats.
    A price here is what the owner will HONOUR, not what they will quote: the
    request a traveller sends carries this number, so the sum cannot move
    between the asking and the answering.
  */
  wholeBoatThb: number | null;
  status: BoatStatus;
  /** Why the team refused it, in the team's words, shown to the owner. */
  refusedBecause: string | null;
  createdAt: string;
  updatedAt: string;
  verifiedAt: string | null;
}

/** The fields an owner fills in. */
export type BoatInput = Pick<
  RegisteredBoat,
  'name' | 'fromPierId' | 'toPierId' | 'timesOut' | 'timesBack' | 'seats' | 'fareThb' | 'promptPay' | 'contact'
  | 'kind' | 'minutesEach' | 'wholeBoatThb'
>;

export type BoatInputProblem =
  | 'name' | 'route' | 'times' | 'seats' | 'fare' | 'promptpay' | 'contact'
  | 'kind' | 'minutes' | 'wholeboat';

/** Limits that keep a typing slip from becoming a timetable. */
export const BOAT_LIMITS = {
  nameMin: 2,
  nameMax: 60,
  contactMax: 80,
  timesPerWayMax: 40,
  seatsMax: 500,
  fareMaxThb: 10_000,
  /*
    Four hours. Ko Loy to Si Chang is 45 minutes and the fast boat 15, so this
    is nowhere near a real crossing - it is the ceiling that catches somebody
    typing the clock time into the minutes box.
  */
  minutesMax: 240,
  /*
    A whole boat costs more than one seat, so it gets its own ceiling. Charters
    quoted around 1,800 baht in late 2026; 200,000 is far above anything on
    this crossing and still stops a stray extra zero becoming a price.
  */
  wholeBoatMaxThb: 200_000,
} as const;

const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** "9:15" and "09:15" are the same sailing; anything else is not a time. */
function readTimes(raw: unknown): string[] | null {
  const parts = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[\s,;/]+/) : raw == null ? [] : null;
  if (parts === null) return null;
  const times = new Set<string>();
  for (const part of parts) {
    const text = String(part).trim().replace('.', ':');
    if (!text) continue;
    const m = TIME.exec(text);
    if (!m) return null;
    times.add(`${m[1].padStart(2, '0')}:${m[2]}`);
  }
  return [...times].sort();
}

const wholeNumber = (raw: unknown): number | null => {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw.trim()) : Number.NaN;
  return Number.isInteger(n) ? n : null;
};

/**
 * Read what the form sent. Every problem is returned at once, so the owner
 * fixes the form in one go rather than being sent back for each field.
 */
export function readBoatInput(
  raw: Record<string, unknown>, piers: readonly BoatPier[] = BOAT_PIERS,
): { boat: BoatInput | null; problems: BoatInputProblem[] } {
  const problems: BoatInputProblem[] = [];

  const name = typeof raw.name === 'string' ? raw.name.trim().replace(/\s+/g, ' ') : '';
  if (name.length < BOAT_LIMITS.nameMin || name.length > BOAT_LIMITS.nameMax) problems.push('name');

  const fromPierId = typeof raw.fromPierId === 'string' ? raw.fromPierId : '';
  const toPierId = typeof raw.toPierId === 'string' ? raw.toPierId : '';
  const from = piers.find((p) => p.id === fromPierId);
  const to = piers.find((p) => p.id === toPierId);
  if (!from || !to || from.id === to.id || from.area !== to.area) problems.push('route');

  const timesOut = readTimes(raw.timesOut);
  const timesBack = readTimes(raw.timesBack);
  if (timesOut === null || timesBack === null
    || timesOut.length + timesBack.length === 0
    || timesOut.length > BOAT_LIMITS.timesPerWayMax || timesBack.length > BOAT_LIMITS.timesPerWayMax) {
    problems.push('times');
  }

  const seats = wholeNumber(raw.seats);
  if (seats === null || seats < 1 || seats > BOAT_LIMITS.seatsMax) problems.push('seats');

  const fareThb = wholeNumber(raw.fareThb);
  if (fareThb === null || fareThb < 0 || fareThb > BOAT_LIMITS.fareMaxThb) problems.push('fare');

  const promptPayRaw = typeof raw.promptPay === 'string' ? raw.promptPay.trim() : '';
  if (promptPayRaw && !isPromptPayId(promptPayRaw)) problems.push('promptpay');

  const contact = typeof raw.contact === 'string' ? raw.contact.trim() : '';
  if (contact.length > BOAT_LIMITS.contactMax) problems.push('contact');

  /*
    A boat that says nothing is a ferry. That is not a guess about the boat:
    every boat registered before this field existed is a scheduled crossing,
    and reading them as anything else would move them in the traveller's list
    without their owner touching the form.
  */
  const kind: BoatKind = raw.kind === undefined || raw.kind === null || raw.kind === ''
    ? 'ferry'
    : BOAT_KINDS.includes(raw.kind as BoatKind) ? raw.kind as BoatKind : (problems.push('kind'), 'ferry');

  /* Blank is "I have not said", which is a fact. Nonsense is a problem. */
  const minutesEach = blankable(raw.minutesEach);
  if (minutesEach === 'bad' || (typeof minutesEach === 'number' && (minutesEach < 1 || minutesEach > BOAT_LIMITS.minutesMax))) {
    problems.push('minutes');
  }

  /* Likewise blank: most boats are not for hire whole, and that is the default. */
  const wholeBoatThb = blankable(raw.wholeBoatThb);
  if (wholeBoatThb === 'bad'
    || (typeof wholeBoatThb === 'number' && (wholeBoatThb < 1 || wholeBoatThb > BOAT_LIMITS.wholeBoatMaxThb))) {
    problems.push('wholeboat');
  }

  if (problems.length > 0) return { boat: null, problems };
  return {
    boat: {
      name, fromPierId, toPierId,
      timesOut: timesOut ?? [], timesBack: timesBack ?? [],
      seats: seats as number, fareThb: fareThb as number,
      promptPay: promptPayRaw ? normalisePromptPayId(promptPayRaw) : null,
      contact: contact || null,
      kind,
      minutesEach: minutesEach === 'bad' ? null : minutesEach,
      wholeBoatThb: wholeBoatThb === 'bad' ? null : wholeBoatThb,
    },
    problems: [],
  };
}

/**
 * A number the owner may leave empty.
 *
 * `null` is "they left it blank", a number is what they typed, and `'bad'` is
 * neither - kept apart from `null` so a mistyped box is reported rather than
 * silently stored as "not said".
 */
function blankable(raw: unknown): number | null | 'bad' {
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) return null;
  const n = wholeNumber(raw);
  return n === null ? 'bad' : n;
}

/** What each problem means, for the line under the field. */
export const BOAT_INPUT_PROBLEM: Record<BoatInputProblem, Bilingual> = {
  name: { en: 'Give the boat a name, 2 to 60 letters.', th: 'ใส่ชื่อเรือ 2 ถึง 60 ตัวอักษร', zh: '请填写船名，2 到 60 个字。' },
  route: { en: 'Choose two different piers on the same crossing.', th: 'เลือกท่าเรือต้นทางและปลายทางที่ไม่ซ้ำกัน', zh: '请选择两个不同的码头。' },
  times: { en: 'Write at least one sailing time, like 08:00, 10:30.', th: 'ใส่เวลาเรือออกอย่างน้อยหนึ่งรอบ เช่น 08:00, 10:30', zh: '请至少填写一个开船时间，例如 08:00, 10:30。' },
  seats: { en: 'Seats must be a whole number from 1 to 500.', th: 'จำนวนที่นั่งต้องเป็นเลขเต็ม 1 ถึง 500', zh: '座位数须为 1 到 500 的整数。' },
  fare: { en: 'The fare must be whole baht, 0 or more.', th: 'ค่าโดยสารต้องเป็นบาทเต็ม ตั้งแต่ 0 ขึ้นไป', zh: '票价须为整数泰铢，0 或以上。' },
  promptpay: { en: 'PromptPay must be a 10-digit mobile number or a 13-digit ID. Leave it empty for cash only.', th: 'พร้อมเพย์ต้องเป็นเบอร์มือถือ 10 หลัก หรือเลขประจำตัว 13 หลัก ถ้ารับแต่เงินสดให้เว้นว่าง', zh: 'PromptPay 须为 10 位手机号或 13 位证件号。只收现金请留空。' },
  contact: { en: 'Keep the contact under 80 letters.', th: 'ช่องทางติดต่อยาวได้ไม่เกิน 80 ตัวอักษร', zh: '联系方式请少于 80 个字。' },
  kind: { en: 'Choose a scheduled ferry or a speedboat.', th: 'เลือกว่าเป็นเรือข้ามฟากตามรอบ หรือเรือเร็ว', zh: '请选择班次渡轮或快艇。' },
  minutes: { en: 'Crossing time must be whole minutes, 1 to 240. Leave it empty if you would rather not say.', th: 'เวลาเดินทางต้องเป็นนาทีเต็ม 1 ถึง 240 ถ้ายังไม่อยากระบุให้เว้นว่าง', zh: '航程须为 1 到 240 的整数分钟。不想填写可留空。' },
  wholeboat: { en: 'The whole-boat price must be whole baht, 1 to 200,000. Leave it empty if you do not hire the boat out whole.', th: 'ราคาเหมาลำต้องเป็นบาทเต็ม 1 ถึง 200,000 ถ้าไม่รับเหมาลำให้เว้นว่าง', zh: '包船价格须为 1 到 200,000 的整数泰铢。不提供包船请留空。' },
};

/** Does this boat take a whole-boat booking? Only if its owner priced one. */
export const hiresWhole = (boat: Pick<RegisteredBoat, 'wholeBoatThb'>): boolean =>
  boat.wholeBoatThb !== null && boat.wholeBoatThb > 0;

/**
 * How a registered boat is paid: always cash, PromptPay when it gave a
 * number and there is a fare to pay. A QR for ฿0.00 is refused by many bank
 * apps, and a free boat has nothing to transfer.
 */
export const paysOf = (boat: Pick<RegisteredBoat, 'promptPay' | 'fareThb'>): BoatPay[] =>
  boat.promptPay && boat.fareThb > 0 ? ['cash', 'promptpay'] : ['cash'];

const CROSSING_ID = /^boat-([0-9a-f-]{36})-(out|back)$/;

/** Which registered boat a crossing is, or null for the surveyed catalogue. */
export function registeredBoatIdOf(crossingId: string): { boatId: string; direction: 'out' | 'back' } | null {
  const m = CROSSING_ID.exec(crossingId);
  return m ? { boatId: m[1], direction: m[2] as 'out' | 'back' } : null;
}

/**
 * The crossings a boat adds to the boat page - none until the team checked it.
 *
 * Its sailings, seats and fare are `saidBy: 'operator'`, read on the day the
 * team checked the boat: that is the day somebody stood beside it and the
 * owner's word became something this app repeats.
 */
export function registeredCrossings(
  boat: RegisteredBoat, piers: readonly BoatPier[] = BOAT_PIERS,
): BoatCrossing[] {
  if (boat.status !== 'verified') return [];
  const from = piers.find((p) => p.id === boat.fromPierId);
  if (!from) return [];

  const readOn = islandDateKey(new Date(boat.verifiedAt ?? boat.updatedAt));
  const source = `Registered in ChivarGo by the boat's owner; checked by the ChivarGo team on ${readOn}`;
  const stated = <T>(value: T): Stated<T> => ({ value, saidBy: 'operator', readOn, source });
  const sailings = (times: string[]): BoatSailing[] =>
    times.map((at) => ({ at, days: 'daily', saidBy: 'operator', readOn, note: null }));

  const crossing = (direction: 'out' | 'back', times: string[]): BoatCrossing => ({
    id: `boat-${boat.id}-${direction}`,
    operatorId: `boat-${boat.id}`,
    fromPierId: direction === 'out' ? boat.fromPierId : boat.toPierId,
    toPierId: direction === 'out' ? boat.toPierId : boat.fromPierId,
    area: from.area,
    departures: { kind: 'stated', sailings: sailings(times) },
    /*
      The owner's own figure, in the owner's own voice - which is what this
      whole file exists to collect. Null while they have not said: the page
      shows no crossing time rather than one we made up.
    */
    crossingMinutes: boat.minutesEach === null ? null : stated(boat.minutesEach),
    seats: stated(boat.seats),
    /*
      `wholeBoatThb` has been on the fare all along; until now no boat had
      said one. A boat not hired out whole leaves it null, as before.
    */
    fare: stated({ adultThb: boat.fareThb, childThb: null, wholeBoatThb: boat.wholeBoatThb, excludes: null }),
    source,
  });

  return [
    ...(boat.timesOut.length > 0 ? [crossing('out', boat.timesOut)] : []),
    ...(boat.timesBack.length > 0 ? [crossing('back', boat.timesBack)] : []),
  ];
}

// ---------------------------------------------------------------------------
// The ticket
// ---------------------------------------------------------------------------

/**
 * Six letters and digits a seller can read off a cracked screen in the sun.
 * No 0/O, 1/I/L, 2/Z, 5/S, 6/G or 8/B: each pair reads as the other.
 */
export const TICKET_ALPHABET = 'ACDEFHJKMNPQRTUVWXY3479';
export const TICKET_LENGTH = 6;
const TICKET_PREFIX = 'CHIVARGO-BOAT:';

export const isTicketCode = (code: string): boolean =>
  code.length === TICKET_LENGTH && [...code].every((ch) => TICKET_ALPHABET.includes(ch));

/** A new code from random bytes. The caller retries on the rare collision. */
export function ticketCodeFrom(bytes: Uint8Array): string {
  let code = '';
  for (let i = 0; i < TICKET_LENGTH; i += 1) code += TICKET_ALPHABET[bytes[i] % TICKET_ALPHABET.length];
  return code;
}

/** What the ticket's QR code says. */
export const ticketQrText = (code: string): string => `${TICKET_PREFIX}${code}`;

/** A scan or a typed code, as a ticket code, or null when it is not one. */
export function ticketFromScan(text: string): string | null {
  const trimmed = text.trim().toUpperCase();
  const code = trimmed.startsWith(TICKET_PREFIX) ? trimmed.slice(TICKET_PREFIX.length) : trimmed;
  return isTicketCode(code) ? code : null;
}

// ---------------------------------------------------------------------------
// What the seller sees
// ---------------------------------------------------------------------------

/** One booking on the seller's list. */
export interface BoatDeskBooking {
  holdId: string;
  direction: 'out' | 'back';
  departDate: string;
  departTime: string;
  seats: number;
  /** The name on the traveller's account, which is what they will say at the pier. */
  guestName: string;
  pay: BoatPay;
  amountThb: number;
  ticket: string;
  status: 'open' | 'cancelled';
  confirmedAt: string | null;
  createdAt: string;
}

export const BOAT_STATUS_WORDS: Record<BoatStatus, Bilingual> = {
  pending: {
    en: 'Waiting for the ChivarGo team to check your boat. Travellers will see it once it is checked.',
    th: 'รอทีม ChivarGo ตรวจเรือของคุณ นักท่องเที่ยวจะเห็นเรือหลังตรวจเสร็จ',
    zh: '等待 ChivarGo 团队核实您的船。核实后旅客才能看到。',
  },
  verified: {
    en: 'Checked. Travellers can book your boat in the app.',
    th: 'ตรวจแล้ว นักท่องเที่ยวจองเรือของคุณในแอปได้แล้ว',
    zh: '已核实。旅客可以在应用中预订您的船。',
  },
  refused: {
    en: 'The team could not check this boat. Read why, fix it and save again.',
    th: 'ทีมยังตรวจเรือลำนี้ไม่ผ่าน อ่านเหตุผล แก้ไข แล้วบันทึกอีกครั้ง',
    zh: '团队未能核实此船。请查看原因，修改后再保存。',
  },
};

/** What booking a registered boat gets you, in place of "pay at the pier". */
export function sayRegisteredBooking(pays: readonly BoatPay[]): Bilingual {
  return pays.includes('promptpay')
    ? {
      en: 'Book your seats here. Pay cash at the pier, or scan the boat\'s own PromptPay - the money goes to the boat, not to this app. The seller confirms your ticket.',
      th: 'จองที่นั่งได้ที่นี่ จ่ายเงินสดที่ท่าเรือ หรือสแกนพร้อมเพย์ของเรือ เงินเข้าเรือโดยตรง ไม่ผ่านแอป แล้วคนขายตั๋วจะยืนยันให้',
      zh: '在此预订座位。到码头付现金，或扫描船家的 PromptPay——钱直接付给船家，不经过本应用。售票员会确认您的票。',
    }
    : {
      en: 'Book your seats here and pay cash at the pier. The seller confirms your ticket.',
      th: 'จองที่นั่งได้ที่นี่ แล้วจ่ายเงินสดที่ท่าเรือ คนขายตั๋วจะยืนยันให้',
      zh: '在此预订座位，到码头付现金。售票员会确认您的票。',
    };
}
