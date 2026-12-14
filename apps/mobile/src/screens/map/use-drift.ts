/** The wind-and-current run for an island, and which of its points are shown. */

import React from 'react';
import { Platform } from 'react-native';
import { API_BASE } from '../../api/client.ts';
import type { AreaKey } from '@chivago/core';
import { useAsync } from '../../state/store.tsx';
import { pageBase } from '../../components/IslandDiorama.tsx';
import {
  coastalDriftExpired, coastalDriftPoints, coastalDriftStaleHours, loadCoastalDrift,
  type CoastalDriftFile, type CoastalDriftPoint, type CoastalSide,
} from '../../components/coastal-drift.ts';

export function useDrift(area: { key: AreaKey }, driftMode: boolean) {
  const driftSnapshot = useAsync<CoastalDriftFile | null>(
    async () => ({
      ok: true,
      data: area.key === 'koh-sichang'
        ? await loadCoastalDrift(`${pageBase(Platform.OS, API_BASE)}/islands/koh-sichang.drift.json`)
        : null,
    }),
    [area.key],
  );
  /*
    AN EXPIRED RUN DRAWS NOTHING.

    The published run has `window: 6` and was issued on 17 November; on 28
    November it was still on the map, 279 hours behind a tab that says
    "forecast". A drift run is a statement about one tide and one wind, so
    past its window it is not a weaker forecast, it is a different sea. The
    points go, the notice below says why, and the screen keeps working.

    Recomputed per render on purpose: this is one comparison, and a value
    memoised against `Date.now()` is a value that never expires while the
    screen is open - which is exactly the bug being fixed.
  */
  const driftExpired = coastalDriftExpired(driftSnapshot.data ?? null);
  /*
    Drift mode hides the places, the shops and the quests so the shoreline
    points stand on their own. With an expired run the points are gone, and
    hiding everything else as well leaves a blank sea - an empty answer to a
    question nobody asked. So the MODE stays on, keeping the heading and the
    notice that explains itself, while the LAYER goes off and the ordinary
    map comes back underneath it.
  */
  const driftLayer = driftMode && !driftExpired;
  const driftStaleHours = coastalDriftStaleHours(driftSnapshot.data ?? null);
  const allDriftPoints = React.useMemo(
    () => (driftExpired ? [] : coastalDriftPoints(driftSnapshot.data ?? null)),
    [driftSnapshot.data, driftExpired],
  );
  const [driftSide, setDriftSide] = React.useState<'all' | CoastalSide>('all');
  const [selectedDriftPoint, setSelectedDriftPoint] = React.useState<CoastalDriftPoint | null>(null);
  const visibleDriftPoints = React.useMemo(
    () => allDriftPoints.filter((point) => driftSide === 'all' || point.side === driftSide),
    [allDriftPoints, driftSide],
  );
  React.useEffect(() => { setDriftSide('all'); setSelectedDriftPoint(null); }, [area.key]);
  return {
    driftSnapshot, driftExpired, driftLayer, driftStaleHours,
    driftSide, setDriftSide, selectedDriftPoint, setSelectedDriftPoint, visibleDriftPoints,
  };
}
