/**
 * ChangChang's room: a window on the sea, a shelf, and whoever lives there.
 *
 * THE SHELF IS THE RECORD. It holds the newest nine things the traveller has
 * earned and nothing else, so an empty shelf is an honest one and no sample
 * item is ever put there to make a new room look lived in. The palm, the lamp
 * and the cushion came with the house, and none of them looks like something
 * that can be earned.
 *
 * ONE MODEL, THREE LOOKS. The bake in `media/mascots` is of ChangChang grown,
 * and no younger one exists. So an egg is an egg, a hatched one is the same
 * character standing smaller, and from grown upward it is full size. When
 * younger models are made they replace the scale here and nothing else moves.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { CHANGCHANG_STAGE_NAME, type ChangChangKeepsake, type ChangChangStage, type Greeter } from '@chivago/core';
import { photoUri } from '../../api/photos.ts';
import { inBrowser, mascotFile } from '../../components/greeter3d/this-machine.ts';
import { useGreeterVoice } from '../../components/greeter3d/voice.ts';
import { useReduceMotion } from '../../components/reduce-motion.ts';
import { t } from '../../i18n/locale.ts';
import { RoomPicture } from './RoomPicture.tsx';
import { ROOM } from './room-numbers.ts';
import { FADE_MS, ROOM_ASPECT } from './room-view.ts';

/** How tall the resident stands, where the window sill is 0.93. */
const STANDS: Record<ChangChangStage, number | null> = {
  egg: null, hatched: 0.82, grown: 1.2, knowsIsland: 1.2, guardian: 1.2,
};

type Room3D = typeof import('./Room3D.tsx')['Room3D'];

/** The room with depth, asked for only once the flat one has been painted: `GreeterScene` says why. */
function useDepth(): Room3D | null {
  const [room, setRoom] = React.useState<Room3D | null>(null);
  React.useEffect(() => {
    if (!inBrowser) return undefined;
    let alive = true;
    const outer = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        import('./Room3D.tsx')
          // A room that never arrives is not an error worth showing anybody.
          .then((m) => { if (alive) setRoom(() => m.Room3D); })
          .catch(() => {});
      });
    });
    return () => { alive = false; cancelAnimationFrame(outer); };
  }, []);
  return room;
}

export function RoomScene({ width, stage, keepsakes, greeter }: {
  width: number; stage: ChangChangStage; keepsakes: readonly ChangChangKeepsake[]; greeter: Greeter;
}) {
  const Depth = useDepth();
  const still = useReduceMotion();
  const speak = useGreeterVoice(greeter, still);
  const [live, setLive] = React.useState(false);
  const shelf = keepsakes.slice(0, ROOM.slots.length);
  const stands = STANDS[stage];
  return (
    <View
      accessible accessibilityRole="image" accessibilityLabel={`${t(greeter.name)}, ${t(CHANGCHANG_STAGE_NAME[stage])}`}
      style={{ width, height: Math.round(width * ROOM_ASPECT), overflow: 'hidden' }}
    >
      <RoomPicture width={width} keepsakes={shelf} greeter={greeter} stands={stands} covered={live} />
      {Depth ? (
        <View style={[StyleSheet.absoluteFill, { opacity: live ? 1 : 0, pointerEvents: live ? 'auto' : 'none' }, FADES]}>
          <Depth
            width={width} keepsakes={shelf} stands={stands} still={still}
            modelUri={photoUri(mascotFile(greeter))} onLive={setLive} onPerform={speak}
          />
        </View>
      ) : null}
    </View>
  );
}

/** Web only, where it is ever used: the flat room gives way to the deep one instead of being cut to it. */
const FADES = { transitionProperty: 'opacity', transitionDuration: `${FADE_MS}ms` } as object;
