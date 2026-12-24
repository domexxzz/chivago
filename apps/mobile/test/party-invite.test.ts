/**
 * From a tap on an invitation in a chat to the party page.
 *
 * Whoever is invited is usually new, and signing in with LINE or Google leaves
 * the page and comes back to a bare address. So what is tested is that the
 * code is still there on the other side.
 */

import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { createElement as h, useEffect, useState } from 'react';
import { act } from 'react-test-renderer';

import { HELD_FOR_MS, dropInvite, heldInvite, holdInvite, usePartyInvite, type InviteStop } from '../src/state/party-invite.ts';
import { mountScreen, settle } from './interact.ts';

const kept = new Map<string, string>();
const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
beforeEach(() => {
  kept.clear();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); },
  } });
});
afterEach(() => { if (had) Object.defineProperty(globalThis, 'localStorage', had); else delete (globalThis as { localStorage?: unknown }).localStorage; });

describe('an invitation is kept while somebody signs in', () => {
  test('and is gone once it has been used', async () => {
    const invitation = { code: 'H4X9TR', at: Date.now() };
    await holdInvite(invitation);
    assert.deepEqual(await heldInvite(), invitation);
    await dropInvite();
    assert.equal(await heldInvite(), null);
  });

  test('not for longer than signing in takes: an old one would open a party page out of nowhere', async () => {
    await holdInvite({ code: 'H4X9TR', at: Date.now() - HELD_FOR_MS + 5_000 });
    assert.equal((await heldInvite())?.code, 'H4X9TR');
    await holdInvite({ code: 'H4X9TR', at: Date.now() - HELD_FOR_MS });
    assert.equal(await heldInvite(), null);
  });

  test('what cannot be read is no invitation', async () => {
    for (const bad of ['', 'x', '{}', `{"code":"<b>","at":${Date.now()}}`, 'null']) {
      kept.set('chivago.party-invite', bad);
      assert.equal(await heldInvite(), null, bad);
    }
  });
});

const COMING = 'https://chivargo.com/?party=H4X9TR';

type Held = ReturnType<typeof usePartyInvite>;

/** The party page of somebody who is in a party already: it has finished with a code as soon as it sees one. */
function InAParty({ code, used }: Held) {
  useEffect(() => { if (code) used(); }, [code, used]);
  return null;
}

/** The hook, with the app around it reduced to which page is up, who is there, and what the address says. */
async function app(first: Partial<InviteStop>, url: string | null = COMING, { inAParty = false } = {}) {
  const went: string[] = [];
  const hadWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const at = new URL(url ?? 'https://chivargo.com/');
  const location = { pathname: at.pathname, search: at.search, hash: at.hash };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { ...(hadWindow?.value as object | undefined), location, history: {
    replaceState: (_s: unknown, _t: string, to: string) => { const next = new URL(to, at); Object.assign(location, { search: next.search, hash: next.hash }); },
  } } });
  let held: Held | null = null;
  let move: (next: Partial<InviteStop>) => void = () => {};
  const open = (screen: string) => () => { went.push(screen); move({ screen }); };
  const go = { openParty: open('party'), openLogin: open('login'), refuseBusiness: () => { went.push('refused'); } };
  const address = async () => url;
  function Shell() {
    const [stop, setStop] = useState<InviteStop>({ ready: true, member: false, guest: false, business: false, screen: 'login', ...first });
    move = (next) => setStop((now) => ({ ...now, ...next }));
    held = usePartyInvite(stop, go, address);
    return inAParty && stop.screen === 'party' ? h(InAParty, held) : null;
  }
  const ui = await mountScreen(h(Shell));
  await settle();
  return {
    went,
    get code() { return held!.code; },
    get address() { return location.search; },
    used: async () => { await act(async () => { held!.used(); }); await settle(); },
    to: async (next: Partial<InviteStop>) => { await act(async () => { move(next); }); await settle(); },
    /** The page goes: closed, reloaded, or left for LINE. What the browser kept is all that is left of it. */
    close: () => { ui.unmount(); if (hadWindow) Object.defineProperty(globalThis, 'window', hadWindow); else delete (globalThis as { window?: unknown }).window; },
  };
}

describe('where a tapped invitation leads', () => {
  test('a member goes to the party page, once the app has jumped to Home', async () => {
    const a = await app({ member: true, screen: 'login' });
    assert.deepEqual(a.went, [], 'the jump to Home that follows would have wiped it');
    await a.to({ screen: 'home' });
    assert.deepEqual(a.went, ['party']);
    assert.equal(a.code, 'H4X9TR');
    a.close();
  });

  test('a member who leaves without joining is not sent back, and finds the code still there', async () => {
    const a = await app({ member: true, screen: 'home' });
    await a.to({ screen: 'party' });
    await a.to({ screen: 'home' });
    assert.deepEqual(a.went, ['party'], 'they left, and were sent back');
    assert.equal(a.code, 'H4X9TR');
    a.close();
    // A reload is not a second invitation.
    const b = await app({ member: true, screen: 'home' }, `https://chivargo.com/${a.address}`);
    assert.deepEqual(b.went, []);
    b.close();
  });

  test('once they are in a party it is finished with, here and on the next visit', async () => {
    const a = await app({ member: true, screen: 'home' });
    await a.used();
    assert.equal(a.code, null);
    assert.equal(a.address, '');
    assert.equal(await heldInvite(), null);
    a.close();
  });

  test('used up in the moment it arrives, it does not come back', async () => {
    // The page inside runs its effects before the app around it does.
    const a = await app({ member: true, screen: 'party' }, COMING, { inAParty: true });
    assert.equal(a.code, null);
    assert.equal(await heldInvite(), null);
    assert.equal(a.address, '');
    a.close();
  });

  test('somebody new signs in first, and the code is there on the other side of it', async () => {
    const a = await app({});
    assert.deepEqual(a.went, []);
    assert.equal(a.code, 'H4X9TR', 'the sign-in page has to be able to say why they are here');
    // "Open in Safari", which LINE's own browser needs for Google, takes the address and nothing else.
    assert.equal(a.address, '?party=H4X9TR');
    a.close();

    // LINE sent them back to the bare address, in a page that has only just started.
    const b = await app({}, 'https://chivargo.com/');
    assert.equal(b.code, 'H4X9TR');
    await b.to({ member: true });
    await b.to({ screen: 'onboarding' });
    assert.deepEqual(b.went, [], 'it does not talk over the three questions');
    await b.to({ screen: 'home' });
    assert.deepEqual(b.went, ['party']);
    b.close();
  });

  test('a visitor is taken to sign in, and only once, a reload included', async () => {
    const a = await app({ guest: true, screen: 'home' });
    assert.deepEqual(a.went, ['login'], 'the demo has no friends in it to join');
    assert.equal(a.address, '?party=H4X9TR', '"open in Safari" from the sign-in page would lose it');
    await a.to({ screen: 'home' });
    assert.deepEqual(a.went, ['login'], 'they went back, and were sent again');
    a.close();

    const b = await app({ guest: true, screen: 'home' }, `https://chivargo.com/${a.address}`);
    assert.deepEqual(b.went, [], 'they reloaded, and were sent again');
    assert.equal(b.code, 'H4X9TR');
    b.close();
  });

  test('A VISITOR WHO LOOKED AT THE PARTY PAGE FIRST STILL HAS THE CODE WHEN THEY SIGN IN', async () => {
    const a = await app({});
    await a.to({ guest: true, screen: 'home' });
    assert.deepEqual(a.went, [], 'they chose to look round first');
    await a.to({ screen: 'party' });
    a.close();
    const b = await app({}, 'https://chivargo.com/');
    await b.to({ member: true, screen: 'home' });
    assert.deepEqual(b.went, ['party']);
    assert.equal(b.code, 'H4X9TR');
    b.close();
  });

  test('signing in from the party page itself opens no second one over it', async () => {
    const a = await app({ guest: true, screen: 'party' });
    await a.to({ screen: 'login' });
    await a.to({ guest: false, member: true, screen: 'party' });
    assert.deepEqual(a.went, ['login']);
    assert.equal(a.code, 'H4X9TR');
    a.close();
  });

  test('hours later, in the same page, it is not opened any more', async () => {
    const now = Date.now;
    const a = await app({});
    await a.to({ guest: true, screen: 'home' });
    Date.now = () => now() + HELD_FOR_MS;
    try {
      await a.to({ guest: false, member: true, screen: 'map' });
      assert.deepEqual(a.went, []);
      assert.equal(a.code, null);
    } finally { Date.now = now; a.close(); }
  });

  test('a business account is told why nothing opens, once', async () => {
    const a = await app({ business: true, screen: 'shopManage' });
    await a.to({ screen: 'account' });
    assert.deepEqual(a.went, ['refused']);
    assert.equal(a.code, null);
    a.close();
  });

  test('with no invitation nothing moves', async () => {
    const a = await app({ member: true, screen: 'home' }, 'https://chivargo.com/?place=pier');
    assert.deepEqual(a.went, []);
    assert.equal(a.code, null);
    assert.equal(a.address, '?place=pier');
    a.close();
  });

  test('a new invitation takes the place of one that was waiting', async () => {
    await holdInvite({ code: 'K7M2QP', at: Date.now() });
    const a = await app({ guest: true, screen: 'home' });
    assert.equal(a.code, 'H4X9TR');
    assert.equal((await heldInvite())?.code, 'H4X9TR');
    assert.deepEqual(a.went, ['login']);
    a.close();
  });
});

describe('App.tsx tells it who is there', () => {
  const APP = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');

  test('a member is a traveller the server has named as one, and a business is not', () => {
    assert.match(APP, /member: loggedIn && !guest && signedInAccountType === 'traveller',/);
    assert.match(APP, /business: operatorOnly,/);
  });

  test('the demo does not use an invitation up, and whoever logs out does not leave theirs behind', () => {
    assert.match(APP, /onInviteCodeConsumed=\{guest \? undefined : partyInvite\.used\}/);
    assert.match(APP, /const forgetPerson = \(\) => \{[^}]*if \(!guest\) partyInvite\.used\(\);/);
  });
});
