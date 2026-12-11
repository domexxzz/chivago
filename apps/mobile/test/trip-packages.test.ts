/**
 * A crossing and a place to stay, as the traveller sees them. CHV-31.
 *
 * THE SCREEN DOES NOT COMPOSE SENTENCES ABOUT PACKAGES, the same rule
 * `BoatScreen.tsx` keeps and for a sharper reason: the sentences this one
 * renders say that neither half is reserved, and that when one half ends the
 * OTHER IS STILL STANDING AND STILL THEIRS TO CANCEL. A screen free to write
 * its own would write the friendly version - "trip cancelled" - and somebody
 * would walk away from a held seat believing it was given back.
 *
 * So the tests here are about words, and about three refusals:
 *
 *   - a package never reads as a booking, and never carries a price;
 *   - untying never reads as cancelling;
 *   - an empty list never reads as "nothing is available".
 */
import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';

import type { TripBundleView } from '@chivago/core';
import { TripPackagesScreen } from '../src/screens/TripPackagesScreen.tsx';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { __resetServerConfig } from '../src/state/server-config.ts';
import { mountScreen, server } from './interact.ts';

const SAYS = {
  both: {
    en: 'A crossing and a place to stay, asked for together. Neither is reserved: the seats are a request to the boat operator, and Sichang View answers about the room in their own words.',
    th: 'ขอไว้ทั้งเรือและที่พักพร้อมกัน ทั้งสองอย่างยังไม่ใช่การจอง',
    zh: '渡船与住宿一起提出。两者都不是预订。',
  },
  boatOnly: {
    en: 'Sichang View is no longer being asked about a room. Your seats on the crossing are still yours — nothing here gave them back, and giving them back is still up to you.',
    th: 'คำถามเรื่องห้องกับ Sichang View จบลงแล้ว แต่ที่นั่งบนเรือยังเป็นของคุณ',
    zh: '关于 Sichang View 房间的咨询已经结束，但渡船的座位仍然是你的。',
  },
  untied: {
    en: 'The crossing and the place to stay are no longer read together. Neither was cancelled: the seats are still held and the question is still open.',
    th: 'เรือข้ามฝากและที่พักไม่ได้ถูกอ่านรวมกันแล้ว แต่ไม่มีอะไรถูกยกเลิก',
    zh: '渡船与住宿不再一起显示，但两者都没有被取消。',
  },
};

const pack = (over: Partial<TripBundleView> = {}): TripBundleView => ({
  id: 'b1',
  userId: 'test-user',
  holdId: 'h1',
  inquiryId: 'i1',
  createdAt: '2027-01-10T03:00:00.000Z',
  untiedAt: null,
  boat: {
    id: 'h1', crossingId: 'x-sichang', departDate: '2027-01-19', departTime: '07:30',
    seats: 2, wasCounted: false, status: 'open',
    createdAt: '2027-01-10T03:00:00.000Z', cancelledAt: null, cancelledBy: null,
  },
  stay: {
    id: 'i1', listingId: 'l1', userId: 'test-user', forDate: '2027-01-19', partySize: 2,
    message: 'A room for the night?', state: 'sent', sentAt: '2027-01-10T03:00:00.000Z',
    answeredAt: null, answer: null, quoteTHB: null, now: 'sent', booking: null,
  },
  stayName: 'Sichang View',
  standing: { boat: 'standing', stay: 'standing' },
  state: 'both',
  says: SAYS.both,
  ...over,
});

let restore: () => void = () => {};
const props = () => ({ onBack: () => {}, onToast: () => {}, onOpenBoats: () => {}, onOpenStays: () => {} });

const mount = async (routes: Record<string, unknown> = {}) => {
  const s = server({
    'GET /trip-packages': { packages: [] },
    'GET /boats/holds': { holds: [] },
    'GET /inquiries': [],
    ...routes,
  });
  restore = s.restore;
  const ui = await mountScreen(h(TripPackagesScreen, props()));
  return { ui, calls: s.calls };
};

beforeEach(() => { __setLocaleForTests('en'); __resetServerConfig(); });
afterEach(() => { restore(); restore = () => {}; __setLocaleForTests('en'); });

describe('A PACKAGE IS NOT A BOOKING, AND THE SCREEN NEVER SUGGESTS IT IS', () => {
  test('the standing refusal is on the screen before any package is', async () => {
    const { ui } = await mount();
    assert.match(ui.text(), /not a booking/i, 'the refusal that governs this screen is missing');
  });

  test('it never puts a price, a total or a discount on a package', async () => {
    const { ui } = await mount({ 'GET /trip-packages': { packages: [pack()] } });
    const said = ui.text();
    for (const invented of [/\bTHB\b/, /\bbaht\b/i, /บาท/, /total/i, /discount/i, /\bdeal\b/i, /save \d/i]) {
      assert.doesNotMatch(said, invented, `the screen priced a package: ${invented}`);
    }
  });

  test('it never calls either half confirmed or booked', async () => {
    const { ui } = await mount({ 'GET /trip-packages': { packages: [pack()] } });
    assert.doesNotMatch(ui.text(), /\bconfirmed\b|\bbooked\b/i);
  });

  /*
    "Reserved" IS on this screen, and has to be - the refusals say "nothing is
    reserved" and "neither is reserved". A test banning the word outright
    would have deleted the very sentences it was written to protect. What
    must never appear is the word used as a CLAIM, so every occurrence is
    read with the words before it and has to be a denial.
  */
  test('every mention of being reserved is a denial, never a claim', async () => {
    const { ui } = await mount({ 'GET /trip-packages': { packages: [pack()] } });
    const mentions = [...ui.text().matchAll(/(?:\S+\s+){0,4}reserved/gi)].map((m) => m[0]);
    assert.ok(mentions.length > 0, 'the refusals that say nothing is reserved are missing');
    for (const mention of mentions) {
      assert.match(
        mention, /\bnot\b|\bnothing\b|\bneither\b|\bno\b/i,
        `the screen claimed something was reserved: "${mention}"`,
      );
    }
  });

  test('the sentence about a package is the server’s, not one the screen wrote', async () => {
    const { ui } = await mount({ 'GET /trip-packages': { packages: [pack()] } });
    assert.match(ui.text(), /Neither is reserved/);
    assert.match(ui.text(), /Sichang View answers about the room in their own words/);
  });
});

describe('WHEN HALF A PACKAGE ENDS, THE OTHER HALF IS NAMED AS STILL STANDING', () => {
  test('it renders the server’s sentence for a half that is gone', async () => {
    const { ui } = await mount({
      'GET /trip-packages': {
        packages: [pack({
          state: 'boat-only',
          standing: { boat: 'standing', stay: 'ended' },
          stay: { ...pack().stay, state: 'declined', now: 'declined', answeredAt: '2027-01-11T03:00:00.000Z', answer: 'Full that week' },
          says: SAYS.boatOnly,
        })],
      },
    });
    const said = ui.text();
    assert.match(said, /Your seats on the crossing are still yours/);
    assert.doesNotMatch(
      said, /trip cancelled|both cancelled|everything is cancelled/i,
      'the screen reported one half ending as the whole trip ending',
    );
  });

  test('a package with nothing left is still shown, not quietly dropped', async () => {
    const gone = pack({
      state: 'neither',
      standing: { boat: 'ended', stay: 'ended' },
      boat: { ...pack().boat, status: 'cancelled', cancelledAt: '2027-01-11T03:00:00.000Z', cancelledBy: 'traveller' },
      stay: { ...pack().stay, state: 'withdrawn', now: 'withdrawn' },
      says: { en: 'Neither half of this trip is still standing.', th: 'การเดินทางนี้ไม่เหลือทั้งสองส่วน', zh: '这趟行程两边都已结束。' },
    });
    const { ui } = await mount({ 'GET /trip-packages': { packages: [gone] } });
    assert.match(ui.text(), /Neither half of this trip is still standing/);
  });
});

describe('UNTYING IS NOT CANCELLING, AND THE BUTTON SAYS SO BEFORE IT IS PRESSED', () => {
  test('nothing on the screen offers to cancel a package', async () => {
    const { ui } = await mount({ 'GET /trip-packages': { packages: [pack()] } });
    const cancels = ui.labels().filter((l) => /cancel (the )?(trip|package)|ยกเลิกทริป|ยกเลิกแพ็ก/i.test(l));
    assert.deepEqual(cancels, [], `a package offered to cancel itself: ${cancels.join(', ')}`);
  });

  test('the warning that untying cancels neither half is shown beside the control', async () => {
    const { ui } = await mount({ 'GET /trip-packages': { packages: [pack()] } });
    assert.match(ui.text(), /cancels neither|Neither .* cancelled/i);
  });

  test('pressing it calls the server and renders the server’s answer', async () => {
    const { ui, calls } = await mount({
      'GET /trip-packages': { packages: [pack()] },
      'POST /trip-packages/b1/untie': { untied: true, because: null, says: SAYS.untied },
    });
    await ui.press(/untie/i);
    assert.ok(
      calls.some((c) => c.method === 'POST' && c.path === '/trip-packages/b1/untie'),
      'untying did not reach the server',
    );
    assert.match(ui.text(), /Neither was cancelled/);
  });
});

describe('AN EMPTY LIST MEANS NOTHING IS TIED, NOT THAT NOTHING IS AVAILABLE', () => {
  test('it says there is no trip tied yet, without claiming anything about boats or rooms', async () => {
    const { ui } = await mount();
    const said = ui.text();
    assert.match(said, /not tied|nothing tied|no trip/i);
    assert.doesNotMatch(
      said, /\bno boats\b|\bno rooms\b|\bnothing available\b|\bfully booked\b/i,
      'an empty package list was reported as a fact about the island',
    );
  });

  test('with no seats held, it points at the boats rather than offering a dead form', async () => {
    const { ui } = await mount();
    const tie = ui.labels().filter((l) => /^tie\b/i.test(l));
    assert.deepEqual(tie, [], `the screen offered to tie with nothing to tie: ${tie.join(', ')}`);
    assert.match(ui.text(), /seats|crossing/i);
  });
});
