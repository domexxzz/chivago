/**
 * Leaving for LINE or Google, and coming back.
 *
 * The answer comes back in the address, and it is finished only in the browser
 * that went to ask. That has to hold without making it any harder to sign in:
 * every way a real round can end is here beside it.
 */

import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';

import { __setCachedKeyForTests, __setStoreForTests, deviceKey } from '../src/api/account.ts';
import { finishGoogleSignIn, startGoogleSignIn } from '../src/api/google-signin.ts';
import { finishLineSignIn, startLineSignIn } from '../src/api/line-signin.ts';
import { comingBack } from '../src/api/signin-round.ts';
import { server } from './interact.ts';

const undo: (() => void)[] = [];
const lend = (name: string, value: PropertyDescriptor) => {
  const had = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, ...value });
  undo.push(() => { if (had) Object.defineProperty(globalThis, name, had); else delete (globalThis as never as Record<string, unknown>)[name]; });
};

const kept = new Map<string, string>();
const box = {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => { kept.set(k, v); },
  removeItem: (k: string) => { kept.delete(k); },
};
/** The page, and everywhere it was sent. Opening an address is a new load: only what the browser kept is still there. */
const went: string[] = [];
const location = { pathname: '/', search: '', hash: '', assign: (to: string) => { went.push(to); } };
const open = (address: string) => { const url = new URL(address, 'https://chivargo.com'); Object.assign(location, { pathname: url.pathname, search: url.search, hash: url.hash }); };

beforeEach(() => {
  kept.clear(); went.length = 0; open('/');
  lend('localStorage', { value: box });
  lend('window', { value: { location, history: { replaceState: (_s: unknown, _t: string, to: string) => open(to) }, addEventListener: () => {}, removeEventListener: () => {} } });
  __setStoreForTests({ get: async () => null, set: async () => {}, remove: async () => {} });
  __setCachedKeyForTests('chvg_dev_mine');
});
afterEach(() => { while (undo.length > 0) undo.pop()!(); __setCachedKeyForTests(null); });

const claims = () => {
  const s = server({ 'POST /account/claim': { userId: 'u_2', deviceKey: 'chvg_dev_theirs' } });
  undo.push(s.restore);
  return () => s.calls.filter((call) => call.path === '/account/claim').length;
};

const WAYS = [
  { way: 'line', start: startLineSignIn, finish: finishLineSignIn },
  { way: 'google', start: startGoogleSignIn, finish: finishGoogleSignIn },
] as const;

/** Press the button. Answers with where the server sends the browser when it is over, which is what it was told in `next`. */
function leave({ way, start }: { way: string; start: () => void }): string {
  start();
  const to = new URL(went.at(-1)!, 'https://chivargo.com');
  assert.equal(to.pathname, `/auth/${way}`);
  return to.searchParams.get('next')!;
}

for (const { way, start, finish } of WAYS) {
  describe(`signing in with ${way}`, () => {
    const signedIn = `#${way}=ok.AAAA1111.signed-in`;

    test('a round that began here is finished here', async () => {
      const claimed = claims();
      const back = leave({ way, start });
      open(back + signedIn);
      assert.equal(comingBack(), true);
      assert.deepEqual(await finish(), { kind: 'signed-in', outcome: 'signed-in' });
      assert.equal(claimed(), 1);
      assert.equal(deviceKey(), 'chvg_dev_theirs');
      assert.equal(location.search + location.hash, '', 'a reload would send the code a second time');
    });

    test('AN ANSWER NOBODY HERE ASKED FOR CHANGES NOTHING', async () => {
      const claimed = claims();
      // Whoever pressed the button and came back with nothing is no different from whoever never did.
      for (const asked of [false, true]) {
        if (asked) leave({ way, start });
        for (const address of ['/', '/?round=', '/?round=0000']) {
          open(address + signedIn);
          assert.equal(comingBack(), false, address);
          assert.deepEqual(await finish(), { kind: 'failed' }, address);
          assert.equal(location.search + location.hash, '');
        }
      }
      assert.equal(claimed(), 0);
      assert.equal(deviceKey(), 'chvg_dev_mine', 'this phone was moved to another account');
    });

    test('nor does it get in the way of the one that was asked for', async () => {
      const claimed = claims();
      const back = leave({ way, start });
      open(`/${signedIn}`);
      assert.deepEqual(await finish(), { kind: 'failed' });
      open(back + signedIn);
      assert.equal((await finish()).kind, 'signed-in');
      assert.equal(claimed(), 1);
    });

    test('one leaving is good for one answer', async () => {
      const claimed = claims();
      const back = leave({ way, start });
      open(`${back}#${way}=cancelled`);
      assert.equal(comingBack(), true);
      assert.deepEqual(await finish(), { kind: 'cancelled' });
      open(back + signedIn);
      assert.deepEqual(await finish(), { kind: 'failed' });
      assert.equal(claimed(), 0);
    });

    test('a round that ended badly still says how, whoever is looking', async () => {
      for (const [answer, kind] of [['cancelled', 'cancelled'], ['clash', 'clash'], ['expired', 'failed'], ['%', 'failed']]) {
        open(`/#${way}=${answer}`);
        assert.deepEqual(await finish(), { kind }, answer);
      }
      open('/');
      assert.deepEqual(await finish(), { kind: 'none' });
    });

    test('a browser that keeps nothing can still sign in', async () => {
      const refuses = () => { throw new Error('QuotaExceededError'); };
      for (const [what, storage] of Object.entries<PropertyDescriptor>({
        'none at all': { value: undefined },
        'switched off': { value: null },
        'forbidden': { get: () => { throw new Error('SecurityError'); } },
        'full': { value: { ...box, setItem: refuses } },
      })) {
        lend('localStorage', storage);
        claims();
        const back = leave({ way, start });
        open(back + signedIn);
        assert.equal((await finish()).kind, 'signed-in', what);
      }
    });

    test('what else was in the address stays, and the page they left from', async () => {
      claims();
      open('/th/');
      const back = leave({ way, start });
      assert.match(back, /^\/th\/\?/);
      open(`${back}&area=koh-sichang${signedIn}`);
      assert.equal((await finish()).kind, 'signed-in');
      assert.equal(location.pathname + location.search, '/th/?area=koh-sichang');
    });
  });
}

test('the answer of one is left for the other', async () => {
  const back = leave(WAYS[1]);
  open(`${back}#google=ok.AAAA1111.signed-in`);
  assert.deepEqual(await finishLineSignIn(), { kind: 'none' });
  assert.equal(location.hash, '#google=ok.AAAA1111.signed-in');
  assert.equal(comingBack(), true, 'looking for the wrong one used the round up');
});

test('one of each, in two tabs, both finish', async () => {
  claims();
  const line = leave(WAYS[0]);
  const google = leave(WAYS[1]);
  open(`${google}#google=ok.AAAA1111.signed-in`);
  assert.equal((await finishGoogleSignIn()).kind, 'signed-in');
  open(`${line}#line=ok.BBBB2222.signed-in`);
  assert.equal((await finishLineSignIn()).kind, 'signed-in');
});
