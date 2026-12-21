/**
 * The drawn island the way in opens on.
 *
 * It replaces a photograph in a box. The photograph was honest - licensed,
 * credited - and it was also still: three questions asked beneath a picture
 * that never moved, which is what made the first minute feel like a form.
 * This tells the same thing as a small scene that plays in: the sun comes up,
 * the island lifts out of the sea, the island's greeter pops up to ask the
 * questions (`GuideBubble` is its voice), and a boat sails one leg further across the water for every question
 * answered. The boat is the progress bar the eye actually follows.
 *
 * A DRAWING MAKES NO CLAIM. Rounded hills, a sun and a boat are the idea of
 * an island, not a picture of a particular beach, so nothing here can be the
 * app's first invented fact about Koh Sichang the way a stock photo could.
 * The greeter is the one real thing on stage, and it is ours.
 *
 * DECORATION, SO HIDDEN FROM A SCREEN READER. Everything the scene says is
 * also said in words on the sheet below it.
 *
 * Layers are separate views with an SVG each, so every movement is a
 * transform on a whole layer - the same rule `GreeterIdle` keeps, for the
 * same reason, and it behaves identically on a phone and in a browser.
 */

import React from 'react';
import { Animated, Image, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { greeterFor, type AreaKey } from '@chivago/core';
import { photoUri } from '../../api/photos.ts';
import { color } from '../../theme/index.ts';
import { GreeterIdle, NATIVE_DRIVER, useLoop } from '../GreeterIdle.tsx';
import { useReduceMotion } from '../reduce-motion.ts';
import { CURVE, popIn, useEntrance } from './entrance.ts';

/** The scene is drawn on this box and scaled to cover the stage. */
const VIEW = '0 0 400 300';
const FILL = StyleSheet.absoluteFill;

/** The greeter portrait's own aspect, 626 x 760, so the box is the character. */
const PORTRAIT_RATIO = 626 / 760;

/** How far the boat sails per answered question, as a share of the stage. */
const BOAT_LEG = 0.2;
/** Where the boat starts, as a share of the stage from the left. */
const BOAT_START = 0.44;
const BOAT_WIDTH = 54;
/** The water the boat keeps between itself and the right edge on the last question. */
const BOAT_MARGIN = 20;

/**
 * The whole voyage, in pixels: two legs, but never so far that the boat
 * leaves the stage. On a 375px phone two full legs (150px) ended the boat
 * 6px from the edge, rocking half out of the picture on the last question.
 */
export const boatVoyage = (width: number) =>
  Math.max(0, Math.min(width * BOAT_LEG * 2, width * (1 - BOAT_START) - BOAT_WIDTH - BOAT_MARGIN));

type LayerStyle = React.ComponentProps<typeof Animated.View>['style'];

function Layer({ style, children }: { style?: LayerStyle; children: React.ReactNode }) {
  return (
    <Animated.View style={[FILL, { pointerEvents: 'none' }, style]}>
      <Svg width="100%" height="100%" viewBox={VIEW} preserveAspectRatio="xMidYMax slice">
        {children}
      </Svg>
    </Animated.View>
  );
}

function Cloud({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${s})`} fill="#FFFFFF">
      <Circle cx="22" cy="20" r="16" />
      <Circle cx="44" cy="13" r="20" />
      <Circle cx="66" cy="21" r="14" />
      <Rect x="8" y="20" width="72" height="16" rx="8" />
    </G>
  );
}

export function IslandStage({ step, area, width }: { step: number; area: AreaKey; width: number }) {
  const still = useReduceMotion();

  // Played once, when the screen first opens.
  const sun = useEntrance(still, { duration: 2400, easing: CURVE.rise });
  const island = useEntrance(still, { delay: 250, duration: 1500, easing: CURVE.lift });
  const greeterIn = useEntrance(still, { delay: 700, duration: 650, easing: CURVE.spring });

  // Always moving, slowly, out of step with each other.
  const cloudA = useLoop(14000, still);
  const cloudB = useLoop(19000, still);
  const swell = useLoop(4600, still);
  const rock = useLoop(3000, still);

  // The boat's leg follows the step, forwards and back.
  const sail = React.useRef(new Animated.Value(step)).current;
  React.useEffect(() => {
    if (still) { sail.setValue(step); return undefined; }
    const run = Animated.timing(sail, { toValue: step, duration: 1100, easing: CURVE.glide, useNativeDriver: NATIVE_DRIVER });
    run.start();
    return () => run.stop();
  }, [sail, step, still]);

  const greeter = greeterFor(area);
  const out = (v: Animated.Value, a: number, b: number) =>
    v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [a, b, a] });

  return (
    <View
      style={[FILL, { overflow: 'hidden', backgroundColor: color.brand }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {/* Sky. */}
      <Layer>
        <Defs>
          <LinearGradient id="obSky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#0077B6" />
            <Stop offset="1" stopColor="#48CAE4" />
          </LinearGradient>
        </Defs>
        <Rect width="400" height="300" fill="url(#obSky)" />
      </Layer>

      {/* The sun, coming up behind the greeter like a spotlight. */}
      <Layer style={{ transform: [{ translateY: sun.interpolate({ inputRange: [0, 1], outputRange: [150, 0] }) }] }}>
        <Circle cx="130" cy="132" r="104" fill="#FFFFFF" opacity={0.08} />
        <Circle cx="130" cy="132" r="76" fill="#FFFFFF" opacity={0.12} />
        <Circle cx="130" cy="132" r="46" fill="#FFD166" />
      </Layer>

      {/*
        UNDER THE WORDMARK, NOT BEHIND IT. At y 52 this cloud drifted across
        the white "ChivarGo" on a 375px phone and took half of every letter
        with it. At 74 it passes below the header row and behind the greeter's
        hat, which is where a cloud reads as sky rather than as a smudge.
      */}
      <Layer style={{ transform: [{ translateX: out(cloudA, -14, 22) }] }}>
        <Cloud x={28} y={74} s={0.9} />
      </Layer>
      <Layer style={{ transform: [{ translateX: out(cloudB, 18, -16) }] }}>
        <Cloud x={300} y={34} s={0.6} />
      </Layer>

      {/* The island, lifting out of the water. */}
      <Layer
        style={{
          transformOrigin: 'bottom center',
          transform: [
            { translateY: island.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) },
            { scaleY: island.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) },
          ],
        }}
      >
        <Path d="M120 232 Q170 150 236 176 Q280 130 336 186 Q372 206 400 214 V250 H120Z" fill={color.accent700} />
        <Path d="M150 240 Q200 196 250 206 Q300 180 360 222 L380 250 H150Z" fill={color.accent500} />
        <Path d="M262 162 v-22" stroke={color.accent900} strokeWidth="3" strokeLinecap="round" />
        <Path d="M262 142 q-12 -2 -18 6 M262 142 q10 -6 18 2 M262 142 q-4 -10 -14 -10" stroke={color.accent700} strokeWidth="4" strokeLinecap="round" fill="none" />
      </Layer>

      {/* Sea, with a slow swell. */}
      <Layer style={{ transform: [{ translateX: out(swell, 0, -12) }] }}>
        <Path d="M-20 236 Q30 226 80 236 T180 236 T280 236 T380 236 T480 236 V300 H-20Z" fill="#48CAE4" />
        <Path d="M-20 252 Q30 244 80 252 T180 252 T280 252 T380 252 T480 252 V300 H-20Z" fill="#90E0EF" />
        <Path d="M-20 270 Q30 263 80 270 T180 270 T280 270 T380 270 T480 270 V300 H-20Z" fill="#CAF0F8" />
      </Layer>

      {/* The boat: one leg further across for every question answered. */}
      <Animated.View
        style={{
          position: 'absolute',
          bottom: '18%',
          left: `${BOAT_START * 100}%`,
          width: BOAT_WIDTH,
          height: 40,
          transform: [
            { translateX: sail.interpolate({ inputRange: [0, 2], outputRange: [0, boatVoyage(width)] }) },
            { rotate: out(rock, 0, 1).interpolate({ inputRange: [0, 1], outputRange: ['-3deg', '3deg'] }) },
          ],
        }}
      >
        <Svg width="100%" height="100%" viewBox="0 0 54 40">
          <Path d="M27 4 V28" stroke="#FFFFFF" strokeWidth="2" />
          <Path d="M29 6 L46 26 H29Z" fill="#FFFFFF" />
          <Path d="M25 10 L12 26 H25Z" fill="#FFF3D6" />
          <Path d="M4 28 H50 L44 36 H10Z" fill={color.accent2} />
        </Svg>
      </Animated.View>

      {/* The greeter, popping up to say hello, then breathing. */}
      {greeter ? (
        <Animated.View
          style={[
            {
              position: 'absolute', left: 10, bottom: 0,
              height: '74%', aspectRatio: PORTRAIT_RATIO, transformOrigin: 'bottom center',
            },
            popIn(greeterIn, 0.5),
          ]}
        >
          <GreeterIdle style={{ width: '100%', height: '100%' }}>
            <Image source={{ uri: photoUri(greeter.portrait) }} resizeMode="contain" style={{ width: '100%', height: '100%' }} />
          </GreeterIdle>
        </Animated.View>
      ) : null}
    </View>
  );
}
