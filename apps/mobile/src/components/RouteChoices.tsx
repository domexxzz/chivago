/**
 * THE WAYS TO GO, AND WHAT IS KNOWN ABOUT EACH - before setting off on the island.
 *
 * Shown only for a trip the phone routed itself over the island's road graph
 * (`planIslandTrip`). One chip per route, the recommended one first and
 * marked; under them, what the chosen route is like: sharp bends, steep
 * climbs, lonely stretches, and lights and signposts. Each line carries a
 * small mark for how sure it is - a warning, fine, or "not surveyed" - and the
 * credit line says which facts are estimates, because a note that sounds
 * surveyed when it was guessed from a map is worse than no note.
 */

import React from 'react';
import { Pressable, View } from 'react-native';
import { AlertTriangle, CheckCircle2, HelpCircle } from 'lucide-react-native';
import {
  formatDistance, formatDuration, routeLabels, routeNotes, whyFirst,
  type IslandPlan, type NoteTone,
} from '@chivago/core';
import { Body, Label } from './Type.tsx';
import { color, onFill, radius } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';

const TONE: Record<NoteTone, { icon: typeof AlertTriangle; colour: string }> = {
  warn: { icon: AlertTriangle, colour: color.accent2 },
  unknown: { icon: HelpCircle, colour: color.neutral600 },
  ok: { icon: CheckCircle2, colour: color.accent },
};

export function RouteChoices({ plan, chosen, onChoose }: {
  plan: IslandPlan;
  chosen: number;
  onChoose: (index: number) => void;
}) {
  const labels = React.useMemo(() => routeLabels(plan.routes, plan.graph), [plan]);
  const route = plan.routes[chosen] ?? plan.routes[0]!;
  const notes = React.useMemo(() => routeNotes(route, { night: plan.night }), [route, plan.night]);
  const why = chosen === 0 ? whyFirst(plan.routes, plan.night) : null;

  return (
    <View style={{ marginTop: 12 }}>
      {plan.routes.length > 1 ? (
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {plan.routes.map((r, i) => {
            const active = i === chosen;
            return (
              <Pressable
                key={r.edgeIds.join('-')}
                onPress={() => onChoose(i)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                style={{
                  minHeight: 44, paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.sm,
                  borderWidth: 1, borderColor: active ? color.brand : color.neutral300,
                  backgroundColor: active ? color.brand : color.surface, maxWidth: '100%',
                }}
              >
                <Label size={9} tracking={0.06} colour={active ? onFill.brand : color.neutral600} numberOfLines={1}>
                  {i === 0 ? `${t({ en: 'RECOMMENDED', th: 'แนะนำ', zh: '推荐' })} · ` : ''}{t(labels[i]!)}
                </Label>
                <Label size={11} tracking={0} colour={active ? onFill.brand : color.neutral900}>
                  {`${t(formatDistance(r.metres))} · ${t(formatDuration(r.seconds))}`}
                </Label>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {why ? (
        <Body size={13} colour={color.neutral800} style={{ marginTop: 6 }}>
          {`${t({ en: 'Why this way: ', th: 'ทำไมแนะนำทางนี้: ', zh: '推荐理由：' })}${t(why)}`}
        </Body>
      ) : null}

      <View style={{ marginTop: 8, gap: 4 }}>
        {notes.map((note) => {
          const { icon: Icon, colour } = TONE[note.tone];
          return (
            <View key={note.kind} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
              <Icon size={14} color={colour} strokeWidth={2.2} style={{ marginTop: 2 }} />
              <Body size={13} colour={note.tone === 'warn' ? color.neutral900 : color.neutral700} style={{ flex: 1 }}>
                {t(note.text)}
              </Body>
            </View>
          );
        })}
      </View>

      <Label size={9} tracking={0.04} colour={color.neutral600} style={{ marginTop: 6 }}>
        {t({
          en: 'Roads © OpenStreetMap contributors. Slopes and lonely stretches are estimates.',
          th: 'ข้อมูลถนน © OpenStreetMap contributors · ความชันและทางเปลี่ยวเป็นค่าประมาณ',
          zh: '道路 © OpenStreetMap 贡献者。坡度和偏僻路段为估计值。',
        })}
      </Label>
    </View>
  );
}
