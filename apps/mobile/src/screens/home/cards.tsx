/**
 * A place as one row of Home's short list, and the category palette that
 * tells a beach from a museum before the name is read.
 *
 * A place without a photograph wears its habitat instead, which is also here.
 *
 * A ROW, NOT A CARD. This was a sideways rail of 280px cards, places and
 * shops together, every one in the area - twenty-four on Ko Sichang - with
 * a filter over it. Home now offers three places and hands "all of them" to
 * the map, so each is a row a thumb can take in at once: the picture, what
 * kind of place it is, its name, how far, and its score.
 */

import React from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { isFeatured, type Localised, isHighScore, strings, wayThere, type ScoredPlace } from '@chivago/core';
import { creditWord, fitsWhole, photoBackdrop, photoUri } from '../../api/photos.ts';
import {
  Grid2X2, HeartPulse, MapPin, Shield, Sparkles, Trees, Utensils, Waves, ChevronRight, type LucideIcon,
} from 'lucide-react-native';
import { type Here } from '../../state/here.ts';
import { color, onFill, radius, shadow } from '../../theme/index.ts';
import { Heading, Label } from '../../components/Type.tsx';
import { usePhotoLaunch } from '../../components/motion/PhotoFlight.tsx';
import { t } from '../../i18n/locale.ts';

const PLACE_CATEGORY: Record<string, { label: Localised; Icon: LucideIcon; accent: string; pale: string }> = {
  Beach: { label: { en: 'Beach', th: 'ชายหาด', zh: '海滩' }, Icon: Waves, accent: '#087EA4', pale: '#DFF5FB' },
  Hospital: { label: { en: 'Hospital', th: 'โรงพยาบาล', zh: '医院' }, Icon: HeartPulse, accent: '#B23A48', pale: '#FCE8EB' },
  Museum: { label: { en: 'Museum', th: 'พิพิธภัณฑ์', zh: '博物馆' }, Icon: Sparkles, accent: '#7653A6', pale: '#F0EAF8' },
  'Palace grounds': { label: { en: 'Historic place', th: 'สถานที่ประวัติศาสตร์', zh: '历史景点' }, Icon: Sparkles, accent: '#9A6515', pale: '#FFF3D8' },
  'Ferry pier': { label: { en: 'Ferry pier', th: 'ท่าเรือเฟอร์รี', zh: '渡轮码头' }, Icon: MapPin, accent: '#087EA4', pale: '#DFF5FB' },
  'Shops and food': { label: { en: 'Shops & food', th: 'ร้านค้าและอาหาร', zh: '商店与餐饮' }, Icon: Utensils, accent: '#A45B18', pale: '#FFF0DC' },
  Accommodation: { label: { en: 'Accommodation', th: 'ที่พัก', zh: '住宿' }, Icon: Grid2X2, accent: '#087EA4', pale: '#DFF5FB' },
  Park: { label: { en: 'Park', th: 'สวนสาธารณะ', zh: '公园' }, Icon: Trees, accent: '#267A50', pale: '#E3F5E9' },
  'Green space': { label: { en: 'Green space', th: 'พื้นที่สีเขียว', zh: '绿地' }, Icon: Trees, accent: '#267A50', pale: '#E3F5E9' },
  'Healthy food': { label: { en: 'Healthy food', th: 'อาหารเพื่อสุขภาพ', zh: '健康餐饮' }, Icon: Utensils, accent: '#A45B18', pale: '#FFF0DC' },
  'Food court': { label: { en: 'Food court', th: 'ศูนย์อาหาร', zh: '美食广场' }, Icon: Utensils, accent: '#A45B18', pale: '#FFF0DC' },
  Wellness: { label: { en: 'Wellness', th: 'สุขภาวะ', zh: '康养' }, Icon: HeartPulse, accent: '#B23A48', pale: '#FCE8EB' },
  Landmark: { label: { en: 'Landmark', th: 'แลนด์มาร์ก', zh: '地标' }, Icon: MapPin, accent: '#7653A6', pale: '#F0EAF8' },
  Library: { label: { en: 'Library', th: 'ห้องสมุด', zh: '图书馆' }, Icon: Grid2X2, accent: '#315F91', pale: '#E7F0FA' },
};

/** What kind of place this is, in the words its own meta line starts with: "Beach", "Hospital". */
export function placeKind(place: ScoredPlace): string {
  return place.meta.split(' · ')[0]?.trim() || 'Place';
}

function placeAppearance(place: ScoredPlace): { label: string; Icon: LucideIcon; accent: string; pale: string } {
  const raw = placeKind(place);
  const known = PLACE_CATEGORY[raw];
  if (known) return { ...known, label: t(known.label) };
  return { label: t({ en: raw, th: 'สถานที่', zh: '地点' }), Icon: MapPin, accent: '#087EA4', pale: '#DFF5FB' };
}

/** The thumbnail's side, in points. */
const THUMB = 72;

export function PlaceRow({ place, here, onPress }: { place: ScoredPlace; here: Here | null; onPress: () => void }) {
  const high = isHighScore(place.healthyScore);
  const way = here ? wayThere(here, place) : null;
  const far = way ? (way.arrived ? t(strings.place.arrivedShort) : t(way.distance)) : null;
  const { label: category, Icon, accent } = placeAppearance(place);
  const featured = isFeatured(place.id);
  const photo = usePhotoLaunch(`place:${place.id}`, place.photo && !fitsWhole(place.photo) ? photoUri(place.photo.url) : null, 14);

  return (
    <Pressable
      onPress={() => { photo.launch(); onPress(); }}
      accessibilityRole="button"
      accessibilityLabel={[
        t(place.name),
        `${t(strings.place.healthyScore)} ${place.healthyScore}`,
        ...(way ? [way.arrived ? t(strings.place.arrived) : t(strings.place.away(t(way.distance), t(way.direction)))] : []),
      ].join(', ')}
      style={({ pressed }) => [shadow.card, {
        flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, minHeight: THUMB + 20,
        backgroundColor: color.surface, borderRadius: radius.md, borderWidth: 1, borderColor: color.neutral300,
        opacity: pressed ? 0.86 : 1,
      }]}
    >
      <View ref={photo.ref} style={{ width: THUMB, height: THUMB, borderRadius: 14, overflow: 'hidden', backgroundColor: photoBackdrop(place.photo) }}>
        {place.photo ? (
          <Image
            source={{ uri: photoUri(place.photo.url) }}
            // A logo is drawn to its own edges: cropped to fill, the venue's
            // name comes off its own mark. Fitted whole instead.
            resizeMode={fitsWhole(place.photo) ? 'contain' : 'cover'}
            style={{ width: '100%', height: '100%' }}
            accessibilityLabel={`${t(place.name)}, ${t(creditWord(place.photo))} ${place.photo.credit}`}
          />
        ) : (
          <NoPhotograph place={place} small />
        )}
      </View>

      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Icon size={12} color={accent} strokeWidth={2.2} />
          <Text numberOfLines={1} style={{ flexShrink: 1, color: accent, fontSize: 10, letterSpacing: 0.8, textTransform: 'uppercase', fontWeight: '700' }}>{category}</Text>
        </View>
        <Text numberOfLines={2} style={{ marginTop: 3, fontSize: 16, lineHeight: 22, fontWeight: '700', color: color.text }}>{t(place.name)}</Text>
        {far || featured ? (
          <View style={{ marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {far ? <Label size={11} tracking={0.02} colour={color.neutral700} style={{ textTransform: 'none' }}>{far}</Label> : null}
            {/*
              Why this row is at the front. The list is otherwise ordered by
              distance, so a place placed ahead of it says so on its own face
              rather than leaving a reader to assume it is the nearest or the
              best (featured.ts).
            */}
            {featured ? (
              <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 10, backgroundColor: color.goldSoft }}>
                <Label size={10} tracking={0.04} colour={color.goldDeep}>{t(strings.place.featuredBadge)}</Label>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      <View style={{ alignItems: 'center', gap: 2 }}>
        <View style={{ minWidth: 38, paddingVertical: 4, paddingHorizontal: 8, borderRadius: 14, alignItems: 'center', backgroundColor: high ? color.accent : color.brand }}>
          <Heading size={13} colour={onFill.brand}>{String(place.healthyScore)}</Heading>
        </View>
        <ChevronRight size={16} color={color.neutral500} strokeWidth={2} />
      </View>
    </Pressable>
  );
}

/**
 * A place with no photograph yet.
 *
 * Not a grey box, and not somebody else's photograph either: the five campus
 * places had nothing under a licence anywhere in the open sources (Commons,
 * Wikipedia, Openverse, checked on 8 September), so until the team's own
 * photographs land in `public/media/places/` the row wears its habitat -
 * the layer's tint and mark - and says so to a screen reader. A picture of
 * a different building would have been the one lie on the screen.
 */
const HABITAT: Record<string, { Mark: LucideIcon; tint: string; tone: string }> = {
  Green: { Mark: Trees, tint: color.accent100, tone: color.accent500 },
  Wellness: { Mark: HeartPulse, tint: color.brandSoft, tone: color.brand },
  Food: { Mark: Utensils, tint: color.goldSoft, tone: color.gold },
  Safe: { Mark: Shield, tint: color.neutral200, tone: color.neutral500 },
  Quest: { Mark: Sparkles, tint: color.goldSoft, tone: color.goldDeep },
};

function NoPhotograph({ place, small = false }: { place: ScoredPlace; small?: boolean }) {
  const habitat = HABITAT[place.layer] ?? HABITAT.Safe!;
  return (
    <View
      accessibilityLabel={`${t(place.name)}, ${t(strings.place.noPhotoYet)}`}
      style={{ width: '100%', height: '100%', backgroundColor: habitat.tint, alignItems: 'center', justifyContent: 'center' }}
    >
      {place.id === 'mangrove' ? (
        <Image
          source={{ uri: photoUri('/media/illustrations/mangrove-habitat-v1.jpg') }}
          accessible={false}
          resizeMode="cover"
          style={{ position: 'absolute', top: 0, bottom: 24, width: '100%' }}
        />
      ) : null}
      <View style={{ opacity: 0.45 }}>
        <habitat.Mark size={small ? 28 : 44} color={habitat.tone} strokeWidth={1.6} />
      </View>
      {/* A thumbnail is too small to letter: the name is beside it. */}
      {small ? null : (
        <Label size={9} tracking={0.14} colour={habitat.tone} style={{ position: 'absolute', bottom: 8, right: 10, opacity: 0.9 }}>
          {place.short}
        </Label>
      )}
    </View>
  );
}
