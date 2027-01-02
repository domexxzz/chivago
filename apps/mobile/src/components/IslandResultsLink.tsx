/**
 * The way from the traveller's own impact to the island's.
 *
 * It opens a page on the server and not another screen, because the page is
 * the thing people pass on: a municipality or a shop reads it without the app.
 * The static demo has no server to open it on, so there it is left off.
 */
import React from 'react';
import { Linking, View } from 'react-native';
import { strings } from '@chivago/core';

import { API_BASE } from '../api/client.ts';
import { getLocale, t, type Locale } from '../i18n/locale.ts';
import { gutter } from '../theme/index.ts';
import { Button } from './Button.tsx';

/** The page is in Thai and English; everybody else reads the English. */
export const islandResultsUrl = (locale: Locale, base = API_BASE): string =>
  `${base}/results/${locale === 'th' ? 'th' : 'en'}`;

export function IslandResultsLink() {
  if (process.env.EXPO_PUBLIC_DEMO === '1') return null;
  return (
    <View style={{ marginHorizontal: gutter, marginTop: 14 }}>
      <Button
        label={t(strings.impact.islandResults)}
        onPress={() => { void Linking.openURL(islandResultsUrl(getLocale())); }}
        variant="secondary"
        height={44}
      />
    </View>
  );
}
