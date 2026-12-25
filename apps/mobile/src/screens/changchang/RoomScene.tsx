/**
 * ChangChang's room: a window on the sea, a shelf, and whoever lives there.
 *
 * THE SHELF IS THE RECORD. It holds the newest nine things the traveller has
 * earned and nothing else, so an empty shelf is an honest one and no sample
 * item is ever drawn to make a new room look lived in.
 *
 * ONE MODEL, THREE LOOKS. The bake in `media/mascots` is of ChangChang grown,
 * and no younger one exists. So an egg is drawn, a hatched one is the same
 * character standing smaller, and from grown upward it is full size. When
 * younger models are made they replace the scale here and nothing else moves.
 */

import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import {
  CHANGCHANG_STAGE_NAME, type ChangChangKeepsake, type ChangChangStage, type Greeter,
} from '@chivago/core';
import { GreeterIdle } from '../../components/GreeterIdle.tsx';
import { GreeterScene } from '../../components/GreeterScene.tsx';
import { t } from '../../i18n/locale.ts';
import { KeepsakeArt } from './KeepsakeArt.tsx';

/** The room is drawn in this box and scaled to the width it is given. */
const BOX = { width: 390, height: 350 } as const;
const SHELF = { x: 250, width: 126, tops: [104, 172, 240], perRow: 3, item: 34 } as const;
const SHELF_HOLDS = SHELF.tops.length * SHELF.perRow;

/** How tall the resident stands, as a share of the room. */
const STANDS: Record<ChangChangStage, number> = {
  egg: 0.40, hatched: 0.50, grown: 0.74, knowsIsland: 0.74, guardian: 0.74,
};

export function RoomScene({ width, stage, keepsakes, greeter }: {
  width: number; stage: ChangChangStage; keepsakes: readonly ChangChangKeepsake[]; greeter: Greeter;
}) {
  const height = Math.round((width / BOX.width) * BOX.height);
  const tall = Math.round(height * STANDS[stage]);
  const label = `${t(greeter.name)}, ${t(CHANGCHANG_STAGE_NAME[stage])}`;
  return (
    <View style={{ width, height, overflow: 'hidden', backgroundColor: '#FBEFDD' }}>
      <Svg width={width} height={height} viewBox={`0 0 ${BOX.width} ${BOX.height}`} accessible={false}>
        <Walls />
        <SeaWindow />
        <Shelf keepsakes={keepsakes.slice(0, SHELF_HOLDS)} />
      </Svg>
      {/* As wide as the room and slid left, not cut to the resident: a narrower one shows the edge of the model's own shadow as a line on the floor. */}
      <View style={{ position: 'absolute', left: -Math.round(width * 0.17), bottom: Math.round(height * 0.05), width, height: tall }}>
        {stage === 'egg'
          ? <Egg height={tall} label={label} />
          : <GreeterScene greeter={greeter} label={label} height={tall} />}
      </View>
    </View>
  );
}

function Walls() {
  return (
    <>
      <Defs>
        <LinearGradient id="ccWall" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFF6E8" />
          <Stop offset="1" stopColor="#F8E3C5" />
        </LinearGradient>
        <LinearGradient id="ccSky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#8FD3E8" />
          <Stop offset="1" stopColor="#D9F3FA" />
        </LinearGradient>
      </Defs>
      <Rect width={BOX.width} height={262} fill="url(#ccWall)" />
      <Rect y={262} width={BOX.width} height={88} fill="#DDB98A" />
      <Rect y={257} width={BOX.width} height={7} fill="#C79E6E" />
      <Path d="M0 288 H390 M0 318 H390 M70 264 V288 M210 264 V288 M330 264 V288 M130 288 V318 M280 288 V318 M50 318 V350 M200 318 V350" stroke="#CBA373" strokeWidth={1.2} />
      <Ellipse cx={129} cy={318} rx={104} ry={19} fill="#0077B6" opacity={0.18} />
      <Ellipse cx={129} cy={318} rx={88} ry={14} fill="#FFFFFF" opacity={0.35} />
    </>
  );
}

function SeaWindow() {
  return (
    <G>
      <Rect x={22} y={34} width={176} height={132} rx={12} fill="#FFFFFF" />
      <Rect x={30} y={42} width={160} height={116} rx={7} fill="url(#ccSky)" />
      <Circle cx={158} cy={68} r={13} fill="#FFE2A8" />
      <Path d="M30 122 q20 -26 46 -18 q18 -20 40 -2 q14 8 22 20Z" fill="#62B981" />
      <Path d="M92 104 v-20 h7 v20Z" fill="#FFFFFF" />
      <Path d="M92 90 h7 v5 h-7Z M90 84 h11 l-5.5 -7Z" fill="#F26430" />
      <Rect x={30} y={120} width={160} height={38} fill="#2E86B0" />
      <Path d="M30 130 q10 -5 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0" stroke="#8FD3E8" strokeWidth={2} fill="none" />
      <Path d="M44 145 q10 -5 20 0 t20 0 t20 0 t20 0 t20 0 t20 0" stroke="#5FB4D6" strokeWidth={2} fill="none" />
      <Path d="M110 42 V158 M30 100 H190" stroke="#FFFFFF" strokeWidth={5} />
      <Rect x={15} y={163} width={190} height={9} rx={4} fill="#D7B58A" />
    </G>
  );
}

function Shelf({ keepsakes }: { keepsakes: readonly ChangChangKeepsake[] }) {
  const slot = SHELF.width / SHELF.perRow;
  return (
    <G>
      {SHELF.tops.map((y) => (
        <G key={y}>
          <Rect x={SHELF.x - 6} y={y} width={SHELF.width + 12} height={8} rx={4} fill="#C79E6E" />
          <Rect x={SHELF.x + 6} y={y + 8} width={6} height={9} rx={2} fill="#B0875A" />
          <Rect x={SHELF.x + SHELF.width - 12} y={y + 8} width={6} height={9} rx={2} fill="#B0875A" />
        </G>
      ))}
      {keepsakes.map((item, i) => (
        <KeepsakeArt
          key={item.id}
          kind={item.kind}
          size={SHELF.item}
          x={SHELF.x + (i % SHELF.perRow) * slot + (slot - SHELF.item) / 2}
          y={SHELF.tops[Math.floor(i / SHELF.perRow)]! - SHELF.item + 4}
        />
      ))}
    </G>
  );
}

/** An egg already wearing the hat. ChangChang had the hat first. */
function Egg({ height, label }: { height: number; label: string }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ height, alignItems: 'center' }}>
      <GreeterIdle amount={0.8}>
        <Svg width={Math.round(height * 0.86)} height={height} viewBox="0 0 120 140">
          <Ellipse cx={60} cy={132} rx={38} ry={7} fill="#8A5A2B" opacity={0.28} />
          <Path d="M60 26 C88 26 102 66 102 90 C102 116 84 132 60 132 C36 132 18 116 18 90 C18 66 32 26 60 26Z" fill="#FFFDF7" />
          <Path d="M84 40 C97 56 102 76 102 90 C102 116 84 132 60 132 C54 132 49 131 44 129 C76 128 92 104 84 40Z" fill="#F0DFC4" opacity={0.75} />
          <Path d="M19 84 q10 -9 20.5 0 t20.5 0 t20.5 0 t20.5 0 l0.5 12 q-10.5 9 -21 0 t-20.5 0 t-20.5 0 t-20.5 0Z" fill="#48A9C5" />
          <Circle cx={42} cy={112} r={4.5} fill="#F26430" />
          <Circle cx={66} cy={118} r={4.5} fill="#F5A623" />
          <Circle cx={86} cy={108} r={4} fill="#F26430" />
          <Path d="M34 38 q2 -28 26 -28 q24 0 26 28Z" fill="#0077B6" />
          <Path d="M33 30 h54 v8 h-54Z" fill="#FFFFFF" />
          <Path d="M20 45 q4 -10 40 -10 q36 0 40 10 q-10 6 -40 6 q-30 0 -40 -6Z" fill="#005F92" />
        </Svg>
      </GreeterIdle>
    </View>
  );
}
