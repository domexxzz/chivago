/**
 * The island's drift file, built from a model run.
 *
 * The same shape `scripts/island-drift.mjs` writes from an upstream
 * `forecast.json`, field for field, because the app, the 3D island and the
 * console's calibration page already read that shape and must not be able to
 * tell which of the two produced it. The reasons for each field - null rather
 * than zero for a shore nothing reached, the sensitivity carried as a range,
 * `calibrated` travelling with the data - are recorded in that script and
 * hold here unchanged.
 */

import type { DriftWindow, GeometrySegment, LonLat } from './drift-model.ts';

export const SEEDING = 'uniform offshore grid; no observed debris mass';
export const SENSITIVITY_MEANING =
  'deliberate speed +/-20% and angle +/-15 degrees, one at a time; not a probability or confidence interval';

/** Upstream's credit line, used for the committed file and kept verbatim. */
export const UPSTREAM_SOURCE =
  'electiction/chivargo-sichang · Copernicus SMOC via Open-Meteo · coastline © OpenStreetMap contributors';

/** What a run made by this Worker says about itself. */
export const HOURLY_SOURCE =
  'electiction/chivargo-sichang model, run hourly by ChivarGo · Copernicus SMOC and wind via Open-Meteo · coastline © OpenStreetMap contributors';

export interface IslandDriftSegment {
  id: number;
  count: number;
  firstHours: number | null;
  arrivalP10: number | null;
  arrivalP90: number | null;
  low: number | null;
  high: number | null;
  beach: string | null;
  near: string | null;
  path: LonLat[];
}

export interface IslandDriftFile {
  model: string;
  issued: string;
  window: number;
  calibrated: false;
  seeding: string;
  sensitivityMeaning: string;
  simulations: number;
  contacts: number;
  afloat: number;
  outOfArea: number;
  max: number;
  source: string;
  segments: IslandDriftSegment[];
}

export interface DriftRunResult {
  model: string;
  /** Bangkok wall time with its offset, the way upstream writes `issue`. */
  issued: string;
  simulations: number;
  window: DriftWindow;
}

/** `2026-11-17T04:08+07:00`: minutes, Bangkok time, offset written out. */
export function bangkokMinute(ms: number): string {
  return `${new Date(ms + 7 * 3_600_000).toISOString().slice(0, 16)}+07:00`;
}

export function islandDriftFile(run: DriftRunResult, segments: GeometrySegment[], source: string): IslandDriftFile {
  const hits = new Map(run.window.segments.map((s) => [s.id, s]));
  const rows = segments.map((seg): IslandDriftSegment => {
    const hit = hits.get(seg.id);
    return {
      id: seg.id,
      count: hit ? hit.count : 0,
      firstHours: hit?.firstHours ?? null,
      arrivalP10: hit?.arrivalHoursP10 ?? null,
      arrivalP90: hit?.arrivalHoursP90 ?? null,
      low: hit?.sensitivity.min ?? null,
      high: hit?.sensitivity.max ?? null,
      beach: seg.nearBeach ?? null,
      near: seg.reference?.name ?? null,
      path: seg.path,
    };
  });
  return {
    model: run.model,
    issued: run.issued,
    window: run.window.hours,
    calibrated: false,
    seeding: SEEDING,
    sensitivityMeaning: SENSITIVITY_MEANING,
    simulations: run.simulations,
    contacts: run.window.contacts,
    afloat: run.window.afloat,
    outOfArea: run.window.outOfArea,
    max: rows.reduce((m, s) => Math.max(m, s.count), 0),
    source,
    segments: rows,
  };
}
