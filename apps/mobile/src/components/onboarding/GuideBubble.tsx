/**
 * The greeter asks the questions.
 *
 * On the way in the island's greeter is the guide: it pops up on the stage
 * and each question comes out of it, in a speech bubble, with a short line
 * of its own in front - hello on the first, "last one" on the third. A form
 * that asks you things is a form; a character asking you the same things is
 * somebody showing you round, and that is the whole difference the owner
 * asked for.
 *
 * READ ALOUD, UNLIKE THE STAGE. The scene behind it is decoration and hidden
 * from a screen reader; this is the question itself, so it is not. The
 * greeter's line and the question are one header, read in that order.
 *
 * An area with no greeter gets no bubble, and the screen falls back to asking
 * the question on the sheet - see `Onboarding.tsx`.
 */

import React from 'react';
import { Animated, View } from 'react-native';
import type { Greeter } from '@chivago/core';
import { color } from '../../theme/index.ts';
import { Body, Heading, Label } from '../Type.tsx';
import { t } from '../../i18n/locale.ts';
import { useReduceMotion } from '../reduce-motion.ts';
import { CURVE, useEntrance } from './entrance.ts';

type Line = { en: string; th: string; zh: string };

/** What the greeter says before each question. */
export function guideLine(step: number, name: Line): Line {
  if (step === 0) {
    return {
      en: `Hi! I'm ${name.en}. I'll show you around.`,
      th: `สวัสดี ${name.th}เองนะ เดี๋ยวพาเที่ยวเกาะ`,
      zh: `你好！我是${name.zh}，我带你逛逛。`,
    };
  }
  if (step === 1) return { en: 'Got it. Next one:', th: 'โอเค ข้อต่อไปนะ', zh: '好的，下一题：' };
  return { en: 'Last one!', th: 'ข้อสุดท้ายแล้ว', zh: '最后一题！' };
}

export function GuideBubble({ greeter, step, question }: { greeter: Greeter; step: number; question: string }) {
  const still = useReduceMotion();
  const pop = useEntrance(still, { delay: 500, duration: 550, easing: CURVE.spring }, step);
  const name = greeter.name as Line;
  const line = t(guideLine(step, name));

  return (
    <Animated.View
      accessibilityRole="header"
      accessibilityLabel={`${t(name)}: ${line} ${question}`}
      style={{
        position: 'absolute', left: '44%', right: 14, top: 72,
        backgroundColor: color.surface, borderRadius: 20,
        paddingVertical: 12, paddingHorizontal: 14,
        transformOrigin: 'left bottom',
        opacity: pop.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
        transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
      }}
    >
      {/* The tail, pointing back down at whoever is talking. */}
      <View style={{ position: 'absolute', left: -6, bottom: 22, width: 14, height: 14, backgroundColor: color.surface, transform: [{ rotate: '45deg' }] }} />
      <Label size={10} tracking={0.14} colour={color.brand}>{t(name)}</Label>
      <Body size={13} colour={color.neutral700} style={{ marginTop: 2 }}>{line}</Body>
      <Heading size={19} tracking={-0.4} style={{ marginTop: 4 }}>{question}</Heading>
    </Animated.View>
  );
}
