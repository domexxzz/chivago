/**
 * A component loaded when it is first drawn, which can be asked for again.
 *
 * `React.lazy` keeps its failure for as long as the page lives: one dropped
 * signal and that screen never opens again. The error screen calls
 * `renewLostPieces` before it draws the screen a second time.
 */

import React from 'react';

const lost = new Set<() => void>();

export function latePiece<P extends object>(load: () => Promise<React.ComponentType<P>>): React.ComponentType<P> {
  const ask = () => React.lazy(async () => {
    try {
      return { default: await load() };
    } catch (error) {
      lost.add(renew);
      throw error;
    }
  });
  let Piece = ask();
  // Never by itself on a failure: a piece that renews while React is waiting for it is asked for without end.
  const renew = () => { Piece = ask(); };
  return function LatePiece(props: P) {
    return <Piece {...(props as React.ComponentProps<typeof Piece>)} />;
  };
}

export function renewLostPieces(): void {
  lost.forEach((renew) => renew());
  lost.clear();
}
