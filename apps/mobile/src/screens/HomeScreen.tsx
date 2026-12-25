/**
 * Home.
 *
 * THE REDESIGN (docs/86). This file used to open by arguing that a hero
 * photograph and a grid of icons is the aspirational Home every travel app
 * has, and that this one leads with what is TRUE instead. The argument was
 * sound and the file did not keep it: the render order underneath was hero,
 * search field, icon grid - the thing it said it was not. The owner cut the
 * two blocks that were paying for that gap and the comment goes with them.
 *
 * WHAT LEFT. The score card (the area average out of 100, with the sea and
 * sky folded under it) and the greeter card. The per-place scores are not
 * gone - they are on the map and on every place row, where a number has a
 * breakdown behind it. An average nobody can interrogate was the weakest
 * version of this product's best argument, and it was 240pt tall.
 *
 * THE WEATHER DID NOT LEAVE. It moved UP, to a mark in the bar
 * (`components/WeatherAction.tsx`), with a band across the page for the two
 * states a mark is too small to carry: an official warning, and not knowing.
 * Read that file before touching either - the rule it keeps is the reason
 * this screen is allowed to be quiet on an ordinary day.
 *
 * The order now:
 *
 *   0. Anything that must not wait   the warning band, when there is one
 *   1. Order ahead                   only where a food court takes orders
 *                                    ahead (docs/65): on a campus, food first
 *   2. Taking part                   what to join with the people who live here
 *   3. The row of doors
 *   4. Where to go                   the place that has waited longest, then three
 *   5. How to get here               the bus
 *
 * TAKING PART CAME ON 24 DECEMBER, AND THE BOAT WENT (docs/86 §12). The
 * owner's reading was that Home did not show what this product is for. The
 * boats are on Local Picks now, one tap away on the bar.
 *
 * ONE COLUMN AT EVERY WIDTH. There was a two-column layout past 980pt, with
 * the score card beside the doors. With the score card gone there is nothing
 * to put beside anything, and a single column is what is left rather than a
 * decision to lay out wide screens differently.
 *
 * AND THEN IT STOPS. Home was 3,323px on a 390x844 phone - eleven blocks and
 * fifty tap targets - because every new screen got a door AND a card here
 * (UX review item 5). The owner kept all eight doors and cut the tail: the
 * rail of every place and service became three places, the board went to the
 * Community screen, and the deals card, the companions card and the box of
 * purses, passport and companions went, because the Deals door, the Collect
 * tab and the profile each already lead there - and for a newcomer the box
 * was four zeros (item 8). A block that wants to come back to Home has to
 * answer "what should I do here now?" better than one of these.
 *
 * THE LOOK (docs/36). A teal header with a search field, a white card lifted
 * over its bottom edge, a row of round doors, cards with photographs that
 * scroll sideways. It is the shape of the reference the product now follows;
 * what is IN the shapes is still the measured island - the search field asks
 * the concierge, the photographs are the licensed ones, the score chip on a
 * photo is the same number the map pin carries.
 *
 * INDEPENDENT FAILURE. Each block loads on its own `useAsync`, so a dead
 * /places does not blank the screen — the places list says it could not load
 * and every door still works, while a dead /weather shows in the bar and the
 * band and nowhere else. A Home that white-screens because one endpoint
 * failed is the worst screen in an app to lose, because it is the one someone
 * opens when they are lost.
 *
 * THE PIECES are in `./home/`, a section to a file or a few small ones
 * together. This file is the order they come in and the state they share.
 */

import React from 'react';
import { ScrollView, View } from 'react-native';
import { areaOfPlace, buildingsIn, campusServicesFor, fairsIn, stallPlacesIn } from '@chivago/core';
import { useArea } from '../state/area.ts';
import { api } from '../api/client.ts';
import { useAsync } from '../state/store.tsx';
import { color } from '../theme/index.ts';
import { CLIPS_DOOR_CLEAR } from '../components/ClipsDoor.tsx';
import { RiseRows } from '../components/motion/RiseIn.tsx';
import { TopBar, useTopBarPanel } from '../components/TopBar.tsx';
import { Hero } from './home/hero.tsx';
import { Doors } from './home/doors.tsx';
import { useKeepClearBands } from './home/keep-clear-bands.ts';
import { Community } from './home/community.tsx';
import { Bus, Shore } from './home/sections.tsx';
import { Places } from './home/places.tsx';
import { TopCards } from './home/top-cards.tsx';
import { WeatherBand, WeatherPill, WeatherSheet, useWeatherAction } from '../components/WeatherAction.tsx';

/*
  Still exported from here, because this is where everything that tests
  them has always imported them from. They live with the pieces that use
  them now.
*/
export { questOrder } from './home/summary.ts';
export { DOOR_MIN } from './home/doors.tsx';

export function HomeScreen({
  onOpenMap, onOpenQuests, onOpenWallet, onOpenMarket, onOpenFair, onOpenCampus, onOpenBuildings, onOpenQuest,
  onOpenImpact, onOpenConcierge, onOpenSafety, onOpenParty, onOpenProfile, onOpenPlace, onOpenStays, onOpenBoats, onOpenSummon, onOpenCommunity,
  onOpenDebrisReport, onOpenChangChang, onToast, now = new Date(),
}: {
  onOpenMap: () => void;
  onOpenQuests: () => void;
  onOpenWallet: () => void;
  /** The travel marketplace: points for local merchants' vouchers. Falls back to the wallet. */
  onOpenMarket?: () => void;
  onOpenImpact: () => void;
  onOpenConcierge: () => void;
  onOpenSafety: () => void;
  onOpenParty: () => void;
  /** The profile: the traveller's own record, from the button at the top right. */
  onOpenProfile: () => void;
  /** A place card. Optional so the screen tests that predate the cards still render. */
  onOpenPlace?: (id: string) => void;
  /**
   * Stays & tours (docs/61): asking a local operator. A door of its own on
   * Home, because the only way in used to be the bottom of the trip planner
   * and the owner could not find it.
   */
  onOpenStays?: () => void;
  /** Boats to the island: settled before where you sleep, and it had no door. */
  onOpenBoats?: () => void;
  /**
   * The summoning (docs/68): a charm from a verified quest or a day checked
   * in, spent on a creature. Reached from the game tab as well; this is the
   * door on Home, for the same reason `onOpenStays` has one.
   */
  onOpenSummon?: () => void;
  /** Shared posts from travellers and operators. */
  onOpenCommunity?: () => void;
  /** A fair's market in this area, lot by lot (docs/66). Optional so the older screen tests still render. */
  onOpenFair?: () => void;
  /** A university's booking and services. Optional for the same reason. */
  onOpenCampus?: () => void;
  /** One activity, from its card. Falls back to the quests page. */
  onOpenQuest?: (id: string) => void;
  /** The campus's mapped buildings. Optional, and offered only where some are. */
  onOpenBuildings?: () => void;
  /** Photographing washed-up rubbish. The card draws itself only where somebody reads the reports. */
  onOpenDebrisReport?: () => void;
  onOpenChangChang?: () => void; // their own pet, from the guide in the hero
  /** A one-line acknowledgement, for actions that finish without leaving the screen. */
  onToast?: (message: string) => void;
  /** Injected so the greeting is testable rather than whatever the clock says. */
  now?: Date;
}) {
  /*
    WHICH LIST UNDER THE BAR IS OPEN, held here rather than in the bar.

    It was the header's own state, and nothing outside the header could clear
    it - so an open menu survived a scroll and sat over the top third of the
    phone for as long as the reader kept reading. A list has to close when
    the page moves under it, and only the ScrollView knows that it did.
  */
  const bar = useTopBarPanel();
  const keptClear = useKeepClearBands();
  const places = useAsync(() => api.places(), []);
  /*
    One area at a time. The API answers with every place and every quest;
    the screen frames the island or the campus, whichever the traveller
    chose - or the QR code did (docs/43).
  */
  const area = useArea();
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
  // Where the campus cards draw, which is also the only thing left that pulls
  // itself up over the hero's bottom edge. Same condition `TopCards` uses to
  // decide whether it draws at all, so the hero's foot cannot disagree with it.
  const campus = campusServicesFor(area.key) ? onOpenCampus : undefined;
  const directory = buildingsIn(area.key).length > 0 ? onOpenBuildings : undefined;
  const lifted = courts.length > 0 || fair !== null || campus !== undefined || directory !== undefined;

  /*
    THE WEATHER, READ ONCE HERE. The mark in the bar and the band on the page
    are two views of one answer; two reads would let the corner say "28°"
    while the page said the forecast could not be reached.
  */
  const weather = useWeatherAction(area.key);
  const [skyOpen, setSkyOpen] = React.useState(false);
  const openSky = React.useCallback(() => setSkyOpen(true), []);

  return (
    <ScrollView {...keptClear.scroll}
      style={{ flex: 1, backgroundColor: color.bg }}
      showsVerticalScrollIndicator={false}
      /*
        The bar is the first row and stays put while the page moves; any
        movement of the page closes a list left open under it.
      */
      {...bar.scroll}
    >
      {/*
        The same bar as every other tab, at every width (UX review item 9).
        Home's old one had a menu of its own; everything in it is a tab or one
        of the doors below, so it went rather than moved.
      */}
      <TopBar
        panel={bar.panel}
        onPanel={bar.setPanel}
        onOpenProfile={onOpenProfile}
        /*
          The weather goes in `action`, which TopBar's own header names as the
          one place a tab may put a control of its own. Home is the only tab
          that passes one here: the Map already spends that slot on its
          map-or-list switch, and two controls in it would be the four
          different headers that slot exists to have ended.
        */
        action={<WeatherPill state={weather} onOpen={openSky} />}
      />
      {/*
        ABOVE THE HERO, not under it, and never behind the mark's press. A
        warning, or the fact that nothing could be read, is the one thing on
        this screen somebody may be about to board a boat on. It draws nothing
        at all when the check ran and found nothing - which is most days, and
        is what the move bought.
      */}
      <WeatherBand state={weather} onOpen={openSky} />
      <Hero now={now} area={area} onOpenConcierge={onOpenConcierge} onOpenChangChang={onOpenChangChang} lifted={lifted} />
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
        onOpenCampus={campus}
        // Offered only where a building is actually mapped: a directory that
        // opens on nothing is worse than no card at all.
        onOpenBuildings={directory}
      />
      {/* Above the doors: under them it was off the first screen of a phone. */}
      <RiseRows>
        <Community areaKey={area.key} now={now} onOpenQuest={onOpenQuest} onOpenQuests={onOpenQuests} />
      </RiseRows>
      <Doors
        onOpenMap={onOpenMap}
        onOpenQuests={onOpenQuests}
        onOpenWallet={onOpenWallet}
        onOpenConcierge={onOpenConcierge}
        onOpenImpact={onOpenImpact}
        onOpenSafety={onOpenSafety}
        onOpenParty={onOpenParty}
        onOpenStays={onOpenStays}
        onOpenBoats={onOpenBoats}
        onOpenSummon={onOpenSummon}
        onOpenCommunity={onOpenCommunity}
        onOpenMarket={onOpenMarket ?? onOpenWallet}
        keptClear={keptClear.doors}
      />
      <RiseRows>
      <Shore onOpenDebrisReport={onOpenDebrisReport} />
      <Places places={here} now={now} mayInvite={!area.university && (weather.kind === 'quiet' || weather.kind === 'stale')} onOpenMap={onOpenMap} onOpenPlace={onOpenPlace ?? onOpenMap} />
      {/*
        How to get here. Somebody who is not here yet needs it before
        anything about what to do once they are. It draws nothing at all in an
        area with no route, so the island is unchanged.
      */}
      <Bus areaKey={area.key} onToast={onToast} />
      </RiseRows>
      <View style={{ height: CLIPS_DOOR_CLEAR }} />
      {/*
        The figures behind the mark: the real card, unfolded, in a sheet. Last
        child so it lies over the page rather than in it.
      */}
      <WeatherSheet area={area.key} open={skyOpen} onClose={() => setSkyOpen(false)} />
    </ScrollView>
  );
}
