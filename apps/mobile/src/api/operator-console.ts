import { Platform } from 'react-native';
import { API_BASE } from './client.ts';

/** Access-key credentials belong to the partner console, not user_accounts. */
export const looksLikeOperatorCredentials = (identifier: string, secret: string): boolean =>
  isLocalOperatorShortcut(identifier, secret)
  || (/^op-[a-z0-9-]+$/i.test(identifier.trim()) && /^chv_[A-Z0-9-]+$/i.test(secret.trim()));

/**
 * Deliberately tiny credentials for the local Novotel walkthrough.
 *
 * This is not a production credential bypass: it is recognised only when the
 * app is connected to an API on this computer.  The console still verifies
 * the real stored hash and issues its normal HttpOnly session cookie.
 */
export function isLocalOperatorShortcut(identifier: string, secret: string): boolean {
  if (identifier.trim() !== '1' || secret !== '1') return false;
  try {
    const api = new URL(API_BASE || 'http://localhost');
    return api.hostname === 'localhost' || api.hostname === '127.0.0.1' || api.hostname === '[::1]';
  } catch {
    return false;
  }
}

/**
 * Submit a normal browser form so the console can issue its HttpOnly cookie.
 * The key is never put in a URL, history entry or local storage.
 */
export function openOperatorConsole(identifier: string, accessKey: string): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = `${API_BASE.replace(/\/$/, '')}/console/login`;
  form.style.display = 'none';
  for (const [name, value] of Object.entries({
    username: identifier.trim(), key: accessKey.trim(), next: '/console/accommodations',
  })) {
    const field = document.createElement('input');
    field.type = 'hidden'; field.name = name; field.value = value;
    form.appendChild(field);
  }
  document.body.appendChild(form);
  form.submit();
  return true;
}
