/**
 * One sign-in: an operator already signed in to the app reaches their own
 * console desk without a second set of credentials.
 *
 * The thing worth testing here is not that it works - it is WHAT IT REFUSES.
 * `stay-desk-service.ts` gives an app operator a credential-less host on
 * purpose, so that self-registration cannot mint staff. This path hands out a
 * session without ever seeing an API key, so if it were careless it would be
 * exactly the back door that comment was written to prevent.
 */
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA, SCHEMA_2, type DB } from './db.ts';
import { migrate } from './migrations.ts';
import { consoleSessionCookie, sessionForProvenHost, resolveSession, SESSION_COOKIE } from './host-auth.ts';

let db: DB;

before(() => {
  db = new DatabaseSync(':memory:') as unknown as DB;
  db.exec(SCHEMA);
  db.exec(SCHEMA_2);
  migrate(db);
  const now = new Date().toISOString();
  const host = (id: string, name: string, role: string, type: string): void => {
    db.prepare('INSERT INTO hosts (id, name, type, role, created_at) VALUES (?,?,?,?,?)')
      .run(id, name, type, role, now);
  };
  // The shape `stayHostFor` creates: an operator's own host, no console
  // username, no key.
  host('h_app_owner', 'ตาต้า โฮเทล', 'host', 'operator');
  host('h_staff', 'ChivarGo team', 'moderator', 'team');
  host('h_admin', 'Admin', 'admin', 'team');
});

describe('who may be handed a session without a key', () => {
  test("AN OPERATOR'S OWN HOST IS HANDED ONE", () => {
    const session = sessionForProvenHost(db, 'h_app_owner', 'ตาต้า');
    assert.ok(session, 'an operator who is signed in should reach their own desk');
    assert.equal(session.hostId, 'h_app_owner');
    assert.equal(session.role, 'host');
    assert.equal(session.hostType, 'operator');
    assert.equal(session.reviewer, 'ตาต้า');
  });

  test('A MODERATOR IS REFUSED, BECAUSE NO KEY WAS SHOWN', () => {
    /*
      This is the line the whole feature turns on. A moderator can take other
      people's reviews down; that power is supposed to cost an access key, and
      this path never asked for one. Somebody who is both staff and an operator
      signs in with their key, exactly as they do today.
    */
    assert.equal(sessionForProvenHost(db, 'h_staff', 'Nok'), null);
  });

  test('AN ADMIN IS REFUSED FOR THE SAME REASON', () => {
    assert.equal(sessionForProvenHost(db, 'h_admin', 'Admin'), null);
  });

  test('a host that does not exist is not invented', () => {
    assert.equal(sessionForProvenHost(db, 'h_nobody', null), null);
  });

  test('no session row is written for a refusal', () => {
    const before_ = (db.prepare('SELECT COUNT(*) n FROM host_sessions').get() as { n: number }).n;
    sessionForProvenHost(db, 'h_staff', 'Nok');
    sessionForProvenHost(db, 'h_admin', 'Admin');
    sessionForProvenHost(db, 'h_nobody', null);
    const after = (db.prepare('SELECT COUNT(*) n FROM host_sessions').get() as { n: number }).n;
    assert.equal(after, before_, 'a refused sign-in must leave nothing behind');
  });
});

describe('the session it does hand out', () => {
  test('IS A REAL ONE THE CONSOLE WILL ACCEPT', () => {
    const session = sessionForProvenHost(db, 'h_app_owner', 'ตาต้า');
    assert.ok(session);
    const resolved = resolveSession(db, session.token);
    assert.ok(resolved, 'the console must recognise the token it was given');
    assert.equal(resolved.hostId, 'h_app_owner');
    assert.equal(resolved.role, 'host');
  });

  test('expires, like one that was bought with a key', () => {
    const session = sessionForProvenHost(db, 'h_app_owner', null);
    assert.ok(session);
    assert.ok(new Date(session.expiresAt).getTime() > Date.now(), 'should not arrive expired');

    // A day later it is gone, and resolving it cleans it up.
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    assert.equal(resolveSession(db, session.token, tomorrow), null);
  });

  test('each one is its own token', () => {
    const a = sessionForProvenHost(db, 'h_app_owner', null);
    const b = sessionForProvenHost(db, 'h_app_owner', null);
    assert.ok(a && b);
    assert.notEqual(a.token, b.token, 'two sign-ins must not share a token');
    assert.ok(a.token.length >= 40, 'a guessable token is not a credential');
  });

  test('the cookie name is the one the console already reads', () => {
    // Said out loud because a drift here would be a silent sign-in that never
    // signs anybody in: `consoleSessionCookie` writes this name for the handoff.
    assert.equal(SESSION_COOKIE, 'chivago_host');
  });
});

describe('the cookie that carries it', () => {
  const session = { token: 'tok', expiresAt: '2026-12-22T12:00:00.000Z' };
  const now = new Date('2026-12-22T11:00:00.000Z');

  test('IS SECURE WHERE THE KEY SIGN-IN IS SECURE', () => {
    /*
      The handoff used to write this header by hand and left `Secure` off,
      while the console's own key sign-in adds it whenever
      CHIVAGO_SECURE_COOKIES is set - which it is in production. A session
      handed over by the app is held to the same rule.
    */
    const parts = consoleSessionCookie(session, now, true).split('; ');
    assert.ok(parts.includes('Secure'));
    for (const a of ['chivago_host=tok', 'Path=/console', 'HttpOnly', 'SameSite=Strict']) {
      assert.ok(parts.includes(a), a);
    }
  });

  test('is not Secure on a plain-HTTP development server', () => {
    assert.ok(!consoleSessionCookie(session, now, false).split('; ').includes('Secure'));
  });

  test('reads the same switch the console reads', () => {
    const before = process.env.CHIVAGO_SECURE_COOKIES;
    try {
      process.env.CHIVAGO_SECURE_COOKIES = '1';
      assert.ok(consoleSessionCookie(session, now).includes('Secure'));
      delete process.env.CHIVAGO_SECURE_COOKIES;
      assert.ok(!consoleSessionCookie(session, now).includes('Secure'));
    } finally {
      if (before === undefined) delete process.env.CHIVAGO_SECURE_COOKIES;
      else process.env.CHIVAGO_SECURE_COOKIES = before;
    }
  });

  test('counts down to the session\'s own expiry, never below nothing', () => {
    assert.ok(consoleSessionCookie(session, now, false).includes('Max-Age=3600'));
    const later = new Date('2026-12-23T00:00:00.000Z');
    assert.ok(consoleSessionCookie(session, later, false).includes('Max-Age=0'));
  });
});
