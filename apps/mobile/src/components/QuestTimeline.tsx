/**
 * The five steps of a quest, and what to press to take the next one.
 */

import React from 'react';
import { Pressable, View } from 'react-native';
import { ArrowRight, Check } from 'lucide-react-native';
import { QUEST_STAGES, stageIndex, strings, type QuestStage } from '@chivago/core';
import { color, gutter, layout, onFill, radius, shadow } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';
import { Body, Heading } from './Type.tsx';

export interface StepAction { label: string; onPress: () => void; busy: boolean }

function StepButton({ action, outlined = false }: { action: StepAction; outlined?: boolean }) {
  const ink = outlined ? color.brandDeep : onFill.brand;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={action.label}
      disabled={action.busy}
      onPress={action.onPress}
      style={({ pressed }) => ({
        height: 50,
        marginTop: outlined ? 10 : 16,
        borderRadius: 25,
        backgroundColor: outlined ? color.surface : color.brand,
        borderWidth: outlined ? 1.5 : 0,
        borderColor: color.brand,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        opacity: action.busy ? 0.55 : pressed ? 0.82 : 1,
      })}
    >
      <Heading size={15} colour={ink}>{action.label}</Heading>
      <ArrowRight size={18} color={ink} strokeWidth={2.4} />
    </Pressable>
  );
}

/**
 * The progress rail. Completed AND current markers fill accent; future steps
 * drop to 40% opacity, and the current label goes accent-700.
 */
export function QuestTimeline({
  stage, note, first, action,
}: {
  stage: QuestStage | null;
  note: string | null;
  /** Something to do before `action`. It takes the filled button, and `action` stays, outlined. */
  first: StepAction | null;
  action: StepAction | null;
}) {
  const current = stage ? stageIndex(stage) : -1;
  return (
    <View style={[shadow.card, { marginHorizontal: gutter, marginTop: 14, padding: 18, borderRadius: 24, backgroundColor: color.surface, borderWidth: 1, borderColor: '#DCEFF5' }]}>
      <Heading size={17}>{t(strings.quest.progress)}</Heading>
      <View style={{ marginTop: 14, gap: 2 }}>
        {QUEST_STAGES.map((key, i) => {
          const done = i < current;
          const now = i === current;
          const reached = i <= current;
          const copy = strings.quest.steps[key];
          return (
            <View
              key={key}
              style={{
                flexDirection: 'row',
                gap: 11,
                alignItems: 'center',
                minHeight: 38,
                paddingVertical: 5,
                paddingHorizontal: 2,
                opacity: reached ? 1 : layout.futureStepOpacity,
              }}
            >
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderWidth: 2,
                  borderRadius: radius.lg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: done ? color.brand : color.surface,
                  borderColor: reached ? color.brand : color.neutral400,
                }}
              >
                {done ? <Check size={14} color={onFill.brand} strokeWidth={3} /> : now ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color.brand }} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Body size={14} colour={now ? color.brandDeep : color.text}>{t(copy)}</Body>
              </View>
            </View>
          );
        })}
      </View>
      {note ? <Body size={13} colour={color.neutral700} style={{ marginTop: 12 }}>{note}</Body> : null}
      {first ? <StepButton action={first} /> : null}
      {action ? <StepButton action={action} outlined={first !== null} /> : null}
    </View>
  );
}
