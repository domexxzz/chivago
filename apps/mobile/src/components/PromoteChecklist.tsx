import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Camera, CheckCircle2, Circle, Eye, EyeOff, MapPin, MessageCircle, Store } from 'lucide-react-native';
import {
  PROMOTE_PURPOSE,
  PROMOTE_STEP_HINT,
  PROMOTE_STEP_LABEL,
  promoteReady,
  promoteSteps,
  promoteVisibility,
  type PromoteProfile,
  type PromoteStepKey,
  type PromoteVisibility,
} from '@chivago/core';
import { t } from '../i18n/locale.ts';

/*
  THE FOUR THINGS, WHEREVER AN OPERATOR LANDS.

  A hotel signing up got a booking desk listing eleven things to fix before
  anybody could book; a café got a shop form with a map pin. Neither screen
  answered the only question a new business actually asks - "can people see me
  yet, and what is still missing?" - and the hotel's answer was worse than
  wrong, because it implied the property was invisible until a rate plan
  existed.

  This card answers it the same way for both, from `promote-profile.ts` in
  core, so a guesthouse and a noodle shop are asked for the same four things in
  the same order and told the same truth about who can see them.

  IT IS NOT A GATE. The line at the top reports what is already true: an
  `active` profile is findable today, finished or not. Nothing here hides
  anything, and the copy never promises bookings.
*/

const STEP_ICON: Record<PromoteStepKey, typeof Camera> = {
  photo: Camera,
  about: Store,
  where: MapPin,
  contact: MessageCircle,
};

export function PromoteChecklist({ profile, state, onStep, onAction, actionLabel }: {
  profile: PromoteProfile;
  /*
    Where the listing stands with travellers. Not derived here: only the caller
    knows whether this is a form nobody has saved yet or a row on the server.
  */
  state: PromoteVisibility;
  /** Tapping a row opens the form at that step, where a screen can do it. */
  onStep?: (step: PromoteStepKey) => void;
  onAction?: () => void;
  actionLabel?: string;
}) {
  const steps = promoteSteps(profile);
  const done = steps.filter((step) => step.done).length;
  const ready = promoteReady(profile);
  const visibility = t(promoteVisibility(profile, state));
  const live = state === 'live';
  const tone = !live ? '#8A6D1F' : ready ? '#167346' : '#076C8C';
  const tonePale = !live ? '#FFF4D6' : ready ? '#DDF7E8' : '#E3F4FA';

  return <View style={{ borderRadius: 21, padding: 18, backgroundColor: '#fff', borderWidth: 1, borderColor: '#D1E6EF' }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: tonePale, alignItems: 'center', justifyContent: 'center' }}>
        {live ? <Eye size={21} color={tone} /> : <EyeOff size={21} color={tone} />}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: '#073B77', fontSize: 18, fontWeight: '900' }}>{t({ en: 'Your listing', th: 'หน้าร้านของคุณ', zh: '你的展示页' })}</Text>
        <Text style={{ color: tone, fontSize: 12, fontWeight: '700', marginTop: 2 }}>{t({ en: `${done} of ${steps.length} filled in`, th: `กรอกแล้ว ${done} จาก ${steps.length} ข้อ`, zh: `已填写 ${done} / ${steps.length}` })}</Text>
      </View>
    </View>

    <Text style={{ color: '#3B5D73', lineHeight: 21, marginTop: 12 }}>{visibility}</Text>
    {!ready ? <Text style={{ color: '#60798A', fontSize: 12, lineHeight: 19, marginTop: 6 }}>{t(PROMOTE_PURPOSE)}</Text> : null}

    <View style={{ gap: 8, marginTop: 14 }}>
      {steps.map(({ key, done: stepDone }) => {
        const Icon = STEP_ICON[key];
        const row = <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 11, padding: 12, borderRadius: 15, backgroundColor: stepDone ? '#F3FBF6' : '#F5FAFD', borderWidth: 1, borderColor: stepDone ? '#CCEBD8' : '#DCEAF2' }}>
          {stepDone ? <CheckCircle2 size={20} color="#167346" /> : <Circle size={20} color="#9FBACB" />}
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <Icon size={15} color={stepDone ? '#167346' : '#0876CF'} />
              <Text style={{ color: '#123B64', fontWeight: '800', flexShrink: 1 }}>{t(PROMOTE_STEP_LABEL[key])}</Text>
            </View>
            {!stepDone ? <Text style={{ color: '#60798A', fontSize: 12, lineHeight: 18, marginTop: 4 }}>{t(PROMOTE_STEP_HINT[key])}</Text> : null}
          </View>
        </View>;
        return onStep
          ? <Pressable key={key} onPress={() => onStep(key)} accessibilityRole="button" accessibilityLabel={`${t(PROMOTE_STEP_LABEL[key])} · ${stepDone ? t({ en: 'Done', th: 'เสร็จแล้ว', zh: '已完成' }) : t({ en: 'Not filled in', th: 'ยังไม่ได้กรอก', zh: '未填写' })}`}>{row}</Pressable>
          : <View key={key}>{row}</View>;
      })}
    </View>

    {onAction ? <Pressable
      onPress={onAction}
      accessibilityRole="button"
      style={({ pressed }) => ({ marginTop: 14, minHeight: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? '#066A9F' : '#0876CF' })}
    ><Text style={{ color: '#fff', fontWeight: '900' }}>{actionLabel ?? t({ en: 'Fill in my details', th: 'กรอกข้อมูลของฉัน', zh: '填写我的资料' })}</Text></Pressable> : null}
  </View>;
}
