/**
 * The island's greeter, in whichever dimension this platform can draw it.
 *
 * On a phone, and in the node harness: the painted portrait, breathing. On the
 * web: the same character as a live model, fetched after the screen has been
 * painted, dropped in over the portrait when it arrives.
 *
 * THE PORTRAIT IS NOT A PLACEHOLDER, and this is the same decision
 * `CreatureScene` writes up at length: the thing to put in the space where
 * the mascot goes is the mascot. A spinner, a grey box or an empty frame all
 * say "something is loading" to a developer and "broken" to everyone else,
 * and the first open - the one at a pitch, on a projector, on hotel wifi - is
 * the open where that matters most. The portrait is a render of the very same
 * model, so the swap changes the dimension and not the character.
 *
 * `import()` from an effect behind two animation frames, not `React.lazy`:
 * lazy starts its import during render and suspends the first commit, which
 * puts the screen's first paint behind ~700 KB of three.js and a megabyte of
 * mascot. The first frame fires before the paint that follows this commit,
 * the second after it - which is how you say AFTER THE BROWSER HAS ACTUALLY
 * PAINTED in a language that has no such event.
 */

import React from 'react';
import { Image, View, useWindowDimensions } from 'react-native';
import type { Greeter } from '@chivago/core';
import { photoUri } from '../api/photos.ts';
import { GreeterIdle } from './GreeterIdle.tsx';
import { inBrowser, mascotFile } from './greeter3d/this-machine.ts';
import { useGreeterVoice } from './greeter3d/voice.ts';
import { useReduceMotion } from './reduce-motion.ts';

type RoomComponent = typeof import('./greeter3d/Greeter3D.tsx')['Greeter3D'];

function useRoom(wanted: boolean): RoomComponent | null {
  const [room, setRoom] = React.useState<RoomComponent | null>(null);
  React.useEffect(() => {
    if (!wanted || !inBrowser) return undefined;
    let alive = true;
    const outer = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        import('./greeter3d/Greeter3D.tsx')
          // A room that never arrives is not an error worth showing anybody.
          .then((m) => { if (alive) setRoom(() => m.Greeter3D); })
          .catch(() => {});
      });
    });
    return () => { alive = false; cancelAnimationFrame(outer); };
  }, [wanted]);
  return room;
}

export function GreeterScene({
  greeter, label, height: fixedHeight, onTap, onLive,
}: {
  greeter: Greeter;
  /** Spoken name of what is on screen, e.g. "ChangChang, a travelling squirrel". */
  label: string;
  /** Override the measured height, for a card that has its own idea of one. */
  height?: number;
  onTap?: () => void;
  /**
   * Called when the live model arrives, and again if it never does.
   *
   * The card above wants to invite a tap, and only something that answers a
   * tap deserves the invitation - the painted portrait does not. This is the
   * only place that knows which of the two is on screen.
   */
  onLive?: (live: boolean) => void;
}) {
  const { width } = useWindowDimensions();
  const still = useReduceMotion();
  const Room = useRoom(inBrowser);

  const speak = useGreeterVoice(greeter, still);
  React.useEffect(() => { onLive?.(Room !== null && !still); }, [Room, still, onLive]);

  // Taller on a wide screen, where there is room; a phone gets close to square.
  const height = fixedHeight ?? Math.round(Math.min(340, Math.max(230, width * 0.58)));

  if (Room) {
    return (
      <View style={{ height, justifyContent: 'center' }}>
        <Room
          greeter={greeter}
          modelUri={photoUri(mascotFile(greeter))}
          height={height}
          label={label}
          still={still}
          onTap={(clip) => { speak(clip); onTap?.(); }}
        />
      </View>
    );
  }

  return (
    <View style={{ height, alignItems: 'center', justifyContent: 'flex-end' }}>
      {/*
        The same idle the header mark runs, at full strength: this one has a
        card to itself and nothing beside it to disturb.
      */}
      <GreeterIdle>
        <Image
          source={{ uri: photoUri(greeter.portrait) }}
          // The render is 626 x 760 with its alpha trimmed to the character,
          // so the box is the character and `contain` cannot letterbox it.
          style={{ width: Math.round(height * 0.83), height }}
          resizeMode="contain"
          accessibilityLabel={label}
          accessible
        />
      </GreeterIdle>
    </View>
  );
}
