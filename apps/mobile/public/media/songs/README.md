# Songs to film to — 17 December 2026

Seven songs by Kevin MacLeod (incompetech.com), licensed under
[Creative Commons: By Attribution 4.0](https://creativecommons.org/licenses/by/4.0/),
and one recording by Frank Levy, given away under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
The list the app and the server read is `packages/core/src/songs.ts`.

| File | Song | How many have filmed to it | Where that was read |
| --- | --- | --- | --- |
| `monkeys-spinning-monkeys.mp3` | [Monkeys Spinning Monkeys](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400011) | 32.3 million TikTok videos, fourth of all time | [RouteNote, July 2026](https://routenote.com/blog/most-used-tiktok-tracks/) |
| `chopin-nocturne.mp3` | [Nocturne Op. 9 No. 2](https://archive.org/details/musopen-chopin/NocturneOp9No2.mp3) | 7.4 million TikTok videos, to another recording of it. Thailand is third among the countries they come from | [Tokchart](https://tokchart.com/sounds/moshimo-sound-design-chopin-nocturne-no-2-piano-mono_6817665487665629186) |
| `sneaky-snitch.mp3` | [Sneaky Snitch](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100772) | 946,800 TikTok videos | [TikTok](https://www.tiktok.com/music/Sneaky-Snitch-6770216135636813826) |
| `jingle-bells.mp3` | [Jingle Bells](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100889) | 867,900 TikTok videos, to another recording of it | [Tokchart](https://tokchart.com/sounds/official-sound-studio-jingle-bells_6636245749212384001) |
| `fluffing-a-duck.mp3` | [Fluffing a Duck](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100768) | 554,200 TikTok videos, and a dance challenge in February 2024 | [TikTok](https://www.tiktok.com/music/Fluffing-a-Duck-6770214701046433794), [Know Your Meme](https://knowyourmeme.com/memes/fluffing-a-duck-by-kevin-macleod) |
| `pixel-peeker-polka.mp3` | [Pixel Peeker Polka - faster](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100833) | 57,800 TikTok videos | [TikTok](https://www.tiktok.com/music/Pixel-Peeker-Polka-faster-6770214771405883393) |
| `local-forecast-elevator.mp3` | [Local Forecast - Elevator](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1300012) | 21,200 TikTok videos | [TikTok](https://www.tiktok.com/music/Local-Forecast-Elevator-6770213754270386178) |
| `scheming-weasel.mp3` | [Scheming Weasel (faster version)](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100085) | Not known. Many videos are filmed to it, and no page with a count was found | [TikTok](https://www.tiktok.com/discover/kevin-mcleod-scheming-weasel) |

The counts were read on 16 and 17 December 2026. A count is of one sound on one
app. The same song is often there under other names, so the real numbers are
higher.

A sound cannot be taken from TikTok itself. Its library is licensed for use on
TikTok and nowhere else
([its terms](https://www.tiktok.com/legal/page/global/commercial-music-library-user-terms/en)).
What can be had is another recording of the same tune, when the tune is old
enough and whoever recorded it gives it away.

## Where the Chopin recording came from

Musopen recorded all of Chopin and gave it away. Its founder put the recordings
on the [Internet Archive](https://archive.org/details/musopen-chopin) under
CC0 1.0, and this one is `NocturneOp9No2` there. The file used was the copy on
[Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Chopin_-_Nocturne_No._2_in_E-flat_major,_Op._9_No._2_(Frank_Levy).flac),
which is marked as given to the public domain by Musopen. It is tagged with
Frank Levy's name and is as long as the one on the Archive, 271.47 seconds. Nobody
has compared the two note by note. The Archive has a second recording of the
piece, 276.61 seconds long, which this is not.

## What was done to them

Cut to 62 seconds with the last one faded out, and made smaller: 96 kbps, about
750 KB each. A clip is a minute at most, so a song never starts over inside one.
Some were made louder or quieter, to match the rest, and some had silence before
the first note, which was cut off:

| File | Begins at | Loudness changed by |
| --- | --- | --- |
| `pixel-peeker-polka.mp3` | 0 s | -5 dB |
| `chopin-nocturne.mp3` | 1.0 s | +4.5 dB |
| `jingle-bells.mp3` | 0.6 s | +2 dB |
| `scheming-weasel.mp3` | 0.3 s | +4 dB |

Nothing else was changed, and the app says they were cut, because the licence
asks for that too.

```
ffmpeg -ss <begins at> -i "<song>" -t 62 -af "volume=<change>dB,afade=t=out:st=61:d=1" -ar 44100 -ac 2 -map 0:a -map_metadata -1 -metadata title="<song>" -metadata artist="<who>" -metadata comment="<site and licence>" -c:a libmp3lame -b:a 96k <key>.mp3
```

`-map_metadata -1` leaves out the tags of the whole song. One of them,
`iTunSMPB`, says how long it was, and that is wrong for the part cut out of it.

A song is fetched when somebody presses it and not before.

## What CC BY asks for, and where it is done

The song, its composer, the licence and a link, where a person who wants to
know can find them without difficulty:

- beside the song, in the panel where it is chosen;
- on every clip filmed to it, for everybody who watches: the song's name is on
  the clip, and pressing it opens the rest;
- ready to paste, in the share panel, for whoever takes their clip to another app.

CC0 asks for none of it. The Chopin is named in the same places, and the share
panel says the credit is there to show where the recording came from.

YouTube's Content ID sometimes claims a video for these songs even so. For Kevin
MacLeod's, the code at the end of the link above is the song's ISRC, and he says
to answer with that. For the Chopin, answer with the link to the Archive. A
famous piano piece is claimed more often than most, because a hundred other
recordings sound like it.

## Adding one

1. Read its licence where whoever made it gives it away. CC BY and CC0 will do.
   NC does not (this is a business), ND does not (a clip cuts it), and neither
   does "free for YouTube". An old tune is free, and a recording of it is not
   unless whoever played it says so.
2. Cut the file as above, and add the song to `packages/core/src/songs.ts`, with
   its own licence.
3. Add a row here, with where the count was read.

Taking one off the panel is not deleting it from the list: clips already posted
still need to say whose song they play.
