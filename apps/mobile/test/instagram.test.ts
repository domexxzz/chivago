import { strict as assert } from 'node:assert';
import { afterEach, describe, mock, test } from 'node:test';
import { createElement as h } from 'react';

import { takeInstagramLink } from '../src/api/instagram.ts';
import { LOOK_EVERY_MS } from '../src/clips/use-instagram-story.ts';
import { ShareSheet } from '../src/components/clips/ShareSheet.tsx';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { AccountScreen } from '../src/screens/AccountScreen.tsx';
import { clip } from './clip-fixtures.ts';
import { mountScreen, offline, refuses, server, settle, timedOut } from './interact.ts';

const undo: (() => void)[] = [];
afterEach(() => { while (undo.length > 0) undo.pop()!(); __setLocaleForTests('en'); });

/** A page at this address, everywhere it was sent, and the browser's Back button. */
function lendPage(address: string) {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const went: string[] = [];
  const url = new URL(address, 'https://chivargo.com');
  const location = { pathname: url.pathname, search: url.search, hash: url.hash, href: url.href, origin: url.origin, assign: (to: string) => went.push(to) };
  const history = {
    replaceState: (_s: unknown, _t: string, to: string) => {
      const next = new URL(to, url);
      Object.assign(location, { pathname: next.pathname, search: next.search, hash: next.hash, href: next.href });
    },
  };
  const shown: (() => void)[] = [];
  const page = {
    ...(had?.value as object | undefined), location, history, removeEventListener: () => {},
    addEventListener: (type: string, then: () => void) => { if (type === 'pageshow') shown.push(then); },
  };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: page });
  undo.push(() => { if (had) Object.defineProperty(globalThis, 'window', had); else delete (globalThis as never as Record<string, unknown>).window; });
  return { went, back: () => shown.splice(0).forEach((then) => then()), at: () => `${location.pathname}${location.search}${location.hash}` };
}

describe('the address that opens it', () => {
  test('the team link asks for the panel, once', () => {
    const page = lendPage('/?lang=th&connect=instagram');
    assert.deepEqual(takeInstagramLink(), { outcome: null });
    assert.equal(page.at(), '/?lang=th');
    assert.equal(takeInstagramLink(), null);
  });

  test('coming back says how it went, and a reload does not say it again', () => {
    for (const outcome of ['ok', 'cancelled', 'expired', 'none', 'several', 'failed']) {
      const page = lendPage(`/?connect=instagram#instagram=${outcome}`);
      assert.deepEqual(takeInstagramLink(), { outcome });
      assert.equal(page.at(), '/');
    }
    lendPage('/#instagram=%3Cscript%3E');
    assert.deepEqual(takeInstagramLink(), { outcome: 'failed' });
  });

  test("another sign-in's answer is left for it", () => {
    for (const address of ['/', '/#google=ok.code', '/?connect=line', '/#line=cancelled']) {
      const page = lendPage(address);
      assert.equal(takeInstagramLink(), null);
      assert.equal(page.at(), address);
    }
    const page = lendPage('/?connect=instagram#google=ok.code');
    assert.deepEqual(takeInstagramLink(), { outcome: null });
    assert.equal(page.at(), '/#google=ok.code');
  });
});

const chivargo = { username: 'chivargo' };

describe('the panel in settings', () => {
  const open = async (instagram: unknown, over: Partial<Parameters<typeof AccountScreen>[0]> = {}, more: Record<string, unknown> = {}) => {
    const said: string[] = [];
    const net = server({ 'GET /instagram': instagram, ...more });
    undo.push(net.restore);
    const ui = await mountScreen(h(AccountScreen, { onBack: () => {}, onToast: (m: string) => said.push(m), ...over }));
    await settle();
    return { ui, net, said };
  };

  test('somebody with nothing connected is not shown a way in that would refuse them', async () => {
    for (const answer of [{ available: true, account: null }, { available: false, account: null }, refuses('NOT_FOUND', 'no')]) {
      const { ui } = await open(answer);
      assert.doesNotMatch(ui.text(), /Instagram/);
      ui.unmount();
      undo.pop()!();
    }
  });

  test('the team link opens it, and Connect leaves for the address the server gives', async () => {
    const page = lendPage('/');
    const { ui, net } = await open({ available: true, account: null }, { instagramLink: { outcome: null } }, {
      'POST /instagram/connect': { url: 'https://www.facebook.com/dialog/oauth?client_id=1' },
    });
    assert.match(ui.text(), /set to Business/);
    assert.match(ui.text(), /does not read or keep them/);
    await ui.press('Connect Instagram');
    await settle();
    assert.deepEqual(page.went, ['https://www.facebook.com/dialog/oauth?client_id=1']);
    assert.deepEqual(net.calls.find((c) => c.path === '/instagram/connect')!.body, { next: '/?connect=instagram' });

    await ui.press('Connect Instagram');
    assert.equal(page.went.length, 1, 'pressed twice on the way out');
    page.back();
    await settle();
    await ui.press('Connect Instagram');
    await settle();
    assert.equal(page.went.length, 2, 'Back from Meta left the button stuck');
    ui.unmount();
  });

  test('the link says so when the server has no Instagram set up', async () => {
    const { ui } = await open({ available: false, account: null }, { instagramLink: { outcome: null } });
    assert.match(ui.text(), /not switched on yet/);
    assert.equal(ui.find('Connect Instagram'), undefined);
    ui.unmount();
  });

  test('a round that failed says why beside the button that starts another', async () => {
    const { ui } = await open({ available: true, account: null }, { instagramLink: { outcome: 'several' } });
    assert.match(ui.text(), /choose only the one/);
    assert.ok(ui.find('Connect Instagram'));
    ui.unmount();
  });

  test('connected, it names the account and can let go of it', async () => {
    let account: unknown = chivargo;
    const { ui, net, said } = await open(() => ({ available: true, account }), { instagramLink: { outcome: 'ok' } }, {
      'DELETE /instagram': () => { account = null; return { available: true, account }; },
    });
    assert.match(ui.text(), /@chivargo/);
    await ui.press('Disconnect');
    await settle();
    assert.ok(net.calls.some((c) => c.method === 'DELETE' && c.path === '/instagram'));
    assert.match(said[0]!, /disconnected/);
    assert.doesNotMatch(ui.text(), /@chivargo/);
    ui.unmount();
  });
});

describe('a clip into your own story', () => {
  const PATH = '/community/posts/clip-1/instagram-story';
  const none = { account: chivargo, story: null };
  const at = (state: string, problem: string | null = null, account: unknown = chivargo) => ({ account, story: { state, problem } });
  const open = async (routes: Record<string, unknown>, over: Parameters<typeof clip>[0] = { mine: true }) => {
    const went: string[] = [];
    const net = server(routes);
    undo.push(net.restore);
    const ui = await mountScreen(h(ShareSheet, { clip: clip(over), onShared: () => went.push('counted'), onToast: () => {}, onClose: () => went.push('closed') }));
    await settle();
    return { ui, net, went };
  };

  test('one press, and the panel stays open to say it is up', async () => {
    const { ui, went, net } = await open({ [`GET ${PATH}`]: none, [`POST ${PATH}`]: at('posted') });
    assert.match(ui.text(), /@chivargo/);
    await ui.press('Post to my story');
    await settle();
    assert.match(ui.text(), /It is in your story now/);
    assert.deepEqual(went, ['counted']);
    assert.equal(net.calls.filter((c) => c.method === 'POST').length, 1);
    ui.unmount();
  });

  test('a clip that takes a while is watched until it is up', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    undo.push(() => mock.timers.reset());
    const flush = async () => { for (let i = 0; i < 3; i += 1) { const done = settle(); mock.timers.tick(0); await done; } };
    let now: unknown = none;
    const net = server({ [`GET ${PATH}`]: () => now, [`POST ${PATH}`]: () => { now = at('sending'); return now; } });
    undo.push(net.restore);
    const mounting = mountScreen(h(ShareSheet, { clip: clip({ mine: true }), onShared: () => {}, onToast: () => {}, onClose: () => {} }));
    mock.timers.tick(0);
    const ui = await mounting;
    await flush();
    await ui.press('Post to my story');
    await flush();
    assert.match(ui.text(), /it will still go up/);
    const looked = () => net.calls.filter((c) => c.method === 'GET').length;
    const before = looked();
    mock.timers.tick(LOOK_EVERY_MS);
    await flush();
    assert.equal(looked(), before + 1);
    now = at('posted');
    mock.timers.tick(LOOK_EVERY_MS);
    await flush();
    assert.match(ui.text(), /It is in your story now/);
    mock.timers.tick(LOOK_EVERY_MS * 3);
    await flush();
    assert.equal(looked(), before + 2, 'it went on asking about a story that is up');
    ui.unmount();
  });

  test('a refusal is said in words, with another try where that can help', async () => {
    const { ui, went } = await open({ [`GET ${PATH}`]: none, [`POST ${PATH}`]: at('failed', 'limit') });
    await ui.press('Post to my story');
    await settle();
    assert.match(ui.text(), /posting limit/);
    assert.ok(ui.find('Send it again'));
    assert.deepEqual(went, []);
    ui.unmount();
    undo.pop()!();

    const file = await open({ [`GET ${PATH}`]: at('failed', 'file') });
    assert.match(file.ui.text(), /3 to 60 seconds/);
    assert.equal(file.ui.find('Send it again'), undefined);
    file.ui.unmount();
  });

  test('an answer that never came is asked about, not reported as a failure', async () => {
    let now: unknown = none;
    const { ui, went } = await open({ [`GET ${PATH}`]: () => now, [`POST ${PATH}`]: () => { now = at('posted'); return timedOut(); } });
    await ui.press('Post to my story');
    await settle();
    assert.match(ui.text(), /It is in your story now/);
    assert.deepEqual(went, ['counted']);
    ui.unmount();
  });

  test('with no signal it says so, and can be pressed again', async () => {
    let up = true;
    const { ui } = await open({ [`GET ${PATH}`]: () => (up ? none : offline()), [`POST ${PATH}`]: () => { up = false; return offline(); } });
    await ui.press('Post to my story');
    await settle();
    assert.match(ui.text(), /offline/i);
    assert.ok(ui.find('Send it again'));
    ui.unmount();
  });

  test('a connection that ended is offered again, and not before', async () => {
    const page = lendPage('/');
    const { ui } = await open({
      [`GET ${PATH}`]: at('failed', 'reconnect', null),
      'POST /instagram/connect': { url: 'https://www.facebook.com/dialog/oauth?x=1' },
    });
    assert.match(ui.text(), /connection to Instagram has ended/);
    await ui.press('Connect again');
    await settle();
    assert.equal(page.went.length, 1);
    ui.unmount();
    undo.pop()!();

    // Connected again since: the old reason is not repeated.
    const again = await open({ [`GET ${PATH}`]: at('failed', 'reconnect') });
    assert.ok(again.ui.find('Post to my story'));
    assert.doesNotMatch(again.ui.text(), /has ended/);
    again.ui.unmount();
  });

  test('a connection lost before Instagram said whether it went up is told as that', async () => {
    const { ui } = await open({ [`GET ${PATH}`]: at('failed', 'unsure', null) });
    assert.match(ui.text(), /Look at your story in the Instagram app/);
    assert.ok(ui.find('Connect again'));
    ui.unmount();
  });

  test('a clip taken down on its way is said to be gone, and not asked about for ever', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    undo.push(() => mock.timers.reset());
    const flush = async () => { for (let i = 0; i < 3; i += 1) { const done = settle(); mock.timers.tick(0); await done; } };
    let there = true;
    const net = server({ [`GET ${PATH}`]: () => (there ? at('sending') : refuses('NOT_FOUND', 'This post is no longer available.')) });
    undo.push(net.restore);
    const mounting = mountScreen(h(ShareSheet, { clip: clip({ mine: true }), onShared: () => {}, onToast: () => {}, onClose: () => {} }));
    mock.timers.tick(0);
    const ui = await mounting;
    await flush();
    there = false;
    mock.timers.tick(LOOK_EVERY_MS);
    await flush();
    assert.match(ui.text(), /no longer available/);
    assert.equal(ui.find('Send it again'), undefined);
    const looked = net.calls.length;
    mock.timers.tick(LOOK_EVERY_MS * 3);
    await flush();
    assert.equal(net.calls.length, looked);
    ui.unmount();
  });

  test('nothing of it where nothing is connected', async () => {
    const { ui } = await open({ [`GET ${PATH}`]: { account: null, story: null } });
    assert.doesNotMatch(ui.text(), /Your Instagram story/);
    ui.unmount();
  });

  test("somebody else's clip, and one kept only in this browser, are never asked about", async () => {
    for (const over of [{ mine: false }, { mine: true, media: { kind: 'video' as const, url: 'blob:http://here/1', cover: null } }]) {
      const { ui, net } = await open({}, over);
      assert.ok(!net.calls.some((c) => c.path === PATH));
      ui.unmount();
      undo.pop()!();
    }
  });

  test('in Thai', async () => {
    __setLocaleForTests('th');
    const { ui } = await open({ [`GET ${PATH}`]: none });
    assert.ok(ui.find('ลงสตอรี่เลย'));
    ui.unmount();
  });
});
