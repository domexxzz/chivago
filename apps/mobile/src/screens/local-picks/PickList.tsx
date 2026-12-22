/**
 * The island's businesses in Local Picks, one section per category.
 *
 * Under "All" every category gets its own heading and count, so 96 places
 * read as five short lists instead of one long one. Under a chip only that
 * category's section shows.
 */
import React from 'react';
import { Image, Linking, Pressable, View } from 'react-native';
import { Clock, ExternalLink, MapPin, Navigation, Phone, type LucideIcon } from 'lucide-react-native';

import type { Localised } from '@chivago/core';
import { color, radius, shadow } from '../../theme/index.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { RiseIn } from '../../components/motion/RiseIn.tsx';
import type { NavDestination } from '../../navigation/session.ts';
import { t } from '../../i18n/locale.ts';
import { photoUri } from '../../api/photos.ts';
import type { PickCategory, SichangPick } from './types.ts';

export interface PickSection {
  key: PickCategory;
  label: string;
  icon: LucideIcon;
  accent: string;
  pale: string;
}

/** Both languages filled, the missing one from the other: a brand or a Thai name is not translated here. */
export const pickName = (pick: SichangPick): Localised => ({
  en: pick.nameEn ?? pick.nameTh ?? '',
  th: pick.nameTh ?? pick.nameEn ?? '',
  // A business keeps its own name in Chinese too: the one on its sign, in Latin letters where it has one.
  zh: pick.nameEn ?? pick.nameTh ?? '',
});

/** Whether a pick answers a search, in either of its names or where it is. */
export function pickMatches(pick: SichangPick, query: string): boolean {
  if (!query) return true;
  return [pick.nameTh, pick.nameEn, pick.area].some((s) => s?.toLocaleLowerCase().includes(query));
}

const dial = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;

export function PickSections({
  picks, sections, onNavigate, showHeadings,
}: {
  picks: readonly SichangPick[];
  sections: readonly PickSection[];
  onNavigate?: (destination: NavDestination) => void;
  /** Under "All": a heading over each category. */
  showHeadings: boolean;
}) {
  return (
    <View style={{ gap: 22 }}>
      {sections.map((section) => {
        const inIt = picks.filter((pick) => pick.category === section.key);
        if (inIt.length === 0) return null;
        const Icon = section.icon;
        return (
          <View key={section.key} style={{ gap: 10 }}>
            {showHeadings ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: section.pale, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon size={18} color={section.accent} strokeWidth={2} />
                </View>
                <Heading size={19}>{section.label}</Heading>
                <Label size={11} colour={section.accent}>{String(inIt.length)}</Label>
                <View style={{ flex: 1, height: 1, backgroundColor: '#D3E7EF' }} />
              </View>
            ) : null}
            {inIt.map((pick) => <RiseIn key={pick.id}><PickRow pick={pick} accent={section.accent} onNavigate={onNavigate} /></RiseIn>)}
          </View>
        );
      })}
    </View>
  );
}

function PickRow({ pick, accent, onNavigate }: { pick: SichangPick; accent: string; onNavigate?: (destination: NavDestination) => void }) {
  const name = pickName(pick);
  const point = pick.lat !== undefined && pick.lng !== undefined ? { id: null, name, lat: pick.lat, lng: pick.lng } : null;
  const go = point && onNavigate ? () => onNavigate(point) : null;
  const outside = pick.link ?? pick.maps;
  const open = go ?? (outside ? () => { void Linking.openURL(outside); } : null);
  return (
    <Pressable
      onPress={open ?? undefined}
      disabled={!open}
      accessibilityRole="button"
      accessibilityLabel={t(name)}
      style={({ pressed }) => [shadow.sm, {
        padding: 14, borderRadius: radius.md, borderWidth: 1, borderColor: '#D7E8EF',
        backgroundColor: color.surface, gap: 6, opacity: pressed ? 0.85 : 1,
      }]}
    >
      {pick.photo ? (
        <View style={{ marginTop: -14, marginHorizontal: -14, marginBottom: 4 }}>
          <Image
            source={{ uri: photoUri(pick.photo.url) }}
            resizeMode="cover"
            accessibilityLabel={pick.photo.alt ?? t(name)}
            style={{ width: '100%', aspectRatio: 16 / 9, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md }}
          />
          <Body size={13} colour="#FFFFFF" numberOfLines={1} style={{ position: 'absolute', right: 8, bottom: 6, fontSize: 10, paddingHorizontal: 6, borderRadius: 4, backgroundColor: 'rgba(0, 0, 0, 0.45)' }}>
            {`📷 ${pick.photo.credit}`}
          </Body>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: accent }} />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Heading size={16} colour={color.text} numberOfLines={2}>{t(name)}</Heading>
          {pick.hours ? <Fact icon={Clock} text={pick.hours} /> : null}
          {pick.area ? <Fact icon={MapPin} text={pick.area} /> : null}
        </View>
        {pick.price ? <Label size={10} colour={accent} style={{ textTransform: 'none' }}>{pick.price}</Label> : null}
      </View>
      {pick.about ? <Body size={13} colour={color.neutral700} numberOfLines={2}>{pick.about}</Body> : null}
      {go || pick.phone || pick.link ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 }}>
          {go ? <Action icon={Navigation} label={t({ en: 'Directions', th: 'นำทาง', zh: '导航' })} onPress={go} accent={accent} /> : null}
          {pick.phone ? <Action icon={Phone} label={pick.phone} onPress={() => { void Linking.openURL(dial(pick.phone ?? '')); }} accent={accent} /> : null}
          {pick.link ? <Action icon={ExternalLink} label={t({ en: 'Page', th: 'เพจ', zh: '主页' })} onPress={() => { void Linking.openURL(pick.link ?? ''); }} accent={accent} /> : null}
        </View>
      ) : null}
    </Pressable>
  );
}

function Fact({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <Icon size={13} color={color.neutral500} />
      <Body size={13} colour={color.neutral700} numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>{text}</Body>
    </View>
  );
}

function Action({ icon: Icon, label, onPress, accent }: { icon: LucideIcon; label: string; onPress: () => void; accent: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        minHeight: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, borderColor: accent,
        flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.6 : 1,
      })}
    >
      <Icon size={14} color={accent} />
      <Label size={11} colour={accent} style={{ textTransform: 'none' }}>{label}</Label>
    </Pressable>
  );
}
