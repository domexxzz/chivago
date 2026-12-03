/**
 * The language flags, and the menu on the wide hero that switches between
 * them.
 *
 * The flags are drawn rather than loaded, so they are sharp at every size.
 * Their colours belong to Thailand, China and the United Kingdom, which makes
 * them the one set of colours on Home that no token should ever carry.
 */

import React from 'react';
import Svg, { Rect, Path } from 'react-native-svg';
import { Platform, Pressable, View } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { color, gutter, platformShadow, shadow } from '../../theme/index.ts';
import { Label } from '../../components/Type.tsx';
import { LOCALES, LOCALE_NAMES, setLocale, t, useLocale, type Locale } from '../../i18n/locale.ts';

export function AppLanguageFlag({ locale, width = 28 }: { locale: Locale; width?: number }) {
  const height = Math.round(width * 2 / 3);
  return (
    <View style={{ width, height, borderRadius: Math.max(2, width * 0.12), overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(15,50,70,0.18)' }}>
      <Svg width={width} height={height} viewBox="0 0 36 24" preserveAspectRatio="none">
        {locale === 'th' ? (
          <>
            <Rect width="36" height="24" fill="#A51931" />
            <Rect y="4" width="36" height="16" fill="#F4F5F8" />
            <Rect y="8" width="36" height="8" fill="#2D2A75" />
          </>
        ) : locale === 'zh' ? (
          <>
            <Rect width="36" height="24" fill="#DE2910" />
            <Path d="M7 2.5 L8.2 6 L11.8 6 L8.9 8.1 L10 11.6 L7 9.5 L4 11.6 L5.1 8.1 L2.2 6 L5.8 6 Z" fill="#FFDE00" />
            <Path d="M14 3 L14.6 4.5 L16.2 4.6 L15 5.6 L15.4 7.1 L14 6.2 L12.7 7.1 L13.1 5.6 L11.9 4.6 L13.5 4.5 Z" fill="#FFDE00" />
            <Path d="M17 7 L17.6 8.5 L19.2 8.6 L18 9.6 L18.4 11.1 L17 10.2 L15.7 11.1 L16.1 9.6 L14.9 8.6 L16.5 8.5 Z" fill="#FFDE00" />
          </>
        ) : (
          <>
            <Rect width="36" height="24" fill="#012169" />
            <Path d="M0 0 L36 24 M36 0 L0 24" stroke="#FFFFFF" strokeWidth="6" />
            <Path d="M0 0 L36 24 M36 0 L0 24" stroke="#C8102E" strokeWidth="2.5" />
            <Rect x="14" width="8" height="24" fill="#FFFFFF" />
            <Rect y="8" width="36" height="8" fill="#FFFFFF" />
            <Rect x="16" width="4" height="24" fill="#C8102E" />
            <Rect y="10" width="36" height="4" fill="#C8102E" />
          </>
        )}
      </Svg>
    </View>
  );
}

/**
 * The language flag on the wide hero, and the list it opens.
 *
 * SHUTS THE WAY THE PHONE HEADER'S PANELS DO. It had the same single exit
 * they did - press the flag again - so a reader who clicked the page or
 * scrolled was left with the list sitting over the hero. `open` is the
 * screen's state for the same reason it is there: only the ScrollView knows
 * the page moved.
 *
 * The sheet that takes the click is clipped to the hero, which has
 * `overflow: 'hidden'`. That is the band the menu sits in and the band a
 * reader clicks to dismiss it; a click further down the page is caught by the
 * scroll instead.
 */
export function LanguageFlagMenu({ open, onOpen }: { open: boolean; onOpen?: (next: boolean) => void }) {
  const locale = useLocale();
  const setOpen = (next: boolean) => onOpen?.(next);

  React.useEffect(() => {
    if (Platform.OS !== 'web' || !open) return undefined;
    const target = typeof document === 'undefined' ? null : document;
    if (!target) return undefined;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onOpen?.(false); };
    target.addEventListener('keydown', onKey);
    return () => target.removeEventListener('keydown', onKey);
  }, [open, onOpen]);

  return (
    <View style={{ position: 'absolute', top: 12, left: gutter, zIndex: 30, elevation: 30 }}>
      {open ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t({ en: 'Close the language list', th: '\u0e1b\u0e34\u0e14\u0e23\u0e32\u0e22\u0e01\u0e32\u0e23\u0e20\u0e32\u0e29\u0e32', zh: '\u5173\u95ed\u8bed\u8a00\u5217\u8868' })}
          onPress={() => setOpen(false)}
          style={{ position: 'absolute', top: -400, left: -1000, width: 3000, height: 1400 }}
        />
      ) : null}
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityLabel={t({ en: `Language: ${LOCALE_NAMES[locale]}`, th: `ภาษา: ${LOCALE_NAMES[locale]}`, zh: `语言：${LOCALE_NAMES[locale]}` })}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => ({
          minWidth: 64, height: 38, paddingHorizontal: 10, borderRadius: 19,
          flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
          backgroundColor: pressed ? 'rgba(255,255,255,0.82)' : 'rgba(255,255,255,0.95)',
          borderWidth: 1, borderColor: 'rgba(255,255,255,0.92)',
          ...platformShadow('0 3px 8px rgba(0, 59, 82, 0.18)', { shadowColor: color.text, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.18, shadowRadius: 8 }),
        })}
      >
        <AppLanguageFlag locale={locale} width={28} />
        <ChevronDown size={15} color={color.neutral700} strokeWidth={2.2} style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }} />
      </Pressable>
      {open ? (
        <View style={[shadow.card, {
          width: 178, marginTop: 7, padding: 6, borderRadius: 16,
          backgroundColor: color.surface, borderWidth: 1, borderColor: color.neutral300, gap: 2,
        }]}>
          {LOCALES.map((option) => {
            const selected = option === locale;
            return (
              <Pressable
                key={option}
                onPress={() => { void setLocale(option); setOpen(false); }}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={LOCALE_NAMES[option]}
                style={({ pressed }) => ({
                  minHeight: 44, paddingHorizontal: 10, borderRadius: 12,
                  flexDirection: 'row', alignItems: 'center', gap: 10,
                  backgroundColor: selected ? color.brandSoft : pressed ? color.neutral100 : 'transparent',
                })}
              >
                <AppLanguageFlag locale={option} width={30} />
                <Label size={11} colour={selected ? color.brand : color.text} style={{ flex: 1 }}>{LOCALE_NAMES[option]}</Label>
                {selected ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color.brand }} /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}
