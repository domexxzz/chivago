import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';
import { openTestDb, type DB } from './db-node.ts';
import { createParty, joinParty } from './party-service.ts';
import {
  PartyLiveError, addItineraryPlace, addPartyMessage, finishPartyTrip, itinerary, liveMembers,
  meetingPoint, partyMessages, readPartyPhoto, setLocationSharing, setMeetingPoint, setPartyPhoto,
  tripSummary, updatePartyLocation,
} from './party-live-service.ts';
import type { BlobStore } from './blob-store.ts';

let db: DB;
const NOW = new Date('2026-11-17T05:00:00.000Z');
const addUser = (id: string, name: string) => db.prepare('INSERT INTO users(id,display_name,created_at) VALUES(?,?,?)').run(id, name, NOW.toISOString());
const addPlace = () => db.prepare(`INSERT INTO places(id,name_en,name_th,short,layer,lat,lng,meta,blurb_en,blurb_th,tags,safety_label_en,safety_label_th,crowd_density,aqi,safety_index,walkability)
  VALUES('pier','Tha Lang pier','ท่าเรือท่าล่าง','Pier','Services',13.16,100.80,'Pier','Pier','ท่าเรือ','[]','Normal','ปกติ',1,20,8,8)`).run();

/* A store in memory, so a test never writes into the uploads directory. */
let objects: Map<string, Uint8Array>;
const store = (): BlobStore => ({
  put: async (key, bytes) => { objects.set(key, new Uint8Array(bytes)); },
  get: async (key) => objects.get(key) ?? null,
  delete: async (key) => { objects.delete(key); },
});
const png = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(32, 7)]);

beforeEach(() => {
  db = openTestDb(); addUser('owner', 'Owner'); addUser('friend', 'Friend'); addUser('outsider', 'Outsider'); addPlace();
  objects = new Map();
});

const joined = () => {
  const made = createParty(db, 'owner', 'Island day', NOW);
  joinParty(db, 'friend', made.code, new Date(NOW.getTime() + 1_000));
  return made.party.id;
};

describe('party location privacy', () => {
  test('sharing must be explicit and disabling it deletes the latest precise fix', () => {
    const partyId = joined();
    assert.throws(() => updatePartyLocation(db, 'friend', { latitude: 13.16, longitude: 100.8 }, NOW), (error: unknown) => error instanceof PartyLiveError && error.code === 'SHARING_DISABLED');
    setLocationSharing(db, 'friend', true, NOW);
    updatePartyLocation(db, 'friend', { latitude: 13.16, longitude: 100.8, accuracy: 8 }, new Date(NOW.getTime() + 2_000));
    const visible = liveMembers(db, 'owner', new Date(NOW.getTime() + 2_500)).find((member) => member.userId === 'friend')!;
    assert.equal(visible.latitude, 13.16);
    assert.equal(visible.presence, 'online');
    setLocationSharing(db, 'friend', false, new Date(NOW.getTime() + 3_000));
    assert.equal(liveMembers(db, 'owner').find((member) => member.userId === 'friend')!.latitude, null);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM party_locations WHERE party_id=?').get(partyId) as { n: number }).n, 0);
  });

  test('a user outside the party cannot read live members', () => {
    joined();
    assert.throws(() => liveMembers(db, 'outsider'), (error: unknown) => error instanceof PartyLiveError && error.code === 'NO_PARTY');
  });
});

describe('party collaboration', () => {
  test('members share one meeting point', () => {
    joined();
    setMeetingPoint(db, 'friend', { latitude: 13.16, longitude: 100.8, label: 'Pier gate' }, NOW);
    assert.equal(meetingPoint(db, 'owner')?.label, 'Pier gate');
  });

  test('chat and quick pings retain their kind and verified place reference', () => {
    joined();
    addPartyMessage(db, 'owner', { body: 'ถึงแล้ว', kind: 'chat' }, NOW);
    addPartyMessage(db, 'friend', { body: 'ดูตรงนี้', kind: 'ping', pingKind: 'look_here', placeId: 'pier' }, new Date(NOW.getTime() + 1_000));
    const messages = partyMessages(db, 'owner');
    assert.equal(messages.length, 2);
    assert.equal(messages[0]?.kind, 'ping');
    assert.equal(messages[0]?.placeId, 'pier');
    assert.equal(messages[1]?.body, 'ถึงแล้ว');
  });

  test('the shared itinerary uses real place records and produces a summary without GPS history', () => {
    const partyId = joined();
    addItineraryPlace(db, 'friend', 'pier', NOW);
    assert.deepEqual(itinerary(db, 'owner').map((item) => item.placeId), ['pier']);
    setLocationSharing(db, 'owner', true, NOW);
    updatePartyLocation(db, 'owner', { latitude: 13.16, longitude: 100.8 }, new Date(NOW.getTime() + 2_000));
    const summary = finishPartyTrip(db, 'owner', new Date(NOW.getTime() + 60_000));
    assert.equal(summary.memberCount, 2);
    assert.deepEqual(summary.itinerary.map((item) => item.placeId), ['pier']);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM party_locations WHERE party_id=?').get(partyId) as { n: number }).n, 0);
    assert.deepEqual(tripSummary(db, 'friend', partyId), summary);
    assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='party_location_history'").get(), undefined);
  });
});

/*
  A party photograph is 3 MB at most and a party is not written by every
  traveller, so this is the smaller half of the problem - but it is the same
  problem, and the same 10 GB object. See the note on `parties` in
  migrations.ts.
*/
describe('the party picture lives in the object store', () => {
  test('the bytes go to the store and the row keeps the key', async () => {
    const partyId = joined();
    const url = await setPartyPhoto(db, 'owner', 'image/png', png(), store());
    assert.equal(url, `/party/${partyId}/photo`);

    const stored = db.prepare(
      'SELECT photo_storage_key AS key, length(photo_bytes) AS size FROM parties WHERE id=?',
    ).get(partyId) as { key: string | null; size: number };
    assert.equal(stored.key, `party-photos/${partyId}`);
    assert.equal(stored.size, 0, 'image bytes are still in the database');
    assert.deepEqual(Buffer.from(objects.get(stored.key!)!), png());

    const read = await readPartyPhoto(db, partyId, store());
    assert.equal(read?.mime, 'image/png');
    assert.deepEqual(Buffer.from(read!.bytes), png());
  });

  test('a picture set before the move still serves from the database', async () => {
    const partyId = joined();
    db.prepare('UPDATE parties SET photo_mime=?,photo_bytes=? WHERE id=?').run('image/png', png(), partyId);
    const read = await readPartyPhoto(db, partyId, store());
    assert.ok(read, 'a party photographed before the move lost its picture');
    assert.deepEqual(Buffer.from(read.bytes), png());
    assert.equal(objects.size, 0, 'reading should not write to the store');
  });

  test('a party with no picture reads as none, and is not mistaken for a moved row', async () => {
    const partyId = joined();
    const stored = db.prepare('SELECT photo_storage_key AS key, photo_bytes AS bytes FROM parties WHERE id=?')
      .get(partyId) as { key: string | null; bytes: Uint8Array | null };
    assert.equal(stored.key, null);
    assert.equal(stored.bytes, null);
    assert.equal(await readPartyPhoto(db, partyId, store()), null);
  });

  test('only the owner may set it, and the store is never touched when refused', async () => {
    const partyId = joined();
    await assert.rejects(
      () => setPartyPhoto(db, 'friend', 'image/png', png(), store()),
      (error: unknown) => error instanceof PartyLiveError && error.code === 'NOT_OWNER',
    );
    assert.equal(objects.size, 0, 'a refused upload reached the object store');
    assert.equal(await readPartyPhoto(db, partyId, store()), null);
  });

  test('a row naming an object the store does not have answers nothing', async () => {
    const partyId = joined();
    await setPartyPhoto(db, 'owner', 'image/png', png(), store());
    objects.clear();
    assert.equal(await readPartyPhoto(db, partyId, store()), null);
  });
});
