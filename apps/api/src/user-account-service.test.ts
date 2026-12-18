import { strict as assert } from 'node:assert';
import { beforeEach, describe, it } from 'node:test';
import { openTestDb, type DB } from './db-node.ts';
import { resolveDevice } from './account-service.ts';
import {
  hashPassword,
  loginUser,
  registerUser,
  UserAuthError,
  verifyPassword,
} from './user-account-service.ts';

describe('user account authentication service', () => {
  let db: DB;

  beforeEach(() => {
    db = openTestDb();
  });

  /*
    AN OPERATOR SIGNS UP WITH A PHONE AND NO EMAIL.

    A shopkeeper on the pier has a number on their sign and no address they
    read. Demanding one gets a dead address typed in to get past the form,
    which is worse than none, because a booking would later be sent to it.
  */
  const shopkeeper = (over: Record<string, unknown> = {}) => registerUser(db, {
    fullName: 'สมชาย ใจดี',
    email: '',
    phone: '081-234-5678',
    password: 'reef-and-pier',
    accountType: 'operator',
    businessName: 'บ้านสวนสีชัง รีสอร์ท',
    businessType: 'accommodation',
    ...over,
  });

  it('REGISTERS AN OPERATOR WHO GAVE NO EMAIL, AND LETS THEM BACK IN BY PHONE', () => {
    const res = shopkeeper();
    assert.equal(res.accountType, 'operator');
    assert.equal(res.email, '', 'no address was given, so none is reported');
    assert.equal(res.businessName, 'บ้านสวนสีชัง รีสอร์ท');

    /* The number they already gave is the way back in. */
    const back = loginUser(db, { identifier: '0812345678', password: 'reef-and-pier' });
    assert.equal(back.userId, res.userId);
    assert.equal(back.email, '', 'a NULL column must not surface as null');
  });

  it('stores an absent email as NULL, so two of them do not collide', () => {
    /*
      The column is UNIQUE. Stored as '' the second emailless operator would
      be told the address was already taken - an address they never gave.
    */
    shopkeeper();
    const second = shopkeeper({ phone: '089-876-5432', businessName: 'สีชัง สปีดโบ๊ท ทัวร์', businessType: 'tour' });
    assert.equal(second.email, '');
    assert.notEqual(second.userId, '');
  });

  it('still refuses a traveller with no email', () => {
    assert.throws(
      () => registerUser(db, { fullName: 'A Visitor', email: '', phone: '0812345678', password: 'password123' }),
      (err: unknown) => err instanceof UserAuthError && err.code === 'EMAIL_INVALID',
    );
  });

  it('still refuses an operator who typed a broken address', () => {
    /* Optional is not the same as unchecked: a typo is still a typo. */
    assert.throws(
      () => shopkeeper({ email: 'somchai-at-example' }),
      (err: unknown) => err instanceof UserAuthError && err.code === 'EMAIL_INVALID',
    );
  });

  it('hashes and verifies passwords securely using scrypt', () => {
    const pwd = 'mySecurePassword123!';
    const hash = hashPassword(pwd);

    assert.ok(hash.startsWith('scrypt$'));
    assert.equal(verifyPassword(pwd, hash), true);
    assert.equal(verifyPassword('wrongPassword', hash), false);
    assert.equal(verifyPassword(pwd, null), false);
    assert.equal(verifyPassword(pwd, 'invalid$hash'), false);
  });

  it('registers a new user in the database, provisions wallet, and returns deviceKey', () => {
    const res = registerUser(db, {
      fullName: 'สมชาย เดินทาง',
      email: 'Somchai@Example.COM',
      phone: '081-234-5678',
      password: 'password123',
    });

    assert.ok(res.userId.startsWith('u_'));
    assert.ok(res.deviceKey.startsWith('chvg_dev_'));
    assert.equal(res.name, 'สมชาย เดินทาง');
    assert.equal(res.email, 'somchai@example.com');
    assert.equal(res.phone, '0812345678');

    // Verify user can be resolved with deviceKey
    const resolvedUser = resolveDevice(db, res.deviceKey);
    assert.equal(resolvedUser, res.userId);

    // Verify wallet was provisioned
    const wallet = db.prepare('SELECT user_id, trip_points FROM wallets WHERE user_id = ?').get(res.userId) as { user_id: string; trip_points: number };
    assert.ok(wallet);
    assert.equal(wallet.user_id, res.userId);
    assert.equal(res.accountType, 'traveller');
    assert.equal(res.businessName, null);
  });

  it('registers a business operator with accountType and businessName', () => {
    const res = registerUser(db, {
      fullName: '',
      email: 'somkid@resort.com',
      phone: '082-999-8877',
      password: 'operatorPassword123',
      accountType: 'operator',
      businessName: 'สีชัง ซันเซ็ท วิลล่า',
      businessType: 'accommodation',
    });

    assert.equal(res.accountType, 'operator');
    assert.equal(res.businessName, 'สีชัง ซันเซ็ท วิลล่า');
    assert.equal(res.businessType, 'accommodation');
    assert.equal(res.name, 'สีชัง ซันเซ็ท วิลล่า');

    // Verify row in database
    const row = db.prepare('SELECT account_type, business_name, business_type FROM user_accounts WHERE id = ?').get(res.userId) as { account_type: string; business_name: string; business_type: string };
    assert.equal(row.account_type, 'operator');
    assert.equal(row.business_name, 'สีชัง ซันเซ็ท วิลล่า');
    assert.equal(row.business_type, 'accommodation');

    // Verify login returns operator data
    const login = loginUser(db, {
      identifier: 'somkid@resort.com',
      password: 'operatorPassword123',
    });
    assert.equal(login.accountType, 'operator');
    assert.equal(login.businessName, 'สีชัง ซันเซ็ท วิลล่า');
    assert.equal(login.businessType, 'accommodation');
  });

  it('refuses registration when email or phone is already taken', () => {
    registerUser(db, {
      fullName: 'คนแรก',
      email: 'test@example.com',
      phone: '0891112233',
      password: 'password123',
    });

    // Duplicate email
    assert.throws(
      () =>
        registerUser(db, {
          fullName: 'คนที่สอง',
          email: 'TEST@EXAMPLE.COM',
          phone: '0894445566',
          password: 'password123',
        }),
      (err: UserAuthError) => {
        assert.equal(err.code, 'EMAIL_EXISTS');
        assert.equal(err.status, 409);
        return true;
      },
    );

    // Duplicate phone
    assert.throws(
      () =>
        registerUser(db, {
          fullName: 'คนที่สาม',
          email: 'other@example.com',
          phone: '089-111-2233',
          password: 'password123',
        }),
      (err: UserAuthError) => {
        assert.equal(err.code, 'PHONE_EXISTS');
        assert.equal(err.status, 409);
        return true;
      },
    );
  });

  it('authenticates existing user using email or phone', () => {
    registerUser(db, {
      fullName: 'กานดา สดใส',
      email: 'kanda@chivargo.com',
      phone: '0867778899',
      password: 'secretPassword999',
    });

    // Login with email
    const loginEmailRes = loginUser(db, {
      identifier: 'KANDA@CHIVARGO.COM',
      password: 'secretPassword999',
    });
    assert.equal(loginEmailRes.name, 'กานดา สดใส');
    assert.ok(loginEmailRes.deviceKey.startsWith('chvg_dev_'));
    assert.equal(resolveDevice(db, loginEmailRes.deviceKey), loginEmailRes.userId);

    // Login with phone (with formatting)
    const loginPhoneRes = loginUser(db, {
      identifier: '086-777-8899',
      password: 'secretPassword999',
    });
    assert.equal(loginPhoneRes.userId, loginEmailRes.userId);
    assert.ok(loginPhoneRes.deviceKey.startsWith('chvg_dev_'));
  });

  it('refuses login with invalid identifier or wrong password', () => {
    registerUser(db, {
      fullName: 'ประเสริฐ',
      email: 'prasert@example.com',
      phone: '0855554444',
      password: 'correctPassword',
    });

    // Wrong password
    assert.throws(
      () =>
        loginUser(db, {
          identifier: 'prasert@example.com',
          password: 'incorrectPassword',
        }),
      (err: UserAuthError) => {
        assert.equal(err.code, 'INVALID_CREDENTIALS');
        assert.equal(err.status, 401);
        return true;
      },
    );

    // Unknown user
    assert.throws(
      () =>
        loginUser(db, {
          identifier: 'nobody@example.com',
          password: 'anyPassword',
        }),
      (err: UserAuthError) => {
        assert.equal(err.code, 'INVALID_CREDENTIALS');
        assert.equal(err.status, 401);
        return true;
      },
    );

    // Role mismatch check: traveller logging in with operator role selection
    assert.throws(
      () =>
        loginUser(db, {
          identifier: 'prasert@example.com',
          password: 'correctPassword',
          accountType: 'operator',
        }),
      (err: UserAuthError) => {
        assert.equal(err.code, 'ACCOUNT_TYPE_MISMATCH');
        assert.equal(err.status, 400);
        return true;
      },
    );
  });
});
