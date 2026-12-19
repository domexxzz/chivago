/**
 * Logging out has to forget the device key.
 *
 * `x-chivago-device-key` is the identity on every request this app makes
 * (see `api/client.ts`), and the server answers as whoever that key belongs
 * to. Clearing the logged-in flag changes which screens the APP offers; it
 * changes nothing about who the SERVER thinks is asking.
 *
 * So for a while logging out left the credential in place. Sign in as a
 * business, log out, tap "Browse as a guest", open Profile, and `/account`
 * came back with the business's name, its owner's name and its phone
 * number - on a screen headed "Demo · data is not saved", to somebody the
 * app was calling a visitor. The next person to pick up the phone would
 * have been greeted the same way.
 *
 * WHY THIS READS THE SOURCE INSTEAD OF PRESSING THE BUTTON. The thing that
 * broke was the WIRING - one missing call in a handler - and the handler is
 * an inline arrow inside `App.tsx`, which the harness cannot mount. A test
 * that asserted `forgetKey` clears a key would have passed throughout: it
 * did clear it, and nobody called it. `profile-screen.test.ts` already
 * proves the button reaches `onLogout`; this proves `onLogout` ends the
 * session at the layer that decides what the server returns.
 *
 * It is a coarse instrument and it is pointed at one line. If the handler
 * is ever extracted into a function of its own, delete this and test that
 * function instead - that is strictly better, and this exists only because
 * today there is nothing to call.
 */

import { strict as assert } from 'node:assert';
import { test, describe } from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..', 'App.tsx');

/**
 * The body of a handler, by brace matching from its arrow.
 *
 * Counting braces rather than matching a regex to the whole block: the
 * handler contains object literals, nested arrows and a comment with braces
 * in it, and a lazy regex stops at the first `}` it meets.
 */
function handlerBody(source: string, prop: string): string {
  const at = source.indexOf(`${prop}={`);
  assert.notEqual(at, -1, `${prop} is not in App.tsx - was it renamed?`);
  const open = source.indexOf('{', source.indexOf('=>', at));
  assert.notEqual(open, -1, `${prop} has no arrow body`);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(open, i + 1);
    }
  }
  throw new Error(`${prop}'s body is not closed`);
}

describe('ending a session ends it on the server too', () => {
  const source = readFileSync(APP, 'utf8');

  test('it is reading the file it means to guard', () => {
    // A guard that silently read nothing would pass for ever.
    assert.ok(source.length > 10_000, `App.tsx read as ${source.length} bytes`);
    assert.match(source, /forgetKey/, 'App.tsx does not import forgetKey at all');
  });

  test('LOGGING OUT FORGETS THE DEVICE KEY, or the next person inherits the account', () => {
    const body = handlerBody(source, 'onLogout');
    assert.match(
      body,
      /forgetKey\s*\(/,
      'onLogout must call forgetKey(): clearing the logged-in flag leaves the '
      + 'credential in storage, and every later request - a guest\'s included - '
      + 'still comes back as the account that signed in.',
    );
  });

  test('deleting an account forgets it too, which was already true', () => {
    // Kept beside the one above so the pair cannot drift apart: these are the
    // two ways a session ends, and both have to end it in the same place.
    const body = handlerBody(source, 'onDeleteAccount');
    assert.match(body, /forgetKey\s*\(/);
  });

  test('forgetting the local note of the account is not the same thing', () => {
    // `forgetAccount` clears what this device last signed in AS - a label for
    // the app's own routing. It is not the credential, and a logout that
    // called only it is exactly the bug this file is about.
    const body = handlerBody(source, 'onLogout');
    assert.match(body, /forgetAccount\s*\(/, 'the local note should still be cleared');
    assert.notEqual(
      body.indexOf('forgetKey'), body.indexOf('forgetAccount'),
      'these are two different calls and both belong here',
    );
  });
});
