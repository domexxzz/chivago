/**
 * Standalone Chivar CivicLink mode flag (`EXPO_PUBLIC_CIVICLINK=1`).
 *
 * When active, the app locks to the RMUTT campus area, uses Chivar CivicLink
 * branding, and hides ChivarGo tourism/game surfaces (islands, quests, backpack,
 * local picks, stays, deals, party, and gashapon).
 */
export const IS_CIVICLINK = process.env.EXPO_PUBLIC_CIVICLINK === '1';
export const CIVICLINK_AREA = 'rmutt' as const;
