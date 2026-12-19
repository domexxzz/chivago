import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { readFileSync } from 'node:fs';
import React from 'react';
import { act } from 'react-test-renderer';

import { mount, settle } from './interact.ts';
import { control, resetControl } from './stubs/native.mjs';
import { __setCachedKeyForTests, __setStoreForTests, adoptKey, deviceKey, ensureAccount } from '../src/api/account.ts';
import { api, deviceUserId, forgetDeviceUser, setDeviceUser, __resetDeviceRevival } from '../src/api/client.ts';
import type { SosAlertRecord } from '../src/api/client.ts';
import { leaveAccount, sosHoldsAccount } from '../src/state/leave-account.ts';
import { useAccount, useNotifications, useProfile, useSos } from '../src/state/store.tsx';
import { deviceOutbox, outboxOf } from '../src/state/outbox-device.ts';
import { enqueueProof, flushOutbox, pendingCount } from '../src/state/outbox.ts';
import { SOS_LOCATION_TASK } from '../src/location/background.ts';
import { PARTY_LOCATION_TASK } from '../src/location/party-background.ts';

/**
 * Leaving an account leaves nothing of it on the phone.
 *
 * Forgetting the device key was the first half. These are the rest: what the
 * server still believed, what the OS was still running, and what the app was
 * still holding in memory for whoever picked the phone up next.
 */

const h = React.createElement;
const noop = () => {};

interface Sent { method: string; path: string; key: string | undefined; body: any }

/** A server that remembers which key each request carried, and may refuse or stall. */
function net(answer: (s: Sent) => unknown | Promise<unknown>): { sent: Sent[]; restore: () => void } {
  const sent: Sent[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const s: Sent = {
      method: init?.method ?? 'GET',
      path: String(input).replace(/^https?:\/\/[^/]+/, ''),
      key: (init?.headers as Record<string, string> | undefined)?.['x-chivago-device-key'],
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    sent.push(s);
    const data = await answer(s);
    const refused = data !== null && typeof data === 'object' && 'refuse' in data;
    return {
      ok: !refused, status: refused ? 401 : 200,
      json: async () => (refused ? { ok: false, code: (data as { refuse: string }).refuse, error: 'no' } : { ok: true, data }),
    } as Response;
  }) as typeof fetch;
  return { sent, restore: () => { globalThis.fetch = original; } };
}

const photo = { uri: 'file:///a.jpg' } as never;
const proof = { photos: [photo], weightKg: null, position: null };

let kept: string | null = null;
beforeEach(async () => {
  resetControl();
  kept = null;
  __setStoreForTests({ get: async () => kept, set: async (k) => { kept = k; }, remove: async () => { kept = null; } });
  __setCachedKeyForTests(null);
  __resetDeviceRevival();
  forgetDeviceUser();
  await deviceOutbox().write([]);
});
afterEach(() => { __setCachedKeyForTests(null); forgetDeviceUser(); });

describe('logging out, at the server', () => {
  test('tells the server to retire THIS key and this phone\'s push, in one request', async () => {
    await adoptKey('key-a');
    control.push.granted = true;
    const n = net(() => ({}));
    try { await (await leaveAccount('logout')).told; } finally { n.restore(); }
    const out = n.sent.filter((s) => s.path === '/account/logout');
    assert.equal(out.length, 1);
    assert.equal(out[0]!.key, 'key-a');
    assert.deepEqual(out[0]!.body, { pushToken: 'ExponentPushToken[test-phone]' });
    assert.equal(deviceKey(), null);
    assert.equal(kept, null);
    assert.equal(control.push.asked, 0, 'logging out must never raise a permission prompt');
  });

  test('a dead connection does not keep anybody logged in', async () => {
    await adoptKey('key-a');
    const n = net(() => { throw new Error('offline'); });
    try { await (await leaveAccount('logout')).told; } finally { n.restore(); }
    assert.equal(kept, null);
  });

  test('the phone lets go without waiting for the server', async () => {
    await adoptKey('key-a');
    let answer: (v: unknown) => void = noop;
    const n = net(() => new Promise((r) => { answer = r; }));
    try {
      const { told } = await leaveAccount('logout');
      assert.equal(kept, null);
      await settle();
      answer({});
      await told;
    } finally { n.restore(); }
  });

  test('a key that was already refused is not traded for a new account on the way out', async () => {
    await adoptKey('key-a');
    const n = net(() => ({ refuse: 'UNAUTHENTICATED' }));
    try { await (await leaveAccount('logout')).told; } finally { n.restore(); }
    assert.ok(!n.sent.some((s) => s.path === '/devices'), 'logging out registered a new account');
    assert.equal(kept, null);
  });

  test('a guest has nothing at the server to end', async () => {
    await adoptKey('key-anon');
    const n = net(() => ({}));
    try { await (await leaveAccount('guest')).told; } finally { n.restore(); }
    assert.equal(n.sent.length, 0);
    assert.equal(kept, null);
  });

  test('a deleted account is not asked to log out as well', async () => {
    await adoptKey('key-a');
    const n = net(() => ({}));
    try { await leaveAccount('deleted'); } finally { n.restore(); }
    assert.equal(n.sent.length, 0);
    assert.equal(kept, null);
  });

  test('a late refusal of the old key does not throw out the next person\'s', async () => {
    await adoptKey('key-a');
    let answer: (v: unknown) => void = noop;
    const n = net((s) => (s.path === '/wallet' ? new Promise((r) => { answer = r; }) : { userId: 'u_x', deviceKey: 'key-x' }));
    try {
      const old = api.wallet();
      await settle();
      await (await leaveAccount('logout')).told;
      await adoptKey('key-b');
      answer({ refuse: 'UNAUTHENTICATED' });
      await old;
    } finally { n.restore(); }
    assert.equal(kept, 'key-b');
  });

  test('a fresh anonymous key that arrives late does not replace a sign-in', async () => {
    let answer: (v: unknown) => void = noop;
    const register = () => new Promise<any>((r) => { answer = r; });
    const pending = ensureAccount({ register });
    await settle();
    await adoptKey('key-member');
    answer({ ok: true, data: { userId: 'u_anon', deviceKey: 'key-anon' } });
    await pending;
    assert.equal(kept, 'key-member');
  });
});

describe('logging out, at the OS', () => {
  test('both background location tasks stop', async () => {
    await adoptKey('key-a');
    control.tasks.add(PARTY_LOCATION_TASK);
    control.tasks.add(SOS_LOCATION_TASK);
    const n = net(() => ({}));
    try { await (await leaveAccount('logout')).told; } finally { n.restore(); }
    assert.deepEqual([...control.tasks], []);
  });
});

describe('a live SOS holds the account', () => {
  const alert = (status: SosAlertRecord['status']) => ({ id: 's', status }) as SosAlertRecord;
  test('while help is coming, and not otherwise', () => {
    assert.equal(sosHoldsAccount(alert('dispatching'), false), true);
    assert.equal(sosHoldsAccount(alert('acknowledged'), false), true);
    assert.equal(sosHoldsAccount(alert('resolved'), false), false);
    assert.equal(sosHoldsAccount(alert('cancelled'), false), false);
    assert.equal(sosHoldsAccount(null, false), false);
  });
  /** Runs `useSos` with a key and hands back its `live()`, after `then` has had a turn. */
  const ask = async (first: unknown, later: unknown) => {
    await adoptKey('key-a');
    let turn = 0;
    const n = net((s) => {
      if (s.path !== '/sos') return {};
      turn += 1;
      const reply = turn === 1 ? first : later;
      if (reply === 'dead') throw new Error('offline');
      return reply;
    });
    let sos: any;
    function Probe() { sos = useSos(noop); return null; }
    const ui = mount(h(Probe));
    let found: unknown;
    try {
      for (let i = 0; i < 3; i += 1) await settle();
      await act(async () => { found = await sos.latest(); });
    } finally { ui.unmount(); n.restore(); }
    return found as SosAlertRecord | null;
  };

  test('an alert the app had not heard about yet is found by asking', async () => {
    assert.equal((await ask('dead', alert('dispatching')))?.status, 'dispatching');
  });
  test('with no signal, what the app last knew stands', async () => {
    assert.equal((await ask(alert('resolved'), 'dead'))?.status, 'resolved');
  });
  test('a guest\'s practice alert holds nobody', () => {
    assert.equal(sosHoldsAccount(alert('dispatching'), true), false);
  });
});

describe('proofs saved with no signal stay with whoever took them', () => {
  const send = (log: string[]) => async (questId: string) => { log.push(questId); return { ok: true as const }; };

  test('the next account neither sees nor sends them; their owner still can', async () => {
    await adoptKey('key-a');
    setDeviceUser('u_a');
    await enqueueProof(deviceOutbox(), 'q-1', proof);
    const n = net(() => ({}));
    try { await (await leaveAccount('logout')).told; } finally { n.restore(); }

    setDeviceUser('u_b');
    const asB: string[] = [];
    await flushOutbox(deviceOutbox(), send(asB));
    assert.deepEqual(asB, []);
    assert.equal(await pendingCount(deviceOutbox()), 0);
    await enqueueProof(deviceOutbox(), 'q-2', proof);

    setDeviceUser('u_a');
    const asA: string[] = [];
    await flushOutbox(deviceOutbox(), send(asA));
    assert.deepEqual(asA, ['q-1']);
  });

  test('a proof that went up while its owner was logging out is not kept to go up twice', async () => {
    setDeviceUser('u_a');
    await enqueueProof(deviceOutbox(), 'q-1', proof);
    await flushOutbox(outboxOf('u_a'), async () => { setDeviceUser('u_b'); return { ok: true }; });
    setDeviceUser('u_a');
    assert.equal(await pendingCount(deviceOutbox()), 0);
  });

  test('"not signed in" is not an answer about the proof, so it is kept', async () => {
    setDeviceUser('u_a');
    await enqueueProof(deviceOutbox(), 'q-1', proof);
    const report = await flushOutbox(deviceOutbox(), async () => ({ ok: false, code: 'UNAUTHENTICATED', error: 'no' }));
    assert.equal(report.dropped.length, 0);
    assert.equal(await pendingCount(deviceOutbox()), 1);
  });

  test('deleting the account deletes them', async () => {
    setDeviceUser('u_a');
    await enqueueProof(deviceOutbox(), 'q-1', proof);
    await leaveAccount('deleted');
    setDeviceUser('u_a');
    assert.equal(await pendingCount(deviceOutbox()), 0);
  });
});

describe('what the app was holding in memory', () => {
  const inboxOf = (key: string | undefined) => ({
    items: [{ id: `n-${key}`, readAt: null }], unread: 1,
  });

  test('the inbox, profile and SOS empty on leaving and fill again for the next account', async () => {
    await adoptKey('key-a');
    const n = net((s) => {
      if (s.path === '/account') return { userId: `u_${s.key}` };
      if (s.path === '/notifications') return inboxOf(s.key);
      if (s.path === '/profile') return { completedAt: `done-${s.key}` };
      if (s.path === '/sos') return s.key === 'key-a' ? { id: 'sos-a', status: 'resolved' } : null;
      return {};
    });
    let seen: any;
    function Probe() {
      const account = useAccount();
      const { profile, loaded } = useProfile(account.session);
      const inbox = useNotifications(noop, account.session);
      const sos = useSos(noop, account.session);
      seen = { account, profile, loaded, inbox, sos };
      return null;
    }
    const turns = async () => { for (let i = 0; i < 8; i += 1) await settle(); };
    const ui = mount(h(Probe));
    try {
      await turns();
      assert.equal(seen.inbox.items[0].id, 'n-key-a');
      assert.equal(seen.profile.completedAt, 'done-key-a');
      assert.equal(seen.sos.alert.id, 'sos-a');
      assert.equal(deviceUserId(), 'u_key-a');

      seen.account.end();
      await turns();
      assert.deepEqual(seen.inbox.items, []);
      assert.equal(seen.inbox.unread, 0);
      assert.equal(control.push.badge, 0);
      assert.equal(seen.profile.completedAt, null);
      assert.equal(seen.sos.alert, null);
      assert.equal(seen.loaded, true, 'the app must not fall back to its loading screen');

      await adoptKey('key-b');
      await seen.account.renew();
      await turns();
      assert.equal(seen.inbox.items[0].id, 'n-key-b');
      assert.equal(seen.profile.completedAt, 'done-key-b');
      assert.equal(seen.sos.alert, null);
      assert.equal(deviceUserId(), 'u_key-b');
    } finally { ui.unmount(); n.restore(); }
  });

  test('an answer meant for the last account is dropped when it arrives late', async () => {
    await adoptKey('key-a');
    let late: (v: unknown) => void = noop;
    const n = net((s) => {
      if (s.path === '/account') return { userId: 'u_a' };
      if (s.path === '/notifications') return new Promise((r) => { late = r; });
      return null;
    });
    let seen: any;
    function Probe() {
      const account = useAccount();
      const inbox = useNotifications(noop, account.session);
      seen = { account, inbox };
      return null;
    }
    const ui = mount(h(Probe));
    try {
      for (let i = 0; i < 4; i += 1) await settle();
      seen.account.end();
      await settle();
      late(inboxOf('key-a'));
      for (let i = 0; i < 3; i += 1) await settle();
      assert.deepEqual(seen.inbox.items, []);
    } finally { ui.unmount(); n.restore(); }
  });
});

describe('signing in again', () => {
  function PushProbe({ out }: { out: { resume?: (l: 'th') => Promise<unknown> } }) {
    out.resume = useNotifications(noop, null).resumePush;
    return null;
  }
  const resume = async () => {
    await adoptKey('key-b');
    const n = net(() => ({ registered: true }));
    const out: { resume?: (l: 'th') => Promise<unknown> } = {};
    const ui = mount(h(PushProbe, { out }));
    try { await out.resume!('th'); await settle(); } finally { ui.unmount(); n.restore(); }
    return n.sent.filter((s) => s.path === '/notifications/device');
  };

  test('a phone that already allowed push moves its token to the new account', async () => {
    control.push.granted = true;
    const sent = await resume();
    assert.equal(sent.length, 1);
    assert.equal(sent[0]!.key, 'key-b');
    assert.equal(control.push.asked, 0);
  });

  test('a phone that has not is neither asked nor registered', async () => {
    assert.equal((await resume()).length, 0);
    assert.equal(control.push.asked, 0);
  });
});

describe('App.tsx sends both ways out through here', () => {
  /*
    App.tsx cannot be mounted by this harness, and what broke the first time
    was the wiring: a correct function nobody called. So these two lines of
    wiring are read, and everything they lead to is run, above.
  */
  const source = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  const logout = source.slice(source.indexOf('onLogout={'), source.indexOf('onDeleteAccount={'));
  const remove = source.slice(source.indexOf('onDeleteAccount={'), source.indexOf("case 'editProfile'"));

  test('logout checks for a live SOS before it leaves', () => {
    assert.match(source, /const heldBySos = async[\s\S]{0,60}sosHoldsAccount\(await sos\.latest\(\), guest\)\) return false;/);
    assert.match(logout, /await heldBySos\([\s\S]*leaveAccount\(/);
  });
  test('deletion checks before the server is asked, and leaves after', () => {
    assert.match(remove, /await heldBySos\([\s\S]*deleteProfile\([\s\S]*leaveAccount\('deleted'\)/);
  });
});
