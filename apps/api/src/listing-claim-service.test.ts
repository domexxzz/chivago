import { strict as assert } from 'node:assert';
import { beforeEach, describe, it } from 'node:test';

import {
  LISTING_CLAIM_LABEL, SOURCE_PRESETS, factsOnly, refusedFields,
} from '@chivago/core';

import { openTestDb, type DB } from './db-node.ts';
import {
  ListingRefused, areaListingCount, askToClaim, attributionsInArea, claimsAwaitingDecision,
  listingsInArea, putUpListing, requestRemoval, settleClaim,
} from './listing-claim-service.ts';

let db: DB;
const NOW = '2026-12-20T04:00:00.000Z';
const BASIS = 'Facts about a business open to the public, taken from OpenStreetMap under ODbL '
  + 'with attribution kept beside the row, published as not confirmed by the owner.';

const osm = (ref: string) => ({ ...SOURCE_PRESETS.osm, ref, readOn: NOW });

const put = (name: string, ref: string, extra: Record<string, unknown> = {}) =>
  putUpListing(db, {
    areaKey: 'koh-sichang',
    facts: { name, category: 'tourism:guest_house', lat: 13.158, lng: 100.809, ...extra },
    source: osm(ref),
    lawfulBasis: BASIS,
  }, NOW);

beforeEach(() => { db = openTestDb(); });

describe('a page goes up before anybody asked for it, and says so', () => {
  it('starts unclaimed, and the label says the owner has not confirmed it', () => {
    // Arrange / Act
    put('Tiew Pai Park Resort', 'node/487253308');

    // Assert
    const [row] = listingsInArea(db, 'koh-sichang');
    assert.equal(row!.claim_state, 'unclaimed');
    assert.equal(row!.state.label.th, 'เจ้าของยังไม่ได้ยืนยัน');
    assert.equal(row!.state.vouched, false);
  });

  /*
    THE LINE THAT KEEPS THIS LAWFUL. A name and a point are facts. A
    photograph and a description are the owner's work, and a page that carries
    them from a map is a page that took them.
  */
  it('refuses to store a photograph or a description a source offered', () => {
    // Arrange / Act
    const result = putUpListing(db, {
      areaKey: 'koh-sichang',
      facts: {
        name: 'Matcha Islander', category: 'amenity:cafe', lat: 13.158, lng: 100.809,
        description: 'คาเฟ่วิวทะเลบรรยากาศดี', image: 'https://example.com/shop.jpg',
      },
      source: osm('way/412143687'),
      lawfulBasis: BASIS,
    }, NOW);

    // Assert
    assert.deepEqual(result.refused.sort(), ['description', 'image']);
    const stored = db.prepare('SELECT * FROM unclaimed_listings').get() as Record<string, unknown>;
    assert.equal(Object.values(stored).includes('คาเฟ่วิวทะเลบรรยากาศดี'), false);
  });

  it('will not create a row without a lawful basis written out', () => {
    // Act / Assert
    assert.throws(
      () => putUpListing(db, {
        areaKey: 'koh-sichang',
        facts: { name: 'Somewhere', category: 'amenity:cafe', lat: 13.158, lng: 100.809 },
        source: osm('node/1'),
        lawfulBasis: 'ok',
      }, NOW),
      (err: unknown) => err instanceof ListingRefused && err.refusal.code === 'NO_LAWFUL_BASIS',
    );
  });

  it('will not create a row from a licensed source with no attribution', () => {
    // Act / Assert
    assert.throws(
      () => putUpListing(db, {
        areaKey: 'koh-sichang',
        facts: { name: 'Somewhere', category: 'amenity:cafe', lat: 13.158, lng: 100.809 },
        source: { kind: 'osm', licence: 'ODbL 1.0', attribution: '  ', ref: 'node/2', readOn: NOW },
        lawfulBasis: BASIS,
      }, NOW),
      (err: unknown) => err instanceof ListingRefused && err.refusal.code === 'MISSING_ATTRIBUTION',
    );
  });

  it('keeps the attribution with the rows, so a screen can print it', () => {
    // Arrange
    put('Rim Talay Resort', 'way/40432621');

    // Act / Assert
    assert.deepEqual(attributionsInArea(db, 'koh-sichang'), ['© ผู้ร่วมสร้าง OpenStreetMap']);
  });

  it('does not create the same place twice when the map is read again', () => {
    // Arrange
    const first = put('Sichang Palace Hotel', 'way/40431524');

    // Act
    const again = put('Sichang Palace Hotel', 'way/40431524');

    // Assert
    assert.equal(again.alreadyThere, true);
    assert.equal(again.id, first.id);
    assert.equal(areaListingCount(db, 'koh-sichang').total, 1);
  });
});

describe('claiming is a request, not a grant', () => {
  it('records a claim and still does not vouch for the page', () => {
    // Arrange
    const { id } = put('Lee Lawadee Guesthouse', 'node/4012232284');

    // Act
    askToClaim(db, id, { contact: '081-234-5678', note: 'ร้านของผมเองครับ' }, NOW);

    // Assert
    const [row] = listingsInArea(db, 'koh-sichang');
    assert.equal(row!.claim_state, 'claim_pending');
    assert.equal(row!.state.vouched, false);
    assert.equal(row!.state.label.th, LISTING_CLAIM_LABEL.claim_pending.th);
  });

  it('refuses a claim nobody can answer', () => {
    // Arrange
    const { id } = put('Pan & David', 'way/412041776');

    // Act / Assert
    assert.throws(
      () => askToClaim(db, id, { contact: '   ' }, NOW),
      (err: unknown) => err instanceof ListingRefused
        && err.refusal.code === 'CLAIMANT_IS_NOT_REACHABLE',
    );
  });

  /*
    An automatic approval would turn "the owner confirmed this" into "somebody
    typed a phone number", and that sentence is the one with a traveller's
    deposit riding on it.
  */
  it('will not settle a claim without a named decider', () => {
    // Arrange
    const { id } = put('Ban Khun Ning Bungalow 1', 'node/2329097167');
    askToClaim(db, id, { contact: '081-000-0000' }, NOW);

    // Act / Assert
    assert.throws(
      () => settleClaim(db, id, '  ', { granted: true, shopId: null }, NOW),
      (err: unknown) => err instanceof ListingRefused,
    );
  });

  it('hands the page over when a person grants the claim', () => {
    // Arrange
    const { id } = put('Bour Chomphu View Resort', 'node/4011074546');
    askToClaim(db, id, { contact: '081-111-1111' }, NOW);

    // Act
    const settled = settleClaim(db, id, 'สมชาย ผู้ดูแลพื้นที่', { granted: true, shopId: null }, NOW);

    // Assert
    assert.equal(settled.state, 'claimed');
    assert.equal(listingsInArea(db, 'koh-sichang')[0]!.state.label.th, 'เจ้าของยืนยันแล้ว');
  });

  it('sends a refused claim back to unclaimed, not to claimed', () => {
    // Arrange
    const { id } = put('Yellow House', 'way/819170543');
    askToClaim(db, id, { contact: '081-222-2222' }, NOW);

    // Act
    const settled = settleClaim(db, id, 'สมชาย', { granted: false, reason: 'ติดต่อกลับไม่ได้' }, NOW);

    // Assert
    assert.equal(settled.state, 'unclaimed');
  });

  it('refuses a second claim on a page an owner already holds', () => {
    // Arrange
    const { id } = put('Novotel Ko Sichang', 'way/1179643356');
    askToClaim(db, id, { contact: '081-333-3333' }, NOW);
    settleClaim(db, id, 'สมชาย', { granted: true, shopId: null }, NOW);

    // Act / Assert
    assert.throws(
      () => askToClaim(db, id, { contact: '081-444-4444' }, NOW),
      (err: unknown) => err instanceof ListingRefused && err.refusal.code === 'ALREADY_CLAIMED',
    );
  });

  it('queues claims for a person to decide', () => {
    // Arrange
    const a = put('A', 'node/11');
    put('B', 'node/12');
    askToClaim(db, a.id, { contact: '081-555-5555' }, NOW);

    // Act / Assert
    const queue = claimsAwaitingDecision(db);
    assert.equal(queue.length, 1);
    assert.equal(queue[0]!.name, 'A');
  });
});

describe('the owner can have the page gone, and it stays gone', () => {
  it('takes the page down on request, with no approval step', () => {
    // Arrange
    const { id } = put('Sichang Shine Khao Resort', 'way/412039479');

    // Act
    const removed = requestRemoval(db, id, 'ไม่อยากให้มีหน้านี้', NOW);

    // Assert
    assert.equal(removed.state, 'removed');
    assert.equal(removed.promisedWithinHours, 24);
    assert.deepEqual(listingsInArea(db, 'koh-sichang'), []);
  });

  /*
    The map will still carry the shop next month. A seeding run that cheerfully
    re-created a page somebody asked us to take down would make the removal a
    formality, so the row is kept and recognised by its source reference.
  */
  it('does not put a removed page back when the map is read again', () => {
    // Arrange
    const { id } = put('Ban Khun Ning Sichang Resort', 'way/412192130');
    requestRemoval(db, id, 'เจ้าของขอ', NOW);

    // Act
    const again = put('Ban Khun Ning Sichang Resort', 'way/412192130');

    // Assert
    assert.equal(again.alreadyThere, true);
    assert.deepEqual(listingsInArea(db, 'koh-sichang'), []);
    assert.equal(areaListingCount(db, 'koh-sichang').removed, 1);
  });

  it('refuses a claim on a page that was taken down', () => {
    // Arrange
    const { id } = put('Gone', 'node/99');
    requestRemoval(db, id, 'เจ้าของขอ', NOW);

    // Act / Assert
    assert.throws(
      () => askToClaim(db, id, { contact: '081-666-6666' }, NOW),
      (err: unknown) => err instanceof ListingRefused && err.refusal.code === 'ALREADY_REMOVED',
    );
  });
});

describe('the number that says whether any of this was worth doing', () => {
  it('reports the share of pages an owner came back and claimed, not the total', () => {
    // Arrange
    const claimed = put('Claimed', 'node/21');
    put('Still unclaimed', 'node/22');
    put('Also unclaimed', 'node/23');
    askToClaim(db, claimed.id, { contact: '081-777-7777' }, NOW);
    settleClaim(db, claimed.id, 'สมชาย', { granted: true, shopId: null }, NOW);

    // Act
    const count = areaListingCount(db, 'koh-sichang');

    // Assert
    assert.equal(count.total, 3);
    assert.equal(count.claimed, 1);
    assert.equal(count.unclaimed, 2);
    assert.equal(count.claimedSharePct, 33.3);
  });

  it('has no share to report before there is anything up', () => {
    // Act / Assert
    assert.equal(areaListingCount(db, 'koh-sichang').claimedSharePct, null);
  });
});

describe("core's field rules, held apart from any database", () => {
  it('keeps the facts and drops the rest', () => {
    // Act
    const offered = {
      name: 'ร้านหนึ่ง', category: 'amenity:cafe', lat: 13.1, lng: 100.8,
      phone: '081', description: 'ดีมาก', image: 'x.jpg', rating: 4.5,
    };

    // Assert
    assert.deepEqual(Object.keys(factsOnly(offered)).sort(), ['category', 'lat', 'lng', 'name', 'phone']);
    assert.deepEqual(refusedFields(offered).sort(), ['description', 'image', 'rating']);
  });
});

describe('what the review of these pages found', () => {
  const refuses = (code: string) => (err: unknown) => err instanceof ListingRefused && err.refusal.code === code;
  const raw = (id: string) => db.prepare('SELECT * FROM unclaimed_listings WHERE id = ?').get(id) as Record<string, unknown>;

  it('never shows a traveller how to reach the person claiming a page', () => {
    const { id } = put('A', 'node/31');
    askToClaim(db, id, { contact: '081-234-5678' }, NOW);

    assert.equal(JSON.stringify(listingsInArea(db, 'koh-sichang')).includes('081-234-5678'), false);
    assert.equal(claimsAwaitingDecision(db)[0]!.claimant_contact, '081-234-5678');
  });

  it('keeps the first claim when a second person asks before it is answered', () => {
    const { id } = put('A', 'node/32');
    askToClaim(db, id, { contact: 'the owner' }, NOW);

    assert.throws(() => askToClaim(db, id, { contact: 'somebody else' }, NOW), refuses('CLAIM_ALREADY_WAITING'));
    assert.equal(claimsAwaitingDecision(db)[0]!.claimant_contact, 'the owner');
  });

  it('only decides a claim that is waiting', () => {
    const { id } = put('A', 'node/33');
    assert.throws(() => settleClaim(db, id, 'สมชาย', { granted: true, shopId: null }, NOW), refuses('NO_CLAIM_WAITING'));

    askToClaim(db, id, { contact: '081' }, NOW);
    settleClaim(db, id, 'สมชาย', { granted: true, shopId: null }, NOW);
    assert.throws(() => settleClaim(db, id, 'สมชาย', { granted: false, reason: 'late' }, NOW), refuses('NO_CLAIM_WAITING'));
    assert.equal(raw(id).claim_state, 'claimed');
  });

  it('drops the contact of somebody whose claim was refused', () => {
    const { id } = put('A', 'node/34');
    askToClaim(db, id, { contact: '081' }, NOW);
    settleClaim(db, id, 'สมชาย', { granted: false, reason: 'not the owner' }, NOW);

    assert.equal(raw(id).claimant_contact, null);
  });

  it('keeps no way to reach anybody once a page is taken down', () => {
    const { id } = put('A', 'node/35', { phone: '081-1', website: 'https://a.example', addressLine: '1', openingHours: '9-5' });
    askToClaim(db, id, { contact: '081-2', note: 'call my brother 081-3' }, NOW);
    requestRemoval(db, id, '', NOW);

    const row = raw(id);
    for (const key of ['phone', 'website', 'address_line', 'opening_hours', 'claimant_contact', 'claimant_note']) {
      assert.equal(row[key], null, key);
    }
    assert.equal(row.source_ref, 'node/35');
  });

  it('refuses a source row with no id, because its removal could not be remembered', () => {
    assert.throws(() => putUpListing(db, {
      areaKey: 'koh-sichang',
      facts: { name: 'R', category: 'amenity:cafe', lat: 13.158, lng: 100.809 },
      source: { kind: 'register', licence: 'with permission', attribution: 'Municipality', ref: null, readOn: NOW },
      lawfulBasis: BASIS,
    }, NOW), refuses('SOURCE_REF_MISSING'));
  });

  it('refuses a point outside the area, and a page with no name', () => {
    assert.throws(() => put('Chiang Mai cafe', 'node/36', { lat: 18.79, lng: 98.98 }), refuses('OUTSIDE_THE_AREA'));
    assert.throws(() => put('  ', 'node/37'), refuses('FACTS_INCOMPLETE'));
  });

  it('keeps a web address and drops anything else a map calls a website', () => {
    const bad = put('Bad', 'node/38', { website: 'javascript:alert(1)' });
    const good = put('Good', 'node/39', { website: 'https://good.example/a' });

    assert.equal(raw(bad.id).website, null);
    assert.equal(raw(good.id).website, 'https://good.example/a');
  });
});
