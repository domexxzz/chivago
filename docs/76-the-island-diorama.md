# The island diorama

A 3D map of Ko Sichang that looks like the island from a low aeroplane: the
real ground, coast and roads, its landmarks modelled and labelled.

> **Rebuilt in Blender on 27 December 2026.** The island is now made by
> `scripts/island-blender/` and shipped as `koh-sichang-v2.*`. The section just
> below is how it is made and what it costs. Everything further down that
> speaks of `island-terrain.mjs`, of a flat Lambert or of the ×2.6 height
> describes the first island, kept because its lessons are still true and its
> file is still served to phones that have the old app open.

This file is the part that has to live in the repository: the numbers, the
rules a build script enforces, and the reasoning behind both. The full art
direction - palette swatches, hero-by-hero silhouette briefs, the review
gates - is a separate document the artist works from.

## The second island, made in Blender

```bash
python scripts/island-blender/prepare.py <data> <build>       # real grids: height, coast, roads, outlines
python scripts/island-blender/paint.py <build>                # what the ground is made of, the trees, the houses
blender -b --python-exit-code 1 -P scripts/island-blender/scene.py -- <build> apps/mobile/public/islands/koh-sichang.anchors.json
python scripts/island-blender/pack.py <build> apps/mobile/public/islands apps/mobile/public/islands/koh-sichang.anchors.json
```

`<data>` holds four Terrarium height tiles at z13 and three OpenStreetMap
extracts (coast and beaches, roads, building outlines). It is not in the
repository. Two minutes on a laptop with a graphics card; `--fast` on the
Blender line is half a minute and good enough to judge a shape by.

**The trick is one photograph.** Blender stands the island up with its real
height, 91,000 trees, every building and one sun, and photographs it from
straight above. The phone lays that photograph over a light copy of the land.
Light, shade under the trees and the pale water over the shelf are all in the
picture, so the phone works out none of it. Buildings and the 1,500 trees
nearest the places people visit are real shapes on top, with the same light
baked into their colours. **No satellite picture is used**: Google's, Bing's
and Esri's licences do not allow one to be baked into a model.

**What is real and what is a guess.** Height, coast, beaches, roads, piers,
the tank farm and 445 of the 462 mapped buildings are where they are
mapped, and the other 17 are the landmarks below or stand under one. 83 quiet
houses along streets inside mapped neighbourhoods are filled in, because the
map has the street and not the houses. These landmarks were shaped after
photographs: the green palace house, Ruean Wattana, Atsadang bridge, Wat
Atsadang Nimit, the Khao Yai shrine, the footprint mondop, Phra Lueang, the
pier's shops and tower, the hospital, Koniix. These are plausible
stand-ins, right in place and size and not in detail, until somebody
photographs them: Kuan Yin, Wat Chuthathit, Wat Tham Yai Prik, Ruean Phongsi,
Ruean Aphirom, the museum, the hall at Khao Khat. The shapes are in
`landmarks.py`, one function each; where each stands is in `place.py`.

| | First island | Second island | Ceiling |
|---|---|---|---|
| Has to arrive before anything shows | 637 KB | 592 KB | |
| Everything, sharp picture included | 637 KB | 2.4 MB | 3.5 MB |
| Triangles | 13,508 | 93,353 | 120,000 |
| Pieces drawn | 2 | 4 | 60 |
| Drawn while nobody touches it | every frame | never | |
| Main thread busy while nobody touches it, processor slowed 6× | all of it | under 1% | |
| Work per frame while dragged, processor slowed 6× | 32–37 ms | 19–26 ms | |

The last rows were measured on a laptop in a phone-size Chrome, the same drag
on both, IN TURN: old, new, old, new. That matters. The same page has read
anywhere from 16 to 48 ms depending on what else the laptop was doing, and one
run of each on different minutes once made the new page look ten times faster
than it is. They compare the two pages; they are not a phone's numbers, and no
phone has been timed.

**"Map 3D" opens it**, since the same day (`use-island.ts`). The tilted road
map used to be what that entry meant on Ko Sichang; it steps in when the
island's files cannot be fetched or drawn. What the road map showed and the
island does not: the score beside each pin, the area's average, the ferry
lines, and the shops (only the one somebody picked is marked; all of them are
on the 2D map and in the list).

**It keeps itself.** The road map had a button that saved it for use without
signal. A browser that has opened the island once has its files, and opens it
from them the next time, signal or not (`ISLAND_FETCH` in `island-model.ts`).
The app in a phone's own shell cannot: its page has no origin to keep anything
under, so there the road map is still the one that works without signal.

Rules that came with it:

- **Height ×1.9**, because light and shade now do the work exaggeration did.
  Ordinary houses are their mapped size, landmarks ×1.5 to ×3.2 by `place.py`.
- **A phone that cannot keep up gets a softer picture while it moves**, and the
  sharp one back when it stops. Slow is judged by the gap from one picture to
  the next frame, not by the wait since the finger moved (`pace`).
- **Thirty seconds, then the road map.** A download can hang half way without
  failing, and a spinner is no map.
- **A picture is drawn only when something changed.** Everything that can
  change it calls `ask()`. A new moving part must do the same, or it will not
  move.
- **A new model gets a new number** (`MODEL` in `island-model.ts`, and the names
  `pack.py` writes). A phone that has the files does not ask for them again, so
  a new model under an old name is one most people would never see.
- **Light is measured just inside each corner, not at it.** A corner is where a
  post or a pavilion stands; measured there, Atsadang bridge came out black
  from end to end.
- **© OpenStreetMap contributors** stays on the map itself.

## The navigator runs on it too

Since 27 December 2026 "Navigate" on Ko Sichang stays on this island. It used
to move somebody off the island they had just been looking at and onto the
older tilted road map, which is a different picture with none of the
landmarks on it. `NavigationMap.tsx` picks: the island when the destination is
on Ko Sichang, the road map everywhere else, and the road map on Ko Sichang
too when the island's files cannot be fetched or drawn.

| File | What it holds |
|---|---|
| `island-page.ts` | What both pages share: loading, the watchdogs, the stage, the pace |
| `navigation-island-page.ts` | The navigator's own page: camera, way, arrow, names, fingers |
| `navigation-island.ts` | The app's map commands turned into island metres, and events back |
| `use-map-driver.ts` | What the screen tells whichever map is listening, and who holds the camera |

The screen speaks the same commands to both maps (`navigation-bridge.ts`), so
nothing above the map knows which one it has.

- **The way is as wide on the screen near as far**, orange with a white edge,
  and still shows faintly where a hill or a roof stands in front of it. The part
  already walked turns grey.
- **The camera stands a third further back than on the road map** (`STEP_BACK`).
  The ground is a photograph with 1.7 m to a dot. Leaves are drawn over it close
  up, and any nearer than this it is still only dots.
- **The camera rises over a hill, not through it.** Between the camera and the
  traveller the ground is measured, and the camera is lifted when it is in the
  way.
- **Nothing is drawn while nobody moves.** Standing still, two seconds draw no
  picture at all.
- **Planned from the mainland, it is the island that is framed.** Both ends
  together would be a dot in an empty sea.
- **+ and - keep following.** They used to let go of the traveller, and letting
  go asks for the whole way, so "closer" went as far out as there is. A map moved
  by hand now stays where it was put, until "Re-centre" or "Overview" is pressed.
- **Not on the island yet, not followed yet.** From the mainland or the ferry the
  whole island is shown; the camera follows from the pier on.
- **A page the phone threw away is an island that cannot be drawn.** A phone short
  of memory empties a WebView while the app is out of sight. `IslandFrame` says
  so, and the road map takes over.

Found on the same walk, and true on every map: somebody off the route was told
they had arrived when the nearest bit of road happened to be its last one, once
from 200 m away. The end of the road now counts only within 60 m of it
(`navigation-progress.ts`).

## The brief, and the contradiction in it

Somebody who has never been to Ko Sichang should look for ten seconds and want
to go. Somebody who has been should be able to point and say *I stood there*.

Those two pull against each other. The first wants everything trimmed and the
proportions pushed; the second wants positions and building shapes to be
right. So the rule is: **lie about size, never about place.**

## The scale contract

| Class | Multiplier |
|---|---|
| Horizontal position and distance | ×1.0 |
| Terrain height | ×2.6 |
| Piers and bridges | ×3 |
| Ordinary buildings | ×5 |
| Hero buildings | ×8 |
| Trees | ×2.2 |
| Boats | ×3.0 |

The building numbers started at 1.8 and 2.2, which is what a building needs at
a close framing, and the first render killed them: a 31 m temple on a
six-kilometre island came out as four grey pixels. The map opens on the whole
island, so the multipliers have to suit that view. On the reference board a
temple is about 3% of the island's length - 180 m of ground here - and a 22 m
ubosot reaches that at ×8.

**The cost, said plainly.** Zoomed to 1.2 km, the closest the camera goes, a
hero is two thirds the width of a village. That is the trade a diorama makes.
The place to change it is the constant, for the whole class at once.

Horizontal is untouchable because people navigate with this map. Height and
object size are the lie, and it has to be applied per class, never per object.
A building nudged on its own is how a scene ends up "looking odd somewhere"
with nobody able to say where.

## Terrain is generated, not sculpted

`scripts/island-terrain.mjs` reads the same Terrarium elevation tiles
`terrain-style.ts` already loads, and writes a glTF.

```bash
node scripts/island-terrain.mjs --area koh-sichang --out apps/mobile/assets/islands/koh-sichang.glb
```

Measured on 17 November 2026:

```
4 tiles at z13, 139 KB
2,819 x 6,085 m, grid 52 x 112 at 55 m
7,164 triangles, highest 186 m before exaggeration
757 KB uncompressed
```

186 m is the island's real summit, which is the cheapest check that the
pipeline is reading the right ground.

**Zoom 13 and no deeper.** `terrain-style.ts` measured the archive on this
island: above z13 its NODATA upsample returns values like −2,021 m, about one
texel in two thousand, and each one is a needle through the ridge. The source
is SRTM at one arc-second, so z13 is the real resolution and everything above
it is interpolation of detail that never existed. The script drops any sample
outside −200…3,000 m rather than smoothing through it.

**No simplifier.** The grid spacing is chosen for the facet size the style
wants and the triangle count falls out of it: 55 m gives 7,164 against a
budget of 8,000, 70 m gives 3,950. Quadric decimation would be hundreds of
lines to reach the same count with less control over how the facets read.

**The shore comes from the OSM coastline, not from the elevation.** It was the
elevation at first, cut at 0.5 m, and the painted ground made the mistake
impossible to miss: an island half again too big with grass and sand in the
sea around it wherever the archive's noise landed above the line. Measured
over this bbox on 17 November 2026, against a real island of about 7.9 km²:

| threshold | land |  | threshold | land |
|---|---|---|---|---|
| > 0.5 m | 12.8 km² | | > 3 m | 10.7 km² |
| > 1 m | 12.3 km² | | > 5 m | 9.7 km² |
| > 2 m | 11.4 km² | | > 8 m | 8.4 km² |

There is no step anywhere in that curve, because SRTM smears a coast over
several metres. Every threshold is wrong, and the one that gets the area right
eats real coastal ground to do it. `--coastline` takes the surveyed line
instead; without it the script says in one line that the shore is wrong by
square kilometres rather than letting somebody find out later.

**One island per mesh.** The bbox catches neighbours, so only the largest
connected run of land survives. Ko Kham Yai is a real island with a quest on
it, so it gets its own bbox rather than a cleanup.

## The ground is painted, not photographed

`scripts/island-surface.mjs` draws the texture from OpenStreetMap - the same
data behind the vector tiles the map already loads.

```bash
node scripts/island-surface.mjs --area koh-sichang --width 2048
node scripts/island-terrain.mjs --area koh-sichang --spacing 55 \
  --coastline <cached osm.json> --texture koh-sichang.png
```

Measured on 17 November 2026:

```
683 ways · 487 areas, 179 lines
2,048 x 4,421 px over 2,819 x 6,085 m = 1.38 m a pixel
125 KB, plus 476 building footprints in a sidecar JSON
```

**Why not satellite.** Google, Bing, Apple and Esri all forbid deriving a
product like this from their imagery, and the imagery that is genuinely open
is Sentinel-2 at 10 m a pixel, which makes this island about 280 pixels wide
in total. There is no high-resolution orthophoto of Ko Sichang that may
legally be baked into a shipped asset. And the reference board has no
photography in it anywhere: the ground is flat colour with drawn paths, so a
photograph would produce a different product rather than a better one.

**What OSM has here**: 173 ways with a highway tag (40 of them paths), 478
buildings, 16 coastline ways, 3 beaches. The paths end up where the paths are
and the village ends up in the shape of the village. The building footprints
go to a sidecar file for whoever instances the houses - the chorus does not
have to be scattered by hand.

**ODbL.** Anything drawn from this data carries "© OpenStreetMap contributors"
wherever it is shown. That is a licence condition, not a courtesy.

**Vertex colour is left out when a texture is used.** Two colour sources over
one surface is how a texture ends up muddy, and the one drawn from real paths
and real buildings is the one worth keeping.

## Placement comes from the database

Every prop is positioned from the `lat`/`lng` already stored for that place,
projected with the same transform the heightmap used, then snapped to the
terrain. Nothing is placed by eye and remembered. The day somebody moves a pin
in the console, a hand-placed map starts lying and no test can tell.

Nine of the fourteen labels on the reference board already have real
coordinates in `bootstrap-koh-sichang.ts` and the seed. These five do not, and
need surveying before the art pass:

- Laem Chakraphong
- Chong Khao Khat
- Tham Chakraphong
- Customs Lighthouse
- Wat Chuthathit

## Gate one: the grey boxes

`scripts/island-blockout.mjs` puts a plain box where every landmark will
stand, from the coordinates the app already navigates to, so the composition
and the scale contract can be judged before anybody models anything.

```bash
node scripts/island-blockout.mjs --area koh-sichang --coastline <cached osm.json> \
  --village <village.json> --roads <roads.json>
```

**RUN IT WITHOUT THOSE FLAGS AND IT WILL SUCCEED, QUIETLY, AT BUILDING A
POORER ISLAND.** On 17 November it was run bare to pick up four new landmarks
and exited 0 with a cheerful summary — 17 landmarks, 7 heroes — having
dropped the 476 houses and every road, because those come from files it was
not given. The only sign was the file size: **390 KB where the shipped island
is 602**. Check that number before replacing the glb, or compare the two in
git; the summary line will not tell you.

The anchors sidecar is safe to regenerate on its own: it depends on the
terrain sampler and the place list, not on the village or the coastline, so a
bare run produces a correct `*.anchors.json` even when its glb must be thrown
away. That is how the four landmarks of 17 November got their names onto the
island while the model kept its village.

Run on 17 November 2026: **13 boxes, 6 of them heroes**, plus an anchors JSON
for the label layer. Three findings, none of them about the boxes:

**The southern half of the island is empty.** Every record is in the north,
because that is where the database's places are. The reference board has
landmarks the length of the island, and five of them have no coordinates yet
(above). As it stands, the long view from the south is half a diorama.

**Five anchors sit outside the surveyed shore**, and the script says so by
name on every run. Measured:

| | distance offshore |
|---|---|
| Tha Lang pier | 97 m |
| Tham Phang Beach | 44 m |
| Phra Chudadhuj Palace | 19 m |
| Atsadang Bridge | over water by definition |
| Ko Kham Yai | a different island |

The first and the fourth are right: a pier head is in the water. The palace at
19 m is coastline generalisation, not a wrong record. Tham Phang at 44 m wants
an eye on it. None of them is fixed by moving a coordinate - the database is
the truth and the shore is a drawn line - but a box standing in the sea has to
be a decision rather than a surprise.

**A shop row was given the shape of a jetty**, because the classifier matched
`/pier|bridge/` against the name and the record is called "Shop row by Tha
Lang pier". Classes now come from a list of ids. Anything that reads a name to
decide what a thing *is* will eventually meet a name like that one.

## The landmarks are built in code

`scripts/island-landmarks.mjs` builds each one from primitives - boxes, gable
and pyramid roofs, prisms, cones, domes - in the palette above. Ten archetypes
cover the island: the palace's teak houses on stilts, the white dome and chedi
of Wat Atsadang Nimit, the Chinese shrine's terrace and flag poles, the
mondop's tiered gold roof and spire, the cave monastery under its rock, the
museum's long block, a Thai ubosot, the lighthouse, a pier on piles, and the
ordinary roofed building everything else gets.

They are not the art. Every roof is flat planes and every curve is eight
segments. They carry the proportion, the colour and the stance, so a
composition can be judged and a silhouette specified - and so that nobody
reaches for an asset pack whose generic Thai temple would stand in for a white
European dome.

Assignment is by id, never by reading the name.

## The village stands where the village stands

`island-surface.mjs` writes out every building footprint OpenStreetMap holds
for the island. `island-blockout.mjs --village` builds a house on each.

```
460 houses placed, 16 skipped inside a landmark, 8,280 triangles
```

Scattering houses by hand would put a village somewhere plausible. This puts
it where it is, in roughly the shape it has - only the footprint's bounding
box survives, so the ridge runs along whichever side is longer, which is what
a roof usually does. Colour is chosen from the building's id, not at random,
so a rebuild produces the same village.

The sixteen skipped are the heroes' own footprints: without that clearance the
temple gets a tin-roofed house in the middle of it.

**Houses stand on the mesh, not on the archive.** Placed at the real ground
height a third of the village had its feet underground, because between the
mesh's 70 m nodes the surface is a flat facet several metres above the ground
it was built from. Placement takes the highest corner of the cell: a building
that floats a little reads as a building on a plinth, one that sinks reads as
a bug.

**×2.4, not the ordinary ×5.** A few hundred houses at the building multiplier
merge into one grey mass, which is a suburb rather than a village.

## Roads, and a village that is laid out

`--roads` builds the network as ribbons on the terrain: 174 ways, widened
x4 because at the real seven metres a lane is four pixels on a six-kilometre
island, and lifted clear of the ground it lies on. A segment with an end
outside the surveyed shore is not drawn - the mesh is one island and
OpenStreetMap's ways run on to the others, so the first pass had a lane
looping through open water beside Ko Kham Yai.

The village is tidied in three steps, none of which invents anything:

1. **Drop the sheds.** A footprint under 26 m² is a garage or a water tank.
2. **One building to a plot.** Where two survive within 26 m the larger
   stands: at this scale they overlap into one blob anyway, and the blob
   reads as clutter rather than as two houses.
3. **Face the lane.** Each house turns square to the nearest road. Without it
   every roof points north and a few hundred footprints read as a crate yard;
   with it the same footprints read as streets.

```
240 houses of 423 on this island
0 too small, 169 sharing a plot, 14 inside a landmark, 53 on another island
```

## Looking at it

Nothing on this toolchain opens a glTF: the preview pane refuses a local file
and a static server is not always available. So the thing every gate is judged
by was the one thing nobody could see.

`scripts/island-preview.mjs` renders a .glb to a PNG - a scanline rasteriser
with a depth buffer, supersampled three times, lit by the rig above. Not a
renderer to ship behind; a renderer to decide with.

```bash
node scripts/island-preview.mjs koh-sichang.glb --out preview.png --yaw 20 --pitch 30
```

It paid for itself immediately. Three things it caught that no test did:

- **Every face in the landmark file was wound inside out.** Under a flat
  Lambert with a floor it looked merely dull; under this rig the roofs came
  out near black, because a roof facing down gets nothing but the sea bounce.
- **A building sits on a plinth**, so the box's underside and the plinth's top
  are one plane, and at equal depth float error decided which was drawn. Back
  faces are culled now, which settles it.
- **A wall out of the sun rendered black**, because the sky term clamped to
  `max(0, n.y)` and a vertical face then sees no sky at all. A vertical
  surface sees half the sky and half the water. Both terms say so now.

## Technical budget

| | Ceiling |
|---|---|
| Triangles, whole scene | 120,000 |
| Draw calls | 60 |
| Materials | 5 |
| Textures | one, of the ground from above, in two sizes; none on buildings |
| File size, compressed | 3.5 MB |
| First frame on 4G | 2.5 s |
| Frame rate | 30 fps on a three-year-old mid-range phone |

Loaded lazily when the map tab opens. The main bundle is large enough already.

## Where it runs

The same place MapLibre runs: inside a WebView. `three` is already a
dependency and `ChivarBot3D` already draws with it on web. Expo Go cannot take
a native module, which is what kept MapLibre's native binding off phones and
what rules out `expo-gl` here. A browser library inside a browser is the
trick that works on the toolchain this project actually uses.

## Labels are HTML, not geometry

Projected from 3D to screen each frame and drawn as DOM. Thai text in a
texture atlas loses its vowel and tone marks to blurring and misplacement;
HTML keeps IBM Plex Sans Thai crisp at every zoom and gives a 44 px tap
target for free. Eight names at most while the whole island shows, the ones a
visitor comes for; closer in, as many as fit.

**Since 19 December the app sends the names** (`island-pins.ts`), in the
reader's language and in its own order. The page used to read them from the
model's sidecar, in English, and name the seven nearest the camera - which on a
tilted island is the seven furthest south. Places and quests are separate
views and never share the screen.

**The dot is the place; the pill is only its name.** Measured on 17 November,
after a screenshot showed seven labels stacked in a column over the sea: the
layout sorted by DEPTH and moved each label below the last by a fixed step,
whatever the horizontal distance between them, so places spread across six
kilometres collapsed into one row in an order matching nothing a person could
see. The app's order now chooses *which* are named; the screen decides *where* the
names go, and a label only moves when it would cover one already placed -
which means overlapping on **both** axes.

Two things this paragraph used to claim that the code had never done, and now
does:

- **a dot is drawn only where there is a name.** This paragraph asked for the
  opposite — "the rest collapse to dots" — and on 17 November it was built
  that way: thirteen dots, seven of them named. Looked at on the island, the
  six nameless ones read as a scatter of identical white marks over the town,
  and the owner's first words about it were that the dots should be on the
  places that matter. **A mark with no name is not a smaller label; it is a
  question the map refuses to answer.** The other places are listed under the
  map, where each can carry a name, a score and a photograph instead of a
  four-pixel circle. A name that finds no room drops out and takes its dot
  with it;
- **a leader line joins a displaced name to its dot.** It cannot be "the same
  length and angle on every label" - that is a static board's luxury, and this
  camera orbits. It is drawn only when the name had to move, in whichever
  direction it moved, and the dot is what stays put.

## Camera

Constrained, never free. ±35° of orbit from the default, 24°–60° of pitch. The
default view looks from the south, because that is how the ferry arrives and it
is the view anyone who has been will recognise.

**Dolly: 700 m in (1.2 km until the second island), and out to whatever frames the island.** This paragraph
used to say "1.2–3.5 km", a range that did not contain the view the map opens
on. Measured 17 November from the model itself: the Ko Sichang mesh is 2,871 ×
5,976 m, and the framing that fits it is 6,872 m back. The far end is therefore
not written down — it is read off the island when it loads, because there is
nothing to see further out than the whole island, and a second island of
another size would need a different number. Only the near end is a constant,
`CAMERA.zoomMin`.

**Three ways to work it, because the first two are invisible.** Pinch with two
fingers, a wheel or trackpad, and a pair of buttons in the corner. The map
lives in a 320 px band inside a page that scrolls, where a two-finger gesture
is neither obvious nor comfortable; the buttons are how zoom is discovered at
all and the only way to use it one-handed. They disable themselves at each end
of the range, because a control that still looks live at the limit is a small
lie told every time somebody presses it.

With the whole island showing, one finger turns it; closer in, one finger moves
the map. Two fingers change how close you are, and turn it. Both gestures come
down the same pointer events, so which one is happening is decided by how many
are on the glass, never by guessing at the device. When a pinch ends with one
finger still down, that finger starts a *new* turn from where it is — without
that the island jumps the moment the other finger lifts, which is the most
common way a two-gesture map feels broken.

## What would make this bad

- Too many trees. The island becomes a green carpet and the buildings vanish.
- Saturated colour on ordinary buildings, so nothing reads as important.
- Real-time shadows, which cost frames on a phone and look worse than baked.
- Detail under 1.5 m, which nobody sees and which eats the budget.
- Stock models for the hero buildings. Wat Atsadang Nimit is a white European
  dome; a generic Thai temple asset in its place is wrong to anyone who has
  been there.
- The map and the database disagreeing. This product sells the credibility of
  its data. A map that points at the wrong place once discredits all of it.

---

## The page runs at an opaque origin, and that decides what it may fetch

Measured on 17 November 2026, on production, after three rounds of making the
island file smaller had failed to make it appear.

A WebView handed bare HTML (`source={{ html }}`) has an **opaque origin**, and
so does an iframe with `srcDoc` — which is both of the places this page runs.
Every request such a page makes is therefore cross-origin, and **an ES module
import is always fetched in CORS mode**. Workers Assets sends no
`access-control-allow-origin` of its own, so:

```
import * as THREE from 'https://chivargo.com/vendor/three-0.170.0.min.js'
```

was refused by the browser **before the module body ran**. Nothing in the page
could report it, because nothing in the page had executed. The spinner stayed
up, which a person reads as *slow* — and two commits were spent making a thing
faster that was not happening at all.

The fix is in `apps/mobile/public/_headers`:

```
/islands/*
  access-control-allow-origin: *
/vendor/*
  access-control-allow-origin: *
```

**Anything new the page fetches needs the same rule.** A texture, a second
island, a font: add the prefix to `_headers` *and* to
`apps/api/src/served-from-export.ts`, or it is invisible twice over — 401 for
not being listed, then CORS-blocked for not being allowed.

Proven from an opaque origin after the fix: module ran at 3 ms (three.js r170),
`koh-sichang.glb` fetched whole, 616,752 bytes, at 16 ms.

### And the page must be able to say when it cannot start

Because the failure happened before any of the page's code ran, the page could
not draw its own error. Two things now cover that:

- a **watchdog in the classic script** — the one block guaranteed to execute —
  which reports any resource error and anything still not started after ten
  seconds;
- the reason is held **on the React side**, not in the page, so there is always
  something able to draw it, with a line pointing at the flat map.

A diorama that fails should say so in one second, not look slow for ever.
