import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { categoryForBusinessType } from './business.ts';

describe('operator business profile routing', () => {
  it('opens the matching public profile category selected at registration', () => {
    assert.equal(categoryForBusinessType('accommodation'), 'ที่พัก');
    assert.equal(categoryForBusinessType('restaurant'), 'ร้านอาหาร');
    assert.equal(categoryForBusinessType('tour'), 'ไกด์นำเที่ยว');
    assert.equal(categoryForBusinessType('transport'), 'เช่ารถ');
    assert.equal(categoryForBusinessType('retail'), 'ร้านขายของ');
    assert.equal(categoryForBusinessType('activity'), 'อื่นๆ');
    assert.equal(categoryForBusinessType('other'), 'อื่นๆ');
  });

  it('leaves the category open only for legacy accounts without a saved choice', () => {
    assert.equal(categoryForBusinessType(null), '');
    assert.equal(categoryForBusinessType(undefined), '');
  });
});
