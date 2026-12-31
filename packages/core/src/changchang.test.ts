import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import {
  ACTIVE_QUESTS, CHANGCHANG_GUARDIAN_QUESTS, CHANGCHANG_ISLAND_HABITATS, CHANGCHANG_KINDS_OF_PLACE, CHANGCHANG_STAGES,
  CHANGCHANG_HATCH_DAYS, CHANGCHANG_LADDER,
  CHANGCHANG_STAGE_NAME, KEEPSAKE_NAME, LAYER_KEYS, SEED_PLACES, areaOfPlace, changChangHave,
  changChangNext, changChangRoom, changChangRung, changChangStage, inArea, AREAS, keepsakeForQuest,
  type ChangChangEvidence, type LayerKey,
} from './index.ts';

const none: ChangChangEvidence = { visitDays: 0, walkedLegs: 0, questsVerified: 0, habitatsVerified: [] };
const with_ = (part: Partial<ChangChangEvidence>): ChangChangEvidence => ({ ...none, ...part });
const FOUR: LayerKey[] = ['Green', 'Wellness', 'Food', 'Quest'];

describe('the ladder ChangChang grows on', () => {
  test('one check-in is not enough to hatch it', () => {
    assert.equal(changChangStage(none), 'egg');
    assert.equal(changChangStage(with_({ visitDays: 1 })), 'egg');
  });

  test('coming back, or one measured walk, hatches it', () => {
    assert.equal(changChangStage(with_({ visitDays: 2 })), 'hatched');
    assert.equal(changChangStage(with_({ visitDays: 1, walkedLegs: 1 })), 'hatched');
  });

  test('no number of visits grows it: a host has to approve something', () => {
    assert.equal(changChangStage(with_({ visitDays: 300, walkedLegs: 300 })), 'hatched');
    assert.equal(changChangStage(with_({ questsVerified: 1, habitatsVerified: ['Green'] })), 'grown');
  });

  test('knowing the island is breadth, and one habitat repeated is not breadth', () => {
    assert.equal(changChangStage(with_({ questsVerified: 9, habitatsVerified: ['Green', 'Green', 'Green', 'Green'] })), 'grown');
    assert.equal(changChangStage(with_({ questsVerified: 4, habitatsVerified: FOUR })), 'knowsIsland');
  });

  test('a guardian needs both the breadth and the work', () => {
    assert.equal(changChangStage(with_({ questsVerified: CHANGCHANG_GUARDIAN_QUESTS, habitatsVerified: ['Green'] })), 'grown');
    assert.equal(changChangStage(with_({ questsVerified: CHANGCHANG_GUARDIAN_QUESTS, habitatsVerified: FOUR })), 'guardian');
  });

  test('more evidence never moves it backwards', () => {
    const steps = [
      none, with_({ visitDays: 1 }), with_({ visitDays: 2 }),
      with_({ visitDays: 2, questsVerified: 1, habitatsVerified: ['Food'] }),
      with_({ visitDays: 2, questsVerified: 4, habitatsVerified: FOUR }),
      with_({ visitDays: 2, questsVerified: 8, habitatsVerified: FOUR }),
    ].map((e) => CHANGCHANG_STAGES.indexOf(changChangStage(e)));
    assert.deepEqual(steps, [...steps].sort((a, b) => a - b));
    assert.equal(steps.at(-1), CHANGCHANG_STAGES.length - 1);
  });
});

describe('every stage can be reached on the island that exists', () => {
  const sichang = AREAS.find((a) => a.key === 'koh-sichang')!;
  const quests = ACTIVE_QUESTS.filter((q) => inArea(sichang, q) && areaOfPlace({ province: sichang.province, ...q }) === 'koh-sichang');

  test('the island has quests in as many habitats as the ladder asks for', () => {
    const layers = new Set(quests.flatMap((q) => SEED_PLACES
      .filter((p) => p.lat === q.lat && p.lng === q.lng).map((p) => p.layer)));
    assert.ok(layers.size >= CHANGCHANG_ISLAND_HABITATS, `only ${[...layers].join(', ')} have a quest`);
    assert.ok(!layers.has('Safe'), 'nobody should be sent to the hospital for a stage');
  });

  test('the kinds it ticks off are the kinds the quests are in', () => {
    const layers = new Set(quests.flatMap((q) => SEED_PLACES
      .filter((p) => p.lat === q.lat && p.lng === q.lng).map((p) => p.layer)));
    assert.deepEqual(CHANGCHANG_KINDS_OF_PLACE.map((k) => k.layer).sort(), [...layers].sort());
    assert.equal(CHANGCHANG_KINDS_OF_PLACE.length, CHANGCHANG_ISLAND_HABITATS);
    for (const { name } of CHANGCHANG_KINDS_OF_PLACE) assert.ok(name.en && name.th && name.zh);
  });

  test('and enough of them for a guardian', () => {
    assert.ok(quests.length >= CHANGCHANG_GUARDIAN_QUESTS, `the island has ${quests.length}`);
  });
});

describe('what it says next', () => {
  test('there is always a next step until the top, and it names the next rung', () => {
    const at = [none, with_({ visitDays: 2 }), with_({ questsVerified: 1, habitatsVerified: ['Food'] }), with_({ questsVerified: 4, habitatsVerified: FOUR })];
    assert.deepEqual(at.map((e) => changChangNext(e)?.stage), CHANGCHANG_STAGES.slice(1));
    for (const e of at) {
      const next = changChangNext(e)!;
      assert.ok(next.have < next.need, `${next.stage} says it is already done`);
    }
    assert.equal(changChangNext(with_({ questsVerified: 8, habitatsVerified: FOUR })), null);
  });

  test('every word is in three languages', () => {
    const all = [
      ...Object.values(CHANGCHANG_STAGE_NAME), ...Object.values(KEEPSAKE_NAME),
      changChangNext(none)!.how,
    ];
    for (const w of all) assert.ok(w.en && w.th && w.zh, JSON.stringify(w));
  });
});

describe('the shelf', () => {
  test('every habitat leaves something, only the shore leaves a bottle, and no quest says somebody came back', () => {
    for (const layer of LAYER_KEYS) assert.ok(KEEPSAKE_NAME[keepsakeForQuest(layer)]);
    assert.equal(keepsakeForQuest('shore'), 'bottle');
    for (const site of [...LAYER_KEYS, null]) assert.ok(!['bottle', 'stamp'].includes(keepsakeForQuest(site)), String(site));
  });

  test('newest first, without changing the list it was given', () => {
    const list = Object.freeze([
      { id: 'a', kind: 'postcard', on: '2026-12-19', what: { en: 'Pier', th: 'ท่าเรือ' }, approvedBy: null },
      { id: 'b', kind: 'plant', on: '2026-12-24', what: { en: 'Beach', th: 'หาด' }, approvedBy: 'Team' },
      { id: 'c', kind: 'plate', on: '2026-12-24', what: { en: 'Shops', th: 'ร้านค้า' }, approvedBy: 'Team' },
    ] as const);
    assert.deepEqual(changChangRoom(none, list).keepsakes.map((k) => k.id), ['c', 'b', 'a'], 'the later of two on one day comes first');
    assert.equal(list[0].id, 'a');
  });
});

describe('the whole climb, shown before anybody has climbed it', () => {
  test('a rung for every stage above the egg, in the order of the ladder', () => {
    assert.deepEqual(CHANGCHANG_LADDER.map((r) => r.stage), CHANGCHANG_STAGES.slice(1));
    assert.equal(changChangRung('egg'), null);
  });

  test('every rung names its own unit in all three languages', () => {
    for (const rung of CHANGCHANG_LADDER) {
      for (const lang of ['en', 'th', 'zh'] as const) {
        assert.ok(rung.unit[lang], `${rung.stage} has no ${lang} unit`);
        assert.ok(rung.how[lang], `${rung.stage} has no ${lang} how`);
        assert.ok(rung.price[lang]?.includes(String(rung.need)), `${rung.stage} hides its price in ${lang}`);
        assert.ok(rung.left(3)[lang].includes('3'), `${rung.stage} does not say how much is left in ${lang}`);
      }
      assert.ok(rung.need >= 1, `${rung.stage} asks for nothing`);
    }
  });

  // The whole reason the ladder exists: one set of numbers, not two.
  test('the next step never prints a number the ladder does not hold', () => {
    const climb: ChangChangEvidence[] = [
      none,
      with_({ visitDays: 2 }),
      with_({ questsVerified: 1, habitatsVerified: ['Green'] }),
      with_({ questsVerified: 4, habitatsVerified: FOUR }),
    ];
    for (const e of climb) {
      const next = changChangNext(e);
      assert.ok(next, 'this evidence still has somewhere to go');
      const rung = changChangRung(next.stage);
      assert.ok(rung);
      assert.equal(next.need, rung.need);
      assert.deepEqual(next.how, rung.how);
    }
  });

  test('a guardian has nothing left to climb', () => {
    assert.equal(changChangNext(with_({ questsVerified: 20, habitatsVerified: FOUR })), null);
  });

  test('progress is readable for a rung still out of reach, and reads zero', () => {
    assert.equal(changChangHave(none, 'knowsIsland'), 0);
    assert.equal(changChangHave(none, 'guardian'), 0);
    assert.equal(changChangHave(none, 'egg'), 0);
  });

  test('progress never runs past what the rung asked for', () => {
    assert.equal(changChangHave(with_({ visitDays: 99 }), 'hatched'), CHANGCHANG_HATCH_DAYS);
    assert.equal(changChangHave(with_({ questsVerified: 99 }), 'grown'), 1);
    assert.equal(changChangHave(with_({ habitatsVerified: [...FOUR, 'Green'] }), 'knowsIsland'), 4);
  });

  test('breadth counts kinds of place, not quests done in them', () => {
    const e = with_({ questsVerified: 7, habitatsVerified: ['Green', 'Green', 'Green'] });
    assert.equal(changChangHave(e, 'knowsIsland'), 1);
  });
});
