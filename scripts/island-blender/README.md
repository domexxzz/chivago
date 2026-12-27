# The island, in Blender

Makes the 3D map of Ko Sichang. What it is, how to run it and what may not be
changed without a reason: [docs/76](../../docs/76-the-island-diorama.md).

| File | Does |
|---|---|
| `prepare.py` | Real data in, even grids out: height, coast, sand, roads, building outlines |
| `paint.py` | Colours the ground, plants the trees, lists the houses |
| `build.py` | The small kit the shapes are made with: box, wall, roof, lathe, rail |
| `landmarks.py` | One function for each landmark |
| `place.py` | Which shape stands where, and how much larger than life |
| `scene.py` | Runs inside Blender: builds, photographs from above, bakes the light |
| `pack.py` | Writes the files the phone downloads |

Needs Python with numpy, scipy, opencv and Pillow, and Blender 5.
Data © OpenStreetMap contributors (ODbL); heights from the Terrain Tiles set (SRTM).
