import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { openDb } from './db.ts';
import { consumeLineTicket, finishLineAuth, startLineAuth } from './line-auth-service.ts';

const previous = {
  id: process.env.LINE_CHANNEL_ID,
  secret: process.env.LINE_CHANNEL_SECRET,
  callback: process.env.LINE_CALLBACK_URL,
  publicUrl: process.env.CHIVAGO_PUBLIC_URL,
};

before(() => {
  process.env.LINE_CHANNEL_ID = 'test-channel';
  process.env.LINE_CHANNEL_SECRET = 'test-secret';
  process.env.LINE_CALLBACK_URL = 'https://example.test/auth/line/callback';
  process.env.CHIVAGO_PUBLIC_URL = 'https://example.test/';
});

after(() => {
  const restore = (key: string, value: string | undefined) => value === undefined ? delete process.env[key] : process.env[key] = value;
  restore('LINE_CHANNEL_ID', previous.id);
  restore('LINE_CHANNEL_SECRET', previous.secret);
  restore('LINE_CALLBACK_URL', previous.callback);
  restore('CHIVAGO_PUBLIC_URL', previous.publicUrl);
});

describe('LINE Login', () => {
  it('uses PKCE and returns a one-time login ticket with the selected role', async () => {
    const db = openDb(':memory:');
    const authorization = new URL(startLineAuth(db, {
      intent: 'register', accountType: 'operator', businessName: 'Island Guide',
    }));
    assert.equal(authorization.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(authorization.searchParams.get('scope'), 'openid profile');
    const state = authorization.searchParams.get('state')!;
    const stored = db.prepare('SELECT nonce FROM oauth_states').get() as { nonce: string };

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/token')) return Response.json({ id_token: 'signed-id-token' });
      return Response.json({ sub: 'line-user-1', name: 'สมชาย', nonce: stored.nonce });
    };
    try {
      const { redirect } = await finishLineAuth(db, 'auth-code', state);
      const ticket = new URL(redirect).searchParams.get('line_ticket')!;
      const account = consumeLineTicket(db, ticket);
      assert.equal(account.accountType, 'operator');
      assert.equal(account.businessName, 'Island Guide');
      assert.equal(account.name, 'สมชาย');
      assert.throws(() => consumeLineTicket(db, ticket), /expired/i);
    } finally {
      globalThis.fetch = originalFetch;
      db.close();
    }
  });
});
