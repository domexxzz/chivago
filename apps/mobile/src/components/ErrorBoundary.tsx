/**
 * Top-level React Error Boundary.
 *
 * Prevents uncaught render or effect-unmount errors from tearing down the
 * entire React component tree to a blank white screen ("จอขาว").
 *
 * Automatically resets when the route/screen key changes, so navigating
 * to another tab recovers gracefully.
 *
 * A piece of the app that never arrived is not a fault in the screen, and going
 * Home does not mend it: `MissingPiece` asks for the piece again instead.
 */

import React from 'react';
import { strings } from '@chivago/core';
import { t } from '../i18n/locale.ts';
import { isMissingPiece } from '../navigation/missing-piece.ts';
import { Button } from './Button.tsx';
import { MissingPiece } from './MissingPiece.tsx';
import { renewLostPieces } from './late-piece.tsx';
import { StoppedCard } from './StoppedCard.tsx';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onReset?: () => void;
  /** The screen the page opens on again when only a newer version has this one's missing piece. */
  comeBackTo?: string;
  /** Something in this page would not survive that, so it is asked first. */
  holdsUnsaved?: boolean;
  fallback?: (error: Error, reset: () => void) => React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  /** The missing piece this screen was last drawn again for. */
  askedAgainFor: string | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false, error: null, askedAgainFor: null };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  override componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[ChivarGo ErrorBoundary caught error]:', error, errorInfo);
  }

  reset = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  drawAgain = (piece: string) => {
    renewLostPieces();
    this.setState({ hasError: false, error: null, askedAgainFor: piece });
  };

  override render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback(this.state.error ?? new Error('Unknown error'), this.reset);
      }
      if (isMissingPiece(this.state.error)) {
        return (
          <MissingPiece
            piece={this.state.error.request}
            screen={this.props.comeBackTo ?? 'home'}
            holdsUnsaved={this.props.holdsUnsaved ?? false}
            isRepeat={this.state.askedAgainFor === this.state.error.request}
            onAgain={this.drawAgain}
            onLeave={this.reset}
          />
        );
      }
      return (
        <StoppedCard title={t(strings.common.crashTitle)} body={t(strings.common.crashBody)}>
          <Button
            label={t(strings.common.crashRetry)}
            onPress={this.reset}
            variant="primary"
            height={44}
            style={{ marginTop: 20, width: '100%' }}
          />
        </StoppedCard>
      );
    }
    return this.props.children;
  }
}
