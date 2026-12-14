# Hotel partner dashboard imagery — 14 December 2026

`partner-hero-v1.jpg`, `room-deluxe-sea-view-v1.jpg`, `room-pool-villa-v1.jpg`
and `room-family-villa-v1.jpg` are AI-generated illustrations. They are not
photographs of Ko Sichang, of any ChivarGo partner, or of any real hotel, room
or villa, and they are not evidence of anything.

They arrived with #408 as decoration for the accommodation partner dashboard,
with no note saying what they were. Two of the places they are used presented
them as a particular property's or room's own photograph:

- the console sidebar and top-bar thumbnail fell back to the hero with `alt`
  set to the property's name, and
- a room with no uploaded photo of its own was given one of the three room
  images, captioned with that room's real name and bed count.

Both now carry a visible "ภาพประกอบ" line and an `alt` that names the picture
as an illustration. An operator's own uploaded photo keeps its own alt text, so
the label appears only where the picture is ours rather than theirs. The three
room-style cards in the app carry the same label.

## They were PNGs, and far too large

As delivered, the four files here plus the five under `apps/mobile/assets/`
came to about 24 MB, with 10.6 MB of that the same bytes twice: Metro imports
from `assets/`, while the server-rendered console needs a stable `/media/` URL,
so each image is stored in both places. `koh-sichang-shore-v1.jpg`, a real
photograph, is 259 KB. The hero is drawn at about 108 px as a sidebar
thumbnail.

Converted here with ffmpeg — the hero and the restaurant preview to 1600 px
wide, the room images to 1100 px, all at `-q:v 4` with `-map_metadata -1`:

| | before | after |
|---|---|---|
| hero (2172 × 724) | 2,620,658 | 209,112 |
| deluxe sea view | 2,698,222 | 173,088 |
| family villa | 2,511,679 | 161,764 |
| pool villa | 2,753,536 | 198,430 |
| restaurant preview | 3,082,669 | 462,439 |
| **all nine files** | **24,271,059** | **1,947,227** |

The two copies are still two copies. That is a structural matter — the web
export would have to reference `/media/` instead of bundling its own — and it
is not worth 10 MB any more now that the pair is under 400 KB.

The PNGs carried C2PA content-credential manifests recording how they were
generated, which mattered because this repository is public. `-map_metadata -1`
and the re-encode drop them; `strings … | grep -ci c2pa` on the result is 0.
