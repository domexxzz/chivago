/**
 * The demo build's stand-in for the API.
 *
 * A static host has no server, so this answers `fetch` from a snapshot of real
 * responses captured from the running API — same shapes, same data, same
 * envelope. Reads are the snapshot; writes mutate an in-memory copy so the
 * loop a judge actually walks (check in, then review because you were there,
 * then redeem) behaves the way it does against the real thing.
 *
 * What it is NOT: persistence. Everything resets on reload, which is why the
 * build carries a visible DEMO mark. And it is not the server's judgement —
 * the real geofence, the real host verification and the real idempotency all
 * live in `apps/api` and are exercised by 509 tests there, not here.
 */

import {
  DEFAULT_AREA, SPECIES_AS_OF, cheapestMonth, chivaBalance, collectionSummary, companionsFor,
  type AreaKey,
  forecastPrice, islandDay,
  outlookAhead, planDay, progressionFor, routeBiasFor, smartRoute, summarise,
  areaByKey, inArea, isAreaKey, islandDateKey, medalsView, type ExploredPlace,
  SEED_QUESTS, boardFeed, monsterState, monstersAt,
  INVITE_DOES_NOT, pinLine, NO_WEATHER, SEED_PLACES, changChangRoom,
} from '@chivago/core';
import snapshot from './fixtures.json';
import { createInquiryDesk, type DeskAnswer } from './inquiries.ts';
import { DEMO_AUTHOR, demoAuthor, demoClips, demoFollow, demoNewPost } from './clips.ts';
import { demoCourts } from './courts.ts';
import { demoStalls } from './stalls.ts';
import { createSummoning } from './summoning.ts';
import { demoQuestDetail, demoQuestList } from './quests.ts';

type Json = Record<string, unknown>;
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/**
 * Days the demo visitor had already spent in each habitat before opening this.
 *
 * A companion hatches on a SECOND day in a habitat, and a demo is one
 * sitting. Without a prior day nothing here could ever hatch, and the
 * collection would be a row of eggs with no way to open them - which is
 * exactly the bug this seeding exists to stop hiding.
 *
 * This is seeded history, not a seeded result: the stage is still computed
 * by the real `companionsFor` from days it is given, and a visitor who
 * checks in nowhere still sees nothing in Wellness or Quest.
 */
/**
 * What the demo visitor had already done before opening this, per habitat.
 *
 * Mirrors what `demo:reset` seeds on the real API, because two demos of one
 * product that disagree are worse than one demo. `days` hatch an egg at two;
 * `verified` is a host-approved quest, the only thing that grows a companion.
 *
 * The spread is chosen so all three stages are on screen at once - an egg, a
 * hatchling and a grown animal side by side is the only way the difference
 * between them explains itself. The first version gave one day to two
 * habitats and no verified quests at all, so the collection was two eggs and
 * nothing else: five drawn animals that nobody opening the demo could see.
 *
 * Every habitat is past the egg, because the owner asked for all five
 * ANIMALS on screen and an egg is not one. Wellness used to sit at one day
 * so the presenter could hatch it live at Lamai; that moment is worth less
 * than five drawn creatures a judge can see at a glance, and the live hatch
 * still exists on the real app - check in at Building 13, walk to the
 * viewpoint, and the egg opens on stage from real evidence.
 *
 * Two grown and three hatchlings, not five grown: the difference between the
 * stages is still on screen, which is the other thing this spread is for.
 */
const PRIOR: Record<string, { days: number; verified: number }> = {
  Safe:     { days: 3, verified: 1 },
  Quest:    { days: 1, verified: 1 },
  Food:     { days: 3, verified: 0 },
  Green:    { days: 2, verified: 0 },
  Wellness: { days: 2, verified: 0 },
};

const state = {
  routes: clone(snapshot) as Record<string, unknown>,
  /** Live public posts, copied only when a guest opens the feed. Mutated here, never remotely. */
  communityPosts: null as Json[] | null,
  checkins: [] as string[],
  /** Self-issued stamps: recorded, not scored. */
  selfVisits: [] as string[],
  /** Mood check-ins, appended the way the server appends them. */
  moods: [] as { at: string; mood: string; note: string | null }[],
  /** The party this session started, if any. One visitor, so never joined. */
  party: null as { id: string; name: string; createdBy: string; createdAt: string; code: string } | null,
  seq: 0,
};

/**
 * A refusal, in the envelope the client already understands.
 *
 * The real API says no with a code the app branches on - LOGIN_REQUIRED,
 * LINK_UNKNOWN - and the screens render that sentence. A demo that answered
 * every write with success would be demonstrating a product that cannot say
 * no, which is not this one.
 */
class Refused {
  readonly code: string;
  readonly error: string;

  constructor(code: string, error: string) {
    this.code = code;
    this.error = error;
  }
}
const refuse = (code: string, error: string) => new Refused(code, error);

/**
 * Two invitations, so the discovery screen has something to show.
 *
 * Seeded for the same reason `PRIOR` is: a demo is one sitting with one
 * visitor, and nobody else is out there to post anything. Without these the
 * screen would be a correct, working, entirely empty list — which teaches a
 * judge nothing about the feature and reads as broken.
 *
 * They are SHAPES, not claims. No position is stored here because none is
 * stored anywhere: `InviteListing` has nowhere to put one, and the demo
 * cannot invent a field the type does not have.
 */
const DEMO_INVITES = [
  {
    id: 'demo-inv-1', placeId: 'mangrove',
    partyName: 'Two slow walkers', missionsVerified: 7,
    spacesLeft: 2, note: 'Clean up, then find breakfast', hours: [1, 4] as const,
  },
  {
    id: 'demo-inv-2', placeId: 'mangrove',
    partyName: 'Film camera club', missionsVerified: 0,
    spacesLeft: 1, note: 'Shooting in the late light', hours: [6, 8] as const,
  },
  {
    id: 'demo-inv-3', placeId: 'namuang',
    partyName: 'Up before the heat', missionsVerified: 3,
    spacesLeft: 3, note: null, hours: [2, 5] as const,
  },
];

/** Which invitations this visitor has already asked to join, this sitting. */
const asked = new Set<string>();

/**
 * Stays & tours: one made-up operator, labelled as one, and this sitting's
 * questions to it. `inquiries.ts` says what it refuses and why.
 */
const desk = createInquiryDesk();
const settle = <T,>(r: DeskAnswer<T>) => (r.ok ? r.value : refuse(r.code, r.error));

const demoListing = (i: (typeof DEMO_INVITES)[number]) => {
  const now = Date.now();
  return {
    id: i.id,
    placeId: i.placeId,
    from: new Date(now + i.hours[0] * 3_600_000).toISOString(),
    until: new Date(now + i.hours[1] * 3_600_000).toISOString(),
    spacesLeft: i.spacesLeft,
    note: i.note,
    state: 'open' as const,
    partyName: i.partyName,
    missionsVerified: i.missionsVerified,
    yours: false,
  };
};

/** The party screen, computed from this session rather than replayed. */
const partyNow = () => {
  const fixture = state.routes['/party'] as { doesNot: unknown };
  if (!state.party) return { party: null, summary: summarise([]), doesNot: fixture.doesNot };
  const w = wallet();
  const green = w.ledger.filter((r) => r.kind === 'quest_reward' && r.currency === 'green');
  const { code: _code, ...party } = state.party;
  return {
    party,
    summary: summarise([{
      userId: 'demo-user', displayName: 'Traveller', you: true,
      missionsVerified: green.length,
      greenEarned: green.reduce((n, r) => n + (r.amount as number), 0),
      provinces: ['TH-84'],
    }]),
    doesNot: fixture.doesNot,
  };
};

/**
 * Balance, computed rather than replayed.
 *
 * `chivaBalance` is pure and lives in core, so the demo runs the real one over
 * whatever the visitor has actually done in this session. Checking in three
 * times genuinely turns the number on.
 */
const balanceNow = () => {
  const places = state.routes['/places'] as { id: string; layer: string; metrics: { aqi: number; crowdDensity: number } }[];
  const visits = state.checkins.flatMap((id) => {
    const p = places.find((x) => x.id === id);
    return p ? [{ at: now(), layer: p.layer, aqi: p.metrics.aqi, crowdDensity: p.metrics.crowdDensity }] : [];
  });
  return chivaBalance({
    moods: state.moods as never,
    visits,
    walkedKmPerDay: visits.length === 0 ? [] : [visits.length * 1.4],
  });
};

const id = (prefix: string) => `${prefix}-${(++state.seq).toString().padStart(4, '0')}`;
const now = () => new Date().toISOString();

const wallet = () => state.routes['/wallet'] as {
  balances: { trip: number; green: number };
  progression: unknown;
  ledger: Json[];
};

/**
 * The summoning, which counts its own charms off the wallet above rather than
 * being handed a number. `summoning.ts` says what it answers and what it
 * refuses to claim.
 */
const summoning = createSummoning(() => wallet().ledger);

/** Move points and EXP the way the real ledger does: append, never overwrite. */
function credit(
  amount: number,
  currency: 'trip' | 'green',
  label: string,
  host: string,
  kind: string,
  /** What the row is about, so the app can phrase it in the reader's language. */
  subject: string | null = null,
  /**
   * The server's own ref, where its SHAPE is read by something downstream.
   *
   * A check-in's ref ends in the island day, and `charmsFrom` counts charms by
   * reading that tail off exactly these rows - so a check-in made in the demo
   * has to carry the day or it earns nothing, and the summoning would show the
   * visitor a charm count that their own check-in could not move. Everything
   * nobody reads keeps `demo:<n>`.
   */
  sourceRef: string | null = null,
) {
  const w = wallet();
  w.balances[currency] += amount;
  w.ledger.unshift({
    id: id('l'), label, subject, occurredAt: now(), host,
    amount, currency, exp: Math.max(0, amount), kind,
    sourceRef: sourceRef ?? `demo:${state.seq}`,
  });
  const exp = w.ledger.reduce((n, r) => n + (r.exp as number), 0);
  w.progression = progressionFor(exp);
}

/** Writes, in the order a traveller meets them. */
const writes: Record<string, (body: Json, m: RegExpMatchArray) => unknown> = {
  // Community actions are deliberately complete in the presentation
  // sandbox: the feed is copied into memory, then likes, comments, shares
  // and new posts change only that copy until the page is reloaded.
  'POST /community/posts': (body) => {
    const place = (state.routes['/places'] as { id: string; name: Json }[] | undefined)?.find((p) => p.id === body.placeId);
    const post = demoNewPost(body, now(), id('demo-post'), place ? { id: place.id, name: place.name } : null);
    (state.communityPosts ??= []).unshift(post);
    return post;
  },
  'DELETE /community/posts/:id': (_body, m) => {
    const held = state.communityPosts ?? [];
    if (!held.some((item) => item.id === m[1] && item.mine)) return refuse('NOT_FOUND', 'Post not found');
    state.communityPosts = held.filter((item) => item.id !== m[1]);
    return { deleted: true };
  },
  'POST /community/posts/:id/save': (_body, m) => {
    const post = state.communityPosts?.find((item) => item.id === m[1]);
    if (!post) return refuse('NOT_FOUND', 'Post not found');
    post.savedByMe = !post.savedByMe;
    return { saved: post.savedByMe };
  },
  // Out of this visitor's copy, as it would be out of a member's feed. Nobody is told.
  'POST /community/posts/:id/report': (_body, m) => {
    state.communityPosts = (state.communityPosts ?? []).filter((item) => item.id !== m[1]);
    return { reported: true };
  },
  'POST /community/authors/:id/follow': (_body, m) =>
    demoFollow(state.communityPosts ?? [], m[1]!) ?? refuse('NOT_FOUND', 'Person not found'),
  'POST /community/posts/:id/like': (_body, m) => {
    const post = state.communityPosts?.find((item) => item.id === m[1]);
    if (!post) return refuse('NOT_FOUND', 'Post not found');
    post.likedByMe = !post.likedByMe;
    post.likeCount = Math.max(0, Number(post.likeCount ?? 0) + (post.likedByMe ? 1 : -1));
    return { liked: post.likedByMe, likeCount: post.likeCount };
  },
  'POST /community/posts/:id/comments': (body, m) => {
    const post = state.communityPosts?.find((item) => item.id === m[1]);
    if (!post) return refuse('NOT_FOUND', 'Post not found');
    const comment = {
      id: id('demo-comment'), body: String(body.body ?? ''), createdAt: now(),
      author: DEMO_AUTHOR,
    };
    const comments = (post.comments as Json[] | undefined) ?? [];
    comments.push(comment);
    post.comments = comments;
    post.commentCount = comments.length;
    return comment;
  },
  'POST /community/posts/:id/share': (_body, m) => {
    const post = state.communityPosts?.find((item) => item.id === m[1]);
    if (!post) return refuse('NOT_FOUND', 'Post not found');
    post.shareCount = Number(post.shareCount ?? 0) + 1;
    return { shareCount: post.shareCount };
  },

  // -- accounts and parties: the four screens that were "Not in the demo
  // build" since they arrived, because nobody re-captured after adding them.
  'POST /devices': () => ({ userId: 'demo-user', deviceKey: 'chvg_dev_demo-build-only' }),
  'POST /auth/register': (body) => {
    const accType = (body.accountType === 'operator' ? 'operator' : 'traveller') as 'traveller' | 'operator';
    const bizName = body.accountType === 'operator' ? String(body.businessName ?? 'สถานประกอบการเดโม') : null;
    const bizType = body.accountType === 'operator' ? String(body.businessType ?? 'other') : null;
    const name = String(body.fullName ?? bizName ?? 'Demo Traveller');
    const email = String(body.email ?? 'demo@example.com');
    const phone = String(body.phone ?? '0812345678');

    state.routes['/account'] = {
      userId: 'demo-user',
      accountType: accType,
      businessName: bizName,
      businessType: bizType,
      fullName: name,
      email,
      phone,
      devices: [{ label: 'This device', createdAt: now(), lastSeenAt: now(), current: true }],
    };

    return {
      userId: 'demo-user',
      deviceKey: 'chvg_dev_demo-build-only',
      name,
      email,
      phone,
      accountType: accType,
      businessName: bizName,
      businessType: bizType,
    };
  },
  'POST /auth/login': (body) => {
    const id = String(body.identifier ?? '').trim();
    if (!id || !body.password) return refuse('INVALID_CREDENTIALS', 'อีเมล เบอร์โทรศัพท์ หรือรหัสผ่านไม่ถูกต้อง');
    const email = id.includes('@') ? id : 'demo@example.com';
    const phone = id.includes('@') ? '0812345678' : id;

    const prior = state.routes['/account'] as { accountType?: 'traveller' | 'operator'; businessName?: string | null; fullName?: string } | undefined;
    const isExplicitOperator = body.accountType === 'operator' || (!body.accountType && prior?.accountType === 'operator');
    const accType: 'traveller' | 'operator' = isExplicitOperator ? 'operator' : 'traveller';
    const bizName = accType === 'operator' ? (prior?.businessName ?? 'เกาะสมุย อีโค่ รีสอร์ท & คาเฟ่') : null;
    const name = prior?.fullName ?? (accType === 'operator' ? 'คุณสมเกียรติ ยั่งยืน (เจ้าของร้าน)' : 'Demo Traveller');

    state.routes['/account'] = {
      userId: 'demo-user',
      accountType: accType,
      businessName: bizName,
      fullName: name,
      email,
      phone,
      devices: [{ label: 'This device', createdAt: now(), lastSeenAt: now(), current: true }],
    };

    return {
      userId: 'demo-user',
      deviceKey: 'chvg_dev_demo-build-only',
      name,
      email,
      phone,
      accountType: accType,
      businessName: bizName,
    };
  },
  'PUT /account/profile': (body) => {
    const prior = (state.routes['/account'] as Json | undefined) ?? {
      userId: 'demo-user', accountType: 'traveller', businessName: null,
      fullName: 'Demo Traveller', username: 'demo', email: 'demo@example.com', phone: '0812345678', devices: [],
    };
    const next = { ...prior, fullName: String(body.fullName ?? prior.fullName), email: String(body.email ?? prior.email), phone: String(body.phone ?? prior.phone) };
    state.routes['/account'] = next;
    return next;
  },
  'POST /account/link-code': () => ({ code: 'DEMO' + String(++state.seq).padStart(4, '0'), expiresInMs: 600_000 }),
  // There is one visitor and one phone, so there is nothing to claim from.
  'POST /account/claim': () => refuse('LINK_UNKNOWN', 'That code is not one this demo issued. Nothing is saved here, so there is no second phone to link.'),
  'POST /account/logout': () => ({ loggedOut: true }),
  'POST /account/devices/revoke': () => refuse('NO_SUCH_DEVICE', 'This demo has one phone: the one you are holding.'),
  'POST /party': (body) => {
    state.party = {
      id: id('party'), name: String(body.name ?? 'Our trip') || 'Our trip',
      createdBy: 'demo-user', createdAt: now(), code: `DM${String(++state.seq).padStart(4, '0')}`,
    };
    const { code, ...party } = state.party;
    return { party, code };
  },
  // Joining needs a second traveller, and a demo has exactly one. Refusing
  // with the real code is more honest than inventing a companion.
  // Not PARTY_UNKNOWN: the code a friend sent is a good one, and it works for a member.
  'POST /party/join': () => refuse('LOGIN_REQUIRED', 'Nothing is saved in this demo, so there is nobody else to join. A member can.'),
  'POST /party/leave': () => { state.party = null; return { left: true }; },

  /*
    Asking to come along.

    The ask is recorded and the screen says so. What CANNOT happen here is an
    answer: a party in this demo is three lines of seed data with nobody
    behind it, and inventing an acceptance would put a stranger in the
    visitor's group who does not exist. The real thing waits for a human,
    and so does this.
  */
  'POST /invites/:id/request': (_body, m) => {
    const id = m[1]!;
    if (!DEMO_INVITES.some((i) => i.id === id)) {
      return refuse('REQUEST_UNKNOWN', 'That invitation is no longer there.');
    }
    if (asked.has(id)) {
      return refuse('REQUEST_ALREADY_ASKED', 'You have already asked. The party will see it.');
    }
    asked.add(id);
    return { asked: true };
  },
  'POST /invites/:id/withdraw': (_body, m) => {
    asked.delete(m[1]!);
    return { withdrawn: true };
  },
  'POST /party/disband': () => { state.party = null; return { disbanded: true }; },
  'POST /party/finish': () => {
    const trip = state.party;
    if (!trip) return refuse('NO_PARTY', 'Join a party first.');
    state.party = null;
    // One visitor, who cannot chat, plan or share a position here.
    return { summary: {
      partyId: trip.id, partyName: trip.name, startedAt: trip.createdAt, endedAt: now(),
      memberCount: 1, messageCount: 0, itinerary: [], distanceTravelledM: 0,
    } };
  },

  // Asking an operator (docs/61). The server's own rules, and no answers.
  'POST /listings/:id/inquiries': (body, m) => settle(desk.ask(m[1]!, body)),
  'POST /inquiries/:id/withdraw': (_body, m) => settle(desk.withdraw(m[1]!)),
  'POST /inquiries/:id/booking/confirm': (_body, m) => settle(desk.confirmStay(m[1]!)),
  'POST /inquiries/:id/booking/cancel': (_body, m) => settle(desk.cancelBooking(m[1]!)),

  'POST /places/:id/checkin': (_b, m) => {
    const placeId = m[1]!;
    const place = (state.routes['/places'] as Json[])
      .find((p) => p.id === placeId) as Json | undefined;
    const already = state.checkins.includes(placeId);
    if (!already) {
      state.checkins.push(placeId);
      credit(
        20, 'trip', `Checked in · ${place?.short ?? placeId}`, 'ChivarGo', 'checkin',
        String(place?.short ?? placeId),
        `checkin:${placeId}:user:demo-user:${islandDateKey(new Date())}`,
      );
      // A check-in is what makes a review writable — the same gate as the API.
      const key = `/places/${placeId}/reviews`;
      const r = state.routes[key] as Json;
      if (r) r.canReview = true;
    }
    return {
      placeId, placeName: (place?.name as Json)?.en ?? placeId,
      awarded: !already, pointsAwarded: already ? 0 : 20,
      balances: wallet().balances, exp: already ? 0 : 20, distanceM: 18,
    };
  },

  // Check-in stories are social posts about a place, not presence evidence.
  // The selected browser-local file is kept as an object URL for this demo
  // sitting only; the DEMO strip already says reloads do not persist it.
  'POST /places/:id/stories': (body, m) => {
    const file = body.file;
    if (!(file instanceof Blob)) return refuse('FILE_REQUIRED', 'Choose a photo or a short clip.');
    const placeId = m[1]!;
    const key = `/places/${placeId}/stories`;
    const block = (state.routes[key] ?? { open: true, stories: [] }) as { open: boolean; stories: Json[] };
    const kind = file.type.startsWith('video/') ? 'video' : 'photo';
    const localUri = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : '';
    const createdAt = now();
    const story = {
      id: id('story'), placeId, kind,
      caption: typeof body.caption === 'string' ? body.caption.trim().slice(0, 80) : '',
      status: 'approved', createdAt,
      expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      durationS: null, media: localUri, poster: localUri,
    };
    block.open = true;
    block.stories = [story, ...block.stories];
    state.routes[key] = block;
    return story;
  },

  // Recorded, not scored: a dashed stamp in the passport, nothing in the wallet.
  'POST /places/:id/visits': (_b, m) => {
    const placeId = m[1]!;
    const already = state.selfVisits.includes(placeId);
    if (!already) {
      state.selfVisits.push(placeId);
      const place = (state.routes['/places'] as Json[]).find((p) => p.id === placeId) as { province?: string } | undefined;
      const passport = state.routes['/passport'] as { selfReported?: string[] };
      if (place?.province && !(passport.selfReported ?? []).includes(place.province)) {
        passport.selfReported = [...(passport.selfReported ?? []), place.province];
      }
      state.routes['/visits/self'] = { places: [...state.selfVisits], remainingThisYear: 10 - state.selfVisits.length };
    }
    return { placeId, recorded: !already, remainingThisYear: 10 - state.selfVisits.length };
  },

  'POST /places/:id/reviews': (body, m) => {
    const placeId = m[1]!;
    const key = `/places/${placeId}/reviews`;
    const block = state.routes[key] as {
      reviews: Json[]; mine: Json | null; canReview: boolean; reported: string[];
    };
    const existing = block.mine?.review as Json | undefined;
    const review = {
      id: (existing?.id as string) ?? id('r'),
      placeId, authorId: 'demo-user', authorName: 'You',
      rating: body.rating, body: body.body,
      language: 'en',
      visitedAt: now(), createdAt: (existing?.createdAt as string) ?? now(),
      updatedAt: existing ? now() : null,
    };
    block.reviews = [review, ...block.reviews.filter((r) => r.id !== review.id)];
    block.mine = { review, hiddenAt: null, hiddenReasonKey: null, appeal: null };
    // Points are paid once per place, however many times the words change.
    const paid = existing !== undefined;
    if (!paid && body.body) credit(30, 'trip', 'Review written', 'ChivarGo', 'review');
    return { review, created: !existing, pointsAwarded: paid || !body.body ? 0 : 30 };
  },

  'DELETE /places/:id/reviews': (_b, m) => {
    const block = state.routes[`/places/${m[1]!}/reviews`] as {
      reviews: Json[]; mine: Json | null;
    };
    const mineId = (block.mine?.review as Json | undefined)?.id;
    block.reviews = block.reviews.filter((r) => r.id !== mineId);
    block.mine = null;
    return { removed: true };
  },

  'POST /reviews/:id/report': () => ({ id: id('rep') }),
  'POST /reviews/:id/appeal': () => ({ id: id('app') }),

  'POST /quests/:id/join': (_b, m) => stage(m[1]!, 'joined'),
  'POST /quests/:id/leave': () => refuse('INVALID_TRANSITION', 'Nothing is saved in this demo, so there is no place to give up.'),
  'POST /quests/:id/arrive': (_b, m) => stage(m[1]!, 'arrived'),
  'POST /quests/:id/proof': (_b, m) => ({
    // Stops at host verification. Points are the HOST's to release, and a demo
    // that paid itself would be showing the opposite of the whole design.
    progress: stage(m[1]!, 'host_verification'), proofId: id('proof'),
  }),

  'POST /offers/:id/redeem': (_b, m) => {
    const offer = (state.routes['/offers'] as Json[])
      .find((o) => o.id === m[1]!) as Json;
    const currency = offer.currency as 'trip' | 'green';
    credit(-(offer.costPoints as number), currency,
      `${offer.name} redeemed`, offer.merchantShort as string, 'redemption');
    const voucher = {
      id: id('v'), offerId: offer.id, userId: 'demo-user',
      merchant: offer.merchant, code: `CHV-${id('').slice(1).toUpperCase()}`,
      costPoints: offer.costPoints, issuedAt: now(),
      expiresAt: new Date(Date.now() + 30 * 864e5).toISOString(),
      redeemedAt: null, status: 'active',
    };
    (state.routes['/vouchers'] as Json[]).unshift(voucher);
    return { voucher, balances: wallet().balances };
  },

  /**
   * The planner is PURE and lives in core, so the demo runs the real one over
   * the snapshot rather than replaying a recorded answer. Switching to a
   * gentle day genuinely replans; nothing here is a stored response.
   */
  /**
   * The forecaster is pure too, so the demo runs the real seasonality model.
   * Asking for December genuinely returns a peak-season band.
   */
  'POST /prices': (body) => {
    const asked = (body as { category?: string }).category;
    const category = (['stay', 'ferry', 'flight', 'scooter'].includes(asked ?? '')
      ? asked : 'stay') as 'stay' | 'ferry' | 'flight' | 'scooter';
    const at = new Date();
    const date = (body as { date?: string }).date ?? islandDay(at);
    /*
      Same area rule as the real route: unknown or missing falls back to the
      default area, never to Samui, so the demo cannot show a band the app
      itself would refuse. Ask for `koh-sichang` and you get the refusal.
    */
    const askedArea = (body as { area?: string }).area;
    const area: AreaKey = isAreaKey(askedArea) ? askedArea : DEFAULT_AREA;

    const outlook = outlookAhead(category, at, 6, area);
    const today = forecastPrice(category, date, at, area);
    return {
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
    };
  },

  'POST /route': (body) => {
    const places = state.routes['/places'] as { id: string; name: unknown; lat: number; lng: number }[];
    const at = (id: unknown) => places.find((p) => p.id === id);
    const from = at((body as { from?: string }).from);
    const to = at((body as { to?: string }).to);
    if (!from || !to) return { options: [], caveat: { en: 'Unknown place', th: 'ไม่รู้จักสถานที่', zh: '未知地点' } };
    const way = (p: typeof from) => ({ id: p.id, name: p.name, lat: p.lat, lng: p.lng });
    return smartRoute(way(from) as never, way(to) as never, places.map(way) as never);
  },

  'POST /wellness/mood': (body) => {
    const entry = {
      at: now(),
      mood: String((body as { mood?: string }).mood ?? 'steady'),
      note: ((body as { note?: string | null }).note ?? null) || null,
    };
    state.moods.unshift(entry);
    return entry;
  },

  'POST /trip/plan': (body) => {
    // One area at a time, as the API does it.
    const asked = (body as { area?: unknown }).area;
    const framed = isAreaKey(asked) ? areaByKey(asked) : null;
    const inFrame = <T extends { lat: number; lng: number }>(list: T[]): T[] =>
      framed ? list.filter((x) => inArea(framed, x)) : list;
    return planDay({
    profile: state.routes['/profile'] as never,
    places: inFrame(state.routes['/places'] as { lat: number; lng: number }[]) as never,
    /*
      The ACTIVE catalogue, not the captured one. `GET /quests` has answered
      from `demoQuestList()` since the capture could outlive a release, and
      this read was still going to the snapshot - so the day a quest was added
      to the seed, the demo listed it and then planned a day without it. The
      six shoreline quests of December 2026 are what made that visible.
    */
    quests: inFrame(demoQuestList().quests) as never,
    energy: (body as { energy?: 'gentle' | 'moderate' | 'full' }).energy,
    // The last mood shapes the day here too, or the demo would show the
    // check-in doing nothing.
    bias: state.moods[0] ? routeBiasFor(state.moods[0].mood as never) : undefined,
    });
  },

  'GET /campus/student': () => ({ student: state.routes['/campus/student'] ?? null }),
  'PUT /campus/student': (body) => {
    const { university, faculty, year } = body as Json;
    state.routes['/campus/student'] = { university, faculty, year };
    return { student: state.routes['/campus/student'] };
  },
  'DELETE /campus/student': () => {
    delete state.routes['/campus/student'];
    return { removed: true };
  },

  'PUT /profile': (body) => {
    state.routes['/profile'] = { ...(state.routes['/profile'] as Json), ...body };
    return state.routes['/profile'];
  },

  'POST /sos': () => {
    const alert = {
      id: id('sos'), status: 'dispatching', lat: 13.161443, lng: 100.810441,
      locationLabel: 'Tha Lang pier, 120 m', firedAt: now(),
      acknowledgedAt: null, acknowledgedBy: null,
      nearestHospital: 'Koh Sichang Hospital', note: null,
      shareUrl: 'https://chiva.go/s/demo', lastPositionAt: now(),
      dispatches: [], contactsReached: 2, contactsTotal: 2,
    };
    state.routes['/sos'] = alert;
    return alert;
  },
  'DELETE /sos': () => { state.routes['/sos'] = null; return { cancelled: true }; },
  'POST /sos/position': () => ({ recorded: true }),
  'POST /notifications/:id/read': () => ({ read: true }),
  'POST /notifications/read-all': () => ({ read: true }),
  'POST /notifications/device': () => ({ registered: true }),

  /*
    One summon. Async, which is why the dispatcher below awaits every handler:
    the roll is an HMAC and WebCrypto only hands those back as a promise.

    There is no `POST /summon/forge` here. Nothing on the screen offers one
    yet, and a route nobody calls is a route nobody notices has gone wrong.
  */
  'POST /summon': async (body) => {
    const category = body.category === 'fashion' ? 'fashion' : 'mascot';
    const quantity = body.quantity === 10 ? 10 : 1;
    const idempotencyKey = typeof body.idempotencyKey === 'string'
      ? body.idempotencyKey
      : `demo-${Date.now()}`;
    return settle(await summoning.pullBatch(category, quantity, idempotencyKey));
  },
  'PUT /notifications/quiet': (body) => {
    state.routes['/notifications/quiet'] = body;
    return body;
  },
};

/** Advance a quest and keep the list view agreeing with the detail view. */
function stage(questId: string, to: string) {
  const key = `/quests/${questId}`;
  const detail = state.routes[key] as { quest: Json; progress: Json | null };
  const progress = {
    questId, userId: 'demo-user', stage: to,
    joinedAt: now(), arrivedAt: to === 'joined' ? null : now(),
    proofSubmittedAt: to === 'host_verification' ? now() : null,
    verifiedAt: null, rejectedAt: null, rejectionReason: null,
  };
  detail.progress = progress;
  const list = state.routes['/quests'] as { progress: Record<string, unknown> };
  list.progress[questId] = progress;
  return progress;
}

const PATTERNS = Object.keys(writes).map((k) => {
  const [method, path] = k.split(' ') as [string, string];
  return { key: k, method, re: new RegExp(`^${path.replace(/:id/g, '([^/]+)')}$`) };
});

/**
 * Replace `globalThis.fetch`.
 *
 * Only requests aimed at the API are answered here; anything else — fonts, the
 * bundle itself — goes to the real fetch untouched.
 */
export interface DemoServerOptions {
  /** Allows the normal app to keep the interceptor asleep for signed-in members. */
  active?: () => boolean;
  /** Guest mode may read a newly-added public route without risking a write. */
  fallThroughUnknownReads?: boolean;
  /**
   * Normal guest mode may use the real grounded Concierge and persist only its
   * transcript. Static demos keep this off and never contact a backend.
   */
  allowLiveConcierge?: boolean;
}

export function installDemoServer(apiBase: string, options: DemoServerOptions = {}): () => void {
  const real = globalThis.fetch;
  const isActive = options.active ?? (() => true);

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : String((input as Request).url ?? input);
    if (!url.startsWith(apiBase) || !isActive()) return real(input as RequestInfo, init);

    const [path, query] = url.slice(apiBase.length).split('?') as [string, string | undefined];
    const method = (init?.method ?? 'GET').toUpperCase();
    const isLiveConciergeRoute = options.allowLiveConcierge === true && (
      (method === 'POST' && path === '/devices')
      || ((method === 'GET' || method === 'DELETE') && path === '/concierge/history')
      || (method === 'POST' && path === '/concierge/chat')
    );
    if (isLiveConciergeRoute) return real(input as RequestInfo, init);

    const form = init?.body instanceof FormData
      ? init.body as unknown as { entries?: () => Iterable<[string, unknown]> }
      : null;
    const body = init?.body && typeof init.body === 'string'
      ? (JSON.parse(init.body) as Json)
      : form && typeof form.entries === 'function'
        ? Object.fromEntries(form.entries()) as Json
        : {};

    const answer = (data: unknown) => new Response(
      JSON.stringify({ ok: true, data }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );

    if (method === 'GET') {
      // A guest has no account to add one to.
      if (path === '/instagram') return answer({ available: false, account: null });
      if (path === '/community/feed') {
        if (state.communityPosts !== null) return answer({ posts: state.communityPosts });
        if (options.fallThroughUnknownReads) {
          const response = await real(input as RequestInfo, init);
          try {
            const envelope = await response.clone().json() as { ok?: boolean; data?: { posts?: Json[] } };
            if (envelope.ok && Array.isArray(envelope.data?.posts)) state.communityPosts = clone(envelope.data.posts);
          } catch { /* The real response remains the honest answer. */ }
          return response;
        }
        state.communityPosts = [];
        return answer({ posts: state.communityPosts });
      }
      const clipRoute = /^\/community\/(clips|authors)(?:\/([^/]+))?$/.exec(path);
      if (clipRoute) {
        // The copy is made from the feed, once, by the branch above.
        if (state.communityPosts === null) await globalThis.fetch(`${apiBase}/community/feed`);
        const held = state.communityPosts ?? [];
        const [, kind, clipId] = clipRoute;
        if (kind === 'clips' && !clipId) return answer(demoClips(held, new URLSearchParams(query)));
        const found = kind === 'clips' ? held.find((item) => item.id === clipId && item.media) : demoAuthor(held, clipId ?? '');
        if (found) return answer(found);
        if (kind === 'clips' && options.fallThroughUnknownReads) {
          // A shared link to a clip older than the copy: fetch that one and keep it.
          const response = await real(input as RequestInfo, init);
          const envelope = await response.clone().json().catch(() => null) as { ok?: boolean; data?: Json } | null;
          if (envelope?.ok && envelope.data) state.communityPosts = [...held, clone(envelope.data)];
          return response;
        }
        return new Response(
          JSON.stringify({ ok: false, code: 'NOT_FOUND', error: 'This clip is no longer available.' }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      // The stalls that take orders ahead: answered, never replayed (demo/stalls.ts).
      const stallsAt = /^\/places\/([^/]+)\/stalls$/.exec(path);
      if (stallsAt) return answer(demoStalls(stallsAt[1]!));
      // The courts free at a venue: answered, never replayed (demo/courts.ts).
      const courtsAt = /^\/places\/([^/]+)\/courts$/.exec(path);
      if (courtsAt) return answer(demoCourts(courtsAt[1]!));
      /*
        The sea and sky: answered with NOTHING read. A captured wave height
        replayed in a static build is exactly the failure the live card
        replaced - a figure from another day shown as if it were now.
      */
      if (/^\/areas\/[^/]+\/weather$/.test(path)) return answer({ ...NO_WEATHER, source: 'Demo build · the sky is not read here' });
      if (path === '/checkins/today') return answer(state.checkins);
      const placeStories = /^\/places\/([^/]+)\/stories$/.exec(path);
      if (placeStories) {
        const block = (state.routes[path] ?? { stories: [] }) as Json;
        return answer({ ...block, open: true });
      }
      if (path === '/medals') {
        // The same rules the server runs, over the captured check-ins plus
        // this session's own - so a check-in in the demo earns what it
        // would earn for real, and nothing else.
        const places = state.routes['/places'] as { id: string; province: string; lat: number; lng: number }[];
        const explored = (state.routes['/explored'] as { places: ExploredPlace[] }).places;
        const seen = new Set(explored.map((e) => e.placeId));
        const now = new Date().toISOString();
        const mine = state.checkins
          .filter((id) => !seen.has(id))
          .map((id): ExploredPlace => ({ placeId: id, firstAt: now, how: 'checkin' }));
        return answer(medalsView([...explored, ...mine], places));
      }
      /*
        The island's monsters, computed rather than listed.

        `monstersAt` is the same function the server calls, over this demo's
        own air readings and the real seeded quests. The fixture's AQI is 12
        to 24, well under the 51 that summons smog, so none stands — which is
        the correct answer and the screen has words for it. A plastic ghost
        appears wherever a seeded clean-up does, exactly as it would live.

        Air is 'estimated' because that is what it is here: a captured
        snapshot, not a live reading. Only an observation may summon a
        monster, so calling it anything else would be inventing one.
      */
      if (path.startsWith('/areas/') && path.endsWith('/monsters')) {
        const key = path.slice('/areas/'.length, -'/monsters'.length);
        if (!isAreaKey(key)) return answer({ monsters: [] });
        const area = areaByKey(key);
        const places = (state.routes['/places'] as {
          id: string; name: { en: string; th: string }; lat: number; lng: number;
          metrics: { aqi: number };
        }[]).filter((p) => inArea(area, p));

        const cleanups = new Set(
          SEED_QUESTS
            .filter((q) => q.esgPillar === 'environmental')
            .map((q) => places.find((p) => p.lat === q.lat && p.lng === q.lng)?.id)
            .filter((id): id is string => id !== undefined),
        );

        const monsters = places.flatMap((p) =>
          monstersAt({
            placeId: p.id,
            aqi: p.metrics.aqi,
            aqiProvenance: 'estimated',
            hasOpenCleanup: cleanups.has(p.id),
          }).map((m) => ({
            key: m.key,
            placeId: p.id,
            placeName: p.name,
            because: m.because,
            // No deeds are seeded against a monster, so every bar starts at
            // nothing. Pushing one back in the demo is then a real change.
            ...monsterState([], new Date()),
          })));
        return answer({ monsters });
      }

      /*
        The board, from what this demo actually holds.

        `boardFeed` is the real one. The demo seeds no stories and no reviews,
        so it returns an empty board — and `board.ts` is explicit that an area
        where nobody has posted has an empty board and the screen says so in
        words. Filling it with a placeholder would be the one thing that file
        forbids.
      */
      if (path.startsWith('/areas/') && path.endsWith('/board')) {
        return answer({ open: false, entries: boardFeed([]) });
      }

      /*
        The summoning. Computed, not replayed - and it could not be replayed:
        a captured `/summon` would carry somebody else's commitment, somebody
        else's collection and a charm count that nothing the visitor did could
        move. `summoning.ts` runs core's own draw over a seed this sitting
        committed to.
      */
      if (path === '/summon') return answer(await summoning.state());
      if (path === '/summon/collection') return answer({ spirits: summoning.collection(), fashion: summoning.fashion() });
      if (path === '/summon/history') {
        const limit = Number(new URLSearchParams(query).get('limit') ?? 50);
        return answer({ summons: summoning.history(Number.isFinite(limit) ? limit : 50) });
      }

      if (path === '/wellness/balance') return answer(balanceNow());
      if (path === '/companions') {
        // The real derivation over this session's own check-ins: eggs appear
        // because the visitor actually went somewhere, not because a fixture
        // said so.
        const places = state.routes['/places'] as { id: string; layer: string }[];
        // Today counts once per habitat however many stops it had - the same
        // rule the server applies, which is why this is a Set and not a tally.
        const todayIn = new Set<string>();
        for (const id of state.checkins) {
          const p = places.find((x) => x.id === id);
          if (p) todayIn.add(p.layer);
        }
        const evidence = Object.entries(PRIOR).flatMap(([layer, prior]) => {
          const visitDays = prior.days + (todayIn.has(layer) ? 1 : 0);
          return visitDays > 0
            ? [{ layer, visitDays, questsVerified: prior.verified }]
            : [];
        });
        const companions = companionsFor(evidence as never, DEFAULT_AREA);
        return answer({
          companions,
          summary: collectionSummary(companions),
          speciesAsOf: SPECIES_AS_OF,
        });
      }
      if (path === '/changchang') {
        // The demo's own check-ins on the island, through the real rules.
        // Nothing prior is seeded, so an egg here is an honest egg.
        const visited = SEED_PLACES.filter((p) => state.checkins.includes(p.id) && inArea(areaByKey('koh-sichang'), p));
        const first = visited[0];
        return answer(changChangRoom(
          { visitDays: first ? 1 : 0, walkedLegs: 0, questsVerified: 0, habitatsVerified: [] },
          first ? [{ id: 'first-visit', kind: 'postcard', on: islandDateKey(new Date()), what: first.name, approvedBy: null }] : [],
        ));
      }
      if (path === '/wellness/mood') return answer(state.moods);
      if (path === '/party') return answer(partyNow());
      if (path === '/account' && !(path in state.routes)) return answer({
        userId: 'demo-user', accountType: 'traveller', businessName: null,
        fullName: 'Demo Traveller', username: 'demo', email: 'demo@example.com', phone: '0812345678', devices: [],
      });

      // Invitations. The counts and the sentence come from `pinLine` in core,
      // so the demo cannot compose a line the real server would not.
      if (path === '/invites/pins') {
        const ids = (new URLSearchParams(query).get('places') ?? '').split(',').filter(Boolean);
        return answer({
          pins: ids.map((id) => {
            const invitesOpen = DEMO_INVITES.filter((i) => i.placeId === id).length;
            // Nobody has checked in during a demo sitting, and zero says zero
            // rather than becoming the word "quiet".
            return { placeId: id, invitesOpen, checkinsLastHour: 0, line: pinLine(invitesOpen, 0) };
          }),
        });
      }
      if (path === '/invites') {
        const placeId = new URLSearchParams(query).get('place') ?? '';
        return answer({
          invitations: DEMO_INVITES.filter((i) => i.placeId === placeId).map(demoListing),
          doesNot: INVITE_DOES_NOT,
        });
      }
      // Nobody else is in this sitting, so nobody can have asked to join you.
      if (path === '/invites/requests') return answer({ waiting: [] });
      // Before the snapshot, whose captured lists are the real API's - and
      // the real API has no operator yet, so they are empty.
      if (path === '/listings') return answer(desk.listings());
      if (path === '/inquiries') return answer(desk.mine());
      if (path === '/invites/mine') {
        return answer({ invitation: null, requests: [], doesNot: INVITE_DOES_NOT });
      }
      if (path === '/quests') {
        return answer(demoQuestList());
      }
      const questDetail = /^\/quests\/([^/]+)$/.exec(path);
      if (questDetail) {
        const detail = demoQuestDetail(questDetail[1]!);
        if (detail) return answer(detail);
        return new Response(
          JSON.stringify({ ok: false, code: 'NOT_FOUND', error: 'Quest not found' }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      // A filtered list is its own capture. The query used to be stripped
      // and the full list answered, so "quests near you" led with a weekend
      // quest on a Tuesday.
      if (query && `${path}?${query}` in state.routes) return answer(state.routes[`${path}?${query}`]);
      if (path in state.routes) return answer(state.routes[path]);
    }

    for (const p of PATTERNS) {
      if (p.method !== method) continue;
      const m = path.match(p.re);
      if (m) {
        // Awaited because one handler is async (the summoning's HMAC); the
        // rest return a plain value and awaiting one costs a microtask.
        const result = await writes[p.key]!(body, m);
        if (result instanceof Refused) {
          return new Response(
            JSON.stringify({ ok: false, code: result.code, error: result.error }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return answer(result);
      }
    }

    // A new public read is safe to show in Guest Sandbox mode. Mutations never
    // fall through: an unrecognised button must fail locally rather than save
    // something to the presentation database.
    if (method === 'GET' && options.fallThroughUnknownReads) {
      return real(input as RequestInfo, init);
    }

    // Unknown route: say so in the envelope the client already understands,
    // rather than throwing something the app would read as "you are offline".
    return new Response(
      JSON.stringify({ ok: false, code: 'DEMO_ROUTE', error: `Not in the demo build: ${method} ${path}` }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as typeof fetch;
  return () => { globalThis.fetch = real; };
}

/**
 * A visible, unmissable mark that nothing here is saved.
 *
 * A STRIP AT THE TOP, not a floating tag. It used to sit at `bottom: 78px`,
 * just above the tab bar, where it floated over whatever content happened to
 * be there - which on the map screen was the middle of the "Join this quest"
 * button. A watermark that covers the primary action is worse than no
 * watermark: the reviewer it exists to inform is the same person it stops from
 * using the thing.
 *
 * So it reserves its own space instead of borrowing someone else's. The strip
 * is fixed to the top and `#root` is inset by exactly its height, so nothing
 * in the app is ever underneath it. `box-sizing: border-box` matters here: the
 * root is a full-height flex column, and without it the inset would push the
 * tab bar off the bottom of the screen.
 */
export function markAsDemo(): void {
  if (typeof document === 'undefined') return;

  const HEIGHT = 20;

  const el = document.createElement('div');
  el.textContent = 'DEMO · ข้อมูลไม่ถูกบันทึก · nothing is saved';
  el.setAttribute('role', 'note');
  Object.assign(el.style, {
    position: 'fixed', top: '0', left: '0', right: '0', zIndex: '9999',
    height: `${HEIGHT}px`,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    // Coral, the deck's counter-accent: a warning that reads as a warning
    // without competing with the lime the whole app is built on.
    background: '#f87153', color: '#071812',
    font: '600 10px/1.35 Noto Sans Thai, system-ui, sans-serif', letterSpacing: '0.04em',
    pointerEvents: 'none',
  } as Partial<CSSStyleDeclaration>);
  document.body.appendChild(el);

  const style = document.createElement('style');
  style.textContent =
    `#root { box-sizing: border-box; padding-top: ${HEIGHT}px; }`;
  document.head.appendChild(style);
}
