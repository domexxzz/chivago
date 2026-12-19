import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { BOAT_CROSSINGS } from './boat.ts';
import { DECKS, SEAT_ROWS, SEAT_SIDES, hasSeatPlan, isSeatId, readSeatPick, saySeat, seatId } from './boat-seats.ts';

const ferry = BOAT_CROSSINGS[0]!;
const noPlan = { ...ferry, carries: null };

describe('the seat plan is the one reported from on board', () => {
  test('two decks, three seats each side, one short of the 79 a deck carries', () => {
    const ids = DECKS.flatMap((deck) => Array.from({ length: SEAT_ROWS }, (_, i) => i + 1)
      .flatMap((row) => SEAT_SIDES.flat().map((letter) => seatId(deck, row, letter))));
    assert.deepEqual(SEAT_SIDES.map((s) => s.length), [3, 3]);
    assert.equal(ids.length / DECKS.length, ferry.carries!.value.lowerDeck - 1,
      'the seat nobody has placed was drawn somewhere');
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.every(isSeatId), 'the plan draws a seat the server would refuse');
  });

  test('a seat off the plan is not a seat', () => {
    for (const bad of ['L0A', 'L14A', 'L1G', 'M1A', 'l1a', 'L01A', '', null, 7]) {
      assert.equal(isSeatId(bad), false, `${String(bad)} was taken for a seat`);
    }
  });

  test('a seat is named by deck, row and letter in every language', () => {
    assert.deepEqual(saySeat('U13F'), { en: 'Upper deck 13F', th: 'ชั้นบน 13F', zh: '上层 13F' });
    assert.equal(saySeat('L4C').th, 'ชั้นล่าง 4C');
  });
});

describe('reading a pick', () => {
  test('no pick is fine, and so is picking for only some of the party', () => {
    assert.deepEqual(readSeatPick(ferry, undefined, 2), []);
    assert.deepEqual(readSeatPick(ferry, ['L1A'], 2), ['L1A']);
  });

  test('more seats than people, a repeat or a made-up seat is refused', () => {
    assert.equal(readSeatPick(ferry, ['L1A', 'L1B'], 1), null);
    assert.equal(readSeatPick(ferry, ['L1A', 'L1A'], 2), null);
    assert.equal(readSeatPick(ferry, ['Z9Z'], 2), null);
    assert.equal(readSeatPick(ferry, 'L1A', 2), null);
  });

  test('a boat whose layout nobody has reported has no seats to pick', () => {
    assert.equal(hasSeatPlan(noPlan), false);
    assert.deepEqual(readSeatPick(noPlan, [], 1), []);
    assert.equal(readSeatPick(noPlan, ['L1A'], 1), null);
  });
});
