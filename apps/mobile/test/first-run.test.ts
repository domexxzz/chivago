/**
 * What happens between tapping a way in and arriving at Home.
 *
 * `App.tsx` had two routes to Home and they were not symmetrical:
 *
 *   register  → `nav.push('onboarding')` → three questions → Home
 *   guest     → `nav.selectTab('home')`                    → Home
 *
 * So the one screen written to learn what a traveller actually wants - which
 * weights the Healthy Score and seeds the quest feed - was shown only to
 * people who had already committed to an account, and never to the visitors
 * the login screen now invites in first.
 *
 * Opening that route is not a one-line change, because `onFinish` was written
 * for the register path and does two things a guest must not have done to
 * them. Both are encoded below, since both are silent when wrong:
 *
 *   - `setLoggedIn(true)` calls `clearGuest()`. A guest who finished
 *     onboarding would come out the far side marked as a member who had never
 *     signed in - guest mode gone, no account behind it.
 *   - the push permission prompt. The OS allows exactly one ask, and
 *     `App.tsx` already says in a comment that asking before somebody knows
 *     what the app does is how you earn a permanent no. A visitor who has not
 *     signed up is precisely that person.
 *
 * The policy lives in `src/state/first-run.ts` as two pure functions rather
 * than inline in a 950-line component, because that is the only way it can be
 * tested at all: App.tsx is never mounted in this suite.
 */

import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { afterOnboarding, entryAfterGuest, opensAs } from '../src/state/first-run.ts';

describe('the way in a visitor takes', () => {
  it('A GUEST IS ASKED THE THREE QUESTIONS, LIKE EVERYBODY ELSE', () => {
    assert.equal(entryAfterGuest({ onboarded: false }), 'onboarding');
  });

  it('a guest who has already answered them is not asked again', () => {
    // The answers live on the device key, which outlives guest mode being
    // switched off and on. Asking twice would read as the app forgetting.
    assert.equal(entryAfterGuest({ onboarded: true }), 'home');
  });
});

describe('coming back from LINE or Google', () => {
  it('A VISITOR WHO HAS JUST SIGNED IN IS NOT PUT BACK IN THE DEMO', () => {
    // They jumped to Home before the sign-in page had read the answer, so the
    // account they had just signed in to was dropped and the demo went on.
    assert.deepEqual(opensAs({ member: false, visitor: true, comingBack: true }), { member: false, guest: false });
  });

  it('everybody else opens as they were', () => {
    assert.deepEqual(opensAs({ member: false, visitor: true, comingBack: false }), { member: false, guest: true });
    assert.deepEqual(opensAs({ member: true, visitor: true, comingBack: false }), { member: true, guest: false });
    assert.deepEqual(opensAs({ member: true, visitor: false, comingBack: true }), { member: true, guest: false });
    assert.deepEqual(opensAs({ member: false, visitor: false, comingBack: false }), { member: false, guest: false });
  });
});

describe('what finishing onboarding may change', () => {
  it('FINISHING AS A GUEST DOES NOT QUIETLY MAKE SOMEBODY A MEMBER', () => {
    const out = afterOnboarding({ guest: true });
    assert.equal(
      out.becomeMember,
      false,
      'setLoggedIn(true) also clears guest mode, so this would leave a device '
      + 'marked as signed in with no account behind it',
    );
  });

  it('FINISHING AS A GUEST DOES NOT SPEND THE ONE PUSH ASK', () => {
    assert.equal(afterOnboarding({ guest: true }).askForPush, false);
  });

  it('finishing after registering still does both', () => {
    const out = afterOnboarding({ guest: false });
    assert.equal(out.becomeMember, true);
    assert.equal(out.askForPush, true);
  });
});

describe('App.tsx asks, rather than deciding for itself', () => {
  /*
    A rule nobody calls is worse than no rule: `IMAGE_FILTER` in the tokens
    file carried a firm comment and had no call site anywhere, and the only
    reason anyone found out was a grep. These two functions can be perfectly
    right and perfectly unused, and every assertion above would still pass.
  */
  const APP = readFileSync(fileURLToPath(new URL('../App.tsx', import.meta.url)), 'utf8');

  it('the guest route goes through entryAfterGuest', () => {
    assert.match(APP, /entryAfterGuest\(/);
  });

  it('who the app opens as is asked of opensAs, and the demo let go of for whoever is not in it', () => {
    assert.match(APP, /opensAs\(\{ member, visitor, comingBack: comingBack\(\) \}\)/);
    assert.match(APP, /if \(!who\.guest\) setGuestSandboxActive\(false\)/);
  });

  it('the onboarding route goes through afterOnboarding', () => {
    assert.match(APP, /afterOnboarding\(/);
  });

  it('THE GUEST HANDLER CAN REACH THE QUESTIONS AT ALL', () => {
    /*
      Going to Home is still right for a visitor who answered them on an
      earlier visit, so the rule is not "never selectTab('home')" - it is that
      the handler asks entryAfterGuest which of the two this is, and that the
      onboarding branch exists for it to choose.
    */
    const handler = APP.slice(APP.indexOf('onGuest='), APP.indexOf('onBack=', APP.indexOf('onGuest=')));
    assert.ok(handler.length > 0, 'could not find the guest handler in App.tsx');
    assert.match(handler, /entryAfterGuest\(/, 'the guest handler decides for itself');
    assert.match(handler, /nav\.push\('onboarding'\)/, 'the guest handler cannot reach onboarding');
  });
});
