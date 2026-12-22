/**
 * PICK A MAP STYLE THAT THE MENU NO LONGER OFFERS.
 *
 * The style menu lists the two road maps and nothing else now; the island,
 * the quests and the current were taken off it and NOT taken out (see
 * `HIDDEN` in `view-choice.tsx`). Every screen test that reached one of them
 * by pressing its name in the menu therefore has no name to press.
 *
 * Deleting those tests was the one thing that must not happen: they are the
 * reason the three can be put back at all. Keeping the code without keeping
 * the tests is keeping a shape, not a feature.
 *
 * So they fire the callback the menu item would have fired - `ViewChoice`'s
 * own `setMapChoice` prop, the single door every style has always gone
 * through, menu or not. The screen underneath is exercised exactly as before;
 * what the test no longer claims is that a traveller can GET there, which is
 * true and is what changed.
 *
 * Styles still on the menu stay pressed by name in those tests, so the menu
 * itself keeps a test that drives the screen through the real UI.
 */

import { act } from 'react-test-renderer';
import { ViewChoice, type MapChoice } from '../src/screens/map/view-choice.tsx';
import type { Mounted } from './interact.ts';

export async function chooseMapStyle(ui: Mounted, choice: MapChoice): Promise<void> {
  const menu = ui.root.findAllByType(ViewChoice)[0];
  if (!menu) throw new Error('the style menu is not on screen, so no style can be chosen');
  const set = (menu.props as { setMapChoice?: (c: MapChoice) => void }).setMapChoice;
  if (typeof set !== 'function') throw new Error('the style menu has no setMapChoice to call');
  await act(async () => { set(choice); });
}
