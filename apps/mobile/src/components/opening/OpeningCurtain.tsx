/**
 * The title card the app opens with.
 *
 * The brand blue fills the screen; the ChivarGo mark lands in the middle,
 * slides aside as the name comes out from behind it, and then the whole blue
 * lifts away as three swells of sea, uncovering the first page. See
 * `timeline.ts` for the beats and why they are short.
 *
 * DECORATION, NOT CONTENT. A screen reader is told nothing about it: the name
 * it shows is the same name the page underneath already says, and a curtain
 * that announced itself would make a blind visitor wait for a logo. It never
 * holds the page back either - the page is rendered and live underneath from
 * the first frame; the curtain only covers it.
 *
 * TRANSFORMS AND OPACITY ONLY, so it runs on the native driver on a phone and
 * never asks the page underneath to lay itself out again.
 */

import React from 'react';
import { Animated, Image, Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { NATIVE_DRIVER } from '../GreeterIdle.tsx';
import { CURVE } from '../onboarding/entrance.ts';
import { useReduceMotion } from '../reduce-motion.ts';
import { Heading } from '../Type.tsx';
import mark from '../../../assets/chivago-mark.png';
import { OPENING, SKIP_LIFT_MS } from './timeline.ts';
import { CURTAIN_BLUE, NEAR_SWELL, SWELLS, WAVE_BOX } from './waves.ts';

/** How far the swells hang below the blue. */
const BAND = 110;
/** Space between the mark and the name. */
const GAP = 12;
/** The white plate the mark sits on: the mark's own blue vanishes on the brand blue. */
const PLATE = 84;
const MARK = { width: 62, height: 39 } as const;
const NAME_SIZE = 34;
/**
 * Until the name has been measured: far enough that it is out of sight behind
 * the mark whatever its real width turns out to be.
 */
const NAME_GUESS = 240;
/** Each swell drifts sideways a little as it rises, the furthest most. */
const DRIFT = [-36, 22, -10] as const;

const LAYERS = [
  ...SWELLS,
  { d: NEAR_SWELL, fill: CURTAIN_BLUE, opacity: 1 },
];

function timing(value: Animated.Value, duration: number, easing: (t: number) => number) {
  return Animated.timing(value, { toValue: 1, duration, easing, useNativeDriver: NATIVE_DRIVER });
}

export function OpeningCurtain({ onDone }: { onDone: () => void }) {
  const { height } = useWindowDimensions();
  const still = useReduceMotion();
  const markV = React.useRef(new Animated.Value(0)).current;
  const nameV = React.useRef(new Animated.Value(0)).current;
  const liftV = React.useRef(new Animated.Value(0)).current;
  const fadeV = React.useRef(new Animated.Value(1)).current;
  const [nameWidth, setNameWidth] = React.useState(NAME_GUESS);
  const running = React.useRef<Animated.CompositeAnimation | null>(null);
  const done = React.useRef(false);
  const doneRef = React.useRef(onDone);
  doneRef.current = onDone;

  const finish = React.useCallback(() => {
    if (done.current) return;
    done.current = true;
    doneRef.current();
  }, []);

  const play = React.useCallback((run: Animated.CompositeAnimation) => {
    running.current?.stop();
    running.current = run;
    run.start(({ finished }) => { if (finished) finish(); });
  }, [finish]);

  React.useEffect(() => {
    if (still) {
      markV.setValue(1);
      nameV.setValue(1);
      play(Animated.sequence([
        Animated.delay(OPENING.stillHold),
        Animated.timing(fadeV, { toValue: 0, duration: OPENING.stillFade, useNativeDriver: NATIVE_DRIVER }),
      ]));
    } else {
      play(Animated.parallel([
        Animated.sequence([Animated.delay(OPENING.markIn.at), timing(markV, OPENING.markIn.for, CURVE.spring)]),
        Animated.sequence([Animated.delay(OPENING.nameOut.at), timing(nameV, OPENING.nameOut.for, CURVE.glide)]),
        Animated.sequence([Animated.delay(OPENING.lift.at), timing(liftV, OPENING.lift.for, CURVE.lift)]),
      ]));
    }
    return () => running.current?.stop();
  }, [still, markV, nameV, liftV, fadeV, play]);

  /** A tap anywhere: up it goes, from wherever it had got to. */
  const skip = () => {
    if (done.current) return;
    markV.setValue(1);
    nameV.setValue(1);
    play(still
      ? Animated.timing(fadeV, { toValue: 0, duration: OPENING.stillFade, useNativeDriver: NATIVE_DRIVER })
      : timing(liftV, SKIP_LIFT_MS, CURVE.lift));
  };

  const travel = height + BAND;
  const markStart = (nameWidth + GAP) / 2;

  return (
    <Animated.View
      testID="opening-curtain"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={{
        position: 'absolute', top: 0, left: 0, right: 0, height: travel,
        zIndex: 1000, elevation: 1000,
        opacity: fadeV,
        transform: [{ translateY: liftV.interpolate({ inputRange: [0, 1], outputRange: [0, -travel] }) }],
      }}
    >
      <Pressable testID="opening-curtain-skip" onPress={skip} style={{ height, backgroundColor: CURTAIN_BLUE, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={{ flexDirection: 'row', alignItems: 'center', opacity: liftV.interpolate({ inputRange: [0, 0.45], outputRange: [1, 0], extrapolate: 'clamp' }) }}>
          <Animated.View
            style={{
              width: PLATE, height: PLATE, borderRadius: PLATE / 2, backgroundColor: '#FFFFFF',
              alignItems: 'center', justifyContent: 'center', zIndex: 2,
              opacity: markV.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
              transform: [
                { translateX: nameV.interpolate({ inputRange: [0, 1], outputRange: [markStart, 0] }) },
                { scale: markV.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) },
              ],
            }}
          >
            <Image source={mark} style={MARK} resizeMode="contain" />
          </Animated.View>
          {/*
            The name comes out from behind the mark: clipped, and slid its own
            length. THE CLIP SIZES ITSELF TO THE NAME and measures what it got.
            It used to be given a width measured off a hidden copy, with the
            name held to one line - and on a phone that copy was measured
            before the heading font arrived, so the name came out as "Chiva…".
            Nothing here may cut the name short: no set width, no line limit.
          */}
          <View
            testID="opening-name-clip"
            style={{ marginLeft: GAP, overflow: 'hidden', flexShrink: 0 }}
            onLayout={(e) => setNameWidth(Math.ceil(e.nativeEvent.layout.width))}
          >
            <Animated.View
              style={{
                opacity: nameV.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }),
                transform: [{ translateX: nameV.interpolate({ inputRange: [0, 1], outputRange: [-(nameWidth + GAP), 0] }) }],
              }}
            >
              <Heading size={NAME_SIZE} colour="#FFFFFF" tracking={-0.5}>ChivarGo</Heading>
            </Animated.View>
          </View>
        </Animated.View>
      </Pressable>

      {/* The sea it carries off: the swells hang upside down from the blue. */}
      <View style={{ height: BAND, overflow: 'hidden' }} pointerEvents="none">
        {LAYERS.map((swell, i) => (
          <Animated.View
            key={swell.d}
            style={{
              position: 'absolute', top: 0, left: -40, right: -40, height: BAND,
              transform: [
                { translateX: liftV.interpolate({ inputRange: [0, 1], outputRange: [0, DRIFT[i] ?? 0] }) },
                { scaleY: -1 },
              ],
            }}
          >
            <Svg width="100%" height="100%" viewBox={`0 0 ${WAVE_BOX.width} ${WAVE_BOX.height}`} preserveAspectRatio="none">
              <Path d={swell.d} fill={swell.fill} fillOpacity={swell.opacity} />
            </Svg>
          </Animated.View>
        ))}
      </View>
    </Animated.View>
  );
}
