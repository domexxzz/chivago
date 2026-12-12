# Handoff — ChivarGo

Written 6 Dec 2026 · **revised 10 Dec** after reading December's 33 merged pull requests, which this page
had missed entirely — see §4 and §11.
Earlier versions are in git history: `git show 84d58ae:handoff.md` (26 Nov, and the place to look for the
story-media detail this page compresses) · `git show a62c071:handoff.md` (23 Nov) · `git show 502354f:handoff.md` (17 Nov)

---

## 0. The one thing that matters

**37 days to the final (Sat 16 Jan 2027). 6 days to the Finalist Orientation (Wed 16 Dec 2026).**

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
17 November run. **`docs/89-the-field-day-th.md` (on `docs/the-ships-and-the-partner`, PR #367) checked every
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
branch: docs/the-numbers-after-the-research   (main merged in on 10 Dec, nothing uncommitted)
main:   f4c7ccc   9 Dec   Merge PR #369 chore/expo-sdk-58
live:   healthy — /health 200, /config {fenceOff:false, storiesAutoApprove:true, aiAssist:false}
drift:  published hourly by the Worker's own cron since #351 · calibrated: false
```

Everything in the table below is **committed and pushed** on this branch, in PR #331, which is green and
CLEAN. The table is kept because it says what each change was for.

| File | State |
| --- | --- |
| `packages/core/src/world-prior.ts` + `.test.ts` | **new**, 751 lines + 18 tests. §7 |
| `docs/88-the-chain-th.md` | **new**, the chain of problems and the five dimensions |
| `docs/87-we-leave-income-not-homework-th.md` | **new**, + the 16 Dec Orientation row |
| `docs/01-build-status.md` | rewritten top block — it had been stale since 15 Sept and understated the project about fourfold |
| `docs/68-spark-hack-sichang-th.md` | the submitted document: furnace three-source table, real quest codes, the full 50/20/30 table |
| `docs/68-spark-hack-sichang-video-th.md` | partially fixed — **:20 and :67 are still wrong, see §8** |
| `docs/85-the-waste-problem-th.md` | partially fixed — **:294 and :334 still wrong, see §8** |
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
`docs/81-what-the-research-changed-th.md`; #174 adds `docs/70-cloudflare-in-front.md` while #329 edits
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
PR and `docs/84` together, not against `docs/84` alone.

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
Management Act; public hearing 18 Mar 2024; expected 2027. `docs/87` marking it as not yet law is correct.

---

## 8. What is left

**Items 1–6 of the 6 December list are done**, in PR #367: the cargo-ship numbers and the drift model are
in `docs/88`, PTT is in `docs/68`, the video script at `:20`/`:67` is fixed and the honesty costs about
three seconds of a three-minute cap, and `docs/85`'s four errors are corrected — including the CEWT quote,
whose dropped clauses turned out to be the three that most support us. What follows is what is actually
left.

### A Claude can do these alone

1. **🔴 Six quests, or the field day returns an empty table.** The blocker in §0 item 2. Add six quests to
   `packages/core/src/seed.ts` and their codes to `ACTIVE_QUEST_CODES` (`seed.ts:1342`), one per shoreline
   segment, pins from `docs/89` §2. **Two consequences to handle in the same change**, neither optional:
   `packages/core/src/sichang.test.ts:153` pins the published EXP total at exactly **800**, so it fails the
   moment a sixth quest is published and **the deck's own "5 quests · up to 800 XP" has to change with
   it**; and publishing needs `POST /internal/open-area` plus **an eyes-on check in the app**, because
   `repo.ts:288` records the allow-list once publishing **0 of 16 quests** to production on 14 November.
2. **🔴 `/console/coastal` defaults its period to the calendar year** (`console/routes.ts:293`:
   `${year}-01-01` … `${year}-12-31`). **A December field day is invisible on that page in January**
   unless `?from=` is passed. The final is 16 January. Either change the default or write the query string
   into the demo script, but do not discover this on stage.
3. **Answer whether a debris case can feed the calibration table.** #328 gives a weighed kilogram a second
   home (`debris-desk-service.ts:367`) and `docs/89` assumes there is only one. Half an hour of reading
   settles it, and it may change what people are asked to do on the island.
4. **Rehearse `/console/coastal` with synthetic paired data** so somebody has seen the page populated before
   the day it matters.
5. **Build `area-parameters.ts`** — layer ③ of §7's architecture, one parameter set per `AreaKey`. Do **not**
   change the `AreaKey` type; 10+ files import it and the risk is not worth it.
6. **Remove or correct "ซีแพค"** at `docs/84:185`, `docs/85:52`, `docs/85:184`.
7. **Reconcile `docs/84` with #337**, which turned an inquiry into a booking carrying a fee while `docs/84`
   still describes commission rates.
8. Four older build items: un-pilot one drop-off point and add one Koh Sichang merchant offer; make
   `weight_kg` required at host confirmation (`evidence.ts:54` is `weightKg: number | null`); build the
   municipal report page or cut the claim from the video script; write `sec_56_1` rules in `indicator.ts`.

### Needs the owner — nobody else can

1. **The field day** (§0). The single most important variable on this page.
2. **Wed 16 Dec Orientation, 10 days away** — ask for an introduction to the municipality; call
   **082-345-3491** about demo length, venue internet, and whether judges may open a URL.
3. **Node 24 on this machine.** Fixes pnpm, corepack and both failing api tests at once (§8).
4. **A Bedrock key** to turn on `aiAssist` — via `wrangler secret put`, never through chat.
5. **40 evidence photos** with consent per item and two independent labellers, then run the eval.
   `apps/api/eval/assist/` holds 38 planned, `photos/` has **0 files**, consent is false on all 38 — and the
   code's own floor is `EVAL_MIN_ITEMS = 40`.
6. **One real signature** for Business Viability — an MOU with the municipality, or ten shops paying ฿490.
   `docs/84:527` says *"฿450,000 ต่อสัญญาภาครัฐ ... แต่ยังไม่เคยมีใครเซ็น"*.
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
| **The field day, and the host's own sheet** | `docs/89-the-field-day-th.md` · `docs/90-the-host-sheet-th.md` — both on `docs/the-ships-and-the-partner`, PR #367, **not yet on `main`** |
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

The shape of all three is the same: I reported what a narrowed view showed as though it were what is
there. The fix is cheap — widen the query, re-read `main`, check the date of what you are quoting.

### What this codebase is, in case the thread is lost

Every strong file here is strong because it **refuses something and says so in its own header**.
`esg.ts` refuses to invent a carbon figure. `coastal-intelligence.ts` refuses to let a forecast award a
point. `indicator.ts` refuses to output `fits`. `low-carbon.ts` refuses to call a phone's own reading green.
`proof-assist.ts` refuses to let a model decide. `world-prior.ts` refuses to hide that nobody has read the
papers yet. That is the product, and it is what no competitor on that stage will have. **Do not add a
feature that quietly removes one of those refusals in order to look more finished.**
