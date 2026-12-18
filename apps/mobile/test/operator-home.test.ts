import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { operatorHome } from '../src/state/operator-home.ts';

describe('where an operator lands', () => {
  test('A PLACE TO STAY GOES TO THE STAY DESK', () => {
    assert.equal(operatorHome('accommodation'), 'stayDesk');
  });

  test('every other kind of business goes to the shop desk', () => {
    for (const kind of ['restaurant', 'tour', 'transport', 'activity', 'retail', 'other'] as const) {
      assert.equal(operatorHome(kind), 'shopManage', `${kind} keeps the shop desk`);
    }
  });

  /*
    The guesser returns null rather than guessing when a name says nothing, and
    operators who registered before the app asked have no type stored at all.
    Both must land where their data already is.
  */
  test('AN UNKNOWN BUSINESS TYPE IS NOT ASSUMED TO BE A HOTEL', () => {
    assert.equal(operatorHome(null), 'shopManage');
    assert.equal(operatorHome(undefined), 'shopManage');
  });
});
