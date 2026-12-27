/** The card in the middle of a screen that has stopped. */

import React from 'react';
import { View } from 'react-native';
import { color, gutter, radius } from '../theme/index.ts';
import { Body, Heading } from './Type.tsx';

export function StoppedCard({ title, body, children }: { title: string; body?: string; children?: React.ReactNode }) {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: color.bg,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: gutter,
        paddingVertical: 32,
      }}
    >
      <View
        accessibilityLiveRegion="polite"
        style={{
          width: '100%',
          maxWidth: 400,
          padding: 24,
          backgroundColor: color.surface,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: color.neutral300,
          alignItems: 'center',
        }}
      >
        <Heading size={18} colour={color.brand} style={{ textAlign: 'center' }}>{title}</Heading>
        {body ? (
          <Body size={13} colour={color.neutral600} style={{ marginTop: 8, textAlign: 'center', lineHeight: 18 }}>
            {body}
          </Body>
        ) : null}
        {children}
      </View>
    </View>
  );
}
