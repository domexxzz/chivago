import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { readFileSync } from 'node:fs';
import React from 'react';

import { mount, offline, server, settle } from './interact.ts';
import { __setCachedKeyForTests, __setStoreForTests, __setTurnedAwayForTests, adoptKey, deviceKey, ensureAccount, isTurnedAway, loadDeviceKey, registrationRefused } from '../src/api/account.ts';
import { api, deviceUserId, forgetDeviceUser, __resetDeviceRevival } from '../src/api/client.ts';
import { TurnedAwayBand } from '../src/components/TurnedAwayBand.tsx';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { useAccount } from '../src/state/store.tsx';

/**
 * A phone the server has no room for.
 *
 * The server opens so many new accounts an hour for one connection, and a hall
 * on one wifi is one connection. The phone after the last one has done nothing
 * wrong, and used to be told to sign in. It is told what happened and what to
 * do about it, and the way back in is on the same line.
 */
const h = React.createElement;
const FULL = { __refuses: { code: 'TOO_MANY_REGISTRATIONS', error: 'Too many new accounts from this connection.' } };
const ROOM = { userId: 'u_new', deviceKey: 'chvg_dev_new' };

beforeEach(() => {
  let kept: string | null = null;
  __setStoreForTests({ get: async () => kept, set: async (k) => { kept = k; }, remove: async () => { kept = null; } });
  __setCachedKeyForTests(null);
  __setTurnedAwayForTests(false);
  __resetDeviceRevival();
  forgetDeviceUser();
});
afterEach(() => { __setCachedKeyForTests(null); __setTurnedAwayForTests(false); forgetDeviceUser(); __setLocaleForTests('en'); });

describe('the account of a phone that was turned away', () => {
  /** Runs `useAccount` against a server whose door each test opens and shuts. */
  async function atTheDoor(door: () => unknown) {
    const net = server({ 'POST /devices': door, 'GET /account': { userId: 'u_new' } });
    const seen: { account?: ReturnType<typeof useAccount> } = {};
    function Probe() { seen.account = useAccount(); return null; }
    const ui = mount(h(Probe));
    for (let i = 0; i < 8; i += 1) await settle();
    const again = async () => {
      const entered = await seen.account!.renew();
      for (let i = 0; i < 8; i += 1) await settle();
      return entered;
    };
    return { account: () => seen.account!, again, close: () => { ui.unmount(); net.restore(); } };
  }

  test('says so, and opens the app all the same', async () => {
    const phone = await atTheDoor(() => FULL);
    try {
      assert.equal(phone.account().turnedAway, true);
      assert.equal(phone.account().ready, true);
    } finally { phone.close(); }
  });

  test('having no signal is not being turned away, and neither is getting in', async () => {
    for (const door of [offline(), ROOM]) {
      __setCachedKeyForTests(null);
      const phone = await atTheDoor(() => door);
      try { assert.equal(phone.account().turnedAway, false); } finally { phone.close(); }
    }
  });

  test('gets in on the next try, as a person of its own', async () => {
    let answer: unknown = FULL;
    const phone = await atTheDoor(() => answer);
    try {
      assert.equal(await phone.again(), false);
      assert.equal(phone.account().turnedAway, true, 'still no room');
      answer = ROOM;
      assert.equal(await phone.again(), true);
      assert.equal(phone.account().turnedAway, false);
      assert.equal(deviceKey(), 'chvg_dev_new');
      assert.equal(deviceUserId(), 'u_new');
    } finally { phone.close(); }
  });

  test('losing the signal on the way does not take the way back in with it', async () => {
    let answer: unknown = FULL;
    const phone = await atTheDoor(() => answer);
    try {
      answer = offline();
      await phone.again();
      assert.equal(phone.account().turnedAway, true);
    } finally { phone.close(); }
  });
});

describe('the other ways a phone gets and loses its account', () => {
  test('signing in is a way in, and takes the band down at once', async () => {
    const net = server({ 'POST /devices': FULL, 'GET /wallet': {} });
    try {
      __setTurnedAwayForTests(true);
      await adoptKey('chvg_dev_member');
      assert.equal(isTurnedAway(), false);
    } finally { net.restore(); }
  });

  test('a refusal that comes after somebody signed in is not about them', async () => {
    const late = {
      register: async () => {
        await adoptKey('chvg_dev_member');
        return { ok: false as const, error: 'full', code: 'TOO_MANY_REGISTRATIONS' };
      },
    };
    assert.deepEqual(await ensureAccount(late), { key: 'chvg_dev_member', registered: false });
    assert.equal(isTurnedAway(), false);
  });

  test('nor is one that comes after they signed in while a forgotten key was being replaced', async () => {
    await adoptKey('chvg_dev_member');
    registrationRefused('TOO_MANY_REGISTRATIONS');
    assert.equal(isTurnedAway(), false);
  });

  test('a key another tab of the same browser was given is a way in too', async () => {
    __setStoreForTests({ get: async () => 'chvg_dev_other_tab', set: async () => {}, remove: async () => {} });
    __setTurnedAwayForTests(true);
    assert.equal(await loadDeviceKey(), 'chvg_dev_other_tab');
    assert.equal(isTurnedAway(), false);
  });

  test('a phone whose key the server has forgotten is told too, when there is no room for a new one', async () => {
    await adoptKey('chvg_dev_forgotten');
    const net = server({ 'POST /devices': FULL, 'GET /wallet': { __refuses: { code: 'UNAUTHENTICATED', error: 'no' } } });
    try {
      await api.wallet();
      assert.equal(isTurnedAway(), true);
    } finally { net.restore(); }
  });

  test('a key the phone could not save is still its key, and no second account is asked for', async () => {
    __setStoreForTests({ get: async () => null, set: async () => { throw new Error('full'); }, remove: async () => {} });
    await adoptKey('chvg_dev_member');
    const net = server({ 'POST /devices': FULL, 'GET /account': { userId: 'u_member' } });
    const seen: { account?: ReturnType<typeof useAccount> } = {};
    function Probe() { seen.account = useAccount(); return null; }
    const ui = mount(h(Probe));
    try {
      for (let i = 0; i < 8; i += 1) await settle();
      assert.equal(seen.account!.turnedAway, false);
      assert.equal(net.calls.filter((c) => c.path === '/devices').length, 0);
    } finally { ui.unmount(); net.restore(); }
  });
});

describe('the band it is told on', () => {
  test('names the connection and the way round it, in all three languages', () => {
    for (const [locale, connection, wayRound] of [
      ['en', /connection/i, /mobile data/i], ['th', /เน็ตนี้/, /เน็ตมือถือ/], ['zh', /网络/, /移动数据/],
    ] as const) {
      __setLocaleForTests(locale);
      const ui = mount(h(TurnedAwayBand, { onRetry: async () => false, onLetIn: () => {} }));
      assert.match(ui.text(), connection, locale);
      assert.match(ui.text(), wayRound, locale);
      assert.doesNotMatch(ui.text(), /Sign in|เข้าสู่ระบบ|登录/, locale);
      ui.unmount();
    }
  });

  test('asks once however often it is pressed, and can be pressed again after', async () => {
    let asked = 0;
    let letIn = 0;
    let finish: (entered: boolean) => void = () => {};
    const ui = mount(h(TurnedAwayBand, {
      onRetry: () => { asked += 1; return new Promise<boolean>((done) => { finish = done; }); },
      onLetIn: () => { letIn += 1; },
    }));
    try {
      await ui.press('Try again');
      await ui.press(/Try/);
      assert.equal(asked, 1, 'a second press must not ask for a second account');
      finish(false);
      await settle();
      assert.equal(letIn, 0);
      await ui.press('Try again');
      assert.equal(asked, 2);
      finish(true);
      await settle();
      assert.equal(letIn, 1);
    } finally { ui.unmount(); }
  });

  /*
    The page is loaded again only for a phone let in by this button, and only
    where there is nothing to lose. Tied to the band itself, it emptied the
    sign-in form of somebody typing in it as the band came and went.
  */
  test('is on every screen, and loads again only the three pages a new phone is refused', () => {
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    assert.match(app, /account\.turnedAway \? <TurnedAwayBand onRetry=\{account\.renew\} onLetIn=\{\(\) => setTimesLetIn/);
    assert.match(app, /<ErrorBoundary key=\{REFUSED_WITHOUT_ACCOUNT\.has\(nav\.screen\) \? `\$\{nav\.screen\} \$\{timesLetIn\}` : nav\.screen\}/);
    assert.match(app, /REFUSED_WITHOUT_ACCOUNT: ReadonlySet<ScreenKey> = new Set\(\['home', 'map', 'quests'\]\)/);
  });
});
