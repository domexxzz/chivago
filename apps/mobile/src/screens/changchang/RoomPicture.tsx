/**
 * The room before it has depth, and on every machine that cannot give it any.
 *
 * The same photographs the 3D room is made of, laid flat where they were
 * taken: nothing is downloaded twice, and when the 3D arrives over this the
 * walls do not jump.
 */

import React from 'react';
import { Image, View, type DimensionValue } from 'react-native';
import type { ChangChangKeepsake, Greeter } from '@chivago/core';
import { photoUri } from '../../api/photos.ts';
import { GreeterIdle } from '../../components/GreeterIdle.tsx';
import { KEEPSAKE_PICTURES, ROOM_PICTURES } from './room-pictures.ts';
import { ROOM } from './room-numbers.ts';
import { OUTSIDE, ROOM_ASPECT, layerBox, onFrame, seaBox, slotBox, type Box } from './room-view.ts';

const share = (v: number): DimensionValue => `${v * 100}%`;

function Laid({ path, box }: { path: string; box: Box }) {
  return (
    <Image
      source={{ uri: photoUri(path) }} resizeMode="stretch" accessible={false}
      style={{ position: 'absolute', left: share(box.left), top: share(box.top), width: share(box.width), height: share(box.height) }}
    />
  );
}

/** The painted portrait is 626 by 760, cut to the character. */
const PORTRAIT_SHAPE = 626 / 760;
/**
 * The live ChangChang has toes nearer the door than the middle of the rug, so
 * they stand lower on the picture and look larger than their height alone says.
 * Measured off both, so that nothing jumps when one takes over from the other.
 */
const NEARER = { larger: 1.125, lower: 0.066, aside: 0.02 } as const;

export function RoomPicture({ width, keepsakes, greeter, stands, covered }: {
  width: number; keepsakes: readonly ChangChangKeepsake[]; greeter: Greeter;
  /** How tall the resident is, in the room's own measure; null while it is an egg. */
  stands: number | null;
  /** The 3D room is drawn over this one. */
  covered: boolean;
}) {
  const height = width * ROOM_ASPECT;
  const feet = onFrame(ROOM.stand);
  const tall = stands === null ? 0 : stands * NEARER.larger / (ROOM.frame[3] - ROOM.frame[2]) * height;
  const under = stands === null ? 0 : (1 - feet.y - NEARER.lower * stands) * height;
  return (
    <View style={{ width, height, backgroundColor: OUTSIDE }}>
      <Laid path={ROOM_PICTURES.sea} box={seaBox()} />
      <Laid path={ROOM_PICTURES.shell} box={layerBox('shell')} />
      <Laid path={ROOM_PICTURES.cushion} box={layerBox('cushion')} />
      <Laid path={ROOM_PICTURES.near} box={layerBox('near')} />
      {keepsakes.map((item, i) => <Laid key={item.id} path={KEEPSAKE_PICTURES[item.kind]} box={slotBox(i)} />)}
      <Laid path={ROOM_PICTURES.front} box={layerBox('front')} />
      {stands === null ? (
        <>
          <Laid path={ROOM_PICTURES.nest} box={layerBox('nest')} />
          <Laid path={ROOM_PICTURES.egg} box={layerBox('egg')} />
          <Laid path={ROOM_PICTURES.rim} box={layerBox('rim')} />
        </>
      ) : (
        <View style={{ position: 'absolute', left: (feet.x + NEARER.aside) * width - (tall * PORTRAIT_SHAPE) / 2, bottom: under }}>
          <GreeterIdle amount={0.8} resting={covered}>
            <Image source={{ uri: photoUri(greeter.portrait) }} resizeMode="contain" accessible={false} style={{ width: tall * PORTRAIT_SHAPE, height: tall }} />
          </GreeterIdle>
        </View>
      )}
    </View>
  );
}
