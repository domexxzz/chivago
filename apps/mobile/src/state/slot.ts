/** One small choice kept on this device: the keychain on a phone, localStorage in a browser. */

import * as SecureStore from 'expo-secure-store';

export async function readSlot(slot: string): Promise<string | null> {
  try {
    if (await SecureStore.isAvailableAsync()) return await SecureStore.getItemAsync(slot);
  } catch { /* fall through to the browser */ }
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(slot);
  } catch { /* nowhere to read from */ }
  return null;
}

export async function writeSlot(slot: string, value: string): Promise<void> {
  try {
    if (await SecureStore.isAvailableAsync()) { await SecureStore.setItemAsync(slot, value); return; }
  } catch { /* fall through */ }
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(slot, value);
  } catch { /* the choice lasts this session */ }
}
