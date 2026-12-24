import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';

import { forgetInviteInAddress, inviteCodeFrom, inviteLink } from './party-link.ts';

describe('the address of an invitation', () => {
  test('A CHAT CAN OPEN IT: it is a web address, not the app’s own scheme', () => {
    // It was `chivago://party/join?code=…`. LINE, Instagram and Messenger show
    // that as plain words, and a phone without the app installed has nothing to open it with.
    assert.equal(inviteLink('H4X9TR', 'https://chivargo.com'), 'https://chivargo.com/?party=H4X9TR');
  });

  test('it leads to the site it was made on, and to the live one from an installed app', () => {
    assert.equal(inviteLink('H4X9TR', 'http://localhost:8796'), 'http://localhost:8796/?party=H4X9TR');
    assert.equal(inviteLink('H4X9TR', 'file://'), 'https://chivargo.com/?party=H4X9TR');
    assert.equal(inviteLink('H4X9TR', undefined), 'https://chivargo.com/?party=H4X9TR');
  });

  test('it is read back as the same code', () => {
    assert.equal(inviteCodeFrom(inviteLink('H4X9TR', 'https://chivargo.com')), 'H4X9TR');
    assert.equal(inviteCodeFrom('https://chivargo.com/?area=koh-sichang&party=h4x9tr&fbclid=x#top'), 'H4X9TR');
  });

  test('the links already sent still open in an installed app', () => {
    assert.equal(inviteCodeFrom('chivago://party/join?code=H4X9TR'), 'H4X9TR');
  });

  test('anything else is not an invitation', () => {
    for (const url of [
      null, undefined, '', 'https://chivargo.com/', 'https://chivargo.com/?party=', 'https://chivargo.com/?party=%3Cb%3E',
      'https://chivargo.com/?party=TOOLONGCODE', 'https://chivargo.com/?screen=party',
      // Somebody else's `code`: the one a sign-in hands back.
      'https://chivargo.com/?code=H4X9TR', 'chivago://other?code=H4X9TR',
    ]) assert.equal(inviteCodeFrom(url), null, String(url));
  });
});

describe('once it has been read', () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'window');
  afterEach(() => { if (had) Object.defineProperty(globalThis, 'window', had); else delete (globalThis as { window?: unknown }).window; });

  test('it leaves the address, and what else was there stays', () => {
    const seen: string[] = [];
    Object.defineProperty(globalThis, 'window', { configurable: true, value: {
      location: { pathname: '/', search: '?area=koh-sichang&party=H4X9TR', hash: '#line=ok.abc' },
      history: { replaceState: (_: unknown, __: string, to: string) => { seen.push(to); } },
    } });
    forgetInviteInAddress();
    assert.deepEqual(seen, ['/?area=koh-sichang#line=ok.abc']);
  });

  test('an address without one is not touched', () => {
    const seen: string[] = [];
    Object.defineProperty(globalThis, 'window', { configurable: true, value: {
      location: { pathname: '/', search: '?place=pier', hash: '' },
      history: { replaceState: (_: unknown, __: string, to: string) => { seen.push(to); } },
    } });
    forgetInviteInAddress();
    assert.deepEqual(seen, []);
  });
});
