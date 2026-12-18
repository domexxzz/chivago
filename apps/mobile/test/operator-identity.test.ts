import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';

import { forgetAccount, rememberAccount, rememberedAccount } from '../src/state/operator-identity.ts';
import { readSlot, writeSlot } from '../src/state/slot.ts';

const SLOT = 'chivago.accountKind';

/*
  The device store is the keychain on a phone and localStorage in a browser.
  Node is neither, so it is stood up here - otherwise every write silently goes
  nowhere and every read comes back null, which would let these tests pass
  while proving nothing.
*/
const kept = new Map<string, string>();
const was = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
beforeEach(() => {
  kept.clear();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => { kept.set(k, v); },
      removeItem: (k: string) => { kept.delete(k); },
    },
  });
});
afterEach(() => {
  if (was) Object.defineProperty(globalThis, 'localStorage', was);
  else delete (globalThis as { localStorage?: unknown }).localStorage;
});

/* The stub is fresh each test, so nothing is remembered to begin with. */

describe('what this device signed in as', () => {
  test('a business account is remembered with its kind of business', async () => {
    await rememberAccount('operator', 'accommodation');
    assert.deepEqual(await rememberedAccount(), { accountType: 'operator', businessType: 'accommodation' });
  });

  test('a traveller is remembered too, so the shell never has to guess', async () => {
    await rememberAccount('traveller', null);
    assert.deepEqual(await rememberedAccount(), { accountType: 'traveller', businessType: null });
  });

  test('an operator whose business type is unknown keeps the null', async () => {
    await rememberAccount('operator', null);
    assert.deepEqual(await rememberedAccount(), { accountType: 'operator', businessType: null });
  });

  test('SIGNING OUT FORGETS IT, SO THE NEXT PERSON ON THIS PHONE STARTS CLEAN', async () => {
    await rememberAccount('operator', 'accommodation');
    await forgetAccount();
    assert.equal(await rememberedAccount(), null);
  });

  test('nothing remembered reads as nothing, not as a traveller', async () => {
    assert.equal(await rememberedAccount(), null);
  });

  /*
    Everything stored on a device can be edited on that device. This decides
    which screens the phone offers and nothing else - whose data is returned is
    the server's answer, against the device key - so the only duty here is to
    refuse to act on a value it cannot read back cleanly.
  */
  test('A DAMAGED OR UNEXPECTED VALUE IS IGNORED, NOT TRUSTED', async () => {
    for (const bad of ['{"accountType":', 'null', '"operator"', '{"accountType":"admin"}', '{}', '[]']) {
      await writeSlot(SLOT, bad);
      assert.equal(await rememberedAccount(), null, `"${bad}" is not read as an account`);
    }
  });

  test('it writes something a later read can actually parse', async () => {
    await rememberAccount('operator', 'restaurant');
    const raw = await readSlot(SLOT);
    assert.ok(raw);
    assert.deepEqual(JSON.parse(raw), { accountType: 'operator', businessType: 'restaurant' });
  });

  test('being told nothing writes nothing', async () => {
    await rememberAccount(undefined, 'accommodation');
    assert.equal(await rememberedAccount(), null);
  });
});
