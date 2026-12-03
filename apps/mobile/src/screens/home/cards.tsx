/**
 * The two cards the rail is made of, a place and a shop, and the category
 * palette that tells a beach from a museum before the name is read.
 *
 * A place without a photograph wears its habitat instead, which is also here.
 */

import React from 'react';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { Image, Pressable, Text, View } from 'react-native';
import { isFeatured, type Localised, isHighScore, strings, wayThere, type ScoredPlace } from '@chivago/core';
import { creditWord, fitsWhole, photoBackdrop, photoUri } from '../../api/photos.ts';
import { shopImageUri, type Shop } from '../../api/shops.ts';
import { GuideLanguageFlag, guideLanguageLabel } from '../../components/GuideLanguageFlag.tsx';
import { DEFAULT_APPEARANCE, serviceAppearance, shopCategoryLabel } from '../../components/ShopCategory.tsx';
import {
  Grid2X2, Star, ArrowRight, HeartPulse, MapPin, Shield, Sparkles, Trees, Utensils, Waves, type LucideIcon,
} from 'lucide-react-native';
import { type Here } from '../../state/here.ts';
import { color, onFill, platformShadow, shadow } from '../../theme/index.ts';
import { Heading, Label } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';

export function ShopCard({ shop, onPress, width }: { shop: Shop; onPress: () => void; width: number }) {
  const [failedPhoto, setFailedPhoto] = React.useState<string | null>(null);
  const [focused, setFocused] = React.useState(false);
  const [hovered, setHovered] = React.useState(false);
  const guide = shop.serviceType === 'guide';
  const category = guide ? 'ไกด์นำเที่ยว' : shop.category;
  const { icon: Icon, accent, pale } = serviceAppearance[category] ?? DEFAULT_APPEARANCE;
  const photo = guide ? shop.guideProfilePhotoUrl || shop.coverUrl : shop.coverUrl;
  const rated = shop.rating !== null && shop.reviewCount > 0;
  return <Pressable onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
    accessibilityRole="button" accessibilityLabel={`${shopCategoryLabel(category)}: ${shop.name}`}
    style={({ pressed }) => [shadow.card, { width, minWidth: 0, borderRadius: 22, backgroundColor: color.surface, overflow: 'hidden', borderWidth: 2, borderColor: focused ? color.brand : hovered ? color.neutral400 : color.neutral300, opacity: pressed ? 0.8 : 1, transform: [{ translateY: hovered ? -2 : 0 }] }]}>
    <View style={{ aspectRatio: 1.55, backgroundColor: pale, alignItems: 'center', justifyContent: 'center' }}>
      {photo && failedPhoto !== photo ? <Image source={{ uri: shopImageUri(photo) }} resizeMode="cover" onError={() => setFailedPhoto(photo)} style={{ width: '100%', height: '100%' }} /> : <Icon size={48} color={accent} strokeWidth={1.3} />}
    </View>
    <View style={{ paddingHorizontal: 16, paddingBottom: 16, flex: 1 }}>
      <View style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 5, borderColor: color.surface, backgroundColor: accent, alignItems: 'center', justifyContent: 'center', marginTop: -26, marginBottom: 10 }}><Icon size={23} color="#fff" /></View>
      <Text style={{ color: accent, fontSize: 10, letterSpacing: 1, textTransform: 'uppercase', fontWeight: '700', marginBottom: 6 }}>{shopCategoryLabel(category)}</Text>
      <Text numberOfLines={2} style={{ fontSize: 17, lineHeight: 24, fontWeight: '700', color: color.text, minHeight: 48 }}>{shop.name}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginVertical: 8 }}>
        <Star size={14} color={rated ? color.goldDeep : color.neutral500} />
        <Text style={{ fontSize: 12, color: color.neutral700, flexShrink: 1 }}>{rated ? `${shop.rating!.toFixed(1)} (${shop.reviewCount})` : t({ en: 'No reviews yet', th: 'ยังไม่มีรีวิว', zh: '还没有评价' })}</Text>
      </View>
      {shop.description ? <Text numberOfLines={2} style={{ color: color.neutral700, fontSize: 13, lineHeight: 20, marginBottom: 12 }}>{shop.description}</Text> : null}
      {guide && shop.guideLanguages.length > 0 ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>{shop.guideLanguages.slice(0, 3).map(language => <View key={language} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, padding: 5, borderRadius: 8, backgroundColor: pale }}><GuideLanguageFlag language={language} size={17} /><Text style={{ fontSize: 11, color: color.text }}>{guideLanguageLabel(language)}</Text></View>)}</View> : null}
      <View style={{ marginTop: 'auto', paddingTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <Text style={{ color: accent, fontSize: 13, flexShrink: 1, fontWeight: '600' }}>{t({ en: 'View details', th: 'ดูรายละเอียด', zh: '查看详情' })}</Text>
        <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: pale, alignItems: 'center', justifyContent: 'center' }}><ArrowRight size={17} color={accent} /></View>
      </View>
    </View>
  </Pressable>;
}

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

function placeAppearance(place: ScoredPlace): { label: string; Icon: LucideIcon; accent: string; pale: string } {
  const raw = place.meta.split(' · ')[0]?.trim() || 'Place';
  const known = PLACE_CATEGORY[raw];
  if (known) return { ...known, label: t(known.label) };
  return { label: t({ en: raw, th: 'สถานที่', zh: '地点' }), Icon: MapPin, accent: '#087EA4', pale: '#DFF5FB' };
}

export function PlaceCard({ place, here, onPress, width = 204 }: { place: ScoredPlace; here: Here | null; onPress: () => void; width?: number }) {
  const high = isHighScore(place.healthyScore);
  const way = here ? wayThere(here, place) : null;
  const far = way ? (way.arrived ? t(strings.place.arrivedShort) : t(way.distance)) : null;
  const { label: category, Icon, accent, pale } = placeAppearance(place);
  const rated = place.reviews.average !== null && place.reviews.count > 0;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[
        t(place.name),
        `${t(strings.place.healthyScore)} ${place.healthyScore}`,
        ...(way ? [way.arrived ? t(strings.place.arrived) : t(strings.place.away(t(way.distance), t(way.direction)))] : []),
      ].join(', ')}
      style={[
        shadow.card,
        {
          width,
          backgroundColor: color.surface,
          borderRadius: 24,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: color.neutral300,
          ...platformShadow('0 4px 10px rgba(0, 119, 182, 0.10)', { shadowColor: color.brand, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.10, shadowRadius: 10, elevation: 3 }),
        },
      ]}
    >
      {/* A fitted logo sits on its own field colour, so the frame is the venue's panel, not a failed load. */}
      <View style={{ aspectRatio: 1.55, backgroundColor: photoBackdrop(place.photo), position: 'relative' }}>
        {place.photo ? (
          <Image
            source={{ uri: photoUri(place.photo.url) }}
            /*
              A logo is drawn to its own edges: cropped to fill, the venue's
              name comes off its own mark. Fitted whole instead.
            */
            resizeMode={fitsWhole(place.photo) ? 'contain' : 'cover'}
            style={{ width: '100%', height: '100%' }}
            accessibilityLabel={`${t(place.name)}, ${t(creditWord(place.photo))} ${place.photo.credit}`}
          />
        ) : (
          <NoPhotograph place={place} />
        )}

        <View style={{ pointerEvents: 'none', position: 'absolute', bottom: 0, left: 0, right: 0, height: 60 }}>
          <Svg width="100%" height="100%">
            <Defs><LinearGradient id="photoShade" x1="0%" y1="0%" x2="0%" y2="100%"><Stop offset="0" stopColor={color.brandDeep} stopOpacity="0" /><Stop offset="1" stopColor={color.brandDeep} stopOpacity="0.38" /></LinearGradient></Defs>
            <Rect width="100%" height="100%" fill="url(#photoShade)" />
          </Svg>
        </View>
        {/* Top left: Score chip */}
        <View
          style={{
            position: 'absolute', top: 10, left: 10, paddingVertical: 4, paddingHorizontal: 10,
            borderRadius: 16, backgroundColor: high ? color.accent : color.brand,
            flexDirection: 'row', alignItems: 'center', gap: 4,
            ...platformShadow('0 1px 3px rgba(0, 0, 0, 0.12)', { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.12, shadowRadius: 3 }),
          }}
        >
          <Heading size={12} colour={onFill.brand}>{String(place.healthyScore)}</Heading>
        </View>

        {/* Top right: Distance badge */}
        {far ? (
          <View
            style={{
              position: 'absolute', top: 10, right: 10, paddingVertical: 4, paddingHorizontal: 10,
              borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.92)',
              ...platformShadow('0 1px 3px rgba(0, 0, 0, 0.12)', { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.12, shadowRadius: 3 }),
            }}
          >
            <Label size={10} tracking={0.06} colour={color.neutral800}>{far}</Label>
          </View>
        ) : null}

        {/*
          Bottom left: why this card is at the front. The row is otherwise
          ordered by distance, so a place placed ahead of it says so on its
          own face rather than leaving a reader to assume it is the nearest
          or the best (featured.ts).
        */}
        {isFeatured(place.id) ? (
          <View
            style={{
              position: 'absolute', bottom: 10, left: 10, paddingVertical: 4, paddingHorizontal: 10,
              borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.92)',
              ...platformShadow('0 1px 3px rgba(0, 0, 0, 0.12)', { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.12, shadowRadius: 3 }),
            }}
          >
            <Label size={10} tracking={0.06} colour={color.neutral800}>{t(strings.place.featuredBadge)}</Label>
          </View>
        ) : null}
      </View>

      <View style={{ paddingHorizontal: 16, paddingBottom: 16, flex: 1 }}>
        <View testID={`place-category-icon-${place.id}`} style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 5, borderColor: color.surface, backgroundColor: accent, alignItems: 'center', justifyContent: 'center', marginTop: -26, marginBottom: 10 }}>
          <Icon size={23} color="#fff" />
        </View>
        <Text style={{ color: accent, fontSize: 10, letterSpacing: 1, textTransform: 'uppercase', fontWeight: '700', marginBottom: 6 }}>{category}</Text>
        <Text numberOfLines={2} style={{ fontSize: 17, lineHeight: 24, fontWeight: '700', color: color.text, minHeight: 48 }}>{t(place.name)}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginVertical: 8 }}>
          <Star size={14} color={rated ? color.goldDeep : color.neutral500} />
          <Text style={{ fontSize: 12, color: color.neutral700, flexShrink: 1 }}>
            {rated ? `${place.reviews.average!.toFixed(1)} (${place.reviews.count})` : t({ en: 'No reviews yet', th: 'ยังไม่มีรีวิว', zh: '还没有评价' })}
          </Text>
        </View>
        <Text numberOfLines={3} style={{ color: color.neutral700, fontSize: 13, lineHeight: 20, marginBottom: 12 }}>{t(place.blurb)}</Text>
        <Text numberOfLines={2} style={{ color: color.neutral700, fontSize: 11, lineHeight: 17, marginBottom: 8 }}>{place.meta}</Text>
        <View style={{ marginTop: 'auto', paddingTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <Text style={{ color: accent, fontSize: 13, flexShrink: 1, fontWeight: '600' }}>{t({ en: 'View details', th: 'ดูรายละเอียด', zh: '查看详情' })}</Text>
          <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: pale, alignItems: 'center', justifyContent: 'center' }}><ArrowRight size={17} color={accent} /></View>
        </View>
      </View>
    </Pressable>
  );
}

/**
 * A card with no photograph yet.
 *
 * Not a grey box, and not somebody else's photograph either: the five campus
 * places had nothing under a licence anywhere in the open sources (Commons,
 * Wikipedia, Openverse, checked on 8 September), so until the team's own
 * photographs land in `public/media/places/` the card wears its habitat -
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

function NoPhotograph({ place }: { place: ScoredPlace }) {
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
        <habitat.Mark size={44} color={habitat.tone} strokeWidth={1.6} />
      </View>
      <Label size={9} tracking={0.14} colour={habitat.tone} style={{ position: 'absolute', bottom: 8, right: 10, opacity: 0.9 }}>
        {place.short}
      </Label>
    </View>
  );
}
