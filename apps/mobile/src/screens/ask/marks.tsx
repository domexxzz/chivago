/**
 * The two things the Ask screen and its question sheet both say where a
 * reader cannot miss them: that a question is not a booking, and that a
 * made-up operator is made up.
 */

import React from 'react';
import { View } from 'react-native';
import { INQUIRY_IS_NOT_A_BOOKING, strings } from '@chivago/core';
import { color, radius, shadow } from '../../theme/index.ts';
import { Body, Label } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';

/** A sentence the traveller reads as a boundary, shown whole and plain. */
export function NotABooking() {
  return (
    <View
      style={[shadow.card, {
        marginTop: 12,
        padding: 14,
        backgroundColor: color.surface,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: '#DCEFF5',
        borderLeftWidth: 4,
        borderLeftColor: color.brand,
      }]}
    >
      <Body size={13} colour={color.text}>{t(INQUIRY_IS_NOT_A_BOOKING)}</Body>
    </View>
  );
}

/**
 * "Example · not a real business".
 *
 * A made-up operator carries `example` - the demo build's own, and any the
 * server marks (`hosts.example`, the two on the pilot). Wherever its name
 * appears - the row, the form, a question about it - this sits directly under
 * it. Coral, because the palette keeps it for the things a reader must not
 * take at face value.
 */
export function ExampleMark() {
  return (
    <Label size={10} tracking={0.12} colour={color.accent2} style={{ marginTop: 3 }}>
      {t(strings.ask.example)}
    </Label>
  );
}
