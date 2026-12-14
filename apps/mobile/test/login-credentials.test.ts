/**
 * What the sign-in form refuses before it calls the server.
 *
 * Three rules, which is few enough that leaving them inline looked harmless.
 * They were not harmless: like the registration rules before them they were a
 * closure reading component state that reported by calling `setErrorMessage`,
 * inside a screen the suite does not mount. Three unobserved rules are not
 * better than ninety, they are just fewer.
 *
 * They matter more than their size suggests, because THIS form is the one a
 * person meets when something has already gone wrong - they have mistyped a
 * password, or they are not sure which email they signed up with. What it
 * says at that moment is most of what it does.
 *
 * `firstComplaint` is handed the credentials and returns the complaint, or
 * null. It returns the `Localised` message rather than calling `t()`, so a
 * test can read all three languages at once.
 */

import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { firstComplaint } from '../src/screens/login/credentials.ts';
import type { Credentials } from '../src/screens/login/credentials.ts';

const FILLED: Credentials = { identifier: 'napat@example.com', password: 'correct-horse' };
const creds = (patch: Partial<Credentials>): Credentials => ({ ...FILLED, ...patch });
const complain = (patch: Partial<Credentials>): string | null =>
  firstComplaint(creds(patch))?.en ?? null;

describe('what the sign-in form accepts', () => {
  it('ACCEPTS A FILLED-IN FORM', () => {
    assert.equal(firstComplaint(FILLED), null);
  });

  it('accepts a username or a phone number, not only an email', () => {
    /*
      The field is "Email or phone number" and the server resolves whichever
      it is. A login screen that validated the shape of the identifier would
      be guessing at a question only the server can answer - and would lock
      out whoever signed up with the form it guessed wrong about.
    */
    for (const identifier of ['napat', '0812345678', '+66812345678', 'napat@example.com']) {
      assert.equal(complain({ identifier }), null, `${identifier} is a way to be identified`);
    }
  });

  it('does not apply the registration password rules to signing in', () => {
    /*
      Registration demands 8 characters. Sign-in demands 6, and MUST NOT
      demand 8: accounts made before a rule changes still have to get in. A
      form that refuses a correct password because it is too short for
      today's policy locks out exactly the people who have been here longest.
    */
    const six = 'abc123';
    assert.equal(complain({ password: six }), null, 'a 6-character password must still sign in');
  });
});

describe('what the sign-in form refuses', () => {
  it('refuses an empty identifier', () => {
    assert.match(complain({ identifier: '   ' }) ?? '', /username, email or phone/i);
  });

  it('refuses an empty password', () => {
    assert.match(complain({ password: '' }) ?? '', /enter your password/i);
  });

  it('refuses a password under six characters', () => {
    assert.match(complain({ password: 'abc12' }) ?? '', /at least 6/i);
  });

  it('ASKS WHO YOU ARE BEFORE IT ASKS FOR A PASSWORD', () => {
    // One message at a time, so the order is the behaviour. The field order
    // on screen is identifier then password; the complaints must agree.
    assert.match(complain({ identifier: '', password: '' }) ?? '', /username, email or phone/i);
  });

  it('never says which of the two was wrong once both are filled in', () => {
    /*
      A form that said "no such account" would tell anybody with a list of
      emails which ones are registered. The only wrong-credentials message
      comes from the server, and these rules deliberately say nothing about
      whether an account exists.
    */
    assert.equal(firstComplaint({ identifier: 'nobody@example.com', password: 'wrong-but-long' }), null);
  });
});

describe('every complaint is written in all three languages', () => {
  const BREAKAGES: Partial<Credentials>[] = [
    { identifier: '' }, { password: '' }, { password: 'abc12' },
  ];

  it('EVERY MESSAGE HAS en, th AND zh, AND THEY DIFFER', () => {
    for (const patch of BREAKAGES) {
      const said = firstComplaint(creds(patch));
      assert.ok(said, `${JSON.stringify(patch)} should have been refused`);
      for (const lang of ['en', 'th', 'zh'] as const) {
        assert.ok(said[lang] && said[lang].trim().length > 0, `${said.en} has no ${lang}`);
      }
      assert.notEqual(said.th, said.en, `${said.en} is untranslated in Thai`);
      assert.notEqual(said.zh, said.en, `${said.en} is untranslated in Chinese`);
    }
  });
});

/**
 * The split itself.
 *
 * LoginScreen.tsx was 1,306 lines against a project limit of 800, and carried
 * a byte-for-byte copy of the Google and LINE marks that RegisterScreen also
 * carried. Two copies of a drawing that two companies specify is the kind of
 * duplication that goes wrong quietly: one gets corrected, the other does
 * not, and the app ships two slightly different Google logos.
 */
describe('LoginScreen after the split', () => {
  const read = (rel: string) =>
    readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
  const strip = (s: string) =>
    s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');

  const SCREEN = read('../src/screens/LoginScreen.tsx');
  const CODE = strip(SCREEN);

  /** A ratchet, downward only. 1,306 is where this started. */
  const CEILING = 700;

  it('THE SCREEN FILE MAY ONLY GET SHORTER', () => {
    const lines = SCREEN.split('\n').length;
    assert.ok(lines <= CEILING, `LoginScreen.tsx is ${lines} lines; the ceiling is ${CEILING}`);
  });

  it('the screen uses the extracted rules rather than keeping its own copy', () => {
    assert.match(CODE, /\bfirstComplaint\b/, 'the screen should call firstComplaint');
    assert.doesNotMatch(CODE, /const validate\s*=/, 'the inline validate() is still here');
  });

  it('THE BRAND MARKS ARE DRAWN IN ONE PLACE FOR THE WHOLE APP', () => {
    /*
      Both auth screens had their own identical GoogleIcon and LineIcon. The
      drawing is Google's and LINE's to specify, so there must be exactly one
      copy of each in the repo for a correction to land on.
    */
    const screens = ['../src/screens/LoginScreen.tsx', '../src/screens/RegisterScreen.tsx'];
    for (const rel of screens) {
      assert.doesNotMatch(
        strip(read(rel)),
        /function (GoogleIcon|LineIcon)\b/,
        `${rel} still draws a brand mark of its own`,
      );
    }
    // And the one copy exists where both can reach it.
    const shared = strip(read('../src/components/brand-marks.tsx'));
    assert.match(shared, /export function GoogleIcon\b/);
    assert.match(shared, /export function LineIcon\b/);
  });

  it('the two input rows are one component, not two copies', () => {
    const inputs = (CODE.match(/<TextInput\b/g) ?? []).length;
    assert.ok(inputs <= 1, `${inputs} <TextInput> left in the screen; the input row should own it`);
  });

  it('every extracted piece is imported by the screen', () => {
    for (const mod of ['./login/credentials.ts', './login/styles.ts']) {
      assert.ok(CODE.includes(mod), `${mod} is not imported; it would be dead on arrival`);
    }
  });

  it('NO PIECE OF THE LOGIN SURFACE EXCEEDS THE PROJECT LIMIT', () => {
    // 800 lines is the standard this screen was 1,306 against.
    const pieces = readdirSync(fileURLToPath(new URL('../src/screens/login', import.meta.url)));
    for (const name of pieces) {
      const lines = read(`../src/screens/login/${name}`).split('\n').length;
      assert.ok(lines <= 800, `login/${name} is ${lines} lines`);
    }
  });
});
