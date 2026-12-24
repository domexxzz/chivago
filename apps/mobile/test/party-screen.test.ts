import { strict as assert } from 'node:assert';
import { test, describe, afterEach } from 'node:test';
import { createElement as h } from 'react';

import { JOIN_REFUSAL, PARTY_DOES_NOT, summarise } from '@chivago/core';
import { PartyScreen } from '../src/screens/PartyScreen.tsx';
import { mountScreen, scrolledDown, server, refuses, settle } from './interact.ts';
import { __setLocaleForTests } from '../src/i18n/locale.ts';

/**
 * The group screen.
 *
 * What is worth asserting is not that the buttons render — it is that the
 * screen answers "do we all get the points" with no, in both languages, and
 * that it never puts a member's balance in front of their friends.
 */

const noop = () => {};
const props = { onBack: noop, onToast: noop, onFind: noop };

const member = (over: Record<string, unknown> = {}) => ({
  userId: 'u1', displayName: 'Ana', missionsVerified: 0, greenEarned: 0,
  provinces: [] as string[], you: false, ...over,
});

const solo = { party: null, summary: summarise([]), doesNot: PARTY_DOES_NOT };

const together = (members: ReturnType<typeof member>[]) => ({
  party: { id: 'pty_1', name: 'Songkran trip', createdBy: 'u1', createdAt: '2026-09-01T00:00:00.000Z' },
  summary: summarise(members as never),
  doesNot: PARTY_DOES_NOT,
});

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; __setLocaleForTests('en'); });

/** What the browser was asked to share or copy, for one test. */
function browser(able: { share?: boolean; copy?: boolean }) {
  const shared: { text?: string; url?: string }[] = [];
  const copied: string[] = [];
  const undo = (['share', 'clipboard'] as const).map((name) => {
    const had = Object.getOwnPropertyDescriptor(navigator, name);
    return () => { if (had) Object.defineProperty(navigator, name, had); else delete (navigator as never as Record<string, unknown>)[name]; };
  });
  Object.defineProperty(navigator, 'share', { configurable: true, value: able.share ? async (what: object) => { shared.push(what); } : undefined });
  // `Share` looks for the sheet on `window`, which only a browser has.
  const hadWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  undo.push(() => { if (hadWindow) Object.defineProperty(globalThis, 'window', hadWindow); else delete (globalThis as { window?: unknown }).window; });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { ...(hadWindow?.value as object | undefined), navigator } });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: able.copy ? { writeText: async (words: string) => { copied.push(words); } } : undefined });
  return { shared, copied, undo: () => undo.forEach((back) => back()) };
}

describe('travelling on your own', () => {
  test('solo is a real screen, not an empty one', async () => {
    // Everybody starts here. A shrug and a disabled button would make the
    // first thing most travellers see look broken.
    const s = server({ 'GET /party': solo }); restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, props));
    const said = ui.text();

    assert.match(said, /travelling on your own/i);
    assert.match(said, /Start a group/);
    assert.match(said, /Have a code/);
    ui.unmount();
  });

  test('it says what a group does and does not add, before anyone joins one', async () => {
    const s = server({ 'GET /party': solo }); restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, props));
    const said = ui.text();
    assert.match(said, /does not share points/i);
    assert.match(said, /provinces you have reached between you/i);
    ui.unmount();
  });

  test('starting a group shows the code rather than navigating away from it', async () => {
    // The traveller tapped this to get a code to give somebody. Bouncing them
    // to the group view takes away the thing they came for.
    const s = server({
      'GET /party': solo,
      'POST /party': { party: { id: 'pty_1', name: 'Our trip' }, code: 'K7M2QP' },
    });
    restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, props));
    await ui.pressText(/Start a group/);
    assert.match(ui.text(), /K7M2QP/);
    assert.match(ui.text(), /share this code/i);
    ui.unmount();
  });

  test('an unknown refusal uses safe localised copy', async () => {
    const said: string[] = [];
    const s = server({
      'GET /party': solo,
      'POST /party/join': refuses('PARTY_SOMETHING_NEW', 'a raw server sentence'),
    });
    restore = s.restore;

    const ui = await mountScreen(h(PartyScreen, { ...props, onToast: (m: string) => said.push(m) }));
    await ui.type('K7M2QP', 'Group code');
    await ui.pressText(/^Join$/);
    assert.deepEqual(said, ['Something went wrong. Please try again.'], 'the raw server message reached the toast');
    ui.unmount();
  });

  test('a code that does not work says why, in the reader’s language', async () => {
    // "Something went wrong" sends somebody to press the same link again. A new
    // code replaces the old one, so an earlier invitation really does stop working.
    __setLocaleForTests('th');
    for (const [code, why] of [
      ['PARTY_UNKNOWN', JOIN_REFUSAL.unknown], ['PARTY_FULL', JOIN_REFUSAL.full],
      ['PARTY_ALREADY_IN', JOIN_REFUSAL['already-in']], ['PARTY_DISBANDED', JOIN_REFUSAL.disbanded],
      ['PARTY_TOO_MANY_TRIES', { th: 'ใส่รหัสผิดหลายครั้งเกินไป รอ 10 นาที แล้วใช้รหัสล่าสุดจากเพื่อน' }],
    ] as const) {
      const said: string[] = [];
      const s = server({ 'GET /party': solo, 'POST /party/join': refuses(code, 'a raw server sentence') });
      const ui = await mountScreen(h(PartyScreen, { ...props, initialInviteCode: 'K7M2QP', onToast: (m: string) => said.push(m) }));
      await ui.press('เข้าร่วมกลุ่มนั้น');
      assert.deepEqual(said, [why.th], code);
      ui.unmount();
      s.restore();
    }
  });

  test('a code that will never work again is not held for their next visit', async () => {
    for (const [refusal, typed, dropped] of [
      ['PARTY_UNKNOWN', null, 1], ['PARTY_DISBANDED', null, 1],
      // There may be room by then, and a code of their own says nothing about the one they were sent.
      ['PARTY_FULL', null, 0], ['PARTY_UNKNOWN', 'H4X9TR', 0],
      // Nobody looked at the code: it may well be the right one once the wait is over.
      ['PARTY_TOO_MANY_TRIES', null, 0],
    ] as const) {
      let consumed = 0;
      const s = server({ 'GET /party': solo, 'POST /party/join': refuses(refusal, 'a raw server sentence') });
      const ui = await mountScreen(h(PartyScreen, { ...props, initialInviteCode: 'K7M2QP', onInviteCodeConsumed: () => { consumed += 1; } }));
      if (typed) await ui.type(typed, 'Group code');
      await ui.press('Join that group');
      assert.equal(consumed, dropped, `${refusal} ${typed ?? 'as sent'}`);
      assert.match(ui.text(), /A FRIEND INVITED YOU TO A PARTY/, 'the card moved while they were reading why');
      ui.unmount();
      s.restore();
    }
  });

  test('an invite link can prefill the join code without submitting it', async () => {
    let consumed = 0;
    const s = server({ 'GET /party': solo }); restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, {
      ...props,
      initialInviteCode: 'K7M2QP',
      onInviteCodeConsumed: () => { consumed += 1; },
    }));
    const inviteInput = ui.root.findAll((node) =>
      typeof node.props.onChangeText === 'function'
      && (node.props.accessibilityLabel === 'Group code' || node.props['aria-label'] === 'Group code'))[0];
    assert.equal(inviteInput?.props.value, 'K7M2QP');
    assert.equal(consumed, 0, 'they may still have to sign in, and would arrive without the code');
    assert.equal(s.calls.filter((call) => call.path === '/party/join').length, 0);
    ui.unmount();
  });

  test('somebody who was invited is shown the way in first, not how to start their own', async () => {
    const s = server({ 'GET /party': solo }); restore = s.restore;
    const cards = async (more: object) => {
      const ui = await mountScreen(h(PartyScreen, { ...props, ...more }));
      const said = ui.text();
      ui.unmount();
      return said.match(/A FRIEND INVITED YOU TO A PARTY|JOIN WITH A CODE|CREATE PARTY/g);
    };
    assert.deepEqual(await cards({ initialInviteCode: 'H4X9TR' }), ['A FRIEND INVITED YOU TO A PARTY', 'CREATE PARTY']);
    assert.deepEqual(await cards({}), ['CREATE PARTY', 'JOIN WITH A CODE']);
  });

  test('an empty code never reaches the server', async () => {
    const said: string[] = [];
    const s = server({ 'GET /party': solo }); restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, { ...props, onToast: (m: string) => said.push(m) }));
    await ui.pressText(/^Join$/);
    assert.deepEqual(said, []);
    ui.unmount();
  });
});

describe('travelling together', () => {
  test('provinces between you leads, because it is the only figure a group changes', async () => {
    // Two people who went to different provinces have covered two. Leading
    // with a points total would suggest a shared pot, which is the one thing
    // a group does not have.
    const s = server({
      'GET /party': together([
        member({ userId: 'a', displayName: 'Ana', provinces: ['TH-84'], missionsVerified: 3, greenEarned: 610, you: true }),
        member({ userId: 'b', displayName: 'Bo', provinces: ['TH-20'], missionsVerified: 1, greenEarned: 150 }),
      ]),
    });
    restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, props));
    const said = ui.text();

    assert.match(said, /Provinces between you/);
    assert.match(said, /\b2\b/);
    assert.match(said, /The two of you/i, 'a party of two is not labelled a duo');
    ui.unmount();
  });

  test('a member’s balance is never on screen', async () => {
    // Joining a trip is not consent to show your friends your wallet. What is
    // shown is what they EARNED, which is already public on the host standing.
    const s = server({
      'GET /party': together([
        member({ userId: 'a', displayName: 'Ana', missionsVerified: 3, greenEarned: 610, you: true }),
      ]),
    });
    restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, props));
    const said = ui.text();

    // Scoped to the member list. The word "balance" DOES appear on this
    // screen — in the panel promising not to show one — and asserting against
    // the whole page would have failed on the disclosure doing its job.
    const rows = said.slice(said.indexOf('Who is here'), said.indexOf('WHAT A GROUP'));
    assert.match(rows, /verified/i);
    assert.doesNotMatch(rows, /balance/i, 'a balance reached the member rows');
    assert.doesNotMatch(rows, /610/, 'a green total was shown against a member');

    // And the promise itself is still on the page.
    assert.match(said, /Show anybody your balance/);
    ui.unmount();
  });

  test('what a group does not do is on the screen, in whichever language the app speaks', async () => {
    const s = server({ 'GET /party': together([member({ you: true })]) }); restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, props));
    assert.match(ui.text(), /Share points/i);
    ui.unmount();

    __setLocaleForTests('th');
    const thai = await mountScreen(h(PartyScreen, props));
    assert.match(thai.text(), /ไม่แชร์แต้ม/);
    thai.unmount();
    __setLocaleForTests('en');
  });

  test('an owner is told to transfer before leaving', async () => {
    const s = server({
      'GET /party': together([
        member({ userId: 'u1', you: true }),
        member({ userId: 'u2', displayName: 'Bo' }),
      ]),
    }); restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, props));
    assert.match(ui.text(), /Transfer ownership/);
    assert.match(ui.text(), /MAKE OWNER/);
    ui.unmount();
  });

  test('a regular member can leave and keeps their own rewards', async () => {
    const s = server({
      'GET /party': together([
        member({ userId: 'u1', displayName: 'Owner' }),
        member({ userId: 'u2', displayName: 'Ana', you: true }),
      ]),
    }); restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, props));
    assert.match(ui.text(), /They always were yours/);
    ui.unmount();
  });

  test('the member who is you is marked', async () => {
    const s = server({
      'GET /party': together([
        member({ userId: 'a', displayName: 'Ana', you: true }),
        member({ userId: 'b', displayName: 'Bo' }),
      ]),
    });
    restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, props));
    assert.match(ui.text(), /YOU/);
    ui.unmount();
  });
});

describe('the door out, and the people who came through it', () => {
  test('somebody travelling alone is offered a way to find a party', async () => {
    // Solo is exactly who needs this. Before it existed the only way in was
    // to already know a person who would read you a six-character code.
    const s = server({ 'GET /party': solo }); restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, props));
    assert.match(ui.text(), /Find a party/);
    assert.match(ui.text(), /never at a person|Nobody sees where you are/i);
    ui.unmount();
  });

  test('with nobody asking, no empty panel is drawn', async () => {
    // "0 requests" sitting on the screen is a permanent note that nobody
    // wants to travel with you, which is not a thing to tell somebody on
    // holiday. Absent is the right state.
    const s = server({
      'GET /party': together([member({ you: true })]),
      'GET /invites/requests': { waiting: [] },
    });
    restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, props));
    assert.ok(!/ASKED TO COME ALONG/.test(ui.text()));
    ui.unmount();
  });

  test('an asker is shown by chosen name and verified count, and nothing else', async () => {
    const s = server({
      'GET /party': together([member({ you: true })]),
      'GET /invites/requests': {
        waiting: [{
          inviteId: 'inv_1', userId: 'u9', displayName: 'Koi',
          missionsVerified: 3, askedAt: '2026-09-14T10:00:00.000Z',
        }],
      },
    });
    restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, props));
    const said = ui.text();

    assert.match(said, /ASKED TO COME ALONG/);
    assert.match(said, /Koi/);
    assert.match(said, /3 VERIFIED/);
    // The party is deciding whether to spend a day with somebody, not
    // auditing them, and the asker never agreed to be audited.
    assert.ok(!/u9/.test(said), 'the internal id was shown');
    // "balance" appears once on this screen and only once: in the promise
    // that nobody's is shown. Anything else would be the leak itself.
    assert.match(said, /does not[\s\S]*balance|balance[^.]*not shown|Show anybody your balance/i);
    assert.equal(said.match(/balance/gi)?.length, 1, 'balance was said more than once');
    ui.unmount();
  });

  test('yes and no are both offered, and neither is the only button', async () => {
    const s = server({
      'GET /party': together([member({ you: true })]),
      'GET /invites/requests': {
        waiting: [{
          inviteId: 'inv_1', userId: 'u9', displayName: 'Koi',
          missionsVerified: 0, askedAt: '2026-09-14T10:00:00.000Z',
        }],
      },
      'POST /invites/inv_1/decide': { outcome: 'declined' },
    });
    restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, props));
    assert.match(ui.text(), /Yes/);
    assert.match(ui.text(), /No/);

    await ui.pressText(/^No$/);
    const decided = s.calls.find((c) => c.path.includes('/decide'));
    assert.equal(decided?.body?.accept, false);
    assert.equal(decided?.body?.userId, 'u9');
    ui.unmount();
  });

  test('somebody new is named plainly, not warned about', async () => {
    // Starting out is not a fault. The party decides, not the colour.
    const s = server({
      'GET /party': together([member({ you: true })]),
      'GET /invites/requests': {
        waiting: [{
          inviteId: 'inv_1', userId: 'u9', displayName: 'Tum',
          missionsVerified: 0, askedAt: '2026-09-14T10:00:00.000Z',
        }],
      },
    });
    restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, props));
    assert.match(ui.text(), /NOTHING VERIFIED YET/);
    ui.unmount();
  });
});

describe('handing somebody an invitation', () => {
  const mine = () => server({
    'GET /party': together([member({ userId: 'u1', you: true })]),
    'POST /party/code': { code: 'K7M2QP' },
  });
  const LINK = 'https://chivargo.com/?party=K7M2QP';

  test('THE QR AND THE COPIED LINK ARE A WEB ADDRESS, AND THE SAME ONE', async () => {
    const said: string[] = [];
    const s = mine(); const nav = browser({ copy: true });
    restore = () => { s.restore(); nav.undo(); };
    const ui = await mountScreen(h(PartyScreen, { ...props, onToast: (m: string) => said.push(m) }));
    await ui.pressText(/Show QR and invite link/);
    assert.equal(ui.root.findAll((node) => (node.type as unknown) === 'QRCode')[0]?.props.value, LINK);
    // A computer has no share sheet, and the button used to do nothing there at all.
    await ui.pressText(/SHARE INVITE LINK/);
    await settle();
    assert.equal(nav.copied.length, 1);
    assert.ok(nav.copied[0]!.endsWith(LINK), nav.copied[0]);
    assert.deepEqual(said, ['Link copied.']);
    ui.unmount();
  });

  test('a phone gets its own share sheet, and is not told a link was copied', async () => {
    const said: string[] = [];
    const s = mine(); const nav = browser({ share: true, copy: true });
    restore = () => { s.restore(); nav.undo(); };
    const ui = await mountScreen(h(PartyScreen, { ...props, onToast: (m: string) => said.push(m) }));
    await ui.pressText(/Show QR and invite link/);
    await ui.pressText(/SHARE INVITE LINK/);
    await settle();
    assert.equal(nav.shared.length, 1);
    assert.equal(nav.shared[0]!.url, LINK);
    assert.match(nav.shared[0]!.text ?? '', /K7M2QP/);
    // A browser's sheet answers with nothing at all, which was read as having failed.
    assert.deepEqual(nav.copied, []);
    assert.deepEqual(said, []);
    ui.unmount();
  });

  test('where nothing can be shared or copied it says so', async () => {
    const said: string[] = [];
    const s = mine(); const nav = browser({});
    restore = () => { s.restore(); nav.undo(); };
    const ui = await mountScreen(h(PartyScreen, { ...props, onToast: (m: string) => said.push(m) }));
    await ui.pressText(/Show QR and invite link/);
    await ui.pressText(/SHARE INVITE LINK/);
    await settle();
    assert.deepEqual(said, ['The link could not be copied.']);
    ui.unmount();
  });

  test('it says before the press that the link sent earlier stops working', async () => {
    const s = mine(); restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, props));
    assert.match(ui.text(), /makes a new code\. A link you sent before stops working/);
    assert.equal(s.calls.filter((call) => call.path === '/party/code').length, 0);
    ui.unmount();
  });
});

describe('opening an invitation while already in a party', () => {
  test('it says why nothing happened, and which code is waiting, on this visit only', async () => {
    let consumed = 0;
    const s = server({ 'GET /party': together([member({ userId: 'u1', you: true })]) }); restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, { ...props, initialInviteCode: 'H4X9TR', onInviteCodeConsumed: () => { consumed += 1; } }));
    assert.match(ui.text(), /You are already in “Songkran trip”/);
    assert.match(ui.text(), /H4X9TR/);
    // The code is on this page only, so the way back to it has to be said too.
    assert.match(ui.text(), /or tap the link again/);
    assert.equal(consumed, 1);
    ui.unmount();
  });

  test('leaving the old party shows the code that waited, not the far end of the page', async () => {
    let inside = true;
    const s = server({
      'GET /party': () => (inside ? together([member({ userId: 'u2', you: true })]) : solo),
      'POST /party/leave': () => { inside = false; return { left: 1 }; },
    });
    restore = s.restore;
    const page = scrolledDown();
    const ui = await mountScreen(h(PartyScreen, { ...props, initialInviteCode: 'H4X9TR' }), page.options);
    assert.equal(page.atTop(), false);
    await ui.pressText(/^Leave this group$/);
    await settle();
    assert.match(ui.text(), /A FRIEND INVITED YOU TO A PARTY/);
    assert.equal(page.atTop(), true);
    ui.unmount();
  });

  test('and says nothing once that code is the party they are in', async () => {
    let inside = false;
    let consumed = 0;
    const s = server({
      'GET /party': () => (inside ? together([member({ userId: 'u1', you: true })]) : solo),
      'POST /party/join': () => { inside = true; return { party: { id: 'pty_1', name: 'Songkran trip' } }; },
    });
    restore = s.restore;
    const ui = await mountScreen(h(PartyScreen, { ...props, initialInviteCode: 'H4X9TR', onInviteCodeConsumed: () => { consumed += 1; } }));
    await ui.pressText(/^Join$/);
    await settle();
    assert.match(ui.text(), /Songkran trip/);
    assert.doesNotMatch(ui.text(), /already in/);
    assert.equal(consumed, 1);
    ui.unmount();
  });
});
