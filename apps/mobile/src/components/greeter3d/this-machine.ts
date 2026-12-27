/** What the machine in hand can show of a greeter. */

import { Platform } from 'react-native';
import type { Greeter } from '@chivago/core';
import { wantsDetailedBuild } from './build-choice.ts';

export const inBrowser = Platform.OS === 'web'
  && typeof document !== 'undefined'
  && typeof window !== 'undefined';

/**
 * Which of the two builds this machine should be sent: 771 KB of vertex
 * colour, or 3.2 MB with the textures - the build with eyes. The rule, and why
 * everyone but Data Saver now gets the detailed one, is in `build-choice.ts`.
 */
export function mascotFile(greeter: Greeter): string {
  const connection = inBrowser ? (navigator as { connection?: { saveData?: boolean } }).connection : undefined;
  return inBrowser && wantsDetailedBuild({ saveData: !!connection?.saveData }) ? greeter.modelDetailed : greeter.model;
}
