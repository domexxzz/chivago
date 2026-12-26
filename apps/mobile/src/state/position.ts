/**
 * Where this phone is, for a check-in the server will judge.
 *
 * No position at all while the server has opened the fence: nothing would
 * check it, so the app does not ask. See server-config.ts.
 */
import * as Location from 'expo-location';
import type { Fix } from '@chivago/core';

import { locationOff } from './server-config.ts';

export type Here = { ok: true; fix: Fix | null } | { ok: false; why: 'refused' | 'no-fix' };

export async function positionNow(): Promise<Here> {
  if (await locationOff()) return { ok: true, fix: null };
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) return { ok: false, why: 'refused' };
  // A fix can time out or fail under tree cover. Answered rather than thrown:
  // a rejection used to leave the button dead until the page was reopened, at
  // the site, with the volunteer standing there.
  try {
    const { coords, mocked } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return {
      ok: true,
      fix: { lat: coords.latitude, lng: coords.longitude, accuracyM: coords.accuracy ?? null, mocked: mocked ?? false },
    };
  } catch {
    return { ok: false, why: 'no-fix' };
  }
}
