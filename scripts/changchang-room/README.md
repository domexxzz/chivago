# ChangChang's room, in Blender

Makes the room a traveller's own ChangChang lives in: its walls, its light, the
egg, and the eight kinds of keepsake. What the room is for and what it may not
claim: [docs/27](../../docs/27-companions.md).

| File | Does |
|---|---|
| `kit.py` | The shapes everything is made with: boxes, lathes, tubes, ropes, cloth |
| `materials.py` | Wood, plaster, linen, wicker, leaves. All worked out by Blender, no picture downloaded |
| `paint.py` | Draws the printed cloth, the plate, the ticket and the carved lace |
| `sea.py` | The view through the window. A made-up headland, not a map |
| `room.py`, `furniture.py`, `egg.py`, `keepsakes.py` | What stands in the room |
| `light.py` | One low sun, the sky, and the film it is all photographed on |
| `scene.py` | Runs inside Blender: takes the pictures, and says how far away each part is |
| `develop.py` | Runs inside Blender: light into colour, and the shade each thing throws |
| `pack.py` | Writes the pictures the phone downloads and `room-numbers.ts` |

## Running it

Needs Python with numpy, scipy and Pillow, and Blender 5 with a graphics card.
About five minutes from nothing. `<build>` is any folder outside the repo.

```
python scripts/changchang-room/paint.py <build>
blender -b -P scripts/changchang-room/sea.py -- <build>
blender -b -P scripts/changchang-room/scene.py -- <build> layers
blender -b -P scripts/changchang-room/scene.py -- <build> light
blender -b -P scripts/changchang-room/scene.py -- <build> egg
blender -b -P scripts/changchang-room/scene.py -- <build> keepsakes
blender -b -P scripts/changchang-room/develop.py -- <build>
python scripts/changchang-room/pack.py <build> apps/mobile/public/media/room apps/mobile/src/screens/changchang/room-numbers.ts
```

`scene.py -- <build> look --fast --visitor` takes one quick picture of the whole
room with ChangChang in it, which is how to judge a change before the rest.
`layers --only=shell,cushion` takes only those again.

## What may not be changed without a reason

- **The camera** (`VIEW` in `scene.py`). The app has the same one, from
  `room-numbers.ts`. It looks straight ahead so that no upright ever leans.
- **The sun misses the face.** Palm fronds outside the windows are placed by the
  sun's own path so that ChangChang is not standing in a leaf's shadow.
- **The film.** `roomFilm` in the app copies it. Change the look in `light.py` and
  ChangChang will no longer match the room.
