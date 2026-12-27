/**
 * The top of Home: the greeting, the area's name, the line about it, and the
 * search field, which asks the concierge.
 *
 * The area, the language and the profile are not here. They are on the bar
 * above (components/TopBar.tsx), which every tab shares - the hero used to
 * carry its own copies of all three at 700px and wider, with a flag for the
 * language, so a wide Home and a phone Home had two different ways in to the
 * same three things.
 *
 * THE WORDS HAVE A SHADE OF THEIR OWN (UX review item 11). They are white on
 * the photograph, and the backdrop's veil darkens the picture by about half -
 * which was not enough where it is bright: the clouds behind the greeting on
 * a wide screen, the rocks behind the headline on a phone. The 12px greeting
 * measured 4.10:1 at 1024px, where small text needs 4.5, and Thai shows it
 * first, because a tone mark or an upper vowel is a few pixels of stroke on
 * the brightest part of the line.
 *
 * The shade runs the hero's full width - four of the five areas have no
 * greeter beside the headline, so on a phone the words run edge to edge - and
 * from the top down to the last line of words, then fades out behind the
 * search field. It is set for the worst picture there could be, not this one:
 * each area gets its own photograph once somebody has taken it, and over a
 * pure white one - under the backdrop's veil and this shade - the words still
 * read at 4.5:1 (test/hero-words.test.ts, which also holds the shade's edges
 * to the layout numbers below).
 */

import React from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { type Area, type AreaKey, greeterFor, greetingFor } from '@chivago/core';
import { areaWords } from '../../i18n/area-words.ts';
import { GreeterMark } from '../../components/GreeterMark.tsx';
import { ChevronRight, Mic, ScanLine, Search } from 'lucide-react-native';
import { color, gutter, onFill, platformShadow } from '../../theme/index.ts';
import { Body, Heading } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';
import chivagoLogo from '../../../assets/chivago-logo.webp';
import { TravelHeroBackdrop } from '../../components/Shell.tsx';

/** The search field, the gap above it and the room under it: the shade is placed from these. */
const SEARCH_HEIGHT = 58;
const SEARCH_GAP = 20;
/**
 * The room under the search field.
 *
 * TWO FEET, because the foot is not decoration: it is the room a card below
 * is lifted INTO. `TopCards` pulls itself up 42 over this edge, and the score
 * card used to pull itself up 38. With nothing lifted over it the same 82
 * is just a bruise of empty teal at the bottom of the hero - which is what
 * Home had the moment the score card left it (docs/86).
 *
 * So the screen says which it is. `lifted` is true exactly when something
 * below draws itself over this edge.
 */
const HERO_FOOT = 82;
const HERO_FOOT_BARE = 26;
/** How strong the shade is: over a pure white photograph, white words still read at 4.5:1. */
const SHADE = 0.3;
/** How far below the last line of words the shade takes to fade away. */
const SHADE_FADE = 48;

export function Hero({
  now, area, onOpenConcierge, onOpenChangChang, notice, lifted = true,
}: {
  now: Date; area: Area; onOpenConcierge: () => void;
  /** Opens the traveller's own ChangChang. Without it the guide is only a picture. */
  onOpenChangChang?: () => void;
  /** What interrupts, laid on the picture before the words. It keeps its own distance from them. */
  notice?: React.ReactNode;
  /** Whether anything below pulls itself up over the hero's bottom edge. */
  lifted?: boolean;
}) {
  const foot = lifted ? HERO_FOOT : HERO_FOOT_BARE;
  return (
    <View style={{ position: 'relative', backgroundColor: color.brandDeep, minHeight: 260, paddingHorizontal: gutter, paddingTop: 26, paddingBottom: foot, overflow: 'hidden' }}>
      <TravelHeroBackdrop focalPoint="right" />
      <WordsShade foot={foot} />
      {notice}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: onFill.brandDeep, fontSize: 12, fontWeight: '500', letterSpacing: 1.8, textTransform: 'uppercase' }}>{t(greetingFor(now))}</Text>
          <Heading size={28} colour={onFill.brandDeep} style={{ marginTop: 5 }}>{t(area.name)}</Heading>
        </View>
        {/* The brand lives in the hero, not the bar: the bar is the same on every tab. */}
        <Image
          source={chivagoLogo}
          resizeMode="contain"
          accessibilityLabel="ChivarGo"
          style={{ width: 68, height: 48, marginLeft: 8 }}
        />
      </View>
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
        <GuideDoor area={area.key} onOpen={onOpenChangChang} />
      </View>
      <Pressable onPress={onOpenConcierge} accessibilityRole="button" accessibilityLabel={t({ en: 'Ask where to go', th: 'ถามว่าไปไหนดี', zh: '问问去哪儿好' })}
        style={{ marginTop: SEARCH_GAP, minHeight: SEARCH_HEIGHT, maxWidth: 720, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(255,255,255,0.96)', borderRadius: 29, ...platformShadow('0 8px 20px rgba(0, 59, 82, 0.22)', { shadowColor: color.text, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.22, shadowRadius: 20, elevation: 7 }), borderWidth: 1, borderColor: 'rgba(255,255,255,0.72)' }}>
        <Search size={21} color={color.neutral600} />
        <Body colour={color.neutral600} style={{ flex: 1 }}>{t({ en: 'Where to go today?', th: 'วันนี้ไปไหนดี?', zh: '今天去哪儿好？' })}</Body>
        <ScanLine size={21} color={color.brand} />
        <Mic size={21} color={color.brand} />
      </Pressable>
    </View>
  );
}

/**
 * The guide, and the way in to the traveller's own ChangChang.
 *
 * The words are on it because a character nobody says is a door is not one.
 * Areas without a greeter draw nothing, as `GreeterMark` already does.
 */
function GuideDoor({ area, onOpen }: { area: AreaKey; onOpen?: () => void }) {
  if (!onOpen || !greeterFor(area)) return <GreeterMark area={area} />;
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={t({ en: 'My pet. Open your ChangChang', th: 'ห้องชังชังของคุณ', zh: '我的昌昌，打开房间' })}
      style={({ pressed }) => ({ alignItems: 'center', opacity: pressed ? 0.85 : 1 })}
    >
      <GreeterMark area={area} />
      <View style={{ marginTop: -14, flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 30, paddingLeft: 12, paddingRight: 8, borderRadius: 15, backgroundColor: color.surface }}>
        <Heading size={14} colour={color.brandDeep}>{t({ en: 'My pet', th: 'ห้องชังชัง', zh: '我的昌昌' })}</Heading>
        <ChevronRight size={15} color={color.brandDeep} strokeWidth={2.4} />
      </View>
    </Pressable>
  );
}

/**
 * The shade under the words. Solid down to where the words end - which is the
 * search field's gap above its top - then a fade that passes behind the field.
 * Nothing in it can be tapped or heard.
 */
function WordsShade({ foot }: { foot: number }) {
  return (
    <View
      testID="hero-scrim"
      accessible={false}
      style={{
        position: 'absolute', top: 0, left: 0, right: 0,
        bottom: foot + SEARCH_HEIGHT + SEARCH_GAP - SHADE_FADE,
        opacity: SHADE,
        pointerEvents: 'none',
      }}
    >
      <View style={{ flex: 1, backgroundColor: color.text }} />
      <Svg width="100%" height={SHADE_FADE} viewBox="0 0 1 1" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="homeHeroShadeFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color.text} stopOpacity={1} />
            <Stop offset="1" stopColor={color.text} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="1" height="1" fill="url(#homeHeroShadeFade)" />
      </Svg>
    </View>
  );
}
