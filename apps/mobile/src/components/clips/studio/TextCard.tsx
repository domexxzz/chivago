/** Words on a coloured card, written straight onto it. */

import React from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ROWS } from '../../../clips/studio/frame.ts';
import { CARD_WORDS_MAX, PAPERS, paperAt } from '../../../clips/studio/text-card.ts';
import { t } from '../../../i18n/locale.ts';
import { font } from '../../../theme/index.ts';
import { Wash } from './parts.tsx';

export function TextCard({ words, paper, room, onWords }: { words: string; paper: number; room: { above: number; below: number }; onWords: (words: string) => void }) {
  const { from, to, ink } = paperAt(paper);
  const size = words.length < 40 ? 34 : words.length < 100 ? 26 : 20;
  const input = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  return (
    <View style={StyleSheet.absoluteFill}>
      <Wash from={from} to={to} />
      {/* The box is only as tall as the words, so that they sit in the middle. Pressing anywhere else on the card still writes. */}
      <Pressable accessible={false} {...({ tabIndex: -1 } as object)} onPress={() => input.current?.focus()} style={{ position: 'absolute', left: 22, right: 22, top: room.above, bottom: room.below, justifyContent: 'center' }}>
        <TextInput
          ref={input} numberOfLines={linesOf(words, size)}
          value={words} onChangeText={onWords} multiline maxLength={CARD_WORDS_MAX}
          accessibilityLabel={t({ en: 'Words on the card', th: 'ข้อความบนการ์ด', zh: '卡片文字' })}
          placeholder={t({ en: 'Write something', th: 'พิมพ์สิ่งที่อยากบอก', zh: '写点什么' })} placeholderTextColor={ink}
          style={[{ width: '100%', maxHeight: '100%', textAlign: 'center', textAlignVertical: 'center', fontFamily: font.heading, fontSize: size, lineHeight: size * 1.5, color: ink }, Platform.OS === 'web' ? ({ outlineStyle: 'none', resize: 'none', fieldSizing: 'content' } as object) : null]}
        />
      </Pressable>
    </View>
  );
}

/** About how many lines, for a browser that cannot size a box to what is in it. */
const linesOf = (words: string, size: number): number =>
  Math.min(10, words.split('\n').reduce((lines, line) => lines + Math.max(1, Math.ceil((line.length * size * 0.5) / 330)), 0));

/** Seven papers, in the place the effects stand for the camera. */
export function PaperRow({ paper, children, onPaper }: { paper: number; children: React.ReactNode; onPaper: (paper: number) => void }) {
  const side = (papers: readonly number[]) => (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {papers.map((i) => {
        const { key, label, from, to } = paperAt(i);
        const on = paperAt(paper).key === key;
        return (
          <Pressable key={key} onPress={() => onPaper(i)} accessibilityRole="radio" aria-checked={on} accessibilityLabel={t({ en: `Paper: ${label.en}`, th: `พื้นสี${label.th}`, zh: `背景：${label.zh}` })} style={{ width: 36, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 32, height: 32, borderRadius: 16, padding: 2, borderWidth: 2, borderColor: on ? '#FFFFFF' : 'transparent' }}>
              <View style={{ flex: 1, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)' }}><Wash from={from} to={to} /></View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
  const all = PAPERS.map((_, i) => i);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t({ en: 'Paper', th: 'สีพื้น', zh: '背景' })} style={{ height: ROWS.wheel, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
      {side(all.slice(0, 3))}
      {children}
      {side(all.slice(3))}
    </View>
  );
}
