/** What a screen shows while a piece of it is missing: see `navigation/missing-piece.ts`. */

import React from 'react';
import { strings } from '@chivago/core';
import { isBusy, useClipUploads } from '../clips/uploads.tsx';
import { t } from '../i18n/locale.ts';
import { lookFor, openAgainOn, tabNotes, takeTurn } from '../navigation/missing-piece.ts';
import { Button } from './Button.tsx';
import { StoppedCard } from './StoppedCard.tsx';

/** A reload that has not taken the page away by now is not going to. */
const RELOAD_STALLED_MS = 10_000;

interface MissingPieceProps {
  /** Where the piece was asked for. */
  piece: string | undefined;
  /** The screen a newer version opens on. */
  screen: string;
  /** Something this page holds would not survive a reload: a trip laid out, a visitor's points, a place on its way to the map. */
  holdsUnsaved: boolean;
  /** This same piece was asked for again on this screen, and lost again. */
  isRepeat: boolean;
  /** Draw the screen again, in this page. */
  onAgain: (piece: string) => void;
  onLeave: () => void;
}

type Stage = 'opening' | 'noSignal' | 'newVersion';

function useOpeningAgain({ piece, screen, holdsUnsaved, isRepeat, onAgain }: MissingPieceProps, isPosting: boolean) {
  const [stage, setStage] = React.useState<Stage>('opening');
  const isHere = React.useRef(true);

  const openAgain = async (by: 'itself' | 'retry' | 'reload') => {
    setStage('opening');
    const found = await lookFor(piece);
    if (!isHere.current) return;
    if (found === 'here' && piece) {
      if (by === 'itself' && isRepeat) setStage('noSignal');
      else onAgain(piece);
      return;
    }
    if (found !== 'moved') { setStage('noSignal'); return; }
    const losesNothing = !isPosting && !holdsUnsaved;
    const isAgreed = by === 'reload' || (losesNothing && (by === 'retry' || takeTurn(Date.now(), tabNotes())));
    if (!isAgreed) { setStage('newVersion'); return; }
    openAgainOn(screen);
    setTimeout(() => { if (isHere.current) setStage('newVersion'); }, RELOAD_STALLED_MS);
  };

  React.useEffect(() => {
    isHere.current = true;
    void openAgain('itself');
    return () => { isHere.current = false; };
    // Once, when the screen stops. After that it is the buttons that ask.
  }, []);

  return { stage, openAgain };
}

export function MissingPiece(props: MissingPieceProps) {
  const isPosting = isBusy(useClipUploads().now);
  const { stage, openAgain } = useOpeningAgain(props, isPosting);
  const words = strings.common;
  if (stage === 'opening') return <StoppedCard title={t(words.pieceOpening)} />;

  const home = { label: t(words.pieceHome), onPress: props.onLeave };
  if (stage === 'noSignal') {
    const retry = { label: t(words.retry), onPress: () => { void openAgain('retry'); } };
    return <Choice title={t(words.pieceTitle)} body={t(words.pieceNoSignal)} first={retry} second={home} />;
  }
  const reload = { label: t(words.pieceReload), onPress: () => { void openAgain('reload'); } };
  const isCostly = isPosting || props.holdsUnsaved;
  const why = isPosting ? words.piecePosting : props.holdsUnsaved ? words.pieceUnsaved : words.pieceReady;
  // When a reload costs something, the way that costs nothing is the one offered first.
  return <Choice title={t(words.pieceNewVersion)} body={t(why)} first={isCostly ? home : reload} second={isCostly ? reload : home} />;
}

interface Way { label: string; onPress: () => void }

function Choice({ title, body, first, second }: { title: string; body: string; first: Way; second: Way }) {
  return (
    <StoppedCard title={title} body={body}>
      <Button {...first} variant="primary" height={44} style={{ marginTop: 20, width: '100%' }} />
      <Button {...second} variant="secondary" height={44} style={{ marginTop: 10, width: '100%' }} />
    </StoppedCard>
  );
}
