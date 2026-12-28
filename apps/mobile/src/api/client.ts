/**
 * API client.
 *
 * One place that knows about HTTP. Every call returns a discriminated result so
 * screens branch on `ok` rather than try/catch, and an offline device produces a
 * typed failure instead of an unhandled rejection.
 */

import { strings } from '@chivago/core';
import type { DrawnItem, Lang, LocalPickTapKind, QueueLevel, QueueReading } from '@chivago/core';
import type {
  BoatChatMessage, BoatDeskBooking, BoatDeskChat, BoatKind, BoatPay, BoatPier, CharterDirection, CharterRequest,
  CrossingOnDay, CrossingToday, RegisteredBoat, SeatHold, TravellerBoatChat, TripBundleView,
} from '@chivago/core';
import type { DebrisAccess, DebrisAmount, DebrisKind, DebrisReportView } from '@chivago/core';
import type { ChangChangRoom } from '@chivago/core';
import { Platform } from 'react-native';
import { API_BASE } from './api-base.ts';
import { appendPhoto } from './photo-part.ts';
import type { Shop, ShopDetail, ShopInput, ShopReview, ShopStats } from './shops.ts';
import type {
  DeskMethod,
  StayBoardView, StayBookingsView, StayCalendarDay, StayDashboardView, StayDeskEntry, StayDeskView,
  StayFolio, StayFrontDeskView, StayGuestsView, StayMessage, StayMessagesView, StayProperty,
  StayRateEdit,
  StayPhotosView,
  StayProfileView,
  StayRatesView, StayReportView, StayRoomUnit, StayRoomDraft, StayRoomsView, StaySettingsView, StayType,
} from './stay.ts';
import { adoptKey, forgetKey, loadDeviceKey, registrationRefused } from './account.ts';
import { t } from '../i18n/locale.ts';
import { apiErrorMessage } from '../i18n/api-errors.ts';
import { canWatch, sendWatched } from './watched.ts';
import type { ClipSound, MusicTrack } from '../clips/studio/sound-pick.ts';
import type {
  AreaKey,
  ApiResponse, Balances, Bilingual, ImpactStat, LedgerEntry, NotificationKind, Offer, Quest, TreeImpact,
  ChivaBalance, Companion, MonthOutlook, MoodCheckin, MoodKey, PriceCategory, PriceForecast,
  PlaceReview, QuestProgress, ScoredPlace, ShieldService, TripPlan, Voucher, Wallet,
  StudentProfile, WellnessProfile, HostStanding, TravellerStanding, ProvinceEvidence, PartySummary,
  InviteListing, PartyInvite, RequestOutcome, InquiryView, ListingCard, TravellerInquiry,
  MascotForm, Reply, Spirit, SpiritCourt, SpiritRarity, ConciergeChatData, TravelLocation,
  PartyItineraryItem, PartyLiveMember, PartyMeetingPoint, PartyMessage, PartyPingKind, PartyTripSummary,
  PartyQuestInstance, PartyQuestMode, PartyQuestType,
  PartyQuestProgressSummary, CoastalIntelligence, AdventureOverview,
  ActivityQrVerification, AdventureEvidence, PetMemory, TravelCycleResult, TravelEvent, TravelJournalEntry,
  PetGesture, PetProgression, SeasonOverview, TravelTrip, AccommodationPublicDetail,
} from '@chivago/core';
import type {
  AirHistory, AreaWeather, BoardEntry, Explored, Fix, Headway, MedalsView, PlaceCourts, PlaceStalls, SelfVisitResult, SelfVisitSummary, TransitRoute,
} from '@chivago/core';
import type { StandingMonster } from '../components/MonsterFeed.tsx';

export type OperatorBusinessType = 'accommodation' | 'restaurant' | 'tour' | 'transport' | 'retail' | 'activity' | 'other';

/**
 * What POST /places/:id/checkin answers with.
 *
 * `awarded: false` means they are here but already checked in today. That is
 * a 200, not an error - a second visit is the behaviour the product wants.
 */
/** The author's own review plus its moderation state. */
export interface MyReviewState {
  review: PlaceReview;
  hiddenAt: string | null;
  hiddenReasonKey: string | null;
  appeal: {
    id: string;
    message: string;
    createdAt: string;
    outcome: 'upheld' | 'declined' | null;
  } | null;
}

/** The API adds display names to the core's evidence-backed tree calculation. */
export interface TreeImpactView extends Omit<TreeImpact, 'lines'> {
  lines: (TreeImpact['lines'][number] & { sponsorName: Bilingual; questName: Bilingual })[];
}

export interface CheckinResult {
  placeId: string;
  placeName: string;
  awarded: boolean;
  /** The leg on foot this check-in closed, paid beside it. See core low-carbon.ts. */
  walk?: { fromPlaceId: string; fromPlaceName: string; fromPlace?: Bilingual; metres: number; minutes: number; points: number } | null;
  pointsAwarded: number;
  balances: Balances;
  exp: number;
  expAwarded: number;
  distanceM: number;
  travel: TravelCycleResult;
}

/**
 * The summoning's state, as the server says it.
 *
 * Every field the screen prints about odds comes from here. `rules` is the
 * published table; nothing that decides an outcome is outside it.
 */
export interface SummonState {
  charms: { verifiedQuests: number; checkinDays: number; earned: number; spent: number; available: number };
  /** Trip Points on hand — what a pull is paid with. */
  tripPoints: number;
  /** The published price of one pull and of ten. Never multiplied on the client. */
  price: { one: number; ten: number; tenSize: number; currency: 'trip' };
  /** Today's pulls against the published daily ceiling, both banners together. */
  today?: { used: number; limit: number; left: number; resetsAt: string };
  dust: number;
  pity: { sinceMythic: number; sinceRare: number };
  banners: Record<'mascot' | 'fashion', {
    category: 'mascot' | 'fashion';
    pity: { sinceMythic: number; sinceRare: number };
    collected: number;
    total: number;
    active: number;
    byRarity: Record<SpiritRarity, { held: number; total: number }>;
  }>;
  collected: number;
  total: number;
  byRarity: Record<SpiritRarity, { held: number; total: number }>;
  epoch: { id: string; commitment: string; openedAt: string; closedAt: string | null; seed: string | null };
  rules: {
    /** The configured base rate of one roll, before a floor can lift it. */
    rates: Record<SpiritRarity, number>;
    /** What a player meets with the floors counted in. Optional for an older server. */
    effectiveRates?: Record<SpiritRarity, number>;
    /** Pulls allowed per island day, both banners together. */
    dailyPullLimit?: number;
    effectiveWeights: Record<SpiritRarity, number>;
    /** What one roll is compared against, before a floor can lift it. */
    rollBand: Record<SpiritRarity, number>;
    weights: Record<SpiritRarity, number>;
    weightTotal: number;
    pity: { mythic: number; rare: number };
    dustFromDuplicate: Record<SpiritRarity, number>;
    dustToForge: Record<SpiritRarity, number>;
    charmsFrom: { verifiedQuest: number; checkinDay: number };
    epochHours: number;
    notice: Bilingual;
  };
}

/** A reward a shop offers for Trip Points. Always Trip Points; see the API. */
export interface ShopReward {
  id: string;
  shopId: string;
  name: string;
  costPoints: number;
  valueTHB: number | null;
  currency: 'trip';
  available: boolean;
}

export interface ShopRewardInput {
  name: string;
  costPoints: number;
  valueTHB: number | null;
  available: boolean;
}

/** What the counter is shown for a code: what it is for, never who holds it. */
export interface CounterVoucher {
  code: string;
  rewardName: string;
  valueTHB: number | null;
  costPoints: number;
  status: 'active' | 'redeemed' | 'expired' | 'cancelled';
  issuedAt: string;
  expiresAt: string;
  redeemedAt: string | null;
}

/** One card in the field guide. Named and drawn only once it has been met. */
export interface SpiritCard {
  key: string;
  court: SpiritCourt;
  rarity: SpiritRarity;
  held: number;
  name?: Bilingual;
  creature?: Bilingual;
  lore?: Bilingual;
  form?: MascotForm;
}

/**
 * One costume in the box.
 *
 * Named whether or not it has been drawn — a costume is described decoration
 * and has nothing to withhold, unlike a spirit, whose first meeting is the
 * only thing a card about it can be.
 */
export interface FashionCard {
  key: string;
  rarity: SpiritRarity;
  /** How many came out of the BOX. The deed-earned wardrobe is counted elsewhere. */
  held: number;
  name: Bilingual;
  why: Bilingual;
}

export interface SummonResult {
  id: string;
  /**
   * What came out: an invented spirit, or a costume. The box holds both
   * since 13 November 2026 — see `draw-pool.ts` for which rules moved and
   * which did not.
   */
  item: DrawnItem;
  /** Null when a costume came out. Kept for the forge, which draws spirits only. */
  spirit: Spirit | null;
  rarity: SpiritRarity;
  byPity: 'mythic' | 'rare' | null;
  duplicate: boolean;
  dustGained: number;
  dust: number;
  charms: SummonState['charms'];
  pity: SummonState['pity'];
  category: 'mascot' | 'fashion';
  isNew: boolean;
  transactionId: string;
  /** Always null: a roll never pays a coupon (docs/68, "Judge-proof"). */
  coupon: null;
  receipt: { epochId: string; commitment: string; nonce: number; roll: number; pick: number; poolVersion: number };
}

/** One tap at the box: what it drew, what it cost, and the Trip Points left. */
export interface PullResult {
  transactionId: string;
  category: 'mascot' | 'fashion';
  results: SummonResult[];
  cost: number;
  tripPoints: number;
  dust: number;
  pity: SummonState['pity'];
}

export interface SummonReceipt {
  id: string;
  at: string;
  source: 'summon' | 'forge';
  spiritKey: string;
  rarity: SpiritRarity;
  byPity: 'mythic' | 'rare' | null;
  duplicate: boolean;
  dust: number;
  transactionId?: string | null;
  category?: 'mascot' | 'fashion';
  item?: DrawnItem | null;
  isNew?: boolean;
  pointsSpent?: number;
  receipt: { epochId: string; nonce: number | null; roll: number | null; pick: number | null };
}

export interface EmergencyContact {
  id: string;
  name: string;
  phone: string | null;
  relationship: string | null;
  linkedUserId: string | null;
}

export type DispatchStatus = 'delivered' | 'sent' | 'unavailable' | 'failed';

/** One delivery attempt. This is what lets the app report what ACTUALLY happened. */
export interface DispatchRecord {
  channel: 'push' | 'share_link' | 'operator' | 'sms';
  target: string;
  targetLabel: string;
  status: DispatchStatus;
  detail: string | null;
  attemptedAt: string;
}

export interface SosAlertRecord {
  id: string;
  status: 'dispatching' | 'acknowledged' | 'resolved' | 'cancelled';
  /** Null when the phone had no fix to give. The server no longer invents one. */
  lat: number | null;
  lng: number | null;
  locationLabel: string;
  /** The same place, in the reader's language. An older server does not send it. */
  where?: Bilingual;
  firedAt: string;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  nearestHospital: string;
  note: string | null;
  /** The public link. Shared through LINE, WhatsApp, SMS - whatever they use. */
  shareUrl: string;
  lastPositionAt: string | null;
  dispatches: DispatchRecord[];
  /** Counted from real attempts, never asserted. */
  contactsReached: number;
  contactsTotal: number;
}

/** When non-urgent pushes are held. Hours are island-local, 0–23. */
export interface QuietPreference {
  enabled: boolean;
  from: number | null;
  until: number | null;
}

/** One entry in the in-app inbox. Bilingual, unlike the push. */
export interface InboxItem {
  id: string;
  kind: NotificationKind;
  title: Bilingual;
  body: Bilingual;
  data: Record<string, unknown>;
  createdAt: string;
  readAt: string | null;
}

/**
 * Where the API is. Worked out in `api-base.ts`, which `index.js` reads too so
 * the demo server matches on the same string this builds requests from.
 *
 * A physical phone cannot reach the laptop on `localhost`, so real device
 * testing still needs the LAN address in EXPO_PUBLIC_API_URL. A browser does
 * not: it uses the address the page came from.
 */
export { API_BASE };

/** Device-scoped identity. No sign-up: the least personal data is the safest. */
const UNKNOWN_USER = 'demo-user';
let deviceUser = UNKNOWN_USER;
export const setDeviceUser = (id: string): void => { deviceUser = id; };
export const deviceUserId = (): string => deviceUser;
/** The same, or null while nobody has told this phone whose key it holds. */
export const knownDeviceUser = (): string | null => (deviceUser === UNKNOWN_USER ? null : deviceUser);
export const forgetDeviceUser = (): void => { deviceUser = UNKNOWN_USER; };

/**
 * A statement a host issued that counts this traveller's verified work. The
 * id is public: `/verify/<id>` on the API shows anyone the same record.
 */
export interface FiledStatement {
  id: string;
  host: { id: string; name: string; type: string };
  period: { from: string; to: string };
  issuedAt: string;
  quests: { id: string; name: Bilingual }[];
}

/** A story on a place (docs/44). `media` and `poster` are paths under the API. */
export interface Story {
  id: string;
  placeId: string;
  kind: 'video' | 'photo';
  caption: string;
  status: 'pending' | 'approved' | 'hidden';
  createdAt: string;
  expiresAt: string;
  durationS: number | null;
  media: string;
  poster: string;
}

/** What the phone picked: a path on the phone, or the File itself on the web. */
/** An address to show a community file at. One picked in this browser already has its own. */
export const mediaUri = (path: string): string => (/^(https?:\/\/|blob:|data:|file:)/.test(path) ? path : `${API_BASE}${path}`);

export interface PickedMedia {
  uri: string;
  name: string;
  type: string;
  file?: Blob;
}

export interface CommunityAuthor {
  id: string;
  displayName: string;
  accountType: 'traveller' | 'operator';
  profilePhotoUrl: string | null;
}

export interface CommunityComment {
  id: string;
  body: string;
  createdAt: string;
  author: CommunityAuthor;
}

export interface CommunityPost {
  id: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  author: CommunityAuthor;
  /** `cover` is the frame a clip shows before it plays: null for a photo, and for a clip sent without one. */
  media: { kind: 'image' | 'video'; url: string; cover: string | null } | null;
  /** The place the author tagged. A label they chose, not proof they were there. */
  place: { id: string; name: Bilingual } | null;
  /** What it was filmed to: a song of ours by its key (`songOf` in core), another clip's sound (`clip:<id>`), or a track of Epidemic Sound's (`es:<id>`). */
  sound: string | null;
  /** The clip sound anybody may film to from here: its own, or the one it was filmed to. Null for a photo, a song of ours, or a sound taken down. */
  originalSound: ClipSound | null;
  /** The track of Epidemic Sound's it was filmed to, for anybody to film to in turn. */
  music: MusicTrack | null;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  likedByMe: boolean;
  savedByMe: boolean;
  followingAuthor: boolean;
  /** Written by this person: they may delete it, and may not report or follow it. */
  mine: boolean;
  comments: CommunityComment[];
}

export type ClipTab = 'latest' | 'following' | 'saved' | 'mine';
export type ReportReason = 'danger' | 'harassment' | 'privacy' | 'nudity' | 'copyright' | 'spam' | 'other';

/** Epidemic Sound's music to film to. `on` is false, and there is none, until the owner switches it on. */
export interface MusicShelf {
  on: boolean;
  collections: { id: string; name: string; tracks: MusicTrack[] }[];
}

/** Where a clip with a track in it went when it left the app, as Epidemic Sound names the places. */
export type MusicExport = 'INSTAGRAM' | 'FACEBOOK' | 'OTHER' | 'LOCAL';

/** A clip sound many have filmed to lately. `uses` does not count the clip it comes from. */
export interface PopularSound extends ClipSound {
  cover: string | null;
  uses: number;
}

export interface ClipAuthorPage {
  author: CommunityAuthor;
  clipCount: number;
  followerCount: number;
  followingCount: number;
  following: boolean;
  mine: boolean;
}

export interface InstagramAccount { username: string }

/** Why a Spark did not become a story. The sentences are in api/instagram.ts. */
export type InstagramProblem =
  | 'file' | 'fetch' | 'limit' | 'account' | 'permission' | 'reconnect' | 'gone' | 'slow' | 'offline' | 'unsure' | 'other';

export interface InstagramStoryPage {
  account: InstagramAccount | null;
  /** Null when this post has no story up. */
  story: { state: 'sending' | 'posted' | 'failed'; problem: InstagramProblem | null } | null;
}

/** What a post is made of. Only words or a file is required. */
export interface NewCommunityPost {
  body: string;
  media?: PickedMedia | null;
  cover?: Blob | null;
  placeId?: string | null;
  sound?: string | null;
}

export type Result<T> =
  | { ok: true; data: T }
  /**
   * `error` is OURS: apiErrorMessage turns the code into a sentence in the
   * reader's language, and an untranslated code lands on a generic line.
   *
   * `serverMessage` is the server's own words, kept raw and usually absent.
   * Almost nothing should read it - a server sentence has no guaranteed
   * language and may name an id. The exception is the stay desk, whose
   * refusals are written in Thai for the operator and name the thing in the
   * way: "Room 101 is not free for those dates. Move this guest first." That
   * sentence is the whole value of the refusal, and the generic line throws
   * it away. See src/screens/stay/operations.tsx.
   */
  | { ok: false; code: string; error: string; serverMessage?: string };

/**
 * A phone whose key the server has never heard of takes a new one.
 *
 * There is no sign-in here and no password, so a key the server does not
 * recognise is not a locked door - it is an account that cannot be reached by
 * anyone, ever, including its owner. Holding on to it buys nothing and costs
 * everything: every request comes back 401 and the app is a dead screen with
 * a Retry that can never succeed. That is what a demo reset did to two phones
 * on 8 September, one of them with no devtools to clear storage from.
 *
 * So the key is dropped and a fresh account is registered, once per launch.
 * The old account's points are gone, which is the honest cost - but they were
 * gone the moment the server stopped knowing the key, and a traveller at an
 * event cannot be asked to clear site data.
 *
 * Deliberately NOT a general retry: only an UNAUTHENTICATED answer to a
 * request that actually carried a key. A timeout, a 500 or a refusal for any
 * other reason leaves the key alone. Registering goes out on a raw fetch so
 * it cannot re-enter this path and loop.
 */
let reviving: Promise<boolean> | null = null;

async function reviveDevice(): Promise<boolean> {
  reviving ??= (async () => {
    await forgetKey();
    try {
      const res = await fetch(`${API_BASE}/devices`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      });
      const body = (await res.json()) as ApiResponse<{ userId: string; deviceKey: string }>;
      if (!body.ok) {
        registrationRefused(body.code);
        return false;
      }
      await adoptKey(body.data.deviceKey);
      return true;
    } catch {
      // Offline. The key is already forgotten, so the next launch tries again
      // rather than going back to the dead screen.
      return false;
    }
  })();
  return reviving;
}

/**
 * Tell the server this phone is leaving the account that `key` belongs to.
 *
 * On a raw fetch with the key handed in, not through `call`, for two reasons.
 * The phone has already forgotten the key by now, and must have: by the time a
 * slow answer lands somebody else may be signed in, and reading the key then
 * would log THEM out. And `call` answers a refused key by registering a new
 * account, which is the opposite of leaving.
 *
 * Best effort and never throws. Offline, the phone is still logged out; the
 * server keeps a key nobody holds, and its push until the next sign-in here.
 */
export async function endDeviceSession(key: string, pushToken: string | null, timeoutMs = 2500): Promise<void> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}/account/logout`, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'content-type': 'application/json', 'x-chivago-device-key': key },
      body: JSON.stringify(pushToken ? { pushToken } : {}),
    });
    if (!res.ok) console.warn(`[chivago] the server did not log this phone out: ${res.status}`);
  } catch (err) {
    console.warn('[chivago] logged out here, but the server was not told', err);
  } finally {
    clearTimeout(timer);
  }
}

/** Test seam: forget that this launch has already taken a new key. */
export const __resetDeviceRevival = (): void => { reviving = null; };

async function call<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 8000,
  retried = false,
  /** Told how much of the body has gone, where that can be known. */
  onSent?: (part: number) => void,
): Promise<Result<T>> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    // AWAITED, from storage if memory does not have it yet. The synchronous
    // read it replaced was the source of a 401 on every cold start: hooks that
    // fetch on mount - the SOS poll, the inbox, the wallet - fired before
    // ensureAccount had read the keychain, went out with no key, and were
    // refused because a key existed. Gating each hook would have been a fix
    // per call site; waiting here is one fix for every request there is.
    const key = await loadDeviceKey();
    const headers: Record<string, string> = {
      // A FormData body sets its own boundary; a JSON one says so.
      ...(init.body instanceof FormData ? {} : { 'content-type': 'application/json' }),
      // The device key when this phone has one; the pilot header otherwise.
      // The server refuses the header the moment any account exists, so this
      // is a migration path with an end date rather than a permanent
      // back door.
      ...(key ? { 'x-chivago-device-key': key } : {}),
      'x-chivago-user': deviceUser,
      ...(init.headers as Record<string, string> | undefined),
    };
    const url = `${API_BASE}${path}`;
    const res = onSent && canWatch() && init.body
      ? await sendWatched(url, { method: init.method ?? 'GET', headers, body: init.body as XMLHttpRequestBodyInit, signal: ctl.signal }, onSent)
      : await fetch(url, { ...init, signal: ctl.signal, headers });
    const body = (await res.json()) as ApiResponse<T>;
    if (!body.ok) {
      // The one refusal worth answering with an action rather than a message.
      // Only while the refused key is still THIS phone's: an answer to a request
      // sent before a logout must not throw out the key that came after it.
      if (body.code === 'UNAUTHENTICATED' && key && !retried
        && await loadDeviceKey() === key && await reviveDevice()) {
        clearTimeout(timer);
        return call<T>(path, init, timeoutMs, true, onSent);
      }
      return {
        ok: false,
        code: body.code,
        error: apiErrorMessage(body.code),
        serverMessage: typeof body.error === 'string' ? body.error : undefined,
      };
    }
    return { ok: true, data: body.data };
  } catch (err) {
    // A dropped connection is normal on a beach or in a mangrove - the two
    // places this app most expects to be used. Never surface a raw stack.
    const offline = (err as Error).name === 'AbortError';
    return {
      ok: false,
      code: offline ? 'TIMEOUT' : 'NETWORK',
      // The CODE above is what callers switch on; only the sentence is translated.
      error: t(offline ? strings.common.networkSlow : strings.common.networkOffline),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A file only somebody signed in may have: the music this server is licensed
 * to pass on to its members. Bytes, not an envelope, unless it is refused.
 * Being given up on is thrown, as `fetch` throws it, for whoever gave up.
 */
async function bytes(path: string, signal: AbortSignal): Promise<Result<ArrayBuffer>> {
  try {
    const key = await loadDeviceKey();
    const res = await fetch(`${API_BASE}${path}`, {
      signal, headers: { ...(key ? { 'x-chivago-device-key': key } : {}), 'x-chivago-user': deviceUser },
    });
    if (res.ok) return { ok: true, data: await res.arrayBuffer() };
    const body = (await res.json().catch(() => null)) as ApiResponse<unknown> | null;
    const code = body && !body.ok ? body.code : 'INTERNAL_ERROR';
    return { ok: false, code, error: apiErrorMessage(code) };
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    return { ok: false, code: 'NETWORK', error: t(strings.common.networkOffline) };
  }
}

const get = <T>(path: string) => call<T>(path);
const post = <T>(path: string, body?: unknown) =>
  call<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
const put = <T>(path: string, body: unknown) =>
  call<T>(path, { method: 'PUT', body: JSON.stringify(body) });
const patch = <T>(path: string, body: unknown) =>
  call<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
const del = <T>(path: string) => call<T>(path, { method: 'DELETE' });
/** A multipart POST. A minute, because a clip on one bar of signal is not a JSON envelope. */
const upload = <T>(path: string, form: FormData, timeoutMs = 60_000, onSent?: (part: number) => void) =>
  call<T>(path, { method: 'POST', body: form }, timeoutMs, false, onSent);
/**
 * A photo that is gone from this phone. Its own code, because NETWORK would
 * have the outbox try again for ever for something no signal can bring back.
 */
const photoUnreadable = (err: unknown): { ok: false; code: string; error: string } => {
  console.warn('[chivago] a photo could not be read for sending', err);
  return { ok: false, code: 'PHOTO_UNREADABLE', error: apiErrorMessage('PHOTO_UNREADABLE') };
};
/** Instagram collects the file from our server before it answers. */
const INSTAGRAM_MS = 30_000;
/** Fifteen megabytes at half a megabit, which is the far end of the beach. */
const CLIP_UPLOAD_MS = 5 * 60_000;
/** Three photographs on the same signal. */
const PROOF_UPLOAD_MS = 3 * 60_000;

let gachaRequestSequence = 0;
export const newGachaIdempotencyKey = (): string => {
  const secure = globalThis.crypto?.randomUUID?.();
  if (secure) return secure;
  gachaRequestSequence += 1;
  return `gacha-${Date.now().toString(36)}-${gachaRequestSequence.toString(36)}`;
};

/* --------------------------------------------------- booking a room -- */
/*
  These mirror apps/api/src/accommodation-booking.ts. Read its header before
  touching the payment parts: nothing here moves money, and `demo` on a
  payment is true for every payment this build can make.
*/

export interface StayRequest {
  roomTypeId: string;
  ratePlanId: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
  adults: number;
  children: number;
}

export interface StayQuote {
  propertyId: string;
  propertyName: string;
  roomTypeId: string;
  roomTypeName: string;
  ratePlanId: string;
  ratePlanName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  rooms: number;
  adults: number;
  children: number;
  nightlyTHB: { date: string; priceTHB: number }[];
  roomTotalTHB: number;
  totalTHB: number;
  availableRooms: number;
  breakfastIncluded: boolean;
  cancellationPolicy: string;
  paymentPolicy: string;
}

export type PaymentMethod = 'promptpay' | 'card' | 'cash_on_arrival';

export interface StayHold {
  id: string;
  status: string;
  /** The room is only ours until this moment. */
  expiresAt: string;
  quote: StayQuote;
  guestName: string;
  guestPhone: string;
  guestEmail: string;
  reservationId: string | null;
}

export interface StayPayment {
  id: string;
  holdId: string;
  method: PaymentMethod;
  amountTHB: number;
  status: string;
  reference: string;
  /** A pretend payment: nothing was charged and the whole price is still owed. */
  demo: boolean;
  instruction: string;
  createdAt: string;
  paidAt: string | null;
}

export interface StayBooking {
  reservationId: string;
  reference: string;
  propertyId: string;
  propertyName: string;
  roomTypeName: string;
  guestName: string;
  guestPhone: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  rooms: number;
  adults: number;
  children: number;
  totalTHB: number | null;
  /** What is still to pay at the property. Null when no price was agreed. */
  dueTHB: number | null;
  status: 'pending' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled' | 'no_show';
  source: string;
  payment: StayPayment | null;
  cancellationPolicy: string;
  cancelledReason: string;
  createdAt: string;
}

export const api = {
  health: () => get<{ status: string }>('/health'),

  communityFeed: () => get<{ posts: CommunityPost[] }>('/community/feed'),
  /** `onSent` is told how much of the file has gone, where the platform can say. */
  createCommunityPost: ({ body, media, cover, placeId, sound }: NewCommunityPost, onSent?: (part: number) => void) => {
    const form = new FormData();
    form.append('body', body);
    if (placeId) form.append('placeId', placeId);
    if (sound) form.append('sound', sound);
    if (cover) form.append('cover', cover, 'cover.jpg');
    if (media) {
      if (media.file) form.append('file', media.file, media.name);
      else form.append('file', { uri: media.uri, name: media.name, type: media.type } as unknown as Blob);
    }
    return upload<CommunityPost>('/community/posts', form, CLIP_UPLOAD_MS, onSent);
  },
  deleteCommunityPost: (id: string) => del<{ deleted: boolean }>(`/community/posts/${encodeURIComponent(id)}`),
  toggleCommunitySave: (id: string) => post<{ saved: boolean }>(`/community/posts/${encodeURIComponent(id)}/save`),
  reportCommunityPost: (id: string, reason: ReportReason) =>
    post<{ reported: boolean }>(`/community/posts/${encodeURIComponent(id)}/report`, { reason }),
  /** The clip sounds most filmed to lately. */
  popularSounds: () => get<{ sounds: PopularSound[] }>('/community/sounds'),
  /** Epidemic Sound's music to film to, when the owner has switched it on. */
  musicShelf: () => get<MusicShelf>('/community/music'),
  /** A track's file, through our server. Refused with MUSIC_UNAVAILABLE when it cannot be had today. */
  musicAudio: (trackId: string, signal: AbortSignal) => bytes(`/community/music/${encodeURIComponent(trackId)}/audio`, signal),
  /** One of theirs with a track in it left the app. Epidemic Sound counts it; nothing else changes. */
  reportMusicExport: (id: string, platform: MusicExport) =>
    post<{ reported: boolean }>(`/community/posts/${encodeURIComponent(id)}/music-export`, { platform }),
  clips: (q: { tab?: ClipTab; author?: string; before?: string | null; limit?: number } = {}) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(q)) if (value) params.set(key, String(value));
    return get<{ clips: CommunityPost[]; next: string | null }>(`/community/clips${params.size ? `?${params}` : ''}`);
  },
  clip: (id: string) => get<CommunityPost>(`/community/clips/${encodeURIComponent(id)}`),
  clipAuthor: (id: string) => get<ClipAuthorPage>(`/community/authors/${encodeURIComponent(id)}`),
  toggleClipFollow: (id: string) =>
    post<{ following: boolean; followerCount: number }>(`/community/authors/${encodeURIComponent(id)}/follow`),
  toggleCommunityLike: (id: string) => post<{ liked: boolean; likeCount: number }>(`/community/posts/${encodeURIComponent(id)}/like`),
  addCommunityComment: (id: string, body: string) => post<CommunityComment>(`/community/posts/${encodeURIComponent(id)}/comments`, { body }),
  recordCommunityShare: (id: string) => post<{ shareCount: number }>(`/community/posts/${encodeURIComponent(id)}/share`),

  instagram: () => get<{ available: boolean; account: InstagramAccount | null }>('/instagram'),
  connectInstagram: (next: string) => post<{ url: string }>('/instagram/connect', { next }),
  disconnectInstagram: () => del<{ available: boolean; account: InstagramAccount | null }>('/instagram'),
  instagramStory: (id: string) => call<InstagramStoryPage>(`/community/posts/${encodeURIComponent(id)}/instagram-story`, {}, INSTAGRAM_MS),
  postInstagramStory: (id: string) =>
    call<InstagramStoryPage>(`/community/posts/${encodeURIComponent(id)}/instagram-story`, { method: 'POST' }, INSTAGRAM_MS),

  shops: (q: { area?: string; category?: string; search?: string; minRating?: number; openNow?: boolean; owner?: 'me' } = {}) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(q)) if (value !== undefined && value !== '' && value !== false) params.set(key, String(value === true ? 1 : value));
    return get<Shop[]>(`/shops${params.size ? `?${params}` : ''}`);
  },
  shop: (id: string) => get<ShopDetail>(`/shops/${encodeURIComponent(id)}`),
  /*
    Dialling a number and opening a map leave the app, so the server never sees
    them. These are the only two the client has to report; a view is counted
    where the profile is served and is refused from here.
  */
  recordShopTap: (id: string, kind: 'phone' | 'route' | 'line') => post<{ counted: boolean }>(`/shops/${encodeURIComponent(id)}/tap`, { kind }),
  /** A tap on a Local Picks card. Counted for people with no account too, so it needs no key. */
  recordLocalPickTap: (pickId: string, kind: LocalPickTapKind) => post<{ counted: boolean }>(`/shops/picks/${encodeURIComponent(pickId)}/tap`, { kind }),
  shopStats: (id: string) => get<ShopStats>(`/shops/${encodeURIComponent(id)}/stats`),
  // A shop's rewards and its counter (docs: shop-reward-service.ts in the API).
  shopRewards: (id: string) => get<ShopReward[]>(`/shops/${encodeURIComponent(id)}/rewards`),
  saveShopReward: (id: string, body: ShopRewardInput, rewardId?: string) => (rewardId
    ? put<ShopReward>(`/shops/${encodeURIComponent(id)}/rewards/${encodeURIComponent(rewardId)}`, body)
    : post<ShopReward>(`/shops/${encodeURIComponent(id)}/rewards`, body)),
  shopVoucher: (id: string, code: string) =>
    get<CounterVoucher>(`/shops/${encodeURIComponent(id)}/vouchers/${encodeURIComponent(code.trim())}`),
  redeemShopVoucher: (id: string, code: string) =>
    post<CounterVoucher & { alreadyRedeemed: boolean }>(`/shops/${encodeURIComponent(id)}/vouchers/${encodeURIComponent(code.trim())}/redeem`),
  /*
    THE STAY DESK. No path here names a property: the signed-in operator has
    exactly one, and the server resolves it. There is nothing to pass and so
    nothing to get wrong.
  */
  stayDesk: () => get<StayDeskView>('/stay'),
  openStay: (body: { name: string; propertyType: StayType }) => post<StayProperty>('/stay', body),
  stayCalendar: () => get<{ total: { days: StayCalendarDay[] } }>('/stay/calendar'),
  stayBookings: () => get<StayBookingsView>('/stay/bookings'),
  stayRooms: () => get<StayRoomsView>('/stay/rooms'),
  /*
    SETTING THE PLACE UP FROM THE PHONE.

    Each answers with the WHOLE rooms view rather than the row that changed,
    because the number on sale, the blockers and the photo counts are all
    derived from the set: a caller that patched one row would leave those
    showing the state before the edit. The screen reloads after a write
    rather than reading this reply, so the reply is a convenience for other
    callers and the screen's truth is always a fresh GET.
  */
  addStayRoomType: (body: StayRoomDraft) =>
    post<StayRoomsView & { roomTypeId: string }>('/stay/rooms/add', body),
  editStayRoomType: (body: StayRoomDraft & { roomTypeId: string }) =>
    post<StayRoomsView>('/stay/rooms/edit', body),
  removeStayRoomType: (body: { roomTypeId: string }) =>
    post<StayRoomsView>('/stay/rooms/remove', body),
  stayRates: () => get<StayRatesView>('/stay/rates'),
  addStayRatePlan: (body: { roomTypeId: string; name: string }) =>
    post<StayRatesView & { ratePlanId: string }>('/stay/rates/plan', body),
  /* Answers with how many nights it wrote, so the screen can say what it did. */
  setStayRates: (body: StayRateEdit) =>
    post<StayRatesView & { nights: number }>('/stay/rates/set', body),
  removeStayRatePlan: (body: { ratePlanId: string }) =>
    post<StayRatesView & { outcome: 'deleted' | 'retired' }>('/stay/rates/plan/remove', body),
  stayMessages: () => get<StayMessagesView>('/stay/messages'),
  answerStayMessage: (body: { inquiryId: string; answer: string; quoteTHB: number | null }) =>
    post<StayMessage>('/stay/messages', body),
  staySettings: () => get<StaySettingsView>('/stay/settings'),
  stayProfile: () => get<StayProfileView>('/stay/profile'),
  saveStayInfo: (body: Record<string, unknown>) => post<StayProfileView>('/stay/profile/info', body),
  saveStayLocation: (body: Record<string, unknown>) => post<StayProfileView>('/stay/profile/location', body),
  saveStayFacilities: (body: Record<string, unknown>) => post<StayProfileView>('/stay/profile/facilities', body),
  publishStay: () => post<StayProfileView>('/stay/publish', {}),

  stayPhotos: () => get<StayPhotosView>('/stay/photos'),
  /*
    A photograph is an ADDRESS on this phone and means nothing to anyone
    else, so it is read into the form here rather than sent as a path. The
    web and native branches are the same split every other upload in this
    file makes.
  */
  uploadStayPhoto: async (
    what: { uri: string; mimeType?: string; roomTypeId?: string; category?: string },
  ) => {
    const form = new FormData();
    const name = `stay-photo.${(what.mimeType ?? 'image/jpeg').split('/')[1] ?? 'jpg'}`;
    try {
      if (Platform.OS === 'web') {
        form.append('photo', await fetch(what.uri).then((r) => r.blob()), name);
      } else {
        form.append('photo', { uri: what.uri, name, type: what.mimeType ?? 'image/jpeg' } as any);
      }
    } catch (err) { return photoUnreadable(err); }
    if (what.roomTypeId) form.append('roomTypeId', what.roomTypeId);
    if (what.category) form.append('category', what.category);
    return upload<StayPhotosView>(
      what.roomTypeId ? '/stay/photos/room' : '/stay/photos/property', form,
    );
  },
  removeStayPhoto: (body: { photoId: string; scope: 'property' | 'room' }) =>
    post<StayPhotosView>('/stay/photos/remove', body),
  saveStayPolicies: (body: Record<string, string>) =>
    post<StaySettingsView>('/stay/settings/policies', body),

  /* Running the hotel. See apps/api/src/stay-operations.ts. */
  stayFrontDesk: (date?: string) =>
    get<StayFrontDeskView>(date ? `/stay/front-desk?date=${date}` : '/stay/front-desk'),
  stayCheckIn: (body: { reservationId: string; roomNumber?: string }) =>
    post<StayDeskEntry>('/stay/check-in', body),
  stayCheckOut: (body: { reservationId: string }) => post<StayDeskEntry>('/stay/check-out', body),
  stayUndoCheckIn: (body: { reservationId: string }) =>
    post<StayDeskEntry>('/stay/undo-check-in', body),
  stayNoShow: (body: { reservationId: string }) => post<StayDeskEntry>('/stay/no-show', body),
  stayEditBooking: (body: Record<string, unknown>) =>
    post<StayDeskEntry>('/stay/edit-booking', body),

  stayBoard: (date?: string) =>
    get<StayBoardView>(date ? `/stay/board?date=${date}` : '/stay/board'),
  stayHousekeeping: (body: { unitId: string; state: 'ready' | 'cleaning' }) =>
    post<StayRoomUnit>('/stay/housekeeping', body),
  stayRoomChoices: (reservationId: string) =>
    get<{ held: StayRoomUnit[]; free: StayRoomUnit[] }>(`/stay/room-choices?reservationId=${reservationId}`),
  stayAssignRoom: (body: { reservationId: string; unitId: string }) =>
    post<StayRoomUnit[]>('/stay/assign-room', body),

  stayFolio: (reservationId: string) => get<StayFolio>(`/stay/folio?reservationId=${reservationId}`),
  stayRecordPayment: (body: { reservationId: string; method: DeskMethod; amountTHB: number }) =>
    post<StayFolio>('/stay/folio/payment', body),

  stayDashboard: () => get<StayDashboardView>('/stay/dashboard'),
  stayReport: (from?: string, to?: string) =>
    get<StayReportView>(from && to ? `/stay/report?from=${from}&to=${to}` : '/stay/report'),
  stayGuests: (search?: string) =>
    get<StayGuestsView>(search ? `/stay/guests?search=${encodeURIComponent(search)}` : '/stay/guests'),

  createShop: (body: ShopInput) => post<ShopDetail>('/shops', body),
  updateShop: (id: string, body: ShopInput) => put<ShopDetail>(`/shops/${encodeURIComponent(id)}`, body),
  deleteShop: (id: string) => del<{ deleted: boolean }>(`/shops/${encodeURIComponent(id)}`),
  deleteShopImage: (id: string, imageId: string) => del<{ deleted: boolean }>(`/shops/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}`),
  shopReviews: (id: string, cursor?: string) => get<{ reviews: ShopReview[]; nextCursor: string | null }>(`/shops/${encodeURIComponent(id)}/reviews${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`),
  myShopReview: (id: string) => get<{ review: ShopReview | null }>(`/shops/${encodeURIComponent(id)}/reviews/mine`),
  saveShopReview: (id: string, rating: number, body: string) => put<{ id: string }>(`/shops/${encodeURIComponent(id)}/reviews/mine`, { rating, body }),
  deleteShopReview: (id: string) => del<{ deleted: boolean }>(`/shops/${encodeURIComponent(id)}/reviews/mine`),
  replyShopReview: (id: string, reviewId: string, reply: string) => put<{ replied: boolean }>(`/shops/${encodeURIComponent(id)}/reviews/${encodeURIComponent(reviewId)}/reply`, { reply }),
  reportShopReview: (id: string, reviewId: string, reason: string) => post<{ reported: boolean }>(`/shops/${encodeURIComponent(id)}/reviews/${encodeURIComponent(reviewId)}/reports`, { reason }),
  uploadShopImage: async (id: string, kind: 'cover' | 'interior' | 'review', uri: string, mimeType = 'image/jpeg') => {
    const form = new FormData();
    if (Platform.OS === 'web') form.append('photo', await fetch(uri).then((r) => r.blob()), 'shop-photo.jpg');
    else form.append('photo', { uri, name: 'shop-photo.jpg', type: mimeType } as any);
    return upload<{ id: string; url: string }>(`/shops/${encodeURIComponent(id)}/images?kind=${kind}`, form);
  },
  uploadGuideDocument: async (id: string, uri: string, mimeType = 'image/jpeg') => {
    const form = new FormData();
    if (Platform.OS === 'web') form.append('photo', await fetch(uri).then((r) => r.blob()), 'guide-license.jpg');
    else form.append('photo', { uri, name: 'guide-license.jpg', type: mimeType } as any);
    return upload<{ uploaded: boolean; reviewStatus: 'pending' }>(`/shops/${encodeURIComponent(id)}/guide-document`, form);
  },
  uploadGuidePhoto: async (id: string, uri: string, mimeType = 'image/jpeg') => {
    const form = new FormData();
    if (Platform.OS === 'web') form.append('photo', await fetch(uri).then((r) => r.blob()), 'guide-photo.jpg');
    else form.append('photo', { uri, name: 'guide-photo.jpg', type: mimeType } as any);
    return upload<{ id: string; url: string }>(`/shops/${encodeURIComponent(id)}/guide-photo`, form);
  },
  deleteGuidePhoto: (id: string) => del<{ deleted: boolean }>(`/shops/${encodeURIComponent(id)}/guide-photo`),

  // -- profile ------------------------------------------------------------
  getProfile: () => get<WellnessProfile>('/profile'),
  saveProfile: (p: Partial<WellnessProfile> & { consentVersion: string }) =>
    put<WellnessProfile>('/profile', p),
  /**
   * PDPA right to erasure.
   *
   * Never revived. On an UNAUTHENTICATED answer `call` normally registers a
   * fresh device and retries - which here would create a brand-new account,
   * delete THAT, and report success while the account the person meant to
   * erase was untouched. A refused key is reported as a failure instead.
   */
  deleteProfile: () => call<{ deleted: boolean }>('/profile', { method: 'DELETE' }, undefined, true),

  // -- places -------------------------------------------------------------
  places: () => get<ScoredPlace[]>('/places'),
  adventure: (area: AreaKey = 'koh-sichang') =>
    get<AdventureOverview>(`/adventures/current?area=${encodeURIComponent(area)}`),
  verifyAdventureQr: (body: {
    token: string; nodeId: string; clientRequestId: string; position?: Fix | null;
  }) => post<ActivityQrVerification>('/adventure/qr/verify', body),
  adventureEvidence: () => get<{ evidence: AdventureEvidence[] }>('/adventure/evidence'),
  createAdventureEvidence: (nodeId: string, clientRequestId: string, qrScanId?: string | null) =>
    post<AdventureEvidence>(`/adventure/nodes/${encodeURIComponent(nodeId)}/evidence`, {
      clientRequestId, qrScanId: qrScanId ?? null,
    }),
  submitAdventureEvidence: async (
    evidenceId: string,
    photos: { uri: string; mimeType?: string | null }[],
    position: Fix | null,
  ) => {
    const form = new FormData();
    try {
      for (const [index, photo] of photos.entries()) await appendPhoto(form, photo, `adventure-${index + 1}.jpg`);
    } catch (err) {
      return photoUnreadable(err);
    }
    form.append('position', JSON.stringify(position));
    return upload<AdventureEvidence>(`/adventure/evidence/${encodeURIComponent(evidenceId)}/submit`, form);
  },
  cancelAdventureEvidence: (id: string) =>
    post<AdventureEvidence>(`/adventure/evidence/${encodeURIComponent(id)}/cancel`, {}),
  travelEvents: (limit = 50) =>
    get<{ events: TravelEvent[] }>(`/travel/events?limit=${limit}`),
  travelJournal: (limit = 50) =>
    get<{ entries: TravelJournalEntry[] }>(`/travel/journal?limit=${limit}`),
  updateTravelJournalEntry: (
    id: string,
    body: { note?: string | null; visibility?: 'private' | 'shared'; expectedUpdatedAt?: string },
  ) => patch<TravelJournalEntry>(`/travel/journal/${encodeURIComponent(id)}`, body),
  travelTrips: (limit = 20) => get<{ trips: TravelTrip[] }>(`/travel/trips?limit=${limit}`),
  createTravelTrip: (name: string, entryIds: string[]) => post<TravelTrip>('/travel/trips', { name, entryIds }),
  updateTravelTrip: (id: string, body: { name?: string; visibility?: 'private' | 'shared'; coverPhotoId?: string | null }) =>
    patch<TravelTrip>(`/travel/trips/${encodeURIComponent(id)}`, body),
  uploadTravelTripPhoto: async (tripId: string, photo: { uri: string; mimeType?: string }, caption?: string) => {
    const form = new FormData();
    if (Platform.OS === 'web') {
      const blob = await fetch(photo.uri).then((response) => response.blob());
      form.append('photo', blob, 'trip-photo.jpg');
    } else {
      form.append('photo', { uri: photo.uri, name: 'trip-photo.jpg', type: photo.mimeType ?? 'image/jpeg' } as any);
    }
    if (caption) form.append('caption', caption);
    return upload<TravelTrip>(`/travel/trips/${encodeURIComponent(tripId)}/photos`, form);
  },
  deleteTravelTripPhoto: (photoId: string) => del<{ deleted: true }>(`/travel/photos/${encodeURIComponent(photoId)}`),
  petMemories: () => get<{ memories: PetMemory[] }>('/companions/memories'),
  petProgression: (companionKey: string) =>
    get<{ progression: PetProgression; memories: PetMemory[]; selectedGesture: PetGesture }>(
      `/companions/${encodeURIComponent(companionKey)}/progression`,
    ),
  selectPetGesture: (companionKey: string, gesture: PetGesture) =>
    post<{ progression: PetProgression; memories: PetMemory[]; selectedGesture: PetGesture }>(
      `/companions/${encodeURIComponent(companionKey)}/gesture`, { gesture },
    ),
  conciergeChat: (
    message: string,
    area: AreaKey,
    context: { conversationId?: string | null; location?: TravelLocation | null } = {},
  ) =>
    post<ConciergeChatData>(
      '/concierge/chat',
      { message, area, conversationId: context.conversationId ?? null, location: context.location ?? null },
    ),
  conciergeHistory: (area: AreaKey) =>
    get<{ conversationId: string | null; messages: { role: 'user' | 'assistant'; content: string; createdAt: string }[] }>(
      `/concierge/history?area=${encodeURIComponent(area)}`,
    ),
  clearConciergeHistory: (area: AreaKey) =>
    del<{ cleared: true; deletedConversations: number }>(`/concierge/history?area=${encodeURIComponent(area)}`),
  /** Which provinces this traveller has been to. The arithmetic is in core. */
  /**
   * Where they have been, and the evidence behind each province's companion.
   *
   * Only provinces with evidence come back — the other seventy-five sealed
   * eggs are assembled locally by `provinceCompanions`, which already has the
   * country and the species list.
   */
  passport: () =>
    get<{ visited: string[]; selfReported: string[]; evidence: ProvinceEvidence[] }>('/passport'),

  // -- account ------------------------------------------------------------
  /** First run only. The key comes back once and goes straight to the keychain. */
  register: (body: { label?: string; locale?: string }) =>
    post<{ userId: string; deviceKey: string }>('/devices', body),

  /** Real database user registration. */
  registerAccount: (body: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    accountType?: 'traveller' | 'operator';
    businessName?: string;
    businessType?: OperatorBusinessType;
    locale?: string;
  }) =>
    post<{
      userId: string;
      deviceKey: string;
      name: string;
      email: string;
      phone: string;
      accountType: 'traveller' | 'operator';
      businessName: string | null;
      businessType: OperatorBusinessType | null;
    }>('/auth/register', body),

  /** Real database user login with email/phone and password. */
  loginAccount: (body: {
    identifier: string;
    password: string;
    label?: string;
    accountType?: 'traveller' | 'operator';
  }) =>
    post<{
      userId: string;
      deviceKey: string;
      name: string;
      email: string;
      phone: string;
      accountType: 'traveller' | 'operator';
      businessName: string | null;
      businessType: OperatorBusinessType | null;
    }>('/auth/login', body),

  account: () =>
    get<{
      userId: string;
      accountType: 'traveller' | 'operator';
      businessName: string | null;
      businessType: OperatorBusinessType | null;
      fullName: string | null;
      /** What other people see. Null until somebody chooses one, whichever way they signed in. */
      displayName: string | null;
      email: string | null;
      phone: string | null;
      username: string;
      bio: string | null;
      profilePhotoUrl: string | null;
      devices: { label: string | null; createdAt: string; lastSeenAt: string | null; current: boolean }[];
    }>(
      '/account',
    ),

  /** For every account, where `updateAccountProfile` is only for those with an email and a phone number. */
  setDisplayName: (name: string) => put<{ displayName: string }>('/account/name', { name }),

  updateAccountProfile: (body: { fullName: string; businessName?: string; email: string; phone: string; bio?: string; profilePhotoUrl?: string | null }) =>
    put<{
      userId: string; accountType: 'traveller' | 'operator'; businessName: string | null;
      fullName: string; email: string; phone: string;
      bio: string | null; profilePhotoUrl: string | null;
    }>('/account/profile', body),

  uploadProfilePhoto: async (uri: string, mimeType = 'image/jpeg') => {
    const form = new FormData();
    if (Platform.OS === 'web') {
      const blob = await fetch(uri).then((response) => response.blob());
      form.append('photo', blob, 'profile-photo.jpg');
    } else {
      form.append('photo', { uri, name: 'profile-photo.jpg', type: mimeType } as any);
    }
    return upload<{ profilePhotoUrl: string }>('/account/profile/photo', form);
  },

  /** A code to read aloud to another phone. Ten minutes, single use. */
  /**
   * Turn this sign-in into a console session, so an operator who is already
   * signed in is not asked for a second set of credentials. The useful part of
   * the reply is the cookie that comes with it; the body is for the message.
   */
  consoleSession: () =>
    post<{ hostId: string; hostName: string; expiresAt: string }>('/account/console-session', {}),

  linkCode: () => post<{ code: string; expiresInMs: number }>('/account/link-code', {}),

  /** Join this phone to the account that issued the code. */
  claimLink: (code: string, label?: string) =>
    post<{ userId: string; deviceKey: string }>('/account/claim', { code, label }),

  revokeDevice: (label: string) =>
    post<{ removed: number }>('/account/devices/revoke', { label }),

  // -- party --------------------------------------------------------------
  /** Who I am travelling with. `party: null` means solo, which is a real state. */
  party: () =>
    get<{
      party: { id: string; name: string; createdBy: string; createdAt: string } | null;
      summary: PartySummary;
      doesNot: Bilingual[];
    }>('/party'),

  createParty: (name: string) =>
    post<{ party: { id: string; name: string }; code: string }>('/party', { name }),

  rotatePartyCode: () => post<{ code: string }>('/party/code', {}),

  uploadPartyPhoto: async (uri: string, mimeType = 'image/jpeg') => {
    const form = new FormData();
    if (Platform.OS === 'web') {
      const blob = await fetch(uri).then((response) => response.blob());
      form.append('photo', blob, 'party-photo.jpg');
    } else {
      form.append('photo', { uri, name: 'party-photo.jpg', type: mimeType } as any);
    }
    return upload<{ photoUrl: string }>('/party/photo', form);
  },

  joinParty: (code: string) =>
    post<{ party: { id: string; name: string } }>('/party/join', { code }),

  leaveParty: () => post<{ left: boolean }>('/party/leave', {}),
  transferPartyOwnership: (memberId: string) =>
    post<{ party: { id: string; name: string; createdBy: string; createdAt: string } }>('/party/owner', { memberId }),
  disbandParty: () => post<{ disbanded: boolean }>('/party/disband', {}),

  partyLive: () => get<{ members: PartyLiveMember[]; meetingPoint: PartyMeetingPoint | null }>('/party/live'),
  setPartyLocationSharing: (enabled: boolean) => patch<{ enabled: boolean }>('/party/location-sharing', { enabled }),
  updatePartyLocation: (body: { latitude: number; longitude: number; accuracy?: number | null; heading?: number | null; speed?: number | null }) =>
    put<{ updated: boolean }>('/party/location', body),
  setPartyMeetingPoint: (body: { latitude: number; longitude: number; label?: string }) =>
    put<{ meetingPoint: PartyMeetingPoint }>('/party/meeting-point', body),
  partyMessages: (after?: string) => get<{ messages: PartyMessage[] }>(`/party/messages${after ? `?after=${encodeURIComponent(after)}` : ''}`),
  sendPartyMessage: (body: string) => post<{ message: PartyMessage }>('/party/messages', { kind: 'chat', body }),
  sendPartyPing: (pingKind: PartyPingKind, body: string, placeId?: string) =>
    post<{ message: PartyMessage }>('/party/messages', { kind: 'ping', pingKind, body, placeId }),
  partyItinerary: () => get<{ items: PartyItineraryItem[] }>('/party/itinerary'),
  addPartyItinerary: (placeId: string) => post<{ items: PartyItineraryItem[] }>('/party/itinerary', { placeId }),
  removePartyItinerary: (placeId: string) => del<{ items: PartyItineraryItem[] }>(`/party/itinerary/${encodeURIComponent(placeId)}`),
  finishPartyTrip: () => post<{ summary: PartyTripSummary }>('/party/finish', {}),
  partyTripSummary: (partyId: string) => get<{ summary: PartyTripSummary | null }>(`/party/summaries/${encodeURIComponent(partyId)}`),
  currentPartyQuest: () => get<{ partyQuest: PartyQuestInstance | null }>('/party/quests/current'),
  partyQuestHistory: () => get<{ partyQuests: PartyQuestInstance[] }>('/party/quests/history'),
  partyQuest: (id: string) => get<{ partyQuest: PartyQuestInstance }>(`/party/quests/${encodeURIComponent(id)}`),
  partyQuestProgress: (id: string) =>
    get<{ progress: PartyQuestProgressSummary }>(`/party/quests/${encodeURIComponent(id)}/progress`),
  selectPartyQuest: (questId: string, questType: PartyQuestType, questMode: PartyQuestMode) =>
    post<{ partyQuest: PartyQuestInstance }>('/party/quests/select', { questId, questType, questMode }),
  startPartyQuest: (id: string) =>
    post<{ partyQuest: PartyQuestInstance }>(`/party/quests/${encodeURIComponent(id)}/start`, {}),
  cancelPartyQuest: (id: string) =>
    post<{ partyQuest: PartyQuestInstance }>(`/party/quests/${encodeURIComponent(id)}/cancel`, {}),
  assignPartyQuestMember: (id: string, memberId: string, assignment: string) =>
    put<{ partyQuest: PartyQuestInstance }>(`/party/quests/${encodeURIComponent(id)}/assignments/${encodeURIComponent(memberId)}`, { assignment }),
  completePartyQuest: (id: string) =>
    post<{ partyQuest: PartyQuestInstance }>(`/party/quests/${encodeURIComponent(id)}/complete`, {}),
  currentSeason: () => get<{ season: SeasonOverview | null }>('/seasons/current'),
  seasonHistory: () => get<{ seasons: SeasonOverview[] }>('/seasons/history'),
  season: (id: string) => get<{ season: SeasonOverview }>(`/seasons/${encodeURIComponent(id)}`),
  exchangeSeasonItem: (itemId: string, clientRequestId: string) =>
    post<{ season: SeasonOverview }>(`/seasons/items/${encodeURIComponent(itemId)}/exchange`, { clientRequestId }),

  // -- invitations ---------------------------------------------------------
  //
  // Every call here is keyed on a PLACE. There is no method that sends a
  // position, and there is no route to send one to — the server has none.
  // A screen that wants what is near the traveller asks `places()` with the
  // map it is already showing, then asks `invitePins` about those ids.

  /** How many parties are asking at each place, plus the crowd line. */
  invitePins: (placeIds: readonly string[]) =>
    get<{
      pins: {
        placeId: string; invitesOpen: number; checkinsLastHour: number; line: Bilingual;
      }[];
    }>(`/invites/pins?places=${placeIds.map(encodeURIComponent).join(',')}`),

  /** The open invitations at one place, as a stranger may see them. */
  invitesAt: (placeId: string) =>
    get<{ invitations: InviteListing[]; doesNot: Bilingual[] }>(
      `/invites?place=${encodeURIComponent(placeId)}`,
    ),

  /** My party's invitation, and what became of my own requests. */
  myInvites: () =>
    get<{
      invitation: PartyInvite | null;
      requests: { inviteId: string; placeId: string; from: string; until: string; outcome: RequestOutcome; askedAt: string }[];
      doesNot: Bilingual[];
    }>('/invites/mine'),

  /** What my party has to answer. A name and a verified count, nothing else. */
  inviteRequests: () =>
    get<{
      waiting: { inviteId: string; userId: string; displayName: string; missionsVerified: number; askedAt: string }[];
    }>('/invites/requests'),

  postInvite: (body: { placeId: string; from: string; until: string; spaces: number; note?: string }) =>
    post<{ invitation: PartyInvite; doesNot: Bilingual[] }>('/invites', body),

  closeInvite: (id: string) => post<{ closed: boolean }>(`/invites/${id}/close`, {}),
  askToJoin: (id: string) => post<{ asked: boolean }>(`/invites/${id}/request`, {}),
  withdrawAsk: (id: string) => post<{ withdrawn: boolean }>(`/invites/${id}/withdraw`, {}),

  decideRequest: (id: string, userId: string, accept: boolean) =>
    post<{ outcome: RequestOutcome }>(`/invites/${id}/decide`, { userId, accept }),

  /**
   * Who is doing the work. Hosts ranked by approvals, plus the caller's own
   * record — never other travellers' names, which is a PDPA question nobody
   * has been asked. `participants` is a count and needs no consent.
   */
  standing: () =>
    get<{
      hosts: HostStanding[];
      you: TravellerStanding | null;
      participants: number;
      /** The caller's own place among the participants, from 1. Null with no verified work. */
      position: number | null;
      rankedBy: Bilingual;
    }>('/standing'),
  place: (id: string) => get<ScoredPlace>(`/places/${id}`),
  /** The air over a place by island day, as the server recorded it. */
  placeHistory: (id: string) => get<AirHistory>(`/places/${id}/history`),
  /** The stalls at a place that take orders ahead, live from สั่งก่อน (docs/65). */
  stalls: (id: string) => get<PlaceStalls>(`/places/${id}/stalls`),
  /**
   * How long the queue at a food court is, as the people there reported it.
   * Not a wait in minutes - that is each stall's own, above.
   */
  queue: (id: string) => get<{ queue: QueueReading }>(`/places/${id}/queue`),
  reportQueue: (id: string, level: QueueLevel) =>
    post<{ recorded: boolean; because: string | null; queue: QueueReading }>(`/places/${id}/queue`, { level }),
  /** How many courts are free at a place you book before you go, live from its booking system. */
  courts: (id: string) => get<PlaceCourts>(`/places/${id}/courts`),
  /** The sea and sky above an area, live from Open-Meteo. */
  weather: (area: string) => get<AreaWeather>(`/areas/${area}/weather`),
  /** Live current context and field checkpoints; never treated as verified Quest evidence. */
  coastalIntelligence: () => get<CoastalIntelligence>('/areas/koh-sichang/coastal-intelligence'),

  // -- quests -------------------------------------------------------------
  quests: (filter?: 'today' | 'weekend') =>
    get<{ quests: Quest[]; progress: Record<string, QuestProgress> }>(
      filter ? `/quests?filter=${filter}` : '/quests',
    ),
  quest: (id: string) =>
    get<{ quest: Quest; progress: QuestProgress | null; voucher?: Voucher | null }>(`/quests/${id}`),
  joinQuest: (id: string) => post<QuestProgress>(`/quests/${id}/join`),
  /** A self-declared faculty and year: said, changed, taken back. */
  student: () => get<{ student: StudentProfile | null }>('/campus/student'),
  saveStudent: (body: StudentProfile & { consentVersion: string }) =>
    put<{ student: StudentProfile }>('/campus/student', body),
  forgetStudent: () => call<{ removed: boolean }>('/campus/student', { method: 'DELETE' }, undefined, true),
  /** Give a place up. Only before arriving. */
  leaveQuest: (id: string) => post<{ left: boolean }>(`/quests/${id}/leave`),
  /** `pos` is null only while the fence is open; see state/server-config.ts `locationOff`. */
  arriveAtQuest: (id: string, pos: Fix | null) =>
    post<QuestProgress>(`/quests/${id}/arrive`, pos ?? {}),
  /**
   * The photographs go as files, never as the addresses this phone knows them
   * by: the reviewer has to be able to look at them.
   */
  submitProof: async (
    id: string,
    payload: {
      photos: { uri: string; lat: number | null; lng: number | null; takenAt: string | null }[];
      weightKg: number | null;
      /** Where the volunteer is at submission - the second in-fence sample. Null while the fence is open. */
      position: Fix | null;
    },
  ): Promise<Result<{ progress: QuestProgress; proofId: string; partyPresent?: { userId: string; displayName: string }[] }>> => {
    const form = new FormData();
    try {
      for (const [index, photo] of payload.photos.entries()) await appendPhoto(form, photo, `quest-proof-${index + 1}.jpg`);
    } catch (err) {
      return photoUnreadable(err);
    }
    form.append('meta', JSON.stringify(payload.photos.map(({ lat, lng, takenAt }) => ({ lat, lng, takenAt }))));
    if (payload.weightKg !== null) form.append('weightKg', String(payload.weightKg));
    if (payload.position) form.append('position', JSON.stringify(payload.position));
    return upload(`/quests/${id}/proof`, form, PROOF_UPLOAD_MS);
  },

  // -- check-in -----------------------------------------------------------
  /**
   * Check in at a place. The server does the geofence check, not us: a client
   * that decides whether it is close enough is a client that can lie.
   */
  checkIn: (placeId: string, fix: Fix | null) =>
    post<CheckinResult>(`/places/${placeId}/checkin`, fix ?? {}),
  checkinsToday: () => get<string[]>('/checkins/today'),
  /** What the server says about itself. Public, and fetched before sign-in. */
  // `autoApprove` is the deprecated alias of `storiesAutoApprove`; a server
  // older than the rename sends only the alias, so both are optional here and
  // `server-config.ts` prefers the new one.
  config: () => get<{
    fenceOff: boolean;
    storiesAutoApprove?: boolean;
    autoApprove?: boolean;
    aiAssist?: boolean;
    /** Who reads the debris-report queue. Absent from an older server: read as nobody. */
    debrisReader?: string | null;
  }>('/config'),

  // -- debris reports (packages/core/src/debris-report.ts) -----------------
  /**
   * One photograph and three answers. The photo goes as the picker's own File
   * on the web, as a URI on a phone; the position is the phone's, never typed.
   */
  submitDebrisReport: async (r: {
    photo: { uri: string; file?: Blob | null; mimeType?: string | null };
    position: Fix;
    takenAt: string;
    kinds: DebrisKind[];
    amount: DebrisAmount;
    access: DebrisAccess;
  }) => {
    const form = new FormData();
    if (r.photo.file) form.append('photo', r.photo.file, 'debris.jpg');
    else if (Platform.OS === 'web') form.append('photo', await fetch(r.photo.uri).then((res) => res.blob()), 'debris.jpg');
    else form.append('photo', { uri: r.photo.uri, name: 'debris.jpg', type: r.photo.mimeType ?? 'image/jpeg' } as unknown as Blob);
    form.append('position', JSON.stringify(r.position));
    form.append('takenAt', r.takenAt);
    form.append('kinds', JSON.stringify(r.kinds));
    form.append('amount', r.amount);
    form.append('access', r.access);
    return upload<DebrisReportView>('/debris-reports', form);
  },
  debrisReports: () => get<{ reports: DebrisReportView[] }>('/debris-reports'),
  /** The area's board: approved stories and visible reviews, newest first. */
  board: (areaKey: string) => get<{ open: boolean; entries: BoardEntry[] }>(`/areas/${areaKey}/board`),
  /** The problems standing in an area, derived from real readings. */
  monsters: (areaKey: string) => get<{ monsters: StandingMonster[] }>(`/areas/${areaKey}/monsters`),

  // -- the bus -------------------------------------------------------------
  /**
   * What runs to this area, with what riders have said about it today.
   *
   * `campus` is the university's own service and is EMPTY until a university
   * publishes one - which is a fact the screen states, not a gap it hides.
   */
  transit: (areaKey: string) =>
    get<{ routes: (TransitRoute & { headway: Headway })[]; campus: TransitRoute[] }>(`/areas/${areaKey}/transit`),
  /**
   * A rider saw one. Comes back with the new headway, so the strip can settle
   * without a second request - and comes back `recorded: false` for a second
   * press, which is not an error and must not be shown as one.
   */
  seenBus: (routeId: string, stopId: string) =>
    post<{ recorded: boolean; because: string | null; headway: Headway }>(`/transit/${routeId}/seen`, { stopId }),

  /*
    THE BOAT (CHV-30). The same shape as `transit` above and for the same
    reason: both answer with what somebody checkable said, and neither
    invents a timetable. Today every area answers an empty list of crossings,
    because nobody has stood at the Si Racha pier and written the sailings
    down yet - the screen says that rather than dressing it up.

    `says` comes back from the server on every answer, refusals included, and
    the screen RENDERS IT rather than writing its own sentence. That is not
    laziness: those sentences are where "pay at the pier, this app takes no
    money" lives, and a client that rewrote them could promise a paid ticket
    the whole stack cannot sell.
  */
  boats: (areaKey: string) =>
    get<{ crossings: CrossingToday[]; piers: BoatPier[] }>(`/areas/${areaKey}/boats`),
  /**
   * What sails on ONE named day. The search screen's question.
   *
   * `boats` above answers "what is the next boat"; this answers "what sails
   * on the 15th". A bad or past date comes back as a REFUSAL with a reason,
   * never an empty day, so the screen can tell a typo from a quiet Tuesday.
   */
  boatsOnDay: (areaKey: string, date: string) =>
    get<{ date: string; crossings: CrossingOnDay[]; piers: BoatPier[] }>(
      `/areas/${areaKey}/boats/day?date=${encodeURIComponent(date)}`,
    ),
  /** This traveller's own held seats, newest first. */
  boatHolds: () => get<{ holds: SeatHold[] }>('/boats/holds'),
  holdSeats: (
    crossingId: string, departDate: string, departTime: string, seats: number, pay?: BoatPay, seatIds?: string[],
  ) =>
    post<{ hold: SeatHold | null; because: string | null; says: Bilingual }>(
      `/boats/${encodeURIComponent(crossingId)}/holds`, { departDate, departTime, seats, pay, seatIds },
    ),

  /*
    The boat desk: a boat owner registers their boat, and their seller
    confirms who paid. No call takes a boat id - the signed-in account is the
    boat (apps/api/src/boat-desk-service.ts).
  */
  boatDesk: () => get<{ boat: RegisteredBoat | null; piers: BoatPier[]; suggestedName: string }>('/boat-desk'),
  saveBoat: (form: BoatForm) => put<{ boat: RegisteredBoat }>('/boat-desk/boat', form),
  boatBookings: (date?: string) =>
    get<{ date: string; bookings: BoatDeskBooking[] }>(
      date ? `/boat-desk/bookings?date=${encodeURIComponent(date)}` : '/boat-desk/bookings',
    ),
  confirmBoatBooking: (holdId: string, method?: BoatPay) =>
    post<{ booking: BoatDeskBooking; alreadyConfirmed: boolean }>(
      `/boat-desk/bookings/${encodeURIComponent(holdId)}/confirm`, { method },
    ),
  confirmBoatTicket: (ticket: string, method?: BoatPay) =>
    post<{ booking: BoatDeskBooking; alreadyConfirmed: boolean }>('/boat-desk/tickets', { ticket, method }),

  /*
    Asking for the whole boat. The traveller's calls name the boat; the
    owner's never do - the server resolves their own boat, so nobody answers
    another boat's post.
  */
  askForBoat: (boatId: string, ask: {
    direction: CharterDirection; departDate: string; departTime: string; people: number;
    /** The price on the screen. The server refuses if it has changed since. */
    expectedThb: number;
    note?: string;
  }) => post<CharterRequest>(`/boats/${encodeURIComponent(boatId)}/charter`, ask),
  myCharterAsks: () => get<{ requests: CharterRequest[] }>('/boats/charter'),
  withdrawCharterAsk: (id: string) => del<CharterRequest>(`/boats/charter/${encodeURIComponent(id)}`),
  charterInbox: () => get<{ requests: CharterRequest[] }>('/boat-desk/charter'),
  decideCharterAsk: (id: string, accept: boolean, because?: string) =>
    post<CharterRequest>(`/boat-desk/charter/${encodeURIComponent(id)}`, { accept, because }),
  /** Call off a hire this boat already said yes to. */
  cancelHire: (id: string, because: string) =>
    post<CharterRequest>(`/boat-desk/charter/${encodeURIComponent(id)}/cancel`, { because }),

  /*
    Talking to a boat (apps/api/src/boat-chat-service.ts). The traveller's
    calls name the boat; the desk's name the traveller and always mean the
    caller's own boat. Only the traveller opens a thread.
  */
  boatChats: () => get<{ chats: TravellerBoatChat[] }>('/boats/chats'),
  boatThread: (boatId: string) =>
    get<{ boat: BoatChatBoat; messages: BoatChatMessage[] }>(`/boats/${encodeURIComponent(boatId)}/chat`),
  sendBoatMessage: (boatId: string, body: string) =>
    post<{ message: BoatChatMessage }>(`/boats/${encodeURIComponent(boatId)}/chat`, { body }),
  deskChats: () => get<{ chats: BoatDeskChat[] }>('/boat-desk/chats'),
  deskThread: (travellerId: string) =>
    get<{ travellerId: string; guestName: string; messages: BoatChatMessage[]; bookings: BoatDeskBooking[] }>(
      `/boat-desk/chats/${encodeURIComponent(travellerId)}`,
    ),
  replyAsBoat: (travellerId: string, body: string) =>
    post<{ message: BoatChatMessage }>(`/boat-desk/chats/${encodeURIComponent(travellerId)}`, { body }),
  cancelHold: (holdId: string) =>
    del<{ cancelled: boolean; because: string | null }>(`/boats/holds/${encodeURIComponent(holdId)}`),

  /*
    A crossing tied to a question about a bed. CHV-31.

    NOTHING HERE CANCELS A HALF, and there is no method that does: the two
    doors are `cancelHold` just above and `withdrawInquiry` below, both
    unchanged. `untieTrip` stops the two being read together and touches
    neither, which is why its `says` is rendered rather than summarised -
    a client that shortened it to "trip cancelled" would be telling somebody
    their seat was given back when it was not.
  */
  tripPackages: () => get<{ packages: TripBundleView[] }>('/trip-packages'),
  tieTrip: (holdId: string, inquiryId: string) =>
    post<{
      tied: TripBundleView | null;
      because: string | null;
      problems: string[];
      says: Bilingual;
    }>('/trip-packages', { holdId, inquiryId }),
  /** Ask for the seats and about the bed at once: the server writes both or neither. */
  askTrip: (trip: {
    boat: { holdId: string } | { crossingId: string; departDate: string; departTime: string; seats: number; pay?: BoatPay };
    stay: { listingId: string; forDate: string; partySize: number; message: string };
  }) => post<{ tied: TripBundleView; says: Bilingual }>('/trip-packages/ask', trip),
  untieTrip: (bundleId: string) =>
    post<{ untied: boolean; because: string | null; says: Bilingual }>(
      `/trip-packages/${encodeURIComponent(bundleId)}/untie`,
    ),

  // -- self-issued visits: recorded, not scored ---------------------------
  /** Stamp a place on the traveller's word. Pays nothing, unlocks nothing. */
  recordVisit: (placeId: string) => post<SelfVisitResult>(`/places/${placeId}/visits`, {}),
  selfVisits: () => get<SelfVisitSummary>('/visits/self'),
  /** Where they have been - check-ins and stamps - for the map to lift its mist from. */
  explored: () => get<Explored>('/explored'),
  /** Medals, for going to places. The server does the counting. */
  medals: () => get<MedalsView>('/medals'),

  // -- stories (docs/44) ---------------------------------------------------
  /** Check-in stories attached to this place, newest first. */
  stories: (placeId: string) => get<{ open: boolean; stories: Story[] }>(`/places/${placeId}/stories`),
  /** Every approved story in an area: the rings on the map. */
  areaStories: (area: AreaKey) =>
    get<{ open: boolean; stories: (Story & { placeName: Bilingual })[] }>(`/areas/${area}/stories`),
  /**
   * Post one. A check-in story is social content about a place, not evidence
   * of presence, so it deliberately carries no position. On the web the
   * picker hands over the File itself; on a phone FormData reads its path.
   */
  tellStory: (placeId: string, args: { media: PickedMedia; caption: string }) => {
    const form = new FormData();
    if (args.media.file) form.append('file', args.media.file, args.media.name);
    else form.append('file', { uri: args.media.uri, name: args.media.name, type: args.media.type } as unknown as Blob);
    form.append('caption', args.caption);
    return upload<Story>(`/places/${placeId}/stories`, form);
  },

  // -- the evidence layer -------------------------------------------------
  /**
   * Statements a host filed that include this traveller's verified work. See
   * docs/31: the hotel's record, visible to the guest whose work it counts.
   */
  myStatements: () => get<{ statements: FiledStatement[] }>('/me/statements'),

  // -- reviews ------------------------------------------------------------
  /**
   * Reviews for a place, plus this reader's own if they have written one.
   *
   * Every row in `reviews` is from someone the server confirmed was there -
   * not because it filters, but because an unverified one cannot be written.
   */
  reviews: (placeId: string) =>
    get<{
      reviews: PlaceReview[];
      /**
       * The reader's OWN review, shown even when it has been taken down -
       * with why, and whether an appeal is in flight. A review that silently
       * vanishes from your own screen is the worst version of this.
       */
      mine: MyReviewState | null;
      canReview: boolean;
      /** Review ids this reader has already reported. */
      reported: string[];
    }>(`/places/${placeId}/reviews`),
  writeReview: (placeId: string, review: { rating: number; body: string | null }) =>
    post<{ review: PlaceReview; created: boolean; pointsAwarded: number }>(
      `/places/${placeId}/reviews`,
      review,
    ),
  withdrawReview: (placeId: string) =>
    del<{ removed: boolean }>(`/places/${placeId}/reviews`),
  /**
   * Report a review. Sends it to a moderator; removes nothing.
   *
   * No count anywhere trips a switch, so a coordinated pile-on cannot be
   * used to bury something.
   */
  reportReview: (reviewId: string, report: { reason: string; note: string | null }) =>
    post<{ id: string }>(`/reviews/${reviewId}/report`, report),
  /** Answer a take-down. The other direction of the accountability. */
  appealReview: (reviewId: string, message: string) =>
    post<{ id: string }>(`/reviews/${reviewId}/appeal`, { message }),

  // -- wallet + marketplace -----------------------------------------------
  wallet: () => get<Wallet>('/wallet'),
  offers: () => get<Offer[]>('/offers'),
  redeem: (offerId: string) =>
    post<{ voucher: Voucher; balances: Balances }>(`/offers/${offerId}/redeem`),
  vouchers: () => get<Voucher[]>('/vouchers'),

  // -- listings and inquiries (docs/61) - a question, never a booking ------
  listings: () => get<ListingCard[]>('/listings'),
  accommodation: (listingId: string, stay?: { checkIn: string; checkOut: string }) => {
    const query = stay
      ? `?checkIn=${encodeURIComponent(stay.checkIn)}&checkOut=${encodeURIComponent(stay.checkOut)}`
      : '';
    return get<AccommodationPublicDetail>(`/listings/${encodeURIComponent(listingId)}/accommodation${query}`);
  },
  shopAccommodation: (shopId: string, stay?: { checkIn: string; checkOut: string }) => {
    const query = stay
      ? `?checkIn=${encodeURIComponent(stay.checkIn)}&checkOut=${encodeURIComponent(stay.checkOut)}`
      : '';
    return get<AccommodationPublicDetail>(`/shops/${encodeURIComponent(shopId)}/accommodation${query}`);
  },
  /**
   * Ask an operator. The form checks the same `inquiryProblems` the server
   * does before calling this, so a refusal here is the network, or the server
   * disagreeing - a phone whose clock is a day off - and never a field the
   * traveller could have been told about while typing.
   */
  inquire: (listingId: string, body: { forDate: string; partySize: number; message: string }) =>
    post<InquiryView>(`/listings/${listingId}/inquiries`, body),
  myInquiries: () => get<TravellerInquiry[]>('/inquiries'),
  withdrawInquiry: (id: string) => post<InquiryView>(`/inquiries/${id}/withdraw`),
  /**
   * The stay happened. THE ONE CALL A FEE HANGS ON.
   *
   * ChivarGo holds none of the money, so without the traveller's own answer an
   * operator could say nobody came and decide their own bill. Set once and
   * never taken back - which is why the screen says so before the tap rather
   * than after.
   *
   * Both of these are idempotent on the server: calling again answers with
   * the booking as it stands. A phone that retried on one bar of signal has
   * not done anything wrong.
   */
  confirmStay: (id: string) => post<InquiryView>(`/inquiries/${id}/booking/confirm`),
  /** It did not happen. Refused once already confirmed, by the server and by the table. */
  cancelBooking: (id: string) => post<InquiryView>(`/inquiries/${id}/booking/cancel`),

  // -- booking a room ------------------------------------------------------
  /*
    Quote, hold, pay, confirm. The price is never sent up: the server prices
    the stay from its own rates every time, so the only thing a client can
    get wrong is which room and which nights.
  */
  quoteStay: (body: StayRequest) => post<StayQuote>('/accommodation/quote', body),
  /** Claim the rooms for fifteen minutes while the traveller pays. */
  holdStay: (body: StayRequest & { guestName: string; guestPhone?: string; guestEmail?: string }) =>
    post<StayHold>('/accommodation/holds', body),
  /** Holds still running, so a half-finished booking can be picked back up. */
  openHolds: () => get<StayHold[]>('/accommodation/holds'),
  startStayPayment: (holdId: string, method: PaymentMethod) =>
    post<StayPayment>(`/accommodation/holds/${encodeURIComponent(holdId)}/payment`, { method }),
  /*
    DEMO SETTLEMENT. A real rail settles on the provider's webhook, not on a
    tap in the app; this call exists because no money is involved. The
    'failed' outcome is here so the decline path can be walked on purpose.
  */
  settleStayPayment: (paymentId: string, outcome: 'paid' | 'failed' = 'paid') =>
    post<StayBooking>(`/accommodation/payments/${encodeURIComponent(paymentId)}/settle`, { outcome }),
  myStays: () => get<StayBooking[]>('/accommodation/bookings'),
  cancelStay: (reservationId: string, reason = '') =>
    post<StayBooking>(`/accommodation/bookings/${encodeURIComponent(reservationId)}/cancel`, { reason }),

  // -- impact -------------------------------------------------------------
  myImpact: () => get<ImpactStat[]>('/impact/me'),
  treeImpact: () => get<TreeImpactView>('/impact/trees'),
  communityImpact: () =>
    get<{ year: number; metrics: { key: string; label: { en: string; th: string }; actual: number; target: number; unit: string }[] }>(
      '/impact/community',
    ),

  // -- notifications ------------------------------------------------------
  registerDevice: (body: { token: string; locale: Lang; platform: string }) =>
    post<{ registered: boolean }>('/notifications/device', body),
  unregisterDevice: (token: string) =>
    call<{ disabled: boolean }>('/notifications/device', {
      method: 'DELETE',
      body: JSON.stringify({ token }),
    }),
  notifications: () =>
    get<{ items: InboxItem[]; unread: number }>('/notifications'),
  markNotificationRead: (id: string) =>
    post<{ unread: number }>(`/notifications/${id}/read`),
  markAllNotificationsRead: () => post<{ unread: number }>('/notifications/read-all'),
  /**
   * Quiet hours, per person. Island time. `from`/`until` null means the
   * default (22:00–07:00). SOS ignores this and always will.
   */
  quietHours: () => get<QuietPreference>('/notifications/quiet'),
  setQuietHours: (pref: Partial<QuietPreference>) =>
    call<QuietPreference>('/notifications/quiet', { method: 'PUT', body: JSON.stringify(pref) }),

  // -- companions ---------------------------------------------------------
  /**
   * One creature per habitat, at the stage this traveller's evidence reached.
   *
   * Derived server-side from the ledger and never stored, so there is no
   * route that grants one and nothing to keep in sync.
   */
  companions: () =>
    get<{
      companions: Companion[];
      summary: { found: number; total: number; grown: number };
      speciesAsOf: string;
    }>('/companions'),

  /** Your own ChangChang: its stage and its shelf. Derived from the ledger, like the companions. */
  changChang: () => get<ChangChangRoom>('/changchang'),

  // -- the summoning (docs/68) --------------------------------------------
  /**
   * Charms on hand, the collection counts, the live epoch's commitment and
   * the whole published table.
   *
   * The rates come from the SERVER with the state rather than from the
   * client's copy of core: a screen that printed rates the server had moved
   * on from would be printing a false statement about a roll, which is the
   * one thing this mechanic cannot do.
   */
  summon: () => get<SummonState>('/summon'),

  /**
   * The whole box: every spirit, the unmet ones silhouetted with a rarity
   * and a court only, and the fashion, which is named from the start.
   */
  spirits: () => get<{ spirits: SpiritCard[]; fashion: FashionCard[] }>('/summon/collection'),

  /** Spend Trip Points: one pull, or the ten at its published price. */
  pull: (category: 'mascot' | 'fashion' = 'mascot', quantity: 1 | 10 = 1, idempotencyKey?: string) =>
    post<PullResult>('/summon', {
      category,
      quantity,
      idempotencyKey: idempotencyKey ?? newGachaIdempotencyKey(),
    }),

  /** Choose one outright for stardust - the door with no luck in it. */
  forge: (spirit: string) => post<SummonResult>('/summon/forge', { spirit }),

  /** The traveller's own receipts. */
  summonHistory: () => get<{ summons: SummonReceipt[] }>('/summon/history'),

  // -- price forecast -----------------------------------------------------
  /**
   * A price BAND for a date, and the months ahead.
   *
   * Never a quote: the response carries its own caveat and a confidence that
   * falls with the horizon. Render both.
   */
  prices: (category: PriceCategory, area: AreaKey, date?: string) =>
    post<{
      /** Null where the area has no sourced baseline. Render `unsourced`. */
      today: PriceForecast | null;
      outlook: MonthOutlook[];
      cheapest: MonthOutlook | null;
      /*
        WHY THERE IS NO BAND. Present only when `today` is null, and it carries
        the reason in the traveller's own language. `area` is required above
        because this call used to default to Samui's rates on an app that
        opens on Koh Sichang; a caller that must name the island cannot
        inherit somebody else's prices by forgetting to.
      */
      unsourced: { area: AreaKey; reason: Bilingual } | null;
    }>('/prices', { category, area, date }),

  // -- wellness engine ----------------------------------------------------
  /** How they say they feel. Appended, never overwritten - the sequence is the point. */
  recordMood: (mood: MoodKey, note?: string | null) =>
    post<MoodCheckin>('/wellness/mood', { mood, note: note ?? null }),
  moodHistory: () => get<MoodCheckin[]>('/wellness/mood'),
  /**
   * Chiva Balance. `total` is null with a `note` when the trip is too short
   * to say anything - render the note, never a zero.
   */
  balance: () => get<ChivaBalance>('/wellness/balance'),

  // -- trip planner -------------------------------------------------------
  /**
   * Plan a day.
   *
   * Server-side because it needs the stored profile, live air per place and
   * the quest geofences. `energy` overrides the profile's activity level for
   * this plan only - asking for a gentle day does not change who you are.
   */
  planTrip: (energy?: 'gentle' | 'moderate' | 'full', area?: AreaKey) =>
    post<TripPlan>('/trip/plan', { energy, area }),

  // -- safety -------------------------------------------------------------
  shield: () => get<ShieldService[]>('/shield'),
  /** Polled on launch and on screen change so a live alert survives anything. */
  activeSos: () => get<SosAlertRecord | null>('/sos'),
  fireSos: (pos?: { lat: number; lng: number }, note?: string) =>
    post<SosAlertRecord>('/sos', { ...(pos ?? {}), note }),
  /** Someone in trouble may be moving. Streamed while an alert runs. */
  updateSosPosition: (pos: { lat: number; lng: number }) =>
    post<SosAlertRecord>('/sos/position', pos),
  cancelSos: () => del<{ cancelled: boolean }>('/sos'),
  emergencyContacts: () => get<EmergencyContact[]>('/sos/contacts'),
  addEmergencyContact: (body: { name: string; phone?: string; relationship?: string }) =>
    post<EmergencyContact>('/sos/contacts', body),
  removeEmergencyContact: (id: string) => del<{ removed: boolean }>(`/sos/contacts/${id}`),
};

export type { LedgerEntry };

/** What the boat desk's form sends. Times are typed as "10:00, 14:00". */
export interface BoatForm {
  name: string;
  fromPierId: string;
  toPierId: string;
  timesOut: string;
  timesBack: string;
  seats: number | string;
  fareThb: number | string;
  promptPay: string;
  contact: string;
  kind: BoatKind;
  /* Both empty-able: blank is "I have not said", which the server keeps as null. */
  minutesEach: number | string;
  wholeBoatThb: number | string;
}

/** The boat at the other end of a traveller's thread. `open`: it takes new messages. */
export interface BoatChatBoat {
  id: string;
  name: string;
  contact: string | null;
  open: boolean;
}
