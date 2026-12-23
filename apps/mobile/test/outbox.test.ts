import { strict as assert } from 'node:assert';
import { test, describe } from 'node:test';

import { enqueueJournalChange, enqueueProof, flushJournalOutbox, flushOutbox, memoryStore, pendingCount, pendingFor, type ProofPayload } from '../src/state/outbox.ts';

/**
 * "Saved - will upload when you have signal", held to meaning it.
 */

const payload = (n: number): ProofPayload => ({
  photos: [{ uri: `file:///p${n}.jpg`, lat: 9.5, lng: 100.0, takenAt: null }],
  weightKg: null,
  position: { lat: 9.5, lng: 100.0, accuracyM: 8, mocked: false },
});

describe('the proof outbox', () => {
  test('a queued proof is there after the app is gone and back', async () => {
    const store = memoryStore();
    await enqueueProof(store, 'q1', payload(1));
    assert.equal(await pendingFor(store, 'q1'), 1);
    assert.equal(await pendingFor(store, 'q2'), 0);
    assert.equal(await pendingCount(store), 1);
  });

  test('a flush sends oldest first and clears what went', async () => {
    const store = memoryStore();
    await enqueueProof(store, 'q1', payload(1), new Date('2026-09-05T01:00:00Z'));
    await enqueueProof(store, 'q2', payload(2), new Date('2026-09-05T01:05:00Z'));
    const sent: string[] = [];
    const report = await flushOutbox(store, async (questId) => { sent.push(questId); return { ok: true }; });
    assert.deepEqual(sent, ['q1', 'q2']);
    assert.equal(report.sent.length, 2);
    assert.equal(await pendingCount(store), 0);
  });

  test('still offline: nothing is lost, nothing after the first failure is even tried', async () => {
    const store = memoryStore();
    await enqueueProof(store, 'q1', payload(1));
    await enqueueProof(store, 'q2', payload(2));
    let tries = 0;
    const report = await flushOutbox(store, async () => { tries += 1; return { ok: false, code: 'NETWORK', error: 'no signal' }; });
    assert.equal(tries, 1, 'thirty timeouts in a row is a minute of nothing');
    assert.equal(report.kept.length, 2);
    assert.equal(report.kept[0]!.attempts, 1, 'the one tried remembers it was');
    assert.equal(await pendingCount(store), 2);
  });

  test('a proof the server refuses is dropped with its reason, not retried forever', async () => {
    const store = memoryStore();
    await enqueueProof(store, 'q1', payload(1));
    await enqueueProof(store, 'q2', payload(2));
    const report = await flushOutbox(store, async (questId) =>
      (questId === 'q1' ? { ok: false, code: 'WRONG_STAGE', error: 'Arrive first' } : { ok: true }));
    assert.equal(report.dropped.length, 1);
    assert.equal(report.dropped[0]!.error, 'Arrive first');
    assert.equal(report.sent.length, 1);
    assert.equal(await pendingCount(store), 0);
  });
});

describe('what changes in the queue while a slow upload is going', () => {
  test('a proof queued meanwhile is still there afterwards', async () => {
    const store = memoryStore();
    await enqueueProof(store, 'q1', payload(1));
    await flushOutbox(store, async () => { await enqueueProof(store, 'q2', payload(2)); return { ok: true }; });
    assert.equal(await pendingFor(store, 'q1'), 0);
    assert.equal(await pendingFor(store, 'q2'), 1, 'it was told "Saved" and must be');
  });

  test('a queue emptied meanwhile stays empty: the account was deleted', async () => {
    const store = memoryStore();
    await enqueueProof(store, 'q1', payload(1));
    await flushOutbox(store, async () => { await store.write([]); return { ok: false, code: 'NETWORK', error: '' }; });
    assert.equal(await pendingCount(store), 0);
  });

  test('a journal edited again while its first edit goes keeps the second', async () => {
    const store = memoryStore();
    await enqueueJournalChange(store, 'e1', { note: 'first' }, 'v1', new Date('2026-12-23T01:00:00Z'));
    await flushJournalOutbox(store, async () => {
      await enqueueJournalChange(store, 'e1', { note: 'second' }, 'v1', new Date('2026-12-23T01:00:05Z'));
      return { ok: true };
    }, new Date('2026-12-23T01:00:01Z'));
    const [left] = await store.read();
    assert.equal(left?.kind === 'journal' && left.patch.note, 'second');
  });
});

describe('a server that stumbles', () => {
  const stumble = async () => ({ ok: false as const, code: 'INTERNAL', error: 'our side' });
  test('a proof is kept and tried again: the volunteer has left the beach', async () => {
    const store = memoryStore();
    await enqueueProof(store, 'q1', payload(1));
    const report = await flushOutbox(store, stumble);
    assert.equal(report.dropped.length, 0);
    assert.equal(await pendingCount(store), 1);
  });

  test('but not for ever', async () => {
    const store = memoryStore();
    await enqueueProof(store, 'q1', payload(1));
    for (let day = 1; day <= 40 && await pendingCount(store) > 0; day += 1) {
      await flushOutbox(store, stumble, new Date(Date.now() + day * 86_400_000));
    }
    assert.equal(await pendingCount(store), 0);
  });
});
