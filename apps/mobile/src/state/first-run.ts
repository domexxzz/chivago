/**
 * The first minute: what happens between a way in and Home.
 *
 * `App.tsx` offers two ways in and used to treat them differently without
 * meaning to. Registering pushed `onboarding`; choosing to look around as a
 * guest called `nav.selectTab('home')` and went straight there. The three
 * questions - which weight the Healthy Score (`@chivago/core`
 * healthy-score.ts) and seed the quest feed - were therefore asked only of
 * people who had already signed up, and never of the visitors the login
 * screen now invites in before anything else.
 *
 * The rules live here, as two small functions, for one plain reason: App.tsx
 * is a 950-line component that the test suite never mounts, so anything
 * decided inside it is decided unobserved.
 */

/** Where a visitor goes after choosing to look around. */
export type GuestEntry = 'onboarding' | 'home';

export function entryAfterGuest({ onboarded }: { onboarded: boolean }): GuestEntry {
  /*
    Already answered, don't ask again. The answers hang off the device key in
    `api/account.ts`, which outlives guest mode being switched off and on, so
    a returning visitor would otherwise be asked the same three questions
    every time they came back through the front door.
  */
  return onboarded ? 'home' : 'onboarding';
}

/**
 * What finishing (or skipping) onboarding is allowed to change.
 *
 * Both of these were done unconditionally, which was correct while the only
 * route into onboarding was registration, and becomes wrong the moment a
 * guest can reach it.
 */
export interface OnboardingOutcome {
  /**
   * Mark the device as signed in.
   *
   * NEVER for a guest. `setLoggedIn(true)` also calls `clearGuest()`, so a
   * guest finishing onboarding would come out the other side with guest mode
   * cleared and the member flag set - signed in, with no account behind it,
   * and no screen that would tell them so.
   */
  becomeMember: boolean;
  /**
   * Ask the OS for push permission.
   *
   * NEVER for a guest. The OS allows exactly one ask per install, and
   * App.tsx's own comment says asking before somebody knows what the app does
   * is how you earn a permanent no. Somebody who has not signed up is that
   * person; the ask keeps until they have a reason to say yes.
   */
  askForPush: boolean;
}

export function afterOnboarding({ guest }: { guest: boolean }): OnboardingOutcome {
  return { becomeMember: !guest, askForPush: !guest };
}

/**
 * Who the app opens as.
 *
 * A visitor who pressed LINE or Google has left to become a member, and comes
 * back with an answer for the sign-in page to finish. Opened as a visitor
 * again, they jumped to Home before that page had read it: the sign-in was
 * dropped and the demo went on as if it had not happened.
 */
export const opensAs = (
  { member, visitor, comingBack }: { member: boolean; visitor: boolean; comingBack: boolean },
): { member: boolean; guest: boolean } => ({ member, guest: !member && visitor && !comingBack });
