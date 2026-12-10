/**
 * What a body got for its beach-reward money. CHV-35.
 *
 * Most of these are about the two ways this page could mislead the person
 * who has to defend the budget: a ratio that reads as the programme's
 * efficiency when it is nothing of the kind, and a total that is really a
 * floor because some reward was never priced.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  NOT_CLAIMED, debrisValueHeadline, debrisValueReport, type DebrisValueInput,
} from './debris-value.ts';

const input = (over: Partial<DebrisValueInput> = {}): DebrisValueInput => ({
  body: {
    id: 'org-sichang',
    name: { en: 'Ko Sichang Municipality', th: 'เทศบาลเมืองเกาะสีชัง', zh: '是昌岛市政' },
    kind: 'municipality',
  },
  period: { from: '2026-12-01', to: '2026-12-31' },
  fundedTHB: 20_000,
  basis: 'declared',
  spend: { issued: 40, pricedTHB: 6_000, unpriced: 0 },
  collected: { kg: 1_200, cases: 18 },
  ...over,
});

describe('the budget, and what is left of it', () => {
  test('what is left is the budget less what went out', () => {
    const r = debrisValueReport(input());
    assert.equal(r.leftTHB, 14_000);
    assert.equal(r.overspentTHB, 0);
  });

  test('AN OVERRUN IS ITS OWN LINE, not a negative budget', () => {
    const r = debrisValueReport(input({ spend: { issued: 200, pricedTHB: 25_000, unpriced: 0 } }));
    assert.equal(r.overspentTHB, 5_000);
    // A negative "left" reads as a smaller budget rather than as a problem.
    assert.equal(r.leftTHB, 0);
  });
});

describe('THE RATIO IS A BUDGET FIGURE, NOT THE PROGRAMME’S EFFICIENCY', () => {
  test('it divides reward baht by the kilograms the island recorded', () => {
    assert.equal(debrisValueReport(input()).bahtPerKgRecorded, 5);
  });

  test('with nothing weighed there is no ratio: dividing by zero is not a price', () => {
    const r = debrisValueReport(input({ collected: { kg: 0, cases: 0 } }));
    assert.equal(r.bahtPerKgRecorded, null);
  });

  test('THE REPORT SAYS THE REWARDS DID NOT CAUSE THE KILOGRAMS', () => {
    const r = debrisValueReport(input());
    const said = r.notClaimed.map((n) => n.en).join(' ');
    assert.match(said, /caused the kilograms/i);
    assert.match(said, /no reward involved/i);
    // And in Thai, which is the language the people defending the budget read.
    assert.match(r.notClaimed.map((n) => n.th).join(' '), /ไม่ได้บอกว่ารางวัลทำให้เก็บขยะได้/);
  });

  test('and that reporting earns nothing, because that is what makes the reports usable', () => {
    assert.match(debrisValueReport(input()).notClaimed.map((n) => n.en).join(' '), /report earns anything/i);
  });

  test('every refusal is written in all three languages', () => {
    for (const n of NOT_CLAIMED) {
      assert.ok(n.en.length > 0 && n.th.length > 0 && (n.zh ?? '').length > 0, `missing a language: ${n.en}`);
    }
  });

  test('it does not price a kilogram of rubbish, and says it does not', () => {
    assert.match(debrisValueReport(input()).notClaimed.map((n) => n.en).join(' '), /What a kilogram is worth/i);
  });
});

describe('A GAP IN THE DATA IS NOT A ZERO', () => {
  /*
    `offers.value_thb` is nullable on purpose: its migration refused to
    default to 0 because a zero would be summed as "worth nothing" and turn a
    missing price into a claim about the world. The report has to carry that
    forward rather than undo it.
  */
  test('an unpriced reward is counted on its own, never as zero baht', () => {
    const r = debrisValueReport(input({ spend: { issued: 40, pricedTHB: 6_000, unpriced: 7 } }));
    assert.equal(r.spend.unpriced, 7);
    assert.equal(r.spend.pricedTHB, 6_000, 'an unpriced reward moved the money total');
  });

  test('and the whole report is marked as a FLOOR while any reward is unpriced', () => {
    assert.equal(debrisValueReport(input({ spend: { issued: 40, pricedTHB: 6_000, unpriced: 1 } })).spendIsFloor, true);
    assert.equal(debrisValueReport(input()).spendIsFloor, false);
  });

  test('the headline says "at least" when it is a floor, because a headline is what gets quoted', () => {
    const floor = debrisValueHeadline(debrisValueReport(input({ spend: { issued: 40, pricedTHB: 6_000, unpriced: 3 } })));
    assert.match(floor.en, /at least/i);
    assert.match(floor.th, /อย่างน้อย/);

    const exact = debrisValueHeadline(debrisValueReport(input()));
    assert.doesNotMatch(exact.en, /at least/i);
  });
});

describe('the headline states both figures and joins them with nothing', () => {
  test('it carries the period, because a figure with no dates on it is not reportable', () => {
    const said = debrisValueHeadline(debrisValueReport(input()));
    assert.match(said.en, /2026-12-01/);
    assert.match(said.en, /2026-12-31/);
  });

  test('IT DOES NOT SAY ONE FIGURE FOLLOWS FROM THE OTHER', () => {
    const said = debrisValueHeadline(debrisValueReport(input()));
    for (const lang of ['en', 'th'] as const) {
      assert.doesNotMatch(
        said[lang], / so | therefore |resulting in|ทำให้|จึงเก็บได้|ส่งผลให้/i,
        `${lang} joins the two figures into a claim`,
      );
    }
  });

  test('and it never calls the spending worth it: that is the reader’s judgement', () => {
    const said = debrisValueHeadline(debrisValueReport(input()));
    for (const lang of ['en', 'th'] as const) {
      assert.doesNotMatch(said[lang], /worth it|good value|value for money|คุ้มค่า|คุ้มทุน/i, `${lang} delivers a verdict`);
    }
  });
});
