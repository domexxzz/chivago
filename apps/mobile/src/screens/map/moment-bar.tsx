/** Posting a clip from the map, to the place nearest the traveller. */

import React from 'react';
import { View } from 'react-native';
import { nearestFirst, strings, type ScoredPlace } from '@chivago/core';
import { gutter } from '../../theme/index.ts';
import { Button } from '../../components/Button.tsx';
import { useRequireAccount } from '../../components/GuestActionGate.tsx';
import { pickStoryMedia, postStory } from '../../state/tell-story.ts';
import { t } from '../../i18n/locale.ts';

export function useMoment({ visible, here, onToast, areaStories }: {
  visible: ScoredPlace[];
  here: { lat: number; lng: number } | null;
  onToast: (msg: string) => void;
  /** Asked again once a clip is posted, so its pin wears it. */
  areaStories: { reload: () => void };
}) {
  const requireAccount = useRequireAccount();
  /*
    Posting from the map itself, without opening a place first.

    A clip has to land SOMEWHERE, and a bar that just said "add a moment"
    would ask somebody to guess which of the five pins it went to. It posts
    to the nearest place and says which one in the button, so the answer is
    on the control rather than in a toast afterwards.

    With no position there is no nearest, and the bar says to turn location
    on rather than guessing a place on somebody's behalf.
  */
  const [posting, setPosting] = React.useState(false);
  const momentAt = React.useMemo(
    () => (here ? nearestFirst(visible, here)[0] ?? null : null),
    [visible, here],
  );

  const addMoment = React.useCallback(async () => {
    if (requireAccount({ en: 'Please sign in or create an account to post a story.', th: 'กรุณาสมัครสมาชิกหรือเข้าสู่ระบบเพื่อโพสต์เรื่องราว', zh: '请先登录或注册账号，再发布故事。' })) return;
    if (!momentAt || posting) return;
    const media = await pickStoryMedia(onToast);
    if (!media) return;
    setPosting(true);
    const ok = await postStory(momentAt.id, media, '', onToast);
    setPosting(false);
    if (ok) { onToast(t(strings.place.storyPosted)); areaStories.reload(); }
  }, [momentAt, posting, onToast, areaStories, requireAccount]);
  return { posting, momentAt, addMoment };
}

export function MomentBar({ posting, momentAt, addMoment }: ReturnType<typeof useMoment>) {
  return (
    <View style={{ paddingHorizontal: gutter, marginTop: 12 }}>
      <Button
        label={
          posting
            ? t(strings.place.momentSending)
            : momentAt
              ? t(strings.place.moment(t(momentAt.name)))
              : t(strings.place.momentNeedsFix)
        }
        onPress={addMoment}
        disabled={!momentAt || posting}
        variant={momentAt ? 'primary' : 'secondary'}
        icon={null}
      />
    </View>
  );
}
