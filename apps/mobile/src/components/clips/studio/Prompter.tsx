/** The words to read out, going up beside the lens. On the screen only. */

import React from 'react';
import { Platform, View } from 'react-native';

import { scrolled, type Pace } from '../../../clips/studio/prompter.ts';
import { Heading } from '../../Type.tsx';

const WINDOW = 132;
/** The clock that moves it ticks ten times a second. This fills in between. */
const SMOOTH = (Platform.OS === 'web' ? { transition: 'transform 120ms linear' } : {}) as object;

export function Prompter({ words, pace, ms }: { words: string; pace: Pace; ms: number }) {
  const [height, setHeight] = React.useState(0);
  return (
    <View style={{ height: WINDOW, borderRadius: 18, overflow: 'hidden', paddingHorizontal: 14, backgroundColor: 'rgba(4,20,28,0.5)', pointerEvents: 'none' }}>
      <View onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)} style={[{ paddingVertical: 10, transform: [{ translateY: -scrolled(ms, pace, height, WINDOW) }] }, SMOOTH]}>
        <Heading size={20} colour="#FFFFFF">{words}</Heading>
      </View>
    </View>
  );
}
