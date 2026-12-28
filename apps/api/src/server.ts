/**
 * ChivarGo API.
 *
 * Implements the backend surface the design implies (handoff section 6), with
 * the two rules the prototype could not enforce:
 *   - points, quest stages and the ledger are server-owned;
 *   - a live SOS persists across navigation and app restarts.
 */

import { randomUUID } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { inThree } from './chinese.ts';
import {
  PartyOwnershipError, PartyRefused, activePartyFor, createParty, disbandParty, joinParty, leaveParty,
  membersOf, rotatePartyCode, transferPartyOwnership,
} from './party-service.ts';
import {
  PartyQuestError, assignPartyQuestMember, cancelPartyQuest, completePartyQuest,
  currentPartyQuest, getPartyQuest, partyQuestHistory, partyQuestProgress,
  selectPartyQuest, startPartyQuest,
} from './party-quest-service.ts';
import {
  PartyLiveError, addItineraryPlace, addPartyMessage, finishPartyTrip, itinerary, liveMembers,
  meetingPoint, partyMessages, readPartyPhoto, removeItineraryPlace, setLocationSharing,
  setMeetingPoint, setPartyPhoto, tripSummary, updatePartyLocation,
} from './party-live-service.ts';
import {
  InviteRefused, closeInvite, decideRequest, listingsAt, openInviteCounts,
  openInviteFor, pendingFor, postInvite, requestJoin, requestsBy, withdrawRequest,
} from './party-invite-service.ts';
import { INVITE_DOES_NOT, POST_REFUSAL, REQUEST_REFUSAL, pinLine } from '@chivago/core';
import {
  LINK_CODE_TTL_MS, LinkCodeRefused, claimLinkCode, devicesFor, issueLinkCode,
  // Aliased: `registerDevice` is already the push-token function next door,
  // and two different registrations under one name is how the wrong one gets
  // called at three in the morning.
  logOutDevice, registerDevice as registerAccountDevice, resolveDevice, revokeDevice,
} from './account-service.ts';
import { deleteAccount } from './account-deletion.ts';
import { OWNER_HOLDS_THIS_PAGE, claimPage, firstNumber, shortText } from './claim-page.ts';
import { ListingRefused, askToClaim, claimListing, requestRemoval } from './listing-claim-service.ts';
import { loginUser, registerUser, UserAuthError } from './user-account-service.ts';
import {
  LINE_OAUTH_COOKIE, OAUTH_TTL_MS, authorizeUrl, lineConfig, lineSubFor, packRound, sameToken,
  startRound, unpackRound,
} from './line-auth.ts';
import { resolveLineSignIn } from './line-identity.ts';
import { GOOGLE_OAUTH_COOKIE, googleAuthorizeUrl, googleConfig, googleSubFor } from './google-auth.ts';
import { resolveGoogleSignIn } from './google-identity.ts';
import { instagramRoutes } from './instagram-routes.ts';
import { musicRoutes } from './music-routes.ts';
import { nextFrom } from './next-path.ts';
import {
  ShopError, deleteReview as deleteShopReview, deleteShop, getShop, listReviews as listShopReviews,
  listShops, ownReview, ownedShop, recordShopEvent, recordShopTap, replyReview, reportShopReview,
  saveReview as saveShopReview, saveShop, shopStats,
} from './local-business-service.ts';
import {
  linkLocalPick, localPickReport, localPickTap, localPickTapsForShop, recordLocalPickTap,
} from './local-pick-service.ts';
import {
  listShopRewards, previewShopVoucher, redeemShopVoucher, saveShopReward,
} from './shop-reward-service.ts';
import { questCouponsFor, shopQuestCoupons } from './quest-coupon-service.ts';
import { questVoucherOf, vouchersOf } from './reward-voucher-service.ts';
import { mediaBytes, storeMedia, type MediaTable } from './media-store.ts';
import { blobStore } from './blob-store.ts';
import { sendMedia } from './send-media.ts';
import { logger } from 'hono/logger';

import { row, rows, transact, type DB } from './db.ts';
import {
  finishImportRun, importBatch, importBlockers, provisionedUserCount, recordBatch,
  type ImportBatch,
} from './import-service.ts';
import { exportManifest, exportOnePage } from './export-service.ts';

/**
 * Ceilings on one import batch.
 *
 * Bytes because an isolate gets 128 MB and it hosts the whole app; rows
 * because a batch is one synchronous loop the object cannot serve anything
 * else during. Both are deliberately well under what the platform allows, so
 * a too-large batch is a 413 the operator can act on rather than an isolate
 * that died.
 */
const MAX_IMPORT_BYTES = 16 * 1024 * 1024;
const MAX_IMPORT_ROWS = 5_000;

/**
 * How many BYTES a string will be on the wire.
 *
 * `String#length` counts UTF-16 code units, and this database is half Thai -
 * where one unit is three bytes. A ceiling checked against the wrong unit is
 * a ceiling that passes a page three times too big.
 */
const utf8Length = (s: string): number => new TextEncoder().encode(s).byteLength;
import { constantTimeEqual } from './scrypt.ts';
import { addHost, isHostType } from './add-host.ts';
import { createInvite, HostInviteRefused } from './host-invite-service.ts';
import { publicBase } from './sos-service.ts';
import { isOnEarth, whereIs } from './sos-where.ts';
import { BodyTooLarge, boundedForm, boundedJson, fail, handleError, num, ok, userId, type AppEnv } from './http.ts';
import { debrisReader, fenceOff, publicConfig } from './fence.ts';
import { boardFeed, type BoardEntry } from '@chivago/core';
import { monstersInArea } from './monster-service.ts';
import { reportSighting, routesForArea } from './transit-service.ts';
import {
  BOAT_DAYS_AHEAD, SEATS_PER_HOLD_MAX, cancelHold, crossingsForArea, crossingsOnDay,
  holdSeats, holdsFor, type HoldRefusal,
} from './boat-service.ts';
import {
  BoatDeskRefused, boatBookings, boatDesk, boatsWaiting, confirmBooking, decideBoat, saveBoat,
} from './boat-desk-service.ts';
import {
  CharterRefused, askForBoat, askedBy, cancelHire, charterInbox, decideAsk, withdrawAsk,
} from './boat-charter-service.ts';
import {
  BoatChatRefused, deskChats, deskThread, replyFromBoat, sendToBoat, travellerChats, travellerThread,
} from './boat-chat-service.ts';
import { askTrip, bundlesFor, tieTrip, untie, type BundleRefusal, type TripBoatAsk } from './trip-bundle-service.ts';
import { queueFor, reportQueue, takesQueueReports } from './canteen-service.ts';
import { clientAddress } from './client-address.ts';
import { forgetStudent, saveStudent, studentOf } from './student-service.ts';
import { canWriteActivities, hostQuestById, setHostCampus } from './host-quest-service.ts';
import { reviewsInArea } from './place-review-service.ts';
import {
  ForbiddenIncidentKind, IncidentAlreadyStored, InvalidIncident, receiveCameraIncident,
} from './camera-incident-service.ts';
import { MIN_SECRET_LENGTH, verifyIncidentSignature } from './incident-signature.ts';
import { deviceKeyFrom, marketSecretAccepted, marketSecretUsable } from './market-identity.ts';
import { getCourts } from './courts.ts';
import { getStalls } from './stalls.ts';
import { getWeather } from './weather.ts';
import { getCoastalIntelligence } from './coastal-intelligence.ts';
import {
  getCommunityImpact, getOffer, getPersonalImpact, getProfile,
  getQuest, getScoredPlace, getShield, listOffers, listQuests, listScoredPlaces,
} from './repo.ts';
import { ensureWallet, getWallet, grantOpeningBalance, spendOnVoucher } from './wallet-service.ts';
import {
  InvalidInquiry, StayAlreadyStarted, cancelBooking, confirmStay, listingCards, sendInquiry, travellerInquiries,
  withdrawInquiry,
} from './inquiry-service.ts';
import {
  AccommodationNotFound, InvalidAccommodation, publicAccommodationCatalogByShop, publicAccommodationDetail,
  readAccommodationPhoto,
} from './accommodation-service.ts';
import { StayDeskRefused, openStay, stayCalendar, stayDesk, stayHostFor } from './stay-desk-service.ts';
import {
  answerStayMessage, saveStayPolicies, stayBookings, stayMessages, stayRates, stayRooms, staySettings,
} from './stay-sections.ts';
import {
  stayAssignRoom, stayAutoAssign, stayBoard, stayCheckIn, stayCheckOut, stayConfirmBooking,
  stayDashboard, stayEditBooking, stayFolio, stayFrontDesk, stayGuests, stayHousekeeping, stayLedger,
  stayNoShow,
  stayRecordPayment, stayRefund, stayReport, stayRoomChoices, stayUnassignRoom, stayUndoCheckIn,
  stayWalkIn,
} from './stay-operations.ts';
import {
  stayAddPropertyPhoto, stayAddRatePlan, stayAddRoomPhoto, stayAddRoomType,
  stayEditRoomType, stayPhotos, stayProfile, stayPublish, stayRemovePhoto,
  type StayPhotosView,
  stayRemoveRatePlan, stayRemoveRoomType, staySaveFacilities, staySaveInfo,
  staySaveLocation, staySetRates,
} from './stay-setup.ts';
import {
  InvalidBooking, cancelTravellerBooking, holdStay, openHolds, quoteStay, settlePayment,
  startPayment, travellerBookings,
} from './accommodation-booking.ts';
import { stayBookingIsOpen } from './accommodation-booking-policy.ts';
import { readListingPhoto } from './listing-details.ts';
import { checkedInToday, checkIn } from './checkin-service.ts';
import { exploredFor, recordSelfVisit, selfReportedProvincesFor, selfVisitsFor } from './visit-service.ts';
import { airHistoryFor, checkinsLastHour } from './crowd-service.ts';
import { readStatement, statementsIncluding } from './statement-service.ts';
import { countersignaturesFor } from './countersign-service.ts';
import {
  STORY_FORM_MAX_BYTES, StoryTooLarge, locateStoryMedia, storiesAt, storiesInArea, storiesOpen,
  storyEtag, submitStory,
} from './story-service.ts';
import { AREAS, DEFAULT_AREA, areaByKey, inArea, isAreaKey, isHostQuestArea, piersIn, type AreaKey, type TravelLocation } from '@chivago/core';
import { openArea, pinsBehindSeed, refreshPhotos, refreshPins, refreshText } from './area-opening.ts';
import { TEN_PULL_SIZE } from '@chivago/core';
import { isLang } from '@chivago/core';
import { DISPLAY_NAME_MAX, DISPLAY_NAME_MIN, UNNAMED, cleanDisplayName } from '@chivago/core';
import { statementMissingPage, verifyPage } from './console/statement.ts';
import { usesOf } from './statement-use-service.ts';
import { boardPage } from './board.ts';
import { DEFAULT_LOCALE, localeFromAcceptLanguage } from './console/i18n.ts';
import { getQuietPreference, setQuietPreference } from './notification-service.ts';
import {
  appealTakedown, hasVisited, myReviewState, reportedByReader, reportReview,
  reviewsFor, withdrawReview, writeReview,
} from './place-review-service.ts';
import {
  JOIN_REFUSAL, PARTY_DOES_NOT, RANKED_BY, SPECIES_AS_OF, cheapestMonth, collectionSummary, companionsFor, forecastPrice, isRejectionReasonKey, isReportReasonKey, islandDay, outlookAhead, planDay, positionOf, rankHosts, routeBiasFor, smartRoute, statementCsv, statementPdf, summarise, type Fix,
} from '@chivago/core';
import {
  getAllProgress, getProgress, joinQuest, leaveQuest, resolveVerification, submitProof,
} from './quest-service.ts';
import { arriveOnQuest } from './quest-arrival.ts';
import { hostStandings, travellerStandings } from './standing-service.ts';
import { treeImpactForUser } from './tree-impact-service.ts';
import { medalsFor } from './medal-service.ts';
import { consoleRoutes } from './console/routes.ts';
import {
  UnknownMood, balanceFor, habitatEvidenceFor, latestMood, moodHistory, provinceEvidenceFor, recordMood,
  visitedProvincesFor,
} from './wellness-service.ts';
import {
  disableDevice, dispatch, inbox, InvalidPushToken, markAllRead, markRead,
  registerDevice, unreadCount,
} from './notification-service.ts';
import { expoTransport } from './push/expo.ts';
import {
  activeAlert, addContact, cancelAlert, fireAlert, listContacts,
  publicView, removeContact,
} from './sos-service.ts';
import { recordPositions, type PositionFix, type PositionSource } from './position-service.ts';
import { sosLivePage } from './console/sos-live.ts';
import { webhookTransport } from './push/webhook.ts';
import {
  consoleSessionCookie, generateApiKey, hashApiKey, hostOwnsQuest, resolveSession, readCookie, sessionForProvenHost,
} from './host-auth.ts';
import { isPrimary, onPrimary } from './primary.ts';
import { bootstrapKohSichangBusinesses } from './bootstrap-koh-sichang.ts';
import {
  GUIDE_AREA, GUIDE_DEFAULT_LANG, GUIDE_LANGS, guideIndexPage, guideIndexPath,
  guideSitemap, inGuide, isGuideLang, placePage, type GuidePlace,
} from './guide-pages.ts';
import { bootstrapKohSichangAdventure } from './adventure-bootstrap.ts';
import { adventureOverviewFor } from './adventure-service.ts';
import {
  petMemoriesFor, travelEventsFor, travelJournalFor, updateTravelJournalEntry,
} from './travel-event-service.ts';
import {
  TravelTripError, addTravelTripPhoto, createTravelTrip, deleteTravelTripPhoto,
  readTravelTripPhoto, travelTripFor, travelTripsFor, updateTravelTrip,
} from './travel-trip-service.ts';
import {
  DebrisReportError, debrisReportFor, debrisReportsOf, submitDebrisReport,
} from './debris-report-service.ts';
import {
  PetProgressionError, petProgressionForUser, petProgressionsForUser, selectPetGesture,
} from './pet-progression-service.ts';
import { SeasonError, currentSeason, exchangeSeasonItem, seasonById, seasonHistory } from './season-service.ts';
import {
  ActivityVerificationError, cancelEvidence, createEvidenceDraft, evidenceForUser,
  prepareEvidenceSubmission, recordRejectedQrAttempt, submitEvidence, verifyActivityQr,
} from './activity-verification-service.ts';
import { buildSweeps, startSweepTimers, type Sweep } from './sweeps.ts';
import {
  deleteAdventureEvidencePhoto, MAX_BYTES, MAX_PHOTOS_PER_PROOF, sniff, storeAdventureEvidencePhoto,
  storePhoto, UnsupportedUpload,
} from './uploads.ts';
import {
  COMMUNITY_COVER_MAX_BYTES, COMMUNITY_MEDIA_MAX_BYTES, addCommunityComment, createCommunityPost,
  listCommunityFeed, locateCommunityMedia, recordCommunityShare, toggleCommunityLike,
} from './community-service.ts';
import {
  clipAuthor, clipById, deleteOwnPost, isClipTab, listClips, reportPost, toggleFollow, toggleSave,
} from './community-clips.ts';
import { popularSounds } from './community-sounds.ts';
import { FFMPEG, transcoderAvailable } from './transcode.ts';
import {
  collectionFor, fashionFor, forge, historyFor, pull, summonState, verifySummon,
} from './summon-service.ts';
import { changChangFor } from './changchang-service.ts';
import {
  assistConfig, ffmpegPrepare, requestAssist, type AssistDeps,
} from './assist-service.ts';
import { bedrockModel } from './bedrock.ts';
import { groqConciergeConfig } from './groq-concierge.ts';
import { createConciergeRateLimiter } from './concierge-rate-limit.ts';
import { noteWrongCode, tooManyWrongCodes } from './party-code-limit.ts';
import { groqRequestsPerMinute, takeGroqProviderQuota } from './concierge-provider-quota.ts';
import { processConcierge } from './concierge-service.ts';
import {
  ConversationLimitReached, ConversationNotFound, clearConversationHistory,
  conversationHistory, latestConversationHistory,
} from './concierge-context.ts';
import type { Quest, WellnessProfile } from '@chivago/core';

/**
 * The database these routes read, and the sweeps that run against it.
 *
 * `let`, not `const`, and NOT opened here. A Node process opens a file; a
 * Durable Object is handed storage it already has, and cannot open anything at
 * import time. So whichever entry point is running calls `useDatabase` before
 * it serves a single request.
 *
 * The route handlers below close over this BINDING rather than capturing a
 * value, which is what makes a late assignment work at all. `openDb` used to
 * be called here, which meant importing this file touched the disk - and on
 * Workers there is no disk to touch.
 */
let db: DB = undefined as unknown as DB;
let sweeps: Sweep[] = [];

export function useDatabase(handle: DB): void {
  db = handle;
  /*
    Rebuilt here rather than at module scope. `buildSweeps` DESTRUCTURES the
    handle, so a list built before the database existed would hold `undefined`
    for ever - unlike the route closures above, which read the binding each
    time they run.
  */
  sweeps = buildSweeps({ db, oncall, flushNotifications, startAssist });

  /*
    The Ko Sichang bootstrap, which used to run at module scope beside
    `openDb()`. There is no database at import time any more, so it runs here
    instead - once, on whichever entry point supplied the handle.

    WRAPPED, and that is not caution. #196: a throw here used to happen while
    this module was still being imported, so nothing above it could catch one.
    The process ended before a port was open, the health check never answered,
    and `auto_start_machines` woke the machine only to crash it again. On a
    Durable Object the same throw leaves the object unable to construct, which
    is the same outage wearing different clothes. Eight shop rows are not worth
    either.

    `isPrimary()` still guards it: on Node with LiteFS a replica must not write
    to a database it does not own, and with LITEFS_DIR unset - every Worker, and
    any Node process without LiteFS - it answers true without reading a disk.
  */
  if (isPrimary()) {
    try {
      const bootstrapped = bootstrapKohSichangBusinesses(db);
      // A correction counts as something having happened. It is rarer than an
      // insert and more worth seeing in a deploy log, and the first version of
      // this condition would have applied one in silence.
      const planted = bootstrapped.accountCreated
        || bootstrapped.shopsInserted > 0
        || bootstrapped.attractionsInserted > 0
        || bootstrapped.attractionsCorrected.length > 0
        || bootstrapped.attractionsLeftAlone.length > 0;
      if (!bootstrapped.skipped && planted) {
        console.log('[chivago] Ko Sichang content bootstrapped:', bootstrapped);
      }
      const adventure = bootstrapKohSichangAdventure(db);
      if (!adventure.skipped && adventure.inserted > 0) {
        console.log('[chivago] Ko Sichang adventure bootstrapped:', adventure);
      }
    } catch (err) {
      console.error('[chivago] Ko Sichang bootstrap failed; starting without it:', err);
    }
  }
}

/** The jobs an alarm or a timer should run. Empty until `useDatabase`. */
export const scheduledSweeps = (): Sweep[] => sweeps;

const app = new Hono<AppEnv>();

const push = expoTransport();

/**
 * Send anything queued, without making the caller wait.
 *
 * Fired after a decision so the volunteer hears within seconds, and on a timer
 * so a failed send is retried. Deliberately not awaited by the route that
 * triggered it: a municipal officer's approval must not hang on Expo.
 */
function flushNotifications(): void {
  void dispatch(db, push).catch((err) => {
    // Swallowed on purpose. A dispatcher that throws stops delivering for
    // everybody; the rows stay queued and the next tick tries again.
    console.error('[chivago] notification dispatch failed', err);
  });
}


/**
 * A second pair of eyes (docs/64). Off unless CHIVAGO_ASSIST=on with a model
 * and a key; the console then shows the AI check as "off" and nothing else
 * changes. The key is read here and handed to the client, never logged.
 */
/*
  WHY EVERY ENVIRONMENT READ BELOW SITS INSIDE A FUNCTION.

  MEASURED ON PRODUCTION, 17 November 2026: `GROQ_API_KEY` and `CHIVAGO_GROQ`
  were set as secrets and the Worker redeployed, and the object still started
  with "Groq concierge: off" - while `GET /config`, which reads its switches
  inside a handler, reported them correctly from the same deployment.

  Read the environment where the feature is used, not while this module is
  being evaluated. Under Node both work, which is why no test caught it.
*/
const announced = new Set<string>();
const announceOnce = (what: string, state: string): void => {
  if (announced.has(what)) return;
  announced.add(what);
  console.log(`[chivago] ${what}: ${state}`);
};

/**
 * A switch, described without being quoted.
 *
 * An unset secret and a secret holding the wrong thing look identical from
 * outside, and the difference is an evening. Shape and length only: if the
 * API key were ever pasted into this one, the length says so and the value
 * still never reaches a log.
 */
const describeSwitch = (value: string | undefined): string =>
  value === undefined ? 'missing'
    : value.trim().toLowerCase() === 'on' ? 'on'
      : `set but not "on", ${value.length} character(s)`;

/*
  AND THE SAME THING AT MODULE LOAD, which is the question that cost the
  evening of 17 November: whether a SECRET reaches this module at all, or
  only a handler. A var does reach it - CORS is configured from one here and
  refuses a foreign origin on production. If this line and the one the first
  chat prints ever disagree, that is the answer, written down.
*/
console.log(`[chivago] env at module load: GROQ_API_KEY ${
  process.env.GROQ_API_KEY ? 'set' : 'missing'}, CHIVAGO_GROQ ${
  describeSwitch(process.env.CHIVAGO_GROQ)}`);
const assistDepsNow = (): AssistDeps => {
  const assist = assistConfig(process.env);
  announceOnce(
    'AI host assistant',
    assist.enabled ? `on (${assist.modelId}, ${assist.region})` : 'off',
  );
  return {
    model: assist.enabled
      ? bedrockModel({ region: assist.region, modelId: assist.modelId!, token: assist.token! })
      : null,
    prepare: ffmpegPrepare(),
    dailyLimit: assist.dailyLimit,
  };
};

/** Never on a request path: the upload has already answered the volunteer. */
const startAssist = (proofId: string) => {
  void requestAssist(db, proofId, assistDepsNow()).catch((err) => {
    console.error('[chivago] assist failed to start:', (err as Error).message);
  });
};

/**
 * Chivar Bot's language understanding. Unlike the proof assistant above, this
 * never sees photographs and never writes a factual answer: Groq classifies
 * the question and core answers from the database. One missing env value
 * leaves the existing offline classifier in charge.
 */
const groqConcierge = () => {
  const base = groqConciergeConfig(process.env);
  const perMinute = groqRequestsPerMinute(process.env);
  /*
    WHEN IT IS OFF, SAY WHICH HALF IS MISSING - by presence and length, never
    by value. An unset secret and a secret holding the wrong thing look
    identical from outside, and that is a whole evening either way.
  */
  const flag = process.env.CHIVAGO_GROQ;
  announceOnce('Groq concierge', base.enabled
    ? `on (${base.model})`
    : `off (GROQ_API_KEY ${process.env.GROQ_API_KEY ? 'set' : 'missing'}, CHIVAGO_GROQ ${describeSwitch(flag)})`);
  return { ...base, takeQuota: () => takeGroqProviderQuota(db, perMinute) };
};

const conciergeRateLimit = createConciergeRateLimiter();
/*
  The market's identity lookups, throttled with the limiter this API already
  has. Keyed on the CALLING ADDRESS: one machine is meant to be here, and 240
  a minute is generous for it, because MarketVerse caches a positive answer
  for sixty seconds per device key - so this is 240 distinct people a minute
  walking into the market from one POP, not 240 page loads.

  Like every limiter here it is a Map in the isolate's memory: a nuisance, not
  a wall. A ceiling that survives a restart belongs at Cloudflare, in front of
  this Worker.
*/
const marketLookupRateLimit = createConciergeRateLimiter(240, 60_000);
/*
  Taps on a Local Picks card, which arrive from people with no account and end
  up as a number a shop is shown. Two limits, both per address: five an hour
  on the same button of the same card, and sixty a minute over the whole list.

  Five leaves room for a few people behind one address (the pier's wifi, a
  phone network) and errs towards counting too few. It SLOWS somebody running
  up their own number and does not stop them: a second address starts again,
  and so does a restart.
*/
const localPickButtonRateLimit = createConciergeRateLimiter(5, 60 * 60_000, 10_000);
const localPickTapRateLimit = createConciergeRateLimiter(60, 60_000);


const oncall = webhookTransport();

/*
  The jobs that run because time passed, not because somebody asked.

  They used to be six `setInterval` calls here. They live in `sweeps.ts` now,
  with their intervals and their reasons, because a Durable Object has no
  process to hold a timer and schedules the same work with an alarm instead.
  The schedule did not change; see the header there.
*/


app.use('*', logger());

/**
 * The host console is mounted before everything else.
 *
 * It has its own session auth and must NOT pass through the traveller
 * middleware below, which would provision a mobile user for a municipal
 * reviewer and hand them a wallet.
 */
app.route('/console', consoleRoutes(() => db, {
  // A console approval should reach the volunteer's phone as fast as the
  // automation path does. Without this it waited for the 60-second ticker.
  afterDecision: () => flushNotifications(),
}));

/**
 * An operator's public photograph, served as an image and nothing else. Its
 * address is a fresh uuid per upload, so it may be cached forever.
 */
const servePublicPhoto = (c: Context, photo: { bytes: Uint8Array; mime: string } | null) => {
  if(!photo) return c.body(null,404,{ 'cache-control':'no-store' });
  c.header('access-control-allow-origin','*');
  c.header('cache-control','public, max-age=31536000, immutable');
  c.header('content-security-policy',"default-src 'none'");
  c.header('x-content-type-options','nosniff');
  c.header('content-type',photo.mime);
  return c.body(photo.bytes.buffer.slice(
    photo.bytes.byteOffset,photo.bytes.byteOffset+photo.bytes.byteLength,
  ) as ArrayBuffer);
};

/** Immutable public room photos uploaded by an accommodation operator. */
app.get('/accommodation-media/:file', async (c) =>
  servePublicPhoto(c, await readAccommodationPhoto(db,c.req.param('file'))));

/** A listing's one photograph, put up by its operator (UX review item 4). */
app.get('/listing-media/:file', async (c) =>
  servePublicPhoto(c, await readListingPhoto(db,c.req.param('file'))));

/**
 * A short link for the form a business fills in (docs/67).
 *
 * The page itself lives under /console because that is where its stylesheet,
 * its locale cookie and the queue behind it already are. But the link is
 * handed to a hotel manager or read off a flyer at a pier, and telling
 * somebody to visit a "console" to apply is telling them it is not for them.
 */
app.get('/apply', (c) => c.redirect('/console/apply', 302));

/**
 * The public live-location page.
 *
 * Mounted OUTSIDE the traveller middleware and outside the console's auth: the
 * reader is a family member who has no account and cannot be asked to make one
 * mid-emergency. The 32-byte token in the URL is the entire credential.
 */
app.get('/sos/live/:token', (c) => {
  const view = publicView(db, c.req.param('token'));
  return c.html(sosLivePage(view), view ? 200 : 404, {
    'cache-control': 'no-store, private',
    'referrer-policy': 'no-referrer',
    'x-robots-tag': 'noindex, nofollow',
    'x-content-type-options': 'nosniff',
  });
});

/**
 * The camera bridge: Sentiara's detector on Ko Sichang posts an incident here.
 *
 * Mounted OUTSIDE the traveller middleware for the same reason as the live
 * page above - the caller has no account - but for the opposite kind of
 * caller: a machine, proving itself with an HMAC over the raw body rather than
 * with a token in a URL. See `incident-signature.ts` for the scheme and
 * `camera-incident-service.ts` for why nothing here dispatches anybody.
 *
 * STATUS CODES ARE PART OF THE CONTRACT, not a style choice. Sentiara's outbox
 * reads 2xx and 409 as delivered, retries 5xx/408/429 with backoff for 24
 * hours, and drops anything else as refused (answer 4). So: 409 for a
 * duplicate, which stops a day of pointless retries; 503 when this deployment
 * has no secret to check against, because that is our fault and worth
 * retrying; 400 and 422 only for payloads that would be just as wrong next
 * time.
 */
app.post('/integrations/sentiara/incident', async (c, next) => {
  const secret = process.env.CHIVAGO_SENTIARA_SECRET ?? '';
  /*
    Unarmed falls THROUGH to the normal 404, exactly as /admin/import does and
    for the same reason: a distinctive refusal announces that the route exists.
    There is also nothing honest to do with an unverifiable incident - storing
    it would put a claim on the desk that nobody can attribute - and Sentiara's
    own sender is off until a secret is set, so the two sides are symmetrical.
  */
  if (secret.length < MIN_SECRET_LENGTH) return next();

  // The RAW bytes, before any parse. Re-serialising the body changes it and
  // the signature is over what they sent.
  const body = await c.req.text();
  const verdict = verifyIncidentSignature({
    secret,
    timestamp: c.req.header('x-sentiara-timestamp'),
    signature: c.req.header('x-sentiara-signature'),
    body,
  });
  if (!verdict.ok) {
    // The reason goes to the log, never to the caller: telling an
    // unauthenticated poster that the secret was right and only the clock was
    // wrong is a free oracle.
    console.warn('[chivago] sentiara incident refused:', verdict.reason);
    return fail(c, 'UNAUTHORIZED', 'That request is not signed for this deployment.', 401);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return fail(c, 'BAD_REQUEST', 'The body is not JSON.');
  }

  try {
    return ok(c, receiveCameraIncident(db, parsed));
  } catch (err) {
    if (err instanceof IncidentAlreadyStored) {
      return fail(c, 'INCIDENT_ALREADY_STORED', 'That incident is already on file.', 409);
    }
    if (err instanceof ForbiddenIncidentKind) {
      return fail(c, 'FORBIDDEN_INCIDENT_KIND', err.message, 422);
    }
    if (err instanceof InvalidIncident) return fail(c, 'BAD_REQUEST', err.message);
    throw err;
  }
});

/*
  The evidence layer's public half (docs/31). A statement is checkable by
  anyone holding its id: no account, no key, no trust in the hotel that filed
  it. The JSON is the canonical record and the page is the same record laid
  out for a person. Both are immutable once issued, hence cacheable - and
  indexable, because a record nobody can find is not evidence.
*/
const publicLocale = (c: { req: { header: (n: string) => string | undefined } }) =>
  localeFromAcceptLanguage(c.req.header('accept-language')) ?? DEFAULT_LOCALE;

/**
 * Replay a database into this one. OFF unless armed.
 *
 * WHY A ROUTE AT ALL. A Durable Object's SQLite is not a file anyone can
 * upload - there is no `wrangler do import` and the storage is reachable only
 * from inside the object - so the only way to move the pilot's database onto
 * Workers is to send the rows through it. See
 * `docs/71-moving-the-data-to-cloudflare.md`, which calls this the hardest
 * step; `apps/api/src/export-for-import.ts` produces what this consumes.
 *
 * FOUR LOCKS, because this writes to a live database:
 *
 *  1. WITHOUT `CHIVAGO_IMPORT_TOKEN` THE ROUTE DOES NOT EXIST. It answers 404,
 *     not 403 - an unarmed deployment should not even admit the door is there.
 *     That is also what makes "delete it after the migration" a one-line
 *     change somebody can actually be relied on to make: unset the secret.
 *  2. The token, compared in constant time.
 *  3. The database must be EMPTY. An import onto a database with people in it
 *     is the accident that cannot be undone, so `users` having any row at all
 *     refuses the whole request.
 *  4. The batch carries values, never SQL. Table and column names are checked
 *     against the live schema before they reach a statement and every value is
 *     bound - see `import-service.ts`.
 *
 * Registered HERE, before the device-authentication middleware, because it
 * authenticates itself and there is no traveller to be.
 */
app.post('/admin/import/finish', async (c, next) => {
  const token = process.env.CHIVAGO_IMPORT_TOKEN ?? '';
  // Fall THROUGH when unarmed, rather than answering 404 here. A bare
  // `notFound()` from this handler looks different from a genuine unknown
  // path - no CORS header, Hono's plain text body - so the 404 itself
  // announced the route, and 404-versus-403 announced whether it was armed.
  if (token === '') return next();
  const utf8 = new TextEncoder();
  if (!constantTimeEqual(utf8.encode(c.req.header('x-import-token') ?? ''), utf8.encode(token))) {
    return fail(c, 'FORBIDDEN', 'That token is not the one this deployment was armed with.', 403);
  }
  /*
    Said at the end, by the operator, when the counts match - not inferred.
    Until it is said the run stays open, which is what lets an interrupted
    import be continued instead of being refused by the rows it already wrote.
  */
  const closed = finishImportRun(db, 'closed over /admin/import/finish');
  return ok(c, { closed });
});

app.post('/admin/import', async (c, next) => {
  const token = process.env.CHIVAGO_IMPORT_TOKEN ?? '';
  // See the note on /admin/import/finish: unarmed falls through so the
  // response is whatever any other unknown path would have been.
  if (token === '') return next();

  /*
    A short token is not a door, it is a doorway. There is no throttle on this
    route - adding one is a bigger change than this is - so the only thing
    standing between a guesser and every table is the secret's length.
  */
  if (token.length < 32) {
    console.error('[chivago] CHIVAGO_IMPORT_TOKEN is shorter than 32 characters; refusing to import.');
    return fail(c, 'WEAK_IMPORT_TOKEN', 'This deployment’s import token is too short to be used.', 500);
  }

  const offered = c.req.header('x-import-token') ?? '';
  const utf8 = new TextEncoder();
  if (!constantTimeEqual(utf8.encode(offered), utf8.encode(token))) {
    return fail(c, 'FORBIDDEN', 'That token is not the one this deployment was armed with.', 403);
  }

  const blockers = importBlockers(db);
  if (blockers.length > 0) return fail(c, 'DATABASE_NOT_EMPTY', blockers.join(' '), 409);

  /*
    A ceiling, in BYTES, before the body is read.

    `c.req.json()` buffers and parses the whole thing and then `decodeValue`
    copies it again, so a batch of 500 rows of story media can pass Workers'
    request limit and the 128 MB an isolate gets - and that isolate is the
    WHOLE app, not just this request. The exporter chunks by rows, which says
    nothing about bytes, so the limit belongs here as well as there.
  */
  const declared = Number(c.req.header('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > MAX_IMPORT_BYTES) {
    return fail(
      c,
      'BATCH_TOO_LARGE',
      `A batch may be at most ${Math.floor(MAX_IMPORT_BYTES / 1024 / 1024)} MB; `
      + 'export with a smaller --chunk.',
      413,
    );
  }

  let batch: ImportBatch;
  try {
    batch = (await c.req.json()) as ImportBatch;
  } catch {
    return fail(c, 'BAD_BATCH', 'The body is not JSON.', 400);
  }
  if (typeof batch?.table !== 'string' || !Array.isArray(batch.columns) || !Array.isArray(batch.values)) {
    return fail(c, 'BAD_BATCH', 'A batch needs a table, columns and values.', 400);
  }
  // One batch is one synchronous insert loop, and the object serves nothing
  // else while it runs.
  if (batch.values.length > MAX_IMPORT_ROWS) {
    return fail(
      c,
      'BATCH_TOO_LARGE',
      `A batch may carry at most ${MAX_IMPORT_ROWS} rows, not ${batch.values.length}.`,
      413,
    );
  }

  try {
    const inserted = importBatch(db, batch);
    /*
      Recorded AFTER the rows land, not before. Before, a token-bearing
      request naming a table that does not exist left an open run behind on an
      untouched database - a door propped open by a typo.
    */
    const run = recordBatch(db);
    const provisioned = provisionedUserCount(db);
    console.log(`[chivago] imported ${inserted} row(s) into ${batch.table} (${run})`);
    return ok(c, { table: batch.table, inserted, run, provisionedUsers: provisioned });
  } catch (err) {
    // The service's messages name the table, the column or the constraint, and
    // whoever is running a migration at two in the morning needs to read them.
    return fail(c, 'IMPORT_FAILED', (err as Error).message, 400);
  }
});

/**
 * Read this database out. OFF unless armed.
 *
 * THE COUNTERPART TO THE IMPORT, AND THE REASON IT EXISTS. A Durable Object's
 * SQLite is reachable only from inside the object: there is no
 * `wrangler do export` and nothing to `sftp get`. Until this route the pilot's
 * only copy of its data was the live object, and the only backups were the
 * ones taken off the Fly volume on 12 November.
 *
 * A PAGE IS AN `ImportBatch`. Same table, same columns, same values, same
 * base64 for a BLOB - so a snapshot replays through `POST /admin/import` with
 * the loop already written in `docs/71`, and there is no format in the middle
 * to get wrong. That is also why a page is returned BARE rather than inside
 * the `{ ok, data }` envelope every other route uses: the file on the laptop
 * has to be the batch, not something a script has to unwrap first.
 *
 * ITS OWN SECRET. `CHIVAGO_EXPORT_TOKEN`, not `CHIVAGO_IMPORT_TOKEN` - the
 * import token is meant to be deleted when a migration ends, and a backup
 * happens again next week. Sharing them would mean arming the write door to
 * take a copy. See the header of `export-service.ts`.
 *
 * THE LOCKS, in the order they apply:
 *
 *  1. WITHOUT `CHIVAGO_EXPORT_TOKEN` THE ROUTE DOES NOT EXIST - the request
 *     falls through to the ordinary pipeline and gets whatever an unknown
 *     path gets, which on the live deployment is the device middleware's 401.
 *     Unsetting the secret is what closes it, with no deploy.
 *  2. A token under 32 characters is refused outright. There is no throttle
 *     here, exactly as on the import, so the secret's length is the whole of
 *     the defence - and this one answers with personal data.
 *  3. The token, compared in constant time.
 *  4. It reads. Nothing on this path writes a row, a counter or a run record.
 *
 * Registered HERE, before the device-authentication middleware, for the same
 * reason the import is: an operator taking a backup is not a traveller and
 * must not be handed an account and a wallet to get at it.
 */
const exportTokenRefusal = (c: Context<AppEnv>): Response | 'unarmed' | null => {
  const token = process.env.CHIVAGO_EXPORT_TOKEN ?? '';
  if (token === '') return 'unarmed';
  if (token.length < 32) {
    // Logged with its LENGTH, never its value - the rule in handoff section 2.
    console.error(
      `[chivago] CHIVAGO_EXPORT_TOKEN is ${token.length} characters; refusing to export.`,
    );
    return fail(
      c,
      'WEAK_EXPORT_TOKEN',
      'This deployment’s export token is too short to be used.',
      500,
    );
  }
  const utf8 = new TextEncoder();
  const offered = c.req.header('x-export-token') ?? '';
  if (!constantTimeEqual(utf8.encode(offered), utf8.encode(token))) {
    return fail(c, 'FORBIDDEN', 'That token is not the one this deployment was armed with.', 403);
  }
  return null;
};

/** Headers for a response that is somebody's personal data in a file. */
const noStore = (c: Context<AppEnv>): void => {
  c.header('cache-control', 'no-store, private');
  c.header('x-robots-tag', 'noindex, nofollow');
  c.header('x-content-type-options', 'nosniff');
};

/**
 * What is here and how much of it: the plan for a snapshot, and the numbers a
 * finished snapshot is checked against.
 *
 * Counts come from the live database at the moment of asking, which is the
 * only check worth having - a truncated download agrees with itself.
 */
app.get('/admin/export', async (c, next) => {
  const refusal = exportTokenRefusal(c);
  if (refusal === 'unarmed') return next();
  if (refusal !== null) return refusal;

  const manifest = exportManifest(db);
  noStore(c);
  console.log(
    `[chivago] export manifest: ${manifest.tables.length} table(s), ${manifest.totalRows} row(s)`,
  );
  return ok(c, manifest);
});

/**
 * One page of one table, as a batch.
 *
 * PAGED BY ROWID, not by offset - see `exportPage`. This reads the pilot while
 * it is serving and the alarm expires rows every thirty seconds, so an offset
 * taken behind a deletion skips a row and says nothing about it.
 */
app.get('/admin/export/batch', async (c, next) => {
  const refusal = exportTokenRefusal(c);
  if (refusal === 'unarmed') return next();
  if (refusal !== null) return refusal;

  const table = c.req.query('table') ?? '';
  const rowsParam = c.req.query('rows');
  const afterParam = c.req.query('after');

  let page;
  try {
    page = exportOnePage(db, table, {
      // `num` would swallow a typo as the default. A backup that silently
      // read 500 rows because `rows=5oo` is a backup with a hole in it.
      limit: rowsParam === undefined ? undefined : Number(rowsParam),
      afterRowid: afterParam === undefined ? undefined : Number(afterParam),
    });
  } catch (err) {
    return fail(c, 'BAD_EXPORT_REQUEST', (err as Error).message, 400);
  }

  /*
    Serialised once, here, so the size that is CHECKED is the size that is
    SENT. The ceiling is the import's: a page too big to be posted back is not
    a backup, it is a file that will be refused on the day it is needed.
  */
  const body = JSON.stringify(page.batch);
  const bytes = utf8Length(body);
  if (bytes > MAX_IMPORT_BYTES) {
    return fail(
      c,
      'BATCH_TOO_LARGE',
      `${table} returned ${Math.round(bytes / 1024 / 1024)} MB in ${page.batch.values.length} `
      + `row(s), over the ${Math.floor(MAX_IMPORT_BYTES / 1024 / 1024)} MB a batch may be. `
      + 'Ask for fewer rows - stories carry video in the row.',
      413,
    );
  }

  noStore(c);
  c.header('x-chivago-export-rows', String(page.batch.values.length));
  /*
    The cursor travels in a HEADER because the body has to stay exactly what
    the import accepts. Absent means this was the last page.
  */
  if (page.nextAfterRowid !== null) {
    c.header('x-chivago-export-next', String(page.nextAfterRowid));
  }
  c.header('content-type', 'application/json; charset=utf-8');
  return c.body(body);
});

app.get('/statements/:id', (c) => {
  const statement = readStatement(db, c.req.param('id'));
  // Any origin. This route is registered before the CORS middleware on
  // purpose (it must not be provisioned as a traveller), which also meant
  // it carried no CORS header at all - so the verify page's promise that
  // "anyone can fetch this and recompute the digest" was false from a
  // browser on any other origin. A public, read-only, immutable record has
  // nothing to protect from a cross-origin read.
  c.header('access-control-allow-origin', '*');
  if (!statement) return fail(c, 'NO_STATEMENT', 'No statement has that id.', 404);
  c.header('cache-control', 'public, max-age=300');
  return ok(c, statement);
});

/**
 * The same record as a file. CSV for a spreadsheet, PDF for a filing
 * cabinet; both carry the id, the digest and the verify URL, so a forwarded
 * copy still points home. Public and immutable, like the JSON.
 */
/**
 * Conclusions recorded against a statement.
 *
 * A SEPARATE ENDPOINT, NOT A FIELD ON THE RECORD. The digest covers the
 * statement body; a signature arrives afterwards and cannot be inside what
 * was signed. Putting it on the statement JSON would leave a reader
 * recomputing the hash with a field to guess about, and guessing is what the
 * digest exists to end.
 *
 * Public and CORS-open like the record it belongs to: a conclusion nobody can
 * fetch is a conclusion nobody can act on.
 */
app.get('/statements/:id/countersignatures', (c) => {
  const statement = readStatement(db, c.req.param('id'));
  c.header('access-control-allow-origin', '*');
  if (!statement) return fail(c, 'NO_STATEMENT', 'No statement has that id.', 404);
  // Not cached like the statement is: a conclusion can be withdrawn, and the
  // record it hangs on cannot.
  c.header('cache-control', 'no-store');
  return ok(c, {
    statementId: statement.id,
    digest: statement.digest,
    countersignatures: countersignaturesFor(db, statement.id),
  });
});

app.get('/statements/:id/csv', (c) => {
  const statement = readStatement(db, c.req.param('id'));
  c.header('access-control-allow-origin', '*');
  if (!statement) return fail(c, 'NO_STATEMENT', 'No statement has that id.', 404);
  c.header('cache-control', 'public, max-age=300');
  c.header('content-type', 'text/csv; charset=utf-8');
  c.header('content-disposition', `attachment; filename="${statement.id}.csv"`);
  return c.body(statementCsv(statement, new URL(c.req.url).origin));
});

app.get('/statements/:id/pdf', (c) => {
  const statement = readStatement(db, c.req.param('id'));
  c.header('access-control-allow-origin', '*');
  if (!statement) return fail(c, 'NO_STATEMENT', 'No statement has that id.', 404);
  c.header('cache-control', 'public, max-age=300');
  c.header('content-type', 'application/pdf');
  c.header('content-disposition', `inline; filename="${statement.id}.pdf"`);
  // Hono's body wants an ArrayBuffer; the PDF is a fresh Uint8Array over
  // one, so its buffer is exactly the file.
  return c.body(statementPdf(statement, new URL(c.req.url).origin).buffer as ArrayBuffer);
});

/*
  A story's bytes, public once a host approved it and gone a week later.
  Before the traveller middleware for the same reason the statement is: the
  big screen in the room and a browser on somebody's laptop hold no device
  key. Pending and hidden are 404 here; a reviewing host reads pending
  through the console.
*/
for (const which of ['media', 'poster'] as const) {
  app.get(`/stories/:id/${which}`, async (c) => {
    const id = c.req.param('id');
    // Registered before the CORS middleware, like the statement, and public
    // for the same reason: a board on a laptop and the app on another origin
    // both read it, and there is nothing in an approved clip to protect.
    c.header('access-control-allow-origin', '*');
    /*
      Revalidated on every play: see send-media.ts. The first version gave
      these five minutes of public cache, which meant a clip a host had just
      hidden could go on playing on the board for up to five minutes - on
      stage, the one place Hide has to be immediate. The tag is null the
      moment a story is hidden or expired.
    */
    const tag = storyEtag(db, id, which);
    const source = tag ? locateStoryMedia(db, id, which) : null;
    const sent = tag && source ? await sendMedia(c, source, tag) : null;
    return sent ?? fail(c, 'NOT_FOUND', 'No such story.', 404);
  });
}

/** The board itself: the page on the projector (docs/45). */
app.get('/board/:area', (c) => {
  const key = c.req.param('area');
  if (!isAreaKey(key)) return c.text('No such area', 404);
  return c.html(boardPage(areaByKey(key)), 200, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
});

// ---------------------------------------------------------------------------
// The guide: one crawlable HTML page per place. See `guide-pages.ts` for why
// it is not served at /places/<id>, which is already the JSON API.
// ---------------------------------------------------------------------------

/**
 * The places the guide publishes, in a stable order.
 *
 * Ordered by id so the index, the sitemap and the `position` in the
 * ItemList agree with each other between requests: a list that reshuffles
 * tells a crawler the page changed when nothing did.
 *
 * Read straight from the table rather than through `listScoredPlaces`, which
 * wants a traveller to score for. A public page shows published facts, and
 * there is nobody here to personalise them for.
 */
const guidePlaces = (): GuidePlace[] =>
  rows<GuidePlace>(db.prepare(
    `SELECT id, name_th, name_en, blurb_th, blurb_en, lat, lng, tags,
            photo_url, photo_credit, photo_licence, photo_source,
            safety_label_th, safety_label_en
       FROM places ORDER BY id`,
  ).all()).filter(inGuide);

/** Where this deployment is, for the absolute URLs the markup has to carry. */
const guideOrigin = (c: { req: { url: string } }): string =>
  process.env.CHIVAGO_PUBLIC_URL ?? new URL(c.req.url).origin;

const GUIDE_HEADERS = {
  'cache-control': 'public, max-age=300',
  'x-content-type-options': 'nosniff',
} as const;

/*
  REGISTERED BEFORE `/guide/:lang`, because Hono takes the first route that
  matches and `sitemap.xml` is a perfectly good `:lang` as far as the router
  is concerned.
*/
app.get('/guide/sitemap.xml', (c) =>
  c.body(guideSitemap(guideOrigin(c), guidePlaces()), 200, {
    ...GUIDE_HEADERS,
    'content-type': 'application/xml; charset=utf-8',
  }));

// A bare /guide, and the trailing-slash spellings, land on the real page
// rather than a 404. 301 and not 302: these are the same page for good.
app.get('/guide', (c) => c.redirect(guideIndexPath(GUIDE_DEFAULT_LANG), 301));
app.get('/guide/', (c) => c.redirect(guideIndexPath(GUIDE_DEFAULT_LANG), 301));

app.get('/guide/:lang', (c) => {
  const lang = c.req.param('lang');
  if (!isGuideLang(lang)) return c.text('No such guide', 404);
  return c.html(guideIndexPage(guideOrigin(c), lang, guidePlaces()), 200, GUIDE_HEADERS);
});

app.get('/guide/:lang/', (c) => {
  const lang = c.req.param('lang');
  if (!isGuideLang(lang)) return c.text('No such guide', 404);
  return c.redirect(guideIndexPath(lang), 301);
});

app.get('/guide/:lang/:id', (c) => {
  const lang = c.req.param('lang');
  if (!isGuideLang(lang)) return c.text('No such guide', 404);
  const place = guidePlaces().find((candidate) => candidate.id === c.req.param('id'));
  /*
    A place that exists but is not on the island answers 404 here, the same as
    one that does not exist at all. `guidePlaces` has already filtered it out,
    and that is deliberate: the alternative is a page about a Si Racha
    shophouse under a URL that says Koh Sichang.
  */
  if (!place) return c.text('No such place', 404);
  return c.html(placePage(guideOrigin(c), lang, place), 200, GUIDE_HEADERS);
});

/**
 * AN AREA'S ADDRESS FOR A READER, rather than for the app.
 *
 * Everything else under `/areas/` is JSON the app asks for. This is the one
 * a person writes down - in a post, on a slide, over the phone - and until it
 * existed `https://chivargo.com/areas/koh-sichang` answered 404 while every
 * path BELOW it answered 200, which is the worst way round: the link that
 * looks most like a page is the one that breaks.
 *
 * A REDIRECT AND NOT A PAGE, because there is no page to serve. The web build
 * is one document at `/` and it chooses its area from `?area=` at start-up
 * (apps/mobile/src/state/area.ts), the same query a QR code at a campus gate
 * carries. So the readable address resolves to the app already framed to the
 * right place, and there is nothing here to keep in step with the app's own
 * screens.
 *
 * WHAT THE LINK CARRIED IS CARRIED ON - `?screen=map`, `?event=`, `?place=`
 * all keep working through it - except `area`, which this path has already
 * named. The location is built from a path of ours and a query of theirs, so
 * it cannot leave the site however the query is written.
 *
 * 302, not 301: a browser that caches 301 for ever would make giving this
 * area a page of its own later a change nobody could deploy.
 */
const areaAddress = (c: Context<AppEnv>) => {
  const key = c.req.param('key');
  if (!isAreaKey(key)) return fail(c, 'NOT_FOUND', 'No such area', 404);
  const query = new URLSearchParams(new URL(c.req.url).search);
  query.set('area', key);
  return c.redirect(`/?${query.toString()}`, 302);
};
app.get('/areas/:key', areaAddress);
// Written out rather than normalised by middleware: `/areas/koh-sichang/` is
// what a line-wrapped link in a chat app becomes often enough to spell.
app.get('/areas/:key/', areaAddress);

/** The board's feed: every approved story in an area. Public, for the screen in the room. */
/**
 * The sea and the sky above an area, live from Open-Meteo (weather.ts).
 *
 * Its own route rather than a field on the area: the area is read by the map,
 * Home and the planner, and none of those should wait on a forecast. An area
 * with no sea answers a null wave, not a 404 - inland is an answer, and one
 * shape is one shape.
 */
app.get('/areas/:key/weather', async (c) => {
  /*
    This route is registered before the app-wide CORS middleware below.
    Hono applies middleware in registration order, so Expo Web could read
    every other area endpoint but the live weather request was blocked by
    the browser. Weather is public, read-only area data, just like stories
    and transit, and is deliberately readable by the local web client.
  */
  c.header('access-control-allow-origin', '*');
  const key = c.req.param('key');
  if (!isAreaKey(key)) return fail(c, 'NOT_FOUND', 'No such area', 404);
  c.header('cache-control', 'no-store');
  return ok(c, await getWeather(key));
});

/**
 * Live current context plus real shoreline survey checkpoints for Ko Sichang.
 * This route never reports debris as present and never writes Quest progress.
 */
app.get('/areas/:key/coastal-intelligence', async (c) => {
  c.header('access-control-allow-origin', '*');
  c.header('cache-control', 'no-store');
  if (c.req.param('key') !== 'koh-sichang') return fail(c, 'NOT_AVAILABLE', 'Coastal intelligence is available for Ko Sichang only.', 404);
  return ok(c, await getCoastalIntelligence());
});

app.get('/areas/:key/stories', (c) => {
  c.header('access-control-allow-origin', '*');
  c.header('cache-control', 'no-store');
  return ok(c, { open: storiesOpen(db), stories: storiesInArea(db, c.req.param('key')) });
});

/**
 * The board's feed for the app: everything an area has, newest first.
 *
 * Public and cross-origin like the projector's feed, because it is the same
 * material and the same rule - approved stories only - and because the app
 * draws it on Home before anybody has signed in.
 *
 * Two queries and one merge rather than a union in SQL: the two rows have
 * nothing in common but a timestamp and a place, and a SELECT that pretended
 * otherwise would need a column of nulls per side. See packages/core/board.ts.
 */
app.get('/areas/:key/board', (c) => {
  c.header('access-control-allow-origin', '*');
  c.header('cache-control', 'no-store');
  const key = c.req.param('key');
  const stories: BoardEntry[] = storiesInArea(db, key).map((s) => ({
    kind: 'story',
    id: s.id,
    at: s.createdAt,
    placeId: s.placeId,
    placeName: s.placeName,
    media: s.kind === 'video' ? 'video' : 'photo',
    caption: s.caption,
    mediaUrl: s.media,
    posterUrl: s.poster,
  }));
  const reviews: BoardEntry[] = reviewsInArea(db, key).map((r) => ({
    kind: 'review',
    id: r.id,
    at: r.createdAt,
    placeId: r.placeId,
    placeName: r.placeName,
    rating: r.rating,
    body: r.body,
    authorName: r.authorName,
    language: r.language,
  }));
  return ok(c, { open: storiesOpen(db), entries: boardFeed([...stories, ...reviews]) });
});

/**
 * The monsters standing in an area.
 *
 * Public and cross-origin like the board's feed, and read-only by design -
 * see monster-service.ts. The air each one is judged on is the SAME reading
 * the place cards show, taken from the places read rather than fetched
 * again, because two different numbers for one place's air on one screen
 * would be worse than none.
 */
app.get('/areas/:key/monsters', async (c) => {
  c.header('access-control-allow-origin', '*');
  c.header('cache-control', 'no-store');
  const key = c.req.param('key');
  const places = await listScoredPlaces(db, userId(c));
  // `readings` is optional on the type; every place from this read has one,
  // and a place that somehow does not falls back to its seeded figure marked
  // as the estimate it is - which can never summon a monster.
  const air = new Map(places.map((p) => [p.id, p.readings?.aqi
    ? { aqi: p.readings.aqi.value, provenance: p.readings.aqi.provenance }
    : { aqi: p.metrics.aqi, provenance: 'estimated' as const }]));
  return ok(c, {
    monsters: monstersInArea(db, key, (id) => air.get(id) ?? { aqi: 0, provenance: 'estimated' as const }),
  });
});

app.get('/verify/:id', (c) => {
  const id = c.req.param('id');
  const statement = readStatement(db, id);
  const origin = new URL(c.req.url).origin;
  return c.html(
    statement
      ? verifyPage(publicLocale(c), statement, origin,
        countersignaturesFor(db, statement.id), usesOf(db, statement.id))
      : statementMissingPage(publicLocale(c), id),
    statement ? 200 : 404,
    { 'x-content-type-options': 'nosniff' },
  );
});
// The mobile client is not a browser origin, but the host console and the
// Expo web target are. Locked to explicit origins in production.
app.use('*', cors({ origin: process.env.CHIVAGO_ORIGINS?.split(',') ?? '*' }));

/**
 * Is the old unauthenticated header path still open?
 *
 * It closes BY ITSELF the moment the first device registers, which is the
 * whole point: an env var somebody has to remember to flip before launch is an
 * env var that ships unflipped. While the database holds no accounts there is
 * nobody to impersonate, so the pilot's header identity is harmless; the
 * instant a real account exists it becomes a way to read that person's wallet,
 * moods and emergency contacts, and it stops working in the same instant.
 *
 * `CHIVAGO_OPEN_IDENTITY=1` forces it open for the demo capture scripts and
 * the contract tests, which drive the API by user id and have no keychain.
 */
function openIdentityAllowed(): boolean {
  if (process.env.CHIVAGO_OPEN_IDENTITY === '1') return true;
  return db.prepare('SELECT 1 FROM device_keys LIMIT 1').get() === undefined;
}

/**
 * Authenticate, then provision.
 *
 * A device key is checked BEFORE the header is read, and a key that does not
 * resolve is refused outright rather than falling back — a fallback would mean
 * a revoked phone silently kept working by dropping its own credential.
 */
/**
 * What needs no traveller.
 *
 * The console and the public live-location page authenticate themselves; a
 * statement, a story's media, an area's feed and the board are public by
 * design. And the web app's own files and the health check, which the first
 * real account must never lock: on the evening of 7 September, the instant
 * the first phone registered on chivago.fly.dev, every font, the stylesheet,
 * the favicon and /health answered 401, the app sat on LOADING for everyone
 * after, and Fly's health check took the machine out of rotation. Nothing in
 * the tests had asked for a font after registering.
 */
const PUBLIC_PREFIXES = [
  '/console', '/sos/live/', '/verify/', '/statements/', '/stories/', '/areas/', '/board/',
  /*
    THE GUIDE IS FOR STRANGERS AND CRAWLERS, so it cannot be handed a
    traveller account on the way in. It is also registered above this
    middleware, which would be enough on its own - but `/board/` is listed
    here for the same reason and relying on registration order alone is a
    rule nobody can see. A 401 here is the whole point of the page lost:
    robots.txt itself used to answer 401 for want of being on a list.
  */
  '/guide',
  /*
    A summon receipt is checkable BY A STRANGER or it is not checkable at all
    (docs/68). The route said "public, deliberately" in a comment above it and
    was not in this list, so `/verify/` matched and `/summon/verify/` did not:
    the moment one device registered, anybody holding a receipt got a 401 and
    the promise was only true on an empty database.

    It reads one summon row and recomputes an HMAC from a seed that is already
    published. There is nothing here a traveller account is needed for.
  */
  '/summon/verify/',
  /*
    THE CLAIM PAGE IS READ BY SOMEBODY WHO HAS NEVER HEARD OF THIS PRODUCT,
    standing in their own shop, sent here by a card or a message. A traveller
    account on the way in would be a login screen between an owner and a page
    about their own business, which is the whole journey lost at step one.
  */
  '/claim/',
  /*
    THE OPERATOR ROUTES AUTHENTICATE THEMSELVES, and must not be asked to be
    a traveller first.

    `/internal/open-area` and `/internal/verify` are machine-to-machine over
    `CHIVAGO_HOST_SECRET`. Behind this middleware they answered 401 to a
    caller holding a perfectly good operator secret, because the caller had
    no device key - so the only way to open an area on production was to
    REGISTER A PHONE first and be handed a wallet on the way in. Two accounts
    named "Operator probe" and "Operator" are on production for that reason,
    and nothing deletes them.

    `/admin/import` avoided this by being registered before the middleware.
    These are listed here instead, which does the same thing without moving
    a points-awarding handler around the file. A caller with no secret still
    gets 403 from the route itself; what changes is that it is the ROUTE
    refusing, rather than the traveller gate refusing on its behalf.
  */
  '/internal/',
  // `/assets/` is Metro's bundle output - the fonts and the JavaScript.
  // `/media/` is the repository's own photographs and illustrations, which
  // moved off `/assets/` because Metro's dev server shadows that prefix and
  // answered every one of them 404. Both must stay unauthenticated: a font
  // or a place photograph behind a 401 is the whole app sitting on LOADING.
  '/_expo/', '/assets/', '/icons/', '/islands/', '/vendor/', '/media/', '/shops/media/', '/shops/guide-photos/', '/community/media/',
  // A tap on a Local Picks card. The list is read before anybody signs up, and
  // a count of members only would tell a shop that almost nobody came.
  '/shops/picks/',
];
const PUBLIC_PATHS = new Set(['/', '/index.html', '/favicon.ico', '/metadata.json', '/health', '/config']);
const isPublicPath = (path: string): boolean =>
  PUBLIC_PATHS.has(path) || PUBLIC_PREFIXES.some((p) => path.startsWith(p));

app.use('*', async (c, next) => {
  // None of these should be handed a traveller account and a wallet.
  if (isPublicPath(c.req.path)) return next();

  const key = c.req.header('x-chivago-device-key');
  if (key !== undefined) {
    const resolved = resolveDevice(db, key);
    if (resolved === null) {
      return fail(c, 'UNAUTHENTICATED', 'This device is not signed in.', 401);
    }
    c.set('userId', resolved);
  } else if (!c.req.path.startsWith('/devices') && !c.req.path.startsWith('/account/claim')
             && !c.req.path.startsWith('/auth/')
             && !openIdentityAllowed()) {
    // Registering and claiming are how a device GETS a key, so they cannot
    // require one. Everything else must now prove who it is.
    return fail(c, 'UNAUTHENTICATED', 'Sign in on this device to continue.', 401);
  }

  if (c.req.path.startsWith('/auth/')) {
    return next();
  }

  const id = userId(c);
  db.prepare('INSERT OR IGNORE INTO users (id, display_name, created_at) VALUES (?,?,?)').run(
    id, UNNAMED, new Date().toISOString());
  ensureWallet(db, id);
  grantOpeningBalance(db, id);
  await next();
});

app.onError((err, c) => err instanceof ShopError ? fail(c, err.code, err.message, err.status) : handleError(c, err));

/*
  THE DOOR AN OWNER COMES IN BY.

  Three routes and no account between them. `GET` shows the facts we hold and
  says in the first line that the owner has not confirmed them. `POST` records
  a claim - a request, settled later by a person, because an automatic grant
  would turn "the owner confirmed this" into "somebody pressed a button".
  `POST /remove` takes the page down with no reason asked.

  Registered beside `/health` rather than in the console, because the console
  is for staff working a queue and this is for a stranger holding a phone.
*/
app.get('/claim/:id', (c) => {
  const listing = claimListing(db, c.req.param('id'));
  if (!listing) return c.text('ไม่พบหน้านี้ · No such page', 404);
  return c.html(claimPage({ listing }));
});

app.post('/claim/:id', async (c) => {
  const id = c.req.param('id');
  const listing = claimListing(db, id);
  if (!listing) return c.text('ไม่พบหน้านี้ · No such page', 404);
  const form = await c.req.parseBody();
  try {
    askToClaim(db, id, {
      // The page promises to ring the number on the map, so a number sent in its place is ignored.
      contact: listing.phone ? firstNumber(listing.phone) : shortText(form.contact),
      note: shortText(form.note) || null,
    });
  } catch (err) {
    if (!(err instanceof ListingRefused)) throw err;
    return c.html(claimPage({ listing, problem: err.refusal.message }), 400);
  }
  return c.html(claimPage({ listing, sent: true }));
});

/*
  No approval step, by design. A right to have the page gone that needs
  somebody's permission is not a right, and the row is kept so the next
  seeding run knows not to put it back.
*/
app.post('/claim/:id/remove', async (c) => {
  const id = c.req.param('id');
  const listing = claimListing(db, id);
  if (!listing) return c.text('ไม่พบหน้านี้ · No such page', 404);
  // Once a person has confirmed the owner, a stranger with the link cannot take their page down.
  if (listing.claim_state === 'claimed') {
    return c.html(claimPage({ listing, problem: OWNER_HOLDS_THIS_PAGE }), 403);
  }
  const form = await c.req.parseBody();
  requestRemoval(db, id, shortText(form.reason));
  return c.html(claimPage({ listing: claimListing(db, id)! }));
});

app.get('/health', (c) => ok(c, { status: 'up', time: new Date().toISOString() }));

// ---------------------------------------------------------------------------
// Community feed
// ---------------------------------------------------------------------------

app.get('/community/feed', (c) => ok(c, {
  posts: listCommunityFeed(db, userId(c), num(c.req.query('limit'), 30)),
}));

app.post('/community/posts', async (c) => {
  if (!(c.req.header('content-type') ?? '').includes('multipart/form-data')) {
    return fail(c, 'MULTIPART_REQUIRED', 'Send the post as multipart/form-data.');
  }
  const form = await boundedForm(c, COMMUNITY_MEDIA_MAX_BYTES + COMMUNITY_COVER_MAX_BYTES + 128 * 1024);
  const body = form.get('body');
  const placeId = form.get('placeId');
  const sound = form.get('sound');
  const bytesOf = async (part: unknown) => (part instanceof File ? Buffer.from(await part.arrayBuffer()) : null);
  return ok(c, await createCommunityPost(db, userId(c), {
    body: typeof body === 'string' ? body : '',
    media: await bytesOf(form.get('file')),
    cover: await bytesOf(form.get('cover')),
    placeId: typeof placeId === 'string' ? placeId : null,
    sound: typeof sound === 'string' ? sound : null,
  }));
});

app.delete('/community/posts/:id', (c) => {
  deleteOwnPost(db, c.req.param('id'), userId(c));
  return ok(c, { deleted: true });
});

app.post('/community/posts/:id/save', (c) =>
  ok(c, toggleSave(db, c.req.param('id'), userId(c))));

app.post('/community/posts/:id/report', async (c) => {
  const body: { reason?: unknown } = await c.req.json<{ reason?: unknown }>().catch(() => ({}));
  reportPost(db, c.req.param('id'), userId(c), typeof body.reason === 'string' ? body.reason : '');
  return ok(c, { reported: true });
});

/** The clips, newest first: everybody's, the ones you follow, the ones you saved, or one person's. */
app.get('/community/clips', (c) => {
  const tab = c.req.query('tab');
  return ok(c, listClips(db, userId(c), {
    tab: isClipTab(tab) ? tab : 'latest',
    author: c.req.query('author') ?? null,
    before: c.req.query('before') ?? null,
    limit: num(c.req.query('limit'), 8),
  }));
});

app.get('/community/clips/:id', (c) => ok(c, clipById(db, userId(c), c.req.param('id'))));

/** The clip sounds most filmed to lately, for the camera's sound panel. */
app.get('/community/sounds', (c) => ok(c, { sounds: popularSounds(db, userId(c)) }));

app.get('/community/authors/:id', (c) => ok(c, clipAuthor(db, userId(c), c.req.param('id'))));

app.post('/community/authors/:id/follow', (c) =>
  ok(c, toggleFollow(db, c.req.param('id'), userId(c))));

app.post('/community/posts/:id/like', (c) =>
  ok(c, toggleCommunityLike(db, c.req.param('id'), userId(c))));

app.post('/community/posts/:id/comments', async (c) => {
  const body: { body?: unknown } = await c.req.json<{ body?: unknown }>().catch(() => ({}));
  return ok(c, addCommunityComment(
    db, c.req.param('id'), userId(c), typeof body.body === 'string' ? body.body : '',
  ));
});

app.post('/community/posts/:id/share', (c) =>
  ok(c, { shareCount: recordCommunityShare(db, c.req.param('id')) }));

for (const [path, which] of [['/community/media/:id', 'media'], ['/community/media/:id/cover', 'cover']] as const) {
  app.get(path, async (c) => {
    const id = c.req.param('id') ?? '';
    const source = locateCommunityMedia(db, id, which);
    const sent = source ? await sendMedia(c, source, `"${id}-${which}"`) : null;
    if (source && !sent) console.error('[chivago] community: object missing from the store', source.key);
    return sent ?? fail(c, 'NOT_FOUND', 'This media is no longer available.', 404);
  });
}

// ---------------------------------------------------------------------------
// Accounts
//
// No password and no email anywhere below. A device is handed a random key
// once, and a person moves their account to a second phone by reading eight
// characters off the first. The least personal data is the safest amount, and
// a credential that was never collected cannot leak.
// ---------------------------------------------------------------------------

/**
 * How many registrations one address may make per rolling hour.
 *
 * An opening balance is real money the moment a marketplace accepts it, and
 * the first version of this route granted one to anybody who asked, as often
 * as they asked: minting accounts was minting vouchers. The limit is per
 * client address because that is the only handle an unauthenticated request
 * has. It is generous - a family registering four phones on one hotel wifi
 * fits with room to spare - and a script does not.
 */
/**
 * How many new accounts one address may open in an hour. ZERO MEANS NO LIMIT.
 *
 * Read at call time rather than at import, so a deployment can change it
 * without a rebuild and so a test can set it either way.
 *
 * Zero is the right setting for an event, and only there. A hundred people
 * on one hall's wifi share one address, so any per-address limit refuses the
 * back half of the room - which at a pitch looks exactly like the app being
 * broken. It is safe to turn off HERE because the opening balance on this
 * deployment is zero (fly.toml), so minting an account mints nothing; on a
 * deployment that hands out points, a script minting accounts is a script
 * minting vouchers and this must stay switched on.
 */
const registrationsPerHour = (): number => {
  const raw = Number(process.env.CHIVAGO_REGISTRATIONS_PER_HOUR ?? 10);
  return Number.isFinite(raw) && raw >= 0 ? raw : 10;
};
const REGISTRATION_WINDOW_MS = 60 * 60 * 1000;
const registrations = new Map<string, number[]>();

/** True if this address may register now; records the attempt if so. */
export function allowRegistration(address: string, now = Date.now()): boolean {
  const limit = registrationsPerHour();
  // No limit at all, and nothing recorded either: a room of five hundred
  // people would otherwise fill a map with timestamps nobody reads.
  if (limit === 0) return true;
  const recent = (registrations.get(address) ?? []).filter((t) => now - t < REGISTRATION_WINDOW_MS);
  if (recent.length >= limit) {
    registrations.set(address, recent);
    return false;
  }
  recent.push(now);
  registrations.set(address, recent);
  return true;
}

/** Test seam: forget every address. */
export const __resetRegistrationsForTests = (): void => { registrations.clear(); };

/**
 * A new traveller on a new phone.
 *
 * Unauthenticated by necessity: this is how a device gets its first key.
 * Rate-limited per address (above), because it hands out an opening balance
 * and "a script can mint accounts" turned out to mean "a script can mint
 * vouchers". The limit is a speed bump, not a wall: a pool of addresses
 * defeats it, and the production answer is `CHIVAGO_OPENING_GREEN=0` and
 * `CHIVAGO_OPENING_TRIP=0` in the deployment, which fly.toml now sets.
 */
app.post('/devices', async (c) => {
  if (!allowRegistration(clientAddress(c))) {
    return fail(c, 'TOO_MANY_REGISTRATIONS', 'Too many new accounts from this connection. Try again in an hour.', 429);
  }
  const body = await c.req.json<{ displayName?: string; label?: string; locale?: string }>()
    .catch(() => ({} as { displayName?: string; label?: string; locale?: string }));

  const created = registerAccountDevice(db, {
    displayName: body.displayName?.trim() || undefined,
    label: body.label?.trim() || undefined,
    locale: isLang(body.locale) ? body.locale : 'en',
  });
  ensureWallet(db, created.userId);
  grantOpeningBalance(db, created.userId);

  // The key is returned HERE and never again. Only its hash is stored.
  return ok(c, created);
});

/**
 * Real database user registration.
 */
/*
  Signing in with LINE (line-auth.ts, line-identity.ts).

  Two routes and no new secret-passing scheme. `/auth/line` sends the browser
  to LINE with a state and a nonce in a short-lived cookie; the callback checks
  both, asks LINE to verify its own id_token, and then hands the browser an
  ORDINARY LINK CODE in the URL fragment. The page claims it through
  `/account/claim`, which is how every other second device already gets a key.

  A fragment, not a query string: fragments are never sent to a server, so the
  code stays out of access logs and `Referer` headers.

  With no channel configured both routes answer 404, exactly as if LINE login
  had not been built.
*/
app.get('/auth/line', (c) => {
  const cfg = lineConfig();
  if (!cfg) return fail(c, 'NOT_FOUND', 'LINE sign-in is not set up on this server', 404);
  // Only ever back to this app. An open redirect on a login route hands a
  // phisher a link that starts on the real domain.
  const round = startRound(nextFrom(c.req.query('next')));
  c.header('set-cookie', [
    `${LINE_OAUTH_COOKIE}=${encodeURIComponent(packRound(round))}`,
    'Path=/auth/line', 'HttpOnly', 'SameSite=Lax', 'Secure',
    `Max-Age=${Math.floor(OAUTH_TTL_MS / 1000)}`,
  ].join('; '));
  c.header('cache-control', 'no-store');
  return c.redirect(authorizeUrl(cfg, round), 302);
});

app.get('/auth/line/callback', async (c) => {
  const cfg = lineConfig();
  if (!cfg) return fail(c, 'NOT_FOUND', 'LINE sign-in is not set up on this server', 404);

  const round = unpackRound(
    (() => {
      const v = readCookie(c.req.header('cookie'), LINE_OAUTH_COOKIE);
      try { return v === undefined ? undefined : decodeURIComponent(v); } catch { return undefined; }
    })(),
  );
  // The cookie is spent whatever happens next, so a failed round cannot be replayed.
  c.header('set-cookie', `${LINE_OAUTH_COOKIE}=; Path=/auth/line; HttpOnly; SameSite=Lax; Secure; Max-Age=0`);
  c.header('cache-control', 'no-store');

  const back = (reason: string) => c.redirect(`${round?.next ?? '/'}#line=${reason}`, 302);

  // LINE says no when the traveller cancels. That is not an error to shout about.
  if (c.req.query('error')) return back('cancelled');
  const code = c.req.query('code');
  const state = c.req.query('state');
  if (!round || !code || !state || !sameToken(state, round.state)) return back('expired');

  let sub: string | null = null;
  try {
    sub = await lineSubFor(cfg, code, round);
  } catch (e) {
    console.warn(`[line] ${e instanceof Error ? e.message : String(e)}`);
    return back('failed');
  }
  if (!sub) return back('failed');

  const deviceUserId = resolveDevice(db, c.req.header('x-chivago-device-key'));
  const seen = resolveLineSignIn(db, sub, deviceUserId, () => registerAccountDevice(db).userId);
  if (seen.outcome === 'clash' || !seen.userId) return back('clash');

  // The same single-use, ten-minute code the second-phone flow already uses.
  return back(`ok.${issueLinkCode(db, seen.userId)}.${seen.outcome}`);
});

/*
  Signing in with Google (google-auth.ts, google-identity.ts). The LINE round
  trip above, step for step, with its own cookie and its own fragment key so
  a LINE round and a Google round in two tabs cannot read each other's state.

  ONE DIFFERENCE, on purpose. When Google is not configured, `/auth/google`
  sends the browser back to the app with `#google=unavailable` instead of
  answering 404. LINE's 404 is reached by nobody; this one would be reached by
  every traveller who taps the button before the client is set up, and they
  would land on a page of JSON. The callback still 404s: nobody reaches it
  without having been sent to Google first.
*/
app.get('/auth/google', (c) => {
  const next = nextFrom(c.req.query('next'));
  const cfg = googleConfig();
  c.header('cache-control', 'no-store');
  if (!cfg) return c.redirect(`${next}#google=unavailable`, 302);
  const round = startRound(next);
  c.header('set-cookie', [
    `${GOOGLE_OAUTH_COOKIE}=${encodeURIComponent(packRound(round))}`,
    'Path=/auth/google', 'HttpOnly', 'SameSite=Lax', 'Secure',
    `Max-Age=${Math.floor(OAUTH_TTL_MS / 1000)}`,
  ].join('; '));
  return c.redirect(googleAuthorizeUrl(cfg, round), 302);
});

app.get('/auth/google/callback', async (c) => {
  const cfg = googleConfig();
  if (!cfg) return fail(c, 'NOT_FOUND', 'Google sign-in is not set up on this server', 404);

  const round = unpackRound(
    (() => {
      const v = readCookie(c.req.header('cookie'), GOOGLE_OAUTH_COOKIE);
      try { return v === undefined ? undefined : decodeURIComponent(v); } catch { return undefined; }
    })(),
  );
  // Spent whatever happens next, so a failed round cannot be replayed.
  c.header('set-cookie', `${GOOGLE_OAUTH_COOKIE}=; Path=/auth/google; HttpOnly; SameSite=Lax; Secure; Max-Age=0`);
  c.header('cache-control', 'no-store');

  const back = (reason: string) => c.redirect(`${round?.next ?? '/'}#google=${reason}`, 302);

  if (c.req.query('error')) return back('cancelled');
  const code = c.req.query('code');
  const state = c.req.query('state');
  if (!round || !code || !state || !sameToken(state, round.state)) return back('expired');

  let sub: string | null = null;
  try {
    sub = await googleSubFor(cfg, code, round);
  } catch (e) {
    console.warn(`[google] ${e instanceof Error ? e.message : String(e)}`);
    return back('failed');
  }
  if (!sub) return back('failed');

  const deviceUserId = resolveDevice(db, c.req.header('x-chivago-device-key'));
  const seen = resolveGoogleSignIn(db, sub, deviceUserId, () => registerAccountDevice(db).userId);
  if (seen.outcome === 'clash' || !seen.userId) return back('clash');

  return back(`ok.${issueLinkCode(db, seen.userId)}.${seen.outcome}`);
});

/** Connecting an Instagram account, and sending a Spark to its story. Not a sign-in: see instagram-auth.ts. */
instagramRoutes(app, () => db);

/** Music from Epidemic Sound to film to. Off unless the owner switches it on: see community-music.ts. */
musicRoutes(app, () => db);

app.post('/auth/register', async (c) => {
  if (!allowRegistration(clientAddress(c))) {
    return fail(c, 'TOO_MANY_REGISTRATIONS', 'Too many registration attempts. Please try again later.', 429);
  }

  const body = await c.req.json<{
    fullName?: string;
    email?: string;
    phone?: string;
    password?: string;
    accountType?: 'traveller' | 'operator';
    businessName?: string;
    businessType?: 'accommodation' | 'restaurant' | 'tour' | 'transport' | 'retail' | 'activity' | 'other';
    locale?: 'th' | 'en';
  }>().catch(() => ({} as {
    fullName?: string;
    email?: string;
    phone?: string;
    password?: string;
    accountType?: 'traveller' | 'operator';
    businessName?: string;
    businessType?: 'accommodation' | 'restaurant' | 'tour' | 'transport' | 'retail' | 'activity' | 'other';
    locale?: 'th' | 'en';
  }));

  try {
    const result = registerUser(db, {
      fullName: body.fullName ?? '',
      email: body.email ?? '',
      phone: body.phone ?? '',
      password: body.password ?? '',
      accountType: body.accountType,
      businessName: body.businessName,
      businessType: body.businessType,
      locale: isLang(body.locale) ? body.locale : 'en',
    });
    return ok(c, result);
  } catch (err) {
    if (err instanceof UserAuthError) {
      return fail(c, err.code, err.message, err.status);
    }
    throw err;
  }
});

/**
 * Real database user login with email/phone and password.
 */
app.post('/auth/login', async (c) => {
  const body = await c.req.json<{
    identifier?: string;
    password?: string;
    label?: string;
    accountType?: 'traveller' | 'operator';
  }>().catch(() => ({} as {
    identifier?: string;
    password?: string;
    label?: string;
    accountType?: 'traveller' | 'operator';
  }));

  try {
    const result = loginUser(db, {
      identifier: body.identifier ?? '',
      password: body.password ?? '',
      label: body.label?.trim() || undefined,
      accountType: body.accountType,
    });
    return ok(c, result);
  } catch (err) {
    if (err instanceof UserAuthError) {
      return fail(c, err.code, err.message, err.status);
    }
    throw err;
  }
});

/** Who this device is signed in as, and which phones share the account. */
app.get('/account', (c) => {
  const uid = userId(c);
  // From `users`, which everybody has. Somebody who came in with LINE, with
  // Google or with nothing has no row in `user_accounts`.
  const userAccount = db.prepare(`
    SELECT a.id AS account_id, a.account_type, a.business_name, a.business_type, u.display_name, a.email, a.phone,
      p.bio, p.profile_photo_url,
      lower(substr(a.email, 1, instr(a.email, '@') - 1)) AS username
    FROM users u
    LEFT JOIN user_accounts a ON a.id = u.id
    LEFT JOIN profiles p ON p.user_id = u.id
    WHERE u.id = ?
  `).get(uid) as {
    account_id: string | null;
    account_type: string | null;
    business_name: string | null;
    business_type: 'accommodation' | 'restaurant' | 'tour' | 'transport' | 'retail' | 'activity' | 'other' | null;
    display_name: string;
    email: string | null;
    phone: string | null;
    username: string | null;
    bio: string | null;
    profile_photo_url: string | null;
  } | undefined;

  return ok(c, {
    userId: uid,
    accountType: (userAccount?.account_type ?? 'traveller') as 'traveller' | 'operator',
    businessName: userAccount?.business_name ?? null,
    businessType: userAccount?.business_type ?? null,
    fullName: userAccount?.account_id ? userAccount.display_name : null,
    /** The name other people see, or null while nobody has chosen one. */
    displayName: userAccount && userAccount.display_name !== UNNAMED ? userAccount.display_name : null,
    email: userAccount?.email ?? null,
    phone: userAccount?.phone ?? null,
    username: userAccount?.username ?? '',
    bio: userAccount?.bio ?? null,
    profilePhotoUrl: userAccount?.profile_photo_url ?? null,
    devices: devicesFor(db, uid, c.req.header('x-chivago-device-key')),
  });
});

app.post('/account/profile/photo', async (c) => {
  const contentType = c.req.header('content-type') ?? '';
  if (!contentType.includes('multipart/form-data')) return fail(c, 'MULTIPART_REQUIRED', 'Send the profile photo as multipart/form-data.', 400);
  const form = await boundedForm(c, 6 * 1024 * 1024);
  const file = form.get('photo');
  if (!(file instanceof File)) return fail(c, 'FILE_REQUIRED', 'เลือกรูปโปรไฟล์ก่อน', 400);
  if (!file.type.startsWith('image/')) return fail(c, 'INVALID_FILE', 'ไฟล์โปรไฟล์ต้องเป็นรูปภาพ', 415);
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length > 5 * 1024 * 1024) return fail(c, 'FILE_TOO_LARGE', 'รูปโปรไฟล์ต้องมีขนาดไม่เกิน 5MB', 413);
  const photo = `data:${file.type};base64,${bytes.toString('base64')}`;
  const uid = userId(c);
  db.prepare('INSERT INTO profiles (user_id, profile_photo_url) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET profile_photo_url = excluded.profile_photo_url').run(uid, photo);
  return ok(c, { profilePhotoUrl: photo });
});

/**
 * Only the name, and for every account. `PUT /account/profile` below also
 * takes an email and a phone number, which somebody who came in with LINE or
 * Google never gave.
 */
app.put('/account/name', async (c) => {
  const body = await c.req.json<{ name?: unknown } | null>().catch(() => null);
  const displayName = cleanDisplayName(body?.name);
  if (!displayName) return fail(c, 'NAME_INVALID', `ชื่อต้องยาว ${DISPLAY_NAME_MIN}–${DISPLAY_NAME_MAX} ตัวอักษร`, 400);
  db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(displayName, userId(c));
  return ok(c, { displayName });
});

app.put('/account/profile', async (c) => {
  const uid = userId(c);
  const account = db.prepare('SELECT account_type, business_name FROM user_accounts WHERE id = ?').get(uid) as { account_type: string; business_name: string | null } | undefined;
  if (!account) return fail(c, 'LOGIN_REQUIRED', 'เข้าสู่ระบบก่อนแก้ไขข้อมูล', 401);
  const body: { fullName?: string; businessName?: string; email?: string; phone?: string; bio?: string; profilePhotoUrl?: string | null } = await c.req.json<{ fullName?: string; businessName?: string; email?: string; phone?: string; bio?: string; profilePhotoUrl?: string | null }>().catch(() => ({} as { fullName?: string; businessName?: string; email?: string; phone?: string; bio?: string; profilePhotoUrl?: string | null }));
  const fullName = String(body.fullName ?? '').trim();
  const email = String(body.email ?? '').trim().toLowerCase();
  const phone = String(body.phone ?? '').trim().replace(/[-\s]/g, '');
  if (fullName.length < 2) return fail(c, 'NAME_INVALID', 'กรุณากรอกชื่อ-นามสกุล', 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(c, 'EMAIL_INVALID', 'รูปแบบอีเมลไม่ถูกต้อง', 400);
  if (!/^\+?[0-9]{8,15}$/.test(phone)) return fail(c, 'PHONE_INVALID', 'รูปแบบเบอร์โทรศัพท์ไม่ถูกต้อง', 400);
  const duplicate = db.prepare('SELECT id FROM user_accounts WHERE (lower(email) = ? OR phone = ?) AND id <> ?').get(email, phone, uid) as { id: string } | undefined;
  if (duplicate) return fail(c, 'CONTACT_EXISTS', 'อีเมลหรือเบอร์โทรนี้ถูกใช้งานแล้ว', 409);
  db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(fullName, uid);
  const businessName = String(body.businessName ?? '').trim();
  db.prepare('UPDATE user_accounts SET business_name = CASE WHEN account_type = \'operator\' AND ? <> \'\' THEN ? ELSE business_name END WHERE id = ?').run(businessName, businessName, uid);
  db.prepare('UPDATE user_accounts SET email = ?, phone = ?, updated_at = ? WHERE id = ?').run(email, phone, new Date().toISOString(), uid);
  db.prepare('INSERT INTO profiles (user_id, bio, profile_photo_url) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET bio = excluded.bio, profile_photo_url = COALESCE(excluded.profile_photo_url, profiles.profile_photo_url)').run(uid, body.bio?.trim() ?? null, body.profilePhotoUrl ?? null);
  const refreshed = db.prepare('SELECT account_type, business_name FROM user_accounts WHERE id = ?').get(uid) as { account_type: string; business_name: string | null };
  const profile = db.prepare('SELECT bio, profile_photo_url FROM profiles WHERE user_id = ?').get(uid) as { bio: string | null; profile_photo_url: string | null } | undefined;
  return ok(c, { userId: uid, accountType: refreshed.account_type as 'traveller' | 'operator', businessName: refreshed.business_name, fullName, email, phone, username: email.split('@')[0], bio: profile?.bio ?? null, profilePhotoUrl: profile?.profile_photo_url ?? null });
});

// A shop is owned by the signed-in operator account. The client never supplies owner_id.
app.get('/shops', (c) => {
  const q = c.req.query();
  if (q.area && !isAreaKey(q.area)) return fail(c, 'INVALID_AREA', 'ไม่พบพื้นที่นี้', 400);
  const minRating = q.minRating ? Number(q.minRating) : 0;
  if (!Number.isFinite(minRating) || minRating < 0 || minRating > 5) return fail(c, 'INVALID_RATING', 'คะแนนขั้นต่ำต้องเป็น 0–5', 400);
  const data = listShops(db, q, userId(c));
  return ok(c, data, { total: data.length });
});
/*
  Put a photograph in the object store, then run the write that records its
  key. The store is called first because it is async and a transaction is not;
  if the write then throws, the object belongs to no row and is removed, not
  left in R2 where nothing would ever find it again.
*/
async function storeThenRecord<T>(table: MediaTable, id: string, bytes: Uint8Array, record: (key: string) => T): Promise<T> {
  const key = await storeMedia(table, id, bytes);
  try {
    return record(key);
  } catch (err) {
    await blobStore().delete(key).catch((cleanup) => console.error('[chivago] media: orphan left in the object store', key, cleanup));
    throw err;
  }
}

/*
  A row that names an object the store no longer has answers 404. Logged,
  because "the database says it exists and R2 says it does not" is something
  an operator needs to hear about and a viewer cannot fix.
*/
async function servedMedia(stored: { bytes: Uint8Array | null; storage_key: string | null }): Promise<Uint8Array | null> {
  const bytes = await mediaBytes(stored);
  if (!bytes && stored.storage_key) console.error('[chivago] media: object missing from the store', stored.storage_key);
  return bytes;
}

app.get('/shops/media/:id', async (c) => {
  const media = row<{ mime_type: string; bytes: Uint8Array; storage_key: string | null; review_id: string | null }>(db.prepare(`SELECT m.mime_type,m.bytes,m.storage_key,m.review_id FROM local_shop_media m
    LEFT JOIN local_shop_reviews r ON r.id=m.review_id WHERE m.id=? AND (m.review_id IS NULL OR r.hidden_at IS NULL)`).get(c.req.param('id')));
  if (!media) return fail(c, 'NOT_FOUND', 'ไม่พบรูปภาพ', 404);
  const bytes = await servedMedia(media);
  if (!bytes) return fail(c, 'NOT_FOUND', 'ไม่พบรูปภาพ', 404);
  c.header('content-type', media.mime_type);
  c.header('cache-control', media.review_id ? 'no-store' : 'public, max-age=3600');
  c.header('x-content-type-options', 'nosniff');
  return c.body(Buffer.from(bytes));
});
app.get('/shops/guide-photos/:id', async (c) => {
  /* A guide profile photo is public while the guide profile is active. */
  const photo = row<{ mime_type: string; bytes: Uint8Array; storage_key: string | null; owner_id: string; active: number; guide_status: string }>(
    db.prepare(`SELECT p.mime_type, p.bytes, p.storage_key, s.owner_id, s.active, s.guide_status
      FROM local_guide_profile_photos p JOIN local_shops s ON s.id = p.shop_id WHERE p.id = ?`).get(c.req.param('id')),
  );
  if (!photo) return fail(c, 'NOT_FOUND', 'ไม่พบรูปโปรไฟล์', 404);
  /*
   * The key is resolved here rather than read from the context, because this
   * is a public path: the auth middleware returns early on those, so it never
   * sets `userId`, and `userId(c)` would fall back to 'demo-user' and match
   * nobody. An owner looking at their own pending profile would have been
   * refused their own photograph.
   */
  const key = c.req.header('x-chivago-device-key');
  const viewer = key === undefined ? null : resolveDevice(db, key);
  if (!photo.active && photo.owner_id !== viewer) {
    return fail(c, 'NOT_FOUND', 'ไม่พบรูปโปรไฟล์', 404);
  }
  const bytes = await servedMedia(photo);
  if (!bytes) return fail(c, 'NOT_FOUND', 'ไม่พบรูปโปรไฟล์', 404);
  c.header('content-type', photo.mime_type);
  c.header('cache-control', 'no-store');
  c.header('x-content-type-options', 'nosniff');
  return c.body(Buffer.from(bytes));
});
app.get('/shops/:id', (c) => {
  const shop = getShop(db, c.req.param('id'), userId(c));
  if (!shop) return fail(c, 'NOT_FOUND', 'ไม่พบร้านค้า', 404);
  /*
    The owner refreshing their own listing is not a visitor. Counting it is how
    a statistics panel starts lying to the person who trusts it most.
  */
  if (!shop.owner) recordShopEvent(db, c.req.param('id'), 'view');
  return ok(c, shop);
});
app.get('/shops/:id/accommodation', (c) => {
  try {
    return ok(c, publicAccommodationCatalogByShop(db, c.req.param('id'), {
      checkIn: c.req.query('checkIn'), checkOut: c.req.query('checkOut'),
    }));
  } catch (err) {
    if (err instanceof AccommodationNotFound) return fail(c, 'NOT_FOUND', err.message, 404);
    if (err instanceof InvalidAccommodation) return fail(c, 'INVALID_STAY', err.message, 400);
    throw err;
  }
});
app.post('/shops/:id/tap', async (c) => {
  const body = await c.req.json<{ kind?: unknown }>().catch(() => ({ kind: undefined }));
  recordShopTap(db, c.req.param('id'), body.kind, userId(c));
  return ok(c, { counted: true });
});
/*
  A tap on a Local Picks card. The path is public, so nobody has looked at the
  device key yet: it is read here only to leave out an owner trying their own
  button, and a missing or stale one still counts as a visitor.
*/
app.post('/shops/picks/:id/tap', async (c) => {
  const address = clientAddress(c);
  const tooMany = () => fail(c, 'RATE_LIMITED', 'Too many taps. Try again later.', 429);
  if (!localPickTapRateLimit.take(address)) return tooMany();
  const pickId = c.req.param('id');
  const body = await boundedJson(c, 1024).catch(() => null) as { kind?: unknown } | null;
  const tap = localPickTap(pickId, body?.kind);
  if (!localPickButtonRateLimit.take(`${address} ${tap.pickId} ${tap.kind}`)) return tooMany();
  recordLocalPickTap(db, tap, resolveDevice(db, c.req.header('x-chivago-device-key')));
  return ok(c, { counted: true });
});
/* The card's numbers beside the profile's, never added to them: `shopStats` has already refused everybody but the owner. */
app.get('/shops/:id/stats', (c) => {
  const shopId = c.req.param('id');
  return ok(c, {
    ...shopStats(db, userId(c), shopId),
    localPicks: localPickTapsForShop(db, shopId),
    questCoupons: shopQuestCoupons(db, shopId),
  });
});
app.post('/shops', async (c) => ok(c, saveShop(db, userId(c), await c.req.json<Record<string, unknown>>().catch(() => ({})))));
app.put('/shops/:id', async (c) => ok(c, saveShop(db, userId(c), await c.req.json<Record<string, unknown>>().catch(() => ({})), c.req.param('id'))));
app.delete('/shops/:id', (c) => { deleteShop(db, userId(c), c.req.param('id')); return ok(c, { deleted: true }); });
app.post('/shops/:id/guide-document', async (c) => {
  const shopId = c.req.param('id');
  ownedShop(db, userId(c), shopId);
  const shop = row<{ service_type: string }>(db.prepare('SELECT service_type FROM local_shops WHERE id=?').get(shopId));
  if (shop?.service_type !== 'guide') return fail(c, 'GUIDE_PROFILE_REQUIRED', 'เอกสารนี้ใช้ได้กับโปรไฟล์ไกด์เท่านั้น', 400);
  if (!(c.req.header('content-type') ?? '').includes('multipart/form-data')) return fail(c, 'MULTIPART_REQUIRED', 'ส่งเอกสารแบบ multipart', 400);
  const form = await boundedForm(c, 5 * 1024 * 1024 + 64 * 1024);
  const file = form.get('photo');
  if (!(file instanceof File)) return fail(c, 'DOCUMENT_REQUIRED', 'กรุณาเลือกภาพใบอนุญาตมัคคุเทศก์', 400);
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? 'image/jpeg'
    : bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png'
      : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp' : null;
  if (!mime || bytes.length > 5 * 1024 * 1024) return fail(c, 'INVALID_DOCUMENT', 'ใช้ไฟล์ JPG, PNG หรือ WebP ไม่เกิน 5MB', 415);
  const id = randomUUID();
  await storeThenRecord('local_guide_documents', id, bytes, (key) => transact(db, () => {
    db.prepare("INSERT INTO local_guide_documents(id,shop_id,mime_type,bytes,storage_key,uploaded_at) VALUES(?,?,?,x'',?,?) ON CONFLICT(shop_id) DO UPDATE SET id=excluded.id,mime_type=excluded.mime_type,bytes=excluded.bytes,storage_key=excluded.storage_key,uploaded_at=excluded.uploaded_at")
      .run(id, shopId, mime, key, new Date().toISOString());
    db.prepare("UPDATE local_shops SET guide_status='pending',guide_reviewed_at=NULL,guide_reviewed_by=NULL,updated_at=? WHERE id=?").run(new Date().toISOString(), shopId);
  }));
  return ok(c, { uploaded: true, reviewStatus: 'pending' });
});
app.post('/shops/:id/guide-photo', async (c) => {
  const shopId = c.req.param('id');
  ownedShop(db, userId(c), shopId);
  const shop = row<{ service_type: string }>(db.prepare('SELECT service_type FROM local_shops WHERE id=?').get(shopId));
  if (shop?.service_type !== 'guide') return fail(c, 'GUIDE_PROFILE_REQUIRED', 'รูปโปรไฟล์ใช้ได้กับไกด์เท่านั้น', 400);
  if (!(c.req.header('content-type') ?? '').includes('multipart/form-data')) return fail(c, 'MULTIPART_REQUIRED', 'ส่งรูปภาพแบบ multipart', 400);
  const form = await boundedForm(c, 5 * 1024 * 1024 + 64 * 1024);
  const file = form.get('photo');
  if (!(file instanceof File)) return fail(c, 'PHOTO_REQUIRED', 'เลือกรูปโปรไฟล์ก่อน', 400);
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? 'image/jpeg'
    : bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png'
      : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp' : null;
  if (!mime || bytes.length > 5 * 1024 * 1024) return fail(c, 'INVALID_PHOTO', 'ใช้ไฟล์ JPG, PNG หรือ WebP ไม่เกิน 5MB', 415);
  const id = randomUUID();
  const now = new Date().toISOString();
  await storeThenRecord('local_guide_profile_photos', id, bytes, (key) => transact(db, () => {
    db.prepare("INSERT INTO local_guide_profile_photos(id,shop_id,mime_type,bytes,storage_key,uploaded_at) VALUES(?,?,?,x'',?,?) ON CONFLICT(shop_id) DO UPDATE SET id=excluded.id,mime_type=excluded.mime_type,bytes=excluded.bytes,storage_key=excluded.storage_key,uploaded_at=excluded.uploaded_at")
      .run(id, shopId, mime, key, now);
    db.prepare("UPDATE local_shops SET guide_status='pending',guide_reviewed_at=NULL,guide_reviewed_by=NULL,updated_at=? WHERE id=?").run(now, shopId);
  }));
  return ok(c, { id, url: `/shops/guide-photos/${id}` });
});
app.delete('/shops/:id/guide-photo', (c) => {
  const shopId = c.req.param('id');
  ownedShop(db, userId(c), shopId);
  const now = new Date().toISOString();
  transact(db, () => {
    db.prepare('DELETE FROM local_guide_profile_photos WHERE shop_id=?').run(shopId);
    db.prepare("UPDATE local_shops SET guide_status='pending',guide_reviewed_at=NULL,guide_reviewed_by=NULL,updated_at=? WHERE id=? AND service_type='guide'").run(now, shopId);
  });
  return ok(c, { deleted: true });
});
app.post('/shops/:id/images', async (c) => {
  const shopId = c.req.param('id');
  const kind = c.req.query('kind');
  const reviewId = kind === 'review'
    ? row<{ id: string }>(db.prepare('SELECT id FROM local_shop_reviews WHERE shop_id=? AND user_id=?').get(shopId, userId(c)))?.id
    : null;
  if (kind === 'review' && !reviewId) return fail(c, 'REVIEW_REQUIRED', 'เขียนรีวิวก่อนเพิ่มรูป', 403);
  if (kind !== 'review') {
    ownedShop(db, userId(c), shopId);
    if (kind !== 'cover' && kind !== 'interior') return fail(c, 'INVALID_KIND', 'ชนิดรูปภาพไม่ถูกต้อง', 400);
  }
  if (!(c.req.header('content-type') ?? '').includes('multipart/form-data')) return fail(c, 'MULTIPART_REQUIRED', 'ส่งรูปภาพแบบ multipart', 400);
  const form = await boundedForm(c, 5 * 1024 * 1024 + 64 * 1024);
  const file = form.get('photo');
  if (!(file instanceof File)) return fail(c, 'PHOTO_REQUIRED', 'เลือกรูปภาพก่อน', 400);
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? 'image/jpeg'
    : bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png'
      : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp' : null;
  if (!mime || bytes.length > 5 * 1024 * 1024) return fail(c, 'INVALID_PHOTO', 'ใช้ไฟล์ JPG, PNG หรือ WebP ไม่เกิน 5MB', 415);
  if (kind === 'interior') {
    const count = row<{ count: number }>(db.prepare("SELECT COUNT(*) AS count FROM local_shop_media WHERE shop_id=? AND kind='interior'").get(shopId))?.count ?? 0;
    if (count >= 12) return fail(c, 'PHOTO_LIMIT', 'รูปภายในร้านได้สูงสุด 12 รูป', 400);
  }
  const id = randomUUID();
  await storeThenRecord('local_shop_media', id, bytes, (key) => transact(db, () => {
    if (kind === 'cover' || kind === 'review') db.prepare('DELETE FROM local_shop_media WHERE shop_id=? AND kind=? AND review_id IS ?').run(shopId, kind, reviewId ?? null);
    db.prepare("INSERT INTO local_shop_media(id,shop_id,review_id,kind,mime_type,bytes,storage_key,created_at) VALUES(?,?,?,?,?,x'',?,?)")
      .run(id, shopId, reviewId ?? null, kind ?? '', mime, key, new Date().toISOString());
  }));
  return ok(c, { id, url: `/shops/media/${id}` });
});
app.delete('/shops/:id/images/:imageId', (c) => {
  const shopId = c.req.param('id');
  const media = row<{ review_id: string | null }>(db.prepare('SELECT review_id FROM local_shop_media WHERE id=? AND shop_id=?').get(c.req.param('imageId'), shopId));
  if (!media) return fail(c, 'NOT_FOUND', 'ไม่พบรูปภาพ', 404);
  if (media.review_id) {
    if (!row(db.prepare('SELECT 1 FROM local_shop_reviews WHERE id=? AND user_id=?').get(media.review_id, userId(c))))
      return fail(c, 'FORBIDDEN', 'ลบได้เฉพาะรูปรีวิวของตนเอง', 403);
  } else ownedShop(db, userId(c), shopId);
  db.prepare('DELETE FROM local_shop_media WHERE id=?').run(c.req.param('imageId'));
  return ok(c, { deleted: true });
});
/*
  A shop's rewards, and its counter (shop-reward-service.ts). The owner checks
  are inside the service, so a stranger gets the same 403 or 404 from every
  door. The voucher routes take the code the traveller shows, typed or read
  off the QR.
*/
app.get('/shops/:id/rewards', (c) => ok(c, listShopRewards(db, userId(c), c.req.param('id'))));
app.post('/shops/:id/rewards', async (c) => ok(c, saveShopReward(
  db, userId(c), c.req.param('id'), await c.req.json<Record<string, unknown>>().catch(() => ({})),
)));
app.put('/shops/:id/rewards/:rewardId', async (c) => ok(c, saveShopReward(
  db, userId(c), c.req.param('id'), await c.req.json<Record<string, unknown>>().catch(() => ({})), c.req.param('rewardId'),
)));
app.get('/shops/:id/vouchers/:code', (c) => ok(c, previewShopVoucher(db, userId(c), c.req.param('id'), c.req.param('code'))));
app.post('/shops/:id/vouchers/:code/redeem', (c) => ok(c, redeemShopVoucher(db, userId(c), c.req.param('id'), c.req.param('code'))));
app.get('/shops/:id/reviews', (c) => ok(c, listShopReviews(db, c.req.param('id'), c.req.query('cursor'), userId(c))));
app.get('/shops/:id/reviews/mine', (c) => ok(c, { review: ownReview(db, c.req.param('id'), userId(c)) }));
app.put('/shops/:id/reviews/mine', async (c) => {
  const body = await c.req.json<{ rating?: unknown; body?: unknown }>().catch(() => ({} as { rating?: unknown; body?: unknown }));
  return ok(c, { id: saveShopReview(db, userId(c), c.req.param('id'), body.rating, body.body) });
});
app.delete('/shops/:id/reviews/mine', (c) => ok(c, { deleted: deleteShopReview(db, userId(c), c.req.param('id')) }));
app.put('/shops/:id/reviews/:reviewId/reply', async (c) => {
  const body = await c.req.json<{ reply?: unknown }>().catch(() => ({} as { reply?: unknown }));
  replyReview(db, userId(c), c.req.param('id'), c.req.param('reviewId'), body.reply);
  return ok(c, { replied: true });
});
app.post('/shops/:id/reviews/:reviewId/reports', async (c) => {
  const body = await c.req.json<{ reason?: unknown }>().catch(() => ({} as { reason?: unknown }));
  reportShopReview(db, userId(c), c.req.param('id'), c.req.param('reviewId'), body.reason);
  return ok(c, { reported: true });
});

/**
 * A code to put this account on another phone.
 *
 * Ten minutes, single use, and issuing a new one kills the old — so a person
 * tapping the button four times leaves one live credential, not four.
 */
/**
 * ONE SIGN-IN. An operator already signed in to the app gets a console session
 * for their own desk, so the console stops asking for a second set of
 * credentials nobody issued them.
 *
 * The app proved who this is with a device key; this turns that into the
 * cookie the console reads. Both are on one origin in development and in the
 * builds the API serves itself, which is what makes a cookie set here arrive
 * on the next navigation to /console.
 *
 * It mints nothing a person could not already reach from the app. The host is
 * theirs - created lazily by `stayHostFor` exactly as the stay desk creates
 * it - and `sessionForProvenHost` refuses any host carrying a staff role, so
 * the console's moderator and admin pages still need the key they always did.
 */
app.post('/account/console-session', (c) => {
  const uid = userId(c);

  let hostId: string;
  try {
    hostId = stayHostFor(db, uid);
  } catch (err) {
    // A traveller asking for an operator's desk. `stayHostFor` answers this
    // with the sentence the app should show, so it is passed straight on.
    if (err instanceof StayDeskRefused) return fail(c, err.code, err.message, err.status);
    throw err;
  }

  const name = row<{ display_name: string }>(
    db.prepare('SELECT display_name FROM users WHERE id = ?').get(uid),
  )?.display_name ?? null;

  const session = sessionForProvenHost(db, hostId, name);
  /*
    Refused rather than granted when the host carries a role this path must not
    hand out. The sentence says what to do about it instead of reporting a
    failure the operator cannot act on.
  */
  if (!session) {
    return fail(
      c,
      'CONSOLE_NEEDS_KEY',
      'บัญชีนี้มีสิทธิ์ทีมงาน เข้าคอนโซลด้วย Access Key ที่ /console/login',
      403,
    );
  }

  c.header('set-cookie', consoleSessionCookie(session));
  return ok(c, { hostId: session.hostId, hostName: session.hostName, expiresAt: session.expiresAt });
});

app.post('/account/link-code', (c) => {
  const code = issueLinkCode(db, userId(c));
  return ok(c, { code, expiresInMs: LINK_CODE_TTL_MS });
});

/**
 * Join this device to the account that issued the code.
 *
 * Unauthenticated, like registration, because the new phone has no key yet —
 * the CODE is the credential, which is why it is short-lived and single use.
 */
app.post('/account/claim', async (c) => {
  const body = await c.req.json<{ code?: string; label?: string }>()
    .catch(() => ({} as { code?: string; label?: string }));
  if (!body.code) return fail(c, 'CODE_REQUIRED', 'Enter the code shown on your other phone.');

  try {
    return ok(c, claimLinkCode(db, body.code, { label: body.label?.trim() || undefined }));
  } catch (err) {
    if (err instanceof LinkCodeRefused) {
      // Three different sentences, because they need three different actions.
      const said = {
        unknown: 'That code is not one of ours. Check the characters and try again.',
        expired: 'That code has expired. Ask your other phone for a new one.',
        used: 'That code has already been used. Ask your other phone for a new one.',
      }[err.reason];
      return fail(c, `LINK_${err.reason.toUpperCase()}`, said, 400);
    }
    throw err;
  }
});

/** Log out the phone that is asking, and only that one. See `logOutDevice`. */
app.post('/account/logout', async (c) => {
  const deviceKey = c.req.header('x-chivago-device-key');
  if (!deviceKey) return fail(c, 'UNAUTHENTICATED', 'This device is not signed in.', 401);
  const body = (await c.req.json().catch(() => null)) as { pushToken?: unknown } | null;
  logOutDevice(db, {
    userId: userId(c), deviceKey,
    pushToken: typeof body?.pushToken === 'string' ? body.pushToken : null,
  });
  return ok(c, { loggedOut: true });
});

/** Stop trusting a phone. Revoked rather than deleted, so the record survives. */
app.post('/account/devices/revoke', async (c) => {
  const body = await c.req.json<{ label?: string }>()
    .catch(() => ({} as { label?: string }));
  if (!body.label) return fail(c, 'LABEL_REQUIRED', 'Which phone should be removed?');
  const removed = revokeDevice(db, userId(c), body.label);
  if (removed === 0) return fail(c, 'NO_SUCH_DEVICE', 'No phone by that name is on this account.', 404);
  return ok(c, { removed });
});

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

app.get('/profile', (c) => ok(c, getProfile(db, userId(c))));

/**
 * Save the wellness profile.
 *
 * PDPA: consent is recorded WITH the notice version, so we can later prove what
 * the user actually agreed to - not merely that a box was ticked.
 */
app.put('/profile', async (c) => {
  const id = userId(c);
  const raw = (await c.req.json().catch(() => null)) as unknown;
  if (!raw || typeof raw !== 'object') return fail(c, 'INVALID_PROFILE', 'A profile is an object.');
  const body = raw as Partial<WellnessProfile> & { consentVersion?: unknown };
  const isStringList = (v: unknown): v is string[] =>
    Array.isArray(v) && v.every((x) => typeof x === 'string');
  if (body.purposes !== undefined && !isStringList(body.purposes)) {
    return fail(c, 'INVALID_PROFILE', 'purposes must be a list of keys.');
  }
  if (body.watch !== undefined && !isStringList(body.watch)) {
    return fail(c, 'INVALID_PROFILE', 'watch must be a list of keys.');
  }
  if (body.activity !== undefined && body.activity !== null && typeof body.activity !== 'string') {
    return fail(c, 'INVALID_PROFILE', 'activity must be a key or null.');
  }
  if (body.consentVersion !== undefined && typeof body.consentVersion !== 'string') {
    return fail(c, 'INVALID_PROFILE', 'consentVersion must be a string.');
  }
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO profiles (user_id, purposes, activity, watch, completed_at, consent_version, consented_at)
     VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(user_id) DO UPDATE SET
       purposes = excluded.purposes, activity = excluded.activity, watch = excluded.watch,
       completed_at = excluded.completed_at, consent_version = excluded.consent_version,
       consented_at = excluded.consented_at`,
  ).run(
    id,
    JSON.stringify(body.purposes ?? []),
    body.activity ?? null,
    JSON.stringify(body.watch ?? []),
    now,
    body.consentVersion ?? null,
    body.consentVersion ? now : null,
  );
  return ok(c, getProfile(db, id));
});

/**
 * PDPA right to erasure, behind the app's "Delete account" button. Not a
 * bare `DELETE FROM users`: that threw for anyone active in somebody else's
 * party. See account-deletion.ts.
 */
app.delete('/profile', (c) => {
  deleteAccount(db, userId(c));
  return ok(c, { deleted: true });
});

/** A self-declared faculty and year: read, said, and taken back. See core's student.ts. */
app.get('/campus/student', (c) => ok(c, { student: studentOf(db, userId(c)) }));
app.put('/campus/student', async (c) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  return ok(c, { student: saveStudent(db, userId(c), body, body?.consentVersion) });
});
app.delete('/campus/student', (c) => {
  forgetStudent(db, userId(c));
  return ok(c, { removed: true });
});

// ---------------------------------------------------------------------------
// Places
// ---------------------------------------------------------------------------

/**
 * A rider saw one.
 *
 * MUST BE DECLARED BELOW THE AUTHENTICATION MIDDLEWARE. Hono matches in
 * registration order, so a write registered above it never passes through
 * it: the first version of this sat beside the read route two hundred lines
 * up, every sighting was filed under the fallback account instead of the
 * rider who tapped, and the second rider at a stop therefore looked like the
 * first one pressing twice. Found by tapping it twice from two devices.
 *
 * Refusals are not errors: an unknown route is a 404 because the client asked
 * about something that does not exist, but a double-tap inside the
 * same-vehicle window comes back 200 with `recorded: false`, because nothing
 * went wrong - the app should simply show the same headway again rather than
 * a red message for a second press.
 */
app.post('/transit/:routeId/seen', async (c) => {
  const body = await c.req.json().catch(() => ({})) as { stopId?: unknown };
  if (typeof body.stopId !== 'string') return fail(c, 'BAD_REQUEST', 'stopId is required', 400);
  const result = reportSighting(db, {
    userId: userId(c), routeId: c.req.param('routeId'), stopId: body.stopId,
  });
  if (result.because === 'unknown-route') return fail(c, 'NOT_FOUND', 'No such route', 404);
  if (result.because === 'unknown-stop') return fail(c, 'NOT_FOUND', 'That stop is not on this route', 404);
  return ok(c, result);
});

/**
 * The food court's queue, read and reported.
 *
 * The sibling of `/transit/:routeId/seen` and answered the same way: a second
 * report from the same phone inside the window comes back 200 with
 * `recorded: false`, because nothing went wrong - the app shows the same
 * reading again rather than an error for a double tap.
 *
 * A place with no food court is a 404, not an empty reading: the two mean
 * different things, and an empty reading for a place that cannot be queued at
 * would read as "no queue right now".
 */
app.get('/places/:id/queue', (c) => {
  const placeId = c.req.param('id');
  if (!takesQueueReports(placeId)) return fail(c, 'NOT_FOUND', 'That place has no food court', 404);
  return ok(c, { queue: queueFor(db, placeId) });
});

app.post('/places/:id/queue', async (c) => {
  const body = await c.req.json().catch(() => ({})) as { level?: unknown };
  const result = reportQueue(db, { userId: userId(c), placeId: c.req.param('id'), level: body.level });
  if (result.because === 'unknown-place') return fail(c, 'NOT_FOUND', 'That place has no food court', 404);
  if (result.because === 'bad-level') return fail(c, 'BAD_REQUEST', 'level must be none, short or long', 400);
  return ok(c, result);
});

/**
 * What runs to this area, and what riders have said about it today.
 *
 * BELOW THE CORS MIDDLEWARE, like every route a browser calls. The first
 * version sat with the other `/areas/` routes a hundred lines up, above
 * `app.use('*', cors())` - Hono matches in registration order, so the reply
 * carried no allow-origin header, the web app's request failed before it
 * arrived, and the card simply never drew. `/areas/:key/monsters` survives up
 * there only because it sets the header by hand.
 *
 * It stays PUBLIC without doing anything: `/areas/` is a public prefix, so
 * the authentication middleware waves it through.
 *
 * The routes are seed content read from OpenStreetMap; the headway is the
 * only part this server computes, and it is computed from reports rather
 * than from a timetable, because nobody publishes one. The wording that
 * keeps those apart lives in core (`sayHeadway`), not here.
 */
app.get('/areas/:key/transit', (c) => {
  const key = c.req.param('key');
  if (!isAreaKey(key)) return fail(c, 'NOT_FOUND', 'No such area', 404);
  const routes = routesForArea(db, key);
  return ok(c, { routes, campus: routes.filter((r) => r.kind === 'campus') }, { total: routes.length });
});

/**
 * The boats to this area, and a seat held on one. CHV-30.
 *
 * BESIDE `/areas/:key/transit` ON PURPOSE, and below the CORS middleware for
 * the reason written above it. These are the same shape of answer - content
 * from the seed, plus the small part this server actually knows - and the
 * same discipline: the wording that keeps a stated sailing apart from a
 * remembered one lives in core (`sayDepartures`), never here.
 *
 * It answers an empty list for every area today, because nobody on this team
 * has stood at the Si Racha pier and written the sailings down yet
 * (docs/87-field-trip-18-20-dec-th.md). An empty list is the answer; a
 * plausible timetable would be a traveller missing the last boat.
 */
app.get('/areas/:key/boats', (c) => {
  const key = c.req.param('key');
  if (!isAreaKey(key)) return fail(c, 'NOT_FOUND', 'No such area', 404);
  const crossings = crossingsForArea(db, key);
  return ok(c, { crossings, piers: piersIn(key) }, { total: crossings.length });
});

/**
 * What sails on ONE named day, for the traveller planning a trip.
 *
 * The sibling of the route above, for the other question. That one answers
 * "what is the next boat"; this one answers "what sails on the 15th", which
 * is what somebody booking ahead actually asks.
 *
 * A date in the past is refused rather than answered with an empty list,
 * because those two look identical on a screen and only one of them is the
 * traveller's own typo. The ceiling is the same kind of honesty: past
 * `BOAT_DAYS_AHEAD` no operator has stated anything, and a far-off date
 * would come back empty in a way that reads as "no boats" rather than
 * "nobody has said yet".
 */
app.get('/areas/:key/boats/day', (c) => {
  const key = c.req.param('key');
  if (!isAreaKey(key)) return fail(c, 'NOT_FOUND', 'No such area', 404);

  const date = c.req.query('date') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(`${date}T05:00:00Z`).getTime())) {
    return fail(c, 'BAD_DATE', 'A date reads YYYY-MM-DD', 400);
  }

  const now = new Date();
  const today = islandDay(now);
  if (date < today) return fail(c, 'DAY_GONE', 'That day has passed', 400);

  const last = islandDay(new Date(now.getTime() + BOAT_DAYS_AHEAD * 86_400_000));
  if (date > last) return fail(c, 'DAY_TOO_FAR', `Nobody has stated sailings past ${last}`, 400);

  const crossings = crossingsOnDay(db, key, date, now);
  return ok(c, { date, crossings, piers: piersIn(key) }, { total: crossings.length });
});

/** This traveller's own held seats, newest first. */
app.get('/boats/holds', (c) => ok(c, { holds: holdsFor(db, userId(c)) }));

/** One answer per refusal, for the two routes that can hold a seat. */
function holdRefused(c: Context, because: HoldRefusal) {
  switch (because) {
    case 'unknown-crossing': return fail(c, 'NOT_FOUND', 'No such crossing', 404);
    case 'unknown-sailing': return fail(c, 'NOT_FOUND', 'That is not a stated sailing on this crossing', 404);
    case 'none-stated': return fail(c, 'NO_SAILING_STATED', 'No sailing has been stated for this crossing yet', 409);
    case 'not-that-day': return fail(c, 'BAD_REQUEST', 'That sailing does not run on that day', 400);
    case 'past': return fail(c, 'BAD_REQUEST', 'departDate must be today or later, and departTime HH:MM', 400);
    case 'bad-party': return fail(c, 'BAD_REQUEST', `seats must be a whole number from 1 to ${SEATS_PER_HOLD_MAX}`, 400);
    case 'full': return fail(c, 'SAILING_FULL', 'That sailing is full', 409);
    case 'hired': return fail(c, 'SAILING_HIRED', 'Somebody hired the whole boat for that sailing', 409);
    case 'already-held': return fail(c, 'ALREADY_HELD', 'You already hold seats on that sailing', 409);
    case 'bad-pay': return fail(c, 'BAD_PAY', 'This boat does not take that way of paying', 400);
    case 'bad-seats': return fail(c, 'BAD_REQUEST', 'seatIds must be different seats on this boat, no more than the party', 400);
    case 'seat-taken': return fail(c, 'SEAT_TAKEN', 'Somebody else picked one of those seats', 409);
  }
}

/**
 * Hold seats on a stated sailing.
 *
 * EVERY REFUSAL CARRIES THE WORDS, not just a code: the one that matters is
 * `full`, and on a boat nobody has counted it cannot happen - so a client
 * that rendered its own copy of these sentences would end up promising a
 * reserved seat on a request. `says` comes from core and the client shows it.
 *
 * 409 for `already-held`, because the traveller's own earlier hold is not a
 * bad request and not a missing thing - it is the state the server is in,
 * and the app should show that hold rather than an error.
 *
 * THREE CODES RATHER THAN ONE `CONFLICT`, and `test:scripts` is what asked:
 * every code the API answers with needs its own sentence in
 * `apps/mobile/src/i18n/api-errors.ts` or an untranslated code reaches
 * somebody as a raw string. One shared code would have forced one sentence
 * across "nobody has stated a sailing", "the boat is full" and "you already
 * hold seats" - three different things to be told, two of which are not the
 * traveller's mistake at all.
 */
app.post('/boats/:crossingId/holds', async (c) => {
  const body = await c.req.json().catch(() => ({})) as {
    departDate?: unknown; departTime?: unknown; seats?: unknown; pay?: unknown; seatIds?: unknown;
  };
  if (typeof body.departDate !== 'string' || typeof body.departTime !== 'string') {
    return fail(c, 'BAD_REQUEST', 'departDate and departTime are required', 400);
  }
  const result = holdSeats(db, {
    userId: userId(c),
    crossingId: c.req.param('crossingId'),
    departDate: body.departDate,
    departTime: body.departTime,
    seats: typeof body.seats === 'number' ? body.seats : 1,
    pay: body.pay,
    seatIds: body.seatIds,
  });
  return result.because === null ? ok(c, result) : holdRefused(c, result.because);
});

/**
 * Give the seats back.
 *
 * Somebody else's hold answers 404, the same as one that does not exist: the
 * service does not distinguish them and neither does this, because telling a
 * caller that a hold exists but is not theirs is an answer about another
 * person's travel.
 */
app.delete('/boats/holds/:holdId', (c) => {
  const result = cancelHold(db, { userId: userId(c), holdId: c.req.param('holdId') });
  if (result.because === 'unknown-hold') return fail(c, 'NOT_FOUND', 'No such hold', 404);
  if (result.because === 'already-confirmed') {
    return fail(c, 'ALREADY_CONFIRMED', 'The boat has confirmed this booking. Talk to the seller at the pier.', 409);
  }
  if (result.because === 'already-cancelled') return ok(c, result);
  return ok(c, result);
});

/*
  THE BOAT DESK: a boat owner registers their boat, and their seller confirms
  who paid (boat-desk-service.ts). No path takes a boat id: the account is the
  boat, so a seller can only ever see and confirm their own.
*/
const boatDeskFailure = (c: Context, err: unknown) => {
  if (!(err instanceof BoatDeskRefused)) return handleError(c, err);
  if (err.problems.length > 0) {
    return c.json({ ok: false, code: err.code, error: err.message, problems: err.problems }, err.status as 400);
  }
  return fail(c, err.code, err.message, err.status);
};

app.get('/boat-desk', (c) => {
  try { return ok(c, boatDesk(db, userId(c))); } catch (err) { return boatDeskFailure(c, err); }
});

app.put('/boat-desk/boat', async (c) => {
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  try { return ok(c, { boat: saveBoat(db, userId(c), body) }); } catch (err) { return boatDeskFailure(c, err); }
});

app.get('/boat-desk/bookings', (c) => {
  try { return ok(c, boatBookings(db, userId(c), c.req.query('date') || undefined)); } catch (err) { return boatDeskFailure(c, err); }
});

/** One tap on the seller's list. */
app.post('/boat-desk/bookings/:holdId/confirm', async (c) => {
  const body = await c.req.json().catch(() => ({})) as { method?: unknown };
  try {
    return ok(c, confirmBooking(db, userId(c), { holdId: c.req.param('holdId'), method: body.method }));
  } catch (err) { return boatDeskFailure(c, err); }
});

/** A scanned or typed ticket. */
app.post('/boat-desk/tickets', async (c) => {
  const body = await c.req.json().catch(() => ({})) as { ticket?: unknown; method?: unknown };
  if (typeof body.ticket !== 'string') return fail(c, 'BAD_REQUEST', 'ticket is required', 400);
  try {
    return ok(c, confirmBooking(db, userId(c), { ticket: body.ticket, method: body.method }));
  } catch (err) { return boatDeskFailure(c, err); }
});

/*
  A traveller talking to a boat (boat-chat-service.ts). The traveller's calls
  name the boat; the desk's calls never do - they resolve the caller's own
  boat, so a seller cannot open another boat's threads. A boat replies only
  where the traveller wrote first.
*/
const boatChatFailure = (c: Context, err: unknown) => {
  if (err instanceof BoatChatRefused) {
    if (err.problem) {
      return c.json({ ok: false, code: err.code, error: err.message, problem: err.problem }, err.status as 400);
    }
    return fail(c, err.code, err.message, err.status);
  }
  return boatDeskFailure(c, err);
};

/*
  ASKING FOR THE WHOLE BOAT (boat-charter-service.ts).

  The traveller's calls name the boat; the owner's never do - they resolve the
  caller's own boat, so nobody answers another boat's post.
*/
const charterFailure = (c: Context, err: unknown) => {
  if (err instanceof CharterRefused) return fail(c, err.code, err.message, err.status);
  throw err;
};

app.post('/boats/:boatId/charter', async (c) => {
  const body = await c.req.json<Record<string, unknown> | null>().catch(() => null) ?? {};
  try {
    return ok(c, askForBoat(db, userId(c), c.req.param('boatId'), body));
  } catch (err) { return charterFailure(c, err); }
});

app.get('/boats/charter', (c) => ok(c, { requests: askedBy(db, userId(c)) }));

app.delete('/boats/charter/:id', (c) => {
  try {
    return ok(c, withdrawAsk(db, userId(c), c.req.param('id')));
  } catch (err) { return charterFailure(c, err); }
});

app.get('/boat-desk/charter', (c) => {
  try {
    return ok(c, { requests: charterInbox(db, userId(c)) });
  } catch (err) { return charterFailure(c, err); }
});

app.post('/boat-desk/charter/:id', async (c) => {
  const body: { accept?: unknown; because?: unknown } = await c.req.json().catch(() => null) ?? {};
  if (typeof body.accept !== 'boolean') return fail(c, 'BAD_REQUEST', 'accept must be true or false', 400);
  try {
    return ok(c, decideAsk(db, userId(c), c.req.param('id'), { accept: body.accept, because: body.because }));
  } catch (err) { return charterFailure(c, err); }
});

/** Call off a hire this boat already said yes to. The traveller reads why. */
app.post('/boat-desk/charter/:id/cancel', async (c) => {
  const body: { because?: unknown } = await c.req.json().catch(() => null) ?? {};
  try {
    return ok(c, cancelHire(db, userId(c), c.req.param('id'), body.because));
  } catch (err) { return charterFailure(c, err); }
});

app.get('/boats/chats', (c) => {
  try { return ok(c, { chats: travellerChats(db, userId(c)) }); } catch (err) { return boatChatFailure(c, err); }
});

app.get('/boats/:boatId/chat', (c) => {
  try { return ok(c, travellerThread(db, userId(c), c.req.param('boatId'))); } catch (err) { return boatChatFailure(c, err); }
});

app.post('/boats/:boatId/chat', async (c) => {
  const body = await c.req.json().catch(() => ({})) as { body?: unknown };
  try {
    return ok(c, { message: sendToBoat(db, userId(c), c.req.param('boatId'), body.body) });
  } catch (err) { return boatChatFailure(c, err); }
});

app.get('/boat-desk/chats', (c) => {
  try { return ok(c, { chats: deskChats(db, userId(c)) }); } catch (err) { return boatChatFailure(c, err); }
});

app.get('/boat-desk/chats/:travellerId', (c) => {
  try { return ok(c, deskThread(db, userId(c), c.req.param('travellerId'))); } catch (err) { return boatChatFailure(c, err); }
});

app.post('/boat-desk/chats/:travellerId', async (c) => {
  const body = await c.req.json().catch(() => ({})) as { body?: unknown };
  try {
    return ok(c, { message: replyFromBoat(db, userId(c), c.req.param('travellerId'), body.body) });
  } catch (err) { return boatChatFailure(c, err); }
});

/*
  A crossing and a bed, asked for as one trip. CHV-31.
  ---------------------------------------------------------------------
  `trip-packages`, NOT `/trips`, because `/trip/plan` further down plans a
  day on the island and the two have nothing to do with each other. A reader
  who confused them would think this reserved an itinerary.

  NOTHING HERE CANCELS A HALF, and there is deliberately no route that does.
  The ticket's question is whether half a package can be cancelled, and the
  answer is yes, through the half's own door - `DELETE /boats/holds/:holdId`
  above, and `POST /inquiries/:id/withdraw`. Both stay exactly as they were.
  A package only ever READS its halves, so a hotel declining cannot release
  a seat on what may be the island's only crossing that day.

  EVERY REFUSAL CARRIES THE WORDS, as on the boat routes, and for the same
  reason: these sentences say that nothing is reserved and no money moves,
  and a client writing its own would eventually write a friendlier one.
*/
app.get('/trip-packages', (c) => {
  const packages = bundlesFor(db, userId(c));
  return ok(c, { packages }, { total: packages.length });
});

/**
 * Tie a held seat to a question about somewhere to stay.
 *
 * Takes two ids and makes neither of them: a package cannot come into being
 * without the two separate acts that made its halves, so there is no path
 * here that holds a seat or sends a question as a side effect.
 *
 * FOUR CODES RATHER THAN ONE `CONFLICT`, the reasoning the boat routes
 * already carry: every code needs its own sentence in
 * `apps/mobile/src/i18n/api-errors.ts`, and "that half is already in another
 * trip", "the room is for the night before the boat", "that half is over"
 * and "that question is not about a bed" are four different things to be
 * told, three of which are not the traveller's mistake.
 */
app.post('/trip-packages', async (c) => {
  const body = await c.req.json().catch(() => ({})) as { holdId?: unknown; inquiryId?: unknown };
  if (typeof body.holdId !== 'string' || typeof body.inquiryId !== 'string') {
    return fail(c, 'BAD_REQUEST', 'holdId and inquiryId are required', 400);
  }
  const result = tieTrip(db, { userId: userId(c), holdId: body.holdId, inquiryId: body.inquiryId });
  return result.because === null ? ok(c, result) : tieRefused(c, result.because);
});

/** One answer per refusal, for the two routes that can tie a trip. */
function tieRefused(c: Context, because: BundleRefusal) {
  switch (because) {
    case 'unknown-hold': return fail(c, 'NOT_FOUND', 'No such hold', 404);
    case 'unknown-inquiry': return fail(c, 'NOT_FOUND', 'No such inquiry', 404);
    case 'not-a-stay': return fail(c, 'NOT_A_STAY', 'That inquiry is not about a place to stay', 400);
    case 'already-tied': return fail(c, 'ALREADY_TIED', 'One of those is already part of another trip', 409);
    case 'boat-ended':
    case 'stay-ended': return fail(c, 'HALF_ENDED', 'One of those two has already ended', 409);
    case 'stay-before-sailing':
      return fail(c, 'STAY_BEFORE_SAILING', 'The room is for a day before the crossing arrives', 400);
    case 'stay-date-format': return fail(c, 'BAD_REQUEST', 'That inquiry has no usable date', 400);
  }
}

/**
 * Ask for the seats and about the bed in one press: both, or neither.
 *
 * Two requests leave here, to two operators. `boat` is either `{ holdId }` for
 * seats already asked for, or a sailing. There is no price in or out: each
 * operator is paid directly (docs/83 §9).
 */
app.post('/trip-packages/ask', async (c) => {
  const body = await c.req.json().catch(() => null) as { boat?: unknown; stay?: unknown } | null;
  const boat = readTripBoat(body?.boat);
  const stay = (body?.stay ?? null) as Record<string, unknown> | null;
  if (boat === null || stay === null || typeof stay.listingId !== 'string') {
    return fail(c, 'BAD_REQUEST', 'boat and stay.listingId are required', 400);
  }
  try {
    const result = askTrip(db, {
      userId: userId(c),
      boat,
      stay: {
        listingId: stay.listingId,
        forDate: String(stay.forDate ?? ''),
        partySize: Number(stay.partySize),
        message: String(stay.message ?? ''),
      },
    });
    if (result.refused === null) return ok(c, { tied: result.tied, says: result.says });
    if (result.refused.from === 'trip') return tieRefused(c, result.refused.because);
    if (result.refused.because === 'not-to-island') {
      return fail(c, 'BAD_REQUEST', 'That crossing does not go to the island', 400);
    }
    if (result.refused.because === 'left') return fail(c, 'SAILING_LEFT', 'That sailing has already left', 409);
    return holdRefused(c, result.refused.because);
  } catch (err) {
    if (err instanceof InvalidInquiry) {
      return c.json({ ok: false, code: 'INVALID_INQUIRY', error: err.message, problems: err.problems }, 400);
    }
    throw err;
  }
});

function readTripBoat(raw: unknown): TripBoatAsk | null {
  if (raw === null || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  if (typeof b.holdId === 'string') return { holdId: b.holdId };
  if (typeof b.crossingId !== 'string' || typeof b.departDate !== 'string' || typeof b.departTime !== 'string'
    || typeof b.seats !== 'number') return null;
  return { crossingId: b.crossingId, departDate: b.departDate, departTime: b.departTime, seats: b.seats, pay: b.pay };
}

/**
 * Stop reading the two halves together. CANCELS NEITHER OF THEM.
 *
 * `says` spells that out, because "cancel my package" is what a reader will
 * think they pressed, and walking away believing a seat was freed is the
 * expensive version of this mistake.
 *
 * Untying one already untied answers 200, like cancelling a cancelled hold:
 * the caller asked for a state that already holds.
 */
app.post('/trip-packages/:id/untie', (c) => {
  const result = untie(db, { userId: userId(c), bundleId: c.req.param('id') });
  if (result.because === 'unknown-bundle') return fail(c, 'NOT_FOUND', 'No such trip', 404);
  return ok(c, result);
});

/**
 * Understand one Chivar Bot message with Groq, then answer from ChivarGo data.
 * The client cannot submit a place, score, action or emergency number for the
 * model to repeat. All of those are reconstructed here after classification.
 */
app.post('/concierge/chat', async (c) => {
  let parsed: unknown = null;
  try {
    parsed = await boundedJson(c, 8_192);
  } catch (error) {
    if (error instanceof BodyTooLarge) {
      return fail(c, 'BODY_TOO_LARGE', 'A concierge message must be under 8 KB.', 413);
    }
  }
  const body = parsed as {
    message?: unknown; area?: unknown; conversationId?: unknown;
    location?: { lat?: unknown; lng?: unknown; accuracyM?: unknown } | null;
  } | null;
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (message.length === 0 || message.length > 500) {
    return fail(c, 'BAD_REQUEST', 'message must contain 1 to 500 characters', 400);
  }
  if (typeof body?.area !== 'string' || !isAreaKey(body.area)) {
    return fail(c, 'BAD_REQUEST', 'area is not one ChivarGo knows', 400);
  }
  const conversationId = body.conversationId === undefined || body.conversationId === null
    ? null
    : typeof body.conversationId === 'string'
        && body.conversationId.length >= 1 && body.conversationId.length <= 100
      ? body.conversationId
      : undefined;
  if (conversationId === undefined) return fail(c, 'BAD_REQUEST', 'conversationId is invalid', 400);

  let location: TravelLocation | null = null;
  if (body.location !== undefined && body.location !== null) {
    const lat = Number(body.location.lat);
    const lng = Number(body.location.lng);
    const accuracy = body.location.accuracyM === null || body.location.accuracyM === undefined
      ? null : Number(body.location.accuracyM);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180
        || (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100_000))) {
      return fail(c, 'BAD_REQUEST', 'location is invalid', 400);
    }
    location = { lat, lng, accuracyM: accuracy };
  }

  const caller = userId(c);
  if (!conciergeRateLimit.take(caller)) {
    return fail(c, 'RATE_LIMITED', 'Chivar Bot has received too many messages. Try again in a minute.', 429);
  }

  try {
    return ok(c, await processConcierge(db, {
      userId: caller,
      message,
      area: body.area,
      conversationId,
      location,
    }, { groq: groqConcierge() }));
  } catch (error) {
    if (error instanceof ConversationNotFound) {
      return fail(c, 'NOT_FOUND', 'No such conversation', 404);
    }
    if (error instanceof ConversationLimitReached) {
      return fail(c, 'CONVERSATION_LIMIT', error.message, 429);
    }
    throw error;
  }
});

app.get('/concierge/history', (c) => {
  const id = c.req.query('conversationId');
  if (id) {
    if (id.length > 100) return fail(c, 'BAD_REQUEST', 'conversationId is invalid', 400);
    const history = conversationHistory(db, userId(c), id, 100);
    return history ? ok(c, { conversationId: id, messages: history }) : fail(c, 'NOT_FOUND', 'No such conversation', 404);
  }
  const area = c.req.query('area');
  if (!area || !isAreaKey(area)) return fail(c, 'BAD_REQUEST', 'area is required', 400);
  return ok(c, latestConversationHistory(db, userId(c), area, 100)
    ?? { conversationId: null, messages: [] });
});

app.delete('/concierge/history', (c) => {
  const area = c.req.query('area');
  if (!area || !isAreaKey(area)) return fail(c, 'BAD_REQUEST', 'area is required', 400);
  const deletedConversations = clearConversationHistory(db, userId(c), area);
  return ok(c, { cleared: true, deletedConversations });
});

app.get('/adventures/current', (c) => {
  const area = c.req.query('area')?.trim() || 'koh-sichang';
  return ok(c, adventureOverviewFor(db, userId(c), area));
});

const seasonFailure = (c: Context<AppEnv>, err: unknown) => {
  if (err instanceof SeasonError) return fail(c, err.code, err.message, err.status);
  throw err;
};

app.get('/seasons/current', (c) => {
  try { return ok(c, { season: currentSeason(db, userId(c)) }); }
  catch (err) { return seasonFailure(c, err); }
});

app.get('/seasons/history', (c) => {
  try { return ok(c, { seasons: seasonHistory(db, userId(c)) }); }
  catch (err) { return seasonFailure(c, err); }
});

app.get('/seasons/:id', (c) => {
  try { return ok(c, { season: seasonById(db, userId(c), c.req.param('id')) }); }
  catch (err) { return seasonFailure(c, err); }
});

app.post('/seasons/items/:id/exchange', async (c) => {
  try {
    const body = await boundedJson(c, 2_048) as { clientRequestId?: unknown };
    return ok(c, { season: exchangeSeasonItem(db, userId(c), c.req.param('id'), body.clientRequestId) });
  } catch (err) { return seasonFailure(c, err); }
});

const qrSigningSecret = (): string => process.env.CHIVAGO_QR_SIGNING_SECRET ?? '';

app.post('/adventure/qr/verify', async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>));
  if (typeof body.token !== 'string' || body.token.length > 4096) {
    return fail(c, 'QR_REQUIRED', 'A ChivarGo QR token is required.');
  }
  if (typeof body.clientRequestId !== 'string' || body.clientRequestId.length < 8 || body.clientRequestId.length > 100) {
    return fail(c, 'REQUEST_ID_REQUIRED', 'A valid request id is required.');
  }
  const secret = qrSigningSecret();
  if (secret.length < 32) return fail(c, 'QR_NOT_CONFIGURED', 'QR verification is not configured.', 503);
  try {
    return ok(c, verifyActivityQr(db, {
      userId: userId(c), token: body.token, clientRequestId: body.clientRequestId,
      signingSecret: secret,
      expectedNodeId: typeof body.nodeId === 'string' ? body.nodeId : null,
      fix: parsePosition(body.position),
    }));
  } catch (err) {
    if (err instanceof ActivityVerificationError) {
      recordRejectedQrAttempt(db, {
        userId: userId(c), clientRequestId: body.clientRequestId, errorCode: err.code,
      });
      return fail(c, err.code, err.message, err.status);
    }
    throw err;
  }
});

app.get('/adventure/evidence', (c) => ok(c, { evidence: evidenceForUser(db, userId(c)) }));

app.post('/adventure/nodes/:id/evidence', async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>));
  if (typeof body.clientRequestId !== 'string' || body.clientRequestId.length < 8 || body.clientRequestId.length > 100) {
    return fail(c, 'REQUEST_ID_REQUIRED', 'A valid request id is required.');
  }
  try {
    return ok(c, createEvidenceDraft(db, {
      userId: userId(c), nodeId: c.req.param('id'), clientRequestId: body.clientRequestId,
      qrScanId: typeof body.qrScanId === 'string' ? body.qrScanId : null,
    }));
  } catch (err) {
    if (err instanceof ActivityVerificationError) return fail(c, err.code, err.message, err.status);
    throw err;
  }
});

app.post('/adventure/evidence/:id/submit', async (c) => {
  const evidenceId = c.req.param('id');
  const mine = evidenceForUser(db, userId(c)).find((item) => item.id === evidenceId);
  if (!mine) return fail(c, 'NOT_FOUND', 'Evidence not found.', 404);
  if (mine.status !== 'draft') return ok(c, mine);
  if (!(c.req.header('content-type') ?? '').includes('multipart/form-data')) {
    return fail(c, 'MULTIPART_REQUIRED', 'Evidence must be uploaded as multipart form data.');
  }
  const form = await boundedForm(c, MAX_PHOTOS_PER_PROOF * MAX_BYTES + 64 * 1024);
  const files = form.getAll('photo').filter((item): item is File => item instanceof File);
  if (files.length > MAX_PHOTOS_PER_PROOF) {
    return fail(c, 'TOO_MANY_PHOTOS', `At most ${MAX_PHOTOS_PER_PROOF} photos.`);
  }
  const fix = parsePosition(form.get('position'));
  const storedPhotoIds: string[] = [];
  try {
    prepareEvidenceSubmission(db, {
      userId: userId(c), evidenceId, incomingPhotos: files.length,
      maxPhotos: MAX_PHOTOS_PER_PROOF, fix,
    });
    const buffers = await Promise.all(files.map(async (file) => Buffer.from(await file.arrayBuffer())));
    buffers.forEach(sniff);
    for (const bytes of buffers) {
      const stored = await storeAdventureEvidencePhoto(db, evidenceId, bytes);
      storedPhotoIds.push(stored.id);
    }
    prepareEvidenceSubmission(db, {
      userId: userId(c), evidenceId, incomingPhotos: 0,
      maxPhotos: MAX_PHOTOS_PER_PROOF, fix,
    });
    return ok(c, submitEvidence(db, {
      userId: userId(c), evidenceId, fix,
    }));
  } catch (err) {
    await Promise.all(storedPhotoIds.map((photoId) =>
      deleteAdventureEvidencePhoto(db, evidenceId, photoId).catch(() => false)));
    if (err instanceof UnsupportedUpload) return fail(c, 'UNSUPPORTED_UPLOAD', err.message, 415);
    if (err instanceof ActivityVerificationError) return fail(c, err.code, err.message, err.status);
    throw err;
  }
});

app.post('/adventure/evidence/:id/cancel', (c) => {
  try { return ok(c, cancelEvidence(db, userId(c), c.req.param('id'))); }
  catch (err) {
    if (err instanceof ActivityVerificationError) return fail(c, err.code, err.message, err.status);
    throw err;
  }
});

/** Immutable, server-authored facts behind this traveller's journey. */
app.get('/travel/events', (c) =>
  ok(c, { events: travelEventsFor(db, userId(c), num(c.req.query('limit'), 50)) }));

/** Private-by-default journal entries built only from verified events. */
app.get('/travel/journal', (c) =>
  ok(c, { entries: travelJournalFor(db, userId(c), num(c.req.query('limit'), 50)) }));

const tripFailure = (c: Context<AppEnv>, err: unknown) => {
  if (err instanceof TravelTripError) return fail(c, err.code, err.message, err.status);
  throw err;
};

app.get('/travel/trips', (c) =>
  ok(c, { trips: travelTripsFor(db, userId(c), num(c.req.query('limit'), 20)) }));

app.get('/travel/trips/:id', (c) => {
  try { return ok(c, travelTripFor(db, userId(c), c.req.param('id'))); }
  catch (err) { return tripFailure(c, err); }
});

app.post('/travel/trips', async (c) => {
  const body = await c.req.json().catch(() => ({})) as { name?: unknown; entryIds?: unknown };
  try { return ok(c, createTravelTrip(db, userId(c), body.name, body.entryIds)); }
  catch (err) { return tripFailure(c, err); }
});

app.patch('/travel/trips/:id', async (c) => {
  const body = await c.req.json().catch(() => ({})) as {
    name?: unknown; visibility?: unknown; coverPhotoId?: unknown;
  };
  try { return ok(c, updateTravelTrip(db, userId(c), c.req.param('id'), body)); }
  catch (err) { return tripFailure(c, err); }
});

app.post('/travel/trips/:id/photos', async (c) => {
  if (!(c.req.header('content-type') ?? '').includes('multipart/form-data')) {
    return fail(c, 'MULTIPART_REQUIRED', 'Photo must be uploaded as multipart form data.');
  }
  const form = await boundedForm(c, MAX_BYTES + 64 * 1024);
  const photo = form.get('photo');
  if (!(photo instanceof File)) return fail(c, 'PHOTO_REQUIRED', 'Choose one photo.');
  try {
    return ok(c, await addTravelTripPhoto(
      db, userId(c), c.req.param('id'), Buffer.from(await photo.arrayBuffer()), form.get('caption'),
    ));
  } catch (err) {
    if (err instanceof UnsupportedUpload) return fail(c, 'UNSUPPORTED_UPLOAD', err.message, 415);
    return tripFailure(c, err);
  }
});

app.get('/travel/photos/:id', async (c) => {
  const photo = await readTravelTripPhoto(db, userId(c), c.req.param('id'));
  if (!photo) return fail(c, 'NOT_FOUND', 'No such photo', 404);
  return c.body(new Uint8Array(photo.bytes), 200, {
    'content-type': photo.mime, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff',
  });
});

/*
  Debris reports - packages/core/src/debris-report.ts. One photograph and
  three answers become a case, join one, or come back with the reason. A
  refusal is a 200 with `verdict: 'rejected'`: the report was received and
  answered, and the phone shows the answer rather than an error.
*/
app.post('/debris-reports', async (c) => {
  // Refused before the body is read: nobody is there to read the report.
  if (!debrisReader()) {
    return fail(c, 'NO_READER', 'Nobody reads debris reports here yet, so this one would go unanswered.', 409);
  }
  if (!(c.req.header('content-type') ?? '').includes('multipart/form-data')) {
    return fail(c, 'MULTIPART_REQUIRED', 'Send the report as multipart form data, with the photo.');
  }
  const form = await boundedForm(c, MAX_BYTES + 64 * 1024);
  const photo = form.get('photo');
  const kinds = form.getAll('kinds').filter((k): k is string => typeof k === 'string');
  try {
    return ok(c, await submitDebrisReport(db, {
      userId: userId(c),
      raw: {
        position: form.get('position') ?? undefined,
        takenAt: form.get('takenAt') ?? undefined,
        // One field holding a JSON list, one bare word, or the field repeated.
        kinds: kinds.length > 1 ? kinds : kinds[0],
        amount: form.get('amount') ?? undefined,
        access: form.get('access') ?? undefined,
      },
      photo: photo instanceof File ? Buffer.from(await photo.arrayBuffer()) : null,
    }));
  } catch (err) {
    if (err instanceof DebrisReportError) return fail(c, err.code, err.message, err.status);
    if (err instanceof UnsupportedUpload) return fail(c, 'UNSUPPORTED_UPLOAD', err.message, 415);
    throw err;
  }
});

app.get('/debris-reports', (c) =>
  ok(c, { reports: debrisReportsOf(db, userId(c), num(c.req.query('limit'), 50)) }));

app.get('/debris-reports/:id', (c) => {
  const found = debrisReportFor(db, userId(c), c.req.param('id'));
  return found ? ok(c, found) : fail(c, 'NOT_FOUND', 'No such report.', 404);
});

app.delete('/travel/photos/:id', async (c) =>
  (await deleteTravelTripPhoto(db, userId(c), c.req.param('id')))
    ? ok(c, { deleted: true }) : fail(c, 'NOT_FOUND', 'No such photo', 404));

app.patch('/travel/journal/:id', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    note?: unknown; visibility?: unknown; expectedUpdatedAt?: unknown;
  };
  if (body.note !== undefined && body.note !== null && typeof body.note !== 'string') {
    return fail(c, 'BAD_REQUEST', 'note must be text or null');
  }
  if (body.visibility !== undefined && body.visibility !== 'private' && body.visibility !== 'shared') {
    return fail(c, 'BAD_REQUEST', 'visibility must be private or shared');
  }
  if (body.expectedUpdatedAt !== undefined && typeof body.expectedUpdatedAt !== 'string') {
    return fail(c, 'BAD_REQUEST', 'expectedUpdatedAt must be text');
  }
  if (typeof body.expectedUpdatedAt === 'string') {
    const current = row<{ updated_at: string }>(db.prepare(
      'SELECT updated_at FROM travel_journal_entries WHERE id=? AND user_id=?',
    ).get(c.req.param('id'), userId(c)));
    if (current && current.updated_at !== body.expectedUpdatedAt) {
      return fail(c, 'JOURNAL_CONFLICT', 'This journal entry changed on another device. Reload before saving.', 409);
    }
  }
  const entry = updateTravelJournalEntry(db, userId(c), c.req.param('id'), {
    ...(body.note !== undefined ? { note: body.note as string | null } : {}),
    ...(body.visibility !== undefined ? { visibility: body.visibility as 'private' | 'shared' } : {}),
  });
  return entry ? ok(c, entry) : fail(c, 'NOT_FOUND', 'No such journal entry', 404);
});

/** Pet memories can only be read by the account that earned them. */
app.get('/companions/memories', (c) =>
  ok(c, { memories: petMemoriesFor(db, userId(c)) }));

/** Bond and level are projections of verified Pet Memories, never client counters. */
app.get('/companions/progression', (c) =>
  ok(c, { companions: petProgressionsForUser(db, userId(c)) }));

app.get('/companions/:key/progression', (c) => {
  try {
    return ok(c, petProgressionForUser(db, userId(c), c.req.param('key')));
  } catch (err) {
    if (err instanceof PetProgressionError) return fail(c, err.code, err.message, err.status);
    throw err;
  }
});

app.post('/companions/:key/gesture', async (c) => {
  const body = await c.req.json().catch(() => ({})) as { gesture?: unknown };
  try {
    return ok(c, selectPetGesture(db, userId(c), c.req.param('key'), body.gesture));
  } catch (err) {
    if (err instanceof PetProgressionError) return fail(c, err.code, err.message, err.status);
    throw err;
  }
});

app.get('/places', async (c) => {
  const q = c.req.query();
  const bbox = q.bbox
    ? (() => {
        const [minLng, minLat, maxLng, maxLat] = q.bbox!.split(',').map(Number);
        return { minLat: minLat!, maxLat: maxLat!, minLng: minLng!, maxLng: maxLng! };
      })()
    : undefined;
  const places = await listScoredPlaces(db, userId(c), bbox);
  return ok(c, places, { total: places.length });
});

/**
 * The air over a place, by island day, as this server recorded it. Starts
 * the day recording started and says so; nothing is invented backwards.
 */
app.get('/places/:id/history', (c) => {
  const place = row<{ lat: number; lng: number }>(db.prepare('SELECT lat, lng FROM places WHERE id = ?').get(c.req.param('id')));
  if (!place) return fail(c, 'NOT_FOUND', 'No such place', 404);
  return ok(c, airHistoryFor(db, place.lat, place.lng));
});

app.get('/places/:id', async (c) => {
  const place = await getScoredPlace(db, userId(c), c.req.param('id'));
  return place ? ok(c, place) : fail(c, 'NOT_FOUND', 'No such place', 404);
});

/**
 * The stalls at a place that take orders ahead, live from สั่งก่อน (docs/65).
 *
 * Its own route rather than a field on the place: the place is scored for the
 * map, the planner and the monsters, and none of those should wait on a
 * kitchen queue. A place without stalls answers an empty list, not a 404 -
 * the screen only asks for places that have them, and one shape is one shape.
 */
app.get('/places/:id/stalls', async (c) => {
  const id = c.req.param('id');
  if (!row(db.prepare('SELECT 1 AS one FROM places WHERE id = ?').get(id))) return fail(c, 'NOT_FOUND', 'No such place', 404);
  return ok(c, await getStalls(id));
});

/**
 * How many courts are free at a place you book before you go, live from the
 * venue's own booking system (courts.ts).
 *
 * Its own route, for the same reason the stalls have one: the place is scored
 * for the map, the planner and the monsters, and none of those should wait on
 * someone else's booking system. A place without courts answers a null count,
 * not a 404 - the screen only asks for places that have them, and one shape is
 * one shape.
 */
app.get('/places/:id/courts', async (c) => {
  const id = c.req.param('id');
  if (!row(db.prepare('SELECT 1 AS one FROM places WHERE id = ?').get(id))) return fail(c, 'NOT_FOUND', 'No such place', 404);
  return ok(c, await getCourts(id));
});

/**
 * Check in at a place. Awards Trip Points, once per place per island day.
 *
 * Returns 200 with `awarded: false` when they are here but already checked in
 * today. That is not an error - coming back to a beach you like is the
 * behaviour the product wants, and answering it in red would be a rebuke.
 */
app.post('/places/:id/checkin', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    lat?: number; lng?: number; accuracyM?: number | null; mocked?: boolean;
  };
  const hasFix = typeof body.lat === 'number' && typeof body.lng === 'number';
  // No position is fine only while the fence is open: the app stops reading
  // the GPS then. See fence.ts.
  if (!hasFix && !fenceOff()) {
    return fail(c, 'BAD_REQUEST', 'lat and lng are required');
  }
  // The whole fix, not just the point: the second signal (docs/30) reads
  // accuracy and the mock flag, and a route that dropped them would leave
  // the service checking nothing. Caught live, not by the unit tests.
  const result = checkIn(db, {
    userId: userId(c), placeId: c.req.param('id'),
    ...(hasFix ? readFix({ lat: body.lat!, lng: body.lng!, accuracyM: body.accuracyM, mocked: body.mocked }) : {}),
  });
  return result ? ok(c, result) : fail(c, 'NOT_FOUND', 'No such place', 404);
});

/** Places already checked in today, so the app can show the state on return. */
app.get('/checkins/today', (c) => ok(c, checkedInToday(db, userId(c))));

/**
 * What the app needs to describe itself honestly, before anybody signs in.
 *
 * Public on purpose: the band that says presence is not being checked has to
 * be drawn on the first screen, and the first screen is drawn before a device
 * has a key. See fence.ts for why the app is REQUIRED to draw it.
 */
app.get('/config', (c) => ok(c, publicConfig()));

/**
 * A visit the phone could not prove. Recorded, not scored - see
 * packages/core/src/visits.ts. It pays nothing and unlocks nothing; the
 * passport shows it as what it is. The one refusal is the year's quota,
 * mapped in http.ts with every other domain error.
 */
app.post('/places/:id/visits', (c) => {
  const result = recordSelfVisit(db, { userId: userId(c), placeId: c.req.param('id') });
  return result ? ok(c, result) : fail(c, 'NOT_FOUND', 'No such place', 404);
});

/** The traveller's self-issued stamps, so the place screen can say so on return. */
app.get('/visits/self', (c) => ok(c, selfVisitsFor(db, userId(c))));

/**
 * Where this traveller has been - check-ins from the ledger, stamps from
 * their own word - so the map can lift its mist from the places they have
 * actually reached. Read-only and derived; nothing writes here.
 */
app.get('/explored', (c) => ok(c, exploredFor(db, userId(c))));

/**
 * Medals, for going to places. Computed here from the check-ins, never on
 * the phone - the phone compares two of these answers to know what a
 * check-in just finished, and that is the whole of its arithmetic.
 */
app.get('/medals', (c) => ok(c, medalsFor(db, userId(c))));

// ---------------------------------------------------------------------------
// Reviews
//
// The whole list is verified, because writeReview refuses anyone who has not
// checked in. There is no unverified review in the table to filter out.
// ---------------------------------------------------------------------------

app.get('/places/:id/reviews', (c) => {
  const placeId = c.req.param('id');
  const reviews = reviewsFor(db, placeId);
  return ok(
    c,
    {
      reviews,
      // The AUTHOR sees their own review even when it is hidden, plus why and
      // what they can do about it. A review that silently vanishes from your
      // own screen is the worst version of this.
      mine: myReviewState(db, userId(c), placeId),
      // EVER, not today. The check-in that unlocks a review does not expire.
      canReview: hasVisited(db, userId(c), placeId),
      // So the app can mark what this reader has already flagged rather than
      // letting them press it again and be told off.
      reported: reportedByReader(db, userId(c), placeId),
    },
    { total: reviews.length },
  );
});

/**
 * Write or update your review. Idempotent per (place, user) by construction:
 * the row is unique on that pair, so a retry edits rather than duplicates.
 */
app.post('/places/:id/reviews', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    rating?: unknown; body?: unknown; language?: unknown;
  };
  // A body that is not text is a client bug, and a 400 says so; the first
  // version let an object through to `.trim()` and answered 500.
  if (body.body !== undefined && body.body !== null && typeof body.body !== 'string') {
    return fail(c, 'INVALID_BODY', 'A review body is text.');
  }
  const result = writeReview(db, {
    userId: userId(c),
    placeId: c.req.param('id'),
    rating: Number(body.rating),
    body: typeof body.body === 'string' ? body.body : null,
    language: typeof body.language === 'string' ? body.language.slice(0, 16) : undefined,
  });
  return ok(c, result);
});

app.delete('/places/:id/reviews', (c) => {
  const removed = withdrawReview(db, userId(c), c.req.param('id'));
  return ok(c, { removed });
});

/**
 * Report a review.
 *
 * Open to ANY reader, checked in or not: the person most likely to spot a
 * review naming their child is a local reading it, not a tourist who happened
 * to be on that beach.
 *
 * This hides NOTHING. It puts the review in front of a moderator. No count in
 * the system trips a switch, which is what stops a coordinated pile-on being a
 * censorship tool.
 */
app.post('/reviews/:id/report', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { reason?: unknown; note?: unknown };
  if (!isReportReasonKey(body.reason)) {
    return fail(c, 'INVALID_REASON', 'Pick a reason for the report.');
  }
  if (body.note !== undefined && body.note !== null && typeof body.note !== 'string') {
    return fail(c, 'INVALID_NOTE', 'A note is text.');
  }
  const report = reportReview(db, {
    reviewId: c.req.param('id'),
    reporterId: userId(c),
    reasonKey: body.reason,
    note: typeof body.note === 'string' ? body.note : null,
  });
  return report ? ok(c, report) : fail(c, 'NOT_FOUND', 'No such review', 404);
});

/**
 * Appeal a take-down.
 *
 * The other direction of the accountability. We tell an author their words
 * came down; this is how they answer.
 */
app.post('/reviews/:id/appeal', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { message?: unknown };
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (message.length < 10) {
    return fail(c, 'APPEAL_TOO_SHORT', 'Tell the moderator what you think they got wrong.');
  }
  const appeal = appealTakedown(db, {
    reviewId: c.req.param('id'),
    authorId: userId(c),
    message,
  });
  return ok(c, appeal);
});

// ---------------------------------------------------------------------------
// Quests
// ---------------------------------------------------------------------------

/** A quest with the shop's reward it gives today, or as it was when there is none. */
const withCoupon = (quest: Quest, coupons: ReturnType<typeof questCouponsFor>): Quest => {
  const coupon = coupons.get(quest.id);
  return coupon ? { ...quest, coupon } : quest;
};

app.get('/quests', (c) => {
  const filter = c.req.query('filter');
  const kind = filter === 'today' || filter === 'weekend' ? filter : undefined;
  const coupons = questCouponsFor(db);
  const quests = listQuests(db, kind, { userId: userId(c) }).map((quest) => withCoupon(quest, coupons));
  // Progress ships with the list so the quest rows can show "in progress"
  // without an N+1 of per-quest lookups.
  return ok(c, { quests, progress: getAllProgress(db, userId(c)) }, { total: quests.length });
});

app.get('/quests/:id', (c) => {
  const quest = getQuest(db, c.req.param('id'));
  if (!quest) return fail(c, 'NOT_FOUND', 'No such quest', 404);
  return ok(c, {
    quest: withCoupon(quest, questCouponsFor(db)),
    progress: getProgress(db, userId(c), quest.id),
    voucher: questVoucherOf(db, userId(c), quest.id),
  });
});

app.post('/quests/:id/join', (c) => {
  const id = c.req.param('id');
  // Whoever is already in one that has since left the list keeps it.
  if (!getQuest(db, id) && !getProgress(db, userId(c), id)) return fail(c, 'NOT_FOUND', 'No such quest', 404);
  return ok(c, joinQuest(db, userId(c), id));
});

/** Give a place up before arriving. After that there is evidence in it. */
app.post('/quests/:id/leave', (c) => {
  leaveQuest(db, userId(c), c.req.param('id'));
  return ok(c, { left: true });
});

/**
 * The fix a client sends, with the two fields the second signal reads. A
 * client that sends neither is an older one and is still accepted.
 */
function readFix(body: { lat: number; lng: number; accuracyM?: number | null; mocked?: boolean }): Fix {
  return {
    lat: body.lat,
    lng: body.lng,
    accuracyM: typeof body.accuracyM === 'number' ? body.accuracyM : null,
    mocked: body.mocked === true,
  };
}

/** Arrival is geofence-verified, not taken on trust. */
app.post('/quests/:id/arrive', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { lat?: number; lng?: number; accuracyM?: number | null; mocked?: boolean };
  const hasFix = typeof body.lat === 'number' && typeof body.lng === 'number';
  // No position is fine only while the fence is open. See fence.ts.
  if (!hasFix && !fenceOff()) {
    return fail(c, 'LOCATION_REQUIRED', 'Your location is needed to check in at the site.');
  }
  return ok(c, arriveOnQuest(db, userId(c), c.req.param('id'),
    hasFix ? readFix({ lat: body.lat!, lng: body.lng!, accuracyM: body.accuracyM, mocked: body.mocked }) : null));
});

/**
 * Submit proof. Returns immediately with the quest in `host_verification` -
 * review can legitimately take up to 24h, so the client must not block.
 */
app.post('/quests/:id/proof', async (c) => {
  const id = userId(c);
  const questId = c.req.param('id');
  const contentType = c.req.header('content-type') ?? '';

  // Two shapes accepted:
  //  - multipart/form-data with real image files (what the app sends), so the
  //    host console has something a reviewer can actually look at;
  //  - JSON metadata only, kept for tests and for a client that has already
  //    uploaded out of band.
  if (contentType.includes('multipart/form-data')) {
    // Read with a ceiling - three photos at the photo limit, plus the form
    // around them - so an oversize is refused before it is in memory.
    const form = await boundedForm(c, MAX_PHOTOS_PER_PROOF * MAX_BYTES + 64 * 1024);
    const files = form.getAll('photo').filter((f): f is File => f instanceof File);
    if (files.length === 0) {
      return fail(c, 'PHOTO_REQUIRED', 'At least one photo is needed as proof.');
    }
    if (files.length > MAX_PHOTOS_PER_PROOF) {
      return fail(c, 'TOO_MANY_PHOTOS', `At most ${MAX_PHOTOS_PER_PROOF} photos.`);
    }

    // EXIF is read on the device, where the original file still has it, and
    // sent alongside. Re-encoding on the phone routinely strips it.
    let meta: { lat: number | null; lng: number | null; takenAt: string | null }[];
    try {
      const parsed: unknown = JSON.parse(String(form.get('meta') ?? '[]'));
      if (!Array.isArray(parsed)) throw new Error('meta is not a list');
      meta = parsed.map((m: unknown) => {
        const o = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>;
        return {
          lat: typeof o.lat === 'number' ? o.lat : null,
          lng: typeof o.lng === 'number' ? o.lng : null,
          takenAt: typeof o.takenAt === 'string' ? o.takenAt : null,
        };
      });
    } catch {
      // Malformed metadata is the client's mistake and gets a 400 that names
      // it, not the 500 the first version answered with.
      return fail(c, 'INVALID_META', 'Photo metadata must be a JSON list of {lat, lng, takenAt}.');
    }
    const weightRaw = form.get('weightKg');
    const weightKg = typeof weightRaw === 'string' && weightRaw ? Number(weightRaw) : null;

    // Where the volunteer is now - the second in-fence sample. Required:
    // a shape without it would be the weaker path a tampered client picks.
    // Except while the fence is open, when the app sends none (fence.ts).
    const position = parsePosition(form.get('position'));
    if (!position && !fenceOff()) return fail(c, 'LOCATION_REQUIRED', 'Your location is needed to submit proof.');

    // Every file is looked at before anything moves. A quest that went on to
    // the host with a photo refused could not be sent again.
    // One at a time: three at the limit are 24 MB, and a Worker holds 128.
    const bytesOf = async (file: File) => Buffer.from(await file.arrayBuffer());
    try {
      for (const file of files) sniff(await bytesOf(file));
    } catch (err) {
      if (err instanceof UnsupportedUpload) return fail(c, 'UNSUPPORTED_UPLOAD', err.message, 415);
      throw err;
    }

    // Then the state machine, before the bytes are kept: an invalid transition
    // must not leave orphaned files behind.
    const result = submitProof(db, id, questId, {
      photos: files.map((f, i) => ({
        uri: f.name,
        lat: meta[i]?.lat ?? null,
        lng: meta[i]?.lng ?? null,
        takenAt: meta[i]?.takenAt ?? null,
      })),
      weightKg: Number.isFinite(weightKg) ? weightKg : null,
      position,
    });

    for (const [i, file] of files.entries()) {
      await storePhoto(db, {
        proofId: result.proofId,
        bytes: await bytesOf(file),
        lat: meta[i]?.lat ?? null,
        lng: meta[i]?.lng ?? null,
        takenAt: meta[i]?.takenAt ?? null,
      });
    }

    startAssist(result.proofId);
    return ok(c, result);
  }

  const body = (await c.req.json()) as {
    photos?: { uri: string; lat: number | null; lng: number | null; takenAt: string | null }[];
    weightKg?: number | null;
    position?: unknown;
  };
  const position = parsePosition(body.position);
  if (!position && !fenceOff()) return fail(c, 'LOCATION_REQUIRED', 'Your location is needed to submit proof.');
  return ok(
    c,
    submitProof(db, id, questId, {
      photos: body.photos ?? [],
      weightKg: body.weightKg ?? null,
      position,
    }),
  );
});

/** A position from a form field (JSON string) or a JSON body. Null when absent or malformed. */
function parsePosition(raw: unknown): Fix | null {
  let v: unknown = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return null; } }
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.lat !== 'number' || typeof o.lng !== 'number') return null;
  return readFix({ lat: o.lat, lng: o.lng, accuracyM: typeof o.accuracyM === 'number' ? o.accuracyM : null, mocked: o.mocked === true });
}

/**
 * The host's verification decision.
 *
 * THE ONLY ENDPOINT THAT AWARDS POINTS. Guarded by a shared secret rather than
 * the user header, because the caller is the host console, not the traveller.
 * Replace with signed webhooks or mTLS before public launch.
 */
/**
 * Open an area on the database this process is talking to.
 *
 * THE ONLY WAY CONTENT REACHES A DURABLE OBJECT. `seed-db.ts` and the
 * `seed-area.ts` CLI both open a local SQLite file, so on Cloudflare there was
 * no way to get a quest in at all - which is how production spent a week
 * serving two Ko Sichang quests while the code, the deck and the field guide
 * all said five. See the note at the top of `area-opening.ts`.
 *
 * INSERT ONLY, plus retiring the quests the seed replaced. It never asserts
 * the seed over a row that exists and never touches another area, so it is
 * safe against a database with travellers in it - which `seed-db.ts`, with its
 * prune, is not, and says so by refusing.
 *
 * Guarded by the same operator secret as `/internal/verify`, and for the same
 * stated reason: replace with something better before public launch.
 */
/**
 * A new console key for a host, on a live server (docs/62).
 *
 * The lost-key procedure was "clear the hash and run add-host.ts again", which
 * needs a database file. A Durable Object has none, so on Cloudflare a lost
 * key could not be replaced and a host on the island could not be handed one.
 *
 * Guarded by the deployment's host secret, compared in constant time. The new
 * key is in the answer ONCE (no-store) and only its hash is kept; the old key
 * stops working at once, and every console session signed in with it ends, so
 * a key handed to the wrong person is shut out by issuing the next one. An
 * admin is refused: admins sign in with a username and password, and a key
 * route must not become a way round that. The log names the host, never the key.
 */
/** The operator's routes below share one check: the host secret, in constant time. */
const operatorRefused = (c: Context<AppEnv>): Response | null => {
  const secret = process.env.CHIVAGO_HOST_SECRET ?? '';
  const utf8 = new TextEncoder();
  if (!secret || !constantTimeEqual(utf8.encode(c.req.header('x-host-secret') ?? ''), utf8.encode(secret))) {
    return fail(c, 'FORBIDDEN', 'Host credentials required', 403);
  }
  return null;
};

/*
  The team reads these in Windows PowerShell 5.1, which takes JSON for Latin-1
  unless the answer names its encoding, and turns every Thai name to noise.
*/
app.use('/internal/*', async (c, next) => {
  await next();
  if (c.res.headers.get('content-type') === 'application/json') {
    c.res.headers.set('content-type', 'application/json; charset=utf-8');
  }
});

app.post('/internal/host-key', async (c) => {
  const refused = operatorRefused(c);
  if (refused) return refused;
  const body = (await c.req.json().catch(() => ({}))) as { hostId?: unknown };
  const hostId = typeof body.hostId === 'string' ? body.hostId.trim() : '';
  const host = row<{ id: string; name: string; role: string | null; type: string }>(
    db.prepare('SELECT id, name, role, type FROM hosts WHERE id = ?').get(hostId),
  );
  if (!host) return fail(c, 'NOT_FOUND', 'No such host', 404);
  if (host.role === 'admin' || host.type === 'admin') {
    return fail(c, 'BAD_REQUEST', 'Admins sign in with a username and password, not a key.', 400);
  }
  const key = generateApiKey();
  transact(db, () => {
    db.prepare('UPDATE hosts SET api_key_hash = ? WHERE id = ?').run(hashApiKey(key), host.id);
    db.prepare('DELETE FROM host_sessions WHERE host_id = ?').run(host.id);
  });
  console.log(`[chivago] new console key issued for host ${host.id}`);
  noStore(c);
  return ok(c, { hostId: host.id, name: host.name, key });
});

/**
 * Boats waiting for the team, and the team's answer (boat-desk-service.ts).
 *
 * A boat registered from the app reaches no traveller until somebody has
 * stood beside it and said it is the boat it says it is: it shows a PromptPay
 * id strangers pay. This is that somebody's door, behind the host secret like
 * every other route here. A refusal needs a reason, because the owner reads it.
 * A verify carries the `updatedAt` the team saw on the list, so it cannot
 * approve a version the owner saved after they looked.
 */
app.get('/internal/boats', (c) => {
  const refused = operatorRefused(c);
  if (refused) return refused;
  noStore(c);
  return ok(c, { boats: boatsWaiting(db) });
});

app.post('/internal/boats/:id/decide', async (c) => {
  const refused = operatorRefused(c);
  if (refused) return refused;
  const body = (await c.req.json().catch(() => ({}))) as { decision?: unknown; because?: unknown; updatedAt?: unknown };
  if (body.decision !== 'verify' && body.decision !== 'refuse') {
    return fail(c, 'BAD_REQUEST', 'decision must be verify or refuse', 400);
  }
  try {
    const boat = decideBoat(
      db, c.req.param('id'), body.decision, typeof body.because === 'string' ? body.because : null,
      new Date(), typeof body.updatedAt === 'string' ? body.updatedAt : null,
    );
    console.log(`[chivago] boat ${boat.id} ${boat.status}`);
    return ok(c, { boat });
  } catch (err) { return boatDeskFailure(c, err); }
});

/**
 * Local Picks for the team: every card's numbers, and whose card it is.
 *
 * Only the team may tie a card to a shop. An operator who could claim one
 * would be reading a competitor's numbers the same afternoon.
 */
app.get('/internal/local-picks', (c) => {
  const refused = operatorRefused(c);
  if (refused) return refused;
  noStore(c);
  return ok(c, localPickReport(db));
});

app.post('/internal/local-picks/:id/shop', async (c) => {
  const refused = operatorRefused(c);
  if (refused) return refused;
  const body = await boundedJson(c, 1024).catch(() => null) as { shopId?: unknown } | null;
  const link = linkLocalPick(db, c.req.param('id'), body?.shopId);
  console.log(`[chivago] local pick ${link.pickId} ${link.shopId === null ? 'unlinked' : `linked to shop ${link.shopId}`}`);
  return ok(c, link);
});

/**
 * A host for a real place: the municipality that runs the beach, the shop on
 * the food trail. The verifier of a quest is whoever is responsible for the
 * place it sends people to, not the ChivarGo team.
 *
 * Creates only. An id that exists is a 409, so this can never rename a host
 * or touch an admin; the key is answered once (no-store), hash kept.
 */
app.post('/internal/hosts', async (c) => {
  const refused = operatorRefused(c);
  if (refused) return refused;
  const body = (await c.req.json().catch(() => ({}))) as { id?: unknown; name?: unknown; type?: unknown };
  const id = typeof body.id === 'string' ? body.id.trim() : '';
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!/^h-[a-z0-9-]{2,60}$/.test(id) || !name || !isHostType(body.type)) {
    return fail(c, 'BAD_REQUEST', 'id must look like h-<letters-and-digits>, a name is required, and type must be a host type.', 400);
  }
  if (db.prepare('SELECT 1 FROM hosts WHERE id = ?').get(id)) {
    return fail(c, 'BAD_REQUEST', 'That host already exists. Use /internal/host-key for a new key.', 409);
  }
  const made = addHost(db, { id, name, type: body.type });
  console.log(`[chivago] host created: ${id}`);
  noStore(c);
  return ok(c, { hostId: id, name, key: made.key });
});

/**
 * Hand a quest to the host that verifies it. Its waiting proofs go with it:
 * the console's queue is the quests a host owns, so they appear in the new
 * host's queue on the next request. Decisions already made keep the reviewer
 * who made them.
 */
app.post('/internal/quests/host', async (c) => {
  const refused = operatorRefused(c);
  if (refused) return refused;
  const body = (await c.req.json().catch(() => ({}))) as { questId?: unknown; hostId?: unknown };
  const questId = typeof body.questId === 'string' ? body.questId.trim() : '';
  const hostId = typeof body.hostId === 'string' ? body.hostId.trim() : '';
  const quest = row<{ id: string; host_id: string }>(db.prepare('SELECT id, host_id FROM quests WHERE id = ?').get(questId));
  if (!quest) return fail(c, 'NOT_FOUND', 'No such quest', 404);
  const host = row<{ id: string; role: string | null; type: string }>(db.prepare('SELECT id, role, type FROM hosts WHERE id = ?').get(hostId));
  if (!host) return fail(c, 'NOT_FOUND', 'No such host', 404);
  if (host.role === 'admin' || host.type === 'admin') {
    return fail(c, 'BAD_REQUEST', 'An admin does not verify quests.', 400);
  }
  // Approved as one host's, by another. Moving it would undo who approved whom.
  if (hostQuestById(db, quest.id)) {
    return fail(c, 'BAD_REQUEST', 'A host wrote this activity. Close it and have the other host write its own.', 400);
  }
  db.prepare('UPDATE quests SET host_id = ? WHERE id = ?').run(host.id, quest.id);
  console.log(`[chivago] quest ${quest.id} moved from ${quest.host_id} to ${host.id}`);
  return ok(c, { questId: quest.id, from: quest.host_id, to: host.id });
});

/**
 * Which area a host may write activities for (host-quest-service.ts): a
 * university, or Ko Sichang. Null takes it away. The ADMIN page does the same
 * for somebody signed in; this is for before anybody can be.
 */
app.post('/internal/host-campus', async (c) => {
  const refused = operatorRefused(c);
  if (refused) return refused;
  const body = (await c.req.json().catch(() => ({}))) as { hostId?: unknown; campus?: unknown };
  const hostId = typeof body.hostId === 'string' ? body.hostId.trim() : '';
  if (body.campus !== null && !isHostQuestArea(body.campus)) {
    return fail(c, 'BAD_REQUEST', 'campus must be a university area or koh-sichang, or null.', 400);
  }
  const host = row<{ type: string; role: string | null }>(db.prepare('SELECT type, role FROM hosts WHERE id = ?').get(hostId));
  if (!host) return fail(c, 'NOT_FOUND', 'No such host', 404);
  if (!canWriteActivities(host)) return fail(c, 'BAD_REQUEST', 'An operator or an administrator does not write activities.', 400);
  setHostCampus(db, hostId, body.campus as AreaKey | null);
  console.log(`[chivago] host ${hostId} campus: ${body.campus ?? 'none'}`);
  return ok(c, { hostId, campus: body.campus });
});

/**
 * An invitation for the place that will verify some quests
 * (host-invite-service.ts). The operator decides WHO; the place receives a
 * link, opens it, types the reviewer's name, and is signed in with its quests.
 * The link is answered once and works once, for seven days.
 */
app.post('/internal/invites', async (c) => {
  const refused = operatorRefused(c);
  if (refused) return refused;
  const body = (await c.req.json().catch(() => ({}))) as { hostId?: unknown; name?: unknown; type?: unknown; questIds?: unknown };
  try {
    const made = createInvite(db, {
      hostId: typeof body.hostId === 'string' ? body.hostId : '',
      name: typeof body.name === 'string' ? body.name : '',
      type: body.type,
      questIds: body.questIds,
    });
    noStore(c);
    console.log(`[chivago] invitation created for host ${String(body.hostId)}`);
    return ok(c, { url: `${publicBase()}/console/invite/${made.token}`, expiresAt: made.expiresAt });
  } catch (err) {
    if (!(err instanceof HostInviteRefused)) throw err;
    const status = err.code === 'HOST_EXISTS' ? 409 : err.code === 'NO_SUCH_QUEST' ? 404 : 400;
    return fail(c, status === 404 ? 'NOT_FOUND' : 'BAD_REQUEST', err.message, status);
  }
});

app.post('/internal/open-area', async (c) => {
  const secret = process.env.CHIVAGO_HOST_SECRET;
  if (!secret) {
    return fail(c, 'FORBIDDEN', 'Host credentials required', 403);
  }
  if (secret.length < MIN_SECRET_LENGTH) {
    return fail(c, 'HOST_SECRET_UNSAFE', 'Host machine credential is not configured safely.', 503);
  }
  if (!constantTimeEqual(new TextEncoder().encode(c.req.header('x-host-secret') ?? ''), new TextEncoder().encode(secret))) {
    return fail(c, 'FORBIDDEN', 'Host credentials required', 403);
  }
  const body = (await boundedJson(c, 16 * 1024)) as {
    area?: unknown; photos?: unknown; text?: unknown; pins?: unknown;
  };
  if (!isAreaKey(body.area)) {
    return fail(c, 'BAD_AREA', `area must be one of ${AREAS.map((a) => a.key).join(', ')}`);
  }
  const result = openArea(db, body.area);
  /*
    `{ "photos": true }`, and only then.

    Opening an area INSERTS and never asserts the seed over a row that is
    already live - that is the promise which makes this route safe to run
    against a database with travellers in it. Photographs are the one
    exception the seed owns outright (the file is in this repository and its
    credit and licence are beside it), so `refreshPhotos` brings them in line
    - but it is a separate thing to ask for, said out loud in the body, and
    it reports which places changed rather than claiming the run was ordinary.

    It exists because Koniix went on the map with no photograph and one
    arrived an hour later: `seedArea` could not attach it, and the tool that
    could was on the Node side of a wall a Durable Object cannot cross.
  */
  const photosRefreshed = body.photos === true ? refreshPhotos(db, body.area) : [];
  /*
    `{ "text": true }`, the same bargain as the photographs: the meta line,
    the blurb, the tags and the safety phrase are the seed's to own, because
    no path in the application lets anybody edit them. A name, a layer or a
    position belongs to whoever moved it in the console and is never touched.
  */
  const textRefreshed = body.text === true ? refreshText(db, body.area) : [];
  /*
    `{ "pins": true }` moves the quests whose pin the seed has corrected.
    Whatever is still behind is reported on EVERY run, because an operator who
    did not ask has no other way to learn that the map is out of date.
  */
  const pinsMoved = body.pins === true ? refreshPins(db, body.area) : [];
  const pinsBehind = pinsBehindSeed(db, body.area);
  console.log(
    `[chivago] area ${result.area}: +${result.questsAdded}/${result.questsTotal} quests, `
    + `+${result.placesAdded}/${result.placesTotal} places, `
    + `retired ${result.retired.deleted.length} deleted / ${result.retired.kept.length} kept, `
    + `pins ${pinsMoved.length} moved / ${pinsBehind.length} behind the seed`,
  );
  /*
    The console keys a new host is issued are shown ONCE, by the CLI, to a
    person. This route is machine-to-machine over a shared secret, so it says
    how many were issued and not what they are - a key in a response body is a
    key in a log, in a proxy and in somebody's shell history.
  */
  return ok(c, {
    ...result, keys: undefined, keysIssued: result.keys.length, photosRefreshed, textRefreshed,
    pinsMoved, pinsBehind,
  });
});

/*
  WHO A DEVICE KEY BELONGS TO, FOR THE MARKET AND NOBODY ELSE.

  MarketVerse is a separate product with its own database, and it borrows
  identity from here rather than keeping its own buyers: it hands over the
  key the browser already holds and gets back the user id, so points can
  follow one person across both products. It gets nothing else - no name, no
  email, no phone, no position. A market that never holds those cannot lose
  them.

  ITS OWN SECRET, NOT THE HOST SECRET. CHIVAGO_HOST_SECRET approves quest
  proofs; a credential that can approve proofs has no business answering
  "who is this", and one that answers "who is this" must not be able to
  approve anything. Separate secrets also rotate separately, so a leak on the
  market's side is fixed without touching the team's tooling.

  ONE REFUSAL FOR EVERY WAY OF NOT BEING THE MARKET. Unset, too short and
  simply wrong all answer the same 403 after the same constant-time compare.
  The first version returned early for the first two, which made them
  measurably faster than a wrong guess, and answered 503 for a short secret -
  telling an unauthenticated caller that this deployment's market credential
  is weak. A weak value still has to be NOTICED, so it is logged by its
  length where an operator will see it, which is where that belongs.

  AN UNKNOWN KEY IS A NEGATIVE ANSWER, NOT AN ERROR. Missing, malformed,
  revoked and never-issued all answer 200 with `userId: null`. This was a 404
  on the argument that the caller has already proved it holds the secret -
  fair as far as it goes, but a status code that distinguishes "no such key"
  from "nothing was asked" answers "does this key exist?" for anybody who ever
  gets hold of that secret, and it keeps answering after the leak is fixed.
  Null also lets the market tell "I asked, and it is nobody" apart from "I
  could not ask", which every non-2xx here collapses into one.

  THROTTLED ON THE CALLING ADDRESS, before the secret is checked, so a guesser
  works against a ceiling rather than against the clock.
*/
app.post('/internal/market/whois', async (c) => {
  if (!marketLookupRateLimit.take(clientAddress(c))) {
    return fail(c, 'RATE_LIMITED', 'Too many identity lookups. Try again in a minute.', 429);
  }
  const secret = process.env.CHIVAGO_MARKET_SECRET;
  if (!marketSecretAccepted(secret, c.req.header('x-market-secret'))) {
    // Logged with its LENGTH, never its value - the rule in handoff section 2.
    // Only about THIS deployment's configuration; the answer below is
    // identical whether the secret is unusable or the caller simply wrong.
    if (!marketSecretUsable(secret)) {
      console.error(
        `[chivago] CHIVAGO_MARKET_SECRET is ${secret === undefined ? 'unset' : `${secret.length} characters`}; `
        + 'the market cannot ask who anybody is.',
      );
    }
    return fail(c, 'FORBIDDEN', 'Market credentials required', 403);
  }
  // Somebody's identity is nobody's to cache, least of all a proxy's.
  c.header('cache-control', 'no-store, private');
  c.header('x-content-type-options', 'nosniff');
  // `.catch` because a body that is not JSON is one more way of asking about
  // nobody, not a 500. The first version let that throw.
  const key = deviceKeyFrom(await boundedJson(c, 1024).catch(() => null));
  return ok(c, { userId: key === null ? null : resolveDevice(db, key) });
});

app.post('/internal/verify', async (c) => {
  const secret = process.env.CHIVAGO_HOST_SECRET;
  if (!secret) {
    return fail(c, 'FORBIDDEN', 'Host credentials required', 403);
  }
  if (secret.length < MIN_SECRET_LENGTH) {
    return fail(c, 'HOST_SECRET_UNSAFE', 'Host machine credential is not configured safely.', 503);
  }
  if (!constantTimeEqual(new TextEncoder().encode(c.req.header('x-host-secret') ?? ''), new TextEncoder().encode(secret))) {
    return fail(c, 'FORBIDDEN', 'Host credentials required', 403);
  }
  const body = (await boundedJson(c, 16 * 1024)) as {
    userId: string; questId: string; proofId: string; approved: boolean;
    reason?: string; hostId?: string;
  };

  // Scope the machine path the same way the console is scoped. The shared
  // secret is an operator credential, not a licence to approve another host's
  // work - callers MUST name the host they are acting for. The first version
  // only checked the host when one was given, so omitting it was a way round
  // the check; the comment above it said "must" and the code said "may".
  if (typeof body.hostId !== 'string' || !body.hostId) {
    return fail(c, 'HOST_REQUIRED', 'Name the host you are acting for.', 400);
  }
  if (!hostOwnsQuest(db, body.hostId, body.questId)) {
    return fail(c, 'FORBIDDEN', 'That quest belongs to another host', 403);
  }
  if (body.reason !== undefined && !isRejectionReasonKey(body.reason)) {
    return fail(c, 'INVALID_REASON', 'Not a rejection reason this app knows.', 400);
  }
  const proof = db.prepare('SELECT user_id,quest_id FROM proofs WHERE id=?').get(body.proofId) as
    | { user_id: string; quest_id: string } | undefined;
  if (!proof) return fail(c, 'PROOF_NOT_FOUND', 'Proof not found.', 404);
  if (proof.user_id !== body.userId || proof.quest_id !== body.questId) {
    return fail(c, 'PROOF_MISMATCH', 'Proof does not belong to that traveller and quest.', 403);
  }
  const result = resolveVerification(db, { ...body, reviewedBy: body.hostId });
  flushNotifications();
  return ok(c, result);
});

// ---------------------------------------------------------------------------
// Wallet + marketplace
// ---------------------------------------------------------------------------

app.get('/wallet', (c) => ok(c, getWallet(db, userId(c))));

app.get('/offers', (c) => {
  const offers = listOffers(db);
  return ok(c, offers, { total: offers.length });
});

/**
 * Redeem an offer.
 *
 * Handoff open question 4, resolved: this issues a real voucher (code, expiry,
 * merchant settlement record), debits inside one transaction with its ledger
 * row, and returns the voucher for the app to display as a QR.
 */
app.post('/offers/:id/redeem', (c) => {
  const id = userId(c);
  const offer = getOffer(db, c.req.param('id'));
  if (!offer) return fail(c, 'NOT_FOUND', 'No such offer', 404);
  if (!offer.available) return fail(c, 'UNAVAILABLE', 'This offer is not currently available');

  const voucherId = randomUUID();
  const now = new Date();
  // 30 days is long enough for a two-week holiday plus a change of plan, short
  // enough that the merchant's liability does not run indefinitely.
  const expires = new Date(now.getTime() + 30 * 86_400_000);

  const voucher = transact(db, () => {
    // The debit runs first: if the balance is short it throws and the voucher
    // is never written, so there is no unpaid voucher to reconcile.
    spendOnVoucher(db, {
      userId: id, voucherId, offerName: offer.name,
      merchant: offer.merchantShort, costPoints: offer.costPoints,
      // From the OFFER. A Green reward must not be buyable with sightseeing
      // points, or host-verified work stops being worth more than a walk.
      currency: offer.currency,
    });
    const code = `CG-${voucherId.slice(0, 8).toUpperCase()}`;
    db.prepare(
      // `value_thb` is SNAPSHOT here, not joined on read: a merchant
      // repricing next year must not reprice the voucher already in
      // somebody's phone. Null stays null - unpriced is not zero.
      `INSERT INTO vouchers (id, offer_id, user_id, merchant, code, cost_points,
         value_thb, issued_at, expires_at, status)
       VALUES (?,?,?,?,?,?,?,?,?,'active')`,
    ).run(voucherId, offer.id, id, offer.merchant, code, offer.costPoints,
          offer.valueTHB, now.toISOString(), expires.toISOString());
    return {
      id: voucherId, offerId: offer.id, userId: id, merchant: offer.merchant,
      code, costPoints: offer.costPoints, valueTHB: offer.valueTHB, issuedAt: now.toISOString(),
      expiresAt: expires.toISOString(), redeemedAt: null, status: 'active' as const, rewardName: offer.name,
    };
  });

  return ok(c, { voucher, balances: getWallet(db, id).balances });
});

/**
 * Vouchers.
 *
 * `SELECT *` returned raw DB rows, so this one endpoint answered in
 * snake_case while every other answered in camelCase - and the mobile client
 * declared the result as `Voucher[]`, whose fields are `costPoints` and
 * `offerId`. TypeScript believed the annotation, nothing ever read the
 * fields, and the lie survived. Found by capturing the contract for a second
 * client, which is the entire argument for capturing it.
 */
app.get('/vouchers', (c) => {
  const vouchers = vouchersOf(db, userId(c));
  return ok(c, vouchers, { total: vouchers.length });
});

// ---------------------------------------------------------------------------
// Listings and inquiries — docs/61. A question, not a booking.
// ---------------------------------------------------------------------------

/**
 * What operators offer, for anybody using the app.
 *
 * Behind a device key, exactly as `/offers` is - NOT on the public list. Every
 * phone running the app has a key, so nobody using it is shut out; putting
 * listings on PUBLIC_PATHS would be a decision to show them to the open web,
 * and that is a separate decision from building them.
 */
app.get('/listings', (c) => {
  const listings = listingCards(db);
  return ok(c, listings, { total: listings.length });
});

/**
 * The normalized room catalogue behind a published stay listing.
 * Draft properties deliberately answer 404 even when their id is guessed.
 */
app.get('/listings/:id/accommodation', (c) => {
  try {
    return ok(c, publicAccommodationDetail(db, c.req.param('id'), {
      checkIn: c.req.query('checkIn'), checkOut: c.req.query('checkOut'),
    }));
  } catch (err) {
    if (err instanceof AccommodationNotFound) return fail(c, 'NOT_FOUND', err.message, 404);
    if (err instanceof InvalidAccommodation) return fail(c, 'INVALID_STAY', err.message, 400);
    throw err;
  }
});

/**
 * Ask an operator a question.
 *
 * Every problem with the inquiry comes back at once rather than one per
 * attempt: named in the message, which is what the phone shows, and as a list
 * for a client that wants to place each one beside its field.
 */
app.post('/listings/:id/inquiries', async (c) => {
  const body = await c.req.json().catch(() => ({})) as {
    forDate?: unknown; partySize?: unknown; message?: unknown;
  };
  try {
    const inquiry = sendInquiry(db, {
      listingId: c.req.param('id'),
      userId: userId(c),
      forDate: String(body.forDate ?? ''),
      partySize: Number(body.partySize),
      message: String(body.message ?? ''),
    });
    return ok(c, inquiry);
  } catch (err) {
    if (err instanceof InvalidInquiry) {
      return c.json({ ok: false, code: 'INVALID_INQUIRY', error: err.message, problems: err.problems }, 400);
    }
    throw err;
  }
});

/** A traveller's own questions, newest first, each with its derived state. */
app.get('/inquiries', (c) => {
  const inquiries = travellerInquiries(db, userId(c));
  return ok(c, inquiries, { total: inquiries.length });
});

app.post('/inquiries/:id/withdraw', (c) => {
  try {
    return ok(c, withdrawInquiry(db, userId(c), c.req.param('id')));
  } catch (err) {
    if (err instanceof InvalidInquiry) return fail(c, 'INVALID_INQUIRY', err.message, 400);
    throw err;
  }
});

/*
  THE TRAVELLER'S HALF OF A BOOKING, and the half a fee hangs on.

  We do not hold the money, so without this an operator could say nobody came
  and decide their own bill. Both of these are idempotent: confirming an
  already-confirmed stay and cancelling an already-cancelled one both answer
  with the booking as it stands rather than an error, because a phone that
  retried on a bad connection has not done anything wrong.
*/
app.post('/inquiries/:id/booking/confirm', (c) => {
  try {
    return ok(c, confirmStay(db, userId(c), c.req.param('id')));
  } catch (err) {
    if (err instanceof InvalidInquiry) return fail(c, 'INVALID_INQUIRY', err.message, 400);
    throw err;
  }
});

app.post('/inquiries/:id/booking/cancel', (c) => {
  try {
    return ok(c, cancelBooking(db, {
      inquiryId: c.req.param('id'), by: 'traveller', actorId: userId(c),
    }));
  } catch (err) {
    if (err instanceof StayAlreadyStarted) return fail(c, 'ALREADY_STARTED', err.message, 400);
    if (err instanceof InvalidInquiry) return fail(c, 'INVALID_INQUIRY', err.message, 400);
    throw err;
  }
});

/* ------------------------------------------------- booking a room -- */
/*
  THE TRAVELLER'S SIDE OF A STAY: price it, hold it, pay for it, cancel it.

  Read accommodation-booking.ts before changing anything here. The short
  version is that NO MONEY MOVES: every payment is marked demo, and the settle
  endpoint is reachable from the traveller's own session, which is only
  acceptable because of that. A real payment rail moves settlement behind a
  provider webhook; until then this is the pretend-money surface and it is
  deliberately the only one.

  OFF UNLESS `CHIVAGO_STAY_BOOKING=1`. Every step that leads to a new booking
  asks `bookingClosed` first. Reading your own bookings and cancelling one do
  not: switching booking off must not strand somebody who already has a room.

  Each property also has its own switch, asked inside accommodation-booking.ts
  because only there is it known which property a hold belongs to.
*/

/** The refusals that are not simply a badly formed request. */
const BOOKING_STATUS: Readonly<Record<string, 402 | 403 | 409 | 429>> = {
  SOLD_OUT: 409, PAYMENT_DECLINED: 402, TOO_MANY_HOLDS: 429, BOOKING_CLOSED: 403,
};

const bookingFailure = (c: Context<AppEnv>, err: unknown): Response => {
  if (err instanceof InvalidBooking) {
    return fail(c, err.code, err.message, BOOKING_STATUS[err.code] ?? 400);
  }
  throw err;
};

const bookingClosed = (c: Context<AppEnv>): Response | null => stayBookingIsOpen() ? null : fail(
  c, 'BOOKING_CLOSED', 'Rooms cannot be booked in the app yet. You can ask the property a question instead.', 403,
);

/** What a stay would cost and whether it can be had. Claims nothing. */
app.post('/accommodation/quote', async (c) => {
  const closed = bookingClosed(c);
  if (closed) return closed;
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  try {
    return ok(c, quoteStay(db, body as never));
  } catch (err) { return bookingFailure(c, err); }
});

/*
  Claim the rooms while the traveller pays.

  The price is NOT taken from the body: quoteStay recomputes it from the rates
  inside the same transaction that writes the hold. A total that arrives in a
  request is a total the client chose.
*/
app.post('/accommodation/holds', async (c) => {
  const closed = bookingClosed(c);
  if (closed) return closed;
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  try {
    return ok(c, holdStay(db, userId(c), body as never));
  } catch (err) { return bookingFailure(c, err); }
});

/** A traveller's unfinished bookings, so one can be picked back up. */
app.get('/accommodation/holds', (c) => {
  const holds = openHolds(db, userId(c));
  return ok(c, holds, { total: holds.length });
});

app.post('/accommodation/holds/:id/payment', async (c) => {
  const closed = bookingClosed(c);
  if (closed) return closed;
  const body = await c.req.json().catch(() => ({})) as { method?: unknown };
  try {
    return ok(c, startPayment(db, userId(c), c.req.param('id'), body.method));
  } catch (err) { return bookingFailure(c, err); }
});

/*
  Settle the payment and write the booking.

  An outcome of 'failed' is here so the unhappy path can be walked
  deliberately rather than only by accident: a demo of a declined card, and
  the tests for what a decline leaves behind.
*/
app.post('/accommodation/payments/:id/settle', async (c) => {
  const closed = bookingClosed(c);
  if (closed) return closed;
  const body = await c.req.json().catch(() => ({})) as { outcome?: unknown };
  const outcome = body.outcome === 'failed' ? 'failed' : 'paid';
  try {
    return ok(c, settlePayment(db, userId(c), c.req.param('id'), outcome));
  } catch (err) { return bookingFailure(c, err); }
});

app.get('/accommodation/bookings', (c) => {
  const bookings = travellerBookings(db, userId(c));
  return ok(c, bookings, { total: bookings.length });
});

/*
  THE STAY DESK: the hotel extranet, for the operator's own phone.

  Everything below reads and writes as the caller's own host (see
  stay-desk-service.ts). There is no property id in any of these paths on
  purpose - the account resolves to exactly one property, so a request cannot
  name somebody else's by mistake or on purpose.
*/
const stayFailure = (c: Context, err: unknown) =>
  err instanceof StayDeskRefused ? fail(c, err.code, err.message, err.status)
    : err instanceof InvalidAccommodation ? fail(c, 'INVALID_STAY', err.message, 400)
    : handleError(c, err);

app.get('/stay', (c) => {
  try { return ok(c, stayDesk(db, userId(c))); } catch (err) { return stayFailure(c, err); }
});

app.post('/stay', async (c) => {
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  try { return ok(c, openStay(db, userId(c), body)); } catch (err) { return stayFailure(c, err); }
});

/*
  The sections the console's sidebar lists, each scoped to the signed-in
  operator's own host. NOT ONE OF THESE TAKES A PROPERTY ID: there is nowhere
  in the request to name somebody else's property, which is the same shape
  /stay itself has.
*/
app.get('/stay/bookings', (c) => {
  try { return ok(c, stayBookings(db, userId(c))); } catch (err) { return stayFailure(c, err); }
});
app.get('/stay/rooms', (c) => {
  try { return ok(c, stayRooms(db, userId(c))); } catch (err) { return stayFailure(c, err); }
});
app.get('/stay/rates', (c) => {
  try { return ok(c, stayRates(db, userId(c))); } catch (err) { return stayFailure(c, err); }
});
app.get('/stay/messages', (c) => {
  try { return ok(c, stayMessages(db, userId(c))); } catch (err) { return stayFailure(c, err); }
});
app.post('/stay/messages', async (c) => {
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  try { return ok(c, answerStayMessage(db, userId(c), body)); } catch (err) { return stayFailure(c, err); }
});
app.get('/stay/settings', (c) => {
  try { return ok(c, staySettings(db, userId(c))); } catch (err) { return stayFailure(c, err); }
});
app.post('/stay/settings/policies', async (c) => {
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  try { return ok(c, saveStayPolicies(db, userId(c), body)); } catch (err) { return stayFailure(c, err); }
});
/*
  RUNNING THE HOTEL, not just reading it. Each of these calls a service that
  already existed for the web console; what is new is that an owner with a
  phone can reach it. None takes a property id - see stay-operations.ts.
*/
const stayGet = (path: string, read: (c: Context) => unknown) =>
  app.get(path, (c) => {
    try { return ok(c, read(c)); } catch (err) { return stayFailure(c, err); }
  });
const stayPost = (path: string, write: (c: Context, body: Record<string, unknown>) => unknown) =>
  app.post(path, async (c) => {
    const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
    try { return ok(c, write(c, body)); } catch (err) { return stayFailure(c, err); }
  });

stayGet('/stay/front-desk', (c) => stayFrontDesk(db, userId(c), c.req.query('date')));
stayPost('/stay/check-in', (c, body) => stayCheckIn(db, userId(c), body));
stayPost('/stay/check-out', (c, body) => stayCheckOut(db, userId(c), body));
stayPost('/stay/undo-check-in', (c, body) => stayUndoCheckIn(db, userId(c), body));
stayPost('/stay/confirm-booking', (c, body) => stayConfirmBooking(db, userId(c), body));
stayPost('/stay/no-show', (c, body) => stayNoShow(db, userId(c), body));
stayGet('/stay/ledger', (c) => stayLedger(db, userId(c)));
stayPost('/stay/walk-in', (c, body) => stayWalkIn(db, userId(c), body));
stayPost('/stay/edit-booking', (c, body) => stayEditBooking(db, userId(c), body));

/*
  SETTING THE PLACE UP, from the same phone that runs it. See stay-setup.ts:
  the rules are the web console's own, reached through a second door.
*/
stayPost('/stay/rooms/add', (c, body) => stayAddRoomType(db, userId(c), body));
stayPost('/stay/rooms/edit', (c, body) => stayEditRoomType(db, userId(c), body));
stayPost('/stay/rooms/remove', (c, body) => stayRemoveRoomType(db, userId(c), body));
stayPost('/stay/rates/plan', (c, body) => stayAddRatePlan(db, userId(c), body));
stayPost('/stay/rates/set', (c, body) => staySetRates(db, userId(c), body));
stayPost('/stay/rates/plan/remove', (c, body) => stayRemoveRatePlan(db, userId(c), body));

/*
  The six-step editor. Steps four and five reuse the room and rate routes
  above, so only the property's own details need doors of their own.
*/
app.get('/stay/profile', (c) => {
  try { return ok(c, stayProfile(db, userId(c))); } catch (err) { return stayFailure(c, err); }
});
stayPost('/stay/profile/info', (c, body) => staySaveInfo(db, userId(c), body));
stayPost('/stay/profile/location', (c, body) => staySaveLocation(db, userId(c), body));
stayPost('/stay/profile/facilities', (c, body) => staySaveFacilities(db, userId(c), body));
stayPost('/stay/publish', (c) => stayPublish(db, userId(c)));

/*
  PHOTOGRAPHS.

  Multipart, bounded by the same MAX_BYTES every other upload in this
  server uses - 8 MB, enforced while the body is still being read rather
  than after it is all in memory. What the file IS gets decided by its own
  magic bytes inside the service, never by the name or the content-type
  the phone sent.
*/
app.get('/stay/photos', (c) => {
  try { return ok(c, stayPhotos(db, userId(c))); } catch (err) { return stayFailure(c, err); }
});

const PHOTO_LIMIT_TH = 'รูปต้องไม่เกิน 8 MB เลือกรูปที่เล็กกว่านี้';

/*
  A FILE THAT IS NOT A PHOTOGRAPH IS A REFUSAL, NOT A CRASH.

  `sniff` throws `UnsupportedUpload` - "Only JPEG, PNG and WebP photos are
  accepted" - and `stayFailure` knew nothing of that class, so it fell
  through to the generic handler and an owner who picked a PDF was told
  "Something went wrong on our side." The refusal was right; the words
  were a lie about whose fault it was. Found by sending a PHP file, not by
  a test; the unit tests only asserted that it threw, and it did.
*/
const stayPhotoFailure = (c: Context, err: unknown) =>
  (err instanceof UnsupportedUpload
    ? fail(c, 'INVALID_PHOTO', 'ใช้ได้เฉพาะไฟล์ JPG, PNG หรือ WebP', 415)
    : stayFailure(c, err));

const stayPhotoUpload = (
  path: string,
  save: (c: Context, bytes: Buffer, form: FormData) => Promise<StayPhotosView>,
) => app.post(path, async (c) => {
  /*
    THE BOUND IS 8 MB PLUS THE FORM'S OWN OVERHEAD, and the refusal names
    8, not the bound. `BodyTooLarge` writes the number it was given, so
    passing the bound straight through told an owner their photo had to be
    "under 9 MB" - a limit that is not the limit. Caught by sending a 9 MB
    file, not by a test.
  */
  let form: FormData;
  try {
    form = await boundedForm(c, MAX_BYTES + 64 * 1024);
  } catch (err) {
    if (err instanceof BodyTooLarge) return fail(c, 'PHOTO_TOO_BIG', PHOTO_LIMIT_TH, 413);
    return handleError(c, err);
  }
  const file = form.get('photo');
  if (!(file instanceof File)) return fail(c, 'PHOTO_REQUIRED', 'เลือกรูปก่อน', 400);
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length > MAX_BYTES) return fail(c, 'PHOTO_TOO_BIG', PHOTO_LIMIT_TH, 413);
  try { return ok(c, await save(c, bytes, form)); } catch (err) { return stayPhotoFailure(c, err); }
});

stayPhotoUpload('/stay/photos/property', (c, bytes, form) =>
  stayAddPropertyPhoto(db, userId(c), bytes, form.get('category')));
stayPhotoUpload('/stay/photos/room', (c, bytes, form) =>
  stayAddRoomPhoto(db, userId(c), form.get('roomTypeId'), bytes));
stayPost('/stay/photos/remove', (c, body) => stayRemovePhoto(db, userId(c), body));

stayGet('/stay/board', (c) => stayBoard(db, userId(c), c.req.query('date')));
stayPost('/stay/housekeeping', (c, body) => stayHousekeeping(db, userId(c), body));
stayGet('/stay/room-choices', (c) => stayRoomChoices(db, userId(c), c.req.query('reservationId')));
stayPost('/stay/assign-room', (c, body) => stayAssignRoom(db, userId(c), body));
stayPost('/stay/unassign-room', (c, body) => stayUnassignRoom(db, userId(c), body));
stayPost('/stay/auto-assign', (c, body) => stayAutoAssign(db, userId(c), body));

stayGet('/stay/folio', (c) => stayFolio(db, userId(c), c.req.query('reservationId')));
stayPost('/stay/folio/payment', (c, body) => stayRecordPayment(db, userId(c), body));
stayPost('/stay/folio/refund', (c, body) => stayRefund(db, userId(c), body));

stayGet('/stay/dashboard', (c) => stayDashboard(db, userId(c), c.req.query('date')));
stayGet('/stay/report', (c) => stayReport(db, userId(c), c.req.query('from'), c.req.query('to')));
stayGet('/stay/guests', (c) => stayGuests(db, userId(c), c.req.query('search')));

app.get('/stay/calendar', (c) => {
  try { return ok(c, stayCalendar(db, userId(c))); } catch (err) { return stayFailure(c, err); }
});

app.post('/accommodation/bookings/:id/cancel', async (c) => {
  const body = await c.req.json().catch(() => ({})) as { reason?: unknown };
  try {
    return ok(c, cancelTravellerBooking(db, userId(c), c.req.param('id'), String(body.reason ?? '')));
  } catch (err) { return bookingFailure(c, err); }
});

/**
 * A partner merchant's voucher marked used, by the operator. Idempotent.
 *
 * THIS ANSWERED ANY DEVICE KEY until 21 November 2026, which meant a traveller
 * could mark their own voucher used without going near the shop, or anybody's
 * voucher used if they had seen its code. A shop in the app now uses its own
 * counter (`/shops/:id/vouchers/:code/redeem`, owner only); this door is left
 * for partner offers settled outside the app, behind the host secret.
 */
app.post('/vouchers/:code/redeem', (c) => {
  const refused = operatorRefused(c);
  if (refused) return refused;
  const code = c.req.param('code');
  const row = db.prepare('SELECT * FROM vouchers WHERE code = ?').get(code) as
    | { status: string; expires_at: string }
    | undefined;
  if (!row) return fail(c, 'NOT_FOUND', 'Unknown voucher', 404);
  if (row.status === 'redeemed') return ok(c, { alreadyRedeemed: true });
  if (new Date(row.expires_at) < new Date()) {
    db.prepare("UPDATE vouchers SET status = 'expired' WHERE code = ?").run(code);
    return fail(c, 'EXPIRED', 'This voucher has expired', 410);
  }
  db.prepare("UPDATE vouchers SET status = 'redeemed', redeemed_at = ? WHERE code = ?").run(
    new Date().toISOString(), code);
  return ok(c, { alreadyRedeemed: false });
});

// ---------------------------------------------------------------------------
// Companions
// ---------------------------------------------------------------------------

/**
 * One creature per habitat, at the stage this traveller's evidence has reached.
 *
 * Derived on read from the ledger, never stored: the collection IS the
 * evidence, so there is nothing to keep in sync and nothing that can be
 * granted by any route.
 */
/**
 * The passport: which provinces have been visited, out of all 77.
 *
 * The client owns the province list and the arithmetic — it is pure and it
 * ships in core. The server owns the one thing only it knows: where this
 * traveller has actually been.
 */
/**
 * Statements a host filed that include this traveller's verified work - the
 * guest-facing half of the evidence layer (docs/31). The hotel's record is
 * something the guest whose work it counts can see and point at.
 */
app.get('/me/statements', (c) => ok(c, { statements: statementsIncluding(db, userId(c)) }));

// ---------------------------------------------------------------------------
// Stories (docs/44)
// ---------------------------------------------------------------------------

/** What is on the pin: approved, unexpired, newest first - and whether the door is open. */
app.get('/places/:id/stories', (c) => ok(c, { open: storiesOpen(db), stories: storiesAt(db, c.req.param('id')) }));

/**
 * Post one. Multipart: `file` (a clip or a photograph) and `caption`.
 * This is social content about a place, not proof of presence, so it does
 * not accept or store a location.
 * Pending until a host approves; the reply says so.
 */
app.post('/places/:id/stories', async (c) => {
  const contentType = c.req.header('content-type') ?? '';
  if (!contentType.includes('multipart/form-data')) {
    return fail(c, 'MULTIPART_REQUIRED', 'Send the story as multipart/form-data with a file.');
  }
  // The ceiling is applied while the body arrives, not after it is in memory:
  // the first version parsed first and measured second, which on the day
  // would have let anyone with the QR code fill the API's RAM with one file.
  let form: FormData;
  try {
    form = await boundedForm(c, STORY_FORM_MAX_BYTES);
  } catch (err) {
    if (err instanceof BodyTooLarge) throw new StoryTooLarge();
    throw err;
  }
  const file = form.get('file');
  if (!(file instanceof File)) return fail(c, 'FILE_REQUIRED', 'A clip or a photograph is needed.');
  const caption = form.get('caption');
  const story = await submitStory(db, {
    userId: userId(c),
    placeId: c.req.param('id'),
    bytes: Buffer.from(await file.arrayBuffer()),
    caption: typeof caption === 'string' ? caption : '',
  });
  return ok(c, story);
});

app.get('/passport', (c) => ok(c, {
  visited: visitedProvincesFor(db, userId(c)),
  // Drawn as a different stamp. Never merged into `visited`: a self-issued
  // stamp must not look like a geofenced one anywhere downstream.
  selfReported: selfReportedProvincesFor(db, userId(c)),
  /*
    Only the provinces this traveller has evidence in — one or two rows, not
    77. The full country and the species list are static core data the client
    already ships, so `provinceCompanions` assembles the other seventy-five
    sealed eggs locally rather than being told about them over a beach
    connection on every request.
  */
  evidence: provinceEvidenceFor(db, userId(c)),
}));

/**
 * The standing.
 *
 * Hosts ranked by approvals, and the caller's OWN record — never a list of
 * other travellers' names. That is a deliberate omission twice over:
 *
 *  - there is one traveller on this island, so a ranking of them would be a
 *    mirror, and `isRankable` in core makes the screen say so;
 *  - publishing a Thai user's name and activity beside a leaderboard is a
 *    PDPA question this product has not asked anybody yet, and the honest
 *    default until it does is not to publish it. `participants` is a count,
 *    which needs no consent to state.
 */
app.get('/standing', (c) => {
  const me = userId(c);
  const travellers = travellerStandings(db);
  const mine = travellers.find((t) => t.userId === me) ?? null;

  return ok(c, {
    hosts: rankHosts(hostStandings(db)),
    you: mine,
    participants: travellers.filter((t) => t.greenVerified > 0).length,
    // The caller's own place in the table, and nobody else's: the profile
    // shows "#2 of 5" without a single other name leaving the server.
    position: positionOf(travellers, me),
    rankedBy: RANKED_BY,
  });
});

// ---------------------------------------------------------------------------
// Parties
//
// A party is a VIEW over what its members separately earned. There is no
// shared wallet. Ownership transfer changes authorization, never balances: Green
// means a named host checked the work, so it cannot arrive by standing next to
// somebody who did it.
// ---------------------------------------------------------------------------

/** Who I am travelling with, and what we have done between us. */
app.get('/party', (c) => {
  const me = userId(c);
  const party = activePartyFor(db, me);
  if (!party) {
    // Solo is a real state, not an empty one - it is what everybody starts as.
    return ok(c, { party: null, summary: summarise([]), doesNot: PARTY_DOES_NOT });
  }
  return ok(c, {
    party,
    summary: summarise(membersOf(db, party.id, me)),
    doesNot: PARTY_DOES_NOT,
  });
});

/** Start one. The code is returned here and only its hash is stored. */
app.post('/party', async (c) => {
  const body = await c.req.json<{ name?: string }>().catch(() => ({} as { name?: string }));
  try {
    const { party, code } = createParty(db, userId(c), body.name ?? '');
    return ok(c, { party, code });
  } catch (err) {
    if (err instanceof PartyOwnershipError) return fail(c, err.code, err.message, err.status);
    throw err;
  }
});

app.post('/party/join', async (c) => {
  const body = await c.req.json<{ code?: string }>().catch(() => ({} as { code?: string }));
  if (!body.code) return fail(c, 'CODE_REQUIRED', 'Enter the code from whoever started the group.');
  const [me, address] = [userId(c), clientAddress(c)];
  if (tooManyWrongCodes(db, me, address)) {
    return fail(c, 'PARTY_TOO_MANY_TRIES',
      'Too many wrong codes. Wait ten minutes, then use the newest one.', 429);
  }
  try {
    return ok(c, { party: joinParty(db, me, body.code) });
  } catch (err) {
    if (err instanceof PartyOwnershipError) return fail(c, err.code, err.message, err.status);
    if (err instanceof PartyRefused) {
      if (err.reason === 'unknown') noteWrongCode(db, me, address);
      // Four reasons, four sentences. "Could not join" sends somebody to
      // retype a code that was never the problem.
      return fail(c, `PARTY_${err.reason.toUpperCase().replace('-', '_')}`,
        JOIN_REFUSAL[err.reason].en, 400);
    }
    throw err;
  }
});

app.post('/party/owner', async (c) => {
  try {
    const body = await boundedJson(c, 1_024) as { memberId?: unknown };
    if (typeof body.memberId !== 'string' || !body.memberId) return fail(c, 'MEMBER_REQUIRED', 'Choose a Party member.', 400);
    return ok(c, { party: transferPartyOwnership(db, userId(c), body.memberId) });
  } catch (err) {
    if (err instanceof PartyOwnershipError) return fail(c, err.code, err.message, err.status);
    throw err;
  }
});

app.post('/party/leave', (c) => {
  try { return ok(c, { left: leaveParty(db, userId(c)) > 0 }); }
  catch (err) {
    if (err instanceof PartyOwnershipError) return fail(c, err.code, err.message, err.status);
    throw err;
  }
});

/** Only the current owner may disband; the party survives anyone else leaving. */
app.post('/party/disband', (c) => {
  const party = activePartyFor(db, userId(c));
  if (!party) return fail(c, 'NO_PARTY', 'You are not in a group.', 404);
  if (!disbandParty(db, userId(c), party.id)) {
    return fail(c, 'NOT_YOURS', 'Only whoever started this group can disband it.', 403);
  }
  return ok(c, { disbanded: true });
});

const partyLiveFailure = (c: Context<AppEnv>, err: unknown) => {
  if (err instanceof PartyLiveError) return fail(c, err.code, err.message, err.status);
  if (err instanceof PartyRefused) return fail(c, 'PARTY_NOT_AVAILABLE', 'The party is not available.', 404);
  throw err;
};

/** Issue a fresh share code; only the owner receives the plaintext credential. */
app.post('/party/code', (c) => {
  try { return ok(c, { code: rotatePartyCode(db, userId(c)) }); }
  catch (err) { return partyLiveFailure(c, err); }
});

app.post('/party/photo', async (c) => {
  try {
    if (!(c.req.header('content-type') ?? '').includes('multipart/form-data')) return fail(c, 'MULTIPART_REQUIRED', 'Send multipart/form-data.', 400);
    const form = await boundedForm(c, 4 * 1024 * 1024); const file = form.get('photo');
    if (!(file instanceof File)) return fail(c, 'FILE_REQUIRED', 'Choose a party picture first.', 400);
    const url = await setPartyPhoto(db, userId(c), file.type, new Uint8Array(await file.arrayBuffer()));
    return ok(c, { photoUrl: url });
  } catch (err) { return partyLiveFailure(c, err); }
});

app.get('/party/:id/photo', async (c) => {
  const media = await readPartyPhoto(db, c.req.param('id'));
  if (!media) return fail(c, 'PHOTO_NOT_FOUND', 'Party picture not found.', 404);
  const body = new Uint8Array(media.bytes.byteLength);
  body.set(media.bytes);
  return c.body(body, 200, { 'content-type': media.mime, 'cache-control': 'private, max-age=300', 'x-content-type-options': 'nosniff' });
});

app.get('/party/live', (c) => {
  try { return ok(c, { members: liveMembers(db, userId(c)), meetingPoint: meetingPoint(db, userId(c)) }); }
  catch (err) { return partyLiveFailure(c, err); }
});

app.patch('/party/location-sharing', async (c) => {
  try {
    const body = await boundedJson(c, 1_024) as { enabled?: unknown };
    if (typeof body.enabled !== 'boolean') return fail(c, 'INVALID_SHARING', 'enabled must be true or false.', 400);
    return ok(c, { enabled: setLocationSharing(db, userId(c), body.enabled) && body.enabled });
  } catch (err) { return partyLiveFailure(c, err); }
});

app.put('/party/location', async (c) => {
  try {
    const body = await boundedJson(c, 4_096) as { latitude?: unknown; longitude?: unknown; accuracy?: unknown; heading?: unknown; speed?: unknown };
    updatePartyLocation(db, userId(c), { latitude: body.latitude, longitude: body.longitude, accuracy: body.accuracy, heading: body.heading, speed: body.speed });
    return ok(c, { updated: true });
  } catch (err) { return partyLiveFailure(c, err); }
});

app.put('/party/meeting-point', async (c) => {
  try {
    const body = await boundedJson(c, 4_096) as { latitude?: unknown; longitude?: unknown; label?: unknown };
    return ok(c, { meetingPoint: setMeetingPoint(db, userId(c), { latitude: body.latitude, longitude: body.longitude, label: body.label }) });
  } catch (err) { return partyLiveFailure(c, err); }
});

app.get('/party/messages', (c) => {
  try { return ok(c, { messages: partyMessages(db, userId(c), c.req.query('after'), Number(c.req.query('limit') ?? 100)) }); }
  catch (err) { return partyLiveFailure(c, err); }
});

app.post('/party/messages', async (c) => {
  try {
    const body = await boundedJson(c, 8_192) as { body?: unknown; kind?: unknown; pingKind?: unknown; placeId?: unknown };
    return ok(c, { message: addPartyMessage(db, userId(c), body) });
  } catch (err) { return partyLiveFailure(c, err); }
});

app.get('/party/itinerary', (c) => {
  try { return ok(c, { items: itinerary(db, userId(c)) }); }
  catch (err) { return partyLiveFailure(c, err); }
});

app.post('/party/itinerary', async (c) => {
  try {
    const body = await boundedJson(c, 2_048) as { placeId?: unknown };
    if (typeof body.placeId !== 'string' || !body.placeId) return fail(c, 'PLACE_REQUIRED', 'Choose a place.', 400);
    return ok(c, { items: addItineraryPlace(db, userId(c), body.placeId) });
  } catch (err) { return partyLiveFailure(c, err); }
});

app.delete('/party/itinerary/:placeId', (c) => {
  try { return ok(c, { items: removeItineraryPlace(db, userId(c), c.req.param('placeId')) }); }
  catch (err) { return partyLiveFailure(c, err); }
});

app.post('/party/finish', (c) => {
  try { return ok(c, { summary: finishPartyTrip(db, userId(c)) }); }
  catch (err) { return partyLiveFailure(c, err); }
});

app.get('/party/summaries/:id', (c) => {
  try { return ok(c, { summary: tripSummary(db, userId(c), c.req.param('id')) }); }
  catch (err) { return partyLiveFailure(c, err); }
});

const partyQuestFailure = (c: Context<AppEnv>, err: unknown) => {
  if (err instanceof PartyQuestError) return fail(c, err.code, err.message, err.status);
  throw err;
};

app.get('/party/quests/current', (c) => {
  try { return ok(c, { partyQuest: currentPartyQuest(db, userId(c)) }); }
  catch (err) { return partyQuestFailure(c, err); }
});

app.get('/party/quests/history', (c) => {
  try { return ok(c, { partyQuests: partyQuestHistory(db, userId(c)) }); }
  catch (err) { return partyQuestFailure(c, err); }
});

app.get('/party/quests/:id/progress', (c) => {
  try { return ok(c, { progress: partyQuestProgress(db, userId(c), c.req.param('id')) }); }
  catch (err) { return partyQuestFailure(c, err); }
});

app.get('/party/quests/:id', (c) => {
  try { return ok(c, { partyQuest: getPartyQuest(db, userId(c), c.req.param('id')) }); }
  catch (err) { return partyQuestFailure(c, err); }
});

app.post('/party/quests/select', async (c) => {
  try {
    const body = await boundedJson(c, 4_096) as { questId?: unknown; questType?: unknown; questMode?: unknown };
    return ok(c, { partyQuest: selectPartyQuest(db, userId(c), body) });
  } catch (err) { return partyQuestFailure(c, err); }
});

app.post('/party/quests/:id/start', (c) => {
  try { return ok(c, { partyQuest: startPartyQuest(db, userId(c), c.req.param('id')) }); }
  catch (err) { return partyQuestFailure(c, err); }
});

app.post('/party/quests/:id/cancel', (c) => {
  try { return ok(c, { partyQuest: cancelPartyQuest(db, userId(c), c.req.param('id')) }); }
  catch (err) { return partyQuestFailure(c, err); }
});

app.put('/party/quests/:id/assignments/:memberId', async (c) => {
  try {
    const body = await boundedJson(c, 2_048) as { assignment?: unknown };
    return ok(c, {
      partyQuest: assignPartyQuestMember(
        db, userId(c), c.req.param('id'), c.req.param('memberId'), body.assignment,
      ),
    });
  } catch (err) { return partyQuestFailure(c, err); }
});

app.post('/party/quests/:id/complete', (c) => {
  try { return ok(c, { partyQuest: completePartyQuest(db, userId(c), c.req.param('id')) }); }
  catch (err) { return partyQuestFailure(c, err); }
});

// ---------------------------------------------------------------------------
// Party invitations
//
// The discovery layer, and the one rule that shapes every route below: an
// invitation is posted at a PLACE, never at a person. No route here accepts a
// position, returns one, or could be made to leak one — `InviteListing` has
// nowhere to put it and this file never builds anything else.
//
// So there is deliberately no `GET /invites/nearby?lat=&lng=`. A client that
// wants to know what is near it already knows where it is; it asks `/places`
// with a bounding box, as it always has, and asks here about the places that
// came back. The server never learns where anybody is standing.
// ---------------------------------------------------------------------------

/** How many parties are asking at each place. A count, never a name. */
app.get('/invites/pins', (c) => {
  const ids = (c.req.query('places') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const counts = openInviteCounts(db, ids);
  const crowd = checkinsLastHour(db, ids);
  // Two kinds of fact, said separately and never added. The crowd figure is
  // history the island produced; the invitation count is a plan somebody
  // typed. `pinLine` keeps them apart in both languages.
  return ok(c, {
    pins: ids.map((id) => {
      const invitesOpen = counts.get(id) ?? 0;
      const checked = crowd.get(id)?.checkinsLastHour ?? 0;
      return { placeId: id, invitesOpen, checkinsLastHour: checked, line: pinLine(invitesOpen, checked) };
    }),
  });
});

/** The open invitations at one place, as a stranger may see them. */
app.get('/invites', (c) => {
  const placeId = c.req.query('place');
  if (!placeId) return fail(c, 'PLACE_REQUIRED', 'Ask about a place.');
  return ok(c, {
    invitations: listingsAt(db, placeId, userId(c)),
    doesNot: INVITE_DOES_NOT,
  });
});

/** What my own party currently has up, so a screen can offer to close it. */
app.get('/invites/mine', (c) => {
  const party = activePartyFor(db, userId(c));
  return ok(c, {
    invitation: party ? openInviteFor(db, party.id) : null,
    requests: requestsBy(db, userId(c)),
    doesNot: INVITE_DOES_NOT,
  });
});

/** Requests my party has to answer. Name and verified count, nothing else. */
app.get('/invites/requests', (c) => ok(c, { waiting: pendingFor(db, userId(c)) }));

/**
 * Post one.
 *
 * Eight refusals, eight sentences. A single "could not post" would send
 * somebody to change the wrong field — the same reason the join route below
 * has four.
 */
app.post('/invites', async (c) => {
  type PostBody = { placeId?: string; from?: string; until?: string; spaces?: number; note?: string };
  const body = await c.req.json<PostBody>().catch(() => ({} as PostBody));
  if (!body.placeId || !body.from || !body.until) {
    return fail(c, 'INVITE_INCOMPLETE', 'A place and a time are both needed.');
  }
  try {
    const invitation = postInvite(db, userId(c), {
      placeId: body.placeId,
      from: body.from,
      until: body.until,
      spaces: body.spaces ?? 1,
      note: body.note ?? null,
    });
    return ok(c, { invitation, doesNot: INVITE_DOES_NOT });
  } catch (err) {
    if (err instanceof InviteRefused) {
      const line = POST_REFUSAL[err.reason as keyof typeof POST_REFUSAL];
      return fail(c, `INVITE_${err.reason.toUpperCase().replaceAll('-', '_')}`,
        line?.en ?? 'That invitation cannot be posted.', 400);
    }
    throw err;
  }
});

/** Close it. Anybody in the party may, not only whoever posted it. */
app.post('/invites/:id/close', (c) =>
  ok(c, { closed: closeInvite(db, userId(c), c.req.param('id')) }));

/** Ask to come along. Writes a request; a human in the party decides. */
app.post('/invites/:id/request', (c) => {
  try {
    requestJoin(db, userId(c), c.req.param('id'));
    return ok(c, { asked: true });
  } catch (err) {
    if (err instanceof InviteRefused) {
      const line = REQUEST_REFUSAL[err.reason as keyof typeof REQUEST_REFUSAL];
      return fail(c, `REQUEST_${err.reason.toUpperCase().replaceAll('-', '_')}`,
        line?.en ?? 'That invitation cannot be joined.', 400);
    }
    throw err;
  }
});

/** Take it back. Only ever touches the asker's own row. */
app.post('/invites/:id/withdraw', (c) =>
  ok(c, { withdrawn: withdrawRequest(db, userId(c), c.req.param('id')) }));

/**
 * Say yes or no.
 *
 * Accepting joins them through the same checks a code join runs, so a party
 * that filled up between the ask and the answer refuses here rather than
 * growing to nine.
 */
app.post('/invites/:id/decide', async (c) => {
  type DecideBody = { userId?: string; accept?: boolean };
  const body = await c.req.json<DecideBody>().catch(() => ({} as DecideBody));
  if (!body.userId || typeof body.accept !== 'boolean') {
    return fail(c, 'DECISION_INCOMPLETE', 'Say who, and yes or no.');
  }
  try {
    const outcome = decideRequest(db, userId(c), c.req.param('id'), body.userId, body.accept);
    return ok(c, { outcome });
  } catch (err) {
    if (err instanceof InviteRefused) {
      const line = REQUEST_REFUSAL[err.reason as keyof typeof REQUEST_REFUSAL];
      return fail(c, `DECIDE_${err.reason.toUpperCase().replaceAll('-', '_')}`,
        line?.en ?? 'That request cannot be answered.', 400);
    }
    throw err;
  }
});

/** The reader's own ChangChang: its stage and its shelf, worked out from their Koh Sichang ledger rows. */
app.get('/changchang', (c) => ok(c, changChangFor(db, userId(c))));

app.get('/companions', (c) => {
  const evidence = habitatEvidenceFor(db, userId(c));
  /*
    DEFAULT_AREA, because a companion's evidence is not filed under an area:
    `habitatEvidenceFor` counts island days and approved quests across the
    whole ledger. Passing the pilot island is honest while the pilot is the
    only island a companion can be earned on. When evidence learns which area
    each day belongs to, the reader's area goes here, and `speciesIn` already
    takes it.
  */
  const companions = companionsFor(evidence, DEFAULT_AREA);
  return ok(c, { companions, summary: collectionSummary(companions), speciesAsOf: SPECIES_AS_OF });
});

// ---------------------------------------------------------------------------
// The Summoning (docs/68)
//
// A charm, earned, becomes a spirit - and nothing else. No route below
// touches `wallets`, writes to `ledger`, issues a voucher or grants EXP, and
// none of them takes a payment of any kind. That is not an omission; it is
// the line that keeps this a collection rather than a draw (docs/58).
// ---------------------------------------------------------------------------

/** The state, the collection counts, the live epoch's commitment and the published table. */
app.get('/summon', (c) => ok(c, summonState(db, userId(c))));

/** Every spirit; the unmet ones as a silhouette with a rarity and a court. */
app.get('/summon/collection', (c) => ok(c, {
  spirits: collectionFor(db, userId(c)),
  // The fashion that went into the same box, so the guide shows the whole
  // thing rather than the two thirds of it that are spirits.
  fashion: fashionFor(db, userId(c)),
}));

/** The traveller's own receipts, newest first. */
app.get('/summon/history', (c) => ok(c, { summons: historyFor(db, userId(c), num(c.req.query('limit'), 50)) }));

/**
 * Recheck one roll against the published seed.
 *
 * Public, deliberately, and by summon id alone: the point of a receipt is
 * that somebody who does not have an account can be handed one and check it.
 * It reveals a spirit key and two integers, which is what the receipt says
 * anyway, and no traveller's name.
 */
app.get('/summon/verify/:id', (c) => ok(c, verifySummon(db, c.req.param('id'))));

/**
 * One pull, or ten.
 *
 * `pulls` is 1 or 10 and nothing else: the ten has a published price and a
 * number in between would need one of its own. Anything unrecognised is read
 * as one rather than refused, so an older client that sends no body at all
 * keeps working.
 */
app.post('/summon', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    category?: unknown; quantity?: unknown; pulls?: unknown; idempotencyKey?: unknown;
  };
  if (body.category !== 'mascot' && body.category !== 'fashion') {
    return fail(c, 'BAD_REQUEST', 'Category must be mascot or fashion.');
  }
  const quantity = body.quantity ?? body.pulls;
  if (quantity !== 1 && quantity !== TEN_PULL_SIZE) {
    return fail(c, 'BAD_REQUEST', 'Quantity must be 1 or 10.');
  }
  if (typeof body.idempotencyKey !== 'string' || body.idempotencyKey.length < 8 || body.idempotencyKey.length > 128) {
    return fail(c, 'BAD_REQUEST', 'A unique idempotency key is required.');
  }
  return ok(c, pull(db, userId(c), {
    category: body.category,
    quantity,
    idempotencyKey: body.idempotencyKey,
  }));
});

/**
 * Choose one outright, for stardust. The door with no luck in it - see
 * `forge` in summon-service.ts for why it has to exist.
 */
app.post('/summon/forge', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { spirit?: string };
  if (typeof body.spirit !== 'string' || body.spirit === '') {
    return fail(c, 'BAD_REQUEST', 'Name the spirit to forge.');
  }
  return ok(c, forge(db, userId(c), body.spirit));
});

// ---------------------------------------------------------------------------
// Price Forecast
// ---------------------------------------------------------------------------

/**
 * A price BAND for a date, plus the months ahead.
 *
 * Server-side so the seasonality model and its dated constants live in one
 * place: a client that carried its own copy would keep quoting last year's
 * festival calendar after the server had moved on.
 */
app.post('/prices', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const asked = body?.category;
  const category = ['stay', 'ferry', 'flight', 'scooter'].includes(asked) ? asked : 'stay';
  const now = new Date();
  const date = typeof body?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
    ? body.date
    : islandDay(now);

  /*
    WHICH ISLAND THE PRICE IS FOR. This route answered without ever asking
    until 13 December 2026, and `BASELINE` is Samui's - so an app whose
    `DEFAULT_AREA` is `koh-sichang` was quoting a Donsak ferry fare and a
    flight to Samui's airport. Unknown or missing keys fall back to the
    default area rather than to Samui, so a caller that forgets the field
    gets the refusal below, never somebody else's numbers.
  */
  const area: AreaKey = isAreaKey(body?.area) ? body.area : DEFAULT_AREA;

  const outlook = outlookAhead(category, now, 6, area);
  const today = forecastPrice(category, date, now, area);

  /*
    An area with no sourced baseline is answered, not errored: the screen has
    something true to render, and the reason travels with it. `boat.ts` keeps
    `fare: null` on the Ko Loy crossings for the same reason - no published
    figure, and the ones in circulation contradict each other.
  */
  return ok(c, {
    today,
    outlook,
    cheapest: cheapestMonth(outlook),
    unsourced: today === null
      ? {
        area,
        reason: {
          en: 'No published rates for this island yet. Nothing here is guessed from another one.',
          th: 'ยังไม่มีราคาที่ประกาศไว้สำหรับเกาะนี้ และเราจะไม่เอาราคาของเกาะอื่นมาใส่แทน',
          zh: '尚无该岛的公开价格。我们不会用其他岛屿的价格来代替。',
        },
      }
      : null,
  });
});

// ---------------------------------------------------------------------------
// Smart Route
// ---------------------------------------------------------------------------

/**
 * How to get from one place to another, leg by leg.
 *
 * Both endpoints are place ids rather than raw coordinates: routing between
 * arbitrary points would imply a road network this does not have, and naming
 * the places keeps the answer honest about what it knows.
 */
app.post('/route', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const places = await listScoredPlaces(db, userId(c));
  const at = (id: unknown) => places.find((p) => p.id === id);
  const from = at(body?.from);
  const to = at(body?.to);
  if (!from || !to) {
    return fail(c, 'UNKNOWN_PLACE', 'Both ends of a journey have to be places we know.');
  }
  const way = (p: typeof from) => ({ id: p.id, name: p.name, lat: p.lat, lng: p.lng });
  // Every coastal place doubles as its own pier at pilot scale; when real
  // pier data lands this becomes a lookup rather than a coastline guess.
  return ok(c, smartRoute(way(from), way(to), places.map(way)));
});

// ---------------------------------------------------------------------------
// Wellness Engine
// ---------------------------------------------------------------------------

/** Record how someone says they feel. Appends; never overwrites. */
app.post('/wellness/mood', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  try {
    return ok(c, recordMood(db, userId(c), { mood: String(body?.mood ?? ''), note: body?.note }));
  } catch (err) {
    if (err instanceof UnknownMood) {
      return fail(c, 'UNKNOWN_MOOD', 'That is not one of the four moods.');
    }
    throw err;
  }
});

app.get('/wellness/mood', (c) => ok(c, moodHistory(db, userId(c))));

/**
 * Chiva Balance.
 *
 * Server-side because it reads the whole visit history and the air measured
 * at those places. Returns a null total with a reason when the trip is too
 * short to say anything - see `chivaBalance`.
 */
app.get('/wellness/balance', (c) => ok(c, balanceFor(db, userId(c))));

// ---------------------------------------------------------------------------
// Trip planner
// ---------------------------------------------------------------------------

/**
 * Plan one day on the island.
 *
 * Server-side because the inputs are: the traveller's stored profile, live air
 * per place, and the quest list with its geofences. A client that planned its
 * own day would be planning from whatever it last cached.
 *
 * `energy` overrides the profile's activity level for this one plan, so a
 * traveller can ask for a gentle day without changing who they are.
 */
app.post('/trip/plan', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const asked = body?.energy;
  const energy = asked === 'gentle' || asked === 'moderate' || asked === 'full' ? asked : undefined;

  const [places, profile] = [await listScoredPlaces(db, userId(c)), getProfile(db, userId(c))];
  // A day is planned in one area. The client says which; an older client
  // that says nothing gets everything, as before.
  const framed = isAreaKey(body?.area) ? areaByKey(body.area) : null;
  const inFrame = <T extends { lat: number; lng: number }>(list: T[]): T[] =>
    framed ? list.filter((x) => inArea(framed, x)) : list;
  // The last mood check-in shapes the day unless the traveller asked for
  // something else out loud. That is the deck's "เส้นทางบรรโลงใจ".
  const mood = latestMood(db, userId(c));
  return ok(c, planDay({
    profile,
    places: inFrame(places),
    quests: inFrame(listQuests(db)),
    energy,
    bias: mood ? routeBiasFor(mood.mood) : undefined,
  }));
});

// ---------------------------------------------------------------------------
// Impact
// ---------------------------------------------------------------------------

app.get('/impact/me', (c) => ok(c, getPersonalImpact(db, userId(c))));

/** A traveller's own tree promise and proof, never another person's record. */
app.get('/impact/trees', (c) => {
  const impact = treeImpactForUser(db, userId(c));
  return ok(c, {
    ...impact,
    lines: impact.lines.map((line) => {
      const sponsor = row<{ name_en: string; name_th: string }>(
        db.prepare('SELECT name_en, name_th FROM organisations WHERE id = ?').get(line.sponsorId),
      );
      const quest = row<{ name_en: string; name_th: string }>(
        db.prepare('SELECT name_en, name_th FROM quests WHERE id = ?').get(line.questId),
      );
      return {
        ...line,
        sponsorName: { en: sponsor?.name_en ?? line.sponsorId, th: sponsor?.name_th ?? line.sponsorId },
        questName: inThree(quest?.name_en ?? line.questId, quest?.name_th ?? line.questId),
      };
    }),
  });
});

/**
 * Community totals AND their targets.
 *
 * The design's bar percentages (83%, 67%, 74%, 50%, 40%) are placeholders. The
 * client computes actual/target from this payload, so correcting a target is a
 * database update, not an app release.
 */
app.get('/impact/community', (c) => {
  const year = num(c.req.query('year'), new Date().getFullYear());
  return ok(c, { year, metrics: getCommunityImpact(db, year) });
});

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

/**
 * Register this device for push.
 *
 * PDPA: the client only calls this AFTER the OS permission prompt is granted,
 * so arriving here is itself the consent signal. Revoking is a DELETE below,
 * and takes effect immediately.
 */
app.post('/notifications/device', async (c) => {
  const body = (await c.req.json()) as {
    token?: string; locale?: string; platform?: string;
  };
  try {
    registerDevice(db, {
      userId: userId(c),
      token: String(body.token ?? ''),
      locale: isLang(body.locale) ? body.locale : 'en',
      platform: body.platform ?? null,
    });
  } catch (err) {
    if (err instanceof InvalidPushToken) {
      return fail(c, 'INVALID_PUSH_TOKEN', 'That is not a valid device token.');
    }
    throw err;
  }
  return ok(c, { registered: true });
});

/** Turn push off for this device. The in-app inbox keeps working. */
app.delete('/notifications/device', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { token?: string };
  if (body.token) disableDevice(db, body.token);
  return ok(c, { disabled: true });
});

/** The in-app inbox. Bilingual, because inside the app there is room for both. */
app.get('/notifications', (c) => {
  const id = userId(c);
  return ok(c, { items: inbox(db, id), unread: unreadCount(db, id) });
});

app.post('/notifications/:id/read', (c) => {
  const id = userId(c);
  markRead(db, id, c.req.param('id'));
  return ok(c, { unread: unreadCount(db, id) });
});

app.post('/notifications/read-all', (c) => {
  const id = userId(c);
  markAllRead(db, id);
  return ok(c, { unread: 0 });
});

/**
 * Quiet hours, per person.
 *
 * The island default suits most people and not a night-shift worker, nor
 * somebody who would rather be woken than miss a quest result. SOS ignores
 * this setting entirely and always will.
 */
app.get('/notifications/quiet', (c) => ok(c, getQuietPreference(db, userId(c))));

app.put('/notifications/quiet', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    enabled?: boolean; from?: number; until?: number;
  };
  return ok(c, setQuietPreference(db, userId(c), body));
});

// ---------------------------------------------------------------------------
// Safety Shield + SOS
// ---------------------------------------------------------------------------

app.get('/shield', (c) => ok(c, getShield()));

/**
 * The app polls this on launch and on every screen change, so a live alert
 * survives navigation, a crash and a reinstall.
 */
app.get('/sos', (c) => ok(c, activeAlert(db, userId(c))));

app.post('/sos', async (c) => {
  const id = userId(c);
  const body = (await c.req.json().catch(() => ({}))) as {
    lat?: unknown; lng?: unknown; note?: unknown;
  };
  // No fix is recorded as no fix. The first version substituted Bophut, and
  // the desk could not tell that pin from a real one.
  const fix = isOnEarth(body) ? body : null;
  const lat = fix?.lat ?? null;
  const lng = fix?.lng ?? null;

  const alert = fireAlert(db, {
    userId: id,
    lat,
    lng,
    locationLabel: fix ? whereIs(lat, lng).en : 'Position unknown · ไม่ทราบตำแหน่ง',
    note: typeof body.note === 'string' ? body.note.slice(0, 500) : null,
  });
  // Push to contacts NOW rather than on the next dispatch tick. Up to a minute
  // of latency is acceptable for a quest approval; it is not for this.
  flushNotifications();
  return ok(c, alert);
});

/**
 * Live position while an alert runs.
 *
 * Accepts a single fix OR a batch. The batch exists because a phone in a
 * mangrove loses signal for twenty minutes and then flushes everything it
 * recorded while offline; sending those one at a time over a returning
 * connection is how you lose half of them.
 */
app.post('/sos/position', async (c) => {
  const body = (await c.req.json()) as {
    lat?: number; lng?: number; accuracyM?: number; recordedAt?: string;
    source?: PositionSource;
    fixes?: { lat: number; lng: number; accuracyM?: number; recordedAt: string; source?: PositionSource }[];
  };

  const alert = activeAlert(db, userId(c));
  if (!alert) return fail(c, 'NO_ACTIVE_ALERT', 'No alert is running.', 404);

  // One broken fix in a flushed queue must not cost the good ones, and must not
  // reach the alert: half a position moved the pin to a place nobody was.
  const sent = Array.isArray(body.fixes) && body.fixes.length > 0
    ? body.fixes
    : [{
        lat: body.lat, lng: body.lng,
        accuracyM: body.accuracyM ?? null,
        recordedAt: body.recordedAt ?? new Date().toISOString(),
        source: body.source ?? 'foreground' as const,
      }];
  const fixes: PositionFix[] = sent
    .filter((f) => isOnEarth(f))
    .filter((f) => !Number.isNaN(Date.parse(f.recordedAt)));

  if (fixes.length === 0) return fail(c, 'LOCATION_REQUIRED', 'A position is required.');

  const result = recordPositions(db, alert.id, fixes);
  return ok(c, {
    alert: activeAlert(db, userId(c)),
    recorded: result.recorded,
    duplicates: result.duplicates,
  });
});

app.delete('/sos', (c) => {
  cancelAlert(db, userId(c));
  return ok(c, { cancelled: true });
});

// -- Emergency contacts -----------------------------------------------------

app.get('/sos/contacts', (c) => ok(c, listContacts(db, userId(c))));

app.post('/sos/contacts', async (c) => {
  const body = (await c.req.json()) as {
    name?: string; phone?: string; relationship?: string; linkedUserId?: string;
  };
  const name = String(body.name ?? '').trim();
  if (!name) return fail(c, 'NAME_REQUIRED', 'A contact needs a name.');
  return ok(
    c,
    addContact(db, {
      userId: userId(c),
      name,
      phone: body.phone,
      relationship: body.relationship,
      linkedUserId: body.linkedUserId,
    }),
  );
});

app.delete('/sos/contacts/:id', (c) => {
  removeContact(db, userId(c), c.req.param('id'));
  return ok(c, { removed: true });
});

// ---------------------------------------------------------------------------

/**
 * Listen only when this file IS the program.
 *
 * Importing it used to bind a port as a side effect, which meant the app
 * could not be exercised in-process - every test had to spawn a real server
 * on a real port and hope nothing else held it. The contract capture needs
 * exactly that in-process access, and so would any future route test.
 */

export { app, db };
