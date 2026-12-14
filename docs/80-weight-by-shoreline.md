# 80 — Weight by shoreline

On 24 November the owner asked for a plan to record each weighed clean-up
against the stretch of coast it came from. This is that plan, written
before any code, because the data has one consumer outside this repository
and the shape is cheap to agree now and expensive to change later.

## Why

`apps/mobile/public/islands/koh-sichang.drift.json` is the Ko Sichang drift
model from `electiction/chivargo-sichang`. It carries `calibrated: false`,
and its own reason is `seeding: "uniform offshore grid; no observed debris
mass"`. It can say which of 43 shoreline segments (ids 1–43, about 430 m
each) something adrift would reach first. It cannot say where rubbish is,
because nobody has told it where rubbish was.

ChivarGo already holds that observation: `proofs.weight_kg` on approved
clean-ups, which `/impact/island` reads (`bf0efb7`). What is missing is the
place. A proof is filed against a quest, and a quest is one point.

## What exists

| fact | where |
|---|---|
| A quest is one point with a geofence (`lat`, `lng`, `geofence_radius_m`) | `quests` in `db.ts` |
| A proof records quest, user, photos, kg, review. No position of its own | `proofs` in `db.ts` |
| `q-sg-trash-hero` (SG-03) sits 44 m from segment **35** (หาดถ้ำพัง); the next nearest, 34, is 180 m away | measured against `koh-sichang.drift.json` |
| The coastal checkpoints already name segments 8, 15 and 27 | `ZONES` in `coastal-intelligence.ts` |
| The app refuses a drift file that says `calibrated: true` | `coastal-drift.test.ts` |

## Decision

**The segment lives on the quest, not on the proof.** `quests` gains a
nullable `coastal_segment_id INTEGER`. Every approved proof of that quest is
counted against that segment.

Why not per proof: arrival is geofenced to the quest's point, so the app can
only vouch for the segment the quest is pinned to. A host choosing a segment
per proof would be a second, unverified claim on the same row. If a clean-up
in practice walks two segments, the honest fix is two quests, each pinned.

NULL means "not a shoreline quest" and is never read as segment zero.

## Phases

**1 · Pin.** Migration adds the column (`addColumn`, idempotent). Seed sets
`q-sg-trash-hero → 35` **only after the Sichang host confirms that stretch**.
A test reads `koh-sichang.drift.json` and fails if any pinned id is not one
of its segments, so a re-issued model with new ids cannot orphan a quest
silently.

**2 · Read.** `wasteBySegmentFor(db, fromDay, toDay)` in
`island-load-service.ts`, same rules as `wasteByQuestFor` (`awardStands`,
`signedUp`, island days). One row per segment per island day:

| field | meaning |
|---|---|
| `segmentId`, `day` | where and when |
| `weightKg`, `weighed`, `unweighed` | the denominator travels with the total, as in `bf0efb7` |
| `participants` | distinct people |
| `daysSincePrevious` | days since the last approved clean-up on that segment; **null for the first one**, since how long rubbish had been building up is unknown |

A segment with no clean-up is absent, not zero. Nobody went is not the same
as nothing was there.

**3 · Hand over.** A host-key route, `GET /impact/island/shoreline`, returns
those rows as JSON. Aggregates only, with no user ids, photos or proof ids.
The format is agreed with the model's maintainers before the route ships.

## What this plan does not do

- **It does not calibrate the model.** That decision, and the change to
  `calibrated`, belongs to `electiction/chivargo-sichang`. The app's guard
  against `calibrated: true` stays until somebody changes it on purpose.
- **It does not compare one forecast to one clean-up.** A 6-hour particle
  window and a kilogram total weeks later are not the same event. The
  comparison is a ranking of segments over a season, and the model's team
  decides how to make it.
- **It does not show kg per segment to travellers.** The figure is for
  planning and for the model, like the rest of `/impact/island`.

## Open questions

1. **Does SG-03 actually clean segment 35?** The quest point is 44 m from
   it, but a supervised activity's meeting point need not be the beach.
   The Sichang host answers this, not the map.
2. **Effort.** Kilograms depend on hours spent as well as on rubbish. No
   proof records duration. Add it, or accept kg per participant?
3. **The consumer.** Do the maintainers of `electiction/chivargo-sichang`
   want this, in what format, and how often?
4. **Other beaches.** Which stretches should get their own pinned clean-up
   quest next? Checkpoints 8 and 15 are candidates.
