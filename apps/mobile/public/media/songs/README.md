# Songs to film to — 16 December 2026

Five songs by Kevin MacLeod (incompetech.com), licensed under
[Creative Commons: By Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).
The list the app and the server read is `packages/core/src/songs.ts`.

| File | Song | How many have filmed to it | Where that was read |
| --- | --- | --- | --- |
| `monkeys-spinning-monkeys.mp3` | [Monkeys Spinning Monkeys](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400011) | 32.3 million TikTok videos, fourth of all time | [RouteNote, July 2026](https://routenote.com/blog/most-used-tiktok-tracks/) |
| `sneaky-snitch.mp3` | [Sneaky Snitch](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100772) | 946,800 TikTok videos | [TikTok](https://www.tiktok.com/music/Sneaky-Snitch-6770216135636813826) |
| `fluffing-a-duck.mp3` | [Fluffing a Duck](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100768) | 554,200 TikTok videos, and a dance challenge in February 2024 | [TikTok](https://www.tiktok.com/music/Fluffing-a-Duck-6770214701046433794), [Know Your Meme](https://knowyourmeme.com/memes/fluffing-a-duck-by-kevin-macleod) |
| `pixel-peeker-polka.mp3` | [Pixel Peeker Polka - faster](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100833) | 57,800 TikTok videos | [TikTok](https://www.tiktok.com/music/Pixel-Peeker-Polka-faster-6770214771405883393) |
| `local-forecast-elevator.mp3` | [Local Forecast - Elevator](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1300012) | 21,200 TikTok videos | [TikTok](https://www.tiktok.com/music/Local-Forecast-Elevator-6770213754270386178) |

TikTok's counts were read on the sounds' own pages on 16 December 2026. A count
is of one sound on one app. The same song is often there under other
names, so the real numbers are higher.

## What was done to them

Taken from the composer's own site, cut to the first 62 seconds with the last
one faded out, and made smaller: 96 kbps, about 750 KB each. A clip is a minute
at most, so a song never starts over inside one. Pixel Peeker Polka was turned
down by 5 dB (`volume=-5dB` before the fade), because it was that much louder
than the other four. Nothing else was changed, and the app says they were cut,
because the licence asks for that too.

```
ffmpeg -i "<song>.mp3" -t 62 -af afade=t=out:st=61:d=1 -ar 44100 -ac 2 -c:a libmp3lame -b:a 96k <key>.mp3
```

A song is fetched when somebody presses it and not before.

## What the licence asks for, and where it is done

The song, its composer, the licence and a link, where a person who wants to
know can find them without difficulty:

- beside the song, in the panel where it is chosen;
- on every clip filmed to it, for everybody who watches: the song's name is on
  the clip, and pressing it opens the rest;
- ready to paste, in the share panel, for whoever takes their clip to another app.

YouTube's Content ID sometimes claims a video for these songs even so. The code
at the end of each song's link above is its ISRC, and the composer says to
answer with that: it shows where the recording came from.

## Adding one

1. Read its licence on the composer's own page. CC BY and CC0 will do. NC does
   not (this is a business), ND does not (a clip cuts it), and neither does
   "free for YouTube".
2. Cut the file as above, and add the song to `packages/core/src/songs.ts`.
3. Add a row here, with where the count was read.

Taking one off the panel is not deleting it from the list: clips already posted
still need to say whose song they play.
