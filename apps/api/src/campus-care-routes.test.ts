/** The traveller-facing Campus Care contract: submit, list, isolate, follow. */
import { strict as assert } from 'node:assert';
import { before, describe, test } from 'node:test';

process.env.CHIVAGO_DB = ':memory:';
delete process.env.CHIVAGO_OPEN_IDENTITY;

const { app, db } = await import('./server-node.ts');

let one = '';
let two = '';
const call = (key: string, method: string, path: string, body?: unknown) => app.request(path, {
  method,
  headers: { 'x-chivago-device-key': key, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
const json = async (response: Response | Promise<Response>) => (await (await response).json()) as any;
const valid = (n = 1) => ({
  area: 'rmutt', category: 'facility', title: `Broken light ${n}`,
  description: 'The corridor light has been off since this morning.', location: 'Engineering building, floor 2',
});

before(async () => {
  one = (await json(app.request('/devices', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"label":"one"}' }))).data.deviceKey;
  two = (await json(app.request('/devices', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"label":"two"}' }))).data.deviceKey;
});

describe('Campus Care API', () => {
  let caseId = '';
  test('refuses a vague or non-campus report', async () => {
    for (const body of [{}, { ...valid(), area: 'koh-sichang' }, { ...valid(), description: 'short' }, { ...valid(), category: 'other' }]) {
      const response = await call(one, 'POST', '/campus/care', body);
      assert.equal(response.status, 400);
      assert.equal((await json(response)).code, 'CAMPUS_CARE_INVALID_CASE');
    }
  });

  test('creates a numbered case with a private photo and an append-only submitted event', async () => {
    const form = new FormData();
    for (const [key, value] of Object.entries(valid())) form.append(key, String(value));
    form.append('photo', new File([new Uint8Array([0xff, 0xd8, 0xff, 0x00])], 'evidence.jpg', { type: 'image/jpeg' }));
    const response = await app.request('/campus/care', { method: 'POST', headers: { 'x-chivago-device-key': one }, body: form });
    assert.equal(response.status, 200);
    const item = (await json(response)).data.case;
    caseId = item.id;
    assert.match(item.number, /^RMUTT-CARE-\d{8}-0001$/);
    assert.equal(item.status, 'open');
    assert.equal(item.photoUrl, `/campus/care/${item.id}/photo`);
    assert.equal(new Date(item.targetAt).getTime() - new Date(item.submittedAt).getTime(), 24 * 60 * 60_000);
    assert.deepEqual(item.events.map((event: any) => event.action), ['submitted']);
    const ownPhoto = await call(one, 'GET', item.photoUrl);
    assert.equal(ownPhoto.status, 200);
    assert.equal(ownPhoto.headers.get('content-type'), 'image/jpeg');
    assert.equal((await call(two, 'GET', item.photoUrl)).status, 404);
  });

  test('a second person cannot list or guess the first person’s case', async () => {
    assert.equal((await json(call(two, 'GET', '/campus/care'))).data.cases.length, 0);
    const response = await call(two, 'GET', `/campus/care/${caseId}`);
    assert.equal(response.status, 404);
    assert.equal((await json(response)).code, 'CAMPUS_CARE_NOT_FOUND');
    assert.equal((await json(call(one, 'GET', `/campus/care/${caseId}`))).data.case.id, caseId);
  });

  test('limits one account to ten submissions in a rolling day', async () => {
    for (let n = 2; n <= 10; n += 1) assert.equal((await call(one, 'POST', '/campus/care', valid(n))).status, 200);
    const response = await call(one, 'POST', '/campus/care', valid(11));
    assert.equal(response.status, 429);
    assert.equal((await json(response)).code, 'CAMPUS_CARE_RATE_LIMIT');
  });

  test('account deletion removes its cases and history', async () => {
    assert.equal((db.prepare('SELECT COUNT(*) n FROM campus_care_cases').get() as { n: number }).n, 10);
    assert.equal((await call(one, 'DELETE', '/profile')).status, 200);
    assert.equal((db.prepare('SELECT COUNT(*) n FROM campus_care_cases').get() as { n: number }).n, 0);
    assert.equal((db.prepare('SELECT COUNT(*) n FROM campus_care_events').get() as { n: number }).n, 0);
    assert.equal((db.prepare('SELECT COUNT(*) n FROM campus_care_photos').get() as { n: number }).n, 0);
  });
});
