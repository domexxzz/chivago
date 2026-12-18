/**
 * Epidemic Sound's music in the sound panel, a few of its own collections at
 * a time. None at all until the owner switches it on, and none while it is on
 * its way or when it does not come: the songs above are still there.
 */

import React from 'react';
import { Disc3 } from 'lucide-react-native';
import { musicSoundKey } from '@chivago/core';

import { api, type MusicShelf } from '../../../api/client.ts';
import type { SoundPick } from '../../../clips/studio/sound-pick.ts';
import type { Sound } from '../../../clips/studio/sounds.ts';
import { clock } from '../../../clips/trim.ts';
import { t } from '../../../i18n/locale.ts';
import { color, gutter } from '../../../theme/index.ts';
import { Body } from '../../Type.tsx';
import { Choice, GETTING, Group } from './SoundChoice.tsx';

type Collections = MusicShelf['collections'];

function useMusicShelf(): Collections {
  const [found, setFound] = React.useState<Collections>([]);
  React.useEffect(() => {
    let here = true;
    void api.musicShelf().then((answer) => {
      if (!answer.ok) { console.warn('[chivago] studio: the music did not come', answer.code); return; }
      if (here && answer.data.on) setFound(answer.data.collections);
    });
    return () => { here = false; };
  }, []);
  return found;
}

export function MusicChoices({ sound, coming, onPick }: {
  sound: Sound | null;
  /** The key of the one on its way, which says so instead of its length. */
  coming: string | null;
  onPick: (pick: SoundPick) => void;
}) {
  const shelf = useMusicShelf();
  if (shelf.length === 0) return null;
  return (
    <>
      <Group>{t({ en: 'Music from Epidemic Sound', th: 'เพลงจาก Epidemic Sound', zh: '来自 Epidemic Sound 的音乐' })}</Group>
      {shelf.map(({ id, name, tracks }) => (
        <React.Fragment key={id}>
          {/* The collection's own name, as Epidemic Sound gives it: it is not ours to translate. */}
          <Body size={13} colour={color.neutral600} style={{ paddingHorizontal: gutter, paddingTop: 6 }}>{name}</Body>
          {tracks.map((track) => {
            const key = musicSoundKey(track.id);
            return (
              <Choice
                key={key} Icon={Disc3} label={track.title} on={sound?.key === key} onPress={() => onPick({ music: track })}
                note={coming === key ? t(GETTING) : `${track.artist} · ${clock(track.seconds)}`}
              />
            );
          })}
        </React.Fragment>
      ))}
    </>
  );
}
