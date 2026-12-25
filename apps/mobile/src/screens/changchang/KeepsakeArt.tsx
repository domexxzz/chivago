/**
 * The things on ChangChang's shelf, drawn in a 32 by 32 box.
 *
 * Drawn rather than photographed, and said to be so on the screen: the item is
 * decoration, and the date, the place and the name beside it are the real part.
 */

import React from 'react';
import { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { KeepsakeKind } from '@chivago/core';

const ART: Record<KeepsakeKind, React.ReactNode> = {
  postcard: (
    <>
      <Rect x={3} y={9} width={26} height={19} rx={2.5} fill="#FFFFFF" stroke="#D7B58A" strokeWidth={1.2} />
      <Rect x={5.5} y={11.5} width={14} height={14} rx={1.5} fill="#8FD3E8" />
      <Path d="M5.5 21 q3.5 -3 7 0 q3.5 3 7 0 v4.5 h-14Z" fill="#2E86B0" />
      <Rect x={22} y={12} width={4.5} height={5.5} fill="#F26430" />
      <Path d="M22 21 h4.5 M22 24 h4.5" stroke="#B9A88C" strokeWidth={1.2} />
    </>
  ),
  stamp: (
    <>
      <Rect x={5} y={23} width={22} height={5} rx={2} fill="#8A5A2B" />
      <Path d="M11 23 q1 -5 2.5 -8 h5 q1.5 3 2.5 8Z" fill="#C98B4E" />
      <Circle cx={16} cy={10.5} r={5.5} fill="#A96F38" />
      <Circle cx={14.3} cy={9} r={1.5} fill="#D9A56C" />
    </>
  ),
  shoes: (
    <>
      <Path d="M3 26 v-9 q4 2.5 7 -1 l6 6 q5 0.5 5 4Z" fill="#0077B6" />
      <Rect x={3} y={25} width={18} height={3} rx={1.5} fill="#FFFFFF" />
      <Path d="M12 26 v-8 q4 2 6.5 -1 l5.5 5.5 q5 0.5 5 3.5Z" fill="#48A9C5" />
      <Rect x={12} y={25} width={17} height={3} rx={1.5} fill="#F5F9F9" />
      <Path d="M18 19.5 l2 -1.5 M20 21.5 l2 -1.5" stroke="#FFFFFF" strokeWidth={1.2} />
    </>
  ),
  plant: (
    <>
      <Path d="M16 20 C6 18 5 10 6 6 C13 7 16 12 16 20Z" fill="#3F9B63" />
      <Path d="M16 20 C26 18 27 11 26 8 C19 9 16 13 16 20Z" fill="#62B981" />
      <Path d="M16 20 C13 13 14 6 16 3 C18 6 19 13 16 20Z" fill="#25874C" />
      <Path d="M9 19 h14 l-2 9 h-10Z" fill="#D9804E" />
      <Rect x={8} y={18} width={16} height={3.5} rx={1.5} fill="#E89A68" />
    </>
  ),
  palace: (
    <>
      <Rect x={4} y={25} width={24} height={3} rx={1} fill="#C9A882" />
      <Path d="M8 16 v9 M13.3 16 v9 M18.7 16 v9 M24 16 v9" stroke="#FFFFFF" strokeWidth={2.2} />
      <Path d="M4 17 L16 8 L28 17Z" fill="#25874C" />
      <Path d="M10 11 L16 4.5 L22 11Z" fill="#3F9B63" />
      <Path d="M16 1.5 v4" stroke="#F5A623" strokeWidth={1.6} />
    </>
  ),
  plate: (
    <>
      <Circle cx={16} cy={17} r={11} fill="#FFFFFF" stroke="#8FC6DE" strokeWidth={1.6} />
      <Circle cx={16} cy={17} r={7.3} fill="#D9F3FA" />
      <Path d="M10.5 17 q4 -5 8.5 0 q-4.5 5 -8.5 0Z" fill="#F26430" />
      <Path d="M18.5 17 l4 -2.7 v5.4Z" fill="#F26430" />
      <Circle cx={12.8} cy={16.3} r={0.8} fill="#0E2A4F" />
    </>
  ),
  ticket: (
    <G rotation={-10} originX={16} originY={18}>
      <Path d="M3 11 h26 v4 a2.5 2.5 0 0 0 0 5 v4 h-26 v-4 a2.5 2.5 0 0 0 0 -5Z" fill="#FFD79A" />
      <Path d="M21 12 v11" stroke="#C98B1E" strokeWidth={1.2} strokeDasharray="1.5 1.5" />
      <Path d="M7 19 h10 l-2 3 h-6Z" fill="#004E64" />
      <Path d="M12 12.5 v5.5 h-3.5Z M13 13.5 v4.5 h3Z" fill="#0077B6" />
    </G>
  ),
  bottle: (
    <>
      <Rect x={13.5} y={3} width={5} height={4} rx={1} fill="#C98B4E" />
      <Path d="M13.8 7 h4.4 v4 q4.3 2 4.3 6 v9 q0 2 -2 2 h-9 q-2 0 -2 -2 v-9 q0 -4 4.3 -6Z" fill="#9FDCCB" stroke="#5FB39C" strokeWidth={1.1} />
      <Rect x={12} y={18} width={8} height={6} rx={1} fill="#FFFFFF" />
      <Ellipse cx={12.2} cy={15.5} rx={0.9} ry={2.2} fill="#FFFFFF" opacity={0.8} />
    </>
  ),
};

/** Goes inside an `Svg`. `size` is the box it is drawn into. */
export function KeepsakeArt({ kind, x = 0, y = 0, size = 32 }: {
  kind: KeepsakeKind; x?: number; y?: number; size?: number;
}) {
  return <G x={x} y={y} scale={size / 32}>{ART[kind]}</G>;
}
