/**
 * ChivarGo - Smart Wellness & Sustainable Tourism.
 * Pilot: Koh Samui, Thailand.
 *
 * Composition root: fonts, navigation, the global SOS banner, the toast.
 */

import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { Linking, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import {
  NotoSansThai_400Regular, NotoSansThai_500Medium,
  NotoSansThai_600SemiBold, NotoSansThai_700Bold,
} from '@expo-google-fonts/noto-sans-thai';
import { IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono';

import {
  emptyBalances, mapsDirectionsUrl, navigationProviderFor, strings,
  type Balances, type ItineraryItem, type ScoredPlace,
} from '@chivago/core';
import { api, type CommunityPost, type OperatorBusinessType } from './src/api/client.ts';
import { openConsole, openStaffSignIn, pendingConsoleTarget, STAFF_SIGN_IN_PATH } from './src/api/console-handoff.ts';
import { useOutboxFlush } from './src/state/outbox-hook.ts';
import { color } from './src/theme/index.ts';
import {
  useAccount, useLayers, useNav, useNotifications, useProfile, useSos, useToast, type ScreenKey,
} from './src/state/store.tsx';
import type { DeepLink } from './src/notifications/push.ts';
import { AiGuideButton, NavigationRail, ScreenTransition, SosBanner, Toast, WIDE_TABS_AT } from './src/components/Shell.tsx';
import { TabBar } from './src/components/TabBar.tsx';
import { DIP, RISE } from './src/components/tab-bar-shape.ts';
import { LoadingState } from './src/components/States.tsx';
import { OnboardingScreen } from './src/screens/Onboarding.tsx';
import { MapScreen } from './src/screens/MapScreen.tsx';
import { NavigateScreen } from './src/screens/NavigateScreen.tsx';
import type { NavDestination } from './src/navigation/session.ts';
import { ALL_OF_THE_FAIR, FairScreen, type FairView } from './src/screens/FairScreen.tsx';
import { ALL_OF_THE_CAMPUS, BuildingsScreen, type BuildingsView } from './src/screens/BuildingsScreen.tsx';
import { CampusServicesScreen } from './src/screens/CampusServicesScreen.tsx';
import { BoatScreen } from './src/screens/BoatScreen.tsx';
import { BoatBackScreen } from './src/screens/BoatBackScreen.tsx';
import { TripPackagesScreen } from './src/screens/TripPackagesScreen.tsx';
import { PlaceScreen } from './src/screens/PlaceScreen.tsx';
import { MissionsScreen } from './src/screens/MissionsScreen.tsx';
import { QuestDetailScreen } from './src/screens/QuestDetail.tsx';
import { WalletScreen } from './src/screens/WalletScreen.tsx';
import { MarketScreen } from './src/screens/MarketScreen.tsx';
import { AskScreen } from './src/screens/AskScreen.tsx';
import { ImpactScreen } from './src/screens/ImpactScreen.tsx';
import { HomeScreen } from './src/screens/HomeScreen.tsx';
import { LocalPicksScreen } from './src/screens/LocalPicksScreen.tsx';
import { MiniGameScreen } from './src/screens/MiniGameScreen.tsx';
import type { MiniGameKey } from './src/games/index.ts';
import { PassportScreen } from './src/screens/PassportScreen.tsx';
import { MascotsScreen } from './src/screens/MascotsScreen.tsx';
import { MascotRoomScreen } from './src/screens/MascotRoom.tsx';
import { FashionScreen } from './src/screens/FashionScreen.tsx';
import { ChangChangRoomScreen } from './src/screens/changchang/ChangChangRoomScreen.tsx';
import { SummonScreen } from './src/screens/SummonScreen.tsx';
import { AccountScreen } from './src/screens/AccountScreen.tsx';
import { LoginScreen } from './src/screens/LoginScreen.tsx';
import { RegisterScreen } from './src/screens/RegisterScreen.tsx';
import { StayDeskScreen } from './src/screens/StayDeskScreen.tsx';
import { BoatDeskScreen } from './src/screens/BoatDeskScreen.tsx';
import { operatorHome } from './src/state/operator-home.ts';
import { operatorRedirect } from './src/state/operator-shell.ts';
import { leaveAccount, sosHoldsAccount } from './src/state/leave-account.ts';
import { rememberAccount, rememberedAccount } from './src/state/operator-identity.ts';
import { ProfileScreen } from './src/screens/ProfileScreen.tsx';
import { EditProfileScreen } from './src/screens/EditProfileScreen.tsx';
import { ConnectAppScreen } from './src/screens/ConnectAppScreen.tsx';
import { CLIPS_DOOR_RISE } from './src/components/ClipsDoor.tsx';
import type { GameSection } from './src/components/GameSections.tsx';
import { BROWSER_TOOLS } from './src/components/clips/studio/ClipStudio.tsx';
import type { SoundPick } from './src/clips/studio/sound-pick.ts';
import { ClipComposerScreen } from './src/screens/ClipComposerScreen.tsx';
import { ClipUploadProvider } from './src/clips/uploads.tsx';
import { UploadCorner } from './src/components/clips/UploadCorner.tsx';
import { ClipsScreen } from './src/screens/ClipsScreen.tsx';
import { CommunityFeedScreen } from './src/screens/CommunityFeedScreen.tsx';
import { CreatorScreen } from './src/screens/CreatorScreen.tsx';
import { ShopProfileScreen } from './src/screens/ShopProfileScreen.tsx';
import { ShopManageScreen } from './src/screens/ShopManageScreen.tsx';
import { MedalsScreen } from './src/screens/MedalsScreen.tsx';
import { PartyScreen } from './src/screens/PartyScreen.tsx';
import { FindPartyScreen } from './src/screens/FindPartyScreen.tsx';
import { GameScreen } from './src/screens/GameScreen.tsx';
import { AdventureScreen } from './src/screens/AdventureScreen.tsx';
import { TravelJournalScreen } from './src/screens/TravelJournalScreen.tsx';
import { SeasonScreen } from './src/screens/SeasonScreen.tsx';
import { DebrisReportScreen } from './src/screens/DebrisReportScreen.tsx';
import { SafetyScreen } from './src/screens/SafetyScreen.tsx';
import { TripScreen, type TripState } from './src/screens/TripScreen.tsx';
import { ConciergeScreen } from './src/screens/ConciergeScreen.tsx';
import { CompanionHomeScreen } from './src/screens/CompanionHome.tsx';
import type { Companion } from '@chivago/core';
import './src/polyfills/location-emitter.ts';
import { loadLocale, t, useLocale } from './src/i18n/locale.ts';
import { formatDate } from './src/i18n/format.ts';
import { loadArea, placeFromUrl } from './src/state/area.ts';
import { clipFromUrl } from './src/clips/link.ts';
import type { JustPosted } from './src/clips/story.ts';
import { clearGuest, clearLoggedIn, hasLoggedIn, isGuest, setGuest, setLoggedIn } from './src/state/auth.ts';
import { afterOnboarding, entryAfterGuest, opensAs } from './src/state/first-run.ts';
import { usePartyInvite } from './src/state/party-invite.ts';
import { comingBack } from './src/api/signin-round.ts';
import { GuestBand } from './src/components/GuestGate.tsx';
import { GuestActionProvider } from './src/components/GuestActionGate.tsx';
import { setGuestSandboxActive } from './src/demo/mode.ts';
import { useServerConfig } from './src/state/server-config.ts';
import { forgetWayBack } from './src/navigation/missing-piece.ts';
import { promoScreen, screenAgain } from './src/navigation/promo-link.ts';
import { takeInstagramLink, type InstagramLink } from './src/api/instagram.ts';
import { TurnedAwayBand } from './src/components/TurnedAwayBand.tsx';
import { UnfencedBand } from './src/components/UnfencedBand.tsx';
import { ErrorBoundary } from './src/components/ErrorBoundary.tsx';
import { PhotoFlight } from './src/components/motion/PhotoFlight.tsx';
import { OpeningCurtain } from './src/components/opening/OpeningCurtain.tsx';
import { markOpeningPlayed, openingPending } from './src/components/opening/timeline.ts';

const newTrip = (): TripState => ({
  dayNumber: 2,
  dateLabel: formatDate(new Date(), { weekday: 'short', day: 'numeric', month: 'short' }),
  walkingKm: 0,
  pointsToday: 0,
  airLabel: '—',
  items: [],
});

/**
 * The pages a phone without an account is refused, and so loads again once
 * TurnedAwayBand has got it one. Only these: they hold nothing a person typed,
 * and a sign-in form or a half-written post would be emptied.
 */
const REFUSED_WITHOUT_ACCOUNT: ReadonlySet<ScreenKey> = new Set(['home', 'map', 'quests']);

export default function App() {
  const { width: viewportWidth } = useWindowDimensions();
  const wideShell = viewportWidth >= WIDE_TABS_AT;
  // Both families are bundled locally rather than fetched at runtime: the app
  // is used on a beach with one bar of signal, and a font that fails to load
  // takes the whole type system with it.
  const [fontsReady] = useFonts({
    NotoSansThai_400Regular, NotoSansThai_500Medium,
    NotoSansThai_600SemiBold, NotoSansThai_700Bold,
    IBMPlexMono_500Medium,
  });

  const nav = useNav('login');
  const [opening, setOpening] = React.useState(openingPending);
  const [missionsInitialSection, setMissionsInitialSection] = React.useState<GameSection>('quests');
  const consumeMissionsInitialSection = React.useCallback(() => setMissionsInitialSection('quests'), []);
  const detailScroll = React.useRef<Record<string, { offset: number }>>({});
  const scrollStateFor = (key: string) => detailScroll.current[key] ??= { offset: 0 };

  const [authReady, setAuthReady] = React.useState(false);
  const [loggedIn, setLoggedInState] = React.useState(false);
  const [guest, setGuestState] = React.useState(false);
  const [signedInAccountType, setSignedInAccountType] = React.useState<'traveller' | 'operator' | undefined>();
  const [signedInBusinessType, setSignedInBusinessType] = React.useState<OperatorBusinessType | null>(null);
  const [signedInBusinessName, setSignedInBusinessName] = React.useState<string | null>(null);
  const [operatorSetupRequested, setOperatorSetupRequested] = React.useState(false);
  const [profileRefreshKey, setProfileRefreshKey] = React.useState(0);
  React.useEffect(() => {
    void Promise.all([hasLoggedIn(), isGuest()]).then(([member, visitor]) => {
      const who = opensAs({ member, visitor, comingBack: comingBack() });
      // Finishing a sign-in is asked of the real server, not of the demo.
      if (!who.guest) setGuestSandboxActive(false);
      setLoggedInState(who.member);
      setGuestState(who.guest);
      setAuthReady(true);
    });
  }, []);
  React.useEffect(() => {
    if (!loggedIn || guest) return;
    let live = true;
    /*
      This used to be `if (!live || !result.ok) return;`. One dropped request - a tunnel, a
      cold start, a phone waking up - left signedInBusinessType null for the rest of the
      session, so an accommodation operator landed in the generic workspace and nothing
      anywhere said why. Nothing retried, because nothing knew it had failed. Try twice,
      then say so where it can be read, the way TerrainMap reports a missing elevation tile.
    */
    const load = async (attempt: number): Promise<void> => {
      const result = await api.account();
      if (!live) return;
      if (result.ok) {
        setSignedInAccountType(result.data.accountType);
        setSignedInBusinessType(result.data.businessType);
        setSignedInBusinessName(result.data.businessName);
        void rememberAccount(result.data.accountType, result.data.businessType);
        return;
      }
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        if (live) await load(1);
        return;
      }
      console.warn(`[chivago] /account did not answer, so the workspace stays generic: ${result.error}`);
    };
    void load(0);
    return () => { live = false; };
  }, [loggedIn, guest]);

  /*
    THESE TWO ARE MEMOISED AND THE OTHERS ARE NOT, FOR A REASON.

    The web map rebuilds every DOM marker - pin, quest mark, bus stop,
    with their `innerHTML`, their listeners and their poster images -
    whenever `onSelect` or `onOpenQuest` changes identity, because both sit
    in that effect's dependency array. Written inline, they are new
    functions on every render of this component: every toast, every SOS
    poll, every notification tick tore down the whole map's furniture and
    built it again.

    MapScreen already memoises the arrays it passes (see the note there);
    this is the other half of the same fix. `nav.push` is a stable
    `useCallback`, so these are stable for the life of the screen.

    The identical arrows further down are left alone deliberately: no other
    screen rebuilds anything expensive when a handler's identity changes,
    and a memo that buys nothing is a line that has to be read anyway.
  */
  const openPlaceOnMap = React.useCallback(
    (id: string) => nav.push('place', { placeId: id }),
    [nav.push],
  );
  const openQuestOnMap = React.useCallback(
    (id: string) => nav.push('quest', { questId: id }),
    [nav.push],
  );
  // Where the traveller asked to be shown the way to. Held here rather than
  // in the Map tab because the ASK happens on the place screen, and the tab
  // is remounted by its own key when the area changes.
  const [wayTo, setWayTo] = React.useState<ScoredPlace | null>(null);
  // A concierge result set is a group of highlighted map pins, not a route.
  // Routing still starts only after the traveller chooses Navigate.
  const [mapRecommendations, setMapRecommendations] = React.useState<ScoredPlace[]>([]);
  /*
    Where the navigator is taking them, and what to open on arrival.

    Separate from `wayTo`, which is a SCORED PLACE and always will be - it
    is what the map's way banner draws and what the place screen asks for.
    A business is not one of those, and the navigator does not care: it
    needs a name and a coordinate. Keeping the destination in its own piece
    of state is what lets the shop screen's "นำทาง" reach the same
    navigator as the map's, without either of them pretending to be the
    other's kind of thing.
  */
  const [navTo, setNavTo] = React.useState<{ destination: NavDestination; kind: 'place' | 'shop' } | null>(null);
  const navigateTo = React.useCallback((destination: NavDestination, kind: 'place' | 'shop') => {
    // ChivarGo's own turn-by-turn map is intentionally scoped to Koh
    // Sichang. Everywhere else is handed to Google Maps. Leaving `origin`
    // out makes Google start from the phone's current position while still
    // letting the traveller replace it in Google's own start field.
    if (navigationProviderFor(destination) === 'google') {
      void Linking.openURL(mapsDirectionsUrl(destination));
      return;
    }
    setNavTo({ destination, kind });
    nav.push('navigate');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav.push]);
  // The fair lot the traveller asked to see on the map (docs/66), kept here like `wayTo`,
  // and the list it was found in, so the way back from the lot finds the same list.
  // Opening the fair afresh - its card on Home, its pill on the map - starts from the whole directory.
  const [fairFocus, setFairFocus] = React.useState<{ fairId: string; code: string } | null>(null);
  const [fairView, setFairView] = React.useState<FairView>(ALL_OF_THE_FAIR);
  const openFair = () => { setFairView(ALL_OF_THE_FAIR); nav.push('fair'); };
  // The campus building asked for, kept beside the fair's lot and for the same
  // reason: the map follows the request, and the way back finds the same list.
  const [buildingFocus, setBuildingFocus] = React.useState<{ id: string } | null>(null);
  const [buildingsView, setBuildingsView] = React.useState<BuildingsView>(ALL_OF_THE_CAMPUS);
  const openBuildings = () => { setBuildingsView(ALL_OF_THE_CAMPUS); nav.push('buildings'); };
  // The language. Resolved once before the first screen (stored choice, else
  // the phone's), and a change re-renders from here, which reaches every
  // t() below: nothing in this tree is memoised against its parent.
  const locale = useLocale();
  const [localeReady, setLocaleReady] = React.useState(false);
  React.useEffect(() => { void loadLocale().then(() => setLocaleReady(true)); }, []);
  // The area the same way: the URL first, so a QR code on the campus lands there.
  React.useEffect(() => { void loadArea(); }, []);

  /*
    HOLD A BUSINESS ACCOUNT INSIDE ITS OWN PART OF THE APP.

    Hiding the tab bar stops an operator walking into the traveller app; it
    does not stop them ARRIVING there - a link, a restored screen from a
    previous session, a push from a screen that has not been taught the
    difference. This is the backstop, and it is deliberately a rule applied to
    whatever screen is showing rather than a check added at each call site,
    because a check added at each call site is one somebody will forget.

    reset, not push: they are not visiting their own desk on top of a traveller
    screen they were never allowed to open. There is nothing to go back to.
  */
  /*
    What this device last signed in as, read before `/account` is asked.

    Without it the shell spends the first moments of every launch believing a
    business account is a traveller, and shows them the traveller app - briefly
    when the network is good, and for the whole session when `/account` never
    answers, which the retry above exists because it does. `/account` still
    wins the moment it replies; this only decides what is true until then.
  */
  React.useEffect(() => {
    if (!loggedIn || guest) return;
    let live = true;
    void rememberedAccount().then((known) => {
      if (!live || !known) return;
      setSignedInAccountType((current) => current ?? known.accountType);
      setSignedInBusinessType((current) => current ?? known.businessType);
    });
    return () => { live = false; };
  }, [loggedIn, guest]);

  const operatorOnly = loggedIn && !guest && signedInAccountType === 'operator';
  React.useEffect(() => {
    if (!operatorOnly) return;
    const moveTo = operatorRedirect(nav.screen, signedInBusinessType);
    if (moveTo) nav.reset(moveTo);
  }, [operatorOnly, signedInBusinessType, nav]);
  // Route state: it belongs to the pushed screen and dies with it.
  const [companion, setCompanion] = React.useState<Companion | null>(null);
  // Which mini-game the game tab opened. Carried here rather than in the nav
  // state for the same reason `companion` is: it belongs to one pushed screen
  // and nothing else in the app has any use for it.
  const [gameKey, setGameKey] = React.useState<MiniGameKey | null>(null);
  const openGame = (key: MiniGameKey) => { setGameKey(key); nav.push('miniGame'); };
  // What the composer opens with: a creator's brief, or nothing from any other door.
  const [communityDraft, setCommunityDraft] = React.useState('');
  const openCommunity = (draft = '') => { setCommunityDraft(draft); nav.push('community'); };
  // What the clip composer starts with, and which clip the viewer lands on.
  const [clipCaption, setClipCaption] = React.useState('');
  const [clipSound, setClipSound] = React.useState<SoundPick | null>(null);
  const openComposer = (caption = '', sound: SoundPick | null = null) => { setClipCaption(caption); setClipSound(sound); nav.push('clipNew'); };
  const [clipStart, setClipStart] = React.useState<string | null>(null);
  const [justPosted, setJustPosted] = React.useState<JustPosted | null>(null);
  // Bumped to open the clips page again on a new start while it is already the one showing.
  const [clipsVisit, setClipsVisit] = React.useState(0);
  const openClips = (clipId: string | null = null) => { setClipStart(clipId); nav.push('clips'); };
  /** From the corner, once a clip is up: to it, with the offer to share it that posting always made. */
  const openPosted = (post: CommunityPost, file: Blob | null) => {
    setClipStart(post.id);
    setJustPosted({ id: post.id, file });
    if (nav.screen === 'clips') setClipsVisit((n) => n + 1);
    else nav.push('clips');
  };
  /** What the address asked for: a place from a QR code at a pin, or a clip somebody shared. */
  const openLinked = () => {
    const place = placeFromUrl();
    const clip = clipFromUrl();
    if (place) nav.push('place', { placeId: place });
    else if (clip) openClips(clip);
  };
  const toast = useToast();
  // The account first: every other request carries its key in a header.
  const account = useAccount();
  const [timesLetIn, setTimesLetIn] = React.useState(0);
  const { profile, loaded: profileLoaded, save } = useProfile(account.session);
  const { layers, toggle } = useLayers();
  const sos = useSos(toast.show, account.session);

  /**
   * Where a tapped notification lands.
   *
   * Declared before the hook that uses it and kept stable, so a cold start
   * launched BY a notification routes correctly rather than dropping the user
   * on the map with no idea why the app opened.
   */
  const openFromNotification = React.useCallback((link: DeepLink) => {
    if (link.screen === 'quest' && link.questId) {
      nav.push('quest', { questId: link.questId });
    } else if (link.screen === 'wallet') {
      nav.push('wallet');
      setWalletKey((k) => k + 1);
    } else if (link.screen === 'stays') {
      // An operator answered. The thread is where the answer is.
      nav.push('stays');
    } else if (link.screen === 'boats' || link.screen === 'boatDesk') {
      // A boat chat. The page the thread is on lists it, with its unread count.
      nav.push(link.screen);
    } else {
      nav.selectTab('home');
    }
  }, [nav]);

  const notifications = useNotifications(openFromNotification, account.session);


  /**
   * The push service renders in the device's language, and it learns that
   * language at registration. A traveller who switches on the Account screen
   * re-registers with the new one, so the next "quest approved" arrives in
   * the language they just chose rather than the one the phone had at install.
   */
  const resumePush = notifications.resumePush;
  // And whoever signs in takes the phone's push with them. Never a prompt: see `resumePush`.
  const isMember = loggedIn && !guest;
  React.useEffect(() => {
    if (localeReady && isMember && account.session !== null) void resumePush(locale);
  }, [locale, localeReady, isMember, account.session, resumePush]);

  /** Bumped whenever the server-owned balance may have changed. */
  const [walletKey, setWalletKey] = React.useState(0);
  const refreshWallet = React.useCallback(() => setWalletKey((k) => k + 1), []);

  /** Leave the sandbox before real credentials are submitted. */
  const openLogin = React.useCallback(() => {
    setGuestSandboxActive(false);
    nav.push('login');
  }, [nav]);

  /**
   * Stable, because QuestDetail runs it from an effect. An inline arrow here
   * is a new function every render, and this function causes a render.
   */
  const onPointsChanged = React.useCallback(() => {
    refreshWallet();
    void notifications.refresh();
  }, [refreshWallet, notifications.refresh]);

  // Proofs saved without signal go when there is some. See state/outbox.ts.
  useOutboxFlush(account.session !== null, toast.show, onPointsChanged);

  const [balances, setBalances] = React.useState<Balances>(emptyBalances());
  React.useEffect(() => {
    // Not before the account: see useSos.
    if (account.session === null) return undefined;
    let live = true;
    void api.wallet().then((res) => { if (live && res.ok) setBalances(res.data.balances); });
    return () => { live = false; };
  }, [walletKey, account.session]);

  const [trip, setTrip] = React.useState<TripState>(newTrip);

  const addToTrip = React.useCallback((item: ItineraryItem, walkKm: number) => {
    setTrip((t) => ({
      ...t,
      walkingKm: t.walkingKm + walkKm,
      pointsToday: t.pointsToday + (item.isPointsRelated ? 60 : 0),
      items: [...t.items, item].sort((a, b) => a.time.localeCompare(b.time)),
    }));
  }, []);

  /**
   * Put down everything this component holds about whoever was signed in.
   *
   * The session takes the inbox, the profile and the SOS with it; these are the
   * few pieces that live here instead, because a screen handed them over.
   */
  const leaving = React.useRef(false);
  const endSession = account.end;
  const forgetPerson = () => {
    endSession();
    // Not a visitor's: they are leaving the demo to sign in, and it is still ahead of them.
    if (!guest) partyInvite.used();
    setBalances(emptyBalances());
    setTrip(newTrip());
    setCompanion(null);
    setWayTo(null);
    setMapRecommendations([]);
    setNavTo(null);
    setCommunityDraft('');
    setClipCaption('');
    setClipSound(null);
    setClipStart(null);
    setJustPosted(null);
    setSignedInAccountType(undefined);
    setSignedInBusinessType(null);
    setSignedInBusinessName(null);
    setOperatorSetupRequested(false);
    setLoggedInState(false);
    setGuestState(false);
  };

  /** True, having said why and opened the way to end it, while an SOS is running. */
  const heldBySos = async (): Promise<boolean> => {
    if (guest || !sosHoldsAccount(await sos.latest(), guest)) return false;
    nav.selectTab('safety');
    toast.show(t({
      en: 'Your SOS is still running. End it here before leaving your account.',
      th: 'SOS ของคุณยังทำงานอยู่ กรุณายุติ SOS ที่หน้านี้ก่อนออกจากบัญชี',
      zh: '你的 SOS 仍在进行中。请先在此结束，再退出账号。',
    }));
    return true;
  };

  /**
   * If the traveller has previously logged in, bypass the login screen and jump to Home.
   */
  const onboarded = profile.completedAt !== null;
  const jumpedIn = React.useRef(false);
  React.useEffect(() => {
    if (!profileLoaded || !authReady || jumpedIn.current) return;
    jumpedIn.current = true;
    if (loggedIn || guest) {
      nav.selectTab('home');
      // A QR code at a pin carries `?place=`; land on it, over Home, once the
      // app has jumped in - a push before this point was wiped by the jump.
      openLinked();
    }
  }, [profileLoaded, authReady, loggedIn, guest, nav]);

  /**
   * ARRIVING FROM A CONSOLE PAGE, ALREADY SIGNED IN.
   *
   * The console sends an operator here when it has no session for them. If
   * they are signed in already - the usual case, since the app remembers - the
   * sign-in screen would be a question they have answered, so it is skipped
   * and they go straight back.
   *
   * Only an operator is handed over. A traveller or a guest is told where the
   * team's access-key sign-in is, and a signed-out visitor sees the same on
   * the sign-in screen (`login/console-arrival.tsx`).
   */
  const consoleHandoff = React.useRef(false);
  React.useEffect(() => {
    if (!authReady || consoleHandoff.current) return;
    const target = pendingConsoleTarget();
    if (!target) return;
    /*
      Somebody signed in as a traveller, or looking round as a guest, did not
      come here by accident: only a console page sends this link, and the
      person most likely to have one open while signed in as a traveller is a
      member of the team. Their console needs their access key, so say where
      that is instead of dropping them on Home without a word.
    */
    if ((loggedIn && signedInAccountType === 'traveller') || guest) {
      consoleHandoff.current = true;
      toast.show(t({
        en: `The console is for business accounts. Team members sign in with an access key at ${STAFF_SIGN_IN_PATH}`,
        th: `คอนโซลใช้กับบัญชีธุรกิจ ทีมงานเข้าด้วย Access Key ที่ ${STAFF_SIGN_IN_PATH}`,
        zh: `控制台供商家账户使用。团队成员请在 ${STAFF_SIGN_IN_PATH} 使用 Access Key 登录`,
      }));
      return;
    }
    if (!loggedIn || signedInAccountType !== 'operator') return;
    consoleHandoff.current = true;
    void openConsole(target).then((res) => {
      // A staff account, or a server that did not answer. The message says
      // what to do instead, in the reader's language; the app stays put.
      if (!res.ok) toast.show(res.message);
    });
  }, [authReady, loggedIn, guest, signedInAccountType, toast]);

  // Keep the requested destination through the existing sign-in/onboarding flow.
  const promoOpened = React.useRef(false);
  // Kept in this page and nowhere else, so a reload would drop it: a visitor's points, a trip laid out, what somebody
  // asked to be shown on the map.
  const holdsUnsaved = guest || nav.screen === 'navigate' || trip.items.length > 0 || mapRecommendations.length > 0
    || [wayTo, fairFocus, buildingFocus].some((asked) => asked !== null);
  React.useEffect(() => {
    if (typeof window === 'undefined' || !profileLoaded || !authReady || !localeReady || !(loggedIn || guest)) return;
    if (['login', 'register', 'onboarding'].includes(nav.screen)) return;
    const open = () => {
      const screen = promoScreen(window.location.search);
      if (screen) nav.push(screen);
    };
    if (!promoOpened.current) { promoOpened.current = true; open(); forgetWayBack(); }
    window.addEventListener('popstate', open);
    return () => window.removeEventListener('popstate', open);
  }, [profileLoaded, authReady, localeReady, loggedIn, guest, nav.screen, nav.push]);

  // The team's link for connecting Instagram, and the way back from it. Kept in the address until
  // somebody is signed in, because the account it adds to is theirs.
  const [instagramLink, setInstagramLink] = React.useState<InstagramLink | null>(null);
  // Said once: settings opened again later are the ordinary settings.
  React.useEffect(() => { if (nav.screen !== 'account') setInstagramLink(null); }, [nav.screen]);
  React.useEffect(() => {
    if (!profileLoaded || !authReady || !localeReady || !loggedIn || guest) return;
    if (['login', 'register', 'onboarding'].includes(nav.screen)) return;
    const link = takeInstagramLink();
    if (!link) return;
    setInstagramLink(link);
    nav.push('account');
  }, [profileLoaded, authReady, localeReady, loggedIn, guest, nav.screen, nav.push]);

  // A friend's invitation to a party, held here and not in PartyScreen: most people it is sent to
  // have to sign in first.
  const openParty = React.useCallback(() => nav.push('party'), [nav.push]);
  const refuseBusiness = React.useCallback(() => toast.show(t({
    en: 'Parties are for traveller accounts. Sign in with one, then tap the invite link again.',
    th: 'ปาร์ตี้ใช้กับบัญชีนักท่องเที่ยว เข้าสู่ระบบด้วยบัญชีนักท่องเที่ยว แล้วกดลิงก์เชิญอีกครั้ง',
    zh: '队伍功能仅限旅行者账户。请用旅行者账户登录，再点一次邀请链接。',
  })), [toast.show]);
  const partyInvite = usePartyInvite({
    ready: profileLoaded && authReady && localeReady,
    member: loggedIn && !guest && signedInAccountType === 'traveller',
    guest,
    business: operatorOnly,
    screen: nav.screen,
  }, { openParty, openLogin, refuseBusiness });

  /*
    ABOVE THE EARLY RETURN, and it has to stay there.

    The loading branch below returns before the rest of the component runs,
    so a hook called after it runs on the second render and not the first.
    React counts hooks per render and refuses the mismatch - error #310, a
    blank screen and nothing else, which is exactly how this shipped for
    eleven minutes on 8 September. Every hook in this component belongs above
    that `if`.
  */
  const { fenceOff } = useServerConfig();

  // Wait for the profile as well as the fonts and auth state. Rendering login first and
  // snapping to the map a moment later is worse than a beat of loading.
  if (!fontsReady || !account.ready || !profileLoaded || !localeReady || !authReady) {
    return (
      <SafeAreaProvider>
        <View style={{ flex: 1, backgroundColor: color.bg, justifyContent: 'center' }}>
          <LoadingState />
        </View>
      </SafeAreaProvider>
    );
  }

  const renderScreen = (screen: ScreenKey) => {
    switch (screen) {
      case 'onboarding':
        return (
          <OnboardingScreen
            onFinish={async (answers) => {
              await save(answers);
              /*
                Two things this used to do unconditionally, which was right
                while registering was the only way to reach this screen and is
                wrong now a guest can: becoming a member (setLoggedIn also
                CLEARS guest mode, so it would leave a device signed in with
                no account behind it) and spending the one push ask the OS
                allows. See src/state/first-run.ts.
              */
              const outcome = afterOnboarding({ guest });
              if (outcome.becomeMember) {
                await setLoggedIn(true);
                setLoggedInState(true);
              }
              // Ask for push AFTER onboarding, never before. The OS only lets
              // you ask once, and asking before the user knows what the app
              // does is how you get a permanent no. By here they have just told
              // us what they want watched.
              if (outcome.askForPush) void notifications.enablePush(locale);
              nav.selectTab('home');
              // A first-time visitor who scanned a QR at a pin has just
              // answered three questions to get here; the place they scanned
              // is where they land, not Home.
              openLinked();
            }}
          />
        );

      case 'companion':
        return companion ? (
          <CompanionHomeScreen
            companion={companion}
            onBack={nav.pop}
            onOpenPlace={(id) => nav.push('place', { placeId: id })}
            onFindQuest={() => nav.selectTab('quests')}
          />
        ) : null;

      case 'concierge':
        return (
          <ConciergeScreen
            foot={wideShell || sos.alert ? 0 : CLIPS_DOOR_RISE}
            onBack={nav.pop}
            onOpenMap={() => nav.selectTab('map')}
            onOpenPlace={(id) => nav.push('place', { placeId: id })}
            onShowOnMap={(place) => { setWayTo(null); setMapRecommendations([place]); nav.selectTab('map'); }}
            onShowRecommendationsOnMap={(places) => { setWayTo(null); setMapRecommendations(places); nav.selectTab('map'); }}
            onNavigatePlace={(place) => {
              setWayTo(navigationProviderFor(place) === 'chivago' ? place : null);
              navigateTo({ id: place.id, name: place.name, lat: place.lat, lng: place.lng }, 'place');
            }}
            onAction={(action) => {
              // The concierge hands OFF rather than reimplementing a screen.
              if (action === 'plan' || action === 'route' || action === 'price') {
                nav.push('trip');
                return;
              }
              // The wallet lost its tab and kept its screen, so the concierge
              // pushes it the way every other door now does.
              if (action === 'wallet') {
                nav.push('wallet');
                return;
              }
              nav.selectTab(action);
            }}
          />
        );

      case 'map':
        return (
          <MapScreen
            layers={layers}
            onToggleLayer={toggle}
            onPlanDay={() => nav.push('trip')}
            onOpenPlace={openPlaceOnMap}
            onOpenShop={(id) => nav.push('shop', { shopId: id })}
            onNavigateShop={(shop) => {
              if (shop.lat === null || shop.lng === null) return;
              navigateTo({
                id: shop.id,
                name: { en: shop.name, th: shop.name, zh: shop.name },
                lat: shop.lat,
                lng: shop.lng,
              }, 'shop');
            }}
            onNavigateDropOff={(point) => navigateTo({ id: point.id, name: point.name, lat: point.lat, lng: point.lng }, 'place')}
            onOpenQuest={openQuestOnMap}
            onSeeAllQuests={() => nav.selectTab('quests')}
            onAskConcierge={() => nav.push('concierge')}
            onOpenStays={() => nav.push('stays')}
            onToast={toast.show}
            onOpenProfile={() => nav.push('profile')}
            wayTo={wayTo}
            recommendedPlaces={mapRecommendations}
            onClearRecommendations={() => setMapRecommendations([])}
            onClearWay={() => setWayTo(null)}
            onNavigate={(place) => {
              const destination = { id: place.id, name: place.name, lat: place.lat, lng: place.lng };
              // Keep the in-app route banner only for the island router. An
              // external Google handoff must not leave a stale ChivarGo line
              // behind when the traveller returns to the app.
              setWayTo(navigationProviderFor(destination) === 'chivago' ? place : null);
              navigateTo(destination, 'place');
            }}
            fairFocus={fairFocus}
            onClearFair={() => setFairFocus(null)}
            onOpenFair={openFair}
            onBackToFair={() => nav.push('fair')}
            buildingFocus={buildingFocus}
            onClearBuilding={() => setBuildingFocus(null)}
            onOpenBuildings={openBuildings}
          />
        );

      /*
        TURN-BY-TURN. It takes the destination from `wayTo`, which is the
        same piece of state the map's way banner already reads - so the
        place somebody asked the way to and the place they are navigating to
        cannot drift apart.

        With no destination there is nothing to navigate, which happens only
        if the screen is reached by a deep link; it falls back to the map
        rather than to an empty navigator.
      */
      case 'navigate':
        return (
          <NavigateScreen
            destination={navTo?.destination ?? null}
            onBack={nav.pop}
            /*
              On arrival, back to whatever this was. A place opens its place
              screen; a business opens its own, which is where its hours,
              its phone and its reviews are - and which is almost certainly
              the screen the traveller set off from.
            */
            onOpenPlace={(id) => {
              if (navTo?.kind === 'shop') { nav.push('shop', { shopId: id }); return; }
              setWayTo(null);
              nav.push('place', { placeId: id });
            }}
          />
        );

      case 'place':
        return (
          <PlaceScreen
            scrollState={scrollStateFor(`place:${nav.placeId}`)}
            placeId={nav.placeId ?? 'chaweng'}
            onBack={nav.pop}
            onAddToTrip={() => {
              addToTrip(
                {
                  id: `place-${nav.placeId}-${trip.items.length}`,
                  time: '16:00',
                  name: { en: 'Saved place', th: 'สถานที่ที่บันทึก', zh: '已保存的地点' },
                  tag: 'Saved',
                  isPointsRelated: false,
                  placeId: nav.placeId,
                  questId: null,
                },
                1.2,
              );
              toast.show(`${t(strings.place.addedToast)}`);
              nav.push('trip');
            }}
            onSafePath={() => nav.selectTab('safety')}
            /*
              The way there, drawn on the app's own map rather than in
              somebody else's. One map instance in this app, so the place
              screen names a destination and hands over to the Map tab; a
              second MapLibre context on this screen would be a second
              basemap download to show one line.
            */
            onShowWay={(place) => { setWayTo(place); nav.selectTab('map'); }}
            onToast={toast.show}
            onPointsChanged={() => setWalletKey((k) => k + 1)}
          />
        );

      case 'quests':
        return (
          <MissionsScreen
            onOpen={(id) => nav.push('quest', { questId: id })}
            onOpenMarket={() => nav.push('market')}
            onOpenProfile={() => nav.push('profile')}
            onOpenGame={openGame}
            onOpenAdventure={() => nav.push('adventure')}
            onOpenParty={() => nav.push('party')}
            onFindParty={() => nav.push('findParty')}
            onOpenCreator={() => nav.push('creator')}
            onOpenCollect={() => nav.selectTab('game')}
            initialSection={missionsInitialSection}
            onInitialSectionConsumed={consumeMissionsInitialSection}
          />
        );

      case 'quest':
        return (
          <QuestDetailScreen
            questId={nav.questId ?? 'q1'}
            onBack={nav.pop}
            onOpenWallet={() => nav.push('wallet')}
            onToast={toast.show}
            onPointsChanged={onPointsChanged}
          />
        );

      case 'game':
        return (
          <GameScreen
            onOpenCompanion={(c) => { setCompanion(c); nav.push('companion'); }}
            onOpenMascots={() => nav.push('mascots')}
            onOpenParty={() => nav.push('party')}
            onOpenProfile={() => nav.push('profile')}
            onOpenWallet={() => nav.push('wallet')}
            onOpenFashion={() => nav.push('fashion')}
            onSection={(section) => { setMissionsInitialSection(section); nav.selectTab('quests'); }}
          />
        );
      case 'adventure':
        return (
          <AdventureScreen
            onBack={nav.pop}
            onOpenPlace={(id) => nav.push('place', { placeId: id })}
            onOpenJournal={() => nav.push('journal')}
            onOpenSeason={() => nav.push('season')}
            onOpenMissions={() => nav.selectTab('quests')}
            onOpenExplore={() => nav.selectTab('map')}
            onToast={toast.show}
            onPointsChanged={onPointsChanged}
          />
        );
      case 'journal':
        return <TravelJournalScreen onBack={nav.pop} onToast={toast.show} />;
      case 'season':
        return <SeasonScreen onBack={nav.pop} onToast={toast.show} />;
      case 'miniGame':
        return <MiniGameScreen gameKey={gameKey ?? ''} onBack={nav.pop} foot={wideShell || sos.alert ? 0 : CLIPS_DOOR_RISE} />;
      case 'wallet':
        return (
          <WalletScreen
            onToast={toast.show}
            onOpenCompanion={(c) => { setCompanion(c); nav.push('companion'); }}
            onOpenMarket={() => nav.push('market')}
            onOpenAccount={() => nav.push('account')}
            refreshKey={walletKey}
            notifications={notifications.items}
            unread={notifications.unread}
            onMarkRead={notifications.markRead}
            onMarkAllRead={notifications.markAllRead}
            onOpenQuest={(id) => nav.push('quest', { questId: id })}
            onOpenMascots={() => nav.push('mascots')}
            onOpenSummon={() => nav.push('summon')}
            onOpenCollect={() => nav.push('game')}
            onOpenMedals={() => nav.push('medals')}
          />
        );

      case 'market':
        return (
          <MarketScreen
            onBack={nav.pop}
            onToast={toast.show}
            onPointsChanged={refreshWallet}
            refreshKey={walletKey}
          />
        );

      case 'home':
        return (
          <HomeScreen
            onOpenMap={() => nav.selectTab('map')}
            onOpenQuests={() => { setMissionsInitialSection('quests'); nav.selectTab('quests'); }}
            onOpenWallet={() => nav.push('wallet')}
            onOpenMarket={() => nav.push('market')}
            onOpenFair={openFair}
            onOpenCampus={() => nav.push('campus')}
            onOpenQuest={(id) => nav.push('quest', { questId: id })}
            onOpenBuildings={openBuildings}
            onOpenImpact={() => nav.push('impact')}
            onOpenConcierge={() => nav.push('concierge')}
            onOpenParty={() => { setMissionsInitialSection('party'); nav.selectTab('quests'); }}
            onOpenStays={() => nav.push('stays')}
            onOpenBoats={() => nav.push('boats')}
            onOpenSummon={() => nav.push('summon')}
            onOpenCommunity={() => openCommunity()}
            onOpenSafety={() => nav.selectTab('safety')}
            onOpenProfile={() => nav.push('profile')}
            onOpenPlace={(id) => nav.push('place', { placeId: id })}
            onOpenDebrisReport={() => nav.push('debrisReport')}
            onOpenChangChang={() => nav.push('changChang')}
            onToast={toast.show}
          />
        );

      case 'debrisReport':
        return <DebrisReportScreen onBack={nav.pop} onToast={toast.show} />;

      case 'localPicks':
        return (
          <LocalPicksScreen
            onBack={nav.pop}
            onOpenShop={(id) => nav.push('shop', { shopId: id })}
            onOpenMap={() => nav.selectTab('map')}
            onOpenBoats={() => nav.push('boats')}
            onOpenBoatBack={() => nav.push('boatBack')}
            /*
              The same navigator the map and the shop screen use, not a second
              one. On Koh Sichang `navigationProviderFor` keeps the route
              in-app; anywhere else it hands off to Google. A pick that opened
              its own kind of map would be a third answer to "how do I get
              there" on a screen that already has two.
            */
            onNavigate={(destination) => navigateTo(destination, 'place')}
          />
        );

      case 'creator':
        return (
          <CreatorScreen
            onBack={nav.pop}
            onOpenGame={openGame}
            onOpenQuest={(id) => nav.push('quest', { questId: id })}
            onPost={openComposer}
            onOpenCommunity={() => openCommunity()}
          />
        );
      case 'community':
        return <CommunityFeedScreen initialDraft={communityDraft} onBack={nav.pop} onToast={toast.show} onOpenPlace={(id) => nav.push('place', { placeId: id })} onOpenClips={openClips} />;
      case 'clips':
        return (
          <ClipsScreen
            key={clipsVisit}
            startId={clipStart}
            justPosted={justPosted}
            onOffered={() => setJustPosted(null)}
            footUnder={wideShell || sos.alert ? 0 : DIP}
            footClear={wideShell || sos.alert ? 0 : RISE}
            onBack={nav.pop}
            onCreate={() => openComposer()}
            onToast={toast.show}
            onOpenPlace={(id, fromClip) => { setClipStart(fromClip); nav.push('place', { placeId: id }); }}
            // Back from the camera finds the clip they were watching. A phone's own camera app cannot film to a song.
            onUseSound={BROWSER_TOOLS.able ? (sound, fromClip) => { setClipStart(fromClip); openComposer('', sound); } : undefined}
          />
        );
      case 'clipNew':
        return (
          <ClipComposerScreen
            initialCaption={clipCaption}
            sound={clipSound}
            guest={guest}
            onBack={nav.pop}
            onToast={toast.show}
            onWatch={() => openClips()}
            onIdeas={() => nav.push('creator')}
            // It goes on up from the corner. Back to wherever they were.
            onSent={nav.pop}
          />
        );

      case 'profile':
        return (
          <ProfileScreen
            refreshKey={profileRefreshKey}
            onOpenEditProfile={() => nav.push('editProfile')}
            onOpenShops={() => nav.push(operatorHome(signedInBusinessType))}
            accountTypeOverride={guest ? 'traveller' : signedInAccountType}
            onBack={nav.pop}
            onOpenAccount={() => nav.push('account')}
            onOpenWallet={() => nav.push('wallet')}
            onOpenPassport={() => nav.push('passport')}
            onOpenMedals={() => nav.push('medals')}
            onOpenCompanion={(c) => { setCompanion(c); nav.push('companion'); }}
            onOpenSafety={() => nav.push('safety')}
            onLogout={async () => {
              if (leaving.current) return;
              leaving.current = true;
              try {
                if (await heldBySos()) return;
                if (guest) await clearGuest();
                else await clearLoggedIn();
                forgetPerson();
                nav.reset('login');
                await leaveAccount(guest ? 'guest' : 'logout');
                void account.renew();
                toast.show(t(guest
                  ? { en: 'Demo session ended', th: 'จบการทดลองใช้งานแล้ว', zh: '演示会话已结束' }
                  : { en: 'Logged out successfully', th: 'ออกจากระบบเรียบร้อยแล้ว', zh: '已成功退出登录' }));
              } finally {
                leaving.current = false;
              }
            }}
            onDeleteAccount={guest ? undefined : async () => {
              if (await heldBySos()) return;
              // Throwing keeps the dialog open with its error: nothing local is
              // cleared until the server has said the account is gone.
              const res = await api.deleteProfile();
              if (!res.ok || !res.data.deleted) throw new Error(res.ok ? 'not deleted' : res.error);
              // From here the account IS gone, so nothing below may throw: a
              // throw would show "nothing was removed", which would be false.
              await clearLoggedIn().catch(() => undefined);
              await leaveAccount('deleted');
              forgetPerson();
              void account.renew();
              nav.reset('login');
              toast.show(t({ en: 'Your account has been deleted', th: 'ลบบัญชีของคุณเรียบร้อยแล้ว', zh: '你的账号已删除' }));
            }}
          />
        );

      case 'editProfile':
        return <EditProfileScreen onBack={nav.pop} onSaved={() => { setProfileRefreshKey((k) => k + 1); nav.pop(); }} />;

      case 'connectApp':
        return <ConnectAppScreen onBack={nav.pop} />;

      case 'shop':
        return <ShopProfileScreen scrollState={scrollStateFor(`shop:${nav.shopId}`)} shopId={nav.shopId ?? ''} guest={false} onSignIn={openLogin} onBack={nav.pop} onEdit={() => { if (loggedIn && !guest) nav.push('shopManage', { shopId: nav.shopId ?? undefined }); }} onNavigate={(shop) => navigateTo({ id: shop.id, name: { en: shop.name, th: shop.name, zh: shop.name }, lat: shop.lat, lng: shop.lng }, 'shop')} />;

      case 'shopManage':
        return <ShopManageScreen initialShopId={nav.shopId} initialBusinessType={signedInBusinessType} initialBusinessName={signedInBusinessName} startNew={operatorSetupRequested} onSetupConsumed={() => setOperatorSetupRequested(false)} onBack={operatorOnly ? () => nav.push('profile') : nav.pop} exitLabel={operatorOnly ? t({ en: 'My account', th: 'บัญชีของฉัน', zh: '我的账户' }) : undefined} onOpenShop={(id) => nav.push('shop', { shopId: id })} onOpenBoatDesk={() => nav.push('boatDesk')} />;

      case 'stayDesk':
        return <StayDeskScreen
          onBack={nav.pop}
          onOpenAccount={() => nav.push('profile')}
          /*
            The listing form, which is the SAME form every other kind of
            business fills in - a photo, a few lines, a phone number or LINE
            ID. A hotel used to have no way to reach it from here, so the one
            screen it landed on could only talk about bookings.
          */
          onPromote={(listingId) => {
            // startNew, so the button lands in the form it names rather than on
            // one more dashboard with a Manage button on it.
            setOperatorSetupRequested(listingId === undefined);
            nav.push('shopManage', { shopId: listingId });
          }}
        />;

      case 'boatDesk':
        return <BoatDeskScreen onBack={nav.pop} onToast={toast.show} />;

      case 'medals':
        return <MedalsScreen onBack={nav.pop} />;

      case 'passport':
        return <PassportScreen onBack={nav.pop} onOpenMascots={() => nav.push('mascots')} />;

      case 'mascots':
        return <MascotsScreen onBack={nav.pop} onOpen={(code) => nav.push('mascot', { code })} />;

      case 'mascot':
        return <MascotRoomScreen code={nav.code ?? 'TH-84'} onBack={nav.pop} />;

      case 'changChang':
        return (
          <ChangChangRoomScreen
            onBack={nav.pop}
            onFindQuest={() => { setMissionsInitialSection('quests'); nav.selectTab('quests'); }}
            onOpenFashion={() => nav.push('fashion')}
            onOpenMascots={() => nav.push('mascots')}
          />
        );

      case 'fashion':
        return <FashionScreen onBack={nav.pop} />;

      case 'summon':
        return <SummonScreen onBack={nav.pop} />;

      case 'account':
        return (
          <AccountScreen
            onBack={nav.pop}
            onToast={toast.show}
            onOpenLogin={() => nav.push('login')}
            instagramLink={instagramLink}
          />
        );

      case 'login':
        return (
          <LoginScreen
            onLoginSuccess={async (accountType, businessType, businessName) => {
              setGuestSandboxActive(false);
              await setLoggedIn(true);
              setLoggedInState(true);
              setGuestState(false);
              setSignedInAccountType(accountType);
              setSignedInBusinessType(businessType ?? null);
              setSignedInBusinessName(businessName ?? null);
              void rememberAccount(accountType, businessType);
              void account.renew();
              setOperatorSetupRequested(false);
              toast.show(t({ en: 'Signed in successfully', th: 'เข้าสู่ระบบสำเร็จ', zh: '登录成功' }));
              /*
                They came from a console page, and this sign-in is the one the
                console wanted. Going back there is the whole reason they were
                sent here, so it comes before the app's own idea of where an
                operator belongs after signing in.
              */
              const console_ = accountType === 'operator' ? pendingConsoleTarget() : null;
              if (console_) {
                const handoff = await openConsole(console_);
                // On success the browser is already leaving. Only a refusal
                // carries on into the app, with the reason.
                if (handoff.ok) return;
                toast.show(handoff.message);
              }
              if (accountType === 'operator') nav.reset(operatorHome(businessType));
              else if (!nav.returnAfterAuth()) nav.selectTab('home');
            }}
            onRegister={() => nav.push('register')}
            consoleArrival={pendingConsoleTarget() ? { onUseKey: openStaffSignIn } : null}
            partyInvite={partyInvite.code}
            onGuest={loggedIn || guest ? undefined : async () => {
              await setGuest(true);
              setGuestState(true);
              refreshWallet();
              setProfileRefreshKey((k) => k + 1);
              toast.show(t({
                en: 'Demo mode: explore everything. Changes reset when you reload.',
                th: 'โหมดเดโม: ทดลองได้ทุกอย่าง ข้อมูลจะรีเซ็ตเมื่อรีโหลด',
                zh: '演示模式：可体验全部功能，重新加载后数据会重置。',
              }));
              /*
                A visitor gets the same three questions a member gets. They
                are skippable in one tap, and they are what the Healthy Score
                and the quest feed are weighted from - so skipping this screen
                for guests meant the people most likely to be browsing for the
                first time got the least useful version of the app.
              */
              if (entryAfterGuest({ onboarded }) === 'onboarding') nav.push('onboarding');
              else nav.selectTab('home');
            }}
            onBack={nav.stack.length > 0 ? () => {
              if (guest) setGuestSandboxActive(true);
              nav.pop();
            } : undefined}
          />
        );

      case 'register':
        return (
          <RegisterScreen
            initialAccountType={nav.accountType ?? 'traveller'}
            onRegisterSuccess={async (accountType, businessType, businessName) => {
              setGuestSandboxActive(false);
              await setLoggedIn(true);
              setLoggedInState(true);
              setGuestState(false);
              setSignedInAccountType(accountType);
              setSignedInBusinessType(businessType ?? null);
              setSignedInBusinessName(businessName ?? null);
              void rememberAccount(accountType, businessType);
              void account.renew();
              /*
                This flag opens the "new shop" form on arrival at shopManage. A
                place to stay is not going there, and leaving the flag set would
                ambush them with a blank shop form the first time they ever did.
              */
              setOperatorSetupRequested(accountType === 'operator' && operatorHome(businessType) === 'shopManage');
              toast.show(t({
                en: 'Registration successful! Welcome to ChivarGo',
                th: 'สมัครสมาชิกสำเร็จ! ยินดีต้อนรับสู่ ChivarGo',
                zh: '注册成功！欢迎使用 ChivarGo',
              }));
              if (accountType === 'operator') nav.reset(operatorHome(businessType));
              else if (!nav.returnAfterAuth()) nav.push('onboarding');
            }}
            onLogin={() => {
              if (nav.stack[nav.stack.length - 1] === 'login') {
                nav.pop();
              } else {
                nav.push('login');
              }
            }}
            onBack={nav.pop}
          />
        );

      case 'party':
        return (
          <PartyScreen
            onBack={nav.pop}
            onToast={toast.show}
            onFind={() => nav.push('findParty')}
            initialInviteCode={partyInvite.code ?? undefined}
            // The demo has a party of its own to be in, which is not the one they were asked to.
            onInviteCodeConsumed={guest ? undefined : partyInvite.used}
          />
        );
      case 'findParty':
        return <FindPartyScreen onBack={nav.pop} onToast={toast.show} />;

      case 'impact':
        return <ImpactScreen onToast={toast.show} refreshKey={walletKey} />;

      case 'safety':
        return (
          <SafetyScreen
            alert={sos.alert}
            onFire={sos.fire}
            onCancel={sos.cancel}
            onShare={sos.shareLink}
            firing={sos.firing}
            onBack={nav.pop}
            onOpenProfile={() => nav.push('profile')}
          />
        );

      case 'trip':
        return (
          <TripScreen
            trip={trip}
            onBack={nav.pop}
            onOpenPlace={(id) => nav.push('place', { placeId: id })}
            onOpenQuest={(id) => nav.push('quest', { questId: id })}
            onOpenStays={() => nav.push('stays')}
          />
        );

      case 'stays':
        return <AskScreen onBack={nav.pop} onToast={toast.show} />;

      case 'boats':
        return (
          <BoatScreen
            onBack={nav.pop}
            onToast={toast.show}
            onOpenTrips={() => nav.push('tripPackages')}
            onOpenBack={() => nav.push('boatBack')}
          />
        );

      case 'boatBack':
        return <BoatBackScreen onBack={nav.pop} onToast={toast.show} />;

      /*
        Reached from the boats page, not from Home. A package needs a seat
        before it is anything, and the seat is asked for there - a door on
        Home would open on a screen that, for everybody who had not been to
        the pier yet, could only explain why it was empty.
      */
      case 'tripPackages':
        return (
          <TripPackagesScreen
            onBack={nav.pop}
            onToast={toast.show}
            onOpenStays={() => nav.push('stays')}
          />
        );

      case 'campus':
        return (
          <CampusServicesScreen
            onBack={nav.pop}
            onOpenQuests={() => nav.selectTab('quests')}
            onToast={toast.show}
          />
        );

      case 'buildings':
        return (
          <BuildingsScreen
            onBack={nav.pop}
            initialView={buildingsView}
            onViewChange={setBuildingsView}
            onShowOnMap={(b) => { setBuildingFocus({ id: b.id }); nav.selectTab('map'); }}
            onOpenPlace={(id) => nav.push('place', { placeId: id })}
          />
        );

      case 'fair':
        return (
          <FairScreen
            onBack={nav.pop}
            initialView={fairView}
            onViewChange={setFairView}
            // Handed to the Map tab the way "Show the way" is: one map, not a second one.
            onShowOnMap={(fair, lot) => { setFairFocus({ fairId: fair.id, code: lot.code }); nav.selectTab('map'); }}
          />
        );
    }
  };

  /*
    The navigator joins the list of screens with no chrome over them.

    A tab bar across the bottom of a turn-by-turn view covers the trip panel,
    and the AI button covers the re-centre control - the same collision the
    mini-game note below describes. The way out of the navigator is its own
    Back and its own Stop, both of which are on the screen.
  */
  /*
    A BUSINESS ACCOUNT DOES NOT GET THE TRAVELLER APP.

    The tab bar, the rail and the guide button are the front of house - the
    home feed, the map, the quests, Sparks. An operator signs in to look after
    their own listing, so none of that is theirs, and showing it would offer a
    hotel owner a scavenger hunt. See state/operator-shell.ts for the rule and
    for why the emergency screen is the one exception.
  */
  const showTabs = !operatorOnly
    && nav.screen !== 'onboarding' && nav.screen !== 'login' && nav.screen !== 'register'
    && nav.screen !== 'shopManage' && nav.screen !== 'navigate';
  const clipsWay = nav.screen === 'clips'
    ? { posting: true, onPress: () => openComposer() }
    : { posting: false, onPress: () => openClips() };

  return (
    <SafeAreaProvider>
      <GuestActionProvider guest={guest} onSignIn={openLogin} onRegister={() => nav.push('register')}>
      <ClipUploadProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }} edges={['top', 'bottom']}>
        <StatusBar style="dark" />

        {/* Above everything, on every screen, when the server has stopped
            checking where anybody is. See apps/api/src/fence.ts: the switch
            is allowed to exist only because the app is required to say so. */}
        {fenceOff ? <UnfencedBand /> : null}
        {account.turnedAway ? <TurnedAwayBand onRetry={account.renew} onLetIn={() => setTimesLetIn((n) => n + 1)} /> : null}
        {guest && showTabs ? <GuestBand onSignIn={openLogin} /> : null}

        <View style={{ flex: 1, width: '100%', maxWidth: 1440, alignSelf: 'center', flexDirection: wideShell ? 'row' : 'column' }}>
          {showTabs && wideShell ? (
            <NavigationRail
              active={nav.activeTab}
              onChange={nav.selectTab}
              /*
                A cell, so it resets the stack the way every other cell does.
                It reads selected across the whole Collect layer as well as
                the wallet: on a rail that layer is entered from the backpack,
                and a tablist with nothing selected strands the reader.
              */
              clips={nav.screen === 'clipNew' ? undefined : clipsWay}
              onOpenBackpack={() => nav.reset('wallet')}
              backpackActive={nav.screen === 'wallet' || nav.activeTab === 'game'}
              onOpenCommunity={() => nav.reset('community')}
              communityActive={nav.screen === 'community'}
              onOpenConnectApp={() => nav.reset('localPicks')}
              connectAppActive={nav.tabOwner === 'localPicks'}
              onOpenProfile={() => nav.reset('profile')}
              profileActive={nav.screen === 'profile'}
            />
          ) : null}
          <View style={{ flex: 1, minWidth: 0 }}>
            <ErrorBoundary key={REFUSED_WITHOUT_ACCOUNT.has(nav.screen) ? `${nav.screen} ${timesLetIn}` : nav.screen} comeBackTo={screenAgain(nav.screen, nav.activeTab)} holdsUnsaved={holdsUnsaved} onReset={() => nav.selectTab('home')}>
              <ScreenTransition screenKey={nav.screen}>{renderScreen(nav.screen)}</ScreenTransition>
            </ErrorBoundary>
            {/* A clip on its way up, over whichever page is showing. */}
            <UploadCorner onOpen={openPosted} />
          </View>
        </View>

        {/* A live alert follows the user everywhere. Handoff open question 5,
            resolved against the prototype - see src/state/store.tsx. */}
        {sos.alert && nav.screen !== 'safety' ? (
          <SosBanner onPress={() => nav.selectTab('safety')} />
        ) : null}

        {/*
          Not over a mini-game. A game fills the viewport with a document that
          has its own controls, and this button landed on top of the one that
          restarts it - the same way it landed on Home's last door before it
          moved up to 120. There is nothing to move it above here: the page
          below is a browser and the app cannot see what is under the button.
        */}
        {showTabs && nav.screen !== 'concierge' && nav.screen !== 'safety' && nav.screen !== 'miniGame'
          && nav.screen !== 'clips' && nav.screen !== 'clipNew' ? (
          <AiGuideButton wide={wideShell} onPress={() => nav.push('concierge')} />
        ) : null}

        {/* Not under the composer: its own Post button is at the foot of the page. */}
        {showTabs && !wideShell && nav.screen !== 'clipNew' ? (
          <TabBar
            active={nav.activeTab}
            onChange={nav.selectTab}
            onOpenLocalPicks={() => nav.reset('localPicks')}
            localPicksActive={nav.tabOwner === 'localPicks'}
            clips={clipsWay}
            // The same on every page. Only a live SOS sits it down: the banner it would cover says where help is being sent.
            raised={!sos.alert}
          />
        ) : null}

        <Toast message={toast.message} />
      </SafeAreaView>
      {/* The title card, once per open, over everything - safe areas included. See components/opening. */}
      <PhotoFlight />
      {opening ? <OpeningCurtain onDone={() => { markOpeningPlayed(); setOpening(false); }} /> : null}
      </ClipUploadProvider>
      </GuestActionProvider>
    </SafeAreaProvider>
  );
}
