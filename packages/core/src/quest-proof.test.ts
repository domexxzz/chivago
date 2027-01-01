import { describe, test } from 'node:test';
import { strict as assert } from 'node:assert';

import { areaByKey } from './areas.ts';
import { metresBetween } from './presence.ts';
import { deedOf, provedOneByOne, questWalk, weighsRubbish } from './quest-proof.ts';
import { ACTIVE_QUESTS, SEED_PLACES } from './seed.ts';

const quest = (code: string) => ACTIVE_QUESTS.find((q) => q.code === code)!;
const place = (id: string) => SEED_PLACES.find((p) => p.id === id)!;

describe('what a proof is asked for', () => {
  test('only a quest that picks something up is asked what it weighed', () => {
    const asked = ACTIVE_QUESTS.filter(weighsRubbish).map((q) => q.code).sort();
    assert.deepEqual(asked, ['SG-03', 'SG-06', 'SG-07', 'SG-08', 'SG-09', 'SG-10', 'SG-11']);
  });

  test('a quest nobody here wrote is still asked, because it may be a clean-up', () => {
    assert.ok(weighsRubbish({ code: 'HQ-1' }));
    assert.ok(weighsRubbish({ code: 'BC-04' }));
  });

  test('a job is counted as the thing it was: a cup, a walk, a clean-up, or something else', () => {
    assert.deepEqual(ACTIVE_QUESTS.map((q) => `${q.code} ${deedOf(q.code)}`), [
      'SG-01 other', 'SG-02 other', 'SG-03 cleanup', 'SG-04 other', 'SG-05 other',
      'SG-06 cleanup', 'SG-07 cleanup', 'SG-08 cleanup', 'SG-09 cleanup', 'SG-10 cleanup', 'SG-11 cleanup',
      'SG-12 cup', 'SG-13 walk',
    ]);
    assert.equal(deedOf('sg-12'), 'cup');
    assert.equal(deedOf('HQ-1'), 'other', 'a host\'s own quest is not called a clean-up on a guess');
  });

  test('a cup and a walk are one person\'s, and nothing else is', () => {
    assert.deepEqual(ACTIVE_QUESTS.filter((q) => provedOneByOne(q.code)).map((q) => q.code), ['SG-12', 'SG-13']);
  });

  test('a code is read the same in either case', () => {
    assert.equal(weighsRubbish({ code: 'sg-12' }), false);
    assert.deepEqual(questWalk('sg-13'), questWalk('SG-13'));
  });
});

describe('the quest that is a walk', () => {
  const walk = questWalk('SG-13')!;

  test('ends where its own pin stands', () => {
    const end = place(walk.toPlaceId);
    assert.deepEqual([quest('SG-13').lat, quest('SG-13').lng], [end.lat, end.lng]);
    assert.ok(metresBetween(place(walk.fromPlaceId), end) >= walk.atLeastM, 'the start it offers is too near to count');
  });

  test('can be done from the pier it names, and from the shops beside the pier', () => {
    for (const start of ['sc-pier', 'sc-shops']) {
      const metres = metresBetween(place(start), place(walk.toPlaceId));
      assert.ok(metres >= walk.atLeastM, `${start} is only ${Math.round(metres)} m away`);
    }
  });

  test('asks for more than the shortest leg the island already pays for', () => {
    assert.ok(walk.atLeastM > areaByKey('koh-sichang').legMinM!);
  });

  test('no other quest is judged as a walk', () => {
    assert.deepEqual(ACTIVE_QUESTS.filter((q) => questWalk(q.code)).map((q) => q.code), ['SG-13']);
  });
});
