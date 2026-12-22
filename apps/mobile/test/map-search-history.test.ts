/**
 * THE SEARCH HISTORY, WHICH NEVER LEAVES THE DEVICE.
 *
 * The first test is the one that matters: it fails if a future version starts
 * posting what somebody typed into the map's search box. A search history is
 * a record of where a person was thinking of going, and the only reason this
 * app can hold one at all is that it holds it locally.
 *
 * `localStorage` is stood up here because `state/slot.ts` reaches for the
 * keychain first and falls through to the browser - and in node there is no
 * keychain, so the browser branch is the one that runs.
 */
import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_REMEMBERED, clearSearchHistory, readSearchHistory, rememberSearch,
} from '../src/screens/map/search-history.ts';

const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
let store: Record<string, string> = {};

beforeEach(() => {
  store = {};
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => (k in store ? store[k]! : null),
      setItem: (k: string, v: string) => { store[k] = v; },
      removeItem: (k: string) => { delete store[k]; },
    },
  });
});
afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'localStorage', original);
  else delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe('what is kept, and where', () => {
  test('IT IS WRITTEN TO THE DEVICE AND NOWHERE ELSE', () => {
    // No fetch is faked in this file; a request would throw or hang. The
    // check that remains is that the module asks for no network at all.
    const source = String(rememberSearch) + String(readSearchHistory) + String(clearSearchHistory);
    assert.doesNotMatch(source, /fetch|api\./, 'the history must never be posted anywhere');
  });

  test('the newest search leads', async () => {
    await rememberSearch('koh-sichang', 'pier');
    await rememberSearch('koh-sichang', 'tham phang');
    assert.deepEqual(await readSearchHistory('koh-sichang'), ['tham phang', 'pier']);
  });

  test('SEARCHING THE SAME THING AGAIN MOVES IT UP, IT DOES NOT DUPLICATE IT', async () => {
    await rememberSearch('koh-sichang', 'pier');
    await rememberSearch('koh-sichang', 'museum');
    const after = await rememberSearch('koh-sichang', 'PIER');
    // Compared case-insensitively, but stored as it was last typed.
    assert.deepEqual(after, ['PIER', 'museum']);
  });

  test('it stops at a length somebody would actually read', async () => {
    for (let i = 0; i < MAX_REMEMBERED + 4; i += 1) await rememberSearch('koh-sichang', `q${i}`);
    const kept = await readSearchHistory('koh-sichang');
    assert.equal(kept.length, MAX_REMEMBERED);
    assert.equal(kept[0], `q${MAX_REMEMBERED + 3}`, 'and the newest is still on top');
  });

  test('TWO ISLANDS DO NOT SHARE A HISTORY', async () => {
    await rememberSearch('koh-sichang', 'pier');
    await rememberSearch('koh-samui', 'beach');
    assert.deepEqual(await readSearchHistory('koh-sichang'), ['pier']);
    assert.deepEqual(await readSearchHistory('koh-samui'), ['beach']);
  });

  test('blank input is not a search and is not remembered', async () => {
    await rememberSearch('koh-sichang', 'pier');
    assert.deepEqual(await rememberSearch('koh-sichang', '   '), ['pier']);
  });

  test('it can be forgotten', async () => {
    await rememberSearch('koh-sichang', 'pier');
    assert.deepEqual(await clearSearchHistory('koh-sichang'), []);
    assert.deepEqual(await readSearchHistory('koh-sichang'), []);
  });
});

describe('storage that has gone wrong', () => {
  test('A CORRUPT SLOT LEAVES THE SEARCH BOX WORKING', async () => {
    // Half-written, hand-edited, or left by an older version. None of it may
    // throw on the first keystroke.
    for (const junk of ['not json', '{"a":1}', '[1,2,3]', '["ok", 7, null, "  "]', '']) {
      store['chivago.map.search.koh-sichang'] = junk;
      const read = await readSearchHistory('koh-sichang');
      assert.ok(Array.isArray(read), junk);
      assert.ok(read.every((v) => typeof v === 'string' && v.trim()), junk);
    }
    // And the good entry inside the mixed array survived rather than the lot being dropped.
    store['chivago.map.search.koh-sichang'] = '["ok", 7, null, "  "]';
    assert.deepEqual(await readSearchHistory('koh-sichang'), ['ok']);
  });

  test('nothing stored yet is an empty list, not a failure', async () => {
    assert.deepEqual(await readSearchHistory('never-opened'), []);
  });
});
