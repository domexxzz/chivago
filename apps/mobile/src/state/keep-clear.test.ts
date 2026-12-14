import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { getKeepClear, setKeepClear, subscribeKeepClear } from './keep-clear.ts';

/**
 * The bands of the window a floating control is asked not to rest on.
 *
 * Each band has an owner - the screen that measured it - so two screens can
 * ask at once and one leaving does not take the other's band with it.
 */
describe('what the floating controls are asked to keep clear of', () => {
  afterEach(() => { setKeepClear('a', null); setKeepClear('b', null); });

  test('a band is kept until its owner lets go of it', () => {
    setKeepClear('a', { top: 703, bottom: 901 });
    assert.deepEqual(getKeepClear(), [{ top: 703, bottom: 901 }]);
    setKeepClear('a', null);
    assert.deepEqual(getKeepClear(), []);
  });

  test('two owners keep two bands, and one leaving leaves the other', () => {
    setKeepClear('a', { top: 703, bottom: 901 });
    setKeepClear('b', { top: 100, bottom: 160 });
    setKeepClear('a', null);
    assert.deepEqual(getKeepClear(), [{ top: 100, bottom: 160 }]);
  });

  test('a band measured again to the same place tells nobody', () => {
    /*
      Home measures its doors whenever its content changes size, which is
      most renders. If an unchanged measurement re-announced, the launcher
      would re-place itself on every one of them.
    */
    let told = 0;
    const stop = subscribeKeepClear(() => { told += 1; });
    try {
      setKeepClear('a', { top: 703, bottom: 901 });
      const first = getKeepClear();
      setKeepClear('a', { top: 703, bottom: 901 });
      setKeepClear('b', null);
      assert.equal(told, 1);
      assert.equal(getKeepClear(), first, 'the snapshot must keep its identity between changes');
    } finally {
      stop();
    }
  });
});
