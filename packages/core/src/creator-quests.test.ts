import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { areaByKey, inArea } from './areas.ts';
import {
  CREATOR_BRIEFS, CREATOR_THEMES, OPEN_CREATOR_CODES,
  creatorBrief, creatorCodeIn, creatorQuest, creatorQuests, creatorTag, isCreatorCode,
} from './creator-quests.ts';
import { QUEST_RADIUS_MAX_M } from './presence.ts';
import { ACTIVE_QUESTS, SEED_PLACES, SEED_QUESTS } from './seed.ts';
import type { Quest } from './types.ts';

const HOST: Quest['host'] = { id: 'h-sample', name: 'Sample host', type: 'community' };

describe('the briefs', () => {
  test('every theme has at least one brief, and every brief has a known theme', () => {
    for (const theme of CREATOR_THEMES) {
      assert.ok(CREATOR_BRIEFS.some((b) => b.theme === theme), `${theme} has no brief`);
    }
    for (const b of CREATOR_BRIEFS) assert.ok(CREATOR_THEMES.includes(b.theme), b.code);
  });

  test('codes are unique, and shared with no quest already issued', () => {
    const codes = CREATOR_BRIEFS.map((b) => b.code);
    assert.equal(new Set(codes).size, codes.length);
    const issued = new Set(SEED_QUESTS.map((q) => q.code));
    for (const code of codes) assert.ok(!issued.has(code), `${code} is already a quest`);
  });

  test('each stands on a mapped Koh Sichang place, never a typed-in coordinate', () => {
    const island = areaByKey('koh-sichang');
    const mapped = new Set(SEED_PLACES.map((p) => `${p.lat},${p.lng}`));
    for (const b of CREATOR_BRIEFS) {
      assert.ok(mapped.has(`${b.lat},${b.lng}`), `${b.code} is on no mapped place`);
      assert.ok(inArea(island, b), `${b.code} is off the island`);
    }
  });

  test('each says what to film, what to write and what not to do, in three languages', () => {
    for (const b of CREATOR_BRIEFS) {
      assert.ok(b.shots.length >= 2 && b.shots.length <= 4, `${b.code}: ${b.shots.length} shots`);
      for (const words of [b.name, b.where, b.caption, b.care, ...b.shots]) {
        assert.ok(words.en && words.th && words.zh, `${b.code} is missing a language`);
      }
    }
  });

  test('none promises a creator money or a balance', () => {
    // The app takes no money, so it cannot pay any out (docs/85, CHV-32b).
    const said = JSON.stringify(CREATOR_BRIEFS);
    for (const word of ['รายได้', 'บาท', 'THB', 'Green Points', 'Trip Points', 'income', 'donat']) {
      assert.ok(!said.includes(word), `a brief says "${word}"`);
    }
  });
});

describe('a brief becomes a quest only once a host has said yes', () => {
  test('nothing is open today, so nothing reaches the published set', () => {
    assert.deepEqual(OPEN_CREATOR_CODES, []);
    assert.deepEqual(creatorQuests(HOST), []);
    assert.ok(!ACTIVE_QUESTS.some((q) => isCreatorCode(q.code)));
  });

  test('opening one code publishes that quest and no other', () => {
    const quests = creatorQuests(HOST, ['CC-03']);
    assert.deepEqual(quests.map((q) => q.code), ['CC-03']);
    assert.equal(quests[0]!.host, HOST);
  });

  test('a creator quest pays EXP and never a spendable point', () => {
    for (const b of CREATOR_BRIEFS) {
      const quest = creatorQuest(b, HOST);
      assert.equal(quest.rewardPoints, 0, b.code);
      assert.ok((quest.rewardExp ?? 0) > 0, b.code);
      assert.ok(quest.geofenceRadiusM <= QUEST_RADIUS_MAX_M, b.code);
      assert.match(quest.duration.en, /^\d+ min$/, `${b.code}: ESG hours cannot parse this`);
    }
  });
});

describe('the tag a post carries', () => {
  test('a tag written for a brief is read back as that brief', () => {
    for (const b of CREATOR_BRIEFS) {
      assert.equal(creatorCodeIn(`เช้านี้ที่หาด ${creatorTag(b.code)}`), b.code);
    }
  });

  test('a post with no tag, or a tag for no brief, belongs to nobody', () => {
    assert.equal(creatorCodeIn('เช้านี้ที่หาด'), null);
    assert.equal(creatorCodeIn('#CC99'), null);
    assert.equal(creatorCodeIn('#CC011'), null);
    assert.equal(creatorCodeIn(''), null);
  });

  test('case does not matter, because a phone keyboard decides it', () => {
    assert.equal(creatorCodeIn('look #cc02'), 'CC-02');
    assert.equal(creatorBrief('cc-02')?.code, 'CC-02');
    assert.equal(creatorBrief('SG-01'), null);
  });
});
