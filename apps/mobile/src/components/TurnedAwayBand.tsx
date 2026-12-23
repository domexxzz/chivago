/**
 * The band for a phone the server had no room for.
 *
 * One connection may open so many new accounts an hour, and a hall, a pier or
 * a hotel is one connection. The phone after the last one has no account, so
 * every page it opens is refused; without this it was told to sign in, which
 * is not what happened and not what helps. The way back in is on the band
 * because the pages' own retry asks for the page, never for the account.
 */

import React from 'react';
import { Pressable, View } from 'react-native';
import { Body } from './Type.tsx';
import { apiErrorMessage } from '../i18n/api-errors.ts';
import { t } from '../i18n/locale.ts';

export function TurnedAwayBand({ onRetry, onLetIn }: {
  /** Asks for an account again, and answers whether the phone has one now. */
  onRetry: () => Promise<boolean>;
  onLetIn: () => void;
}) {
  const [trying, setTrying] = React.useState(false);
  const again = trying
    ? t({ en: 'Trying…', th: 'กำลังลอง…', zh: '正在重试…' })
    : t({ en: 'Try again', th: 'ลองอีกครั้ง', zh: '重试' });
  const press = async () => {
    // Two at once could open two accounts for one phone.
    if (trying) return;
    setTrying(true);
    try { if (await onRetry()) onLetIn(); } finally { setTrying(false); }
  };

  return (
    <View
      accessibilityRole="alert"
      style={{ backgroundColor: '#FFF6DC', paddingVertical: 8, paddingHorizontal: 16, alignItems: 'center', gap: 4 }}
    >
      <Body size={13} colour="#6B4A00" style={{ textAlign: 'center' }}>
        {apiErrorMessage('TOO_MANY_REGISTRATIONS')}
      </Body>
      <Pressable
        onPress={() => { void press(); }}
        disabled={trying}
        accessibilityRole="button"
        accessibilityLabel={again}
        accessibilityState={{ busy: trying }}
        style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 }}
      >
        <Body size={14} colour="#0061A8" style={{ fontWeight: '700' }}>{again}</Body>
      </Pressable>
    </View>
  );
}
