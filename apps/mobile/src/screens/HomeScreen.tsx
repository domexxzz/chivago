/**
 * Home.
 *
 * Every travel app opens the same way: a hero photograph, a search bar, and a
 * grid of twelve icons. That Home is aspirational — it shows you a beach you
 * are not on and asks where you would like to go.
 *
 * This one opens with what is TRUE on the island right now, because measured
 * conditions are the only thing this product has that the others do not, and
 * burying them under a stock sunset would be throwing away the argument on the
 * first screen a judge sees.
 *
 * The order is the argument, the same way it is on the sponsor page:
 *
 *   0. Order ahead                only where a food court takes orders ahead
 *                                 (docs/65): on a campus at noon, food first
 *   1. What is true here now      measured, and labelled with its provenance
 *   2. Where to go                a row of doors, and the measured places
 *   3. What you can do today      real quests, yours first, honest when empty
 *   4. What you are carrying      the two purses, the passport, the companions
 *
 * THE LOOK (docs/36). A teal header with a search field, a white card lifted
 * over its bottom edge, a row of round doors, cards with photographs that
 * scroll sideways. It is the shape of the reference the product now follows;
 * what is IN the shapes is still the measured island - the search field asks
 * the concierge, the photographs are the licensed ones, the score chip on a
 * photo is the same number the map pin carries.
 *
 * INDEPENDENT FAILURE. Each block loads on its own `useAsync`, so a dead
 * /places does not blank the screen — the conditions block says it is down and
 * everything else still works. A Home that white-screens because one endpoint
 * failed is the worst screen in an app to lose, because it is the one someone
 * opens when they are lost.
 *
 * THE PIECES are in `./home/`, a section to a file or a few small ones
 * together. This file is the order they come in and the state they share.
 */

import React from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { areaOfPlace, buildingsIn, campusServicesFor, fairsIn, stallPlacesIn } from '@chivago/core';
import { setArea, useArea } from '../state/area.ts';
import { GreeterCard } from '../components/GreeterCard.tsx';
import { api } from '../api/client.ts';
import { useAsync } from '../state/store.tsx';
import { color, gutter } from '../theme/index.ts';
import { type MobileHeaderPanel, MobileHomeHeader } from './home/header.tsx';
import { Hero } from './home/hero.tsx';
import { Conditions } from './home/conditions.tsx';
import { Doors } from './home/doors.tsx';
import { useKeepClearBands } from './home/keep-clear-bands.ts';
import { MarketPromoCard, Bus, Board, SeaAndShore } from './home/sections.tsx';
import { Places } from './home/places.tsx';
import { MascotHeroCard, Carrying } from './home/carrying.tsx';
import { TopCards } from './home/top-cards.tsx';

/*
  Still exported from here, because this is where everything that tests
  them has always imported them from. They live with the pieces that use
  them now.
*/
export { islandAverage, questOrder, weakestProvenance } from './home/summary.ts';
export { DOOR_MIN } from './home/doors.tsx';

export function HomeScreen({
  onOpenMap, onOpenQuests, onOpenQuest, onOpenWallet, onOpenMarket, onOpenFair, onOpenCampus, onOpenBuildings, onOpenPassport,
  onOpenImpact, onOpenConcierge, onOpenSafety, onOpenParty, onOpenProfile, onOpenPlace, onOpenShop, onOpenMascots, onOpenStays, onOpenSummon, onOpenLocalPicks, onOpenCommunity,
  onOpenDebrisReport, onToast, now = new Date(),
}: {
  onOpenMap: () => void;
  onOpenQuests: () => void;
  onOpenQuest: (id: string) => void;
  onOpenWallet: () => void;
  /** The travel marketplace: points for local merchants' vouchers. Falls back to the wallet. */
  onOpenMarket?: () => void;
  onOpenPassport: () => void;
  onOpenImpact: () => void;
  onOpenConcierge: () => void;
  onOpenSafety: () => void;
  onOpenParty: () => void;
  /** The profile: the traveller's own record, from the button at the top right. */
  onOpenProfile: () => void;
  /** A place card. Optional so the screen tests that predate the cards still render. */
  onOpenPlace?: (id: string) => void;
  onOpenShop?: (id: string) => void;
  /** The provincial mascots & island companions guide. */
  onOpenMascots?: () => void;
  /**
   * Stays & tours (docs/61): asking a local operator. A door of its own on
   * Home, because the only way in used to be the bottom of the trip planner
   * and the owner could not find it.
   */
  onOpenStays?: () => void;
  /**
   * The summoning (docs/68): a charm from a verified quest or a day checked
   * in, spent on a creature. Reached from the game tab as well; this is the
   * door on Home, for the same reason `onOpenStays` has one.
   */
  onOpenSummon?: () => void;
  /**
   * Local Picks: this area's businesses by category. Reached from "see all"
   * over the service cards, not from a door - the door row is full, and the
   * last thing added to it had to be rescued from under a floating button.
   */
  onOpenLocalPicks?: () => void;
  /** Shared posts from travellers and operators. */
  onOpenCommunity?: () => void;
  /** A fair's market in this area, lot by lot (docs/66). Optional so the older screen tests still render. */
  onOpenFair?: () => void;
  /** A university's booking and services. Optional for the same reason. */
  onOpenCampus?: () => void;
  /** The campus's mapped buildings. Optional, and offered only where some are. */
  onOpenBuildings?: () => void;
  /** Photographing washed-up rubbish. The card draws itself only where somebody reads the reports. */
  onOpenDebrisReport?: () => void;
  /** A one-line acknowledgement, for actions that finish without leaving the screen. */
  onToast?: (message: string) => void;
  /** Injected so the greeting is testable rather than whatever the clock says. */
  now?: Date;
}) {
  const { width: viewportWidth } = useWindowDimensions();
  /*
    WHICH HEADER PANEL IS OPEN, held here rather than in the header itself.

    It was the header's own state, and nothing outside the header could clear
    it - so an open menu survived a scroll and sat over the top third of the
    phone for as long as the reader kept reading. A dropdown has to close when
    the page moves under it, and only the ScrollView knows that it did.
  */
  const [headerPanel, setHeaderPanel] = React.useState<MobileHeaderPanel>(null);
  const dashboard = viewportWidth >= 980;
  const mobileHeader = viewportWidth < 700;
  const keptClear = useKeepClearBands();
  const places = useAsync(() => api.places(), []);
  const wallet = useAsync(() => api.wallet(), []);
  /*
    One area at a time. The API answers with every place and every quest;
    the screen frames the island or the campus, whichever the traveller
    chose - or the QR code did (docs/43).
  */
  const area = useArea();
  const shops = useAsync(() => api.shops({ area: area.key }), [area.key]);
  const here = React.useMemo(
    () => ({ ...places, data: places.data ? places.data.filter((p) => areaOfPlace(p) === area.key) : places.data }),
    [places, area.key],
  );
  // Food courts here whose stalls take orders ahead (docs/65). Known without
  // the places list, so the card and the layout under it do not wait for
  // /places, and an area without one asks for nothing more.
  const courts = React.useMemo(() => stallPlacesIn(area.key), [area.key]);
  // A fair on in this area (docs/66), offered at the top with the food court.
  const fair = React.useMemo(() => (onOpenFair ? fairsIn(area.key)[0] ?? null : null), [area.key, onOpenFair]);
  const passport = useAsync(() => api.passport(), []);
  const companions = useAsync(() => api.companions(), []);


  return (
    <ScrollView {...keptClear.scroll}
      style={{ flex: 1, backgroundColor: color.bg }}
      showsVerticalScrollIndicator={false}
      stickyHeaderIndices={mobileHeader ? [0] : undefined}
      /*
        ANY MOVEMENT OF THE PAGE CLOSES AN OPEN HEADER PANEL.

        Both, because they do not cover the same ways of scrolling: the drag
        is a finger on a phone, and `onScroll` is everything else - a wheel, a
        trackpad, a keyboard. The listener is only attached while a panel is
        open, so the usual case costs nothing.
      */
      onScrollBeginDrag={() => setHeaderPanel(null)}
      onScroll={headerPanel === null ? undefined : () => setHeaderPanel(null)}
      scrollEventThrottle={16}
    >
      {mobileHeader ? (
        <MobileHomeHeader
          panel={headerPanel}
          onPanel={setHeaderPanel}
          area={area}
          onChangeArea={setArea}
          onOpenMap={onOpenMap}
          onOpenQuests={onOpenQuests}
          onOpenWallet={onOpenWallet}
          onOpenParty={onOpenParty}
          onOpenCommunity={onOpenCommunity}
          onOpenProfile={onOpenProfile}
        />
      ) : null}
      <Hero
        now={now}
        area={area}
        onChangeArea={setArea}
        onOpenConcierge={onOpenConcierge}
        onOpenProfile={onOpenProfile}
        compactChrome={mobileHeader}
        /*
          The hero's language menu shares `headerPanel` with the phone header's
          three. They are never on screen together - the phone header is under
          700px wide and this is at or above it - so one piece of state covers
          both, and the scroll that closes one closes the other.
        */
        languageOpen={headerPanel === 'language'}
        onLanguageOpen={(next) => setHeaderPanel(next ? 'language' : null)}
      />
      {/*
        Order ahead, first thing under the header, in an area with a food court
        that takes orders ahead (docs/65): at noon on a campus, food is what a
        student opened the app for. An area without one draws nothing here and
        asks for nothing, so the island's Home is unchanged.
      */}
      <TopCards
        courts={courts}
        fair={fair}
        onOpenFair={onOpenFair}
        onOpenCampus={campusServicesFor(area.key) ? onOpenCampus : undefined}
        // Offered only where a building is actually mapped: a directory that
        // opens on nothing is worse than no card at all.
        onOpenBuildings={buildingsIn(area.key).length > 0 ? onOpenBuildings : undefined}
      />
      <View style={dashboard ? { flexDirection: 'row', alignItems: 'flex-start', gap: 18, paddingHorizontal: gutter, marginTop: -42 } : undefined}>
        <View style={dashboard ? { flex: 0.9, minWidth: 0 } : undefined}>
          <Conditions places={here} onOpenMap={onOpenMap} overHero={!dashboard && courts.length === 0 && fair === null} keptClear={keptClear.placesLink} />
        </View>
        <View style={dashboard ? { flex: 1.1, minWidth: 0, paddingTop: 38 } : undefined}>
          <Doors
            onOpenMap={onOpenMap}
            onOpenQuests={onOpenQuests}
            onOpenWallet={onOpenWallet}
            onOpenConcierge={onOpenConcierge}
            onOpenImpact={onOpenImpact}
            onOpenSafety={onOpenSafety}
            onOpenParty={onOpenParty}
            onOpenStays={onOpenStays}
            onOpenSummon={onOpenSummon}
            onOpenCommunity={onOpenCommunity}
            onOpenMarket={onOpenMarket ?? onOpenWallet}
            keptClear={keptClear.doors}
          />
          <SeaAndShore areaKey={area.key} onOpenDebrisReport={onOpenDebrisReport} />
        </View>
      </View>
      {/*
        The island's greeter, where the screen stops reporting and starts
        suggesting. Draws nothing in an area without one - see GreeterCard.
      */}
      <GreeterCard area={area.key} />
      <Places places={here} shops={shops} onOpenMap={onOpenMap} onOpenPlace={onOpenPlace ?? onOpenMap} onOpenShop={onOpenShop ?? onOpenMap} onOpenLocalPicks={onOpenLocalPicks} />
      <MarketPromoCard onOpenMarket={onOpenMarket ?? onOpenWallet} />
      {/*
        How to get here, above the board. Somebody who
        is not here yet needs it before anything about what to do once they
        are; somebody who IS here has already scrolled past it. It draws
        nothing at all in an area with no route, so the island is unchanged.
      */}
      <Bus areaKey={area.key} onToast={onToast} />
      <Board areaKey={area.key} onOpenPlace={onOpenPlace ?? onOpenMap} />
      {/*
        The companion sits with the rest of the game layer now, not between the
        places and what is happening around them. A full-width portrait at the
        top of the feed interrupted "around you" before it had started; down
        here it opens the keepsake band - the mascot, then Carrying's points,
        passport and companions - the one stretch of this screen that is about
        YOU rather than the island. The place-first order above it (transit,
        board, then today's missions) is unchanged.
      */}
        <View style={dashboard ? { width: '100%', maxWidth: 760, alignSelf: 'center' } : undefined}>
          <MascotHeroCard now={now} onOpen={onOpenMascots ?? onOpenPassport} />
          <Carrying
            wallet={wallet}
            passport={passport}
            companions={companions}
            onOpenWallet={onOpenWallet}
            onOpenPassport={onOpenPassport}
          />
        </View>
      <View style={{ height: 32 }} />
    </ScrollView>
  );
}
