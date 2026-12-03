/**
 * The top of Home: the greeting, the area's name, the line about it, and the
 * search field, which asks the concierge.
 */

import { Image, Pressable, Text, View } from 'react-native';
import { type Area, type AreaKey, greetingFor } from '@chivago/core';
import { areaWords } from '../../i18n/area-words.ts';
import { AreaSwitch } from '../../components/AreaSwitch.tsx';
import { GreeterMark } from '../../components/GreeterMark.tsx';
import { Mic, ScanLine, Search } from 'lucide-react-native';
import { color, gutter, onFill, platformShadow } from '../../theme/index.ts';
import { Body, Heading } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';
import chivagoLogo from '../../../assets/chivago-logo.png';
import { ProfileButton } from '../../components/ProfileButton.tsx';
import { TravelHeroBackdrop } from '../../components/Shell.tsx';
import { LanguageFlagMenu } from './language.tsx';

export function Hero({
  now, area, onChangeArea, onOpenConcierge, onOpenProfile, compactChrome = false,
  languageOpen = false, onLanguageOpen,
}: {
  now: Date; area: Area; onChangeArea: (next: AreaKey) => void;
  onOpenConcierge: () => void; onOpenProfile: () => void;
  compactChrome?: boolean;
  languageOpen?: boolean;
  onLanguageOpen?: (next: boolean) => void;
}) {
  return (
    <View style={{ position: 'relative', backgroundColor: color.brandDeep, minHeight: compactChrome ? 260 : 330, paddingHorizontal: gutter, paddingTop: compactChrome ? 26 : 58, paddingBottom: 82, overflow: 'hidden' }}>
      <TravelHeroBackdrop focalPoint="right" />
      {compactChrome ? null : <LanguageFlagMenu open={languageOpen} onOpen={onLanguageOpen} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: onFill.brandDeep, fontSize: 12, fontWeight: '500', letterSpacing: 1.8, textTransform: 'uppercase' }}>{t(greetingFor(now))}</Text>
          <Heading size={28} colour={onFill.brandDeep} style={{ marginTop: 5 }}>{t(area.name)}</Heading>
        </View>
        {compactChrome ? null : <Image
          source={chivagoLogo}
          resizeMode="contain"
          accessibilityLabel="ChivarGo"
          style={{ width: 68, height: 48, marginLeft: 8, marginRight: 12 }}
        />}
        {compactChrome ? null : <ProfileButton onPress={onOpenProfile} />}
      </View>
      {compactChrome ? null : <AreaSwitch area={area.key} onChange={onChangeArea} tone="inverted" />}
      {/*
        The greeter stands beside the promise, not over it. A row rather than
        anything absolutely positioned: the headline keeps whatever width is
        left, the mark never covers a word of it at any screen size, and an
        area without a greeter draws nothing and leaves the row as it was.
      */}
      <View style={{ marginTop: 18, maxWidth: 720, flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Heading size={34} tracking={-0.7} colour={onFill.brandDeep} style={{ maxWidth: 560 }}>
            {t({ en: 'Discover. Travel. Remember.', th: 'ค้นหา เดินทาง และจดจำ', zh: '探索、旅行、铭记。' })}
          </Heading>
          <Body size={13} colour={onFill.brandDeep} style={{ marginTop: 6, maxWidth: 520 }}>
            {t(areaWords(area).homeTagline)}
          </Body>
        </View>
        <GreeterMark area={area.key} />
      </View>
      <Pressable onPress={onOpenConcierge} accessibilityRole="button" accessibilityLabel={t({ en: 'Ask where to go', th: 'ถามว่าไปไหนดี', zh: '问问去哪儿好' })}
        style={{ marginTop: 20, minHeight: 58, maxWidth: 720, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(255,255,255,0.96)', borderRadius: 29, ...platformShadow('0 8px 20px rgba(0, 59, 82, 0.22)', { shadowColor: color.text, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.22, shadowRadius: 20, elevation: 7 }), borderWidth: 1, borderColor: 'rgba(255,255,255,0.72)' }}>
        <Search size={21} color={color.neutral600} />
        <Body colour={color.neutral600} style={{ flex: 1 }}>{t({ en: 'Where to go today?', th: 'วันนี้ไปไหนดี?', zh: '今天去哪儿好？' })}</Body>
        <ScanLine size={21} color={color.brand} />
        <Mic size={21} color={color.brand} />
      </Pressable>
    </View>
  );
}
