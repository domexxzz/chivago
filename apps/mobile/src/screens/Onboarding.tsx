/**
 * Onboarding - three taps to a wellness profile.
 *
 * The answers weight the Healthy Score (see @chivago/core healthy-score.ts) and
 * seed the quest feed. Skippable; everything is re-editable later.
 *
 * PDPA: the consent line sits on the screen that switches these features on,
 * not buried in settings, and the notice VERSION is recorded with the answer so
 * we can prove what was agreed to.
 */

import React from 'react';
import { Animated, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Check, ChevronLeft } from 'lucide-react-native';
import { areaByKey, DEFAULT_AREA, greeterFor, strings, type ActivityKey, type PurposeKey, type WatchKey } from '@chivago/core';
import { color, onFill, radius, shadow } from '../theme/index.ts';
import { Body, Heading, Label } from '../components/Type.tsx';
import { Button } from '../components/Button.tsx';
import { NATIVE_DRIVER } from '../components/GreeterIdle.tsx';
import { GuideBubble } from '../components/onboarding/GuideBubble.tsx';
import { IslandStage } from '../components/onboarding/IslandStage.tsx';
import { CURVE, slideUp, useEntrance } from '../components/onboarding/entrance.ts';
import { useReduceMotion } from '../components/reduce-motion.ts';
import { t } from '../i18n/locale.ts';

/** The stage takes this share of the screen, within these bounds. */
const STAGE_SHARE = 0.38;
const STAGE_MIN = 210;
const STAGE_MAX = 330;
/** Each answer arrives this long after the one above it. */
const OPTION_STAGGER_MS = 55;

/**
 * Three bars, like a story: done ones full, the current one filling, the rest
 * empty. Filled up to AND INCLUDING the current step, as the old bars were.
 */
function StoryBars({ step, still }: { step: number; still: boolean }) {
  const fill = useEntrance(still, { duration: 700 }, step);
  return (
    <View style={{ flexDirection: 'row', gap: 6, width: 168 }}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ flex: 1, height: 7, borderRadius: radius.lg, backgroundColor: 'rgba(255,255,255,0.32)', overflow: 'hidden' }}>
          {i <= step ? (
            <Animated.View
              style={{
                height: '100%', borderRadius: radius.lg, backgroundColor: '#FFD166',
                transformOrigin: 'left center',
                transform: [{ scaleX: i < step ? 1 : fill }],
              }}
            />
          ) : null}
        </View>
      ))}
    </View>
  );
}

function OptionRow({
  label, on, multi, index, still, onPress,
}: { label: string; on: boolean; multi: boolean; index: number; still: boolean; onPress: () => void }) {
  const enter = useEntrance(still, { delay: 120 + index * OPTION_STAGGER_MS, duration: 450 });
  // The mark lands with a small bounce when it is ticked, so a tap is felt.
  const mark = React.useRef(new Animated.Value(1)).current;
  const was = React.useRef(on);
  React.useEffect(() => {
    if (on && !was.current && !still) {
      mark.setValue(0.55);
      Animated.spring(mark, { toValue: 1, friction: 4, tension: 220, useNativeDriver: NATIVE_DRIVER }).start();
    }
    was.current = on;
  }, [on, still, mark]);

  return (
    <Animated.View style={slideUp(enter, 18)}>
      <Pressable
        onPress={onPress}
        accessibilityRole={multi ? 'checkbox' : 'radio'}
        accessibilityState={{ checked: on }}
        accessibilityLabel={label}
        style={({ pressed }) => [
          shadow.card,
          {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginTop: 8,
            paddingVertical: 11,
            paddingHorizontal: 14,
            borderRadius: radius.md,
            borderWidth: 1,
            // A choice is the traveller's, so it is brand - not the
            // evidence green, which it was.
            borderColor: on ? color.brand : '#DCEFF5',
            backgroundColor: on ? color.brandSoft : color.surface,
            transform: [{ scale: pressed && !still ? 0.98 : 1 }],
          },
        ]}
      >
        <View style={{ flex: 1 }}>
          <Heading size={16}>{label}</Heading>
        </View>
        {/*
          The shape says how many you may pick, before you tap one: a
          square that checks when you choose several, a circle that fills
          when you choose exactly one. They were both circles-with-a-tick,
          so a multi-select read as a radio and a chooser could not tell
          "pick any" from "pick one" until they tried.
        */}
        <Animated.View
          style={{
            width: 24,
            height: 24,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 2,
            borderColor: on ? color.brand : color.neutral400,
            backgroundColor: on && multi ? color.brand : 'transparent',
            borderRadius: multi ? 6 : radius.lg,
            transform: [{ scale: mark }],
          }}
        >
          {on
            ? (multi
              ? <Check size={14} color={onFill.brand} strokeWidth={3} />
              : <View style={{ width: 12, height: 12, borderRadius: radius.lg, backgroundColor: color.brand }} />)
            : null}
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

type StepAnswer = PurposeKey[] | ActivityKey[] | WatchKey[];

const STEPS = [
  {
    title: strings.onboarding.q1,
    cta: strings.onboarding.continueCta,
    multi: true,
    options: Object.entries(strings.onboarding.purposes) as [PurposeKey, { en: string; th: string }][],
  },
  {
    title: strings.onboarding.q2,
    cta: strings.onboarding.continueCta,
    // Activity level is single-select: "gentle" and "full days" are mutually
    // exclusive, and letting both through makes the weighting meaningless.
    multi: false,
    options: Object.entries(strings.onboarding.activities) as [ActivityKey, { en: string; th: string }][],
  },
  {
    title: strings.onboarding.q3,
    cta: strings.onboarding.enterCta,
    multi: true,
    options: Object.entries(strings.onboarding.watch) as [WatchKey, { en: string; th: string }][],
  },
] as const;

export function OnboardingScreen({
  onFinish,
}: {
  onFinish: (answers: {
    purposes: PurposeKey[]; activity: ActivityKey | null; watch: WatchKey[];
  }) => void;
}) {
  const [step, setStep] = React.useState(0);
  const [picks, setPicks] = React.useState<Record<number, string[]>>({});

  const current = STEPS[step]!;
  const selected = picks[step] ?? [];

  const toggle = (key: string) => {
    setPicks((p) => {
      const cur = p[step] ?? [];
      if (!current.multi) return { ...p, [step]: cur.includes(key) ? [] : [key] };
      return {
        ...p,
        [step]: cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key],
      };
    });
  };

  const finish = () => {
    onFinish({
      purposes: (picks[0] ?? []) as PurposeKey[],
      activity: ((picks[1] ?? [])[0] ?? null) as ActivityKey | null,
      watch: (picks[2] ?? []) as WatchKey[],
    });
  };

  const next = () => (step < 2 ? setStep(step + 1) : finish());

  /*
    The way in used to open on a photograph in a box, then three questions
    that simply sat there. It reads now as a short story: a drawn island
    plays in above (see `IslandStage` for why a drawing and not a picture),
    the sheet rises over it, and each question slides in with its answers
    following one by one. Nothing in it is decoration only - the bars and the
    boat both say how far along you are.
  */
  const still = useReduceMotion();
  const guide = greeterFor(DEFAULT_AREA);
  const { width, height } = useWindowDimensions();
  const stageHeight = Math.round(Math.min(STAGE_MAX, Math.max(STAGE_MIN, height * STAGE_SHARE)));
  const sheetIn = useEntrance(still, { delay: 350, duration: 650 });
  const question = useEntrance(still, { duration: 500 }, step);
  const cta = useEntrance(still, { delay: 260, duration: 500, easing: CURVE.spring }, step);

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <View style={{ height: stageHeight }}>
        <IslandStage step={step} area={DEFAULT_AREA} width={width} />
        <View style={{ position: 'absolute', left: 20, right: 20, top: 16, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ gap: 10 }}>
            <StoryBars step={step} still={still} />
            <Heading
              size={26}
              tracking={-0.6}
              colour={onFill.brand}
              // A soft shadow so the wordmark holds against anything the sky
              // puts behind it, on a stage of any width.
              style={{ textShadowColor: 'rgba(0,40,70,0.45)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 }}
            >
              ChivarGo
            </Heading>
          </View>
          {/*
            THE PLACE BESIDE THE WORDMARK IS READ, NOT TYPED. This said "Koh
            Samui" from the pilot until the day the pilot moved, and the first
            screen of the app then named the wrong island to everyone who
            opened it - including anyone being shown the app. It follows
            DEFAULT_AREA now, so moving the pilot moves this line with it.
          */}
          {/*
            A DARK GLASS, NOT A LIGHT ONE. The chip was white at 18% under
            white letters, so the cloud that drifts through this corner of the
            sky turned the island's name white-on-white for half of every pass.
          */}
          <View style={{ marginTop: 22, backgroundColor: 'rgba(0,40,70,0.35)', borderRadius: radius.lg, paddingVertical: 4, paddingHorizontal: 10 }}>
            <Label size={10} tracking={0.14} colour={onFill.brand}>{t(areaByKey(DEFAULT_AREA).name)}</Label>
          </View>
        </View>
        {guide ? <GuideBubble greeter={guide} step={step} question={t(current.title)} /> : null}
      </View>

      <Animated.View
        style={[
          {
            flex: 1, marginTop: -28, backgroundColor: color.surface,
            borderTopLeftRadius: 28, borderTopRightRadius: 28,
            paddingHorizontal: 24, paddingTop: 20, paddingBottom: 22,
          },
          slideUp(sheetIn, 60),
        ]}
      >
        <Animated.View key={step} style={slideUp(question, 46)}>
          {/*
            A step you cannot leave is a wrong answer you cannot fix. The back
            control appears from step two on - there is nowhere to go back to
            from the first - and returns to the previous step with its picks
            intact.
          */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {step > 0 ? (
              <Pressable
                onPress={() => setStep(step - 1)}
                accessibilityRole="button"
                accessibilityLabel={t({ en: 'Back', th: 'ย้อนกลับ', zh: '返回' })}
                hitSlop={10}
                style={{ marginLeft: -4, padding: 2 }}
              >
                <ChevronLeft size={18} color={color.brand} strokeWidth={2.5} />
              </Pressable>
            ) : null}
            <Label size={11} tracking={0.14} colour={color.brand}>
              {t(strings.onboarding.step(step + 1))}
            </Label>
          </View>
          {/* The greeter asks it, when the area has one; otherwise the sheet does. */}
          {guide ? null : <Heading size={26} tracking={-0.6} style={{ marginTop: 6 }}>{t(current.title)}</Heading>}
        </Animated.View>

        <ScrollView style={{ flex: 1, marginTop: 10 }} showsVerticalScrollIndicator={false}>
          {current.options.map(([key, copy], i) => (
            <OptionRow
              key={`${step}-${key}`}
              label={t(copy)}
              on={selected.includes(key)}
              multi={current.multi}
              index={i}
              still={still}
              onPress={() => toggle(key)}
            />
          ))}
        </ScrollView>

        {/*
          PDPA notice, on the screen that actually collects the data - and
          outside the list, because pressing the button below is the answer to
          it. As the last thing in the list it lay under that button on a phone.
        */}
        {step === 2 ? (
          <View style={{ paddingTop: 10, paddingHorizontal: 4 }}>
            <Body size={13} colour={color.neutral700}>{t(strings.onboarding.consent)}</Body>
          </View>
        ) : null}

        <Animated.View style={slideUp(cta, 46)}>
          <Button label={t(current.cta)} onPress={next} height={52} style={{ marginTop: 14 }} />
        </Animated.View>
        <Button
          label={`${t(strings.common.skip)}`}
          onPress={finish}
          variant="ghost"
          style={{ marginTop: 8, alignSelf: 'center' }}
        />
      </Animated.View>
    </View>
  );
}
