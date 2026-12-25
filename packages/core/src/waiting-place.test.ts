import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { FEATURED_PLACES } from './featured.ts';
import { SEED_PLACES } from './seed.ts';
import {
  WAIT_MIN_DAYS, daysSinceCheckin, isDaylightToSetOut, keepsHours, placeToCallOn, waitLine, type WaitingCandidate,
} from './waiting-place.ts';

/** 10:00 on the island. */
const NOW = new Date('2026-12-26T03:00:00Z');

const at = (id: string, days: number | null | undefined, over: Partial<WaitingCandidate> = {}): WaitingCandidate => ({
  id, meta: 'Beach · Outdoor', lat: 13.15, lng: 100.81,
  crowd: {
    checkinsLastHour: 0, windowMinutes: 60, countedAt: NOW.toISOString(),
    ...(days === undefined ? {} : { daysSinceCheckin: days }),
  },
  ...over,
});
const chosen = (places: WaitingCandidate[], here: { lat: number; lng: number } | null = null, now = NOW) =>
  placeToCallOn(places, { now, here })?.id ?? null;

describe('how long since anybody checked in', () => {
  test('counts days on the island calendar, not blocks of 24 hours', () => {
    // 23:30 on the 23rd and 00:30 on the 24th, island time.
    assert.equal(daysSinceCheckin('2026-12-23T16:30:00Z', NOW), 3);
    assert.equal(daysSinceCheckin('2026-12-23T17:30:00Z', NOW), 2);
  });

  test('today is zero, and nobody ever is null rather than a large number', () => {
    assert.equal(daysSinceCheckin('2026-12-26T01:00:00Z', NOW), 0);
    assert.equal(daysSinceCheckin(null, NOW), null);
  });
});

describe('which place is waiting', () => {
  test('the one with the longest wait', () => {
    assert.equal(chosen([at('a', 4), at('b', 11), at('c', 6)]), 'b');
  });

  test('one nobody has ever checked in at has waited longest of all', () => {
    assert.equal(chosen([at('a', 200), at('never', null)]), 'never');
  });

  test(`fewer than ${WAIT_MIN_DAYS} days is not a wait`, () => {
    assert.equal(chosen([at('a', WAIT_MIN_DAYS - 1), at('b', 0)]), null);
    assert.equal(chosen([at('a', WAIT_MIN_DAYS)]), 'a');
  });

  test('a tie goes to the nearer one, and to the given order with no position', () => {
    const far = at('far', null, { lat: 13.18 });
    const near = at('near', null, { lat: 13.151 });
    assert.equal(chosen([far, near], { lat: 13.15, lng: 100.81 }), 'near');
    assert.equal(chosen([far, near]), 'far');
  });

  test('distance never beats a longer wait', () => {
    assert.equal(chosen([at('near', 5), at('far', 6, { lat: 13.18 })], { lat: 13.15, lng: 100.81 }), 'far');
  });

  test('a server that sent no count is not read as "never"', () => {
    assert.equal(chosen([at('old', undefined), { ...at('none', 9), crowd: undefined }]), null);
  });

  test('a count from another day is not today\'s fact', () => {
    // A page left open overnight. "Nobody for 9 days", counted yesterday, may be false now.
    const old = at('a', 9);
    assert.equal(chosen([{ ...old, crowd: { ...old.crowd!, countedAt: '2026-12-25T03:00:00Z' } }]), null);
    assert.equal(chosen([{ ...old, crowd: { ...old.crowd!, countedAt: 'not a date' } }]), null);
  });

  test('a place somebody paid to have pinned is never dressed as this', () => {
    assert.ok(FEATURED_PLACES.length > 0);
    assert.equal(chosen([at(FEATURED_PLACES[0]!, null)]), null);
  });

  test('of the seeded Ko Sichang places only the beach and the palace can be called on', () => {
    const sichang = SEED_PLACES.filter((p) => p.id.startsWith('sc-'));
    assert.ok(sichang.length >= 7);
    const open = sichang.filter((p) => chosen([at(p.id, null, { meta: p.meta })]) !== null).map((p) => p.id);
    assert.deepEqual(open.sort(), ['sc-palace', 'sc-thamphang'],
      'a hospital, a pier, a row of shops and one hotel are not outings, and nobody has confirmed the museum lets visitors in');
  });

  test('the list it was given is not reordered', () => {
    const places = [at('a', 4), at('b', 9)];
    chosen(places);
    assert.deepEqual(places.map((p) => p.id), ['a', 'b']);
  });
});

describe('when it is an invitation at all', () => {
  test('from six in the morning until five in the afternoon, island time', () => {
    const hour = (utc: string) => isDaylightToSetOut(new Date(`2026-12-26T${utc}:00Z`));
    assert.equal(hour('00:00'), true, '07:00');
    assert.equal(hour('09:59'), true, '16:59');
    assert.equal(hour('10:00'), false, '17:00');
    assert.equal(hour('16:00'), false, '23:00');
    assert.equal(hour('22:59'), false, '05:59');
    assert.equal(hour('23:00'), true, '06:00');
  });

  test('nobody is sent out to an empty beach after dark', () => {
    const night = new Date('2026-12-26T14:00:00Z');
    const place = at('a', 9);
    assert.equal(chosen([{ ...place, crowd: { ...place.crowd!, countedAt: night.toISOString() } }], null, night), null);
  });
});

describe('what it says', () => {
  test('the days, and that these are check-ins in this app', () => {
    assert.match(waitLine(9).th, /เช็กอิน.*9 วัน/);
    assert.match(waitLine(9).en, /checked in.*9 days/);
    assert.match(waitLine(9).zh, /9 天/);
  });

  test('never is said as never', () => {
    assert.match(waitLine(null).en, /ChivarGo/);
    assert.match(waitLine(null).th, /ChivarGo/);
    assert.doesNotMatch(waitLine(null).th, /\d/);
  });

  test('it never calls the place quiet or empty: people come who do not use the app', () => {
    for (const days of [3, 40, null]) {
      const said = Object.values(waitLine(days)).join(' ');
      assert.doesNotMatch(said, /quiet|empty|nobody has been|เงียบ|ร้าง|ไม่มีคนมา/i);
    }
  });

  test('a gate that closes is known to have hours, and a beach is not', () => {
    assert.equal(keepsHours({ id: 'm', meta: 'Museum · Sea and island nature' }), true);
    assert.equal(keepsHours({ id: 'p', meta: 'Palace grounds · Outdoor' }), true);
    assert.equal(keepsHours({ id: 'sc-atsadang-bridge', meta: 'Ko Sichang attraction' }), true, 'the bridge is inside the palace');
    assert.equal(keepsHours({ id: 'b', meta: 'Beach · Outdoor' }), false);
  });
});
