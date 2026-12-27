/** Only self-contained screens may be entered from the public website. */
export const PROMO_SCREENS = ['home', 'wallet', 'quests', 'map', 'adventure', 'concierge', 'safety', 'party', 'mascots', 'summon', 'passport', 'season', 'localPicks', 'stays', 'community', 'clips', 'journal', 'game', 'impact', 'profile'] as const;
export function promoScreen(search: string): typeof PROMO_SCREENS[number] | null {
  const value = new URLSearchParams(search).get('screen');
  return PROMO_SCREENS.find((screen) => screen === value) ?? null;
}
/** The screen a page opened again comes back to: this one when an address can open it, the map for the navigator, and otherwise the tab it was under. */
export const screenAgain = (screen: string, tab: string): string =>
  PROMO_SCREENS.find((known) => known === screen) ?? (screen === 'navigate' ? 'map' : tab);
