/**
 * The one thing on Home that interrupts: a warning, or not knowing.
 *
 * It lies on the picture in two short lines. It used to be a card above the
 * picture with the whole official title in it, and on a warned day that card was
 * the first screen of the app. The short words come from `shortWarning`, which
 * shortens a title only when it knows every word of it.
 *
 * STILL NEVER BEHIND A PRESS. The danger, its place and its last day are here
 * unasked; the press opens the full notice. It draws nothing when the check ran
 * and found nothing, which is most days.
 */

import { Pressable, View } from 'react-native';
import { AlertTriangle, ChevronRight } from 'lucide-react-native';
import { shortWarning, type ShortWarning } from '@chivago/core';
import { color, platformShadow } from '../theme/index.ts';
import { Body, Heading } from './Type.tsx';
import { formatDate } from '../i18n/format.ts';
import { getLocale, t } from '../i18n/locale.ts';
import { WARNED_INK, type WeatherAction } from './WeatherAction.tsx';

const TMD = { en: 'TMD', th: 'กรมอุตุฯ', zh: '泰国气象局' };

interface Words { title: string; detail: string | null }

const untilWords = ({ until }: ShortWarning): string | null => {
  if (until === null) return null;
  const day = formatDate(until, { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' });
  return t({ en: `Until ${day}`, th: `ถึง ${day}`, zh: `至${day}` });
};

function warningWords(title: string, state: WeatherAction): Words {
  const short = shortWarning(title, { sea: state.sea });
  const [first, ...rest] = short.parts ?? [];
  const thai = getLocale() === 'th';
  const line = [
    untilWords(short),
    ...rest.map((part) => t(part.brief)),
    first || thai ? null : t({ en: 'The notice is in Thai', th: 'ประกาศเป็นภาษาไทย', zh: '公告为泰文' }),
    state.mustSay.reading === null ? null : t({ en: 'weather not read', th: 'ยังอ่านอากาศไม่ได้', zh: '未读到天气' }),
    // The second danger is worth more of the line than whose words these are; the press says that too.
    rest.length > 0 ? null : t(TMD),
  ];
  return {
    title: first ? t(first.whole) : thai ? short.official : t({ en: 'Official weather warning', th: 'ประกาศเตือนอากาศ', zh: '官方天气预警' }),
    detail: line.filter(Boolean).join(' · '),
  };
}

function wordsFor(state: WeatherAction): Words | null {
  const { alerts, reading } = state.mustSay;
  if (state.alert !== null) return warningWords(state.alert.title, state);
  if (alerts === null && reading === null) return null;
  if (alerts === null) return { title: t({ en: 'Cannot read the weather right now', th: 'อ่านสภาพอากาศไม่ได้ตอนนี้', zh: '暂时读不到天气' }), detail: null };
  return {
    title: reading === null
      ? t({ en: 'Cannot check for warnings right now', th: 'เช็กประกาศเตือนไม่ได้ตอนนี้', zh: '暂时查不到预警' })
      : t({ en: 'Cannot check the weather or warnings right now', th: 'เช็กอากาศและประกาศเตือนไม่ได้ตอนนี้', zh: '暂时查不到天气和预警' }),
    detail: state.sea ? t({ en: 'Check official notices and ask the boat', th: 'ดูประกาศทางการและถามเรือก่อนเดินทาง', zh: '出行前请查看官方公告并询问船家' }) : null,
  };
}

export function WeatherNotice({ state, onOpen }: { state: WeatherAction; onOpen: () => void }) {
  const words = wordsFor(state);
  if (words === null) return null;
  const warned = state.alert !== null;
  const { alerts, reading } = state.mustSay;

  return (
    <Pressable
      accessibilityRole="button"
      // The short lines, then the official words in full: a glance is not something an ear can take.
      accessibilityLabel={[state.alertsTitle, words.title, words.detail, alerts, reading].filter(Boolean).join(' · ')}
      onPress={onOpen}
      style={({ pressed }) => ({
        marginTop: -10, marginBottom: 18, minHeight: 52, maxWidth: 720, paddingVertical: 8, paddingLeft: 10, paddingRight: 12,
        flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 18,
        backgroundColor: pressed ? color.surface : 'rgba(255,255,255,0.96)',
        ...platformShadow('0 8px 20px rgba(0, 59, 82, 0.22)', { shadowColor: color.text, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.22, shadowRadius: 20, elevation: 7 }),
      })}
    >
      <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: warned ? color.accent2 : color.goldSoft }}>
        <AlertTriangle size={18} color={warned ? color.surface : color.goldDeep} strokeWidth={2.4} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Heading size={14} colour={warned ? WARNED_INK : color.goldDeep}>{words.title}</Heading>
        {words.detail ? <Body size={13} colour={color.neutral700}>{words.detail}</Body> : null}
      </View>
      <ChevronRight size={18} color={color.neutral600} strokeWidth={2.2} />
    </Pressable>
  );
}
