# Handoff — ChivarGo

Written 6 Dec 2026 · revised 10 Dec · revised 13 Dec · revised 19 Dec · **revised 20 Dec — start at §00 below.** Everything
from §0 on is the 13 Dec page, kept as history; where it disagrees with §00, §00 wins.
Written to be handed to another Claude. Read §00, then §2 and §11, before touching anything.
Earlier versions are in git history: `git show 84d58ae:handoff.md` (26 Nov, and the place to look for the
story-media detail this page compresses) · `git show a62c071:handoff.md` (23 Nov) · `git show 502354f:handoff.md` (17 Nov)

---

## 00. 20 December — read this first

**27 days to the final (Sat 16 Jan 2027).** The pitch stands on **Ko Sichang** (decided 14 Dec, #403). Samui
is not the demo island.

### Where things stand

```
main:    see `git log origin/main -1` — teammates merge straight to main, often several times an hour
live:    Worker version 0c1b7c8c, deployed 20 Dec 04:30 UTC (11:30 Thai) from main d8b3bfd (PR #472, with #471 inside it)
before:  5fe1ad96 (main 31b37a8, PR #470, schema 50) · 6aaed76f (main 804cd00, PRs #467 #468, schema 50)
         Both are on an OLDER schema, so a rollback is untried. The new table would stay; prefer a fix forward
schema:  SCHEMA_VERSION = 51 (apps/api/src/db.ts) — 49 local_shops.line_id, 50 seat_holds.seat_ids,
         51 unclaimed_listings
hosts:   chivargo.com and www.chivargo.com, one Worker (`chivago`) holding the API in one Durable Object
```

Seventy-one pull requests merged from 13 Dec up to #457. In groups, with what followed on the evening of the 19th
last:

- **The island**: field-day shorelines, the TMD weather feed, every Samui leftover was renamed to the area the
  reader stands in (#393–#421).
- **Sparks** (short clips): a camera page, songs to film to, and sharing to an Instagram story (#422–#441, #451,
  #453, #454). Epidemic Sound music sits behind a switch that is **off**.
- **Stays**: a hotel can be run from the app, and each property opens in-app room booking for itself (#442–#448,
  #452, #455). Room booking is still off unless a property turns it on.
- **Boats** — the headline work. Next section but one.
- **Logging out** (#459, #462) and **the judges' answers with the food-waste record** (#450, #461). Next section.
- **The island map** (#464): the Map tab on Ko Sichang opens on the 3D island. The section after that.
- **LINE for every business** (#460, #466), **the ferry ticket and seat plan** (#467) and **the boat back** (#468).
  Second section below.
- **A boat and a room in one press** (#470) and **business pages an owner can claim** (#471, #472).
  First section below.

### The morning of 20 December: boat + stay, and pages an owner can claim

#### A boat and a room in one press (#470), and the rules a change must keep

- The boats page has "ขอเรือพร้อมที่พัก". One press holds the seats, asks the property, and ties the two, all in
  one transaction: `POST /trip-packages/ask`. **Both or neither.**
- Code: `packages/core/src/trip-ask.ts` · `apps/api/src/trip-bundle-service.ts` ·
  `apps/mobile/src/screens/trip/TripAskForm.tsx` · `TripPackagesScreen.tsx`. Tests: `trip-ask.test.ts` in all three.
- **Two sellers, each with its own status.** One declining never cancels the other.
- **No package price, and no payment in the app.** One price for transport and a room may need a tourism business
  licence (`docs/83` §9). Do not add a total that reads as ours.
- Known and left: a listing does not say which island it is on, so nothing checks that the room is where the boat
  goes (the form says so). Nobody from the Ko Loy ferry answers in the app; only a registered boat can confirm.

#### Business pages that go up first and are claimed later (#471, #472)

- `/claim/:id` is a page an owner opens with no account: "this is my shop", or "take this page down". Design and
  law: `docs/113-unclaimed-listings-th.md`.
- Code: `packages/core/src/unclaimed-listing.ts` · `apps/api/src/listing-claim-service.ts` · `claim-page.ts` ·
  routes in `server.ts`. `scripts/seed-osm-listings.mjs` prints and writes JSON; it writes to no database, on purpose.
- **There are no rows on live, so no shop has a page.** Do not demo it as a working feature.
- **A claim is a request.** Only a named person settles one. The number to ring is the map's whenever the map has
  one, never what the form sent. `PublicListing` never carries the claimant's contact.
- A removed row is **kept**, emptied of phone, address and contact, so a later seeding run cannot bring it back.
- **Before the first real shop goes in:**
  - No staff screen lists or settles claims, though the page promises a call.
  - Anybody with the link can take down an unclaimed page at once. That was the author's intent; the team decides.
  - Somebody who knows PDPA reads the phone-number basis and the wording.
  - The page has no styling: both buttons look the same, and the tab title says "ChivarGo Host Console".

**Checked on live, with curl and the log only:** both hosts serve the new bundle, 20 of 20 loads identical to the build.
`/claim/<unknown id>` answers its own 404, which it can only do after reading the new table, so schema 51 is there.
`POST /trip-packages/ask` refuses without a sign-in. 35 log events on `0c1b7c8c`, no errors. **Not tried on live:**
sending a trip request, and a real claim page (there are no rows). **Not tried on a real phone:** both.

### The night of 19–20 December: LINE, the ferry, and the boat back

#### LINE on every business page (#460, #466)

- The same short form for every category: a photo, what it is, where it is (not asked of a guide), and a phone
  **or** a LINE ID. Core: `promote-profile.ts`. The link to LINE is built there from the stored ID; never open
  what an owner typed.
- `local_shops.line_id` replaces `guide_line_id`, which was copied across once. Nothing writes the old column.
- A QR link (`line.me/ti/p/…`) and `lin.ee/…` hold a code, not an ID, and are refused. Old free text in a guide's
  LINE field is shown as text, with no button.
- **The lesson:** #460 was merged red and reused schema number 48. The live Durable Object migrates only when the
  number **changes**, so the column would never have existed there. Check the number against `main` before merging.

#### The ferry's own ticket, and the seat plan (#467)

- The owner rode Ko Loy → Ko Sichang on 19 Dec. From the ticket: the operator and its passenger number, the ฿60
  outbound fare, and the first and last sailings. **The times in between still come from a provincial page read in
  2022.** The return fare is blank on purpose.
- The boat carries 158 (79 a deck). That is a passenger's report, **not seats to sell**: the crossing stays
  request-only, and the screen says the boat is not keeping the seat.
- Seat plan: `packages/core/src/boat-seats.ts`, `apps/mobile/src/screens/boat/SeatPicker.tsx`. Two app users
  cannot pick the same seat on one sailing. Picks belong to one sailing (`sailingKey`).
- Any crossing given a `carries` gets this same 13-row plan. Change that before adding a second boat.

#### The boat back (#468)

- "When do I leave here?": the sailing, less the way to the pier, less 15 minutes. Sums and sentences are in
  `packages/core/src/boat-back.ts`; the screen is `BoatBackScreen.tsx`; the door is `components/BackDoor.tsx`, on
  Home and on the boats page.
- **The 15 minutes is ours**, and the way there is a guess unless the traveller sets it. Keep the sentences naming
  the number they rest on.
- It draws from the timetable shipped in the app, so it works with no signal.
- Reminders (`notifications/boat-alerts.ts`) are local to the phone. **Keep `Remind` mounted in every state** and
  its calls in one queue, or an old reminder rings at a time that is too late. A web page cannot remind anyone.

**Checked on live:** both hosts serve the new bundle, 20 of 20 loads, and the Durable Object runs `6aaed76f` with no
errors in the log. **Not checked on live:** the log line naming schema 50, saving a shop with a LINE ID, and
picking a seat (all need a login). **Not tried on a real phone:** the LINE button, reminders, directions, calling.
An installed app needs a new build.

**To ask at the pier:**

- the return fare, and what a child pays
- the sailings between first and last, and whether the 18:00 runs every day, rough seas included
- how early to be there
- whether the ticket is good on other companies' boats
- whether 13 rows is right, and where the 79th seat on each deck is

### The evening of 19 December: logging out, and the answers

#### Logging out (#459, #462), and the rules a change must keep

#459 made logout forget the device key. #462 closed what that left open. The steps live in one place,
`apps/mobile/src/state/leave-account.ts`, shared by logout and account deletion; tests are in
`apps/mobile/test/leave-account.test.ts`.

- **A live SOS blocks logout and deletion.** Without the key it can be neither tracked nor cancelled. The app
  asks the server first (`sos.latest()`), then opens the Safety screen. Guests are not blocked.
- `POST /account/logout` revokes **the key presented** and disables **its** push token, in one transaction. The
  account's other phones keep working.
- `useAccount` has a `session`. The inbox, profile, SOS and balance load with it and empty when it ends. New
  per-person state in `App.tsx` must be emptied in `forgetPerson()` too.
- A proof waiting for signal carries its `owner` and waits for that person. Never send it as whoever is signed in.

Known and left:

- Logging out offline: the server is not told, so the old key stays valid there, and push stays with the old
  account until somebody signs in on that phone.
- No signal, and an app that never heard of a live SOS: logout is allowed.
- A clip still uploading at logout is not cancelled.
- A proof saved before the app ever learned whose phone it is has no owner, so the next account gets it.

Checked on live: a throwaway account with two phones (one logged out, the other kept working, account then
deleted), and leaving guest mode in a browser. **Not tried on a real phone:** logout during an SOS, and who gets
push after switching accounts. Try the SOS against a test server; on live it alerts real responders. An installed
app needs a new build to get the phone half of this.

#### The answers (#450, #461), and the food-waste record

- The text to send is **`docs/109-every-answer-th.md`**. `docs/108` to `docs/112` arrived together; two of them
  were renumbered to 111 and 112 because 106 and 107 were taken.
- **Two questions only the team can answer.** The costs in 109 and 111 add up to **฿563,520**; `docs/84` and
  `docs/89` still say ฿623,520. Where did the other ฿60,000 come from? And did the version sent on 15 Dec use the
  old figure? If it was a real cost, put it back as its own line.
- `organic_handovers` (schema 48), `packages/core/src/organic-handover.ts` and
  `apps/api/src/organic-service.ts` record a kitchen's separated food waste and a third party's grade. A premises
  must never grade its own bin. **There is no route and no screen yet**, so nobody can use it on live: do not
  demo it or call it a working feature.

### The island map (#464), and the rules a change must keep

The owner found the Ko Sichang map too hard to press and picked the 3D island as the main one. Measured before,
at 390×844: 38 pins on the road map, 13 of them tappable; 7 of 18 places named on the island, in English.

- Code: `apps/mobile/src/components/IslandDiorama.tsx` (the page, one template literal: no backticks inside it),
  `island-pins.ts` (what is named, short names in three languages, and their order), `island-metres.ts`, and
  `src/screens/map/use-island.ts` (which view opens). Design: `docs/76`. Tests: `island-pins`, `map-sheet`.
- **Places and quests never share the island.** Each has its own chip.
- **Names come from the app, not the model's sidecar.** A new place shows with its full name; give it a short one
  in `SHORT`. The first eight in that list are the most the whole-island view tries to name.
- **The road map still opens by itself** offline, with a way shown, with concierge places, or when the island
  fails. On Ko Sichang it carries no bin or quest pins: bins are in the sheet's list.
- `MapScreen.tsx` is at its 771-line ceiling (`map-split.test.ts`). New logic goes in `src/screens/map/`.

Checked on live with curl only: both hosts serve the new bundle, identical to the build. **Not tried:** the map
on the live site, a real phone (pinch and twist), or the native WebView. An installed app needs a new build.
Known and left: tilt changes only while the whole island shows.

### The boat, which the team asked to make the headline (19 Dec)

The team's list, and what exists:

| Asked for | State |
| --- | --- |
| A boat registers itself | **live** (#456). It stays `pending` until the team checks it at `/internal/boats`. Steps are in `docs/107-boat-registration-th.md` |
| Pay cash, and the seller confirms | **live** (#456). The seller's desk takes a tap, a scan or a typed ticket |
| Scan to pay (PromptPay) | **live** (#456). The QR is **the boat's own**, carrying the fare. Money never passes through the app |
| Chat with the boat about seats | **live** (#457). Rules below |
| Free to start | true: no fee anywhere |
| Pick a seat | **live** (#467), as a request. The boat keeps no seat for it |
| Boat + stay as one package | **live** (#470), as one request to two sellers. No package price, no payment in the app |
| GPS on the boat | **not started** |

**No boat was registered on live when #456 or #457 shipped.** Until somebody registers one and the team checks
it, the boat page shows only the static catalogue crossings, and the Message button does not appear.

#### Boat chat (#457), and the rules a change must keep

- Code: `packages/core/src/boat-chat.ts` · `apps/api/src/boat-chat-service.ts` (+ `.test.ts`, `boat-chat-routes.test.ts`)
  · routes in `server.ts` (search `boatChatFailure`) · `apps/mobile/src/screens/boat/BoatChat.tsx` + `Threads.tsx`
  · `apps/mobile/test/boat-chat.test.ts`.
- **Only a traveller starts a thread, and only with a `verified` boat.** A boat answers only someone who wrote
  first. Desk routes (`/boat-desk/chats…`) never take a boat id: the boat comes from the caller's account.
- `boat_messages` is **written once**: a trigger lets only `read_at` go from NULL to a value. Do not add edit
  or delete; cascade on user or boat deletion is the only way a row goes.
- **One push per unread run**, keyed `boat-chat:<id of the first unread message>`, saying who and never what.
- 1000 characters, 30 messages an hour per sender. A boat being checked again can be read, not written to,
  and its contact is hidden.
- **A chat holds no seat.** Every thread says so. Do not let "yes, there's room" turn into a booking.
- Known and left: the seller sees the traveller's `users.id` (it addresses the thread). An opaque per-thread
  id would be better; low risk.

#### What to build next, in the order I would

1. **A staff screen for claims**, and styling for `/claim/:id`, before any real shop goes in.
2. **GPS on the boat.** Nothing exists. Decide first whose phone reports, how often, and who may see it.
   Ask the owner before building: a boat's live position is a safety and privacy question.
3. Register one real boat on live with the team, then walk the whole path on a phone: book → pay → seller
   confirms → chat. It has never been tried end to end on live.
4. Ask the ferry operator whether it would hold seats for the app. Until it does, a picked seat is only a request.

### How to work on this machine (Windows, not the Mac §9 describes)

- **Memory is the constraint.** Commit charge is near the limit (~39 GB). Run **one** heavy job at a time:
  one test suite, one tsc, one export. A child process dying with exit `3221226091` (0xC000026B) or
  "spawn UNKNOWN" is memory, not the code: rerun with `--test-concurrency=2` when memory is free.
- Node 24 and pnpm work here. Checks, one at a time:
  - core: `cd packages/core; node --test --experimental-strip-types "src/*.test.ts"; npx tsc --noEmit`
  - api: `cd apps/api; node --test --test-concurrency=2 --experimental-strip-types "src/*.test.ts" "src/console/*.test.ts"`,
    then `npx tsc --noEmit` and `npx tsc --noEmit -p tsconfig.worker.json`
  - mobile: `cd apps/mobile; npx tsc --noEmit; npx tsc --noEmit -p tsconfig.test.json`, then
    `node --test --experimental-strip-types "src/**/*.test.ts"` and
    `node --test --test-force-exit --experimental-strip-types --import ./test/register.mjs "test/*.test.ts"`
  - root: `node --test scripts/*.test.mjs` · `node scripts/localization-audit.mjs` (must say `new=0`) ·
    `node scripts/build-console-css.mjs --check`
- A new API error code needs an entry in `apps/mobile/src/i18n/api-errors.ts`. A schema change bumps
  `SCHEMA_VERSION` **and** `PINNED` in `db-schema-version.test.ts`, and adds the table to `reset-demo.ts`.
- All copy is en / th / zh.
- `git push` over https fails here. Use the gh helper:
  `git -c credential.helper= -c credential.helper='!gh auth git-credential' push`.

### Deploying (only when the owner asks)

1. Fetch `origin/main` first. Main moves under you; read every check (`checks`, `test`, `typecheck`,
   `workers`) before merging, because "green" is sometimes said when two are still running. Merge with
   `gh pr merge N --merge --match-head-commit <sha>`.
2. Build in the separate clean worktree `E:\d-rescue\chivago-deploy`:
   `git checkout --detach <main sha>`, then `pnpm install` only if the lockfile changed.
3. `cd apps/mobile`, then `CHIVAGO_EXPORT_WORKERS=1 NODE_OPTIONS="--max-old-space-size=4096 --max-semi-space-size=8" pnpm run export:live`.
   It must print "passes all five checks", and `grep -rl localhost:8787 dist-live` must find nothing.
4. `cd apps/api`, then:
   - `npx wrangler deploy --dry-run --containers-rollout=none --outdir <scratch>`;
   - `npx wrangler deployments list`, to confirm nobody else deployed since you looked;
   - `npx wrangler deploy --containers-rollout=none --message "PR N … (main <sha>)"`.
5. Check with curl, never a browser:
   - `/` on both hosts (**not** `/index.html`, which is 404 by design);
   - the entry `index-*.js` must contain the new code;
   - fetch the bundle 20 times, because the Durable Object can serve old code for ~3 minutes after a deploy.

### What only the owner does

- Billing and payments, setting or rotating secrets, branch protection, and the Meta / Epidemic Sound keys.
- Checking a boat at `/internal/boats` (or teaching the team to), per `docs/107`.
- Merging other people's pull requests and closing them. Open on 20 Dec: #449 #407 #338 #329
  #194 #151 #99 #98 #97.

---

## 0. The one thing that matters

**34 days to the final (Sat 16 Jan 2027). 3 days to the Finalist Orientation (Wed 16 Dec 2026).
5 days to the field trip (Fri 18 – Sun 20 Dec 2026).**

**The decision that is late: which island the pitch stands on.** `docs/85-sprint-chv-30-37-th.md` §1 says
the Jira board names สมุย throughout while the code's `DEFAULT_AREA` is `koh-sichang`, and sets the
deadline for choosing at 16 Dec. Only the owner can make this call, and every seed, every doc and the
whole demo script point at Koh Sichang.

Nothing is on fire. Production is healthy, the fence is closed, the drift model runs hourly on a real cron
since #351, and `main` is green.

The choice worth making is still **a field day on Koh Sichang**. The loop the whole pitch rests on:

```
particle run, hourly (cron 7 * * * *)  →  archived in drift_runs  →  somebody walks a shoreline
→  weight entered at submission  →  proofs.weight_kg  →  coastalCalibration() pairs it with the run
standing at that moment  →  /console/coastal prints Spearman rho
```

`/console/coastal` exists and is wired (`apps/api/src/console/routes.ts:1064`). What is missing is one
number: `CalibrationSet.paired`, which is **0**, because no weighed cleanup has ever happened inside a run
we kept. `coastal-calibration.ts` says it in its own words:

> *"THIS IS THE NUMBER THAT HAS TO GROW BEFORE `calibrated: false` CAN EVER CHANGE, and it is not the
> number of cleanups."*

### Read `docs/89` before planning that day, because this section used to be wrong

The 6 December version of this page said "one day, six or more beaches" and named three beaches from a
17 November run. **`docs/99-the-field-day-th.md` (on `docs/the-ships-and-the-partner`, PR #367) checked every
premise against the files and four of them did not survive.** All four were re-verified from the code before
this revision:

1. **There are no six beaches.** The run cuts the coast into **43 segments** and names only three beaches
   between them. `MIN_SEGMENTS_FOR_AGREEMENT = 6` (`coastal-calibration.ts:126`) counts **segments**, which
   can all sit on one beach.
2. **The five published quests cannot reach six segments, and are not close.** `SG-02` and `SG-04` carry
   identical coordinates, so five quests are **four pins**, and those four are nearest only segments 13, 18
   and 35. `complete: []` in the state machine means one person finishes one quest once, so six segments
   cannot come from one quest either. **Six pins have to exist before anybody walks**, and the console
   cannot make them: `isHostQuestArea()` (`host-quest.ts:72`) admits only areas with `university: true`,
   which `koh-sichang` does not set. The only route is `seed.ts` plus `ACTIVE_QUEST_CODES`
   (`seed.ts:1342`), because `repo.ts:306` filters published quests by `q.code IN (...)`.
3. **The archive has no cron, even though the model now does.** #351 made the model run hourly; it did not
   change where runs are kept. `recordDriftRun()` still has exactly one caller in the repository, inside the
   `GET /console/coastal` handler (`console/routes.ts:1076`). **If nobody opens that page while people are
   walking, every proof comes out unpaired** — the zero the day exists to remove.
4. **Weight is written at submission, not at approval.** `INSERT INTO proofs ... weight_kg` lives in
   `submitProof()` (`quest-service.ts:466`); the host-side check is marked *"Advisory only"*
   (`review-service.ts:173`) and `null` yields `'unknown'`, not `'fail'`. A host can approve a proof with no
   weight, **there is no path to add it afterwards**, and the comparison filters on `weight_kg IS NOT NULL`.

A fifth thing is operational: the ranking **changes every hour**. The top six of 17 November and of
7 December share **no segment at all**. Do not freeze a list of beaches in any document; `docs/89` §3 gives
a morning procedure instead.

That day is still what turns an empty calibration sheet into the one screen a satellite operator cannot
produce — imagery and a current model can say where debris ought to land, and **only somebody who walked
the shoreline can say how much was there**. But it needs §2 of `docs/89` done first, and that part is code.

Everything else below is smaller than that.

---

## 1. Context

- **ChivarGo** — a travel app built for **Spark Hack PTT Season 2**. Semi-final was 22 Nov 2026.
  **Final: เสาร์ 16 ม.ค. 2570 / Sat 16 Jan 2027** — verified from the organiser's own PDF, do not
  re-litigate it (see §11).
- **Judging, from §9.3 of the official document:**
  | Weight | Criterion | What is inside it |
  | --- | --- | --- |
  | **50%** | Workable Prototype | live demo, *"ฟังก์ชันหลักครบทำงานได้ตั้งแต่ต้นจนจบกระบวนการ"* · Technical Feasibility · **Business Viability sits inside this 50%, not beside it** |
  | **20%** | Change Validation | Value and Volume. The wording allows **"ประเมินหรือคาดการณ์"** — a forecast is acceptable — but demands that results be measurable after real use |
  | **30%** | Execution Readiness | handover, **Project Partners ×2**, Capacity Building |
- **Wed 16 Dec 2026 — Finalist Orientation และ Mentoring.** The only chance to ask the organisers anything
  directly before the stage. Organiser phone **082-345-3491** (09:00–18:00): ask about demo length, venue
  internet, and whether judges may open a URL on their own phone.
- **Two pilot areas.** Koh Sichang (the island the pitch is about) and RMUTT Thanyaburi (a campus). A campus
  is not an island and the code says so — check which one anything you add belongs to. `areas.ts` holds
  five: `samui`, `ku-sriracha`, `rmutt`, `ku-bangkhen`, `koh-sichang`.
- pnpm monorepo: `apps/mobile` (Expo / React Native Web), `apps/api` (Hono on a Cloudflare Worker +
  Durable Object + SQLite + R2), `packages/core`, `packages/tokens`, `packages/sdk-*`
- Live: **https://chivargo.com** (+ `www.`, `chivago.dometeenlek.workers.dev`), Thai promo at **`/th/`**
- GitHub: **`domexxzz/chivago`** — public. (Not `electiction/chivago`; I got that wrong repeatedly.)
- Cloudflare account `dometeenlek@gmail.com` · Workers paid, $5/month
- **`chivago.fly.dev` is NXDOMAIN on purpose.** The move to Cloudflare was deliberate and is documented in
  `docs/71`. It is not an outage. See §11.

---

## 2. Rules from the owner

1. **Billing / payments / card changes are the owner's job** — never do them yourself
2. **Never print token or key values** in chat, logs or files. Move them with a pipe, from a file into
   `wrangler secret put`, and log only lengths. (I redirected `seed-db.ts` output to a log file for this
   reason — it prints host console keys.)
3. **Never test leaked keys against production.** If you find one, recommend rotation
4. **This machine runs out of memory easily.** Never run two typechecks or the mobile suite in parallel.
   The mobile suite needs `--test-concurrency=2`; `pnpm typecheck` at the root dies ("Zone Allocation failed")
5. **The owner ships.** Do not hold a fix behind a long verification while the app is being used
6. **Say what you are about to change, and what it will affect, before you touch anything** —
   *"ก่อนจะทำอะไร บอกก่อนจะแก้อะไรบ้าง ถ้าแก้แล้วจะส่งผลอะไรบ้าง"*. Standing instruction, stated this session
7. **Verify the primary source before editing, not after** — *"ยังก่อนเอาให้ชัวร์ก่อน"*. Also this session,
   and §11 is why

---

## 3. Repo state

```
branch: docs/the-numbers-after-the-research   (50 behind / 16 ahead of main on 13 Dec, nothing uncommitted)
main:   6c9f01c   13 Dec   Merge PR #388 fix/island-size-the-button-names
schema: SCHEMA_VERSION = 35  (apps/api/src/db.ts:384) — was 30 on this branch
live:   healthy — /health 200, /config {fenceOff:false, storiesAutoApprove:true, aiAssist:false}
boats:  LIVE — GET /areas/koh-sichang/boats returns 2 crossings × 12 sailings, both piers
drift:  published hourly by the Worker's own cron since #351 · calibrated: false
```

**Merging `main` into this branch touches one file only: `apps/api/src/reset-demo.ts`.** Checked 12 Dec.
Everything else this branch carries is new files `main` has never seen.

Everything in the table below is **committed and pushed** on this branch, in PR #331, which is green and
CLEAN. The table is kept because it says what each change was for.

| File | State |
| --- | --- |
| `packages/core/src/world-prior.ts` + `.test.ts` | **new**, 751 lines + 18 tests. §7 |
| `docs/98-the-chain-th.md` | **new**, the chain of problems and the five dimensions |
| `docs/97-we-leave-income-not-homework-th.md` | **new**, + the 16 Dec Orientation row |
| `docs/01-build-status.md` | rewritten top block — it had been stale since 15 Sept and understated the project about fourfold |
| `docs/68-spark-hack-sichang-th.md` | the submitted document: furnace three-source table, real quest codes, the full 50/20/30 table |
| `docs/68-spark-hack-sichang-video-th.md` | partially fixed — **:20 and :67 are still wrong, see §8** |
| `docs/95-the-waste-problem-th.md` | partially fixed — **:294 and :334 still wrong, see §8** |
| `scripts/demo-day.mjs` | **a real bug fixed**: step 4 spawned `src/server.ts`, which binds no port since the Durable Object split, so the demo died after 30 s. Now spawns `server-node.ts` |
| `apps/api/src/reset-demo.ts` · `seed.ts` · `bootstrap-koh-sichang.ts` | comment corrections only — a documented `--area` flag that does not exist, a "Koh Samui" header, a "Fly volume" reference |

**13 open pull requests**, oldest from 28 Sept. Read in full on 10 Dec; a merge order that works:

| Order | PR | Why |
| --- | --- | --- |
| 1 | **[#331](https://github.com/domexxzz/chivago/pull/331)** | this branch. Green, CLEAN, base `main` |
| 2 | **[#367](https://github.com/domexxzz/chivago/pull/367)** | `docs/89` + `docs/90` + four corrections. **Its base is #331's branch**, not `main`, so it has to follow |
| 3 | **[#194](https://github.com/domexxzz/chivago/pull/194)** | the live bug that matters most on stage: a host sees a blank square |
| 4 | **[#338](https://github.com/domexxzz/chivago/pull/338)** | `SC-06`/`SC-07`, the glass-and-ferry reframe. Unpublished on purpose |
| 5 | **[#329](https://github.com/domexxzz/chivago/pull/329)** | last, because it edits `handoff.md` (+98/−12) and **will conflict with #331** |

Also open: #361 (from Codex, 27 files, CONFLICTING, unrelated to the island) · #324 · #238 · #174 · #151 ·
#99 #98 #97 (all three from early Oct, mergeability UNKNOWN).

**Document numbers already collide**: #324 adds `docs/81-the-architecture-diagram.md` while #331 carries
`docs/91-what-the-research-changed-th.md`; #174 adds `docs/70-cloudflare-in-front.md` while #329 edits
`docs/70-infrastructure-and-bmc-th.md`.

**Four issues have been open since 29 Oct**, untouched: the Sinthani logo missing in production (the column
and the value are both absent from the database), a row created while the fence was open carrying no mark
of its own, two new cards nobody has seen on a real device, and raw colour numbers instead of theme tokens
in four screens.

---

## 4. December, which the 6 December version of this page missed entirely

**Thirty-three pull requests merged in December**, all but one under the `domexxzz` account, and none of
them appeared on this page before 10 December. The author filter was the mistake: `electiction` has 91
pull requests here (87 merged, 4 open, **none ever closed unmerged**), and December's work is not under
that name.

### 10–13 December — nineteen more, and the boat stopped being empty

Merged after the 10 December revision of this page, newest first: **#388** island button names the real
size · **#387 CHV-37** trash-trap pins + who has not signed · **#386** crossing card says which way it
goes · **#385** Home's boat row is derived, not asserted · **#384 CHV-30** the real Ko Loy–Sichang
timetable, both directions · **#383** area names on 320–360px · **#382** two answers for `docs/86` ·
**#381 CHV-33** "who buys this" card on the case page · **#380 CHV-33** scrap-buyer sign-up ·
**#379/#378 CHV-31** boat+stay bundle and its screen · **#377 CHV-35** agency-funded rewards and the
cost-per-kilo page · **#376 CHV-36** debris boat runs · **#375 CHV-30** boat screen + pier pins ·
**#374** Home redesign plan · **#373** the CHV-30..37 sprint plan · **#372** the phone's island download ·
**#371** no fetching past a source's max zoom · **#370** keep the island on the web.

**The one that changes the most is #384.** Until 12 Dec `BOAT_CROSSINGS` was empty and every boat
refusal was unreachable. It now holds two crossings of twelve sailings each, read off the Chonburi
provincial website (`chonburi.go.th/travel_guide/detail/3/data.html`, a page dated **26 Dec 2022**), with
`fare: null` and `seats: null`, so `bookability` is `request-only` on every route the island has. The
return list is **not** the outbound list reversed — 06:30 then nothing until 08:00 — and `boat.ts` says
in a comment not to "fix" that gap. The field trip replaces all of it with sailings an operator states.

**`docs/85-sprint-chv-30-37-th.md` is now the project's real log** — 1,007 lines, a section per landed
ticket (§11–§19), each ending in a `ที่ยังไม่ได้ทำ` list. Read it before planning any of CHV-30..37.

### The four that change what you do

**[#351](https://github.com/domexxzz/chivago/pull/351) — the Worker runs the drift model itself, hourly.**
This is the one that corrects this page. The model was ported out of the private
`electiction/chivargo-sichang` repository and **now lives here**: `apps/api/src/drift-model.ts` (347 lines),
`drift-forcing.ts` (SMOC currents in 16 cells, wind from Open-Meteo, refusing a moved cell, changed units,
a missing hour, a redirect or an oversized body) and `drift-publish.ts` (checks its own output with the
console's `parseDriftRun`, stores to R2, serves with `max-age=300`). The cron is
`"triggers": { "crons": ["7 * * * *"] }` in `wrangler.jsonc:263`, in the Worker rather than the Durable
Object so *"half a second of arithmetic never sits in front of an SOS"*. A live run measured **1.5 s wall,
0.77 s CPU** against a 30 s limit. Every failure path falls through to the committed 17 November file, and a
failed run stores nothing.

> The reason it was built is the reason it matters: showing the band at the final *"would otherwise need
> someone to re-run the model by hand and deploy within six hours of the demo"*.

**It did not give the archive a cron.** `recordDriftRun()` still has one caller, in the `/console/coastal`
handler. §0 item 3 is unaffected by #351 and remains the trap for the field day.

**[#328](https://github.com/domexxzz/chivago/pull/328) — one photograph becomes one case, and somebody with
a scale closes it.** Thirty-three files: `DebrisReportScreen.tsx` (333), `DebrisCaseSteps.tsx`,
`packages/core/src/debris-report.ts` (355), `debris-report-service.ts` (263), `debris-desk-service.ts`
(453), `console/debris-desk.ts` (298), `migrations.ts` +137, `fence.ts` +19. It implements the proposal's
"one report's journey", boards F1–F7.

**Read this before planning the field day.** `debris-desk-service.ts:367` closes a case with its own
`weightKg`, which is a **second path for a weighed kilogram** that does not go through `proofs.weight_kg`.
`docs/89` was written assuming there is only one. Whether the calibration table can read a debris case is
an open question nobody has answered, and it is worth half an hour before anybody books a boat.

**[#337](https://github.com/domexxzz/chivago/pull/337) — a quote becomes a booking, and a fee hangs on the
traveller.** The business model moved from inquiry to booking with a fee while this page was still
describing commission rates. Anything said on stage about how money reaches us should be read against this
PR and `docs/94` together, not against `docs/94` alone.

**[#368](https://github.com/domexxzz/chivago/pull/368) — fetch the island before the signal goes.** Offline
map preload. On an island, during a demo, on venue wifi, this is not a nicety.

### The rest, in groups

- **A full UX pass, roughly twenty PRs** (#339–#366): the free way in comes first, a visitor is asked the
  same three questions as a member, `HomeScreen` splits into a file per section, `MapScreen` into a file per
  piece, every screen takes its colours from tokens rather than declaring its own, one top bar on every tab.
  Several are labelled **"UX item 9/10/11"**, so a numbered UX list exists somewhere that this page does not
  have.
- **#333** — points, what the market charges, and the four Spark Lab answers.
- **#348** — the 3D island stops drawing a drift run past its own window (which is why the band had been
  correctly hidden before #351 gave it fresh runs).
- **#352 is by `Fanta1049`** — accommodation marketplace and room media uploads. **There is a third person
  working in this repository**, which no earlier version of this page mentioned, and #353 existed only to
  make `main` pass CI again after it landed.

### Where the satellite repository stands

`electiction/chivargo-sichang` ("Chivargo Koh Sichang satellite, coastal-current and field-survey
prototype") is **private**, has no pull requests, and its last commit is 20 November. Its newer work —
contamination-watch tab, contamination report map, seven-day forecast horizon, backtracking beached debris
to choose survey points — **has not been ported here**. #351 took only the six-hour window from it. Nothing
in this repository depends on it any more, but nothing has brought the rest of it across either.

---

## 5. The PoC — it passes, and here is the proof

Run on this machine, not claimed:

```
[chivago] demo reset: Koh Sichang · demo-user · 5 days · 300 trip · 0 green
PASS Wallet (300 trip · 0 green · 1100 exp) · Wallet history (18) · Chiva Balance (70 from 5)
PASS Mood (5) · Companions · Standing (0 ranked, "ranking correctly unavailable")
PASS Impact (2/4 figures above zero) · Safety · Quests (5, 3 today) · Marketplace (4 of 17 affordable)
→ every screen has something to show
```

Web export built (96 MB, 24 assets flattened), the API served it on 8787, and a cloudflared tunnel answered
`/health`, `/` and `/guide/th` from outside. Both were shut down afterwards.

**The real demo is production, not the tunnel.** `https://chivargo.com` is fixed, stable and deployed — the
ephemeral trycloudflare URL is only a fallback. Do not tell the owner the URL changes; it does not.

Scale, measured: 202,048 lines of TS/TSX across 782 files · 357 test files · **4,785 test cases** (core 1,210
after this session, api 2,400, mobile 1,193, tokens 16) · 219 API routes · 109 tables · 43 screens · 102 docs ·
**0 TODO/FIXME/HACK/XXX markers**.

---

## 6. The AI, against the five dimensions

`docs/88` §4 picks **five** dimensions as ours out of the ten in §3 — the numbers jump because they are
positions in that list of ten, not a separate count.

| Dimension | AI today | Honest verdict |
| --- | --- | --- |
| **① คน** (people, before they land) | Chivar Bot recommends; `crowd-service` counts from `ledger` | 🟡 **after the fact.** No arrival forecast. No ferry ticket data |
| **② เรือสินค้า** (cargo ships) | — | 🔴 **zero lines.** grep for `เรือสินค้า\|cargo\|vessel\|anchorage\|mooring\|gross ton` across `apps/` and `packages/` returns nothing |
| **③ ขยะ** (waste) | hourly RK2 particle run, 43 shoreline segments; `coastal-calibration.ts` joins it to weighed proofs | 🟢 **half of it.** Only debris arriving from the sea. **No model of the island's own 15–17 t/day** |
| **⑥ รายได้** (local income) | `communityValue()` sums the face value of vouchers a merchant actually scanned | 🟡 a calculator, not a brain. No forecast, no allocation |
| **⑨ มรดก** (heritage) | Bot answers from `place-recommendation.ts` and the guide pages | 🟡 guide content. No condition monitoring |

**One and a half dimensions of five.** The dangerous gap on stage: the pitch is about the island's own
15–17 t/day, and the only model that is genuinely ours is about rubbish floating onto beaches. If a judge
asks what it says about the 23-rai dump, the honest answer is nothing — and `calibrated: false` plus
`seeding: uniform offshore grid; no observed debris mass` are printed in a JSON file anyone can open.

The recommended strategy is **not** to build five models in six weeks. It is to close ③ properly (the field
day, §0), turn ② into a register rather than a model (the fee already exists in law — `docs/88` §5 — it is
collected by hand; a register and a receipt is about three days of work and it is the strongest Business
Viability line because the money does not wait for anyone to sign), and declare ①, ⑥, ⑨ as read-only. On a
stage where every team claims AI everywhere, **the refusal list is the differentiator** — and this codebase
writes those refusals into the files themselves, not into slides.

---

## 7. What the research rounds found

`packages/core/src/world-prior.ts` is the new module. The architecture, in one line: **the world lends a
prior, Koh Sichang corrects it, and the parameter file per area is what scales — not the model.**
`areas.ts` already has five areas and `areaOfProvince()`, so "the second island arrives as a new parameter
set, not new code" is checkable rather than rhetorical.

`PriorKind = 'band' | 'disputed' | 'absent'`. **An absent prior is a value, not a missing field**: it
renders, it carries sources, and `closes` says what would fill it. Every figure carries `readInFull`, and
**every one is `false`** — these came from search summaries, not from anybody opening the paper.
`unreadSources()` is the reading list, kept in code so it cannot be forgotten.

Seven quantities, after two rounds:

| Prior | Result |
| --- | --- |
| tourist waste | 🟢 band **1.1–2.7 kg/tourist/day** (Koh Phayam ~2.7, N. Thailand 1.7, Nan 1.1–1.67) |
| reward-scheme capture | 🟢 band **0.35–0.98** — Europe median 90%, **Lithuania 34%→92% in two years**. Warning beats the number: not one is a reward app; all are legally mandated refundable deposits |
| cleanup per volunteer | 🟢 **≈6.96 kg/volunteer** (ICC 2024: 486,706 volunteers, 7,467,721 lb). **The division is ours** — Ocean Conservancy publishes the totals, not the ratio. Use it to catch an impossible weight, not to predict one |
| island diversion rate | 🟢 band **20.38%** (Bali actual, against 65.56% potential) **– 53%** (Apo Island). Isla Verde went 852 → 13,763 kg/day in three years |
| plastic share of MSW | 🟡 **disputed**: 28.13% (PCD via BOT taxonomy, 2021 data) vs 12% (MDPI 2024) vs 11.25% (single-use only). All trace to PCD through different documents |
| ocean leakage | 🟡 **disputed**: the fraction exists — **7% of plastic generated in 2019, down from 29% in 2000** — but national tonnage is quoted 9.3 kt (World Bank) / 51 kt (UNEP) / 336 kt (IUCN) / 370 kt (peer-reviewed). **A fortyfold spread** |
| passenger-km emission | 🟡 **band, and entirely foreign**: DEFRA **0.01871** kgCO2e (foot passenger) – 0.12933 (car passenger). **Thailand's TGO publishes per litre and per tonne-km, never per passenger-km** |

That last row **vindicates an existing refusal**: `esg.ts` prints no carbon figure and `low-carbon.ts` pays
Trip Points instead of Green Points, precisely because converting per-litre to per-passenger-km needs an
occupancy assumption. A Koh Sichang boat with eleven people aboard is not the same vehicle as the same boat
with ninety. The refusal was right; now it has a citation.

### 🔴 The find that is not in any of our documents yet

The mayor of Koh Sichang, reported by two outlets independently (~2561/2018):

> **~1,000 foreign cargo ships a year · each anchoring ~7 days · 2–3 tonnes of waste each**

That is **2,000–3,000 t/yr = 5.5–8.2 t/day**, against the island's own 15–17 t/day and an incinerator
capacity of **≤6 t/day**. **Ship waste alone is larger than the whole island's working incinerator
capacity**, and the municipality says it is dumped at sea — beaches have been found under 100 m of washed-up
rubbish.

Supporting, same round: the Ayutthaya→Koh Sichang anchorage route carries **32.35 Mt/yr = 68% of all Thai
river freight**; ship-to-ship transfer from vessels of 20,000–120,000 t; **Koh Sichang is the country's
highest-volume marine cargo transfer area**; PCD once proposed three remedies; DMCR order 518/2562 protects
the area; over ten licensed ship-waste contractors exist; and **four incinerators were built, two run** —
which independently corroborates the TEI ≤6 t/day figure `docs/68` now uses as its base.

This fills the 🔴 in `docs/88` §3 row 2 and reframes dimension ② entirely: the ships are not only a fee that
goes uncollected, they are a waste source on the scale of the island itself. **It is not written into any
document yet** (§8).

### 🟢 PTT — which appeared 0 times in our documents, against a 30% criterion

- **Upcycling the Oceans, Thailand** — PTTGC + TAT + Ecoalf Foundation, since 2017. Sites: **Ko Samet
  (Rayong), Ko Tao (Surat Thani), Phuket**. Over **40 tonnes of PET cumulatively**; 115.27 t GHG avoided.
- **ENVICCO** — PTTGC 70% / ALPLA 30%, Map Ta Phut, Rayong. **45,000 t/yr** food-grade rPET and rHDPE,
  100% Thai feedstock, opened 13 Sept 2022. Collection platform **YOUTURN**. Other partners: ThinkCycle
  Bank, PPP Rayong.

**This is the sharpest Execution Readiness argument available.** PTT's own island marine-plastic programme
covers Samet, Tao and Phuket — **not Koh Sichang**, and the offtake plant is ~140 km away in Rayong. We are
the evidence layer for the island they do not have. And 40 tonnes cumulative over seven years against
15–17 tonnes **a day** proves volunteer collection is not a waste solution but an evidence source — which is
exactly this product's thesis.

### The empty result worth keeping

**No published study was found that validates a beach-litter drift hindcast against the weight of rubbish
later collected.** The nearest work uses particle output as one feature in an ML regression (Dutch North
Sea), validates against a single surface drifter (Malta), or against in-situ litter densities rather than
cleanup records (Black Sea). An absent search result is never proof, but it is why
`coastal-calibration.ts` had to invent its own joining rule instead of citing somebody else's.

**EPR is still not law.** PCD commissioned Mae Fah Luang University to draft the Sustainable Packaging
Management Act; public hearing 18 Mar 2024; expected 2027. `docs/97` marking it as not yet law is correct.

---

## 8. What is left

**Items 1–6 of the 6 December list are done**, in PR #367: the cargo-ship numbers and the drift model are
in `docs/88`, PTT is in `docs/68`, the video script at `:20`/`:67` is fixed and the honesty costs about
three seconds of a three-minute cap, and `docs/95`'s four errors are corrected — including the CEWT quote,
whose dropped clauses turned out to be the three that most support us. What follows is what is actually
left.

### A Claude can do these alone

Ordered by what breaks first. Every file:line below was read on 13 Dec against `origin/main` unless the
item says otherwise. Where an item is a **decision** rather than a defect, it says so — do not "fix" those.

1. **🔴 `holdSeats` compares the date but not the time, and that hole went live on 12 Dec.**
   `apps/api/src/boat-service.ts:132` is `if (args.departDate < islandDateKey(now)) return refuse('past')`
   and those are the **only two** uses of `now` in the whole function (the other is `createdAt` at `:153`).
   `departTime` is never compared against the island clock, so at noon a hold on today's 07:00 sailing is
   accepted. Three doors all stand open: the date is not in the past, the time is in the stated list, and
   the sailing runs daily.
   - **Why it was harmless until last week.** `BOAT_CROSSINGS` was empty until #384. There are now 24
     sailings in production — `curl https://chivargo.com/areas/koh-sichang/boats` and count them.
   - **Why the app itself cannot reach it.** `BoatScreen.tsx:86` passes `today.next` and `:89` sends it, with the button
     gated at `:268` on `today.next !== null`; `nextSailing`
     (`boat.ts:256-261`) filters on `minutesOfDay(s.at) >= islandMinutesNow(now)`, which is correct. The
     hole opens only to a direct `POST /boats/:crossingId/holds`.
   - **Why it still matters.** `seats` is `null` on both crossings, so `canHold` never refuses on capacity
     and nothing downstream catches it. The hold list an operator reads is the only place it surfaces: a
     party waiting for a boat that left hours ago.
   - **The fix is one condition and one test.** Refuse with the existing `'past'` code and its existing
     words — do not invent a new refusal — when `departDate === islandDateKey(now)` and
     `minutesOfDay(departTime) < islandMinutesNow(now)`. The fixture already exists:
     `boat-service.test.ts` has a 07:30 sailing, a 16:00 sailing and `noon` as `now`. The past-date test
     at `:120` exercises only the later one; its comment reads *"Today still counts, even for a sailing
     later today"*, which is the case it does cover and which the fix must keep passing.
   - **`debris-boat.ts` names this exact failure mode** — *"A PLAN WHOSE DAY HAS PASSED IS NOT A PLAN.
     This is the one way the table could lie"* — and guards it with `plannedRunIsStale`. A date-only
     comparison is right there, because `plannedFor` deliberately carries no time. A sailing does.
   - **Branch from `main`, not from this one.** None of the boat files exist on
     `docs/the-numbers-after-the-research`.

2. **🔴 `BoatOperator` has no licence field at all.** `packages/core/src/boat.ts:125-136` is `id`, `name`,
   `contact`, `source` — nothing else. Carrying passengers for hire needs a Marine Department licence,
   while `listings` enforces a Department of Tourism licence and only for `kind='tour'`
   (`apps/api/src/migrations.ts:2054`, the same CHECK repeated for `operator_applications` at `:2252`).
   A boat is therefore outside both regimes. **This is a decision, not a bug**: the schema cannot express
   two different regulators today, and the field trip is the first chance to write a real operator's
   number down. Ask the owner which licence the field form collects before adding a column, because the
   column decides what the form asks and the trip happens once.

3. **🔴 No commission exists anywhere in the code.** `git grep -nE "COMMISSION|commissionPct"` across
   `packages/core/src` and `apps/api/src` returns exactly **one** line, and it is prose:
   `inquiry.ts:190` — *"THIS IS THE FIELD A COMMISSION HANGS ON. We do not hold the money, so … and at a
   ten per cent fee the incentive to say so is real."* The rate it names is **ten per cent**, which is not
   a rate this project uses anywhere else; the identical comment is duplicated at `migrations.ts:2115`.
   What was settled in conversation on 11 Dec, re-derived from `docs/94-the-business-model-th.md:61-66`:

   | Scheme | Revenue | Δ vs plan |
   | --- | --- | --- |
   | `docs/94` as written — 12% stays, 18% wellness/tours, no cap | ฿4,972,536 | — |
   | **12 / 18 + a ฿500 per-booking cap** | **฿4,972,536** | **฿0** |
   | 12% on everything + cap | ฿4,406,568 | −฿565,968 (−11.4%) |
   | 12% stays / 15% wellness-tours + cap | ฿4,689,552 | −฿282,984 (−5.7%) |
   | four stepped bands (฿100/250/400/500) | ฿4,398,250 | −฿574,286 (−11.5%) |

   - **The cap costs nothing** because it only bites above ฿4,167 at 12% and ฿2,778 at 18%, and no row in
     `docs/94`'s table reaches either. Charge the cap for the promise, not for the arithmetic.
   - **Do not re-run this against the "คนที่จอง" column.** I did, once, and reported a ฿840,924 loss that
     was not real. `docs/94` computes revenue from **จอง/ปี** (6,718 and 2,419 for wellness and tours),
     not from the smaller unique-bookers figures (4,799 and 2,016) in the column beside it.
   - **Agoda publishes no rate.** `docs/83-what-the-market-charges-th.md` §3: 15% from a real Thai hotel
     contract (paid to Agoda Company Pte Ltd, Singapore), 20% from Partner Hub's own worked example,
     15–20% reported, and up to 25% through AGX / Growth Express — *"อัตราจริงของโรงแรมอยู่ใน Partner
     Portal หัวข้อ Contracted compensation"*. The only grade-A anchor is Booking Holdings' own filing:
     revenue = **14.5% of gross bookings in 2025**, 14.3% in 2024.
   - **The rates inside this project contradict each other.**
     `docs/70-infrastructure-and-bmc-th.md:204-215` says 8–12% rooms, 10–15% spa, 10–15% activities,
     5–10% restaurants and **5–8% for boat tickets, vans and car hire**; `docs/73-checklist-th.md:15`
     says 5–8% while `:107` of the same file says 8–15%.
   - **Two companies in `docs/91-what-the-research-changed-th.md` died at the rate above ours.**
     Adventure.com *"gambled on charging a 20 percent fee to guides"* and its founder's verdict was
     *"Well, we failed."* (Skift, 9 Jul 2016); Homejoy took 25%, 15–20% on repeats, raised $38M and closed
     17 Jul 2015. Booking.com started at **5%**, free to list, paid only after the stay.
   - **Nothing of this touches boats.** There is no invoice table, no commission statement, no credit
     ledger, and the 5–8% for boat tickets exists only in prose.
   - The credit terms agreed in the same conversation and equally unbuilt: **10 free credits, balance may
     run to −5**, a credit burns at `guest_confirmed_at`, maximum exposure **฿1,750 per operator**, and
     `listings.active = 0` must read as *"out of credits"* and never as a punishment — in the contract
     from day one, not added later.

4. **🔴 The project has three booking systems and has not chosen one.**
   `docs/85-sprint-chv-30-37-th.md` §1 lays them side by side: **CHV-28** (pay in the app, 10% commission,
   guides — Backlog) · **CHV-30** (boat seats — Sprint 1, built) · **CHV-31** (boat + stay — Sprint 1,
   built). The code has already answered part of it and the answer is good: `seat_holds` carries
   `resource_kind`, so CHV-28's guide booking *"plugs in beside the boat instead of arriving as a third
   table"*. What is unanswered is the money: **the app cannot take any.** `2c2p` appears nowhere in the
   code — re-checked 13 Dec, the only two hits in the whole repository are the two documents that say so.
   `promptpay` is in nine files, and **every one of them describes a payment page belonging to somebody
   else**: a badminton venue (`courts.ts:6`, `seed.ts:576`), a food stall (`stalls.ts:6`,
   `strings.ts:606`), the demo fixtures, and a comment in `boat.ts:31` restating the same finding. *(The
   sprint log's own count of "four places", written 10 Dec, is now stale — the files grew, the conclusion
   did not change.)* **Rule 3 of the field trip is a consequence of this** — never tell a boat
   operator "book and pay in the app"; the true sentence is *"ยังไม่ได้ ตอนนี้จองแล้วไปจ่ายที่ท่า"*.

5. **🟠 `price-forecast.ts:71` holds the only ferry price in the codebase and it is for the wrong
   island.** `BASELINE.ferry = 400`, with the header at `:64` reading *"a one-way Donsak crossing"* — that
   is the Samui route. The real Ko Loy–Sichang crossings carry `fare: null` on purpose, because the
   provincial page states no fare and the 40 / 50 / 60-baht figures in circulation come from blogs and
   contradict each other. Either scope `BASELINE` per `AreaKey` or say in the type that it is a Samui
   constant; do not quietly change 400 to a number nobody stated.

6. **🔴 Six quests, or the field day returns an empty table** *(verified 10 Dec, not re-checked since)*.
   Add six to `packages/core/src/seed.ts` and their codes to `ACTIVE_QUEST_CODES` (`seed.ts:1342`), one per
   shoreline segment, pins from `docs/89` §2 (PR #367). Two consequences belong in the same change:
   `sichang.test.ts:153` pins the published EXP total at exactly **800** and fails the moment a sixth quest
   publishes, so the deck's *"5 quests · up to 800 XP"* changes with it; and publishing needs
   `POST /internal/open-area` **plus an eyes-on check in the app**, because `repo.ts:288` records the
   allow-list once publishing **0 of 16** quests to production on 14 November.

7. **🔴 `/console/coastal` defaults its period to the calendar year** — `console/routes.ts:305-306`,
   `from: isDate(from) ? from : \`${year}-01-01\`` and `to: … \`${year}-12-31\`` *(re-checked 13 Dec; the
   10 December note in earlier revisions said `:293`, which has since moved)*. **A December field day is invisible on that page in January**
   unless `?from=` is passed, and the final is 16 January. Change the default or write the query string
   into the demo script. Do not discover this on stage.

8. **✅ Document numbers collided seven times over. FIXED ON 13 DECEMBER 2026 by moving this
   branch's whole set to 91–100.** It now reads `91-what-the-research-changed`,
   `92-what-the-law-says`, `93-the-thai-numbers`, `94-the-business-model`, `95-the-waste-problem`,
   `96-can-a-bin-read-itself`, `97-we-leave-income-not-homework`, `98-the-chain`, `99-the-field-day`,
   `100-the-host-sheet`. The set moved together rather than only the seven that clashed, so that the
   reading order survives: the research leads to the law, the law to the numbers, and the numbers to
   the business model.

   `main` carries `81-the-architecture-diagram` (#324), `82-points-instead-of-a-discount`,
   `83-what-the-market-charges`, `84-spark-lab-rewrite`, `85-sprint-chv-30-37`, `86-home-redesign`
   and `87-field-trip-18-20-dec`; none of them are touched. The last of those and `99-the-field-day`
   are about the SAME 18–20 December trip from different ends — one is the data to bring back, the
   other is how the collection day runs — which is exactly the pair that two files numbered `87`
   would have made unreadable.

   **Never cite a doc by number alone in this project — cite the filename.** That rule stands even
   now: `docs/68` still names three files, `docs/70` and `docs/71` three each. A sentence like
   "docs/85 §5" was ambiguous between the sprint log and the waste problem; it is now unambiguous,
   and the references through this file and the docs were rewritten with it.

9. **Answer whether a debris case can feed the calibration table.** #328 gives a weighed kilogram a second
   home (`debris-desk-service.ts:367`) and `docs/89` assumes there is only one. Half an hour of reading
   settles it, and the answer may change what people are asked to do on the island.

10. **Rehearse `/console/coastal` with synthetic paired data**, so that somebody has seen the page
    populated before the day it matters.

11. **Build `area-parameters.ts`** — layer ③ of §7's architecture, one parameter set per `AreaKey`. Do
    **not** change the `AreaKey` type; 10+ files import it and the risk is not worth the tidiness.

12. **Remove or correct "ซีแพค"** at `docs/94:185`, `docs/95:52`, `docs/95:184` *(line numbers from the
    10 Dec reading, and see item 8 — check which `84` and which `85` before editing)*.

13. **Reconcile `docs/94-the-business-model-th.md` with #337**, which turned an inquiry into a booking
    carrying a fee while that document still describes commission rates as a plan.

14. Four older build items: un-pilot one drop-off point and add one Koh Sichang merchant offer; make
    `weight_kg` required at host confirmation (`evidence.ts:54` is `weightKg: number | null`); build the
    municipal report page or cut the claim from the video script; write `sec_56_1` rules in `indicator.ts`.

### The gaps the sprint log declares about itself

`docs/85-sprint-chv-30-37-th.md` ends every landed-ticket section (§11–§19) with its own
`ที่ยังไม่ได้ทำ`. These are the authors' words, not findings of mine, and most wait on the field trip
rather than on code. Read them before planning anything in CHV-30..37:

- **The Chinese names are ours.** `罗伊岛码头` for ท่าเรือเกาะลอย and `罗伊岛码头—锡昌岛渡轮` for the operator are
  transliterations this repo invented, following its own `锡昌岛` / `塔朗码头` / `是拉差` pattern. **No native
  reader has checked them**, and the file says so rather than hiding it.
- **Every sailing time is from 2022** and should be replaced with what an operator states, at which point
  `readOn` becomes the day somebody stood at the pier instead of the day a web page was published.
- **The speedboat service** that same page mentions (15–20 min, whole-boat charter) is not in the code at
  all. It is a different service, not a faster row in the same table.
- **`TRASH_TRAPS` is empty**, and `backerOf()` returns `null` for any deal that is only `declared`. The
  TAT sponsorship is unsigned, and §19 argues that printing a state agency's name under a trap it has not
  agreed to is a different class of error from a stale ferry time: *"เวลาเรือผิดทำให้คนเสียเวลาหนึ่งบ่าย
  การแต่งว่ารัฐหนุนหลังเป็นเรื่องที่ทำให้โครงการนำร่องจบ"*. A `declared` deal is not shown faintly or with a
  caveat — it is not shown to travellers at all.
- **No scrap-buyer data exists.** The form shipped before the answer deliberately, so that what the trip
  brings back gets typed into a form, rather than a form being written in a hurry around a fresh answer.
- **A bundle still holds one seat and one inquiry**, ties only to `kind: 'stay'`, and the screen offers
  "latest seat + latest inquiry" instead of two dropdowns. `accommodation_reservations` is deliberately
  **not** used: that table is the operator's own counter-book (`guest_name`, `cancelled_by` referencing
  `hosts`), and the traveller's side is `inquiries`.
- **Agency reward budgets are one-to-one with an island**, and a login covering two islands falls back to
  `scope[0]` — flagged in a comment in both CHV-35 and CHV-36, to be asked about the first time it is real.
- **`quest_coupon_rewards.funded_by_org` must be set in the database by hand**; no screen ties a quest to
  an agency yet.
- **User photo uploads must go to R2, not into the Durable Object.** §8 of that doc calls this risk
  number one: one DO, a 10 GB ceiling, shop images already stored as BLOBs inside it, and CHV-32/34 is
  the ticket that invites a whole island to upload. `blob-store.ts` exists and is unused. **Decide before
  the first line of that feature, not after.**

### Needs the owner — nobody else can

**Due inside 72 hours — these four come before the numbered list below.**

- **🔴 Which island the pitch stands on — deadline 16 Dec, which is 3 days away.** The Jira board says
   สมุย throughout; `DEFAULT_AREA` is `koh-sichang`; every seed, every December document and the whole
   demo point at Koh Sichang. `docs/85-sprint-chv-30-37-th.md` §1 sets the deadline and nobody has
   answered. **Nothing below is safe to plan until this is settled**, because the boat timetable, the
   piers, the debris cases and the drop-off points are all Koh Sichang facts.
- **🔴 Close Sprint 1 on the board and put points on it.** Same document, §0: Sprint 1 ran 12–25 Oct and
   is **46 days overdue**, with CHV-8/9/10/11/12 still open — CHV-12 *is* the Sprint Review itself — and
   **story points are 0 across the entire board**. CHV-30..37 were filed into that stale sprint, so the
   board now holds 23 tickets in a sprint that ended seven weeks ago. A Claude cannot touch Jira.
- **The field trip, 18–20 Dec, is a data-collection job with a written form** —
   `docs/87-field-trip-18-20-dec-th.md`. What must come back, or four tickets stay blocked:
   **(1)** a boat operator's own name and their own sailing times, which replace the 2022 provincial page
   (CHV-30) · **(2)** บุญรอด — where they buy glass, at what price, on what date (CHV-33) ·
   **(3)** which agency holds a reward budget and how it computes value for money (CHV-35) ·
   **(4)** where a trash trap could physically go, and the real status of the TAT deal (CHV-37).
   Three rules in that document before leaving the house, and the third is a promise not to make:
   **never tell an operator "book and pay in the app"** — the app cannot take money. The honest sentence
   is *"ยังไม่ได้ ตอนนี้จองแล้วไปจ่ายที่ท่า"*. The privacy rule is equally binding:
   **อย่าจดชื่อคนทั่วไป** — a business, shop or official position may be written down; a passenger, a
   customer or a passer-by may not, and neither may a private phone number nobody has published as a
   business channel.
- **A native Chinese reader to check two invented names** — `罗伊岛码头` and `罗伊岛码头—锡昌岛渡轮`. They are
   in production today and nobody has checked them.

Then, in the order they were already in:

1. **The field day** (§0). The single most important variable on this page.
2. **Wed 16 Dec Orientation, 3 days away** — ask for an introduction to the municipality; call
   **082-345-3491** about demo length, venue internet, and whether judges may open a URL.
3. **Node 24 on this machine.** Fixes pnpm, corepack and both failing api tests at once (§8).
4. **A Bedrock key** to turn on `aiAssist` — via `wrangler secret put`, never through chat.
5. **40 evidence photos** with consent per item and two independent labellers, then run the eval.
   `apps/api/eval/assist/` holds 38 planned, `photos/` has **0 files**, consent is false on all 38 — and the
   code's own floor is `EVAL_MIN_ITEMS = 40`.
6. **One real signature** for Business Viability — an MOU with the municipality, or ten shops paying ฿490.
   `docs/94:527` says *"฿450,000 ต่อสัญญาภาครัฐ ... แต่ยังไม่เคยมีใครเซ็น"*.
7. **Contact ปตท. / GC / ENVICCO / TIPMSE** — §6 now gives real programme names to open with.
8. **Ferry operator ticket data** (dimension ①) and a municipality meeting for the ten questions in
   `docs/88` §8.
9. **Current Marine Department statistics** to replace the 2018 news figures for the ships (§6).

### One decision, not a bug

`packages/core/src/sponsorship.ts:196` caps payout with `s.fundedTHB` rather than `s.receivedTHB`, and
`sponsorship.test.ts:176` deliberately locks it in:
`assert.ok(o.toCommunityTHB > o.receivedTHB, 'the shortfall is not visible from the shape')`. The comment directly above the cap argues the case — *"a quest cannot pay out
more than its sponsor put in, and a report that showed it doing so would be describing a debt rather than a
contribution"* — so this is a prior decision, not an escaped bug. **Ask before changing it.**

---

## 9. This machine

- **Node v22.12.0, but `engines` wants `>=22.15`.** `node:sqlite` therefore needs `--experimental-sqlite` on
  every manual invocation, and **CI uses `node-version: 24`** in all five places in `.github/workflows/`.
- **`pnpm` is not installed**, in this shell or the owner's. **`corepack` is broken** — expired signing keys,
  "Cannot find matching keyid". I declined to set `COREPACK_INTEGRITY_KEYS=0`; that disables signature
  verification. Work around it by invoking `node` directly.
- **Two api tests fail here and pass in CI**: `reset-demo.test.ts:142` and `seed-host-quests.test.ts:13`.
  Both spawn children with only `--experimental-strip-types` and die on `node:sqlite` under 22.12. **Not a
  real failure.** Node 24 fixes these and pnpm and corepack in one move.
- `scripts/demo-day.mjs` still calls `pnpm` at steps 1–2 (~lines 142, 147) and spawns node without
  `--experimental-sqlite`, so **it cannot run start-to-finish on this machine** even with the step-4 fix.
  Run `seed-db.ts` first by hand, or install Node 24.
- Tools present: `pdftotext` at `/opt/homebrew/bin/pdftotext` · `cloudflared` at `/opt/homebrew/bin/cloudflared` ·
  `flyctl` at `~/.fly/bin/flyctl` (not authenticated, and not needed).
- **`openIdentityAllowed()` (`server.ts:1148`) is why local `/quests` returns 200 and production returns
  401.** The first device to register closes the door. Not a bug.

---

## 10. Where to look

| Topic | File |
| --- | --- |
| **The calibration join — the crown jewel** | `apps/api/src/coastal-calibration.ts` (read the whole header) · `console/coastal.ts` · route at `console/routes.ts:1064`, archive call at `:1076` |
| **The drift model itself** (since #351, December) | `apps/api/src/drift-model.ts` · `drift-forcing.ts` · `drift-publish.ts` · cron in `wrangler.jsonc:263` · `drift-sidecar.ts` for the fall-through · live output at `https://chivargo.com/islands/koh-sichang.drift.json` |
| **Debris cases** (since #328, December) | `packages/core/src/debris-report.ts` · `apps/api/src/debris-report-service.ts` · `debris-desk-service.ts` (weight closes a case at `:367`) · `console/debris-desk.ts` · `apps/mobile/src/screens/DebrisReportScreen.tsx` |
| **The boat** (CHV-30/31/36, December) | `packages/core/src/boat.ts` — read the header first, it is the argument for the whole module · `debris-boat.ts` · `apps/api/src/boat-service.ts` + `boat-service.test.ts` · routes at `server.ts:2186-2251` · `seat_holds` at `migrations.ts:3742` and `trip_bundles` at `:3949`, with their write-once triggers · `apps/mobile/src/screens/BoatScreen.tsx` · `TripPackagesScreen.tsx` · the log at `docs/85-sprint-chv-30-37-th.md` §11–§19 |
| **The field day, and the host's own sheet** | `docs/99-the-field-day-th.md` · `docs/100-the-host-sheet-th.md` — both on `docs/the-ships-and-the-partner`, PR #367, **not yet on `main`** |
| World priors | `packages/core/src/world-prior.ts` — start at `unreadSources()` and `priorNote` |
| The fence, and everything it governs | `apps/api/src/fence.ts` — **read the header before believing `autoApprove` means what it sounds like**; it is a deprecated alias of `storiesAutoApprove`, and proof is never auto-approved |
| Evidence and its refusals | `indicator.ts` (there is no `fits`; the nearest thing to yes is `conditional`) · `esg.ts` (NO CARBON FIGURE) · `evidence.ts` · `countersign.ts` · `evidence-level.ts` |
| The proof assist | `packages/core/src/proof-assist.ts` (closed answer lists; the model never sees a position or a clock) · `apps/api/src/assist-service.ts` · `assist-eval.ts` |
| Chivar Bot | `packages/core/src/concierge-hybrid.ts` (9 intents, 3 languages) · `apps/api/src/groq-concierge.ts` |
| Areas | `packages/core/src/areas.ts` — `AREAS`, `areaOfProvince`, `areaOfPlace`, `inArea`, `KOH_SICHANG_BBOX` |
| The demo script | `scripts/demo-day.mjs` · the real Node entry is `apps/api/src/server-node.ts`, **not** `server.ts` |
| Story media cleaning, the encoder container | `git show HEAD:handoff.md` §4 — still accurate, still unbuilt. `Dockerfile.transcode` + `transcode-service.ts` exist and are untested in production |
| The RMUTT campus | `docs/80-asking-rmutt-for-data-th.md` — blocked on the university |
| Mobile error messages | `apps/mobile/src/i18n/api-errors.ts` — every new backend code needs an entry or `test:scripts` fails |
| DB schema | `apps/api/src/db.ts` + `migrations.ts` — **schema change = bump `SCHEMA_VERSION` + update `PINNED` in `db-schema-version.test.ts`** |

### Before every PR — one at a time

```bash
pnpm --filter @chivago/api typecheck
pnpm --filter @chivago/api typecheck:worker
pnpm --filter @chivago/mobile typecheck
cd apps/api && node --test --test-concurrency=2 --experimental-strip-types "src/*.test.ts" "src/console/*.test.ts"
cd apps/mobile && node --test --test-force-exit --experimental-strip-types --test-concurrency=2 --import ./test/register.mjs "test/*.test.ts"
```

Without pnpm, substitute `node_modules/.bin/tsc --noEmit -p <package>/tsconfig.json` and run each package's
own test script by hand. Running these together is what exhausts this machine's memory, and **a memory
failure reads exactly like a test failure**.

### Deploying — the method that works

An API-only change needs **no web export**; the export is the slow, memory-hungry half.

```bash
# only when apps/mobile or packages/* changed:
cd apps/mobile
rm -rf dist-live
EXPO_PUBLIC_API_URL=same-origin NODE_OPTIONS=--max-old-space-size=8192 \
  npx expo export --platform web --output-dir dist-live --clear --max-workers 1
node scripts/flatten-assets.mjs dist-live
node scripts/check-export.mjs dist-live          # refuses an empty export

# always:
cd apps/api && npx wrangler deploy > /tmp/deploy.log 2>&1; echo "EXIT $?" >> /tmp/deploy.log
grep -E "Current Version ID|custom domain|EXIT" /tmp/deploy.log
```

**Never pipe a build or a deploy through `tail` or `head`** — a pipeline reports the exit status of its last
command, and a failed deploy has twice been read as a success that way. `--max-workers 1`, not 2.
**Count the trees, not the commits**, before concluding production is behind:
`git diff --name-only <deployed> main -- apps packages scripts`.

---

## 11. My mistakes this session — do not repeat them

Written down because each one cost the owner time, and each is the kind of mistake the next session is set
up to make again.

1. **I called `chivago.fly.dev` returning NXDOMAIN a crisis** and told the owner we had no end-to-end demo.
   The owner corrected me: *"ตอนนี้ไม่ใช้ fly แล้วนะ เราไป cloudflare แล้ว"*. The migration was deliberate and
   documented in `docs/71`. **Read `docs/71` before diagnosing any hosting problem.**
2. **I said the demo URL changes, making our own product sound unstable.** The owner corrected me:
   *"โปรเจคตอนนี้มันรันได้ดีนะ deploy แล้วด้วย เสถียรแล้วด้วย url ก็ไม่ได้เปลี่ยน"*. The ephemeral URL is only the
   trycloudflare fallback. The demo is `https://chivargo.com`, fixed.
3. **I changed the pitch date from 16 to 17 Jan in five places across three documents on a verbal
   say-so, before checking the source.** When the owner wavered I extracted both official PDFs and found
   *"เสาร์ที่ 16 ม.ค. 70"*, with 16 Jan 2027 genuinely a Saturday. I reverted everything. **Verify, then edit.
   Never the other way round** — that is rule 7 in §2, and it exists because of this.
4. **I announced a "pitch-killing bug"** — that `demo-day.mjs` omits `--area` so the demo would open on
   Samui. `PLAN.area` is already `'Koh Sichang'` and **no `--area` flag exists**. The comment documenting one
   was the only defect.
5. **I nearly alarmed the owner that `autoApprove: true` meant proofs bypass host review.** `fence.ts:55-115`
   predicts and refutes exactly that misreading, in writing. **Read the header before raising the alarm.**
6. **I cited the wrong GitHub repo several times** — `electiction/chivago`. It is **`domexxzz/chivago`**.
7. **I ran `demo:reset --walk` before the content seed** and got
   `Error: check-in at sc-hospital was refused outright`. Run `seed-db.ts` first — it is step 1 of
   `demo-day.mjs` and I had skipped it.
8. **I reported the five dimensions as if they were nine**, because `docs/88` numbers them ①②③⑥⑨ by their
   position in the list of ten in §3. Say where the numbers come from.
9. **I told the owner Thailand had no published ocean-leakage fraction.** It does — 7% of plastic generated
   in 2019 — and a second, harder search round found it. **One search round is not an absence.**

### Added 10 December, after reading December's pull requests

10. **I wrote "six beaches" when the code counts segments**, and named three beaches from a run that was
    three weeks old. `docs/89` caught all of it. The ranking moves every hour; the top six of 17 November
    and of 7 December share no segment at all. **Do not freeze a list of places in a document.**
11. **I told the owner the drift model lives in a private repository and the next session would not find
    it.** Wrong since #351 on 3 December: `drift-model.ts`, `drift-forcing.ts` and `drift-publish.ts` are
    in this repository, with an hourly cron in `wrangler.jsonc`. I had written this page from a branch
    without December's `main` and then reported the absence as a fact.
12. **I filtered the pull-request list by one account and reported the result as the whole repository.**
    `electiction` has 91; December's 33 are under `domexxzz`, and one is under `Fanta1049`, who I had not
    known existed. **When counting anything on GitHub here, do not pass `--author`.**

### Added 13 December

13. **I told the owner the boat team's queue did not exist, and proposed building it.** True when said and
    false within hours: #375 and #376 had already built it overnight, and #384 then filled the timetable I
    had described as impossible before the field trip. On this repository, `main` moves faster than a
    session does. **Re-read `origin/main` at the start of every turn that is about to assert an
    absence**, and say "as of this fetch", not "there is none".
14. **I computed the cost of a flat 12% from the wrong column and reported ฿840,924.** `docs/94` builds its
    revenue from **จอง/ปี**, not from the narrower **คนที่จอง** beside it. The real figure is ฿565,968, and
    my four-band alternative was wrong in the same way (฿4,105,600 reported against ฿4,398,250 actual). I
    caught it before it was published, by re-deriving every row of the table instead of only the one I
    doubted. **Re-derive the whole table; a single checked row proves nothing about the column you read.**
15. **I understated a criminal penalty.** I said ม.44–45 of the payment act means 2–10 years with a
    mandatory minimum. `docs/92-what-the-law-says-th.md:381` has **two tiers**: operating unregistered is
    ≤5 years and/or ≤฿500,000, operating unlicensed is 2–10 years and/or ฿200,000–1,000,000. When quoting
    a penalty, quote every tier or quote none.

The shape of all of these is the same: I reported what a narrowed view showed as though it were what is
there. The fix is cheap — widen the query, re-read `main`, re-derive the table, check the date of what you
are quoting.

### What this codebase is, in case the thread is lost

Every strong file here is strong because it **refuses something and says so in its own header**.
`esg.ts` refuses to invent a carbon figure. `coastal-intelligence.ts` refuses to let a forecast award a
point. `indicator.ts` refuses to output `fits`. `low-carbon.ts` refuses to call a phone's own reading green.
`proof-assist.ts` refuses to let a model decide. `world-prior.ts` refuses to hide that nobody has read the
papers yet. December added three more: `boat.ts` refuses to let a passenger's memory become a timetable —
`BoatSailing.saidBy` is typed `Exclude<SaidBy, 'passenger'>`, so the refusal is in the type and not in a
runtime check — `debris-boat.ts` refuses to claim the app sends anybody's boat, and `sponsorship.ts`
refuses to print an unsigned backer's name at all. That is the product, and it is what no competitor on
that stage will have. **Do not add a feature that quietly removes one of those refusals in order to look
more finished.**

Four laws the newest modules state out loud, and which a reader should carry into anything they add:

- **Who said so is a field, not a footnote.** `SaidBy` has four voices, and a provincial government web
  page is none of them; when one had to be recorded anyway, the owner was asked and the compromise was
  written into the file rather than resolved by inventing a fifth voice.
- **What is not known is `null`, and `null` is not a default.** `fare`, `seats`, a trap's caught weight and
  a buyer's price are all nullable, and in every one of them **`null` and `0` are different answers with
  different sentences on screen** — "nobody has stated a price" is not "the price is nothing", and "nobody
  has emptied this trap" is not "this trap caught nothing".
- **A limit on the request is not a statement about the thing.** `SEATS_PER_HOLD_MAX = 12` is held in place
  by a test named `IT STOPS AT TWELVE WITHOUT CLAIMING THE BOAT HOLDS TWELVE`.
- **The honest middle must not be collapsed.** `Bookability` has three values because `request-only` — a
  boat whose capacity nobody has counted — is the island's actual state, and flattening it into either
  neighbour would be a lie in one direction or the other.

---

## 12. Reading order, for a Claude arriving cold

1. **§0 and §2 of this page**, then `git fetch origin && git log origin/main --oneline -20`. This page is
   written on a branch that is 50 commits behind `main`; assume it is already a little stale.
2. **`docs/85-sprint-chv-30-37-th.md`** — 1,007 lines, the real project log, a section per landed ticket
   with its own unfinished list. Everything about December is there in more detail than here.
3. **`docs/87-field-trip-18-20-dec-th.md`** before 18 Dec, because the trip answers four tickets at once.
4. **`packages/core/src/boat.ts` header**, for how this codebase thinks. Then `esg.ts`, `indicator.ts`,
   `coastal-calibration.ts` — the other three that argue with you in their own headers.
5. **`docs/94-the-business-model-th.md` §2 and `docs/83-what-the-market-charges-th.md` §3** before saying
   anything about money, and §8 item 3 of this page before changing a rate.
6. **`docs/92-what-the-law-says-th.md:366-392`** before building anything that touches payment. The
   thresholds that matter: **รับชำระเงินแทน ≥ ฿10,000,000 paid-up capital**, two penalty tiers, and the one
   good door — **the BOT regulatory sandbox (ข้อ 4.2.2) carries no paid-up-capital requirement at all**.
7. Never trust a `docs/NN` reference without the filename. See §8 item 8.
