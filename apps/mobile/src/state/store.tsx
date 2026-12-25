/**
 * App state.
 *
 * The prototype holds everything in one component. Production splits it, per
 * the handoff: navigation, session/profile, wallet, quests, safety. This file
 * is the composition root; each slice is a plain hook so it can be tested and
 * replaced independently.
 *
 * WHAT LIVES WHERE
 *  - Navigation, toast, map layer filters: client state. Ephemeral or personal.
 *  - Points, quest stage, ledger, SOS: SERVER state, mirrored here for render.
 *    Never mutated locally to "look responsive" - a fake balance that later
 *    corrects itself is worse than a spinner.
 */

import React from 'react';
import { api, type InboxItem, type Result } from '../api/client.ts';
import { ensureAccount, isTurnedAway, watchTurnedAway } from '../api/account.ts';
import {
  currentPushToken, onNotificationTap, registerForPush, setBadge, unregisterPush, type DeepLink,
} from '../notifications/push.ts';
import {
  readIdentity, rememberIdentity, sendFixes, startBackgroundTracking, stopBackgroundTracking,
} from '../location/background.ts';
import { deviceUserId, knownDeviceUser, setDeviceUser } from '../api/client.ts';
import { deviceLocale } from '../i18n/locale.ts';
import { motion } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';
import type { Lang, WellnessProfile } from '@chivago/core';
import { strings } from '@chivago/core';
import { AppState, Share } from 'react-native';
import * as Location from 'expo-location';
import type { SosAlertRecord } from '../api/client.ts';
import { EMPTY_PROFILE } from '@chivago/core';

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------

export type ScreenKey =
  | 'login' | 'register' | 'onboarding' | 'home' | 'map' | 'place' | 'quests' | 'quest'
  | 'wallet' | 'market' | 'impact' | 'safety' | 'trip' | 'concierge'
  | 'companion' | 'passport' | 'account' | 'party' | 'findParty' | 'game' | 'adventure' | 'journal' | 'season'
  | 'mascots' | 'mascot' | 'fashion' | 'profile' | 'medals' | 'stays' | 'fair' | 'campus' | 'buildings'
  | 'summon' | 'editProfile' | 'connectApp' | 'community' | 'shop' | 'shopManage' | 'localPicks' | 'miniGame'
  /**
   * The hotel desk, for an operator whose business is a place to stay. They
   * land here instead of `shopManage`, which asks a hotel for a shop category
   * and a map pin and has nothing to say about rooms or tonight's arrivals.
   */
  | 'stayDesk'
  | 'boatDesk'
  /** Briefs, practice and posts for content creators (docs/85). Reached from Game&Quest. */
  | 'creator'
  /** Everybody's clips, one to a screen. Reached from the button over the bar, the composer, the Community feed and a shared link. */
  | 'clips'
  /** Choosing, cutting and posting a clip. Reached from that same button, while the clips are open. */
  | 'clipNew'
  /** Photograph washed-up rubbish for the municipality. Reached from Home, only where somebody reads it. */
  | 'debrisReport'
  /** Boats and piers (CHV-30). Reached from Local Picks, only where a pier has been surveyed. */
  | 'boats'
  /** The traveller's own ChangChang. Reached from the guide standing in Home's hero. */
  | 'changChang'
  /** When to leave here for the boat back. Reached from the boats page and from Local Picks' boat row. */
  | 'boatBack'
  /**
   * A crossing tied to a question about a bed (CHV-31). Reached from the
   * boats page, because the seat is the half a traveller gets first.
   */
  | 'tripPackages'
  /** Turn-by-turn, full screen. Reached from the way banner on the map. */
  | 'navigate';

/**
 * Five tabs. Impact left the bar, and now the wallet has too.
 *
 * Six is one more than a 375px bar can carry without the labels becoming
 * decoration, so every addition is a swap and has to be argued for. Impact
 * went first: a summary somebody checks, not a place they live, so it became a
 * door on Home.
 *
 * The wallet follows it for a plainer reason. It ALREADY had a door on Home,
 * showing both balances, so its tab was a second route to a screen one tap
 * away. The game layer had no door at all: companions, the seventy-seven,
 * medals and the passport sat three taps down BEHIND that wallet, which is a
 * strange place to keep the part people open the app for.
 *
 * So the game gets the cell and the wallet keeps its door. Nothing about
 * either screen changed, and it is one line to swap back.
 *
 * THESE ARE THE NAVIGATOR'S TABS, not the phone's cells. Since 16 December
 * 2026 the phone's bar has two on each side of the clips button, and Game
 * stands for both `quests` and `game`: the way between the two is the row at
 * the top of each page (`GameSections.tsx`).
 */
export type TabKey = 'home' | 'map' | 'quests' | 'game' | 'safety';

interface NavState {
  screen: ScreenKey;
  stack: ScreenKey[];
  /** Route params, not state - they belong to the route, not the app. */
  placeId: string | null;
  questId: string | null;
  /** A province code, for the mascot's room. */
  code: string | null;
  shopId: string | null;
  accountType?: 'traveller' | 'operator';
}

export interface Nav extends NavState {
  returnAfterAuth: () => boolean;
  /** Push onto the stack. Used by place / quest / market / trip. */
  push: (screen: ScreenKey, params?: { placeId?: string; questId?: string; shopId?: string; code?: string; accountType?: 'traveller' | 'operator' }) => void;
  /** Pop back. Falls back to the map if the stack is empty. */
  pop: () => void;
  /** A tab tap RESETS the stack, per the handoff. */
  selectTab: (tab: TabKey) => void;
  /** Reset stack and switch directly to a screen. */
  reset: (screen: ScreenKey) => void;
  activeTab: TabKey;
  /**
   * The screen whose tab is lit: the screen itself, or for one that follows
   * its opener, the first screen under it that does not. Local Picks is a
   * tab with no TabKey, so the tab bar asks this rather than `activeTab`.
   */
  tabOwner: ScreenKey;
}

const TAB_SCREENS: TabKey[] = ['home', 'map', 'quests', 'game', 'safety'];

/** Which tab should read as active while a pushed screen is on top. */
const OWNING_TAB: Record<ScreenKey, TabKey> = {
  login: 'home',
  register: 'home',
  // `place` and `trip` (and `shop`, `stays`, `navigate` below) are only the
  // fallback for when nothing is under them: see FOLLOWS_OPENER.
  onboarding: 'home', home: 'home', map: 'map', place: 'map', trip: 'map',
  // The map's tab stays lit behind the navigator: it is the map, full screen,
  // and a tab tap from it should land back on the map rather than on Home.
  navigate: 'map',
  // Reached from the trip planner, so the map stays lit behind it the same
  // way it does behind the trip.
  stays: 'map',
  // All three are reached from a door on Home, so Home stays lit behind them
  // and a tab tap returns there rather than stranding the reader on a screen
  // no tab owns. `impact` in particular has no tab of its own any more.
  concierge: 'home', impact: 'home',
  // A fair's market (docs/66) is a card on Home, so Home stays lit behind it.
  fair: 'home', campus: 'home', buildings: 'home',
  // The debris report is a card on Home too.
  debrisReport: 'home',
  // Opened by tapping ChangChang in Home's hero.
  changChang: 'home',
  // Opened from the "how to get here" part of Home, so Home stays lit.
  boats: 'home', boatBack: 'home',
  // Pushed from the boats page, which Home owns, so Home keeps the tab lit
  // the whole way down rather than handing it over one screen in.
  tripPackages: 'home',
  quests: 'quests', quest: 'quests',
  // The mini-games are cards on the Quests screen now, not on the Game tab, so
  // Quests is what owns them. Left as `game` this lit the Game tab while the
  // reader was in a game they opened from Quests, and back popped them to a
  // tab they had not been on.
  miniGame: 'quests', creator: 'quests',
  // The wallet kept its screen and lost its tab, so Home stays lit behind it -
  // the same place its door is.
  wallet: 'home', market: 'home', account: 'home', connectApp: 'home', community: 'home',
  clips: 'home', clipNew: 'home',
  // The game layer, all of it, under one cell. This is the change: every one
  // of these used to hang off Home or the wallet, two or three taps down.
  game: 'game', adventure: 'game', journal: 'game', season: 'game', companion: 'game', mascots: 'game', mascot: 'game', fashion: 'game', summon: 'game',
  medals: 'game', passport: 'game', party: 'game', findParty: 'game',
  // The profile is the button at the top of Home.
  profile: 'home',
  editProfile: 'home', shopManage: 'home', stayDesk: 'home', boatDesk: 'home', shop: 'map', localPicks: 'home',
  safety: 'safety',
};

/*
  THE TAB BAR SAID MAP ON HOME'S DOOR. Open "Stays & tours" from Home and
  Map lit up, because `stays` was given Map when its only door was the trip
  planner (UX review, item 1). These five are opened from Home, the Map, the
  game layer, Local Picks and the concierge alike, so no one tab is theirs:
  they light the tab of whatever opened them, and a tap on it goes back there.
*/
const FOLLOWS_OPENER: ReadonlySet<ScreenKey> = new Set(['place', 'shop', 'stays', 'trip', 'navigate']);

/** The screen whose tab is lit: this one, or the nearest under it that has a tab of its own. */
export function tabOwnerOf(screen: ScreenKey, stack: readonly ScreenKey[]): ScreenKey {
  if (!FOLLOWS_OPENER.has(screen)) return screen;
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    if (!FOLLOWS_OPENER.has(stack[i]!)) return stack[i]!;
  }
  return screen;
}

export function useNav(initial: ScreenKey = 'onboarding'): Nav {
  const [state, setState] = React.useState<NavState>({
    screen: initial, stack: [], placeId: null, questId: null, shopId: null, code: null,
  });

  const push = React.useCallback(
    (screen: ScreenKey, params?: { placeId?: string; questId?: string; shopId?: string; code?: string; accountType?: 'traveller' | 'operator' }) => {
      setState((s) => ({
        screen,
        stack: [...s.stack, s.screen],
        placeId: params?.placeId ?? s.placeId,
        questId: params?.questId ?? s.questId,
        shopId: params?.shopId ?? (screen === 'shopManage' ? null : s.shopId),
        code: params?.code ?? s.code,
        accountType: params?.accountType ?? s.accountType,
      }));
    },
    [],
  );

  const pop = React.useCallback(() => {
    setState((s) => ({
      ...s,
      screen: s.stack[s.stack.length - 1] ?? 'map',
      stack: s.stack.slice(0, -1),
    }));
  }, []);

  const selectTab = React.useCallback((tab: TabKey) => {
    setState((s) => ({ ...s, screen: tab, stack: [] }));
  }, []);

  const reset = React.useCallback((screen: ScreenKey) => {
    setState({ screen, stack: [], placeId: null, questId: null, shopId: null, code: null });
  }, []);

  return {
    ...state,
    push,
    pop,
    selectTab,
    reset,
    returnAfterAuth: () => {
      const index = state.stack.findLastIndex((screen) => !['login', 'register', 'onboarding'].includes(screen));
      if (index < 0) return false;
      setState((s) => ({ ...s, screen: state.stack[index]!, stack: state.stack.slice(0, index) }));
      return true;
    },
    activeTab: OWNING_TAB[tabOwnerOf(state.screen, state.stack)] ?? 'map',
    tabOwner: tabOwnerOf(state.screen, state.stack),
  };
}

// ---------------------------------------------------------------------------
// Toast
// ---------------------------------------------------------------------------

export function useToast() {
  const [message, setMessage] = React.useState<string | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = React.useCallback((text: string) => {
    setMessage(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(null), motion.toastMs);
  }, []);

  React.useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  return { message, show };
}

// ---------------------------------------------------------------------------
// Async data
// ---------------------------------------------------------------------------

export interface Async<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

/**
 * Waiting on somebody else to act.
 *
 * Some screens are open while a DIFFERENT person decides something: the quest
 * screen while the host approves the proof, the coupon while the counter
 * scans it. The person holding the phone has nothing left to press. Before
 * this, the screen they were staring at was the one `useAsync` fetched when it
 * opened, and it stayed that way until they thought to pull it down - so the
 * host approved, the coupon was spent, and the phone showed neither.
 *
 * `every` is four seconds, not ten. Ten is the promise; the gap between two
 * asks is the worst case, so asking every ten would make the worst case
 * twenty. Four leaves room for a slow answer and still lands inside it.
 */
export interface Watch<T> {
  /**
   * True once the answer has arrived. While it is false the screen keeps
   * asking; the moment it is true the asking stops, and nothing starts it
   * again until the screen is opened afresh.
   */
  arrived: (data: T | null) => boolean;
  /** Milliseconds between asks. Tests pass a small one; screens leave it. */
  everyMs?: number;
}

/** See `Watch`. Four seconds, to keep the worst case inside ten. */
export const WATCH_EVERY_MS = 4_000;

/*
  Four seconds is right on a phone and wrong in a suite: six tests that each
  wait for one tick would add half a minute to every run, so they would not
  be written. This is the gap the tests shrink, and the only thing in this
  file that is not the same in both. `__setLocaleForTests` is the same bargain.
*/
let watchEveryMs = WATCH_EVERY_MS;

/** Tests only. Shrinks the gap between asks; pass nothing to put it back. */
export function __setWatchEveryMsForTests(ms?: number): void {
  watchEveryMs = ms ?? WATCH_EVERY_MS;
}

/**
 * Load server data with an explicit error state.
 *
 * Deliberately has no "retry silently" behaviour: on a beach with one bar, a
 * silent retry loop drains the battery and the user never learns why the screen
 * is empty. Show the error, offer the retry.
 *
 * `watch` is the one exception, and it is a narrow one: it re-asks only while
 * the screen is waiting on somebody else, and a failed ask changes NOTHING on
 * screen. That is the point - the signal dropping while you hold a coupon up
 * to a camera must not replace the coupon with an error page.
 */
export function useAsync<T>(
  fetcher: () => Promise<Result<T>>,
  deps: React.DependencyList = [],
  watch?: Watch<T>,
): Async<T> {
  const [data, setData] = React.useState<T | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [nonce, setNonce] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void fetcher().then((res) => {
      if (cancelled) return;
      if (res.ok) { setData(res.data); setError(null); }
      else setError(res.error);
      setLoading(false);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  /*
    The fetcher and the test are read through refs so that a screen writing
    them inline - which every screen does - does not tear the interval down
    and build it again on each render. An interval rebuilt every render never
    fires. The effect below depends on `asking`, a boolean, so it survives
    renders and ends the moment the answer lands.
  */
  const ask = React.useRef(fetcher);
  ask.current = fetcher;
  const everyMs = watch?.everyMs ?? watchEveryMs;
  const asking = watch !== undefined && !loading && !watch.arrived(data);

  React.useEffect(() => {
    if (!asking) return undefined;
    let stopped = false;

    const again = async () => {
      /*
        Folded away. `AppState` is 'background' on a phone whose home button
        was pressed and on a browser tab in the back, and asking from there
        spends a battery nobody is watching. The listener below picks it up
        again the moment they come back, so nothing is lost by stopping.
      */
      const state = AppState.currentState;
      if (state === 'background' || state === 'inactive') return;
      const res = await ask.current();
      if (stopped || !res.ok) return;
      setData(res.data);
      setError(null);
    };

    const timer = setInterval(() => { void again(); }, everyMs);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void again();
    });
    return () => {
      stopped = true;
      clearInterval(timer);
      // react-native-web hands back no subscription when there is no document.
      sub?.remove?.();
    };
  }, [asking, everyMs]);

  return { data, loading, error, reload: () => setNonce((n) => n + 1) };
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

/** Bump when the privacy notice changes - PDPA consent is version-specific. */
export const CONSENT_VERSION = '2026-08-01';

/**
 * Get this phone a key before anything else asks the server a question.
 *
 * Every other request carries the device key in a header, so it has to exist
 * first — a profile fetched before registration would go out unauthenticated
 * and, once the pilot's header path closes, come back 401.
 *
 * `ready` turns true even when registration FAILED, which is deliberate: an
 * offline first launch should get the app, not a sign-in wall it cannot pass.
 * The app runs signed-out and tries again next launch.
 */
export function useAccount() {
  const [ready, setReady] = React.useState(false);
  const [registered, setRegistered] = React.useState(false);
  const turnedAway = React.useSyncExternalStore(watchTurnedAway, isTurnedAway, isTurnedAway);
  /**
   * Which turn at this phone it is, or null between accounts.
   *
   * Everything the app root holds about a person is loaded for one session and
   * emptied when it ends, so nothing has to be remembered one by one at logout.
   * `ready` is separate and never goes back: it gates the loading screen.
   */
  const [session, setSession] = React.useState<Session>(null);
  const turn = React.useRef(0);

  const end = React.useCallback(() => { turn.current += 1; setSession(null); }, []);

  /**
   * Begin again with whatever key the phone holds now, or a fresh one if none.
   * Answers whether that left the phone with an account.
   */
  const renew = React.useCallback(async () => {
    turn.current += 1;
    const mine = turn.current;
    setSession(null);
    // Who the key on disk belonged to last time, so an offline launch still
    // knows whose saved proofs are whose. The server's answer replaces it.
    const known = await readIdentity();
    if (known && mine === turn.current && !knownDeviceUser()) setDeviceUser(known);
    // The phone's language, so the server's copy of it is right from the
    // first request. It was 'en' for everybody, and so was every push.
    const res = await ensureAccount(api, { locale: deviceLocale() });
    // Learn who this key belongs to. The user id is what the background
    // task attributes fixes to and what `rememberIdentity` writes to disk;
    // before this was wired, `deviceUserId()` answered 'demo-user' for the
    // life of the app, on every phone.
    const who = res.key ? await api.account() : null;
    if (mine !== turn.current) return false;
    if (who?.ok) {
      setDeviceUser(who.data.userId);
      void rememberIdentity(who.data.userId);
    }
    setRegistered(res.registered);
    setReady(true);
    setSession(mine);
    return res.key !== null;
  }, []);

  React.useEffect(() => { void renew(); }, [renew]);

  return { ready, registered, turnedAway, session, renew, end };
}

/** A number while somebody (or an anonymous visitor) has the phone; null between them. */
export type Session = number | null;

/** Loads once there is a session, and forgets when it ends. */
export function useProfile(session: Session = 0) {
  const [profile, setProfile] = React.useState<WellnessProfile>(EMPTY_PROFILE);
  /**
   * Whether the server has answered yet.
   *
   * Without it there is no way to tell "this traveller has not onboarded" from
   * "we have not asked yet", and the app has to guess. It guessed onboarding,
   * every launch, for ever.
   */
  const [loaded, setLoaded] = React.useState(false);

  React.useEffect(() => {
    if (session === null) return undefined;
    let live = true;
    void api.getProfile().then((res) => {
      if (!live) return;
      if (res.ok) setProfile(res.data);
      // Loaded either way: a failed request must not hold the app on a
      // spinner. An offline traveller sees onboarding, which is wrong but
      // recoverable; a permanent splash is neither.
      setLoaded(true);
    });
    // `loaded` stays: it opens the app once, and logging out must not close it.
    return () => { live = false; setProfile(EMPTY_PROFILE); };
  }, [session]);

  const current = React.useRef(session);
  current.current = session;

  const save = React.useCallback(async (next: Partial<WellnessProfile>) => {
    const asked = current.current;
    // Optimistic locally - a wellness preference is not money, and the screen
    // must not stall on a slow link. The server remains authoritative.
    setProfile((p) => ({ ...p, ...next }));
    const res = await api.saveProfile({ ...next, consentVersion: CONSENT_VERSION });
    if (res.ok && asked === current.current) setProfile(res.data);
    return res;
  }, []);

  return { profile, loaded, save };
}

// ---------------------------------------------------------------------------
// SOS - global, persistent
// ---------------------------------------------------------------------------

/**
 * A live alert follows the user everywhere and survives an app restart.
 *
 * The prototype clears `sosActive` on every navigation. In a real emergency
 * that silently cancels the UI for an alert that is still dispatching, so the
 * source of truth is the server and this polls it.
 */
/**
 * `session` gates the first fetch on the account existing, like `useProfile`.
 * On a first-ever launch the hooks that fetch on mount used to run before
 * `ensureAccount` had registered, go out with no key, and be refused once
 * each - three 401s in the server log that the "no 401 anywhere" check of
 * the storage fix never saw, because that check reloaded a phone that
 * already had a key.
 */
/** How long a decision waits to hear whether an SOS is live. */
const LATEST_SOS_MS = 2500;

export function useSos(onError: (message: string) => void, session: Session = 0) {
  const [alert, setAlert] = React.useState<SosAlertRecord | null>(null);
  const [firing, setFiring] = React.useState(false);
  const known = React.useRef(alert);
  known.current = alert;
  const inFlight = React.useRef<Promise<unknown> | null>(null);
  const current = React.useRef(session);
  current.current = session;

  const refresh = React.useCallback(async () => {
    const asked = current.current;
    const res = await api.activeSos();
    if (res.ok && asked === current.current) setAlert(res.data);
  }, []);

  // The identity the background task reads is written by `useAccount` when it
  // learns it, and again by `startBackgroundTracking`. Writing it on mount, as
  // this used to, put the placeholder over the real one on every launch.

  /**
   * What the effects below key on.
   *
   * NOT the alert object. `refresh()` sets a fresh object on every poll, and
   * an effect keyed on the object is torn down and re-run on every one of
   * them - which turned the 20-second position stream into a tight loop that
   * posted a fix, refetched, and posted again with no pause, on the battery of
   * someone who needed it. The id and status are the two facts the effects
   * actually care about, and they only change when something happened.
   */
  const alertId = alert?.id ?? null;
  const alertStatus = alert?.status ?? null;
  const live = alertStatus === 'dispatching' || alertStatus === 'acknowledged';

  // Once the account exists: is there an alert already running from before?
  React.useEffect(() => {
    if (session === null) return undefined;
    void refresh();
    return () => setAlert(null);
  }, [refresh, session]);

  React.useEffect(() => {
    // Poll while an alert is live, so an operator picking it up reaches the
    // user without them touching anything. Idle polling is off - a battery
    // cost for nothing, and battery matters most in an emergency.
    if (!alertId) return;
    const id = setInterval(() => { void refresh(); }, 15_000);
    return () => clearInterval(id);
  }, [refresh, alertId]);

  /**
   * Background tracking follows the alert's life exactly.
   *
   * Started when one goes live, stopped when it ends - and stopped on mount
   * too, so a tracker left running by a crash or a force-quit does not outlive
   * the emergency it belonged to. That is a surveillance bug, not a feature.
   */
  React.useEffect(() => {
    if (live) {
      void startBackgroundTracking(deviceUserId());
    } else {
      void stopBackgroundTracking();
    }
  }, [live]);

  /**
   * Stream position while an alert runs.
   *
   * Someone in trouble may be walking to a road or on the back of a pickup. A
   * dispatch panel frozen at the firing point sends help to where they were.
   * 20s balances usefulness against draining the battery they may need.
   */
  React.useEffect(() => {
    if (!live) return;
    let cancelled = false;

    const tick = async () => {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (!perm.granted || cancelled) return;
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (cancelled) return;
        // Goes through the queueing sender, so a foreground fix taken with no
        // signal is held and flushed later rather than lost - the app is used
        // on beaches and in mangroves, which is where signal fails and where
        // someone needs finding.
        await sendFixes(deviceUserId(), [{
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: pos.coords.accuracy ?? null,
          recordedAt: new Date(pos.timestamp).toISOString(),
        }]);
        if (!cancelled) await refresh();
      } catch {
        // A missed position update is not worth an error to someone in an
        // emergency. The last known position stands.
      }
    };

    void tick();
    const id = setInterval(tick, 20_000);
    return () => { cancelled = true; clearInterval(id); };
  }, [live, alertId, refresh]);

  const fire = React.useCallback(
    async (pos?: { lat: number; lng: number }, note?: string) => {
      const asked = current.current;
      setFiring(true);
      const sending = api.fireSos(pos, note);
      inFlight.current = sending;
      const res = await sending;
      setFiring(false);
      if (asked !== current.current) return res;
      if (res.ok) setAlert(res.data);
      else onError(res.error);
      return res;
    },
    [onError],
  );

  const cancel = React.useCallback(async () => {
    const asked = current.current;
    const res = await api.cancelSos();
    if (asked !== current.current) return;
    if (res.ok) setAlert(null);
    else onError(res.error);
  }, [onError]);

  /**
   * The alert as the SERVER has it, for a decision that cannot be taken back.
   *
   * What is in memory can be behind: the app opened with no signal and never
   * heard, or the button was pressed a second ago. With no answer in time, what
   * was last known stands - refusing to let a phone with no signal log out
   * would trap everybody for the sake of an alert there is no sign of.
   */
  const latest = React.useCallback(async (): Promise<SosAlertRecord | null> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tooLong = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), LATEST_SOS_MS); });
    const asked = (async () => {
      await inFlight.current;
      return api.activeSos();
    })();
    const res = await Promise.race([asked, tooLong]);
    clearTimeout(timer);
    if (!res?.ok) return known.current;
    setAlert(res.data);
    return res.data;
  }, []);

  /**
   * Hand the live link to the OS share sheet.
   *
   * THE CHANNEL THAT ACTUALLY WORKS. No SMS provider, no account on the other
   * end - the user sends it through LINE, WhatsApp or a text from their own
   * phone, and in Thailand that reaches further than anything we could buy.
   */
  const shareLink = React.useCallback(async () => {
    if (!alert?.shareUrl) return;
    try {
      await Share.share({
        message: `${t(strings.safety.shareMessage)}
${alert.shareUrl}`,
        url: alert.shareUrl,
      });
    } catch {
      onError(t(strings.safety.shareFailed));
    }
  }, [alert, onError]);

  return { alert, firing, fire, cancel, refresh, latest, shareLink };
}

// ---------------------------------------------------------------------------
// Map layer filters - local, personal
// ---------------------------------------------------------------------------

export type LayerKey = 'Green' | 'Wellness' | 'Food' | 'Safe' | 'Quest';

export function useLayers() {
  const [layers, setLayers] = React.useState<Record<LayerKey, boolean>>({
    Green: true, Wellness: true, Food: true, Safe: true, Quest: true,
  });
  const toggle = React.useCallback((key: LayerKey) => {
    setLayers((l) => ({ ...l, [key]: !l[key] }));
  }, []);
  return { layers, toggle };
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

/**
 * The inbox, push registration, and deep-link routing.
 *
 * The inbox is the source of truth, not the push. A push can be denied,
 * expired, or arrive while the phone is in a bag for a day; the inbox is
 * fetched on launch and after every decision, so the news reaches the user
 * either way.
 */
export function useNotifications(onOpen: (link: DeepLink) => void, session: Session = 0) {
  const [items, setItems] = React.useState<InboxItem[]>([]);
  const [unread, setUnread] = React.useState(0);
  const [pushGranted, setPushGranted] = React.useState<boolean | null>(null);
  const tokenRef = React.useRef<string | null>(null);
  const current = React.useRef(session);
  current.current = session;

  const refresh = React.useCallback(async () => {
    const asked = current.current;
    const res = await api.notifications();
    if (!res.ok || asked !== current.current) return;
    setItems(res.data.items);
    setUnread(res.data.unread);
    void setBadge(res.data.unread);
  }, []);

  // Gated on the account for the same reason as useSos: see there.
  React.useEffect(() => {
    if (session === null) return undefined;
    void refresh();
    return () => { setItems([]); setUnread(0); void setBadge(0); };
  }, [refresh, session]);

  /**
   * Registration is deferred until AFTER onboarding.
   *
   * Asking for notification permission on first launch, before the user knows
   * what the app does, is how you get a permanent no - and the OS only lets you
   * ask once.
   */
  const enablePush = React.useCallback(async (locale: Lang) => {
    const result = await registerForPush(locale);
    setPushGranted(result.granted);
    tokenRef.current = result.token;
    return result;
  }, []);

  /**
   * Register again where push is ALREADY allowed, and never ask.
   *
   * For a sign-in on a phone somebody else was using: the token moves to the
   * new account, or their news would go to the last one. Also how a change of
   * language reaches the server.
   */
  const resumePush = React.useCallback(async (locale: Lang) => {
    if (await currentPushToken()) await enablePush(locale);
  }, [enablePush]);

  const disablePush = React.useCallback(async () => {
    if (tokenRef.current) await unregisterPush(tokenRef.current);
    setPushGranted(false);
  }, []);

  // Taps, including the cold start that launched the app.
  React.useEffect(() => {
    return onNotificationTap((link) => {
      if (link.notificationId) void api.markNotificationRead(link.notificationId);
      onOpen(link);
      void refresh();
    });
  }, [onOpen, refresh]);

  const markRead = React.useCallback(async (id: string) => {
    // Optimistic: the badge should drop the instant it is tapped.
    setItems((list) => list.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)));
    setUnread((n) => Math.max(0, n - 1));
    const res = await api.markNotificationRead(id);
    if (res.ok) { setUnread(res.data.unread); void setBadge(res.data.unread); }
  }, []);

  const markAllRead = React.useCallback(async () => {
    setItems((list) => list.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
    setUnread(0);
    void setBadge(0);
    await api.markAllNotificationsRead();
  }, []);

  return { items, unread, pushGranted, refresh, enablePush, resumePush, disablePush, markRead, markAllRead };
}
