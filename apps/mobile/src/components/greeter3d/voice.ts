import React from 'react';
import type { Greeter } from '@chivago/core';
import { photoUri } from '../../api/photos.ts';
import type { ClipName } from './choreography.ts';
import { inBrowser } from './this-machine.ts';

/**
 * ChangChang's voice, which plays ONLY on a tap and only when the tap
 * started the greeting - not when it jumps, not when it dances, and never
 * when the card first appears and greets by itself. Sound nobody asked for
 * on a home screen is the kind of thing people close an app over, and a
 * browser would refuse to play it unprompted anyway.
 *
 * One audio element, reused: a fresh one per tap stacks half a dozen
 * ChangChangs talking over each other if somebody taps quickly.
 */
export function useGreeterVoice(greeter: Greeter, still: boolean): (clip: ClipName) => void {
  const voice = React.useRef<HTMLAudioElement | null>(null);
  React.useEffect(() => () => { voice.current?.pause(); voice.current = null; }, []);
  return React.useCallback((clip) => {
    if (!inBrowser || clip !== 'greet' || still || !greeter.voice) return;
    if (!voice.current) {
      voice.current = new Audio(photoUri(greeter.voice));
      voice.current.preload = 'none';
    }
    voice.current.currentTime = 0;
    // A refusal is not worth a word: autoplay policy, a missing file and a
    // muted device all land here, and none of them is the traveller's
    // problem or something the card can do anything about.
    voice.current.play().catch(() => {});
  }, [greeter.voice, still]);
}
