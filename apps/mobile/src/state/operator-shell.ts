import type { OperatorBusinessType } from '../api/client.ts';
import { operatorHome } from './operator-home.ts';
import type { ScreenKey } from './store.tsx';

/**
 * What a business account is allowed to see.
 *
 * AN OPERATOR IS NOT A TRAVELLER WITH EXTRA BUTTONS. Until now a signed-in
 * operator got the whole traveller app - home feed, map, quests, Sparks, the
 * games, the wallet - with their business screen hanging off one tab. That is
 * the wrong shape twice over. It offers a hotel owner a scavenger hunt and a
 * pet, which is noise at best; and it quietly implies their account is a
 * traveller account that happens to own a shop, so every traveller feature has
 * to keep deciding what an operator means to it. Points, quest progress, a
 * Healthy Score and a Sparks feed are all built around somebody visiting the
 * island, not somebody running a business on it.
 *
 * So the rule is stated once, here, rather than screen by screen: an operator
 * sees their own business and their own account, and nothing else.
 *
 * WHY A LIST OF WHAT IS ALLOWED, NOT A LIST OF WHAT IS NOT. A deny-list has to
 * be remembered every time a screen is added, and the cost of forgetting is a
 * traveller screen quietly reachable by a business account. An allow-list fails
 * the other way: a new screen is unreachable until somebody decides it belongs,
 * which is a bug you find immediately rather than one you never find.
 */
const OPERATOR_SCREENS: ReadonlySet<ScreenKey> = new Set<ScreenKey>([
  /* Their business. */
  'stayDesk', 'shopManage', 'boatDesk',
  /*
    Their own shop as a visitor sees it. Reached only from the edit screen's
    own preview button, and it is their listing - the point of it is checking
    their own work before a traveller reads it.
  */
  'shop',
  /* Their own account: name, password, sign out. */
  'account', 'profile', 'editProfile',
  /* Signing in and out, which cannot require already being somewhere allowed. */
  'login', 'register',
  /*
    The emergency screen stays. It is not front-of-house browsing - it is the
    numbers and the SOS, and an operator standing on the same pier in the same
    weather has the same reason to need it as anybody else. Taking a working
    emergency path away from a whole class of accounts is not a tidying-up
    decision, so it is not made quietly here.
  */
  'safety',
]);

/** True when this screen is one a business account may open. */
export function operatorMayOpen(screen: ScreenKey): boolean {
  return OPERATOR_SCREENS.has(screen);
}

/**
 * Where to send an operator who has ended up somewhere they may not be.
 *
 * Returns null when they are already somewhere allowed, so the caller can tell
 * "leave them alone" from "move them" without comparing screens itself.
 */
export function operatorRedirect(
  screen: ScreenKey, businessType: OperatorBusinessType | null | undefined,
): ScreenKey | null {
  return operatorMayOpen(screen) ? null : operatorHome(businessType);
}
