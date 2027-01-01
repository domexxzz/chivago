/**
 * WHO IS LOOKING, for the page shell.
 *
 * Every page used to pass its own answer to "what may this person see", and
 * they did not agree: an administrator lost the ADMIN tab on most pages, and a
 * municipality lost the debris desk on the page where it judges a job. The
 * shell now asks once per request instead - set where the session is read
 * (the gate in `routes.ts`), read where the menu is drawn.
 *
 * It only decides what the menu SHOWS. Every route still checks for itself.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import type { AreaKey } from '@chivago/core';

export interface Viewer {
  hostName: string;
  reviewer: string | null;
  /** An operator's console keeps its own short menu (docs/62). */
  marketplaceOnly: boolean;
  canModerate: boolean;
  canAdmin: boolean;
  /** The municipality of an island with a debris desk, and the team. */
  debrisDesk: boolean;
  /** Where this host writes dated activities, when it may. */
  area: AreaKey | null;
}

const store = new AsyncLocalStorage<Viewer>();

export const asViewer = <T>(viewer: Viewer, run: () => T): T => store.run(viewer, run);
export const currentViewer = (): Viewer | undefined => store.getStore();
