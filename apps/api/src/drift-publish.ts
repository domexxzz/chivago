/**
 * An hourly drift run, published where the island already looks for one.
 *
 * WHY THIS EXISTS. The island's drift band read a file committed on 17
 * November. Its window is six hours, so it was honest for six hours and has
 * been hidden ever since (`coastalDriftExpired`). Nobody upstream re-runs the
 * model on a schedule, so the only way the band could show anything again was
 * a person re-running it and a deploy within six hours of looking - which is
 * no way to keep a live demo honest. The Worker's cron trigger now runs it
 * every hour (`worker.ts`), and every run is good for the next six.
 *
 * WHERE IT GOES. R2, under a key of its own, and served at the path the app,
 * the 3D island and the console's calibration page already fetch:
 * `/islands/koh-sichang.drift.json`. The Worker answers that path from R2
 * when there is a run there and falls through to the committed file when
 * there is not, so a deployment that has never run the cron - or a laptop on
 * `server-node.ts` - still has the file it always had. None of the readers
 * changed.
 *
 * A FAILED RUN PUBLISHES NOTHING. The previous run stays where it is and
 * expires on its own clock, and the app hides it when it does. Replacing it
 * with something half-computed would be the failure this whole module is
 * here to prevent.
 */

import geometry from './drift-geometry.json' with { type: 'json' };
import { parseDriftRun } from './coastal-calibration.ts';
import { fetchDriftForcing, type ForcingOptions } from './drift-forcing.ts';
import { HOURLY_SOURCE, bangkokMinute, islandDriftFile, type IslandDriftFile } from './drift-island-file.ts';
import {
  MODEL_VERSION,
  STEP_SECONDS,
  buildCoast,
  framesFor,
  simulate,
  simulationsFor,
  type Coast,
  type DriftGeometry,
} from './drift-model.ts';

export const DRIFT_PATH = '/islands/koh-sichang.drift.json';
export const DRIFT_KEY = 'drift/koh-sichang.drift.json';
/** The window the island draws; see `scripts/island-drift.mjs` for why six. */
export const DRIFT_HOURS = 6;

/**
 * Five minutes. A new run lands every hour, so an hour - what `_headers` gives
 * the rest of `/islands/*` - could hold a phone on the previous run for most
 * of the next one.
 */
const CACHE_CONTROL = 'public, max-age=300';

/** The slice of an R2 bucket this module uses. */
export interface DriftBucket {
  put(key: string, value: string, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ text(): Promise<string> } | null>;
}

let coast: Coast | null = null;
const sichang = (): Coast => (coast ??= buildCoast(geometry as unknown as DriftGeometry));

/**
 * One run, starting on the five minutes at or before `now`.
 *
 * `issued` is the start of the run rather than the moment it finished, so the
 * app's expiry - issued plus the window - is exactly the end of what was
 * simulated and never a minute past it.
 */
export async function runDrift(now: number, opts: ForcingOptions = {}): Promise<IslandDriftFile> {
  const start = Math.floor(now / (STEP_SECONDS * 1000)) * STEP_SECONDS * 1000;
  const forcing = await fetchDriftForcing(start, DRIFT_HOURS, opts);
  const frames = framesFor(forcing.sea, forcing.wind, forcing.elapsedHours, DRIFT_HOURS);
  const shape = sichang();
  const window = simulate(shape, frames, DRIFT_HOURS);
  return islandDriftFile(
    { model: MODEL_VERSION, issued: bangkokMinute(start), simulations: simulationsFor(shape), window },
    shape.geometry.segments,
    HOURLY_SOURCE,
  );
}

/** Run, check, and store. Throws, and stores nothing, if any part fails. */
export async function publishDriftRun(bucket: DriftBucket, now: number, opts: ForcingOptions = {}): Promise<IslandDriftFile> {
  const file = await runDrift(now, opts);
  /*
    Read back through the console's own parser before anybody else can. A
    file it would refuse is a file the island would draw and the console
    would not, and that disagreement is worse than an empty band.
  */
  if (!parseDriftRun(file)) throw new Error('drift run failed its own sidecar check');
  await bucket.put(DRIFT_KEY, `${JSON.stringify(file)}\n`, { httpMetadata: { contentType: 'application/json' } });
  return file;
}

/**
 * Whether a stored run is past its window, or cannot say.
 *
 * AN EXPIRED RUN FALLS THROUGH TO THE COMMITTED FILE. Otherwise a cron that
 * broke for a day would pin the island to its last run for good: somebody
 * re-running `scripts/island-drift.mjs` and deploying would publish a fresh
 * file that this route never let anybody see. When both are stale the app
 * hides either one, so nothing is lost by preferring the file.
 */
function storedRunExpired(body: string, now: number): boolean {
  try {
    const { issued, window } = JSON.parse(body) as { issued?: unknown; window?: unknown };
    if (typeof issued !== 'string' || typeof window !== 'number') return true;
    const ends = Date.parse(issued) + window * 3_600_000;
    return !(ends > now);
  } catch {
    return true;
  }
}

/** The latest published run while it is current, or null to fall through to the committed file. */
export async function publishedDriftResponse(
  bucket: DriftBucket,
  method: string,
  now: number = Date.now(),
): Promise<Response | null> {
  try {
    const object = await bucket.get(DRIFT_KEY);
    if (!object) return null;
    const body = await object.text();
    if (storedRunExpired(body, now)) return null;
    return new Response(method === 'HEAD' ? null : body, {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': CACHE_CONTROL,
        // The same reason `_headers` gives `/islands/*`: the island runs in an opaque origin.
        'access-control-allow-origin': '*',
      },
    });
  } catch (err) {
    console.error('[chivago] could not read the published drift run', err);
    return null;
  }
}
