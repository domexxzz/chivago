/**
 * The three ways on from the map to planning: the day planner, the
 * concierge, and asking about stays and tours.
 */

import { Pressable, View } from 'react-native';
import { BedDouble, ChevronRight, MessageCircle } from 'lucide-react-native';
import { strings } from '@chivago/core';
import { color, gutter, shadow } from '../../theme/index.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { OceanBackdrop } from '../../components/Shell.tsx';
import { t } from '../../i18n/locale.ts';

export function PlanningDoors({ onPlanDay, onAskConcierge, onOpenStays }: {
  onPlanDay: () => void;
  onAskConcierge: () => void;
  onOpenStays?: () => void;
}) {
  return (
    <>
    {/*
      The planner's front door.
      It was reachable only by saving a place first, which meant the one
      feature that answers "what should I do today" could not be found by
      anyone asking that question.
    */}
    <Pressable
      onPress={onPlanDay}
      accessibilityRole="button"
      accessibilityLabel={t(strings.trip.planCta)}
      style={[
        shadow.card,
        {
          marginTop: 16,
          marginHorizontal: gutter,
          padding: 18,
          backgroundColor: color.surface,
          borderWidth: 1.5,
          // The one control on this screen that starts something.
          borderColor: color.ctaDeep,
          borderRadius: 22,
          overflow: 'hidden',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        },
      ]}
    >
      <OceanBackdrop subtle />
      <View style={{ flex: 1 }}>
        <Heading size={17} colour={color.ctaDeep}>{t(strings.trip.planCta)}</Heading>
        <Body size={13} colour={color.neutral600} style={{ marginTop: 6 }}>
          {t(strings.trip.planBlurb)}
        </Body>
      </View>
      <ChevronRight size={20} color={color.ctaDeep} strokeWidth={2} />
    </Pressable>

    {/*
      The concierge's front door, under the planner rather than beside it.
      The planner answers "what should I do today" in one shot; this answers
      the question somebody has when they cannot phrase that one yet. Quieter
      on purpose - two equally loud front doors is no front door at all.
    */}
    <Pressable
      onPress={onAskConcierge}
      accessibilityRole="button"
      accessibilityLabel={t({
        en: 'Ask the concierge. Ask in Thai or English.',
        th: 'ถามผู้ช่วยนำเที่ยว ถามเป็นไทยหรืออังกฤษก็ได้',
        zh: '向旅行助手提问。用泰语或英语提问都可以。',
      })}
      style={[
        shadow.card,
        {
          marginTop: 10,
          marginHorizontal: gutter,
          padding: 16,
          backgroundColor: '#F4FEFD',
          borderWidth: 1,
          borderColor: '#A9E5DF',
          borderRadius: 22,
        },
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#D9F8F4', alignItems: 'center', justifyContent: 'center' }}>
          <MessageCircle size={20} color={color.brand} strokeWidth={2.2} />
        </View>
        <View style={{ flex: 1 }}>
          <Heading size={16}>{t({ en: 'Let AI help plan?', th: 'ให้ AI ช่วยวางแผนไหม?', zh: '让 AI 帮你规划？' })}</Heading>
          <Body size={13} colour={color.neutral600} style={{ marginTop: 3 }}>
            {t({ en: 'Suggestions based on your area and time', th: 'แนะนำจากพื้นที่และเวลาของคุณ', zh: '根据你所在区域和时间推荐' })}
          </Body>
        </View>
        <ChevronRight size={18} color={color.brand} strokeWidth={2} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        {[t({ en: 'Half-day trip', th: 'ทริปครึ่งวัน', zh: '半日游' }), t({ en: 'Near me', th: 'ที่เที่ยวใกล้ฉัน', zh: '附近景点' })].map((label) => (
          <View key={label} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: color.surface, borderWidth: 1, borderColor: '#CDECE8' }}>
            <Label size={10} tracking={0} colour={color.brand} style={{ textTransform: 'none' }}>{label}</Label>
          </View>
        ))}
      </View>
    </Pressable>

    {/*
      Stays, boats and tours, as quiet as the concierge and for the same
      reason: the planner is this screen's one loud door. It sits here
      because a traveller planning a day is the one about to ask where to
      sleep or which boat to take - and it used to be reachable only from
      the bottom of the planner, where the owner could not find it.
    */}
    {onOpenStays ? (
      <Pressable
        onPress={onOpenStays}
        accessibilityRole="button"
        accessibilityLabel={`${t(strings.ask.door)}. ${t(strings.ask.doorSub)}`}
        style={[
          shadow.card,
          {
            marginTop: 10,
            marginHorizontal: gutter,
            minHeight: 48,
            paddingVertical: 14,
            paddingHorizontal: 16,
            backgroundColor: color.surface,
            borderWidth: 1,
            borderColor: '#D7E9EC',
            borderRadius: 18,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
          },
        ]}
      >
        <BedDouble size={18} color={color.brand} strokeWidth={2} />
        <View style={{ flex: 1 }}>
          <Heading size={14}>{t(strings.ask.door)}</Heading>
          <Body size={13} colour={color.neutral600} style={{ marginTop: 2 }}>{t(strings.ask.doorSub)}</Body>
        </View>
        <ChevronRight size={18} color={color.brand} strokeWidth={2} />
      </Pressable>
    ) : null}
    </>
  );
}
