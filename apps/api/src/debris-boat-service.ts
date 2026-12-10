/**
 * Boat runs for the debris cases nobody can walk to. CHV-36.
 *
 * `desk.boat` has listed those cases since the desk was written, and that
 * list was where they stopped: nothing in this app could say which boat was
 * coming for them or where their rubbish went ashore. That is the bottleneck
 * the ticket names - *ลดคอขวดการขนส่งขยะระหว่างเกาะ* - and this is the
 * missing half of it.
 *
 * The rules live in `packages/core/src/debris-boat.ts`, including the one
 * that shapes this file: THIS APP DOES NOT SEND ANYBODY'S BOAT. Every
 * function here writes down an arrangement a person made, with that person's
 * name on it. The desk's founding rule - it suggests, it never orders - is
 * unchanged by the job being at sea.
 *
 * AN ISLAND SEES ITS OWN, here as everywhere else on the desk: every
 * function takes the caller's scope and refuses a run outside it.
 */

import { randomUUID } from 'node:crypto';
import {
  MAX_LANDED_KG, canCarry, islandDateKey, plannedRunIsStale,
  type AreaKey, type ArrangedBy, type DebrisAccess, type DebrisBoatRun, type DebrisRunStatus,
} from '@chivago/core';
import { row, rows, transact, type DB } from './db.ts';

export type DebrisRunErrorCode =
  | 'NOT_YOUR_ISLAND' | 'NO_SUCH_RUN' | 'NO_SUCH_CASE'
  | 'BOAT_REQUIRED' | 'ARRANGED_BY_REQUIRED' | 'REASON_REQUIRED'
  | 'DAY_HAS_PASSED' | 'REACHABLE_ON_FOOT' | 'RUN_IS_OVER'
  | 'ALREADY_ON_A_RUN' | 'WEIGHT_OUT_OF_RANGE';

export class DebrisRunError extends Error {
  readonly code: DebrisRunErrorCode;
  constructor(code: DebrisRunErrorCode, message: string) {
    super(message);
    this.name = 'DebrisRunError';
    this.code = code;
  }
}

const placeholders = (n: number) => Array.from({ length: n }, () => '?').join(',');

/** Invisible characters out first, so a "reason" of zero-width spaces is no reason. */
const clean = (s: string): string => s.replace(/[​-‍﻿­]/g, '').trim();

const asRun = (r: Record<string, unknown>): DebrisBoatRun => ({
  id: r.id as string,
  area: r.area as AreaKey,
  plannedFor: r.planned_for as string,
  boat: {
    name: r.boat_name as string,
    operatorId: (r.operator_id as string | null) ?? null,
    saidBy: r.said_by as ArrangedBy,
    readOn: r.read_on as string,
  },
  landingPierId: (r.landing_pier_id as string | null) ?? null,
  landingName: (r.landing_name as string) ?? '',
  status: r.status as DebrisRunStatus,
  arrangedBy: r.arranged_by as string,
});

/** The run, or a refusal. Never a run on somebody else's island. */
function mustFindRun(db: DB, scope: readonly AreaKey[], runId: string): Record<string, unknown> {
  const found = row<Record<string, unknown>>(
    db.prepare('SELECT * FROM debris_boat_runs WHERE id = ?').get(runId),
  );
  if (!found) throw new DebrisRunError('NO_SUCH_RUN', 'No such run.');
  if (!scope.includes(found.area as AreaKey)) {
    throw new DebrisRunError('NOT_YOUR_ISLAND', 'That run belongs to another island.');
  }
  return found;
}

/* ------------------------------------------------------ opening a run -- */

export interface OpenRunInput {
  area: AreaKey;
  /** The island date the boat is expected. */
  plannedFor: string;
  boatName: string;
  saidBy: ArrangedBy;
  /** Where it is expected to land, in words. Empty is allowed: often nobody knows yet. */
  landingName?: string;
  /** A surveyed pier, when the landing place happens to be one. */
  landingPierId?: string | null;
  arrangedBy: string;
}

/**
 * Write down a boat somebody has arranged.
 *
 * `plannedFor` is checked against the island's today rather than the
 * server's: a run entered at half past eleven at night on the island is
 * still being entered on that day, even though UTC has rolled over.
 */
export function openDebrisRun(
  db: DB, scope: readonly AreaKey[], input: OpenRunInput, now = new Date(),
): DebrisBoatRun {
  if (!scope.includes(input.area)) {
    throw new DebrisRunError('NOT_YOUR_ISLAND', 'That island is not yours.');
  }
  const boatName = clean(input.boatName);
  if (boatName === '') throw new DebrisRunError('BOAT_REQUIRED', 'Say which boat.');

  const arrangedBy = clean(input.arrangedBy);
  if (arrangedBy === '') {
    throw new DebrisRunError('ARRANGED_BY_REQUIRED', 'Say who arranged it: a run with no name behind it is a rumour.');
  }
  if (input.plannedFor < islandDateKey(now)) {
    throw new DebrisRunError('DAY_HAS_PASSED', 'That day has gone by.');
  }

  const pierId = input.landingPierId ?? null;
  // The CHECK in the schema refuses both at once; prefer the surveyed pier,
  // because its position is the one somebody can go and stand on.
  const landingName = pierId === null ? clean(input.landingName ?? '') : '';
  const id = randomUUID();

  db.prepare(`
    INSERT INTO debris_boat_runs
      (id, area, planned_for, boat_name, operator_id, said_by, read_on,
       landing_pier_id, landing_name, arranged_by, status, opened_at)
    VALUES (?,?,?,?,NULL,?,?,?,?,?,'planned',?)
  `).run(
    id, input.area, input.plannedFor, boatName, input.saidBy, islandDateKey(now),
    pierId, landingName, arrangedBy, now.toISOString(),
  );

  return asRun(mustFindRun(db, scope, id));
}

/* ------------------------------------------------- cases on and off it -- */

/**
 * Put a case on a run.
 *
 * The two refusals come from `canCarry` in core rather than being decided
 * here, so the desk, any future screen and this service all agree on what
 * may be carried.
 */
export function carryCaseOnRun(
  db: DB, scope: readonly AreaKey[], runId: string, caseId: string, actor: string, now = new Date(),
): DebrisBoatRun {
  const run = mustFindRun(db, scope, runId);
  const found = row<{ id: string; area: string; access: string | null }>(db.prepare(`
    SELECT c.id, c.area,
           (SELECT r.access FROM debris_reports r
             WHERE r.case_id = c.id AND r.verdict <> 'rejected'
             ORDER BY CASE r.access WHEN 'boat_only' THEN 3 WHEN 'climb' THEN 2 ELSE 1 END DESC
             LIMIT 1) AS access
      FROM debris_cases c WHERE c.id = ?
  `).get(caseId));

  if (!found || !scope.includes(found.area as AreaKey)) {
    throw new DebrisRunError('NO_SUCH_CASE', 'No such case on your island.');
  }

  /*
    The hardest way in anybody reported, which is the same rule the desk
    plans by (`hardestDebrisAccess`). One reporter saying "boat only" is
    enough to make it a boat job, and that is deliberate: sending a crew
    who cannot reach it is the worse of the two mistakes.
  */
  const because = canCarry((found.access ?? 'walk') as DebrisAccess, run.status as DebrisRunStatus);
  if (because === 'reachable-on-foot') {
    throw new DebrisRunError('REACHABLE_ON_FOOT', 'That one can be reached on foot; it stays on the land list.');
  }
  if (because === 'run-is-over') {
    throw new DebrisRunError('RUN_IS_OVER', 'That run is finished. Put the case on the next one.');
  }

  const already = row<{ run_id: string }>(db.prepare(
    'SELECT run_id FROM debris_run_cases WHERE case_id = ? AND removed_at IS NULL',
  ).get(caseId));
  if (already) throw new DebrisRunError('ALREADY_ON_A_RUN', 'That case is already on a run.');

  /*
    A case on a boat run is ASSIGNED, the same status an officer sets by
    sending somebody on foot - because that is what has happened: somebody
    is going. Reusing the status rather than inventing a parallel one is
    what keeps `desk.boat` honest, since it lists open cases only: a pile
    already on Thursday's boat stops appearing among the ones nobody has
    arranged anything for.

    And the event goes in `debris_case_events` under the officer's name,
    because the desk's founding rule is that every decision is written down
    with whoever made it, and this is a decision.
  */
  transact(db, () => {
    db.prepare('INSERT INTO debris_run_cases (id, run_id, case_id, added_at, added_by) VALUES (?,?,?,?,?)')
      .run(randomUUID(), runId, caseId, now.toISOString(), clean(actor) || 'console');
    db.prepare("UPDATE debris_cases SET status = 'assigned' WHERE id = ? AND status = 'open'").run(caseId);
    db.prepare('INSERT INTO debris_case_events (id, case_id, at, actor, action, note) VALUES (?,?,?,?,?,?)')
      .run(
        randomUUID(), caseId, now.toISOString(), clean(actor) || 'console', 'assigned',
        `On the boat arranged for ${run.planned_for as string}: ${run.boat_name as string}.`,
      );
  });

  return asRun(run);
}

/**
 * Take a case off again.
 *
 * The row is marked off rather than deleted, so the island keeps a record of
 * who decided this pile was not going on that boat; and the case goes back to
 * open, onto the boat list, because it is still on that beach.
 */
export function dropCaseFromRun(
  db: DB, scope: readonly AreaKey[], runId: string, caseId: string, actor: string, now = new Date(),
): void {
  mustFindRun(db, scope, runId);
  transact(db, () => {
    const hit = db.prepare(`
      UPDATE debris_run_cases SET removed_at = ?, removed_by = ?
       WHERE run_id = ? AND case_id = ? AND removed_at IS NULL
    `).run(now.toISOString(), clean(actor) || 'console', runId, caseId);
    void hit;
    db.prepare("UPDATE debris_cases SET status = 'open' WHERE id = ? AND status = 'assigned'").run(caseId);
  });
}

/* ------------------------------------------------------ how it ended -- */

export interface LandRunInput {
  weightKg: number;
  /** Where it actually went ashore, which may not be where it was expected to. */
  landingName?: string;
  landingPierId?: string | null;
}

export interface LandedRun extends DebrisBoatRun {
  weightKg: number;
}

/**
 * The boat landed. Its cases are closed, because the rubbish is off the
 * beach - that is what landing means and it is the only thing in this file
 * that changes a case's status.
 */
export function landDebrisRun(
  db: DB, scope: readonly AreaKey[], runId: string, input: LandRunInput, actor: string, now = new Date(),
): LandedRun {
  const run = mustFindRun(db, scope, runId);
  if (run.status !== 'planned') throw new DebrisRunError('RUN_IS_OVER', 'That run is already finished.');

  if (!Number.isFinite(input.weightKg) || input.weightKg < 0 || input.weightKg > MAX_LANDED_KG) {
    throw new DebrisRunError('WEIGHT_OUT_OF_RANGE', `A landing weighs between 0 and ${MAX_LANDED_KG} kg.`);
  }

  const pierId = input.landingPierId ?? null;
  const landingName = pierId === null ? clean(input.landingName ?? '') : '';

  transact(db, () => {
    db.prepare(`
      UPDATE debris_boat_runs
         SET status = 'landed', landed_at = ?, landed_by = ?, weight_kg = ?,
             landing_pier_id = ?, landing_name = ?
       WHERE id = ?
    `).run(now.toISOString(), clean(actor) || 'console', input.weightKg, pierId, landingName, runId);

    /*
      Only the cases still on the run, and only ones still standing as
      assigned. A case an officer dismissed in the meantime keeps its
      dismissal: landing a boat must not quietly overwrite somebody's
      decision about a different pile.
    */
    db.prepare(`
      UPDATE debris_cases SET status = 'closed'
       WHERE status = 'assigned'
         AND id IN (SELECT case_id FROM debris_run_cases WHERE run_id = ? AND removed_at IS NULL)
    `).run(runId);
  });

  return { ...asRun(mustFindRun(db, scope, runId)), weightKg: input.weightKg };
}

/**
 * The boat is not coming.
 *
 * THE CASES GO BACK ON THE LIST. A cancellation is not a collection: the
 * rubbish is still on that beach, and a run that quietly closed its cases
 * would erase a real pile from the island's record. The rows are removed so
 * the case is free to join the next run.
 */
export function cancelDebrisRun(
  db: DB, scope: readonly AreaKey[], runId: string, reason: string, actor: string, now = new Date(),
): DebrisBoatRun {
  const run = mustFindRun(db, scope, runId);
  if (run.status !== 'planned') throw new DebrisRunError('RUN_IS_OVER', 'That run is already finished.');
  if (clean(reason) === '') {
    throw new DebrisRunError('REASON_REQUIRED', 'Say why: the next officer needs to know no boat came.');
  }

  transact(db, () => {
    db.prepare(`
      UPDATE debris_boat_runs
         SET status = 'cancelled', cancelled_at = ?, cancelled_by = ?, cancel_reason = ?
       WHERE id = ?
    `).run(now.toISOString(), clean(actor) || 'console', clean(reason), runId);
    db.prepare(`
      UPDATE debris_cases SET status = 'open'
       WHERE status = 'assigned'
         AND id IN (SELECT case_id FROM debris_run_cases WHERE run_id = ? AND removed_at IS NULL)
    `).run(runId);
    db.prepare(`
      UPDATE debris_run_cases SET removed_at = ?, removed_by = ?
       WHERE run_id = ? AND removed_at IS NULL
    `).run(now.toISOString(), clean(actor) || 'console', runId);
  });

  return asRun(mustFindRun(db, scope, runId));
}

/* ------------------------------------------------------------ reading -- */

export interface DebrisRunForDesk extends DebrisBoatRun {
  /** How many cases are riding on it. */
  cases: number;
  /** Planned, but its day has gone by and nobody closed it. See `plannedRunIsStale`. */
  stale: boolean;
  weightKg: number | null;
  cancelReason: string | null;
}

/** The island's runs, soonest first, with the stale ones marked rather than hidden. */
export function runsForDesk(db: DB, scope: readonly AreaKey[], now = new Date()): DebrisRunForDesk[] {
  if (scope.length === 0) return [];
  const found = rows<Record<string, unknown>>(db.prepare(`
    SELECT r.*, (SELECT COUNT(*) FROM debris_run_cases rc WHERE rc.run_id = r.id AND rc.removed_at IS NULL) AS cases
      FROM debris_boat_runs r
     WHERE r.area IN (${placeholders(scope.length)})
     ORDER BY r.planned_for DESC, r.opened_at DESC
  `).all(...scope));

  return found.map((r) => {
    const run = asRun(r);
    return {
      ...run,
      cases: Number(r.cases ?? 0),
      stale: plannedRunIsStale(run, now),
      weightKg: r.weight_kg === null || r.weight_kg === undefined ? null : Number(r.weight_kg),
      cancelReason: (r.cancel_reason as string | null) ?? null,
    };
  });
}

/** The run a case is riding on, or null. */
export function runForCase(db: DB, scope: readonly AreaKey[], caseId: string): DebrisBoatRun | null {
  if (scope.length === 0) return null;
  const found = row<Record<string, unknown>>(db.prepare(`
    SELECT r.* FROM debris_boat_runs r
      JOIN debris_run_cases rc ON rc.run_id = r.id
     WHERE rc.case_id = ? AND rc.removed_at IS NULL
  `).get(caseId));
  if (!found || !scope.includes(found.area as AreaKey)) return null;
  return asRun(found);
}
