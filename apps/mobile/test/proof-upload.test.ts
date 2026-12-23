import 'fake-indexeddb/auto';
import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';

import { api } from '../src/api/client.ts';
import { fitForUpload, UPLOAD_MAX_BYTES } from '../src/api/photo-part.ts';
import { offlineStorage } from '../src/offline/storage.ts';
import { deletePersistedEvidencePhotos, persistEvidencePhotos } from '../src/state/outbox-photo.ts';

/**
 * A quest's proof is its photograph. For its first four months the app sent the
 * reviewer the photo's ADDRESS on the volunteer's own phone, and the server,
 * which had been ready for the file all along, showed "no photo attached".
 */

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const photoUri = (bytes = JPEG) => URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
const at = { lat: 13.15, lng: 100.8, accuracyM: 8, mocked: false };
const shot = (uri: string) => ({ uri, lat: 13.1, lng: 100.8, takenAt: '2026-12-23T07:00:00.000Z' });

const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });

/** Catches what goes to the API, and lets the phone's own photo addresses be read for real. */
function server(): { path: string; body: unknown }[] {
  const sent: { path: string; body: unknown }[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('blob:')) return real(url, init);
    sent.push({ path: new URL(url).pathname, body: init?.body });
    return { ok: true, status: 200, json: async () => ({ ok: true, data: {} }) } as Response;
  }) as typeof fetch;
  return sent;
}
const bytesOf = async (part: FormDataEntryValue | null) => new Uint8Array(await (part as File).arrayBuffer());

describe('sending a quest proof', () => {
  test('the photographs themselves go, with where and when each was taken', async () => {
    const sent = server();
    const second = new Uint8Array([0xff, 0xd8, 0xff, 9]);
    const res = await api.submitProof('q-1', { photos: [shot(photoUri()), shot(photoUri(second))], weightKg: 0.5, position: at });
    assert.equal(res.ok, true);
    assert.equal(sent[0]!.path, '/quests/q-1/proof');
    const form = sent[0]!.body as FormData;
    assert.ok(form instanceof FormData, 'a JSON body can only carry the address of a photo');
    const photos = form.getAll('photo');
    assert.equal(photos.length, 2);
    assert.deepEqual(await bytesOf(photos[0]!), JPEG);
    assert.deepEqual(await bytesOf(photos[1]!), second);
    assert.deepEqual(JSON.parse(String(form.get('meta')))[0], { lat: 13.1, lng: 100.8, takenAt: '2026-12-23T07:00:00.000Z' });
    assert.equal(form.get('weightKg'), '0.5');
    assert.deepEqual(JSON.parse(String(form.get('position'))), at);
    assert.doesNotMatch(String(form.get('meta')), /blob:/);
  });

  test('no weight and no position are left out, not sent as the word "null"', async () => {
    const sent = server();
    await api.submitProof('q-1', { photos: [shot(photoUri())], weightKg: null, position: null });
    const form = sent[0]!.body as FormData;
    assert.equal(form.has('weightKg'), false);
    assert.equal(form.has('position'), false);
  });

  test('a photo that can no longer be read says so, and nothing is sent without it', async () => {
    const sent = server();
    const gone = photoUri();
    URL.revokeObjectURL(gone);
    const res = await api.submitProof('q-1', { photos: [shot(gone)], weightKg: null, position: at });
    assert.equal(res.ok, false);
    assert.equal(res.ok === false && res.code, 'PHOTO_UNREADABLE', 'not NETWORK: it would be retried for ever');
    assert.equal(sent.length, 0);
  });
});

describe('a proof waiting for signal', () => {
  test('its photograph outlives the page that took it, and is sent whole', async () => {
    const sent = server();
    const taken = photoUri();
    const kept = await persistEvidencePhotos([shot(taken)], 'q-1:1');
    // What closing the tab does to every blob address it had made.
    URL.revokeObjectURL(taken);
    assert.equal(kept[0]!.lat, 13.1, 'where it was taken is kept beside it');
    assert.ok(JSON.stringify(kept).length < 400, 'the queue holds an address, not megabytes');
    const res = await api.submitProof('q-1', { photos: kept, weightKg: null, position: at });
    assert.equal(res.ok, true);
    const file = (sent[0]!.body as FormData).get('photo') as File;
    assert.deepEqual(await bytesOf(file), JPEG);
    assert.equal(file.type, 'image/jpeg');
  });

  test('once it has gone, the copy is cleared from the phone', async () => {
    const kept = await persistEvidencePhotos([shot(photoUri())], 'q-2:1');
    const count = async () => (await (await offlineStorage()).keys()).filter((key) => key.includes('q-2:1')).length;
    assert.equal(await count(), 1);
    await deletePersistedEvidencePhotos(kept);
    assert.equal(await count(), 0);
  });

  test('a photo that cannot be copied keeps its first address, so it can still go while the page is open', async () => {
    const gone = photoUri();
    URL.revokeObjectURL(gone);
    const kept = await persistEvidencePhotos([shot(gone)], 'q-3:1');
    assert.equal(kept[0]!.uri, gone);
  });

  test('Adventure evidence sends its kept copy the same way', async () => {
    const sent = server();
    const taken = photoUri();
    const kept = await persistEvidencePhotos([{ uri: taken }], 'evidence-1');
    URL.revokeObjectURL(taken);
    await api.submitAdventureEvidence('e-1', kept, at);
    assert.deepEqual(await bytesOf((sent[0]!.body as FormData).get('photo')), JPEG);
  });
});

describe('a photograph the server would refuse', () => {
  const smaller = new Blob([JPEG], { type: 'image/jpeg' });
  test('one within the limit goes untouched, so the camera\'s own record stays in it', async () => {
    const photo = new Blob([JPEG], { type: 'image/jpeg' });
    assert.equal(await fitForUpload(photo, async () => assert.fail('nothing to shrink')), photo);
  });
  test('one over the limit, or of a kind the server cannot take, is redrawn smaller', async () => {
    const big = new Blob([new Uint8Array(UPLOAD_MAX_BYTES + 1)], { type: 'image/jpeg' });
    assert.equal(await fitForUpload(big, async () => smaller), smaller);
    assert.equal(await fitForUpload(new Blob([JPEG], { type: 'image/heic' }), async () => smaller), smaller);
  });
  test('when it cannot be redrawn it is sent as it is, and the server says why not', async () => {
    const heic = new Blob([JPEG], { type: 'image/heic' });
    assert.equal(await fitForUpload(heic, async () => null), heic);
  });
});
