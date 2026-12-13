/**
 * The numbers Home works out for itself rather than draws.
 *
 * Pure functions, so `home.test.ts` checks them without mounting anything: the
 * order quests are listed in. `Async` is the shape every block on Home loads
 * into, one `useAsync` each, so that one dead endpoint blanks one block and
 * not the screen.
 *
 * The area average and its provenance used to live here too. They left with
 * the 48/100 card: an average is only honest beside the places it averaged,
 * which is the Map tab's list, so they are `packages/core/src/area-score.ts`
 * now. docs/86 §11 has the reasoning.
 */

import { type Quest, type QuestProgress } from '@chivago/core';

/**
 * Yours first, then the rest in the server's order.
 *
 * This is NOT a recommendation and does not pretend to be one — it is the
 * traveller's own state, which is the only ranking this screen can justify
 * without a basis it does not have. Sorting by reward would be the app
 * recommending whatever it most wants done.
 */
export function questOrder(
  quests: Quest[], progress: Record<string, QuestProgress>,
): Quest[] {
  const started = (q: Quest) => {
    const p = progress[q.id];
    return p != null && p.stage !== 'complete';
  };
  return [...quests].sort((a, b) => Number(started(b)) - Number(started(a)));
}

export type Async<T> = { data: T | null; loading: boolean; error: string | null; reload: () => void };
