import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ACTIVE_QUESTS, SEED_PLACES, SEED_QUESTS, type Localised } from '@chivago/core';

import type { AirReading } from './air.ts';
import { openArea } from './area-opening.ts';
import { bootstrapKohSichangBusinesses, KOH_SICHANG_ATTRACTIONS } from './bootstrap-koh-sichang.ts';
import { inThree } from './chinese.ts';
import { openTestDb } from './db-node.ts';
import { invalidatePlaceList } from './place-list-cache.ts';
import { getQuest, listQuests, listScoredPlaces } from './repo.ts';

const HAN = /[㐀-鿿]/;

const air = async (_db: unknown, _lat: number, _lng: number, fallbackAqi: number): Promise<AirReading> =>
  ({ aqi: fallbackAqi, pm25: null, provenance: 'live', source: 'test', observedAt: new Date().toISOString() });

const island = () => {
  const db = openTestDb();
  bootstrapKohSichangBusinesses(db, { CHIVAGO_BOOTSTRAP_KOH_SICHANG: '1' } as NodeJS.ProcessEnv);
  openArea(db, 'koh-sichang');
  return db;
};

test('EVERY QUEST ON THE REAL ISLAND REACHES THE PHONE WITH ITS CHINESE', () => {
  const db = island();
  const quests = listQuests(db).filter((q) => q.code.startsWith('SG-'));
  assert.equal(quests.length, ACTIVE_QUESTS.filter((q) => q.code.startsWith('SG-')).length);
  assert.deepEqual(
    quests.filter((q) => ![q.name, q.where, q.duration].every((words) => HAN.test(words.zh ?? ''))).map((q) => q.code),
    [],
  );
  assert.equal(getQuest(db, 'q-sg-walk-palace')?.name.zh, '以步代车');
  db.close();
});

test('EVERY PLACE ON THE REAL ISLAND REACHES THE PHONE WITH ITS CHINESE', async () => {
  const db = island();
  const places = await listScoredPlaces(db, 'nobody', undefined, { air });
  assert.ok(places.length >= 18, `${places.length} places, so this proves nothing`);
  // A trade name written in Latin letters even in Thai stays that way in Chinese.
  const translated = (words: Localised) => (/[฀-๿]/.test(words.th) ? HAN.test(words.zh ?? '') : Boolean(words.zh));
  assert.deepEqual(places.filter((p) => !translated(p.name) || !translated(p.blurb)).map((p) => p.id), []);
  db.close();
});

test('a name somebody changed by hand is not given the Chinese of the old one', async () => {
  const db = island();
  db.prepare("UPDATE places SET name_th = 'ท่าเรือที่เปลี่ยนชื่อแล้ว' WHERE id = 'sc-pier'").run();
  invalidatePlaceList(db);
  const pier = (await listScoredPlaces(db, 'nobody', undefined, { air })).find((p) => p.id === 'sc-pier');
  assert.equal(pier?.name.th, 'ท่าเรือที่เปลี่ยนชื่อแล้ว');
  assert.equal(pier?.name.zh, undefined);
  // The sentence under it was not touched, so it keeps its own.
  assert.match(pier?.blurb.zh ?? '', HAN);
  db.close();
});

test('words nobody has written in Chinese are left as they are, with no empty Chinese', () => {
  assert.deepEqual(inThree('A made-up place', 'สถานที่สมมติ'), { en: 'A made-up place', th: 'สถานที่สมมติ' });
});

test('one pair of English and Thai words never has two different Chinese answers', () => {
  const pairs = new Map<string, string>();
  const written: Localised[] = [
    ...SEED_PLACES.flatMap((p) => [p.name, p.blurb]),
    ...SEED_QUESTS.flatMap((q) => [q.name, q.where, q.duration]),
    ...KOH_SICHANG_ATTRACTIONS.flatMap((a) => [
      { en: a.nameEn, th: a.nameTh, zh: a.nameZh }, { en: a.descriptionEn, th: a.descriptionTh, zh: a.descriptionZh },
    ]),
  ];
  for (const words of written) {
    const key = `${words.en}\n${words.th}`;
    assert.ok(words.zh, `${words.en} has no Chinese`);
    assert.equal(pairs.get(key) ?? words.zh, words.zh, words.en);
    pairs.set(key, words.zh);
    assert.equal(inThree(words.en, words.th).zh, words.zh);
  }
});
