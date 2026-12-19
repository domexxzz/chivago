/**
 * Talking to a boat: one thread between a traveller and a registered boat.
 *
 * Asked for on 19 Dec 2026 as "chat for seats": before a traveller books, or
 * after, they ask the boat the things a timetable cannot answer - is there
 * room for six at 10:30, can it wait ten minutes, where on the pier is it.
 *
 * WHO MAY SPEAK FIRST. Only the traveller. A boat answers a thread somebody
 * opened; it cannot write to a stranger, so registering a business is never
 * a way to message people who did not ask. And only a boat the team checked
 * takes a first message, the same rule that keeps an unchecked boat off the
 * boat page (boat-desk.ts).
 *
 * WHAT IS WRITTEN STAYS WRITTEN. A message is not edited or taken back, so
 * "you said there was room" means the same thing to both of them later.
 * The service keeps that in the database, not only here.
 *
 * NOTHING HERE IS A BOOKING. A boat saying "yes, come" in a chat holds no
 * seat; the seat is held on the boat page, and the thread says so.
 */

import type { Bilingual } from './types.ts';

type Words = Bilingual & { zh: string };

/** Longest message, in characters as a person counts them. */
export const BOAT_CHAT_MAX_LENGTH = 1000;
/** Messages one sender may send in an hour, across all their threads. */
export const BOAT_CHAT_HOURLY_LIMIT = 30;
/** How often an open thread asks for new messages, in milliseconds. */
export const BOAT_CHAT_POLL_MS = 5_000;

export type BoatChatSide = 'traveller' | 'boat';

export interface BoatChatMessage {
  id: string;
  from: BoatChatSide;
  body: string;
  sentAt: string;
  /** When the other side opened the thread after it arrived; null until then. */
  readAt: string | null;
  /** True when the person asking wrote it. */
  mine: boolean;
}

/** One of a traveller's threads, for their list. */
export interface TravellerBoatChat {
  boatId: string;
  boatName: string;
  last: { from: BoatChatSide; body: string; sentAt: string };
  /** Messages from the boat the traveller has not opened. */
  unread: number;
}

/** One of a boat's threads, for the seller's list. */
export interface BoatDeskChat {
  travellerId: string;
  guestName: string;
  last: { from: BoatChatSide; body: string; sentAt: string };
  /** Messages from the traveller the boat has not opened. */
  unread: number;
}

export type BoatChatProblem = 'empty' | 'too-long';

/**
 * What a typed message becomes before it is stored, or why it cannot be.
 *
 * Line breaks are kept - "08:00 full / 10:30 six seats" is a real answer -
 * but carriage returns become plain newlines, other control characters go,
 * and the ends are trimmed. Length is counted in characters, not UTF-16
 * units, so an emoji is one and the limit matches the database's.
 */
export function readChatBody(raw: unknown): { body: string } | { problem: BoatChatProblem } {
  if (typeof raw !== 'string') return { problem: 'empty' };
  // eslint-disable-next-line no-control-regex
  const body = raw.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim();
  const length = Array.from(body).length;
  if (length === 0) return { problem: 'empty' };
  if (length > BOAT_CHAT_MAX_LENGTH) return { problem: 'too-long' };
  return { body };
}

/** A message cut short for a list row, on a character boundary. */
export function chatPreview(body: string, max = 80): string {
  const oneLine = body.replace(/\s+/g, ' ').trim();
  const chars = Array.from(oneLine);
  return chars.length <= max ? oneLine : `${chars.slice(0, max - 1).join('')}…`;
}

export const BOAT_CHAT_PROBLEM: Readonly<Record<BoatChatProblem, Words>> = {
  empty: { en: 'Write a message first.', th: 'พิมพ์ข้อความก่อน', zh: '请先输入消息。' },
  'too-long': {
    en: `A message is at most ${BOAT_CHAT_MAX_LENGTH} characters.`,
    th: `ข้อความยาวได้ไม่เกิน ${BOAT_CHAT_MAX_LENGTH} ตัวอักษร`,
    zh: `每条消息最多 ${BOAT_CHAT_MAX_LENGTH} 个字符。`,
  },
};

/** Said at the top of every thread, to both sides. */
export const BOAT_CHAT_NOT_A_BOOKING: Words = {
  en: 'A chat holds no seat. Book on the boat page; pay the boat, never ChivarGo.',
  th: 'แชทไม่ได้จองที่นั่งให้ จองในหน้าเรือ และจ่ายเงินให้เรือเท่านั้น ChivarGo ไม่รับเงิน',
  zh: '聊天不会预留座位。请在船班页面预订；钱付给船方，ChivarGo 不收款。',
};
