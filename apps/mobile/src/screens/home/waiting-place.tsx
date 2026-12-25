/**
 * The place nobody has checked in at for the longest time, as an invitation.
 *
 * Which place it is, and what may be said about it, is `waiting-place.ts` in
 * core. This is the card: the photograph, the wait, how far, and the way in.
 * It draws nothing when no place has waited, so it is never a zero.
 */

import React from 'react';
import { Image, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { ArrowRight, Footprints, Shield } from 'lucide-react-native';
import { keepsHours, safetyWords, strings, waitLine, wayThere, type ScoredPlace } from '@chivago/core';
import { creditWord, fitsWhole, photoBackdrop, photoUri } from '../../api/photos.ts';
import { usePhotoLaunch } from '../../components/motion/PhotoFlight.tsx';
import { WIDE_TABS_AT } from '../../components/Shell.tsx';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';
import { type Here } from '../../state/here.ts';
import { color, gutter, shadow } from '../../theme/index.ts';
import { SectionHead } from './sections.tsx';

const PICTURE = 168;

export function WaitingPlace({ place, here, onOpen }: { place: ScoredPlace; here: Here | null; onOpen: () => void }) {
  const wide = useWindowDimensions().width >= WIDE_TABS_AT;
  const days = place.crowd?.daysSinceCheckin ?? null;
  const line = t(waitLine(days));
  const way = here ? wayThere(here, place) : null;
  const far = way ? (way.arrived ? t(strings.place.arrivedShort) : t(way.distance)) : null;
  const hours = keepsHours(place)
    ? t({ en: 'Check the opening hours before you go', th: 'เช็กเวลาเปิดก่อนไป', zh: '出发前请先确认开放时间' })
    : null;
  // Its own warning, in its own words: a cliff edge or a beach with no lifeguard is said before the press, not after.
  const care = place.safetyLabel ? t(safetyWords(place.safetyLabel, '')) : null;
  const go = t({ en: 'See this place', th: 'ดูที่นี่', zh: '看看这里' });
  const photo = usePhotoLaunch(`place:${place.id}`, place.photo && !fitsWhole(place.photo) ? photoUri(place.photo.url) : null, 22);

  return (
    <View style={{ paddingTop: 26 }}>
      <SectionHead
        en="Waiting for a visitor" th="ที่นี่รอคนไปเยือน" zh="等你到访"
        note={t({ en: 'Picked for its long gap in check-ins', th: 'เลือกจากที่เที่ยวที่ไม่มีเช็กอินมานาน', zh: '因久无人签到而选' })}
      />
      <Pressable
        onPress={() => { photo.launch(); onOpen(); }}
        accessibilityRole="button"
        accessibilityLabel={[t(place.name), line, care, hours, far, go].filter(Boolean).join(', ')}
        style={({ pressed }) => [shadow.card, {
          marginHorizontal: gutter, borderRadius: 22, borderWidth: 1, borderColor: color.neutral300,
          backgroundColor: color.surface, overflow: 'hidden', opacity: pressed ? 0.9 : 1,
          ...(wide ? { flexDirection: 'row' as const } : {}),
        }]}
      >
        {place.photo ? (
          <View ref={photo.ref} style={{ height: PICTURE, ...(wide ? { width: '42%' as const } : {}), backgroundColor: photoBackdrop(place.photo) }}>
            <Image
              source={{ uri: photoUri(place.photo.url) }} accessible={false}
              resizeMode={fitsWhole(place.photo) ? 'contain' : 'cover'} style={{ width: '100%', height: '100%' }}
            />
            <Credit text={`${t(creditWord(place.photo))} ${place.photo.credit}`} />
          </View>
        ) : null}
        <View style={{ flex: wide ? 1 : undefined, minWidth: 0, padding: 14, gap: 12, justifyContent: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Wait days={days} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Heading size={17} colour={color.text} numberOfLines={2}>{t(place.name)}</Heading>
              <Body size={13} colour={color.neutral700} style={{ marginTop: 3 }}>{line}</Body>
            </View>
          </View>
          {care || hours ? (
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 7 }}>
              <View style={{ paddingTop: 2 }}><Shield size={14} color={color.neutral600} strokeWidth={2} /></View>
              <Body size={13} colour={color.neutral700} style={{ flex: 1, minWidth: 0 }}>{[care, hours].filter(Boolean).join(' · ')}</Body>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <Label size={11} tracking={0.02} colour={color.neutral700} style={{ textTransform: 'none' }}>{far ?? ''}</Label>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Heading size={14} colour={color.brandDeep}>{go}</Heading>
              <ArrowRight size={16} color={color.brandDeep} strokeWidth={2.2} />
            </View>
          </View>
        </View>
      </Pressable>
    </View>
  );
}

/** The wait as a number to be seen from arm's length; a first visit has no number, so it is a footprint. */
function Wait({ days }: { days: number | null }) {
  return (
    <View
      accessible={false} importantForAccessibility="no-hide-descendants"
      style={{ minWidth: 64, minHeight: 64, paddingHorizontal: 8, borderRadius: 18, backgroundColor: color.goldSoft, alignItems: 'center', justifyContent: 'center' }}
    >
      {days === null ? <Footprints size={28} color={color.goldDeep} strokeWidth={1.9} /> : (
        <>
          <Heading size={26} colour={color.goldDeep}>{String(days)}</Heading>
          <Label size={10} tracking={0.04} colour={color.goldDeep}>{t({ en: 'days', th: 'วัน', zh: '天' })}</Label>
        </>
      )}
    </View>
  );
}

/** On the picture, because the licence asks for the name to travel with the work. */
function Credit({ text }: { text: string }) {
  return (
    <View style={{ position: 'absolute', right: 8, bottom: 8, maxWidth: '86%', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 9, backgroundColor: 'rgba(8,29,46,0.62)' }}>
      <Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 10 }}>{text}</Text>
    </View>
  );
}
