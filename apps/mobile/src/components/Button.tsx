/**
 * Buttons.
 *
 * A capsule with a centred label and, on the primary, a trailing arrow. This
 * was the Modernist flush-left button - text at the left edge, icon pushed
 * right - until the look moved (docs/36): the reference the product now
 * follows is a travel app of white cards and teal capsules, and a flush-left
 * label inside a capsule reads as a mistake. The rule that survives is the
 * one about colour: the primary is the brand speaking, never the evidence
 * green.
 */

import React from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { ArrowRight } from 'lucide-react-native';
import { color, layout, onFill, radius } from '../theme/index.ts';
import { Body, Heading, Thai } from './Type.tsx';
import { CLEAR_BUTTON, ShrinkFace, useShrink } from './motion/ShrinkFace.tsx';
import { t } from '../i18n/locale.ts';

type Variant = 'primary' | 'secondary' | 'ghost';

interface ButtonProps {
  label: string;
  /** The Thai for `label`. Shown INSTEAD of it when the app is in Thai. */
  thai?: string;
  /**
   * The Chinese for `label`. Shown INSTEAD of it when the app is in Chinese.
   *
   * Named for the language like `thai` is, rather than the button taking a
   * `Localised`, because that is the smaller change at several hundred call
   * sites. A button given no `chinese` shows the English, which is the same
   * fallback every other string in the app gets.
   */
  chinese?: string;
  /**
   * Keep both languages on the face of the button. Only for what an emergency
   * responder might read off a traveller's phone.
   */
  bilingual?: boolean;
  onPress: () => void;
  variant?: Variant;
  height?: number;
  disabled?: boolean;
  /**
   * A press is in flight - a question sending on one bar of signal. The face
   * draws itself into a circle with a spinner in it, taps are refused so
   * nothing is sent twice, and `busyLabel` is what a screen reader hears.
   * A disabled button that merely dims reads, on a slow pier, as a button that
   * did nothing.
   */
  busy?: boolean;
  /** The label to show while `busy`, already in the current language. */
  busyLabel?: string;
  /**
   * Stay full width and keep `busyLabel` in sight while busy, instead of
   * drawing into a circle. For the camera's own pages, which wait with words
   * rather than a bare wheel, and where the wait is long enough to need them.
   */
  keepWords?: boolean;
  /** Trailing icon. Defaults to arrow-right on primary. */
  icon?: React.ReactNode | null;
  style?: ViewStyle;
  /** Inverts to the bg colour, for use on an accent fill. */
  inverted?: boolean;
  /** What a screen reader says. Required in practice when `label` is empty. */
  accessibilityLabel?: string;
}

export function Button({
  label, thai, chinese, onPress, variant = 'primary', height = 48,
  disabled = false, busy = false, busyLabel, keepWords = false, icon, style, inverted = false,
  accessibilityLabel, bilingual = false,
}: ButtonProps) {
  const [pressed, setPressed] = React.useState(false);
  // A button that is working cannot be pressed again, and cannot look pressed.
  const locked = disabled || busy;
  const shrink = useShrink(busy && !keepWords && variant !== 'ghost');
  // One language at a time (see i18n/locale.ts). The translation replaces the
  // English rather than sitting beside it. Routed through `t()` so a button
  // falls back exactly the way every other string does - the hand-rolled
  // version here checked for Thai only, and so showed English to a Chinese
  // reader on every button that had been given a Chinese label.
  const base = bilingual ? label : t({ en: label, th: thai ?? '', zh: chinese });
  const text = busy && busyLabel ? busyLabel : base;
  // The bilingual face stays English-over-Thai whatever the app language: it
  // exists so a Thai emergency responder can read a traveller's screen, and
  // the responder's language does not change when the traveller's does.
  const caption = bilingual ? thai : undefined;

  const palette = (() => {
    if (inverted) {
      return { bg: color.bg, fg: color.text, border: color.bg };
    }
    switch (variant) {
      case 'primary':
        // BRAND, not green. The primary button is "start something", and
        // green in this product means "a host verified this". A green Start
        // button teaches the traveller that green is just how buttons look,
        // and the Green Points figure loses the only thing it had. It was
        // orange for the same reason; the teal is the reference's, and the
        // measured white-on-brand pair comes from onFill.
        return pressed
          ? { bg: color.brandDeep, fg: onFill.brandDeep, border: 'transparent' }
          : { bg: color.brand, fg: onFill.brand, border: 'transparent' };
      case 'secondary':
        return { bg: pressed ? color.neutral200 : color.surface, fg: color.brand, border: color.neutral300 };
      case 'ghost':
        // A text link is the app speaking, so it is brand blue.
        return { bg: 'transparent', fg: color.brand, border: 'transparent' };
    }
  })();

  const trailing = busy
    ? <ActivityIndicator size="small" color={palette.fg} />
    : icon === null ? null : (icon ?? (variant === 'primary' ? <ArrowRight size={18} color={palette.fg} strokeWidth={2} /> : null));

  if (variant === 'ghost') {
    // A ghost with an icon and no label is an icon button - the camera tile on
    // the proof form. It used to render nothing at all: the icon was assembled
    // above and then never placed, so the tile was an empty 64px square with
    // no name for a screen reader.
    return (
      <Pressable
        onPress={onPress}
        disabled={locked}
        accessibilityRole="button"
        accessibilityState={{ disabled: locked, busy }}
        accessibilityLabel={accessibilityLabel ?? (caption ? `${label}. ${caption}` : text || undefined)}
        style={[{ paddingVertical: 4, paddingHorizontal: 4, alignSelf: 'flex-start' }, disabled && { opacity: layout.disabledOpacity }, style]}
      >
        {text ? <Heading size={13} colour={palette.fg}>{text}</Heading> : null}
        {trailing}
      </Pressable>
    );
  }

  // A caller may paint the button its own colour or corner. The face standing
  // in for the background has to be that same one.
  const own = StyleSheet.flatten(style) ?? {};
  const face: ViewStyle = {
    backgroundColor: own.backgroundColor ?? palette.bg,
    borderWidth: own.borderWidth ?? (variant === 'secondary' ? 1 : 0),
    borderColor: own.borderColor ?? palette.border,
  };

  return (
    <Pressable
      onPress={onPress}
      onLayout={shrink.onLayout}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      disabled={locked}
      accessibilityRole="button"
      accessibilityState={{ disabled: locked, busy }}
      accessibilityLabel={accessibilityLabel ?? (caption ? `${label}. ${caption}` : text)}
      style={[
        {
          height,
          flexDirection: 'row',
          alignItems: 'center',
          // Centred in a capsule, with the arrow beside the label.
          justifyContent: 'center',
          gap: 8,
          paddingHorizontal: 20,
          backgroundColor: palette.bg,
          borderWidth: variant === 'secondary' ? 1 : 0,
          borderColor: palette.border,
          borderRadius: radius.lg,
        },
        // Dim only when disabled. A busy button keeps its colour and shows a
        // spinner, so "working" never looks the same as "off".
        disabled && { opacity: layout.disabledOpacity },
        style,
        shrink.drawn && CLEAR_BUTTON,
      ]}
    >
      <ShrinkFace shrink={shrink} face={face} wheel={palette.fg} />
      <Animated.View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, opacity: shrink.wordsOpacity }}>
        <Heading size={16} colour={palette.fg}>{text}</Heading>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {caption ? <Thai always size={12} colour={palette.fg}>{caption}</Thai> : null}
          {/* The circle carries the wheel; a second one here would be two. */}
          {busy && !keepWords ? null : trailing}
        </View>
      </Animated.View>
    </Pressable>
  );
}

/** A 32x32 square icon button. Used for the push-screen back control. */
export function IconButton({
  children, onPress, size = 36, accessibilityLabel, inverted = false,
}: {
  children: React.ReactNode; onPress: () => void; size?: number; accessibilityLabel: string; inverted?: boolean;
}) {
  const [pressed, setPressed] = React.useState(false);
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      // 32px is below the 44px minimum touch target, so the hit area is
      // expanded rather than the control - the design's proportions hold and
      // the control is still reachable.
      hitSlop={8}
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: inverted ? 'rgba(255,255,255,0.45)' : '#CBE7F0',
        borderRadius: size / 2,
        backgroundColor: inverted
          ? (pressed ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.18)')
          : (pressed ? '#E2F5FA' : color.surface),
      }}
    >
      {children}
    </Pressable>
  );
}

/**
 * A wrapping tag chip. 1px divider border, uppercase 11px.
 *
 * `points` was called `accent`, and its one caller passes `isPointsRelated` -
 * so a tag meaning "you COULD earn points here" was rendering in the colour
 * that means a host already verified something. Gold: it is the game layer,
 * and it is a promise rather than a receipt.
 */
export function Tag({
  children, points = false,
}: { children: React.ReactNode; points?: boolean }) {
  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: points ? color.gold : color.divider,
        borderRadius: radius.sm,
        paddingVertical: 3,
        paddingHorizontal: 8,
      }}
    >
      <Body size={13} colour={points ? color.goldDeep : color.neutral700} style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.66, lineHeight: 14 }}>
        {children}
      </Body>
    </View>
  );
}
