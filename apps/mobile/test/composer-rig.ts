/**
 * The composer as the app has it: Post hands the clip to the corner and the
 * composer goes, while the corner stays on whatever comes next.
 */

import { createElement as h, useState } from 'react';

import type { CommunityPost } from '../src/api/client.ts';
import { ClipUploadProvider } from '../src/clips/uploads.tsx';
import { UploadCorner } from '../src/components/clips/UploadCorner.tsx';
import { ClipComposerScreen } from '../src/screens/ClipComposerScreen.tsx';

type ComposerProps = Parameters<typeof ClipComposerScreen>[0];

export interface RigProps extends Partial<ComposerProps> {
  /** What tapping the corner opens once the clip is up. */
  onOpen?: (post: CommunityPost, file: Blob | null) => void;
  /** Keeps the composer on the screen after Post, as if another had been opened. */
  stay?: boolean;
}

export function composer({ onOpen = () => {}, stay = false, onSent, ...props }: RigProps = {}) {
  function Rig() {
    const [gone, setGone] = useState(false);
    const sent = () => { onSent?.(); if (!stay) setGone(true); };
    return h(
      ClipUploadProvider, null,
      gone ? null : h(ClipComposerScreen, {
        onBack: () => {}, onToast: () => {}, onWatch: () => {}, onIdeas: () => {}, ...props, onSent: sent,
      }),
      h(UploadCorner, { onOpen }),
    );
  }
  return h(Rig);
}
