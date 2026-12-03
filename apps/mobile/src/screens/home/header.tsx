/**
 * The phone's top bar on Home: the menu, the area and the language, each of
 * which opens a panel under the bar.
 *
 * Which panel is open is not this file's state. `HomeScreen` holds it,
 * because only the ScrollView knows the page moved, and a panel has to close
 * when it does.
 */

import React from 'react';
import { Image, Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { AREAS, type Area, type AreaKey } from '@chivago/core';
import { ChevronDown, MapPin } from 'lucide-react-native';
import { color, platformShadow, shadow } from '../../theme/index.ts';
import { Heading, Label } from '../../components/Type.tsx';
import { LOCALES, LOCALE_NAMES, setLocale, t, useLocale } from '../../i18n/locale.ts';
import chivagoLogo from '../../../assets/chivago-logo.png';
import { ProfileButton } from '../../components/ProfileButton.tsx';
import { AppLanguageFlag } from './language.tsx';

export type MobileHeaderPanel = 'menu' | 'area' | 'language' | null;

/**
 * The phone's persistent top bar.
 *
 * It is the first direct child of Home's ScrollView and is registered as its
 * sticky header. That keeps the actual controls mounted while content moves
 * underneath; duplicating a second visual header after a scroll would lose
 * open menus, focus and accessibility state.
 */
export function MobileHomeHeader({
  panel, onPanel,
  area, onChangeArea, onOpenMap, onOpenQuests, onOpenWallet, onOpenParty, onOpenCommunity, onOpenProfile,
}: {
  panel: MobileHeaderPanel;
  onPanel: (next: MobileHeaderPanel) => void;
  area: Area;
  onChangeArea: (next: AreaKey) => void;
  onOpenMap: () => void;
  onOpenQuests: () => void;
  onOpenWallet: () => void;
  onOpenParty: () => void;
  onOpenCommunity?: () => void;
  onOpenProfile: () => void;
}) {
  const locale = useLocale();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const setPanel = (next: MobileHeaderPanel | ((current: MobileHeaderPanel) => MobileHeaderPanel)) =>
    onPanel(typeof next === 'function' ? next(panel) : next);
  const choose = (action: () => void) => {
    onPanel(null);
    action();
  };

  /*
    ESCAPE CLOSES IT, on the web build - which is what chivargo.com serves and
    what a judge opens. React Native has no key events to listen for, so this
    is guarded rather than shimmed; the tap and the scroll close it everywhere.
  */
  React.useEffect(() => {
    if (Platform.OS !== 'web' || panel === null) return undefined;
    const target = typeof document === 'undefined' ? null : document;
    if (!target) return undefined;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onPanel(null); };
    target.addEventListener('keydown', onKey);
    return () => target.removeEventListener('keydown', onKey);
  }, [panel, onPanel]);
  const menuItems = [
    { key: 'map', label: t({ en: 'Map', th: 'แผนที่', zh: '地图' }), action: onOpenMap },
    { key: 'quests', label: t({ en: 'Game & Quest', th: 'เกมและเควส', zh: '游戏与任务' }), action: onOpenQuests },
    { key: 'wallet', label: t({ en: 'My Backpack', th: 'กระเป๋าของฉัน', zh: '我的背包' }), action: onOpenWallet },
    { key: 'party', label: t({ en: 'Party', th: 'ปาร์ตี้', zh: '队伍' }), action: onOpenParty },
    ...(onOpenCommunity ? [{ key: 'community', label: t({ en: 'Community', th: 'คอมมูนิตี้', zh: '社区' }), action: onOpenCommunity }] : []),
  ];

  return (
    <View
      collapsable={false}
      testID="mobile-sticky-header"
      style={{
        height: 66,
        paddingHorizontal: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        backgroundColor: 'rgba(255,255,255,0.98)',
        borderBottomWidth: 1,
        borderBottomColor: color.neutral300,
        zIndex: 1000,
        elevation: 18,
        ...platformShadow('0 4px 14px rgba(8, 46, 83, 0.13)', { shadowColor: color.text, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.13, shadowRadius: 14 }),
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t({ en: 'Open main menu', th: 'เปิดเมนูหลัก', zh: '打开主菜单' })}
        accessibilityState={{ expanded: panel === 'menu' }}
        onPress={() => setPanel((current) => current === 'menu' ? null : 'menu')}
        style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? color.bg : color.surface })}
      >
        <View style={{ width: 21, gap: 4 }}>
          {[0, 1, 2].map((line) => <View key={line} style={{ height: 2, borderRadius: 1, backgroundColor: color.text }} />)}
        </View>
      </Pressable>

      <Image source={chivagoLogo} resizeMode="contain" accessibilityLabel="ChivarGo" style={{ width: 58, height: 44 }} />
      <View style={{ width: 1, height: 28, backgroundColor: color.neutral300 }} />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t({ en: `Area: ${t(area.name)}`, th: `พื้นที่: ${t(area.name)}`, zh: `区域：${t(area.name)}` })}
        accessibilityState={{ expanded: panel === 'area' }}
        onPress={() => setPanel((current) => current === 'area' ? null : 'area')}
        style={({ pressed }) => ({ flex: 1, minWidth: 0, height: 42, borderRadius: 21, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: pressed ? color.bg : 'transparent' })}
      >
        <MapPin size={17} color={color.text} />
        <Text numberOfLines={1} style={{ flex: 1, color: color.text, fontSize: 13, fontWeight: '700' }}>{t(area.name)}</Text>
        <ChevronDown size={14} color={color.text} style={{ transform: [{ rotate: panel === 'area' ? '180deg' : '0deg' }] }} />
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t({ en: `Language: ${LOCALE_NAMES[locale]}`, th: `ภาษา: ${LOCALE_NAMES[locale]}`, zh: `语言：${LOCALE_NAMES[locale]}` })}
        accessibilityState={{ expanded: panel === 'language' }}
        onPress={() => setPanel((current) => current === 'language' ? null : 'language')}
        style={({ pressed }) => ({ height: 42, paddingHorizontal: 7, borderRadius: 21, flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: pressed ? color.bg : color.surface, borderWidth: 1, borderColor: color.neutral300 })}
      >
        <AppLanguageFlag locale={locale} width={24} />
        <ChevronDown size={13} color={color.text} />
      </Pressable>
      <ProfileButton onPress={onOpenProfile} tone="light" />

      {/*
        THE TAP THAT CLOSES IT.

        Reaching for the button a second time is not what anybody does with an
        open menu; they tap the page. Sized from the window and hung below the
        header so the header's own buttons still answer, and under the panels
        (z 1001 against their 1002) so their rows still do.

        It overshoots sideways because an absolutely positioned child is laid
        out against the header's padding box, and this has to reach the screen
        edges whatever that padding is.
      */}
      {panel !== null ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t({ en: 'Close menu', th: '\u0e1b\u0e34\u0e14\u0e40\u0e21\u0e19\u0e39', zh: '\u5173\u95ed\u83dc\u5355' })}
          onPress={() => onPanel(null)}
          style={{
            position: 'absolute',
            top: 66,
            left: -windowWidth,
            width: windowWidth * 3,
            height: windowHeight,
            zIndex: 1001,
          }}
        />
      ) : null}

      {panel === 'menu' ? (
        <View style={[shadow.card, { position: 'absolute', top: 58, left: 10, width: 218, padding: 7, borderRadius: 18, backgroundColor: color.surface, borderWidth: 1, borderColor: color.neutral300, zIndex: 1002, elevation: 22 }]}>
          {menuItems.map((item) => (
            <Pressable key={item.key} accessibilityRole="button" onPress={() => choose(item.action)} style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 13, borderRadius: 12, justifyContent: 'center', backgroundColor: pressed ? color.bg : 'transparent' })}>
              <Heading size={14} colour={color.text}>{item.label}</Heading>
            </Pressable>
          ))}
        </View>
      ) : null}

      {panel === 'area' ? (
        <View style={[shadow.card, { position: 'absolute', top: 58, left: 76, right: 60, padding: 7, borderRadius: 18, backgroundColor: color.surface, borderWidth: 1, borderColor: color.neutral300, zIndex: 1002, elevation: 22 }]}>
          {AREAS.map((option) => {
            const selected = option.key === area.key;
            return (
              <Pressable key={option.key} accessibilityRole="button" accessibilityLabel={t(option.name)} accessibilityState={{ selected }} onPress={() => choose(() => onChangeArea(option.key))} style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 11, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: selected ? color.brandSoft : pressed ? color.neutral100 : 'transparent' })}>
                <MapPin size={16} color={selected ? color.brand : color.neutral600} />
                <Label size={11} colour={selected ? color.brand : color.text} style={{ flex: 1 }}>{t(option.name)}</Label>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {panel === 'language' ? (
        <View style={[shadow.card, { position: 'absolute', top: 58, right: 54, width: 176, padding: 7, borderRadius: 18, backgroundColor: color.surface, borderWidth: 1, borderColor: color.neutral300, zIndex: 1002, elevation: 22 }]}>
          {LOCALES.map((option) => {
            const selected = option === locale;
            return (
              <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => choose(() => { void setLocale(option); })} style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 10, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: selected ? color.brandSoft : pressed ? color.neutral100 : 'transparent' })}>
                <AppLanguageFlag locale={option} width={28} />
                <Label size={11} colour={selected ? color.brand : color.text} style={{ flex: 1 }}>{LOCALE_NAMES[option]}</Label>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}
