# Hotel partner dashboard imagery — 14 December 2026

`partner-hero-v1.png`, `room-deluxe-sea-view-v1.png`, `room-pool-villa-v1.png`
and `room-family-villa-v1.png` are AI-generated illustrations. They are not
photographs of Ko Sichang, of any ChivarGo partner, or of any real hotel, room
or villa, and they are not evidence of anything.

They arrived with #408 as decoration for the accommodation partner dashboard,
with no note saying what they were. Two of the places they are used presented
them as a particular property's or room's own photograph:

- the console sidebar and top-bar thumbnail fell back to `partner-hero-v1.png`
  with `alt` set to the property's name, and
- a room with no uploaded photo of its own was given one of the three room
  images, captioned with that room's real name and bed count.

Both now carry a visible "ภาพประกอบ" line and an `alt` that names the picture
as an illustration. An operator's own uploaded photo keeps its own alt text, so
the label appears only where the picture is ours rather than theirs.

The same four files are also bundled under `apps/mobile/assets/` as
`hotel-partner-hero-v1.png`, `hotel-room-deluxe-v1.png`,
`hotel-room-pool-villa-v1.png` and `hotel-room-family-v1.png`. Each pair is
byte-identical: Metro imports from `assets/`, while the server-rendered console
needs a stable `/media/` URL. That is about 10.6 MB shipped twice, inside a set
totalling roughly 24 MB, against 259 KB for `places/koh-sichang-shore-v1.jpg`.
The hero is drawn at about 108 px as a sidebar thumbnail. Converting these to
JPEG or WebP at around 1600 px wide, or having the web build reference
`/media/` instead of bundling a second copy, is still to do.

The files also carry C2PA content-credential manifests, which record how they
were generated. This repository is public.
