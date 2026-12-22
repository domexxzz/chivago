/**
 * The cards that rise over the map when a pin is tapped: a place or a
 * business, or a shoreline point of the wind-and-current run.
 */

import { Image, Pressable, Text, View } from 'react-native';
import { ChevronRight, Map as MapIcon, Navigation, Store } from 'lucide-react-native';
import type { ScoredPlace } from '@chivago/core';
import { fitsWhole, photoUri } from '../../api/photos.ts';
import { shopImageUri, type Shop } from '../../api/shops.ts';
import React from 'react';
import { color, gutter, shadow } from '../../theme/index.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { usePhotoLaunch } from '../../components/motion/PhotoFlight.tsx';
import { t } from '../../i18n/locale.ts';
import { formatDateTime, formatInteger } from '../../i18n/format.ts';
import type { CoastalDriftFile, CoastalDriftPoint } from '../../components/coastal-drift.ts';
import { mapShopCategory } from './shop-category.ts';

/**
 * The words a place may wear on the map card, in every language it needs.
 *
 * Keyed by the TAG in the seed. One entry today: the island gained a stay on
 * 15 November, and a guest house labelled "Place" beside a shop labelled
 * "ที่พัก" reads as the app knowing less about the thing it knows more about.
 *
 * The next kind joins it the day somebody writes its three words, which is
 * the whole admission price — a tag with no translation is not shown, because
 * a raw English tag would be a worse card for a Thai reader, not a better one.
 */
const PLACE_KIND: Record<string, { en: string; th: string; zh: string } | undefined> = {
  Accommodation: { en: 'Accommodation', th: 'ที่พัก', zh: '住宿' },
};

export function MapSelectionCard({
  place,
  shop,
  onOpen,
  onNavigate,
}: {
  place: ScoredPlace | null;
  shop: Shop | null;
  onOpen: () => void | undefined;
  onNavigate?: () => void;
}) {
  const photo = usePhotoLaunch(`place:${place?.id ?? ''}`, place?.photo && !fitsWhole(place.photo) ? photoUri(place.photo.url) : null, 16);
  if (!place && !shop) return null;
  const title = place ? t(place.name) : shop!.name;
  const image = place?.photo ? photoUri(place.photo.url) : shop?.coverUrl ? shopImageUri(shop.coverUrl) : null;
  /*
    A PLACE SAYS WHAT KIND OF THING IT IS, when the app has the word.

    The line beside a shop has always been its category - ที่พัก, ร้านอาหาร -
    and a place said only "Place", because it had nothing better to say. It
    does now: Koniix Garden Cottage is tagged Accommodation, and a card that
    calls a guest house "Place" while the shop beside it says "ที่พัก" is the
    map being vaguer about the thing it knows more about.

    ONLY TAGS WITH A TRANSLATION. Tags are English content written in the
    seed; printing one raw would hand a Thai reader "Accommodation" where
    they used to read สถานที่, which is a worse card, not a better one. So a
    tag appears here only once somebody has written it in all three
    languages, and everything else keeps the old word.
  */
  const kind = place?.tags.map((tag) => PLACE_KIND[tag]).find(Boolean);
  const eyebrow = place
    ? t(kind ?? { en: 'Place', th: 'สถานที่', zh: '地点' })
    : mapShopCategory(shop!.category);
  const detail = place
    ? `${t({ en: 'Healthy score', th: 'คะแนนสุขภาวะ', zh: '健康评分' })} ${place.healthyScore}`
    : shop!.rating === null
      ? t({ en: 'No reviews yet', th: 'ยังไม่มีรีวิว', zh: '暂无评价' })
      : `★ ${shop!.rating.toFixed(1)} (${shop!.reviewCount})`;
  return (
    <View>
      {onNavigate ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t({ en: `Navigate to ${title}`, th: `นำทางไป ${title}`, zh: `导航至 ${title}` })}
          onPress={onNavigate}
          style={({ pressed }) => [shadow.md, {
            // Left: Chivar Bot floats at the right edge, and sat on the word.
            alignSelf: 'flex-start',
            marginBottom: 10,
            minHeight: 46,
            paddingHorizontal: 18,
            borderRadius: 23,
            backgroundColor: pressed ? '#006A94' : '#008FB5',
            borderWidth: 2,
            borderColor: color.surface,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }]}
        >
          <Navigation size={20} color={color.surface} fill="rgba(255,255,255,0.18)" strokeWidth={2.6} />
          <Text style={{ color: color.surface, fontSize: 15, lineHeight: 20, fontWeight: '800' }}>
            {t({ en: 'Navigate', th: 'นำทาง', zh: '导航' })}
          </Text>
        </Pressable>
      ) : null}
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t({ en: `Open details for ${title}`, th: `เปิดรายละเอียด ${title}`, zh: `查看 ${title} 详情` })}
      onPress={() => { photo.launch(); onOpen(); }}
      style={({ pressed }) => [shadow.md, {
        minHeight: 104,
        padding: 10,
        borderRadius: 22,
        backgroundColor: color.surface,
        borderWidth: 1,
        borderColor: '#D4E9EF',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        opacity: pressed ? 0.88 : 1,
      }]}
    >
      <View ref={photo.ref} style={{ width: 88, height: 82, borderRadius: 16, overflow: 'hidden', backgroundColor: '#DDF4FA', alignItems: 'center', justifyContent: 'center' }}>
        {image ? <Image source={{ uri: image }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : place ? <MapIcon size={32} color={color.brand} /> : <Store size={32} color="#F77F00" />}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Label size={9} tracking={0.12} colour={place ? color.accent700 : color.brand}>{eyebrow}</Label>
        <Text numberOfLines={1} style={{ marginTop: 3, color: color.text, fontSize: 18, lineHeight: 23, fontWeight: '800' }}>{title}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 7 }}>
          <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: place && place.healthyScore >= 65 ? '#22A75A' : shop?.rating !== null && shop?.rating !== undefined ? '#F59E0B' : '#94A3B8' }} />
          <Body size={13} colour={color.neutral700}>{detail}</Body>
        </View>
      </View>
      <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: color.brandSoft }}>
        <ChevronRight size={22} color={color.brand} strokeWidth={2.5} />
      </View>
    </Pressable>
    </View>
  );
}

export function CoastalDriftSelectionCard({ point, file }: { point: CoastalDriftPoint; file: CoastalDriftFile | null }) {
  const fill = point.attention === 'higher' ? '#F47B20' : point.attention === 'watch' ? '#F2B84B' : '#8CA3A9';
  const arrival = point.firstHours === null
    ? t({ en: 'No first-contact time in this model run', th: 'ไม่มีเวลาแตะฝั่งครั้งแรกในผลจำลองชุดนี้', zh: '本次模型运行无首次触岸时间' })
    : t({ en: `First modelled contact around ${point.firstHours} hours`, th: `แบบจำลองเริ่มแตะฝั่งราว ${point.firstHours} ชม.`, zh: `模型约在 ${point.firstHours} 小时后首次触岸` });
  return (
    <View style={[shadow.md, { padding: 14, borderRadius: 20, backgroundColor: color.surface, borderWidth: 1, borderColor: '#CFE4EA' }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 38, height: 38, borderRadius: 11, backgroundColor: fill, borderWidth: 3, borderColor: color.surface, alignItems: 'center', justifyContent: 'center' }}><Heading size={13} colour="#102A3A">{point.rank}</Heading></View>
        <View style={{ flex: 1 }}>
          <Label size={9} tracking={0.1} colour="#0B6D83">{t(point.attentionLabel).toUpperCase()}</Label>
          <Heading size={16}>{t(point.sideLabel)} · {t(point.locationLabel)}</Heading>
        </View>
      </View>
      <Body size={13} colour={color.neutral800} style={{ marginTop: 9 }}>{arrival}</Body>
      <Body size={13} colour="#5A6E79" style={{ marginTop: 5 }}>{t({
        en: `The ${file?.window ?? 6}-hour research run recorded ${formatInteger(point.count)} simulated shoreline contacts here. This number is not pieces of rubbish.`,
        th: `ผลจำลอง ${file?.window ?? 6} ชั่วโมงมีอนุภาคสมมติแตะชายฝั่งตรงนี้ ${formatInteger(point.count)} ครั้ง ตัวเลขนี้ไม่ใช่จำนวนชิ้นขยะ`,
        zh: `${file?.window ?? 6} 小时研究模型在此记录 ${formatInteger(point.count)} 次模拟触岸；该数字不是垃圾件数。`,
      })}</Body>
      <View style={{ marginTop: 9, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#E2EEF2' }}>
        <Body size={13} colour="#6B7F89">{t({ en: 'Source', th: 'แหล่งข้อมูล', zh: '数据源' })}: {file?.source ?? '—'}</Body>
        <Body size={13} colour="#6B7F89" style={{ marginTop: 2 }}>{t({ en: 'Model issued', th: 'ออกผลจำลอง', zh: '模型发布' })}: {file?.issued ? formatDateTime(file.issued) : '—'} · {t({ en: 'Uncalibrated', th: 'ยังไม่ผ่านการสอบเทียบ', zh: '未校准' })}</Body>
      </View>
    </View>
  );
}

/**
 * THE SHEET'S HEADER: THE ONE LINE OR CARD ABOVE THE LIST.
 *
 * Four things can stand there and exactly one ever does - a selected drift
 * point, a selected place or business, the quests at a tapped island pin, or
 * failing all of those, a line saying what the sheet is a list OF.
 *
 * It is ONE component, and that is the whole point. The screen used to decide
 * between them with a chain of ternaries over a `pinCard` variable, and the
 * day that variable became an element that renders null instead of `null`
 * itself, every fall-through below it stopped happening: the header said
 * nothing at all, silently, because an empty element is still truthy. Asking
 * the question once, here, in terms of the DATA, cannot go wrong that way.
 *
 * `drift` is already narrowed by the caller to "a point, AND the drift layer
 * is the one being drawn": a card about a point under a layer that is no
 * longer on screen is a card about something invisible.
 */
export function MapSheetHeader({
  drift, driftFile, place, shop, questCard, driftMode, questMode, questCount, placeCount,
  onOpenPlace, onOpenShop, onNavigate, onNavigateShop,
}: {
  drift: CoastalDriftPoint | null;
  driftFile: CoastalDriftFile | null;
  place: ScoredPlace | null;
  shop: Shop | null;
  /** The quests at the island pin that was tapped, already built by the screen. */
  questCard: React.ReactNode;
  driftMode: boolean;
  questMode: boolean;
  questCount: number;
  placeCount: number;
  onOpenPlace: (id: string) => void;
  onOpenShop?: (id: string) => void;
  onNavigate?: (place: ScoredPlace) => void;
  onNavigateShop?: (shop: Shop) => void;
}) {
  if (drift) return <Framed><CoastalDriftSelectionCard point={drift} file={driftFile} /></Framed>;
  if (place || shop) {
    return (
      <Framed>
        <MapSelectionCard
          place={place}
          shop={shop}
          onOpen={() => place ? onOpenPlace(place.id) : shop ? onOpenShop?.(shop.id) : undefined}
          /*
            A business the owner never put on the map has nowhere to be
            navigated to, so it is offered no Directions button rather than
            one that does nothing.
          */
          onNavigate={place && onNavigate
            ? () => onNavigate(place)
            : shop && shop.lat !== null && shop.lng !== null && onNavigateShop
              ? () => onNavigateShop(shop)
              : undefined}
        />
      </Framed>
    );
  }
  if (questCard) return <>{questCard}</>;
  return (
    <View style={{ paddingHorizontal: gutter, paddingBottom: 12 }}>
      <Body size={14} style={{ fontWeight: '700' }}>
        {driftMode
          ? t({ en: 'Wind & current around the island', th: 'ลมและกระแสน้ำรอบเกาะ', zh: '海岛周边的风与洋流' })
          : questMode ? t({
            en: `${questCount} quests on the island`,
            th: `เควสต์บนเกาะ ${questCount} ภารกิจ`,
            zh: `岛上有 ${questCount} 个任务`,
          }) : t({
            en: `${placeCount} places on the map`,
            th: `สถานที่บนแผนที่ ${placeCount} แห่ง`,
            zh: `地图上有 ${placeCount} 个地点`,
          })}
      </Body>
    </View>
  );
}

/** The padding a card gets when it stands in the header. One rule, two cards. */
const Framed = ({ children }: { children: React.ReactNode }) => (
  <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>{children}</View>
);
