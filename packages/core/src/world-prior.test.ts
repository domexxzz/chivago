import { strict as assert } from 'node:assert';
import { test, describe } from 'node:test';

import {
  PRIORS, absentPriors, disputedPriors, priorByKey, priorNote, unreadSources,
} from './world-prior.ts';

describe('the shape of a prior', () => {
  test('every prior declares a unit, even the ones with no figures', () => {
    for (const p of PRIORS) assert.ok(p.unit.length > 0, `${p.key} has no unit`);
  });

  test('a band prior carries a band, and nothing else does', () => {
    for (const p of PRIORS) {
      if (p.kind === 'band') assert.ok(p.band, `${p.key} is a band with no band`);
      else assert.equal(p.band, null, `${p.key} is ${p.kind} but carries a band`);
    }
  });

  test('a band is ordered, because a reversed one reads as a smaller range', () => {
    for (const p of PRIORS) {
      if (p.band) assert.ok(p.band.low < p.band.high, `${p.key} band is reversed`);
    }
  });

  test('an absent prior has no figures - that is what absent means', () => {
    for (const p of absentPriors()) assert.equal(p.figures.length, 0);
  });

  test('an absent prior still has context, or it is an empty assertion', () => {
    for (const p of absentPriors()) {
      assert.ok(p.context.length > 0, `${p.key} claims nothing was published and cites nothing`);
    }
  });

  test('a disputed prior shows more than one figure, or there is no dispute', () => {
    for (const p of disputedPriors()) assert.ok(p.figures.length > 1);
  });
});

describe('what two search rounds actually found', () => {
  test('seven quantities were looked for', () => {
    assert.equal(PRIORS.length, 7);
  });

  test('nothing is absent any more - the second round closed both gaps', () => {
    assert.equal(absentPriors().length, 0);
  });

  test('two quantities are still disputed, and showing one figure would be choosing a side', () => {
    assert.deepEqual(
      disputedPriors().map((p) => p.key).sort(),
      ['ocean_leakage_fraction', 'plastic_share_of_msw'],
    );
  });

  test("Thailand's leakage tonnage spans fortyfold between institutions", () => {
    const tonnes = priorByKey('ocean_leakage_fraction').figures
      .map((f) => f.value)
      .filter((v) => v > 1);
    assert.ok(Math.max(...tonnes) / Math.min(...tonnes) > 30, 'the spread stopped being the finding');
  });

  test("plastic's share of Thai waste is shown three ways, never one", () => {
    const p = priorByKey('plastic_share_of_msw');
    assert.equal(p.kind, 'disputed');
    assert.equal(p.figures.length, 3);
  });

  test('every passenger-kilometre figure is foreign, and the Thai sources are only context', () => {
    const p = priorByKey('travel_emission_per_passenger_km');
    for (const f of p.figures) {
      assert.match(f.source.org, /Department for Environment/, 'a non-UK figure appeared without review');
    }
    assert.ok(
      p.context.some((c) => /Greenhouse Gas Management/.test(c.org)),
      'the Thai authority must stay recorded, in the wrong unit, as context',
    );
  });

  test('the one prior measured on the act the app records is per volunteer', () => {
    const p = priorByKey('cleanup_kg_per_volunteer');
    assert.equal(p.kind, 'band');
    assert.match(p.figures[0]!.note.en, /DIVISION IS OURS/, 'a computed ratio must say it is computed');
    assert.match(
      p.figures[0]!.source.measuredOn,
      /not a published number/,
      'the source must admit the ratio is not in it',
    );
  });

  test('island diversion is a band whose own transfer note refuses its ceiling', () => {
    const p = priorByKey('island_waste_diversion_rate');
    assert.ok(p.band && p.band.high === 0.53);
    assert.match(p.transfer.en, /borrowing Apo Island/);
  });
});

describe('the honesty fields', () => {
  test('every figure names a source with a checkable URL', () => {
    for (const p of PRIORS) {
      for (const f of p.figures) {
        assert.match(f.source.url, /^https:\/\//, `${p.key} cites something unopenable`);
        assert.ok(f.source.org.length > 0);
        assert.ok(f.source.measuredOn.length > 0, `${p.key} does not say what was measured`);
      }
    }
  });

  test('every prior says whether it transfers, and what would close it', () => {
    for (const p of PRIORS) {
      assert.ok(p.transfer.th.length > 0 && p.transfer.en.length > 0, `${p.key} has no transfer note`);
      assert.ok(p.closes.th.length > 0 && p.closes.en.length > 0, `${p.key} says nothing about closing`);
    }
  });

  test('nothing here has been read in full yet, and the file admits it', () => {
    const unread = unreadSources();
    assert.ok(unread.length > 0);
    const all = PRIORS.flatMap((p) => [...p.figures.map((f) => f.source), ...p.context]);
    assert.equal(unread.length, all.length, 'a source flipped to read without the header being updated');
  });

  test('the caption a screen must carry refuses to award anything', () => {
    assert.match(priorNote.en, /never award a point|can never award/);
    assert.match(priorNote.th, /ให้แต้ม/);
  });
});
