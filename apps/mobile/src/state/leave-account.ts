/**
 * Leaving an account, whichever way somebody leaves it.
 *
 * Logging out used to be a list of things to clear, written inside App.tsx,
 * and each thing missing from the list was a leak: first the device key, then
 * the push token, the background location, the proofs waiting for signal. The
 * list is here now, once, for logging out and for deleting the account, where
 * a test can run it.
 *
 * What the app holds in MEMORY is not on it. That belongs to the session in
 * `useAccount`, and goes when the session ends.
 */

import { forgetKey, loadDeviceKey } from '../api/account.ts';
import { endDeviceSession, forgetDeviceUser } from '../api/client.ts';
import type { SosAlertRecord } from '../api/client.ts';
import { forgetIdentity, stopBackgroundTracking } from '../location/background.ts';
import { stopPartyBackgroundLocation } from '../location/party-background.ts';
import { currentPushToken } from '../notifications/push.ts';
import { forgetAccount } from './operator-identity.ts';
import { deviceOutbox } from './outbox-device.ts';
import { deletePersistedEvidencePhotos } from './outbox-photo.ts';

/**
 * Must this person stay signed in until their SOS is over?
 *
 * The key is what sends their position and what cancels the alert. Without it
 * the desk keeps looking for somebody whose phone has gone silent and who can
 * no longer call it off. A guest's alert is practice and reached nobody.
 */
export const sosHoldsAccount = (alert: SosAlertRecord | null, guest: boolean): boolean =>
  !guest && (alert?.status === 'dispatching' || alert?.status === 'acknowledged');

/** `guest` had no account to log out of; `deleted` no longer has one. */
export type LeaveReason = 'logout' | 'guest' | 'deleted';

/** How long to wait for the OS to name this phone's push token. Offline it may not. */
const TOKEN_MS = 1500;

/**
 * Resolves as soon as the PHONE has let go, and never throws. The server is
 * told afterwards, in `told`, which nobody has to wait for: a phone with no
 * signal must still log out at once, and whoever is next must not be made to
 * wait for the last person's goodbye.
 */
export async function leaveAccount(reason: LeaveReason): Promise<{ told: Promise<void> }> {
  const key = await loadDeviceKey();

  // While the app still knows whose they are, and before anything slow.
  if (reason !== 'guest') await settleOutbox(reason).catch(report('outbox'));
  await stopPartyBackgroundLocation().catch(report('party location'));
  await stopBackgroundTracking().catch(report('SOS location'));

  await forgetKey();
  forgetDeviceUser();
  await forgetIdentity().catch(report('identity'));
  await forgetAccount().catch(report('account note'));

  const told = reason === 'logout' && key
    ? pushTokenSoon().then((token) => endDeviceSession(key, token))
    : Promise.resolve();
  return { told };
}

const report = (what: string) => (err: unknown): void => {
  console.warn(`[chivago] leaving the account: ${what} was not cleared`, err);
};

/** Logged out, saved proofs wait for their owner. Deleted, they go with the account. */
async function settleOutbox(reason: 'logout' | 'deleted'): Promise<void> {
  const outbox = deviceOutbox();
  const mine = await outbox.read();
  if (mine.length === 0) return;
  if (reason === 'logout') {
    // Writing is what puts the owner's name on anything queued without one.
    await outbox.write(mine);
    return;
  }
  await outbox.write([]);
  await Promise.all(mine.map((item) => (
    item.kind === 'adventureEvidence' ? deletePersistedEvidencePhotos(item.photos) : undefined
  )));
}

async function pushTokenSoon(): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), TOKEN_MS); });
  try {
    return await Promise.race([currentPushToken(), tooLong]);
  } finally {
    clearTimeout(timer);
  }
}
