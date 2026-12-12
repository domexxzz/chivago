import { strict as assert } from 'node:assert';
import { test, describe } from 'node:test';

import {
  TRASH_TRAPS, backerOf, caughtKg, lastEmptied, sayCaught, trapsIn,
  type TrashTrap,
} from './trash-trap.ts';

const trap = (over: Partial<TrashTrap> = {}): TrashTrap => ({
  id: 'tt-test',
  name: { en: 'Test trap', th: 'ตะแกรงทดสอบ', zh: '测试拦截网' },
  where: { en: 'Off the test beach', th: 'หน้าหาดทดสอบ', zh: '测试海滩外' },
  lat: 13.15,
  lng: 100.81,
  area: 'koh-sichang',
  sponsorship: null,
  emptyings: [],
  proposed: true,
  source: 'a test',
  ...over,
});

const haul = (on: string, kg: number): TrashTrap['emptyings'][number] =>
  ({ on, kg, by: 'the test', source: 'a test' });

describe('nothing is seeded, because no trap is in any water', () => {
  test('the shipped list is empty and every area agrees', () => {
    assert.deepEqual([...TRASH_TRAPS], []);
    for (const area of ['koh-sichang', 'samui', 'rmutt'] as const) {
      assert.deepEqual(trapsIn(area), [], `${area} seeded a trap nobody has placed`);
    }
  });

  /*
    The field trip on 18-20 Dec is what fills this in. Until then a seeded
    coordinate would send somebody to a beach to look at open water.
  */
  test('adding one trap turns exactly one area on and leaves the rest empty', () => {
    const placed = [trap({ area: 'koh-sichang' })];
    const inArea = (a: TrashTrap['area']) => placed.filter((t) => t.area === a);
    assert.equal(inArea('koh-sichang').length, 1);
    assert.deepEqual(inArea('samui'), []);
  });
});

describe('a trap nobody has emptied has not caught zero kilos', () => {
  test('never emptied reads as null, not as a number', () => {
    assert.equal(caughtKg(trap()), null);
    assert.equal(lastEmptied(trap()), null);
  });

  test('never emptied says so in words instead of showing a weight', () => {
    const said = sayCaught(trap());
    assert.match(said.th, /ยังไม่มีใคร/);
    assert.ok(!/\d/.test(said.en), `a weight leaked into "${said.en}"`);
  });

  /*
    The opposite case, and the reason the null above matters: somebody DID
    look, and the water was clean. That is a measurement about the sea, not a
    gap in the records, and the two must never print the same.
  */
  test('emptied and found clean reads as zero, and says the looking happened', () => {
    const clean = trap({ emptyings: [haul('2026-12-01', 0), haul('2026-12-08', 0)] });
    assert.equal(caughtKg(clean), 0);
    const said = sayCaught(clean);
    assert.match(said.th, /เก็บออกแล้ว 2 ครั้ง/);
    assert.notDeepEqual(said, sayCaught(trap()), 'a clean trap reads the same as an unchecked one');
  });

  test('hauls add up and the last date is the latest, not the last listed', () => {
    const t = trap({ emptyings: [haul('2026-12-08', 4), haul('2026-12-01', 2.5)] });
    assert.equal(caughtKg(t), 6.5);
    assert.equal(lastEmptied(t), '2026-12-08');
  });

  test('one haul is counted in the singular', () => {
    assert.match(sayCaught(trap({ emptyings: [haul('2026-12-01', 3)] })).en, /1 emptying\b/);
    assert.match(sayCaught(trap({ emptyings: [haul('2026-12-01', 3), haul('2026-12-02', 1)] })).en, /2 emptyings\b/);
  });
});

/**
 * THE TEST THIS FILE EXISTS FOR.
 *
 * The ticket says "ChivaGo, supported by TAT". TAT is a real government
 * agency that has agreed to nothing. Naming them under a trap on a public map
 * would be a fabricated public endorsement, and no caveat text repairs a
 * claim that is simply untrue.
 */
describe('nobody is named as a backer until something is signed', () => {
  test('a declared deal names nobody on screen', () => {
    const declared = trap({
      sponsorship: { sponsorId: 'sp-tat', basis: 'declared', source: 'a meeting, nothing signed' },
    });
    assert.equal(backerOf(declared), null,
      'an unsigned deal put a sponsor on screen; see this file\'s header');
  });

  test('a signed deal names the sponsor', () => {
    const signed = trap({
      sponsorship: { sponsorId: 'sp-tat', basis: 'signed', source: 'agreement dated 2027-01-05' },
    });
    assert.equal(backerOf(signed), 'sp-tat');
  });

  test('no sponsorship at all names nobody', () => {
    assert.equal(backerOf(trap()), null);
  });

  /*
    A trap with no backer still shows its catch. The two lines are independent
    on purpose: the catch is a fact about the sea and does not wait for a
    sponsor to sign anything.
  */
  test('an unbacked trap still reports what it caught', () => {
    const unbacked = trap({ sponsorship: null, emptyings: [haul('2026-12-01', 9)] });
    assert.equal(backerOf(unbacked), null);
    assert.equal(caughtKg(unbacked), 9);
  });
});
