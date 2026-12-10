/** Campus Care: one report, one accountable case, and an append-only history. */
import { randomUUID } from 'node:crypto';
import {
  CAMPUS_CARE_CATEGORIES, CAMPUS_CARE_LIMITS, CAMPUS_CARE_PILOT_TARGET_HOURS,
  type CampusCareAction, type CampusCareCase, type CampusCareCategory, type CampusCareEvent, type CampusCareStatus,
} from '@chivago/core';
import { row, rows, transact, type DB } from './db.ts';
import type { HostSession } from './host-auth.ts';
import { enqueue } from './notification-service.ts';

export type CampusCareErrorCode =
  | 'CAMPUS_CARE_INVALID_CASE'
  | 'CAMPUS_CARE_RATE_LIMIT'
  | 'CAMPUS_CARE_NOT_FOUND'
  | 'CAMPUS_CARE_NOT_OPEN'
  | 'CAMPUS_CARE_ASSIGNEE_REQUIRED'
  | 'CAMPUS_CARE_NOTE_REQUIRED';

export class CampusCareError extends Error {
  readonly code: CampusCareErrorCode;
  readonly status: 400 | 404 | 409 | 429;
  constructor(code: CampusCareErrorCode, message: string) {
    super(message);
    this.name = 'CampusCareError';
    this.code = code;
    this.status = code === 'CAMPUS_CARE_NOT_FOUND'
      ? 404
      : code === 'CAMPUS_CARE_NOT_OPEN'
        ? 409
        : code === 'CAMPUS_CARE_RATE_LIMIT'
          ? 429
          : 400;
  }
}

interface CaseRow {
  id: string; number: string; user_id: string; area: 'rmutt'; category: CampusCareCategory;
  title: string; description: string; location: string; status: CampusCareStatus;
  assignee: string | null; target_at: string | null; submitted_at: string; updated_at: string; photo_count: number;
}

interface EventRow { at: string; action: CampusCareAction; actor: string; note: string }

const clean = (value: unknown, max: number): string => {
  if (typeof value !== 'string') return '';
  return Array.from(value.replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').trim()).slice(0, max).join('');
};

const eventsFor = (db: DB, caseId: string): CampusCareEvent[] => rows<EventRow>(db.prepare(`
  SELECT at, action, actor, note FROM (
    SELECT at, action, actor, note, id FROM campus_care_events WHERE case_id = ?
    UNION ALL
    SELECT at, 'started' AS action, actor, note, id FROM campus_care_progress_events WHERE case_id = ?
  ) ORDER BY at,
    CASE action
      WHEN 'submitted' THEN 0
      WHEN 'assigned' THEN 1
      WHEN 'started' THEN 2
      WHEN 'closed' THEN 3
      WHEN 'dismissed' THEN 3
      ELSE 4
    END,
    id
`).all(caseId, caseId));

const view = (db: DB, found: CaseRow): CampusCareCase => ({
  id: found.id,
  number: found.number,
  area: found.area,
  category: found.category,
  title: found.title,
  description: found.description,
  location: found.location,
  status: found.status,
  assignee: found.assignee,
  targetAt: found.target_at,
  photoUrl: found.photo_count > 0 ? `/campus/care/${found.id}/photo` : null,
  submittedAt: found.submitted_at,
  updatedAt: found.updated_at,
  events: eventsFor(db, found.id),
});

const CASE_COLUMNS = `id, number, user_id, area, category, title, description, location, status, assignee,
  target_at, submitted_at, updated_at,
  (SELECT COUNT(*) FROM campus_care_photos photo WHERE photo.case_id = campus_care_cases.id) AS photo_count`;

/** A person's own cases. Identity never leaves this query. */
export const campusCareCasesForUser = (db: DB, userId: string): CampusCareCase[] => rows<CaseRow>(db.prepare(
  `SELECT ${CASE_COLUMNS} FROM campus_care_cases WHERE user_id = ? ORDER BY submitted_at DESC`,
).all(userId)).map((found) => view(db, found));

export const campusCareCaseForUser = (db: DB, userId: string, caseId: string): CampusCareCase | null => {
  const found = row<CaseRow>(db.prepare(
    `SELECT ${CASE_COLUMNS} FROM campus_care_cases WHERE id = ? AND user_id = ?`,
  ).get(caseId, userId));
  return found ? view(db, found) : null;
};

const dayPrefix = (now: Date): string => {
  const bangkok = new Date(now.getTime() + 7 * 60 * 60_000).toISOString().slice(0, 10).replaceAll('-', '');
  return `RMUTT-CARE-${bangkok}-`;
};

export function createCampusCareCase(
  db: DB,
  userId: string,
  raw: unknown,
  now = new Date(),
  photo?: { bytes: Buffer; mime: 'image/jpeg' | 'image/png' | 'image/webp' },
): CampusCareCase {
  const body = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const category = CAMPUS_CARE_CATEGORIES.find((value) => value === body.category);
  const targetHours = category ? CAMPUS_CARE_PILOT_TARGET_HOURS[category] : null;
  const title = clean(body.title, CAMPUS_CARE_LIMITS.title);
  const description = clean(body.description, CAMPUS_CARE_LIMITS.description);
  const location = clean(body.location, CAMPUS_CARE_LIMITS.location);
  if (!category || targetHours === null || title.length < 3 || description.length < 10 || location.length < 2 || body.area !== 'rmutt') {
    throw new CampusCareError('CAMPUS_CARE_INVALID_CASE', 'Choose a category and describe the issue and its campus location.');
  }

  const since = new Date(now.getTime() - 24 * 60 * 60_000).toISOString();
  const count = row<{ n: number }>(db.prepare(
    'SELECT COUNT(*) AS n FROM campus_care_cases WHERE user_id = ? AND submitted_at > ?',
  ).get(userId, since))?.n ?? 0;
  if (count >= CAMPUS_CARE_LIMITS.perDay) throw new CampusCareError('CAMPUS_CARE_RATE_LIMIT', 'Too many Campus Care reports in 24 hours.');

  const id = randomUUID();
  const at = now.toISOString();
  const targetAt = new Date(now.getTime() + targetHours * 60 * 60_000).toISOString();
  transact(db, () => {
    const prefix = dayPrefix(now);
    const sequence = (row<{ n: number | null }>(db.prepare(
      'SELECT MAX(CAST(substr(number, ?) AS INTEGER)) AS n FROM campus_care_cases WHERE number LIKE ?',
    ).get(prefix.length + 1, `${prefix}%`))?.n ?? 0) + 1;
    const number = `${prefix}${String(sequence).padStart(4, '0')}`;
    db.prepare(
      `INSERT INTO campus_care_cases
       (id, number, user_id, area, category, title, description, location, status, assignee, target_at, submitted_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,'open',NULL,?,?,?)`,
    ).run(id, number, userId, 'rmutt', category, title, description, location, targetAt, at, at);
    db.prepare(
      `INSERT INTO campus_care_events (id, case_id, at, action, actor, note)
       VALUES (?,?,?,?,?,?)`,
    ).run(randomUUID(), id, at, 'submitted', 'reporter', '');
    if (photo) db.prepare(
      `INSERT INTO campus_care_photos (case_id, mime_type, bytes, byte_size, created_at)
       VALUES (?,?,?,?,?)`,
    ).run(id, photo.mime, photo.bytes, photo.bytes.byteLength, at);
  });
  return campusCareCaseForUser(db, userId, id)!;
}

export type CampusCareDeskScope = readonly 'rmutt'[];

export function campusCareDeskScope(db: DB, session: HostSession): CampusCareDeskScope {
  if (session.role === 'moderator' || session.role === 'admin') return ['rmutt'];
  const campus = row<{ campus: string | null }>(db.prepare('SELECT campus FROM hosts WHERE id = ?').get(session.hostId))?.campus;
  return campus === 'rmutt' ? ['rmutt'] : [];
}

const inScope = (db: DB, scope: CampusCareDeskScope, caseId: string): CaseRow | null => {
  if (scope.length === 0) return null;
  return row<CaseRow>(db.prepare(
    `SELECT ${CASE_COLUMNS} FROM campus_care_cases WHERE id = ? AND area = 'rmutt'`,
  ).get(caseId)) ?? null;
};

export const campusCarePhotoForDesk = (db: DB, scope: CampusCareDeskScope, caseId: string): CampusCarePhoto | null => {
  if (scope.length === 0) return null;
  return row<CampusCarePhoto>(db.prepare(
    `SELECT photo.bytes, photo.mime_type AS mime
     FROM campus_care_photos photo
     JOIN campus_care_cases item ON item.id = photo.case_id
     WHERE photo.case_id = ? AND item.area = 'rmutt'`,
  ).get(caseId)) ?? null;
};

export interface CampusCarePhoto { bytes: Buffer; mime: string }

export const campusCarePhotoForUser = (db: DB, userId: string, caseId: string): CampusCarePhoto | null =>
  row<CampusCarePhoto>(db.prepare(
    `SELECT photo.bytes, photo.mime_type AS mime
     FROM campus_care_photos photo
     JOIN campus_care_cases item ON item.id = photo.case_id
     WHERE photo.case_id = ? AND item.user_id = ?`,
  ).get(caseId, userId)) ?? null;

export const campusCareDeskCases = (db: DB, scope: CampusCareDeskScope): CampusCareCase[] => {
  if (scope.length === 0) return [];
  return rows<CaseRow>(db.prepare(
    `SELECT ${CASE_COLUMNS} FROM campus_care_cases WHERE area = 'rmutt'
     ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'assigned' THEN 1 ELSE 2 END, updated_at DESC`,
  ).all()).map((found) => view(db, found));
};

export const campusCareCaseForDesk = (db: DB, scope: CampusCareDeskScope, caseId: string): CampusCareCase | null => {
  const found = inScope(db, scope, caseId);
  return found ? view(db, found) : null;
};

function decide(
  db: DB, scope: CampusCareDeskScope, caseId: string, action: 'assigned' | 'closed' | 'dismissed',
  actor: string, assigneeRaw: unknown, noteRaw: unknown, now: Date,
): CampusCareCase {
  const actorClean = clean(actor, 100) || 'console';
  const assignee = clean(assigneeRaw, CAMPUS_CARE_LIMITS.assignee);
  const note = clean(noteRaw, CAMPUS_CARE_LIMITS.note);
  if (action === 'assigned' && assignee.length < 2) throw new CampusCareError('CAMPUS_CARE_ASSIGNEE_REQUIRED', 'Name the team or person responsible.');
  if (action !== 'assigned' && note.length < 3) throw new CampusCareError('CAMPUS_CARE_NOTE_REQUIRED', 'Give the reporter a closing reason.');

  transact(db, () => {
    const current = inScope(db, scope, caseId);
    if (!current) throw new CampusCareError('CAMPUS_CARE_NOT_FOUND', 'No such case on this desk.');
    const started = row<{ id: string }>(db.prepare(
      'SELECT id FROM campus_care_progress_events WHERE case_id = ? LIMIT 1',
    ).get(caseId));
    const allowed = action === 'assigned'
      ? current.status === 'open'
      : action === 'closed'
        ? current.status === 'assigned' && Boolean(started)
        : current.status === 'open' || current.status === 'assigned';
    if (!allowed) throw new CampusCareError('CAMPUS_CARE_NOT_OPEN', `This case is ${current.status}.`);
    const at = now.toISOString();
    const nextAssignee = action === 'assigned' ? assignee : current.assignee;
    db.prepare('UPDATE campus_care_cases SET status = ?, assignee = ?, updated_at = ? WHERE id = ?')
      .run(action, nextAssignee, at, caseId);
    db.prepare('INSERT INTO campus_care_events (id, case_id, at, action, actor, note) VALUES (?,?,?,?,?,?)')
      .run(randomUUID(), caseId, at, action, actorClean, action === 'assigned' ? assignee : note);
    enqueue(db, {
      userId: current.user_id,
      kind: action === 'assigned' ? 'campus_care_assigned' : action === 'closed' ? 'campus_care_closed' : 'campus_care_dismissed',
      params: action === 'assigned'
        ? { number: current.number, assignee }
        : { number: current.number, outcome: note },
      data: { screen: 'campusCare', caseId },
      dedupeKey: `campus-care:${caseId}:${action}`,
      now,
    });
  });
  return campusCareCaseForDesk(db, scope, caseId)!;
}

export function startCampusCareCase(
  db: DB, scope: CampusCareDeskScope, id: string, actor: string, noteRaw: unknown, now = new Date(),
): CampusCareCase {
  const actorClean = clean(actor, 100) || 'console';
  const note = clean(noteRaw, CAMPUS_CARE_LIMITS.note);
  transact(db, () => {
    const current = inScope(db, scope, id);
    if (!current) throw new CampusCareError('CAMPUS_CARE_NOT_FOUND', 'No such case on this desk.');
    const alreadyStarted = row<{ id: string }>(db.prepare(
      'SELECT id FROM campus_care_progress_events WHERE case_id = ? LIMIT 1',
    ).get(id));
    if (current.status !== 'assigned' || alreadyStarted) {
      throw new CampusCareError('CAMPUS_CARE_NOT_OPEN', 'This case cannot start work from its current stage.');
    }
    const at = now.toISOString();
    db.prepare('INSERT INTO campus_care_progress_events (id, case_id, at, actor, note) VALUES (?,?,?,?,?)')
      .run(randomUUID(), id, at, actorClean, note);
    db.prepare('UPDATE campus_care_cases SET updated_at = ? WHERE id = ?').run(at, id);
    enqueue(db, {
      userId: current.user_id,
      kind: 'campus_care_started',
      params: { number: current.number, assignee: current.assignee ?? '' },
      data: { screen: 'campusCare', caseId: id },
      dedupeKey: `campus-care:${id}:started`,
      now,
    });
  });
  return campusCareCaseForDesk(db, scope, id)!;
}

export const assignCampusCareCase = (db: DB, scope: CampusCareDeskScope, id: string, actor: string, assignee: unknown, now = new Date()) =>
  decide(db, scope, id, 'assigned', actor, assignee, '', now);

export const closeCampusCareCase = (db: DB, scope: CampusCareDeskScope, id: string, actor: string, note: unknown, now = new Date()) =>
  decide(db, scope, id, 'closed', actor, '', note, now);

export const dismissCampusCareCase = (db: DB, scope: CampusCareDeskScope, id: string, actor: string, note: unknown, now = new Date()) =>
  decide(db, scope, id, 'dismissed', actor, '', note, now);
