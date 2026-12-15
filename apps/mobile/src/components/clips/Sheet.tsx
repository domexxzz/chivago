/** A panel that comes up from the foot of the screen, over a clip or the composer. */

import React from 'react';
import { Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { X } from 'lucide-react-native';

import { t } from '../../i18n/locale.ts';
import { color, gutter } from '../../theme/index.ts';
import { useReduceMotion } from '../reduce-motion.ts';
import { Heading } from '../Type.tsx';

/** How far below its place the panel starts. The shade behind it only fades: the two sliding together reads as a page. */
const RISE = 90;
const RISE_MS = 240;

export function Sheet({
  title, onClose, children,
}: { title: string; onClose: () => void; children: React.ReactNode }) {
  const still = useReduceMotion();
  const [rise] = React.useState(() => new Animated.Value(still ? 0 : RISE));
  React.useEffect(() => {
    if (still) { rise.setValue(0); return undefined; }
    const up = Animated.timing(rise, { toValue: 0, duration: RISE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' });
    up.start();
    return () => up.stop();
  }, [rise, still]);
  const close = t({ en: 'Close', th: 'ปิด', zh: '关闭' });
  return (
    <Modal visible transparent animationType={still ? 'none' : 'fade'} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center' }}>
        {/* The way out for a thumb. The cross says the same thing to a screen reader, so this one is not read twice. */}
        <Pressable onPress={onClose} accessible={false} aria-hidden tabIndex={-1} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(4,20,28,0.5)' }]} />
        <Animated.View style={{ width: '100%', maxWidth: 520, maxHeight: '78%', backgroundColor: '#FFFFFF', borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: 'hidden', transform: [{ translateY: rise }] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: gutter, paddingRight: 8, paddingTop: 10, paddingBottom: 6 }}>
            <View style={{ flex: 1 }}><Heading size={18}>{title}</Heading></View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={close} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <X size={22} color={color.text} />
            </Pressable>
          </View>
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
