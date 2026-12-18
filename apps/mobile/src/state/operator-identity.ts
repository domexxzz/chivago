import type { OperatorBusinessType } from '../api/client.ts';
import { readSlot, writeSlot } from './slot.ts';

/**
 * What kind of account this device is signed in as, remembered on the device.
 *
 * WHY THIS IS NOT JUST ASKED FOR EACH TIME. The app learns an account is a
 * business by calling `/account` after start-up. Until that answers, the shell
 * does not know, so it shows what it shows everybody: the traveller tab bar,
 * the map, the games. For a traveller that is right. For an operator it is a
 * flash of somewhere they are not meant to be - and if `/account` never
 * answers, which App.tsx already has a retry and a warning for because it has
 * happened, the flash lasts the whole session and the rule in
 * operator-shell.ts quietly does not apply.
 *
 * A rule that stops applying when the network is bad is not a rule. So the
 * answer is kept here, written when they sign in and read before anything is
 * drawn, and `/account` overwrites it whenever it does answer.
 *
 * THIS IS A PREFERENCE, NOT A PERMISSION. It decides which screens this phone
 * offers, nothing more. Every answer about whose data this is comes from the
 * server, against the device key, and is unaffected by anything written here -
 * so a device with this value edited by hand gains access to nothing.
 */

const SLOT = 'chivago.accountKind';

export interface RememberedAccount {
  accountType: 'traveller' | 'operator';
  businessType: OperatorBusinessType | null;
}

/** Keep what this device signed in as. Called on sign-in and on registration. */
export async function rememberAccount(
  accountType: 'traveller' | 'operator' | undefined,
  businessType: OperatorBusinessType | null | undefined,
): Promise<void> {
  if (!accountType) return;
  await writeSlot(SLOT, JSON.stringify({ accountType, businessType: businessType ?? null }));
}

/** Forget it. Called on sign-out, so the next person on this phone starts clean. */
export async function forgetAccount(): Promise<void> {
  await writeSlot(SLOT, '');
}

/**
 * What this device last signed in as, or null when it does not know.
 *
 * Returns null rather than guessing on anything it cannot read back cleanly -
 * a half-written value, an old shape, a storage that threw. The caller then
 * waits for `/account`, which is exactly where it was before this existed.
 */
export async function rememberedAccount(): Promise<RememberedAccount | null> {
  const raw = await readSlot(SLOT);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<RememberedAccount>;
    if (parsed.accountType !== 'traveller' && parsed.accountType !== 'operator') return null;
    return {
      accountType: parsed.accountType,
      businessType: (parsed.businessType ?? null) as OperatorBusinessType | null,
    };
  } catch {
    return null;
  }
}
