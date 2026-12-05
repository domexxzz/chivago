/**
 * One operator's listing, as a traveller meets it on the Ask screen.
 *
 * UX review item 4: a boat trip was a compass icon on grey, with nothing to
 * read before its price. The card now leads with the operator's own
 * photograph and the facts they stated - how long, when it leaves, what comes
 * with it, how many it takes.
 *
 * NOTHING IS FILLED IN. With no photograph the card shows the listing's kind,
 * never a stock view or another place's picture; a fact the operator did not
 * state is not shown at all, rather than as a dash or a guess. A stay with no
 * photograph of its own arrives with its property's first one, which the
 * operator put up in the accommodation workspace (the server's choice, not
 * this card's).
 */

import React, { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import {
  BedDouble, Car, Check, ChevronRight, Clock, Compass, Sparkles, Timer, Users,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { tint, type TintKey } from '@chivago/tokens';
import {
  LICENCE_STATED, LISTING_KIND_LABEL, listingFacts, strings,
  type ListingCard, type ListingFactKind,
} from '@chivago/core';
import { photoUri } from '../../api/photos.ts';
import { color, gutter, onFill, radius, shadow } from '../../theme/index.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';
import { formatInteger } from '../../i18n/format.ts';

/** Tall enough to show a boat and its water; short enough for two cards a screen. */
const PHOTO_HEIGHT = 170;
/** Without a photograph the kind band stays short: an icon is not a view. */
const KIND_BAND_HEIGHT = 84;
const CARD_BORDER = '#DCEFF5';

/** What kind of operator a listing is, said with an icon on a flat tint. */
export const KIND_LOOK: Record<ListingCard['kind'], { Icon: LucideIcon; tone: TintKey }> = {
  stay: { Icon: BedDouble, tone: 'peach' },
  tour: { Icon: Compass, tone: 'sky' },
  experience: { Icon: Sparkles, tone: 'lilac' },
  transfer: { Icon: Car, tone: 'teal' },
};

const FACT_ICON: Record<ListingFactKind, LucideIcon> = {
  duration: Timer,
  departs: Clock,
  includes: Check,
  group: Users,
};

/** "Example · not a real business", on the picture where it cannot be missed. */
function ExampleBadge() {
  return (
    <View
      style={{
        position: 'absolute', top: 10, left: 10, paddingHorizontal: 9, paddingVertical: 4,
        borderRadius: radius.lg, backgroundColor: color.accent2,
      }}
    >
      <Label size={10} tracking={0.08} colour={onFill.accent2}>{t(strings.ask.example)}</Label>
    </View>
  );
}

/** The operator's photograph, or the kind's band when there is none or it will not load. */
function Lead({ listing }: { listing: ListingCard }) {
  const [failed, setFailed] = useState(false);
  const look = KIND_LOOK[listing.kind] ?? KIND_LOOK.tour;
  const showPhoto = listing.photoUrl !== null && !failed;
  return (
    <View style={{ borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md, overflow: 'hidden' }}>
      {showPhoto ? (
        <Image
          source={{ uri: photoUri(listing.photoUrl!) }}
          resizeMode="cover"
          onError={() => setFailed(true)}
          style={{ width: '100%', height: PHOTO_HEIGHT, backgroundColor: tint[look.tone].fill }}
        />
      ) : (
        <View
          style={{
            height: KIND_BAND_HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end',
            gap: 8, paddingHorizontal: 16, backgroundColor: tint[look.tone].fill,
          }}
        >
          <look.Icon size={30} color={tint[look.tone].ink} strokeWidth={1.7} />
        </View>
      )}
      {listing.example ? <ExampleBadge /> : null}
    </View>
  );
}

function FactChips({ listing }: { listing: ListingCard }) {
  const facts = listingFacts(listing);
  if (facts.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
      {facts.map((fact) => {
        const Icon = FACT_ICON[fact.kind];
        return (
          <View
            key={fact.kind}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5,
              borderRadius: radius.lg, backgroundColor: color.brandSoft, maxWidth: '100%',
            }}
          >
            <Icon size={13} color={color.brandDeep} strokeWidth={2} />
            <Body size={13} colour={color.brandDeep} style={{ flexShrink: 1 }}>{t(fact.text)}</Body>
          </View>
        );
      })}
    </View>
  );
}

/** The one thing to do with the card, said where the thumb lands. */
function Footer({ listing }: { listing: ListingCard }) {
  if (listing.kind === 'stay') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 12 }}>
        <Label size={10} tracking={0.05} colour={color.brand}>{t(strings.ask.viewStay)}</Label>
        <ChevronRight size={16} color={color.brand} />
      </View>
    );
  }
  return (
    <View
      style={{
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10,
        marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: CARD_BORDER,
      }}
    >
      <Body size={13} colour={color.neutral700} style={{ flex: 1 }}>{t(strings.ask.notABookingShort)}</Body>
      <View
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, paddingHorizontal: 16,
          borderRadius: radius.lg, backgroundColor: color.ctaDeep,
        }}
      >
        <Label size={11} tracking={0.05} colour={onFill.ctaDeep}>{t(strings.ask.askCta)}</Label>
        <ChevronRight size={15} color={onFill.ctaDeep} />
      </View>
    </View>
  );
}

/** Each line the card shows, in the order it shows them. */
export function cardLines(listing: ListingCard): { price: string; answers: string | null; licence: string | null } {
  return {
    price: listing.fromTHB === null
      ? t(strings.ask.noPrice)
      : t(strings.ask.fromPrice(formatInteger(listing.fromTHB))),
    answers: listing.responseHours === null ? null : t(strings.ask.usuallyAnswers(String(listing.responseHours))),
    licence: listing.licenceNo === null ? null : `${listing.licenceNo} · ${t(LICENCE_STATED)}`,
  };
}

/**
 * Everything the card says, for a screen reader. A labelled button stands in
 * for its children, so a line left out here is a line a VoiceOver user never
 * hears - the price, and the sentence saying this is not a booking, included.
 */
function spokenCard(listing: ListingCard): string {
  const lines = cardLines(listing);
  return [
    `${t(strings.ask.operators)}: ${t(listing.title)}`,
    `${listing.operatorName}, ${listing.whereLabel}`,
    ...listingFacts(listing).map((f) => t(f.text)),
    lines.price,
    lines.answers,
    lines.licence,
    listing.example ? t(strings.ask.example) : null,
    listing.kind === 'stay' ? t(strings.ask.viewStay) : t(strings.ask.notABookingShort),
  ].filter((line): line is string => line !== null)
    // A line that ends its own sentence would otherwise be read "it.. Example".
    .map((line) => line.replace(/[.。]\s*$/, ''))
    .join('. ');
}

/**
 * The whole card is one button: the photograph, the facts and the "Ask" pill
 * all open the same thing, and a screen reader hears it once, whole.
 */
export function ListingRow({ listing, onAsk }: { listing: ListingCard; onAsk: () => void }) {
  const lines = cardLines(listing);
  return (
    <Pressable
      onPress={onAsk}
      accessibilityRole="button"
      accessibilityLabel={spokenCard(listing)}
      style={[shadow.card, {
        marginHorizontal: gutter,
        marginTop: 12,
        backgroundColor: color.surface,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: CARD_BORDER,
      }]}
    >
      {/* Keyed by the address, so a photograph that failed once is tried
          again when a refetch brings a new one. */}
      <Lead key={listing.photoUrl ?? 'none'} listing={listing} />
      <View style={{ padding: 14 }}>
        <Label size={10} tracking={0.12}>{t(LISTING_KIND_LABEL[listing.kind])}</Label>
        <Heading size={16} style={{ marginTop: 3 }}>{t(listing.title)}</Heading>
        <Label size={11} tracking={0} style={{ textTransform: 'none', marginTop: 2 }}>
          {`${listing.operatorName} · ${listing.whereLabel}`}
        </Label>
        <FactChips listing={listing} />
        <Body size={13} colour={color.neutral700} style={{ marginTop: 10 }}>{lines.price}</Body>
        {lines.answers === null ? null : <Body size={13} colour={color.neutral700}>{lines.answers}</Body>}
        {lines.licence === null ? null : (
          <Label size={10} tracking={0} style={{ textTransform: 'none', marginTop: 4 }}>{lines.licence}</Label>
        )}
        <Footer listing={listing} />
      </View>
    </Pressable>
  );
}
