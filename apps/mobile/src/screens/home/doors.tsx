/**
 * The row of doors: the map, stays, quests, the
 * backpack, deals, the party, and the two that only appear where they have
 * somewhere to go.
 */

import React from 'react';
import { Image, Pressable, Text, View, useWindowDimensions, type ImageSourcePropType } from 'react-native';
import { type Localised, strings } from '@chivago/core';
import {
  Map as MapIcon, PartyPopper, Shell as ShellIcon, Ship, Sparkles, Ticket, Umbrella, Users, Wallet,
  type LucideIcon,
} from 'lucide-react-native';
import { doorTint } from '@chivago/tokens';
import { color, gutter } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';
import { WIDE_TABS_AT } from '../../components/Shell.tsx';
import type { KeptClear } from './keep-clear-bands.ts';
/*
  THE MAIN DOORS ARE DRAWINGS, NOT GLYPHS.

  They were lucide line icons tinted to the circle behind them, which is the
  right choice for a toolbar and the wrong one for the front door: seven
  one-weight outlines in seven pastel circles read as a settings menu rather
  than as somewhere to go.

  The supplied artwork is 512px with the drawing filling about a third of
  each, off-centre and at differing sizes - Map sat right of centre and
  Community left, and the two differed by a fifth in size. Pasted in as they
  came, the row stepped up and down. Each is cropped to its own ink, centred,
  and scaled to one optical size by scripts/normalise-menu-icons.py, which is
  kept so the next icon can be made to match rather than guessed at.
*/
import menuMapArt from '../../../assets/menu-map-v1.png';
import menuStaysArt from '../../../assets/menu-stays-v1.png';
import menuQuestsArt from '../../../assets/menu-quests-v1.png';
import menuWalletArt from '../../../assets/menu-wallet-v1.png';
import menuDealsArt from '../../../assets/menu-deals-v1.png';
import menuPartyArt from '../../../assets/menu-party-v1.png';
import menuTravelBoxArt from '../../../assets/menu-travel-box-v1.png';
import menuCommunityArt from '../../../assets/menu-community-v1.png';

export function Doors({
  onOpenMap, onOpenQuests, onOpenWallet, onOpenConcierge, onOpenImpact, onOpenSafety, onOpenParty,
  onOpenStays, onOpenMarket, onOpenSummon, onOpenCommunity, onOpenBoats, keptClear,
}: {
  onOpenMap: () => void; onOpenQuests: () => void; onOpenWallet: () => void; onOpenConcierge: () => void;
  onOpenImpact: () => void; onOpenSafety: () => void; onOpenParty: () => void; onOpenStays?: () => void;
  onOpenMarket: () => void; onOpenSummon?: () => void; onOpenCommunity?: () => void;
  /** Boats to the island. Optional like the two above: no door without one. */
  onOpenBoats?: () => void;
  /** Measures the row for the floating Chivar Bot to keep off. See `keep-clear-bands.ts`. */
  keptClear?: KeptClear;
}) {
  /*
    THE DRAWINGS ARE BACK, at the owner's request (21 December).

    The row went drawings (b0ec1ba, 15 Nov) -> line icons on tinted discs
    (077192b, 16 Dec) -> drawings again. Each time both sets stayed in the
    repository, which is why each switch is a change to which one renders and
    nothing more: a door with `art` shows its drawing, and the glyph on its
    disc is what a door without a drawing falls back to.

    `fill` and `ink` stay on every door for that fallback - a glyph with no
    disc behind it was the look nobody asked for.
  */
  type Door = {
    art?: ImageSourcePropType;
    icon?: LucideIcon;
    /** The disc behind the glyph, and the glyph's own colour. */
    fill?: string;
    ink?: string;
    name: Localised;
    accessibilityName?: Localised;
    onPress: () => void;
  };
  const doors: Door[] = [
    { art: menuMapArt, icon: MapIcon, fill: doorTint.map.fill, ink: doorTint.map.ink, name: strings.tabs.map, onPress: onOpenMap },
    { art: menuStaysArt, icon: Umbrella, fill: doorTint.stays.fill, ink: doorTint.stays.ink, name: strings.ask.context, onPress: onOpenStays ?? onOpenConcierge },
    /*
      THE BOAT, BESIDE THE STAYS DOOR, at the owner's request (25 December).

      It belongs here rather than three taps down a tab for the reason
      docs/61 already recorded about Stays: a screen nobody can find is a
      screen nobody uses, and getting to the island is the thing a traveller
      settles BEFORE where they sleep. Next to stays because the two are the
      same errand - how I get there and where I stay.

      NO DRAWING YET, so it falls back to a glyph on its tinted disc, which
      is what `fill` and `ink` are kept on every door for. When a boat
      drawing is made it drops in beside the others as `art` and nothing
      else here changes.

      Rendered only where it has somewhere to go, like the two doors below:
      a screen test written before this prop shows the row it knew rather
      than a door that does nothing.
    */
    ...(onOpenBoats
      ? [{
        icon: Ship,
        fill: doorTint.boat.fill,
        ink: doorTint.boat.ink,
        name: { en: 'Boats', th: 'จองเรือ', zh: '订船票' },
        accessibilityName: { en: 'Boats to the island', th: 'จองเรือไปเกาะ', zh: '订前往岛上的船票' },
        onPress: onOpenBoats,
      }]
      : []),
    { art: menuQuestsArt, icon: Sparkles, fill: doorTint.quests.fill, ink: doorTint.quests.ink, name: strings.tabs.quests, onPress: onOpenQuests },
    { art: menuWalletArt, icon: Wallet, fill: doorTint.wallet.fill, ink: doorTint.wallet.ink, name: strings.tabs.wallet, onPress: onOpenWallet },
    { art: menuDealsArt, icon: Ticket, fill: doorTint.deals.fill, ink: doorTint.deals.ink, name: { en: 'Deals', th: 'สิทธิพิเศษ', zh: '优惠' }, onPress: onOpenMarket },
    {
      art: menuPartyArt,
      // Party arrived after the line-icon era, so it had no glyph or pair of
      // its own. Rose is the one tint in the token set nothing else here uses.
      icon: PartyPopper,
      fill: doorTint.party.fill,
      ink: doorTint.party.ink,
      name: { en: 'Party', th: 'ปาร์ตี้', zh: '队伍' },
      accessibilityName: { en: 'Party', th: 'ปาร์ตี้', zh: '队伍' },
      onPress: onOpenParty,
    },
    /*
      The summoning (docs/68), on Home.

      It was three taps inside the game tab, which is exactly how the Stays
      door was lost - docs/61 records the owner not finding that screen - and
      this is the same fix: a door on the surface somebody actually opens.

      LILAC FROM THE TOKEN SET, not a hex typed in here. The illustrated doors
      predate `tint` and carry their own hand-mixed pairs; another one adding
      to that pile is another place to fix later. Lilac also keeps it off
      gold, which on this screen belongs to points - and the summoning takes
      no points and pays none out.

      A SHELL, not dice, a gift or a four-leaf clover. lucide has all three,
      and each one would be the interface calling this a gamble or a prize -
      the two words docs/68 spent a legal argument refusing, and the two the
      server still scans its own result payloads for. A shell is something
      picked up by being on the island, which is where the charm came from.

      Rendered only when the door has somewhere to go. A screen test that
      predates this prop shows five doors rather than a sixth that does
      nothing, which is the rule the place cards above already follow.
    */
    /*
      THE DOOR'S NAME CHANGED WITH WHAT IS BEHIND IT. It read "Summon" while
      the box held invented spirits alone and cost a charm. It now holds the
      fashion as well and costs Trip Points, so it is named for the box
      rather than for the act.

      THE SHELL STAYS, and the paragraph above it still applies: lucide has
      dice, a gift and a four-leaf clover, and each one would be the
      interface calling this a gamble or a prize - the two words docs/68
      spent a legal argument refusing and the two the server still scans its
      own result payloads for. Lilac keeps it off gold, which on this screen
      belongs to points.
    */
    ...(onOpenSummon
      ? [{
        art: menuTravelBoxArt,
        icon: ShellIcon,
        fill: doorTint.gashapon.fill,
        ink: doorTint.gashapon.ink,
        /*
          Keep the product name identical in every locale. "Gashapon" is
          short enough for the crowded door row and matches the machine art,
          while the destination screen can still explain how the draw works.
        */
        name: { en: 'Gashapon', th: 'Gashapon', zh: 'Gashapon' },
        onPress: onOpenSummon,
      }]
      : []),
    ...(onOpenCommunity
      ? [{
        art: menuCommunityArt,
        icon: Users,
        fill: doorTint.community.fill,
        ink: doorTint.community.ink,
        name: { en: 'Community', th: 'คอมมูนิตี้', zh: '社区' },
        onPress: onOpenCommunity,
      }]
      : []),
  ];
  /*
    ONE ROW WHEN THEY FIT, TWO WHEN THEY DO NOT.

    The full set in one row on a 375px phone makes every cell too narrow.
    "Community" alone is 62px at this size, while Thai labels often have no
    spaces to break at. Shrinking the type until it fitted meant 10px for
    every label, which is too small to read.

    So below `DOOR_MIN` per door the row WRAPS, with every door still on
    screen. Not a sideways scroll: a door you have to swipe to find is the
    exact failure docs/61 records - the owner not finding a screen that was
    one gesture away. The last row is centred so a short row reads as the end
    of the set rather than as a gap.
  */
  //
  // DECIDED BEFORE THE FIRST FRAME, refined after it. Below the width where
  // the rail appears, the row spans the window, so the window says how wide
  // it is without waiting for a layout pass - waiting drew one frame of
  // overlapped labels first, and in a backgrounded tab the measurement can
  // be held back entirely. Above that width the content is beside the rail
  // and always roomy enough for one row. `onLayout` then corrects either
  // guess with the real width.
  const { width: viewport } = useWindowDimensions();
  const pad = Math.max(8, gutter - 8);
  // A measurement counts only at the window width it was taken at. Without
  // that, a row measured on a phone stayed wrapped after the window grew to
  // a desktop - four doors to a 1,400px row - until a fresh layout pass
  // happened to arrive.
  const [measured, setMeasured] = React.useState<{ width: number; at: number } | null>(null);
  const setRow = (width: number) => setMeasured({ width, at: viewport });
  const row = measured && measured.at === viewport && measured.width > 0
    ? measured.width
    : (viewport < WIDE_TABS_AT ? viewport - 2 * pad : Number.POSITIVE_INFINITY);
  const perRow = row / doors.length < DOOR_MIN
    ? Math.max(1, Math.min(doors.length, Math.floor(row / DOOR_MIN)))
    : doors.length;
  const wrapped = perRow < doors.length;
  return (
    <View
      ref={keptClear?.ref}
      onLayout={(e) => { setRow(e.nativeEvent.layout.width - 2 * Math.max(8, gutter - 8)); keptClear?.onLayout(); }}
      style={{
        flexDirection: 'row',
        flexWrap: wrapped ? 'wrap' : 'nowrap',
        justifyContent: wrapped ? 'center' : 'flex-start',
        rowGap: wrapped ? 6 : 0,
        paddingHorizontal: Math.max(8, gutter - 8),
        paddingTop: 22,
      }}
    >
      {doors.map(({ art, icon: Glyph, fill, ink, name, accessibilityName, onPress }) => (
        <Pressable key={name.en} onPress={onPress} accessibilityRole="button" accessibilityLabel={t(accessibilityName ?? name)}
          style={wrapped
            ? { width: `${100 / perRow}%`, alignItems: 'center', gap: 8, minHeight: 96 }
            : { flex: 1, alignItems: 'center', gap: 8, minHeight: 96 }}>
          {art ? (
            /*
              NO DISC BEHIND THE DRAWING. The tinted circle was there to give a
              one-weight line icon something to sit on; these drawings carry
              their own colour and shadow, and the circle only boxed them in.

              The 52px square stays, empty. It is what the row measures itself
              against - `DOOR_MIN` and the wrap arithmetic are in these units -
              and it keeps the labels on one baseline whether a drawing is tall
              or wide. The drawing is the 34px it was checked at in the
              browser on 15 November, at desktop and at 375px.
            */
            <View style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}>
              <Image source={art} style={{ width: DRAWING_SIZE, height: DRAWING_SIZE }} resizeMode="contain" />
            </View>
          ) : (
            /*
              THE FALLBACK: a line glyph on a disc of the door's fill, for a
              door that arrives before its drawing does. A 2px white top edge so
              it reads as lit from above, and a soft shadow in the door's own
              ink. Kept rather than deleted so a new door is never an empty box.
            */
            <View
              style={{
                width: 52,
                height: 52,
                borderRadius: 26,
                backgroundColor: fill ?? color.neutral200,
                alignItems: 'center',
                justifyContent: 'center',
                borderTopWidth: 2,
                borderTopColor: 'rgba(255,255,255,0.8)',
                shadowColor: ink ?? color.text,
                shadowOffset: { width: 0, height: 3 },
                shadowOpacity: 0.12,
                shadowRadius: 5,
                elevation: 2,
              }}
            >
              {Glyph ? <Glyph size={25} color={ink ?? color.text} strokeWidth={1.8} /> : null}
            </View>
          )}
          <Text style={{ fontSize: 12, color: color.text, textAlign: 'center', paddingHorizontal: 2 }}>{t(name)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * The narrowest a door may be before the row wraps.
 *
 * Long labels may use an intentional line break. 72px still leaves enough
 * room for each tap target while the row wraps instead of becoming a carousel.
 */
export const DOOR_MIN = 72;

/** How big a door's drawing is drawn, inside its 52px square. */
export const DRAWING_SIZE = 34;
