import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { CAMPUS_CARE_CATEGORIES, CAMPUS_CARE_PILOT_TARGET_HOURS } from './campus-care.ts';

test('every Campus Care category states whether the pilot receives it and never invents a zero-hour target', () => {
  assert.deepEqual(Object.keys(CAMPUS_CARE_PILOT_TARGET_HOURS), [...CAMPUS_CARE_CATEGORIES]);
  for (const target of Object.values(CAMPUS_CARE_PILOT_TARGET_HOURS)) {
    assert.ok(target === null || target > 0);
  }
  assert.equal(CAMPUS_CARE_PILOT_TARGET_HOURS.other, null);
});
