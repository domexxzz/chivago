/** Watching with a keyboard: arrows or J and K to move, Space to hold, M for sound, L to like. */

import React from 'react';
import { Platform } from 'react-native';

export interface ClipKeys { next: () => void; previous: () => void; pause: () => void; sound: () => void; like: () => void }

const KEYS: Record<string, keyof ClipKeys> = {
  ArrowDown: 'next', j: 'next', ArrowUp: 'previous', k: 'previous', ' ': 'pause', m: 'sound', l: 'like',
};

/** What a key does here, or null when it belongs to something else on the page. */
export function keyAction(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'target'>): keyof ClipKeys | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const on = event.target as { tagName?: string; isContentEditable?: boolean; getAttribute?: (name: string) => string | null } | null;
  if (on?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(on?.tagName ?? '')) return null;
  // Space on a focused control presses that control.
  if (event.key === ' ' && (on?.tagName === 'BUTTON' || /^(button|tab)$/.test(on?.getAttribute?.('role') ?? ''))) return null;
  return KEYS[event.key.length === 1 ? event.key.toLowerCase() : event.key] ?? null;
}

export function useClipKeys(listening: boolean, keys: ClipKeys): void {
  const latest = React.useRef(keys);
  React.useEffect(() => { latest.current = keys; });
  React.useEffect(() => {
    if (Platform.OS !== 'web' || !listening || typeof document === 'undefined') return undefined;
    const onKey = (event: KeyboardEvent) => {
      const action = keyAction(event);
      if (!action) return;
      event.preventDefault();
      latest.current[action]();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [listening]);
}
