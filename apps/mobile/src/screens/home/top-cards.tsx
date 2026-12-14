/**
 * What this area has on, at the very top of Home: a campus's services, its
 * buildings, a fair, and the food courts whose stalls take orders ahead. An
 * area with none of these draws nothing here.
 */

import { Pressable, Text, View } from 'react-native';
import { stallPlacesIn, type Fair, strings } from '@chivago/core';
import { StallsCard } from '../../components/Stalls.tsx';
import { ChevronRight } from 'lucide-react-native';
import { color, gutter, onFill, radius, shadow } from '../../theme/index.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';

/**
 * What this area has on at the top of Home: a fair's directory (docs/66),
 * then the food courts whose stalls take orders ahead, each as the place
 * screen shows it, named (docs/65). The first card floats over the header's
 * curve, the way Conditions does when none of these is here: the card's own
 * 12 above, less 42, puts its top 30 into the header.
 */
export function TopCards({ courts, fair, onOpenFair, onOpenCampus, onOpenBuildings }: {
  courts: ReturnType<typeof stallPlacesIn>;
  fair: Fair | null;
  onOpenFair?: () => void;
  onOpenCampus?: () => void;
  onOpenBuildings?: () => void;
}) {
  if (courts.length === 0 && !fair && !onOpenCampus && !onOpenBuildings) return null;
  return (
    <View style={{ marginTop: -42, paddingHorizontal: gutter }}>
      {onOpenCampus ? <CampusCard onOpen={onOpenCampus} /> : null}
      {onOpenBuildings ? <BuildingsCard onOpen={onOpenBuildings} /> : null}
      {fair && onOpenFair ? <FairCard fair={fair} onOpen={onOpenFair} /> : null}
      {courts.map((c) => <StallsCard key={c.placeId} placeId={c.placeId} placeName={t(c.source.name)} />)}
    </View>
  );
}

/** A university's own booking and services, one tap away. */
function CampusCard({ onOpen }: { onOpen: () => void }) {
  const title = t({ en: 'Booking and services', th: 'จองและบริการ', zh: '预订与服务' });
  const about = t({ en: 'Rooms, buses, clinic, library', th: 'ห้อง รถ ห้องพยาบาล หอสมุด', zh: '教室、班车、医务室、图书馆' });
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${about}`}
      style={[shadow.card, {
        marginTop: 12, padding: 16, gap: 12, flexDirection: 'row', alignItems: 'center',
        backgroundColor: color.text, borderRadius: radius.md,
      }]}
    >
      <View style={{ flex: 1 }}>
        <Heading size={18} tracking={-0.2} colour={onFill.text}>{title}</Heading>
        <Body size={14} colour={onFill.text} style={{ marginTop: 2 }}>{about}</Body>
      </View>
      <ChevronRight size={20} color={onFill.text} strokeWidth={2.2} />
    </Pressable>
  );
}

/**
 * The campus's buildings, one tap away: which faculty, which car park, which
 * hall of residence. Read from OpenStreetMap, so the card makes no claim about
 * a floor or a room - the screen says why.
 */
function BuildingsCard({ onOpen }: { onOpen: () => void }) {
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${t(strings.buildings.title)}. ${t(strings.buildings.open)}`}
      style={[shadow.card, {
        marginTop: 12, padding: 14, gap: 12, flexDirection: 'row', alignItems: 'center',
        backgroundColor: color.surface, borderRadius: radius.md, borderWidth: 1, borderColor: color.neutral300,
      }]}
    >
      <View style={{ width: 52, height: 52, borderRadius: radius.md, backgroundColor: color.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 26 }}>🏛️</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Label size={9} tracking={0.12} colour={color.brand}>{t(strings.buildings.kicker)}</Label>
        <Heading size={16} tracking={-0.2} style={{ marginTop: 2 }}>{t(strings.buildings.title)}</Heading>
        <Body size={13} colour={color.neutral700} style={{ marginTop: 2 }}>{t(strings.buildings.open)}</Body>
      </View>
      <ChevronRight size={20} color={color.neutral600} strokeWidth={2.2} />
    </Pressable>
  );
}

/**
 * A fair on in this area (docs/66): its directory, one tap away - which stall
 * is in which lot, found by name, by what it sells or by lot number. An
 * example plan says so on the card, in the coral of everything not real yet.
 */
function FairCard({ fair, onOpen }: { fair: Fair; onOpen: () => void }) {
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${t(fair.name)}. ${t(strings.fair.open)}${fair.example ? `. ${t(strings.fair.example)}` : ''}`}
      style={[shadow.card, {
        marginTop: 12, padding: 14, gap: 12, flexDirection: 'row', alignItems: 'center',
        backgroundColor: color.surface, borderRadius: radius.md, borderWidth: 1, borderColor: color.neutral300,
      }]}
    >
      <View style={{ width: 52, height: 52, borderRadius: radius.md, backgroundColor: color.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 26 }}>🧺</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Label size={9} tracking={0.12} colour={color.brand}>{t(strings.fair.kicker)}</Label>
        <Heading size={16} tracking={-0.2} style={{ marginTop: 2 }}>{t(fair.name)}</Heading>
        <Body size={13} colour={color.neutral700} style={{ marginTop: 2 }}>{t(strings.fair.find)}</Body>
        {fair.example ? (
          <Label size={9} tracking={0.08} colour={color.accent2} style={{ marginTop: 4 }}>{t(strings.fair.example)}</Label>
        ) : null}
      </View>
      <ChevronRight size={18} color={color.brand} strokeWidth={2.2} />
    </Pressable>
  );
}
