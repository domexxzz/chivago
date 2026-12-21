/**
 * Where a sign-in is allowed to send somebody afterwards.
 *
 * This value comes off the address bar, so whoever writes the link chooses it.
 * A sign-in page that then hands the session to an address a stranger picked is
 * the open-redirect shape, and it is worse than usual here: the page is real,
 * the sign-in is real, and the only false thing is the destination.
 *
 * So the refusals are the subject of this file, not the acceptance.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consoleTarget, pendingConsoleTarget, SIGN_IN_PARAM } from '../src/api/console-handoff.ts';

test('A CONSOLE PAGE IS ACCEPTED, WITH WHATEVER IT CARRIES', () => {
  assert.equal(consoleTarget('/console'), '/console');
  assert.equal(consoleTarget('/console/accommodations'), '/console/accommodations');
  assert.equal(consoleTarget('/console/accommodations/abc/desk'), '/console/accommodations/abc/desk');
  assert.equal(consoleTarget('/console/inquiries?waiting=1'), '/console/inquiries?waiting=1');
  assert.equal(consoleTarget('/console#top'), '/console#top');
});

test('ANOTHER SITE IS REFUSED, HOWEVER IT IS SPELLED', () => {
  // '//host' is protocol-relative: it starts with a slash and is not local.
  assert.equal(consoleTarget('//evil.example'), null);
  assert.equal(consoleTarget('//evil.example/console'), null);
  // A browser reads a backslash as a slash, so this is the line above in a hat.
  assert.equal(consoleTarget('/\\evil.example'), null);
  assert.equal(consoleTarget('\\\\evil.example'), null);
  assert.equal(consoleTarget('https://evil.example/console'), null);
  assert.equal(consoleTarget('http://localhost:8081/console'), null);
});

test('a scheme that is not a page at all is refused', () => {
  assert.equal(consoleTarget('javascript:alert(1)'), null);
  assert.equal(consoleTarget('data:text/html,<script>'), null);
  assert.equal(consoleTarget('console/accommodations'), null); // relative
});

test('A LOCAL PAGE THAT IS NOT THE CONSOLE IS STILL REFUSED', () => {
  // The narrow rule is the point: this parameter exists to reach the console,
  // and anything wider is a thing to be widened further by accident later.
  assert.equal(consoleTarget('/'), null);
  assert.equal(consoleTarget('/profile'), null);
  assert.equal(consoleTarget('/account/devices'), null);
});

test('a path that only begins like the console is refused', () => {
  assert.equal(consoleTarget('/consoleer'), null);
  assert.equal(consoleTarget('/console.evil.example'), null);
  assert.equal(consoleTarget('/console-staff'), null);
});

test('climbing back out of the console is refused', () => {
  assert.equal(consoleTarget('/console/../profile'), null);
  assert.equal(consoleTarget('/console/..'), null);
  assert.equal(consoleTarget('/console/a/../../b'), null);
});

test('nothing at all is nothing to follow', () => {
  assert.equal(consoleTarget(null), null);
  assert.equal(consoleTarget(undefined), null);
  assert.equal(consoleTarget(''), null);
});

test('THE PARAMETER IS READ FROM THE ADDRESS, AND CHECKED THE SAME WAY', () => {
  assert.equal(
    pendingConsoleTarget(`?${SIGN_IN_PARAM}=%2Fconsole%2Faccommodations`),
    '/console/accommodations',
  );
  // Encoded, so it survives the trip; decoded, so it is checked for real.
  assert.equal(pendingConsoleTarget(`?${SIGN_IN_PARAM}=%2F%2Fevil.example`), null);
  assert.equal(pendingConsoleTarget('?place=sichang'), null);
  assert.equal(pendingConsoleTarget(''), null);
});

test('a console path arriving beside other parameters is still found', () => {
  assert.equal(
    pendingConsoleTarget(`?lang=th&${SIGN_IN_PARAM}=%2Fconsole%2Finquiries&x=1`),
    '/console/inquiries',
  );
});
