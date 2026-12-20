import { strict as assert } from 'node:assert';
import { beforeEach, describe, it } from 'node:test';

import { SOURCE_PRESETS } from '@chivago/core';

process.env.CHIVAGO_DB = ':memory:';

const { app, db } = await import('./server-node.ts');
const { claimListing, claimsAwaitingDecision, putUpListing, settleClaim } = await import('./listing-claim-service.ts');

const put = (ref: string, phone: string | null) => putUpListing(db, {
  areaKey: 'koh-sichang',
  facts: { name: `Shop ${ref}`, category: 'amenity:cafe', lat: 13.158, lng: 100.809, phone },
  source: { ...SOURCE_PRESETS.osm, ref, readOn: '2026-12-20' },
  lawfulBasis: 'a lawful basis written out in full',
}).id;

const post = (path: string, fields: Record<string, string> = {}) =>
  app.request(path, { method: 'POST', body: new URLSearchParams(fields) });

describe('the page an owner opens, over HTTP and with no account', () => {
  beforeEach(() => { db.prepare('DELETE FROM unclaimed_listings').run(); });

  it('rings the number on the map, whatever number was sent instead', async () => {
    const id = put('node/1', '+66 38 000 000; +66 38 000 001');

    const res = await post(`/claim/${id}`, { contact: '099-impostor' });

    assert.equal(res.status, 200);
    assert.equal(claimsAwaitingDecision(db)[0]!.claimant_contact, '+66 38 000 000');
  });

  it('says why when no number was given, and when somebody has already asked', async () => {
    const id = put('node/2', null);

    const empty = await post(`/claim/${id}`);
    assert.equal(empty.status, 400);
    assert.match(await empty.text(), /ต้องมีช่องทางติดต่อ/);

    assert.equal((await post(`/claim/${id}`, { contact: '081' })).status, 200);
    const second = await post(`/claim/${id}`, { contact: '082' });
    assert.equal(second.status, 400);
    assert.match(await second.text(), /มีผู้ขอเป็นเจ้าของหน้านี้อยู่แล้ว/);
  });

  it('takes a page down, and then shows neither the phone nor a form', async () => {
    const id = put('node/3', '+66 38 000 000');

    const res = await post(`/claim/${id}/remove`);
    const page = await res.text();

    assert.equal(res.status, 200);
    assert.match(page, /นำออกตามคำขอของเจ้าของ/);
    assert.equal(page.includes('+66 38 000 000'), false);
    assert.equal(page.includes('<form method="post" action="/claim/'), false);
  });

  it('does not let a stranger take down a page its owner holds', async () => {
    const id = put('node/4', '+66 38 000 000');
    await post(`/claim/${id}`);
    settleClaim(db, id, 'สมชาย', { granted: true, shopId: null });

    assert.equal((await post(`/claim/${id}/remove`)).status, 403);
    assert.equal(claimListing(db, id)!.claim_state, 'claimed');
  });

  it('cuts a long note rather than keeping all of it', async () => {
    const id = put('node/5', null);
    await post(`/claim/${id}`, { contact: '081', note: 'x'.repeat(5000) });

    const row = db.prepare('SELECT claimant_note AS note FROM unclaimed_listings WHERE id = ?').get(id) as { note: string };
    assert.equal(row.note.length, 300);
  });

  it('answers 404 for a page that is not there', async () => {
    assert.equal((await app.request('/claim/nothing')).status, 404);
  });
});
