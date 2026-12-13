# Handoff — ChivaGo

Written 29 Nov 2026 · for the next session (another Claude)
Earlier versions are in git history: `git show a577eaa:handoff.md` (26 Nov) · `git show a62c071:handoff.md` (23 Nov) · `git show 502354f:handoff.md` (17 Nov) · `git show c690a34:handoff.md` (15 Nov)

---

## 0. Nothing is on fire

Rare enough to say plainly, and still true on the 29th. The fence is closed, HEVC clips are refused rather than published as black boxes, a host can take a live story down (#317), and production runs `main`.

**Two things were found and fixed on the 29th, and both are in §7 rather than here, because neither is a fire and both will catch the next person.** A merged pull request had sat undeployed for a day (#326, the share cards), and the deploy that fixed it nearly shipped an eight-day-old web bundle, because no checkout on this machine held the one production was serving. §7 now says how to tell before you deploy, not after.

So the next session gets to choose, and the choice worth making is **the encoder container** — §4, item 4. It is the one piece of infrastructure that is already written, already tested, and not running: deploy it anywhere that runs Node, set two variables, and all three story limits go, along with the Air4Thai cross-check being blind. Everything else on this page is smaller than that.

What has no deadline but does have a person waiting: **RMUTT has been asked for data** (§5) and nothing more can be claimed about the campus until they answer.

**There is a second product now, and most of the 29th went into it.** MarketVerse — a market you walk through in 3D — lives in **its own private repo**, not in this one, and is live on its own Worker. The only thing it needs from ChivaGo is one internal route, open as **#330**. Read §5b before touching anything with "market" in the name: the obvious move, putting it inside `apps/mobile`, was made and undone the same day.

---

## 1. Context

- **ChivaGo** — a travel app built for **Spark Hack PTT Season 2**. The semi-final was 22 Nov 2026. The **final is 16 Jan 2027** — judged on Workable Prototype 50%, Change Validation 20%, Execution Readiness 30%.
- **Two pilot areas now.** Koh Sichang (the island, the one the pitch is about) and **RMUTT Thanyaburi** (a university campus, built out 24–26 Nov). They are not the same product: see §5.
- pnpm monorepo: `apps/mobile` (Expo / React Native Web), `apps/api` (Hono on a Cloudflare Worker + Durable Object + SQLite + R2), `packages/core`, `packages/sdk-*`
- Live: **https://chivargo.com** (+ `www.` and `chivago.dometeenlek.workers.dev`), with a Thai promo page at **`/th/`**
- GitHub: `domexxzz/chivago` — public
- Cloudflare account `dometeenlek@gmail.com` · `416e3cec13d835ff3b36d0d904dec8fc` · **Workers paid, $5/month**

---

## 2. Rules from the owner that still apply

1. **Billing / payments / card changes are the owner's job** — never do them yourself
2. **Never print token or key values** in chat, logs or files. Move them with a pipe, from a file into `wrangler secret put`, and log only lengths
3. **Never test leaked keys against production.** If you find one, recommend rotation
4. **This machine runs out of memory easily.** Never run two typechecks or the mobile suite in parallel. The mobile suite needs `--test-concurrency=2`; `pnpm typecheck` at the root dies ("Zone Allocation failed")
5. **The owner ships.** On 22 Nov, mid-event: *"ไม่ต้องเทสละเอียดขนาดนั้นต้องรีบใช้"* — do not hold a fix behind a long verification while the app is being used. Run the suite that covers what you changed, check it on a local Worker, ship, then keep auditing and report what turns up. That was an event-day instruction; for ordinary work, ask

---

## 3. Repo state

```
live:   a704797d         — deployed 29 Nov, from main b6b0c6e (#326), and it is current
before: 9d57e051         — 28 Nov, main bd86092 (#327)
```

**There is more than one checkout of this repo on this machine, and the primary one is not on `main`.** `git worktree list` prints seven. The two that matter:

| Where | What it is for |
| --- | --- |
| `E:\d-rescue\Chivago` | the working checkout. On 29 Nov it sat on `feat/promo-site-th` at `19ed3a3` from the 24th, with three unpushed commits and a modified `handoff.md` |
| `E:\d-rescue\chivago-deploy` | **the deploy checkout.** Detached, clean, has its own `node_modules`, and the 29 Nov deploy was made from it. Leave it pointing at whatever is live |

So `git log` in one of them tells you nothing about the others. Deploy from `chivago-deploy`, check it out at the commit you mean to ship, and leave the working checkout alone — that is how the 29 Nov deploy avoided touching 705 lines of unpushed work.

**Work can strand itself on a merged branch.** Those three commits — one of them `island-load`, 705 lines with its own tests — were written on 24 Nov on top of `feat/promo-site-th`, which had already been merged as #315 on the 23rd. The branch was finished, so nobody pushed it again, and the work sat on one disk for five days. It was recovered by cherry-picking onto a branch cut from `main`; all three applied clean. **After a PR merges, do not keep committing to its branch.**

**Count the trees, not the commits.** Earlier on the 26th this page said production was a whole pull request behind, because #320 was merged eight minutes after a deploy. It was not behind: that deploy had been made from the branch tip (`57d091d`), and merging it moved no files — `git rev-parse 49e5672^{tree} 57d091d^{tree}` printed the same hash twice. The commit count was right and meant nothing.

So before concluding that production is behind, diff the trees and check what the site is actually serving:

```bash
git diff --name-only <what-was-deployed> main -- apps packages scripts   # empty = nothing to ship
curl -s https://chivargo.com/ | grep -o 'index-[a-f0-9]*\.js'            # against dist-live's own bundle name
```

`artifacts/pitch/` and `artifacts/forecast/` are untracked on purpose: 72 MB of deck exports and forecast charts, including `ChivarGo-Sichang-motion.pptx`. Leave them out of git.

### What landed since the last handoff (23 → 26 Nov)

| PR | What | Why it was there |
| --- | --- | --- |
| #308 | **the fence closes again** — `CHIVAGO_FENCE_OFF` is gone from `wrangler.jsonc` and `/config` says `fenceOff: false` | §0 of the 23 Nov handoff |
| #309 | **an HEVC clip is refused, not published as a black box** | the first limit named in that handoff |
| #310 | the three-a-day story ceiling holds against a burst | |
| #311 | a ceiling on new device keys — `CHIVAGO_REGISTRATIONS_PER_HOUR` is **60**, not 0 | was unlimited |
| #312 | the sea is cached at the edge, the stories are not (`edge-cache.ts`) | |
| #313 | the console session cookie is HTTPS-only (`CHIVAGO_SECURE_COOKIES=1`) | |
| #314 | maplibre-gl 6.19.0 on Expo SDK 54 — clears the DOM.sanitize advisory | |
| #315 #316 | the Thai promo page at `/th/`, and a responsive redesign of the promo site | |
| #318 #319 #320 | **RMUTT phase one** — see §5 | |
| #317 | **a host can take a live story down** — `/console/stories` lists what is on the board and what is hidden, with Hide and Put back | §0 of this page, earlier the same day |

Both things the last handoff asked for were done by someone else within a day. The pattern works: put the one thing that must happen at the top, and say what it costs to leave it.

### And since (26 → 29 Nov)

| PR | What | Why it was there |
| --- | --- | --- |
| #321–#325 | merged over the 27th and 28th | |
| #327 | drift run expiry, and the coastal console — `coastal-calibration.ts`, `console/coastal.ts`, the shoreline page. 18 files, +2,148 | deployed 28 Nov |
| #326 | **og:image was a path, so every share card went out blank** | merged 29 Nov 20:36, **deployed 29 Nov** — see below |

**#326, and why it was worth chasing.** `og:image` and the schema's `contentUrl` were written as `/media/places/sc-pier.jpg`. A browser resolves that against the document, so the page looked right; Facebook, LINE and X fetch the value exactly as written and a path with no host is not fetchable, so the card went out with no picture. It was observable from outside — 11 of the 18 guide pages were wrong, 7 with a bare path and 4 (the places with no photograph at all) with no `og:image` whatever:

```bash
for u in $(curl -s https://chivargo.com/guide/sitemap.xml | grep -o '<loc>[^<]*</loc>' | sed 's/<[^>]*>//g' | grep '/guide/th/'); do
  echo "$u  $(curl -s "$u" | grep -o 'og:image" content="[^"]*"')"
done
```

All 18 now answer with an absolute URL, and the four with no photograph get `https://chivargo.com/th/img/og.jpg`. `og:image:alt` exists only in the new code, so **`curl -s <a guide page> | grep -c og:image:alt` is the cheapest way to tell whether #326 is live.**

---

## 4. Stories — where this stands now

Posting works on production. There is still **no ffmpeg**: `CHIVAGO_TRANSCODE_URL` has never been set, so a file is published without being decoded, after everything but the picture and the sound is removed (`jpeg-clean.ts`, `png-clean.ts`, `mp4-clean.ts`; a drawn cover from `story-poster.ts`). Bytes go to R2 and the row keeps the key; `GET /stories/:id/media` answers `Range`.

Since #309, `cleanMp4` also **reads the video codec** out of the sample description — `avc1` is H.264, `hvc1` / `hev1` is HEVC — four bytes deep, still without decoding anything. HEVC is refused at upload with a message telling the person to set the camera to "Most Compatible". A codec it cannot read is **not** refused: unknown is passed through exactly as before, because refusing everything unnamed would refuse working clips.

What is still true:

1. **Nothing is trimmed or scaled.** `STORY_MAX_SECONDS = 10` and `STORY_WIDTH = 720` are honoured only on the ffmpeg path. The only ceiling is `STORY_MAX_BYTES = 25 MB`, so a 4K clip is refused after about five seconds of footage
2. **The cover is not the clip** — every clip wears the same drawn card
3. **Still refused by name:** WebM clips, HEIC / WebP / AVIF photos
4. **The encoder container is still the fix for all of it.** `Dockerfile.transcode` and `apps/api/src/transcode-service.ts` already exist — the same ffmpeg behind two HTTP routes. Deploy it anywhere that runs Node, set `CHIVAGO_TRANSCODE_URL` and `CHIVAGO_TRANSCODE_TOKEN`, and 1–3 all disappear. The Air4Thai cross-check needs the same container for an unrelated reason (workerd cannot be given a certificate chain). **This is still the highest-value piece of infrastructure left**

### The review that never ran

A five-lens review of the three cleaners (clip privacy, image privacy, hostile input, storage and routes, Workers runtime) was started on 22 Nov and died with the session. No finder completed; there were never any findings. #309–#312 came from someone reading the handoff, not from that review.

```
Workflow({ scriptPath: "C:\\Users\\DomeCB\\.claude\\projects\\E--D-drive-rescue-Chivago\\272afc8c-acf8-467f-b8c6-767ccb62dbe0\\workflows\\scripts\\review-story-media-on-workers-wf_f5f8c7e0-fc7.js" })
```

Run it fresh — nothing is cached, and the script's `CONTEXT` block needs its "what the change does" section rewritten for today. It needs a local Worker on port 8798. These three parsers read a file from anybody and run inside the Worker that serves both pilot areas; they are covered by their own tests and by real-file checks, and by nobody else's eyes.

---

## 5. RMUTT Thanyaburi — the new area

Built 24–26 Nov across #318, #319 and #320: a building directory read from OpenStreetMap with pins on the map, campus booking and services on the university's own pages, a campus host that writes its own activities, a self-declared faculty and year (counted, never named), queue length and library seats from the people standing in them, and a campus bus link.

**A campus is not an island, and the code now says so** (`a72d092`, `77b11ae`): no sea, no ferry, no marine model, and it is not drawn as an island. If you add anything to an area, check which of the two it belongs to.

**It is blocked on the university.** `docs/80-asking-rmutt-for-data-th.md` is the ask, in Thai, in three parts — the campus minibus (A), the building list and floor plans (B), parking (C) — with a status table, what the data will and will not be used for, and a closing section naming what the document itself has not verified. Nothing more can be claimed about the campus until RMUTT hands something over. Do not fill the gaps with guesses; the whole evidence argument of this product is that a number on screen came from somewhere real.

---

## 5b. MarketVerse — a separate product, in its own repo

The "Smart Market / MarketVerse" mockups (part of the Chivar CivicLink / SmartU work): a market you walk into as an avatar, find a stall, and order from. The owner chose the **three-sided** version — buyers, stallholders, market admin.

| | |
| --- | --- |
| Code | `E:\d-rescue\MarketVerse`, its own git repo, **private** on GitHub (unlike this one) |
| Stack | Vite + React + three.js for the page; Hono on its own Worker with **D1** (not a Durable Object) for the API |
| Live | its own `workers.dev` subdomain since 29 Nov; the owner has the address |
| Tests | `npm test` there — 88, pure, and they run **with no `node_modules`** (node:sqlite for the database) |

**Decisions the owner made on the 29th. Do not reopen them without asking:**

1. **Its own repo.** It was first built inside `apps/mobile` here, then taken out again the same day. Market code does not go in this repo.
2. **Its own backend, borrowed identity.** The market owns its lots, shops, applications and orders. It does **not** keep buyer accounts: it asks ChivaGo who a device key belongs to and keeps only the id. That is why points can follow one person across both products.
3. **Ordering hands off to สั่งก่อน and is never taken in the market.** The buy button leaves for สั่งก่อน; money goes straight to the stall's PromptPay. This keeps `docs/01`, `63` and `65` true ("ChivarGo ไม่รับออเดอร์และไม่แตะเงิน").

**The one piece in this repo is #330** — `POST /internal/market/whois`. It answers a device key with `{ userId }` and nothing else, and it uses **its own secret, `CHIVAGO_MARKET_SECRET`, deliberately not the host secret**: the credential that approves quest proofs must not also look people up, and the reverse. Unset, every call is refused, so merging and deploying it changes nothing on its own. To switch buyer identity on, the owner sets the same value in two places — `CHIVAGO_MARKET_SECRET` here, `CHIVAGO_IDENTITY_SECRET` on the market's Worker — plus `CHIVAGO_IDENTITY_URL` there. Until then every buyer is anonymous and a hold answers 401, which is the safe way round.

**Four things the first deploy found that no test on a laptop could** — written down in the market's own commits, summarised here because they will bite this repo too:

- **Cloudflare caps PBKDF2 at 100,000 rounds**; Node has no cap. 210,000 passed every test and made every sign-in on the live site a 500. If this repo ever hashes with Web Crypto on the Worker, the same ceiling applies.
- **Windows PowerShell 5.1 writes `>` as UTF-16**, which `wrangler d1 execute --file` cannot read and does not say so. Never tell the owner to redirect SQL into a file with `>`; have the script write the file.
- **A hidden password prompt can store a paste's escape bytes**, identical on both tries, so "type it twice" still passes and nobody can ever sign in. The market's setup script now refuses control characters.
- **This machine's Application Control policy blocks some native binaries** — Rollup's `.node`, and the old workerd that wrangler 3.95 installs. **This repo's workerd (2026-11-10) runs fine**, so local Worker checks here still work; the market has a Node dev server instead, and would probably not need it on wrangler 4.

Where to start in that repo: its `README.md`. The sprint board and the system design are private Claude artifacts; ask the owner for them rather than rebuilding them.

---

## 6. Open

### Decisions for the owner
- **Stories are open and auto-approved on the live database.** Anyone who taps "Continue as a guest" can put a photo or a clip on a public screen with nobody reviewing it. Three posts per device per 24 h, seven-day expiry, and now a Hide button in the console (#317). The owner chose this deliberately for the event; it is worth re-asking now
- **The encoder container** (§4) — it needs somewhere to run and a token

### Open on the 29th
- **`feat/island-load`** — the 705 lines recovered from the stranded branch (§3), cherry-picked onto `main`, api typechecks and suite green. `GET /impact/island` behind device auth: travellers per island day, visitor pressure per place, and approved waste by site. It is careful about what it will not claim — a day with no check-in is **absent, not zero**, nothing is forecast, the per-place figure is named a proxy for "which bins matter" because nobody has surveyed a bin, and the count of approved work that carried **no** weight is printed beside the kilograms instead of under them. Read the file header before changing it; those refusals are the reason the numbers can be shown to a municipality at all
- **#330 `feat/identity-for-market`** — the market's identity route (§5b). 9 route tests plus the full api suite (2,458), both typechecks and the error-message test green locally; Auto-fix is on. Merge order with #329 does not matter: they touch different files
- **The working checkout `E:\d-rescue\Chivago` is on `feat/identity-for-market`.** The old 21 Nov `handoff.md` edits that sat there are in `git stash` as "handoff 21 Nov เก่า แทนที่ด้วย #329 แล้ว" — superseded by this page, safe to drop. This page was written in `chivago-deploy`
- **`feat/market-3d` holds one unpushed commit, `286e6df`** — a "back to my position" control on the map, which until now only had "back to the whole area". Worth its own small PR; it has nothing to do with the market despite the branch name
- **#328 `feat/one-photo-one-case`** is open and was not opened in this session — check who owns it before touching it

### Older open PRs
#238 · **#194** (proof photographs reach the server as files — still reads like a live bug) · #174 · #151 · #99 · #98 · #97

### Stale remote branches
`fix/hevc-clips-are-refused-not-published`, `fix/the-fence-closes-again`, `fix/a-ceiling-on-new-keys`, `fix/the-console-cookie-is-https-only`, `chore/close-the-geofence`, `chore/open-the-geofence` — all squash-merged, so their heads look unmerged to `git branch --contains` and are not. Safe to delete; nothing is parked in them.

---

## 7. Deploying (the method that works — do not use the workflow)

**Every deploy ships `apps/mobile/dist-live`, whatever is in it.** `wrangler.jsonc` has `assets.directory: "../mobile/dist-live"`, so the folder on the disk you deploy from becomes the live site. An API-only change still needs that folder to be current — which is **not** what the previous version of this page said, and on 29 Nov a one-line API fix came within a command of putting the 21 November web app back on chivargo.com.

`scripts/deploy-guard.mjs` does not save you here. It refuses an export that is *broken*; it has no idea whether one is *old*, and an eight-day-old export passes all five checks.

**So before any deploy, from the checkout you are deploying from:**

```bash
ls apps/mobile/dist-live/_expo/static/js/web/ | grep -o 'index-[a-f0-9]*\.js'   # what you are about to ship
curl -s https://chivargo.com/ | grep -o 'index-[a-f0-9]*\.js'                   # what is live now
```

If they differ and you did not mean to change the web app, **stop and rebuild the export from the commit you are shipping.** When they match afterwards, you have proof the deploy changes only the Worker code — which is how the #326 deploy was known to be safe. The export is deterministic: the same source gives the same hash.

```bash
# rebuild it when apps/mobile or packages/* changed, OR when the hashes above disagree:
cd apps/mobile
rm -rf dist-live
EXPO_PUBLIC_API_URL=same-origin NODE_OPTIONS=--max-old-space-size=8192 \
  npx expo export --platform web --output-dir dist-live --clear --max-workers 1
node scripts/flatten-assets.mjs dist-live
node scripts/check-export.mjs dist-live          # refuses an empty export

# always (--containers-rollout=none unless you have Docker running, see below):
cd apps/api && npx wrangler deploy --containers-rollout=none --message "main <sha>: <what>" > deploy.log 2>&1
echo "EXIT $?" >> deploy.log
grep -E "Current Version ID|custom domain|EXIT" deploy.log
```

**`wrangler deploy` fails with no Docker.** `wrangler.jsonc` declares a container (`ChivagoEncoder`, built from `Dockerfile.transcode`), so wrangler tries to build that image first and stops with *"The Docker CLI is needed"* — **before uploading anything**, so a failure here leaves production untouched. Unless you are changing the encoder image, pass `--containers-rollout=none`: it deploys the Worker and leaves the container at whatever it already was. The flag is wrangler's own suggestion in that error.

Pass `--message` too. It is what `wrangler deployments list` shows, and it is the only place the deployed commit is recorded — the Source column says only "Upload".

**Never pipe a build or a deploy through `tail` or `head`** — a pipeline reports the exit status of its last command, and a failed deploy has twice been read as a success that way. Write the log to a file, append the real `$?`, read the file.

`--max-workers 1`, not 2: two workers ran this machine out of memory on this bundle on 17 Nov.

**Read the newest `wrangler deployments list` entry before shipping** — a deploy carries every merged commit forward, not just yours. It is also how you find out that something merged is not live: on 29 Nov the newest entry was `main bd86092` from the 28th while `main` was at `b6b0c6e`, and `git diff --name-only bd86092 b6b0c6e -- apps packages scripts` printed the two files of #326. **A merged PR is not a deployed PR, and nothing in this repo deploys itself.**

After deploying: `/config` answers 200, `/places` answers 401 (healthy — the router and the Durable Object are alive), and the bundle holds no `localhost:8787`. Then check the thing you actually changed from outside, by its own observable marker — the probes above would have passed just as happily with #326 missing. For 3D and animation use the chrome-devtools MCP — the built-in browser pane fires no `requestAnimationFrame`.

---

## 8. Where to look

| Topic | File |
| --- | --- |
| The fence, and everything it governs | `apps/api/src/fence.ts` (read the header first) · `apps/mobile/src/state/server-config.ts` (`locationOff`) |
| Story media cleaning | `apps/api/src/jpeg-clean.ts` · `png-clean.ts` · `mp4-clean.ts` (`videoCodec` for the HEVC check) · `story-poster.ts` · tests in `media-clean.test.ts`, `jpeg-clean.test.ts` |
| Which transcoder runs where | `apps/api/src/transcode.ts` — `transcoderFromEnv()`, `onWorkers()`, `workersTranscoder` |
| Story storage and permission | `apps/api/src/story-service.ts` — `submitStory`, `locateStoryMedia` (one permission rule, three readers), `expireStories` |
| Ranged reads from R2 | `apps/api/src/blob-store.ts` — `parseRange`, `resolveRange`, `openBlob` |
| What is cached at the edge | `apps/api/src/edge-cache.ts` — the sea yes, the stories no |
| The RMUTT campus | `docs/80-asking-rmutt-for-data-th.md` (the ask) · `packages/core/src/campus-buildings.ts` · `campus-services.ts` · `apps/api/src/student-service.ts` · `canteen-service.ts` · `host-quest-service.ts` · `console/quest-desk.ts` |
| Mobile error messages | `apps/mobile/src/i18n/api-errors.ts` — every new backend code needs an entry or `test:scripts` fails |
| DB schema | `apps/api/src/db.ts` + `migrations.ts` — **schema change = bump `SCHEMA_VERSION` + update `PINNED` in `db-schema-version.test.ts`** |

### Before every PR

```bash
pnpm --filter @chivago/api typecheck
pnpm --filter @chivago/api typecheck:worker
pnpm --filter @chivago/mobile typecheck
cd apps/api && node --test --test-concurrency=2 --experimental-strip-types "src/*.test.ts" "src/console/*.test.ts"
cd apps/mobile && node --test --test-force-exit --experimental-strip-types --test-concurrency=2 --import ./test/register.mjs "test/*.test.ts"
```

One at a time. Running them together is what exhausts this machine's memory, and a memory failure reads exactly like a test failure.
