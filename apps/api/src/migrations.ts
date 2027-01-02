/**
 * Schema migrations.
 *
 * Idempotent column adds, run at startup. SQLite has no `ADD COLUMN IF NOT
 * EXISTS`, so each is guarded by a PRAGMA check.
 *
 * Kept separate from the CREATE TABLE statements in db.ts because those only
 * fire on a fresh database: an operator upgrading a running pilot needs their
 * existing rows to gain the new columns, not to be told to start over.
 */

import type { DB } from './db.ts';
import { NAME, OLD_NAME } from './product-name.ts';

interface ColumnInfo {
  name: string;
}

function hasColumn(db: DB, table: string, column: string): boolean {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as ColumnInfo[];
  return cols.some((c) => c.name === column);
}

/**
 * Whether the table is there at all.
 *
 * Most of this file alters tables `db.ts` has created since the first commit,
 * so the question never came up. `offers` and `vouchers` are created by SCHEMA
 * too, but `migrate()` is also called on its own - the legacy fixture in
 * `migrations.test.ts` builds a partial database by hand - and an ALTER
 * against a table that is not there throws rather than being skipped.
 */
function hasTable(db: DB, table: string): boolean {
  const found = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .all(table) as unknown as { name: string }[];
  return found.length > 0;
}

function addColumn(db: DB, table: string, column: string, definition: string): boolean {
  if (hasColumn(db, table, column)) return false;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  return true;
}

/**
 * Apply every pending migration. Safe to call on every boot.
 * Returns the list of changes actually made, for the startup log.
 */
export function migrate(db: DB): string[] {
  const applied: string[] = [];

  // -- Host credentials -----------------------------------------------------
  // The console replaced a single CHIVAGO_HOST_SECRET shared by every host.
  // That secret let Samui Municipality approve Ocean Lab's submissions, which
  // is not a permissions nicety - the host is the party vouching for the work,
  // so cross-host approval breaks the entire trust model.
  if (addColumn(db, 'hosts', 'api_key_hash', 'TEXT')) applied.push('hosts.api_key_hash');
  if (addColumn(db, 'hosts', 'contact_email', 'TEXT')) applied.push('hosts.contact_email');
  if (addColumn(db, 'hosts', 'created_at', 'TEXT')) applied.push('hosts.created_at');

  // -- Review audit trail ---------------------------------------------------
  // Who decided, and what they were looking at when they did. A points award
  // that nobody can attribute is a points award nobody can defend.
  if (addColumn(db, 'proofs', 'reviewed_by', 'TEXT')) applied.push('proofs.reviewed_by');
  if (addColumn(db, 'proofs', 'review_note', 'TEXT')) applied.push('proofs.review_note');

  // -- Whole things, counted beside the weight -------------------------------
  // The buyers who price glass do it by the piece, not by the kilogram, and an
  // unbroken bottle fetches several times what the same glass fetches as
  // cullet. A proof that carries only `weight_kg` cannot separate the two.
  // This has to exist before the first weighing rather than after it: the bag
  // is weighed once and tipped, and nothing can reconstruct the count from the
  // kilograms afterwards.
  if (addColumn(db, 'proofs', 'whole_items', 'INTEGER CHECK (whole_items IS NULL OR whole_items >= 0)')) {
    applied.push('proofs.whole_items');
  }

  // -- Localisable rejection reason ----------------------------------------
  // The reason is stored as a KEY, not as the sentence the reviewer saw.
  // Thai municipal staff work in Thai; the volunteer may read only English.
  // Storing the reviewer's words would show the volunteer a language they may
  // not read, so the key is translated at render time for whoever is looking.
  // `review_note` stays free text - a human sentence cannot be keyed, and the
  // console warns the reviewer that it will not be translated.
  if (addColumn(db, 'proofs', 'reason_key', 'TEXT')) applied.push('proofs.reason_key');
  // Party members who were inside the fence when this proof was taken, as a
  // JSON list of user ids. One review pays all of them (docs/40).
  if (addColumn(db, 'proofs', 'party_present', 'TEXT')) applied.push('proofs.party_present');
  if (addColumn(db, 'quest_progress', 'rejection_reason_key', 'TEXT')) {
    applied.push('quest_progress.rejection_reason_key');
  }

  // -- Uploaded photo storage ----------------------------------------------
  // Proof photos arrive as phone-local file:// URIs, which no reviewer can
  // open. Uploaded copies live on disk and are referenced here.
  db.exec(`
    CREATE TABLE IF NOT EXISTS proof_files (
      id           TEXT PRIMARY KEY,
      proof_id     TEXT NOT NULL REFERENCES proofs(id) ON DELETE CASCADE,
      storage_path TEXT NOT NULL,
      mime_type    TEXT NOT NULL,
      byte_size    INTEGER NOT NULL,
      -- EXIF capture location, when the phone recorded one.
      lat          REAL,
      lng          REAL,
      taken_at     TEXT,
      uploaded_at  TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_proof_files_proof ON proof_files(proof_id);
  `);

  // -- Console sessions -----------------------------------------------------
  // A reviewer at a municipal desk should not paste an API key on every page
  // load. They exchange it once for a session cookie.
  db.exec(`
    CREATE TABLE IF NOT EXISTS host_sessions (
      token       TEXT PRIMARY KEY,
      host_id     TEXT NOT NULL REFERENCES hosts(id) ON DELETE CASCADE,
      created_at  TEXT NOT NULL,
      expires_at  TEXT NOT NULL,
      -- Free-text label so an audit entry can name a person, not just a host.
      reviewer    TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_host_sessions_expiry ON host_sessions(expires_at);
  `);

  // -- Push notifications ---------------------------------------------------
  db.exec(`
    -- One row per device. A user may have several (phone plus tablet), and a
    -- token can move between users on a shared device, so the token is the key.
    CREATE TABLE IF NOT EXISTS push_tokens (
      token        TEXT PRIMARY KEY,
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      -- The DEVICE's language, captured at registration. A push is read on a
      -- lock screen where there is no room for two languages, so unlike the
      -- app it commits to one - the one the phone is already set to.
      locale       TEXT NOT NULL DEFAULT 'en',
      platform     TEXT,
      created_at   TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      -- PDPA: a push token is personal data and consent is revocable. Set
      -- rather than deleted, so a re-grant does not look like a new device.
      disabled_at  TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_push_tokens_user ON push_tokens(user_id);

    -- The OUTBOX, and also the in-app inbox.
    --
    -- Two jobs on purpose. A notification written only to a push service is a
    -- notification that can be lost - permission denied, token expired, phone
    -- in airplane mode for a day. Recording it durably first means the news
    -- survives even when delivery does not, and the app can show an inbox.
    CREATE TABLE IF NOT EXISTS notifications (
      id           TEXT PRIMARY KEY,
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind         TEXT NOT NULL,
      -- Template parameters, rendered per reader at send time. Never a
      -- pre-rendered sentence - see NOTIFICATIONS in @chivago/core.
      params       TEXT NOT NULL DEFAULT '{}',
      -- Deep link target, e.g. { "screen": "quest", "questId": "q1" }.
      data         TEXT NOT NULL DEFAULT '{}',
      created_at   TEXT NOT NULL,
      sent_at      TEXT,
      read_at      TEXT,
      attempts     INTEGER NOT NULL DEFAULT 0,
      last_error   TEXT,
      -- Idempotency. A retried host callback must not notify twice.
      dedupe_key   TEXT NOT NULL UNIQUE
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user
      ON notifications(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_pending
      ON notifications(sent_at, attempts) WHERE sent_at IS NULL;
  `);

  // -- SOS dispatch ---------------------------------------------------------
  //
  // The prototype's dispatch panel states "Live location shared with 2
  // contacts" as a fixed string, and the first API kept that as a hard-coded
  // `contacts_notified = 2`. In a safety feature that is not a placeholder, it
  // is a false claim: it tells someone in trouble that help was reached when
  // nothing was sent. Everything below exists so the number is counted, not
  // asserted.
  db.exec(`
    CREATE TABLE IF NOT EXISTS emergency_contacts (
      id            TEXT PRIMARY KEY,
      user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name          TEXT NOT NULL,
      -- E.164. Stored so a future SMS provider can be dropped in; today it is
      -- shown to the user so THEY can call, which needs no provider at all.
      phone         TEXT,
      relationship  TEXT,
      -- When the contact is also a ChivarGo user, they can be pushed directly.
      -- For a domestic traveller this is the fastest channel we have.
      linked_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at    TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_contacts_user ON emergency_contacts(user_id);

    -- One row per delivery ATTEMPT, per channel. This is what makes the
    -- dispatch panel able to say what actually happened rather than what was
    -- intended.
    CREATE TABLE IF NOT EXISTS sos_dispatch (
      id           TEXT PRIMARY KEY,
      alert_id     TEXT NOT NULL REFERENCES sos_alerts(id) ON DELETE CASCADE,
      channel      TEXT NOT NULL,
      -- Who or what was targeted: a contact id, an operator, a phone number.
      target       TEXT NOT NULL,
      target_label TEXT NOT NULL,
      status       TEXT NOT NULL,
      detail       TEXT,
      attempted_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_dispatch_alert ON sos_dispatch(alert_id);
  `);

  // A public, unguessable, expiring link to the live location. This is the
  // channel that works with no provider account and no app install on the other
  // end: the person in trouble sends it through LINE, WhatsApp or SMS from
  // their own phone, and a family member abroad opens it in a browser.
  if (addColumn(db, 'sos_alerts', 'share_token', 'TEXT')) applied.push('sos_alerts.share_token');
  if (addColumn(db, 'sos_alerts', 'acknowledged_at', 'TEXT')) applied.push('sos_alerts.acknowledged_at');
  if (addColumn(db, 'sos_alerts', 'acknowledged_by', 'TEXT')) applied.push('sos_alerts.acknowledged_by');
  // The firing position is where it started. Someone in trouble may be moving.
  if (addColumn(db, 'sos_alerts', 'last_lat', 'REAL')) applied.push('sos_alerts.last_lat');
  if (addColumn(db, 'sos_alerts', 'last_lng', 'REAL')) applied.push('sos_alerts.last_lng');
  if (addColumn(db, 'sos_alerts', 'last_position_at', 'TEXT')) {
    applied.push('sos_alerts.last_position_at');
  }
  if (addColumn(db, 'sos_alerts', 'note', 'TEXT')) applied.push('sos_alerts.note');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_sos_share ON sos_alerts(share_token)');

  // -- SOS escalation -------------------------------------------------------
  //
  // One row per rung of the ladder per alert, with a UNIQUE constraint doing
  // the idempotency. The ticker runs every 30 seconds; without this, a rung
  // due at T+120s would re-fire on every tick for the rest of the emergency,
  // and the person in trouble would be buried in identical notifications at
  // the worst possible moment.
  db.exec(`
    CREATE TABLE IF NOT EXISTS sos_escalations (
      id         TEXT PRIMARY KEY,
      alert_id   TEXT NOT NULL REFERENCES sos_alerts(id) ON DELETE CASCADE,
      rung       TEXT NOT NULL,
      fired_at   TEXT NOT NULL,
      -- What the rung actually managed to do, for the incident record.
      outcome    TEXT NOT NULL DEFAULT '{}',
      UNIQUE (alert_id, rung)
    );
    CREATE INDEX IF NOT EXISTS idx_escalations_alert ON sos_escalations(alert_id);
  `);

  // -- Position trail -------------------------------------------------------
  //
  // A single "last known position" is not enough to find someone. If a phone
  // dies mid-emergency, the last point tells you where they stopped
  // transmitting; the TRAIL tells you which way they were heading and how fast,
  // which is what a searcher actually needs.
  db.exec(`
    CREATE TABLE IF NOT EXISTS sos_positions (
      id          TEXT PRIMARY KEY,
      alert_id    TEXT NOT NULL REFERENCES sos_alerts(id) ON DELETE CASCADE,
      lat         REAL NOT NULL,
      lng         REAL NOT NULL,
      -- Metres. A 2 km fix is worse than useless if shown as a pin.
      accuracy_m  REAL,
      -- foreground | background | queued. A queued point arrived late, after
      -- the device regained signal, and must not be read as current.
      source      TEXT NOT NULL DEFAULT 'foreground',
      -- When the DEVICE recorded it, which is not when the server received it.
      recorded_at TEXT NOT NULL,
      received_at TEXT NOT NULL,
      UNIQUE (alert_id, recorded_at)
    );
    CREATE INDEX IF NOT EXISTS idx_positions_alert
      ON sos_positions(alert_id, recorded_at DESC);
  `);

  // -- Two currencies and EXP ----------------------------------------------
  //
  // A pilot database already holds real balances and a real ledger, so this
  // has to carry them across rather than start clean.
  //
  // Every historical point was awarded by `awardQuestReward` after a host
  // approved a geofenced photo. That is precisely the Green definition, so
  // the backfill puts the old balance in green_points and defaults every old
  // ledger row to green. Nothing existing becomes Trip by accident, which
  // matters because Trip is the currency deliberately excluded from any
  // impact claim.
  const ledgerCurrency = addColumn(db, 'ledger', 'currency',
    "TEXT NOT NULL DEFAULT 'green'");
  if (ledgerCurrency) applied.push('ledger.currency');
  if (addColumn(db, 'ledger', 'exp', 'INTEGER NOT NULL DEFAULT 0')) {
    applied.push('ledger.exp');
    // Credits earned EXP; debits never did and never will. Backfilling from
    // the ledger rather than from the balance means a user who has already
    // spent keeps the level they worked for.
    db.exec('UPDATE ledger SET exp = amount WHERE amount > 0');
  }
  if (addColumn(db, 'quests', 'reward_currency', "TEXT NOT NULL DEFAULT 'green'")) {
    applied.push('quests.reward_currency');
  }
  if (addColumn(db, 'quests', 'reward_exp', 'INTEGER')) {
    applied.push('quests.reward_exp');
  }
  if (addColumn(db, 'offers', 'currency', "TEXT NOT NULL DEFAULT 'green'")) {
    applied.push('offers.currency');
  }

  // wallets needs a rebuild, not an ALTER: the old CHECK (balance >= 0) names
  // a column we are removing, and SQLite refuses to drop a column a
  // constraint mentions.
  if (hasColumn(db, 'wallets', 'balance')) {
    db.exec(`
      ALTER TABLE wallets RENAME TO wallets_legacy;
      CREATE TABLE wallets (
        user_id      TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        trip_points  INTEGER NOT NULL DEFAULT 0 CHECK (trip_points >= 0),
        green_points INTEGER NOT NULL DEFAULT 0 CHECK (green_points >= 0),
        exp          INTEGER NOT NULL DEFAULT 0 CHECK (exp >= 0)
      );
      INSERT INTO wallets (user_id, trip_points, green_points, exp)
        SELECT w.user_id, 0, w.balance,
               COALESCE((SELECT SUM(l.amount) FROM ledger l
                         WHERE l.user_id = w.user_id AND l.amount > 0), 0)
        FROM wallets_legacy w;
      DROP TABLE wallets_legacy;
    `);
    applied.push('wallets.split(trip,green,exp)');
  }

  // -- Traveller reviews ----------------------------------------------------
  //
  // UNIQUE (place_id, user_id): one review per person per place, editable.
  // Without it, one traveller with an opinion can bury a place under twenty
  // one-star rows, and the whole "verified" claim buys us nothing.
  //
  // `visited_at` is copied from the check-in that unlocked the review, so the
  // row carries its own evidence of presence even if the ledger is later
  // trimmed.
  //
  // `hidden_at` exists because a review system with no way to take something
  // down is a liability - defamation, a phone number, a named member of staff.
  // There is no moderation SCREEN yet; see docs/12-reviews.md.
  db.exec(`
    CREATE TABLE IF NOT EXISTS place_reviews (
      id          TEXT PRIMARY KEY,
      place_id    TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      body        TEXT,
      -- The language it was WRITTEN in. Labelled to the reader, never
      -- auto-translated.
      language    TEXT NOT NULL DEFAULT 'en',
      visited_at  TEXT NOT NULL,
      created_at  TEXT NOT NULL,
      updated_at  TEXT,
      hidden_at   TEXT,
      hidden_reason TEXT,
      UNIQUE (place_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_reviews_place
      ON place_reviews(place_id, created_at DESC);
  `);

  // -- Review moderation ----------------------------------------------------
  //
  // A ROLE, not a blanket permission. The proof queue is host-scoped because
  // the host is the party vouching for the work. Reviews are about PLACES,
  // which no host owns, so scoping cannot decide this - and letting any
  // console holder hide any review would hand a hotel partner the ability to
  // bury a bad review of the beach beside a competitor. That is a sharper
  // conflict than the SOS desk has, so it gets a separate role rather than a
  // widened one.
  if (addColumn(db, 'hosts', 'role', "TEXT NOT NULL DEFAULT 'host'")) {
    applied.push('hosts.role');
  }
  // Who took it down, and under which keyed reason. An operator note may be
  // added in `hidden_reason` for the record; it is NOT shown to the author,
  // because a sentence typed in Thai is no use to a German traveller.
  if (addColumn(db, 'place_reviews', 'hidden_by', 'TEXT')) {
    applied.push('place_reviews.hidden_by');
  }
  if (addColumn(db, 'place_reviews', 'hidden_reason_key', 'TEXT')) {
    applied.push('place_reviews.hidden_reason_key');
  }

  // -- Review reports -------------------------------------------------------
  //
  // A report is a SIGNAL, never an action. Nothing in this table hides
  // anything: no threshold, no auto-removal, no count that trips a switch.
  // The only thing that takes a review down is a moderator pressing a button
  // and recording a reason. That is what stops a coordinated pile-on from
  // being a censorship tool.
  //
  // UNIQUE (review_id, reporter_id): one voice per reader, so twenty reports
  // means twenty people, not one person twenty times.
  //
  // Reporting does NOT require having checked in. The person most likely to
  // spot a review naming their child is a local reading it, not a tourist who
  // happened to be on that beach.
  db.exec(`
    CREATE TABLE IF NOT EXISTS review_reports (
      id          TEXT PRIMARY KEY,
      review_id   TEXT NOT NULL REFERENCES place_reviews(id) ON DELETE CASCADE,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason_key  TEXT NOT NULL,
      note        TEXT,
      created_at  TEXT NOT NULL,
      -- Set when a moderator has acted or decided no action is needed. An
      -- unresolved report is the queue; a resolved one is the record.
      resolved_at TEXT,
      resolved_by TEXT,
      UNIQUE (review_id, reporter_id)
    );
    CREATE INDEX IF NOT EXISTS idx_reports_open
      ON review_reports(review_id) WHERE resolved_at IS NULL;
  `);

  // What the moderator decided, so the reporter can be told and so a
  // reporter's track record can be read. Derivable from the review's hidden
  // state at resolve time, but only at that instant - a later restore would
  // rewrite history, and "your report was upheld" must not become false
  // because somebody appealed a week later.
  if (addColumn(db, 'review_reports', 'outcome', 'TEXT')) {
    applied.push('review_reports.outcome');
  }

  // -- Moderation audit log -------------------------------------------------
  //
  // APPEND-ONLY, and not derivable from the review rows. `restoreReview`
  // clears hidden_at and hidden_by on purpose, so no scar follows an author
  // around after a decision was reversed - but that also erased the record
  // that a moderator ever acted. Both things are wanted: the review carries
  // no mark, and the operator record is complete. Only a separate log gives
  // you both.
  db.exec(`
    CREATE TABLE IF NOT EXISTS moderation_log (
      id         TEXT PRIMARY KEY,
      -- hide | restore | dismiss | appeal_declined
      action     TEXT NOT NULL,
      -- NOT a foreign key. The log must survive the review being deleted:
      -- an audit trail that a subject can erase by withdrawing is not one.
      review_id  TEXT NOT NULL,
      place_id   TEXT,
      moderator  TEXT NOT NULL,
      reason_key TEXT,
      note       TEXT,
      acted_at   TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_modlog_time ON moderation_log(acted_at DESC);
    CREATE INDEX IF NOT EXISTS idx_modlog_review ON moderation_log(review_id);
  `);

  // -- Appeals --------------------------------------------------------------
  //
  // The author of a taken-down review can say why they think it was wrong.
  // Without this the accountability runs one way: we tell them, they cannot
  // answer. `message` is free text and stays as typed - a person defending
  // their own words cannot be made to pick from a list.
  db.exec(`
    CREATE TABLE IF NOT EXISTS review_appeals (
      id          TEXT PRIMARY KEY,
      review_id   TEXT NOT NULL REFERENCES place_reviews(id) ON DELETE CASCADE,
      author_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message     TEXT NOT NULL,
      created_at  TEXT NOT NULL,
      -- upheld (review restored) | declined (decision stands)
      outcome     TEXT,
      resolved_at TEXT,
      resolved_by TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_appeals_open
      ON review_appeals(review_id) WHERE resolved_at IS NULL;
  `);

  // -- Per-user quiet hours -------------------------------------------------
  //
  // The island default is 22:00-07:00, which is right for most people and
  // wrong for a night-shift worker and for anyone who would rather be woken
  // than miss a quest result. NULL means "use the default", so the columns
  // stay empty for everybody who never touches the setting.
  if (addColumn(db, 'profiles', 'quiet_enabled', 'INTEGER NOT NULL DEFAULT 1')) {
    applied.push('profiles.quiet_enabled');
  }
  if (addColumn(db, 'profiles', 'quiet_from', 'INTEGER')) applied.push('profiles.quiet_from');
  if (addColumn(db, 'profiles', 'quiet_until', 'INTEGER')) {
    applied.push('profiles.quiet_until');
  }

  // -- Bulk take-down, with a second approver -------------------------------
  //
  // One moderator proposes, a DIFFERENT one approves, and only then does the
  // batch execute - without the per-moderator rate limit, which is the whole
  // point. The cap exists to contain one compromised account; two accounts
  // agreeing is a different risk, and a slower one.
  db.exec(`
    CREATE TABLE IF NOT EXISTS review_batches (
      id          TEXT PRIMARY KEY,
      -- One reason for the whole batch. That is what makes it a batch rather
      -- than a hundred separate judgements wearing one button.
      reason_key  TEXT NOT NULL,
      note        TEXT,
      -- JSON array of review ids, frozen at proposal time. Resolving them
      -- later would let the set drift between what was approved and what was
      -- executed, which is the one thing an approval must not allow.
      review_ids  TEXT NOT NULL,
      proposed_by TEXT NOT NULL,
      proposed_at TEXT NOT NULL,
      expires_at  TEXT NOT NULL,
      approved_by TEXT,
      approved_at TEXT,
      executed_at TEXT,
      -- pending | approved | cancelled | expired
      status      TEXT NOT NULL DEFAULT 'pending',
      -- How many actually came down. Counted, never assumed: a review the
      -- author withdrew between proposal and approval is simply not there.
      hidden_count INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_batches_pending
      ON review_batches(status) WHERE status = 'pending';
  `);

  /**
   * The terms a place photograph arrived under.
   *
   * `photo_url` shipped in the first schema; the credit did not, which made
   * every licence worth using unusable. Added as columns rather than a fresh
   * table so an existing database picks them up - CREATE TABLE IF NOT EXISTS
   * does nothing to a table that already exists, which is exactly how this
   * was noticed.
   */
  if (addColumn(db, 'places', 'photo_credit', 'TEXT')) applied.push('places.photo_credit');
  if (addColumn(db, 'places', 'photo_licence', 'TEXT')) applied.push('places.photo_licence');
  if (addColumn(db, 'places', 'photo_source', 'TEXT')) applied.push('places.photo_source');

  /**
   * Mood check-ins.
   *
   * One row per check-in rather than a current-mood column: the whole point
   * is the sequence. A single overwritten value could not tell yesterday's
   * bad afternoon from a week of them.
   *
   * The note is stored verbatim and never parsed. It exists so a person can
   * read back what they wrote, not so the app can interpret it.
   */
  db.exec(`
    CREATE TABLE IF NOT EXISTS mood_checkins (
      id       TEXT PRIMARY KEY,
      user_id  TEXT NOT NULL,
      mood     TEXT NOT NULL,
      note     TEXT,
      at       TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_mood_user_at ON mood_checkins(user_id, at DESC);
  `);
  applied.push('mood_checkins');

  /*
    Air, remembered.
    ----------------
    air_cache holds one row per grid cell: the latest reading, for the TTL.
    Nothing kept what the air WAS, so "was yesterday better" had no answer
    and the place screen could only ever say now. Every fresh fetch also
    appends here, keyed by the model's own observation time so a re-fetch of
    the same hour is not a second sample. Nothing is invented backwards: the
    history starts the day the server started recording, and says so.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS air_history (
      grid_key    TEXT NOT NULL,
      observed_at TEXT NOT NULL,
      aqi         REAL NOT NULL,
      pm25        REAL,
      fetched_at  TEXT NOT NULL,
      PRIMARY KEY (grid_key, observed_at)
    );
    CREATE INDEX IF NOT EXISTS idx_air_history_cell ON air_history(grid_key, observed_at DESC);
  `);
  applied.push('air_history');

  /*
    Give mood_checkins the foreign key it shipped without.
    ------------------------------------------------------
    A PDPA defect, found by auditing what `DELETE /profile` actually removes.
    Every other user-owned table cascades; this one had no `REFERENCES` at all,
    so deleting a traveller took their wallet, ledger, moods' NEIGHBOURS — and
    left the mood rows themselves behind, free-text notes included. Somebody
    exercising their right to erasure kept a record of how they felt.

    SQLite cannot add a constraint with ALTER TABLE, so the table is rebuilt.
    The copy is filtered on the user still existing, which is what deletes the
    rows already orphaned by deletions that happened before this ran — the
    migration is the erasure those requests were owed.
  */
  // Raw `.all()` rather than the `rows` helper: db.ts imports this file, so
  // importing back from it would close a cycle for one type assertion.
  const moodFks = db
    .prepare("SELECT `from` AS col FROM pragma_foreign_key_list('mood_checkins')")
    .all() as unknown as { col: string }[];
  const moodHasFk = moodFks.some((f) => f.col === 'user_id');

  if (!moodHasFk) {
    // Constraint enforcement is suspended for the swap, per SQLite's own
    // documented procedure for altering a table, and restored immediately.
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec(`
      BEGIN;
      CREATE TABLE mood_checkins_rebuilt (
        id       TEXT PRIMARY KEY,
        user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        mood     TEXT NOT NULL,
        note     TEXT,
        at       TEXT NOT NULL
      );
      INSERT INTO mood_checkins_rebuilt (id, user_id, mood, note, at)
        SELECT m.id, m.user_id, m.mood, m.note, m.at
        FROM mood_checkins m
        WHERE EXISTS (SELECT 1 FROM users u WHERE u.id = m.user_id);
      DROP TABLE mood_checkins;
      ALTER TABLE mood_checkins_rebuilt RENAME TO mood_checkins;
      CREATE INDEX IF NOT EXISTS idx_mood_user_at ON mood_checkins(user_id, at DESC);
      COMMIT;
    `);
    db.exec('PRAGMA foreign_keys = ON');
    applied.push('mood_checkins.user_id → users ON DELETE CASCADE');
  }

  // Which province a place is in, so the passport counts provinces from the
  // ledger rather than keeping a second record of where somebody went.
  if (addColumn(db, 'places', 'province', 'TEXT')) {
    applied.push('places.province');
  }

  // Which batch a take-down belonged to, so the audit page can show that it
  // was authorised by two people rather than taken alone.
  if (addColumn(db, 'moderation_log', 'batch_id', 'TEXT')) {
    applied.push('moderation_log.batch_id');
  }

  // -- Accounts -------------------------------------------------------------
  //
  // Until now a caller said who they were in a header and the server believed
  // it. That was defensible with one user and no way to be a second one; it
  // stops being defensible the moment two people exist, because reading
  // somebody else's wallet, moods and emergency contacts would take one
  // changed header.
  db.exec(`
    -- One row per DEVICE, not per person: a person may hold several, and the
    -- point of the whole table is that a device can prove which person it is.
    CREATE TABLE IF NOT EXISTS device_keys (
      -- SHA-256 of the token, hex. Not scrypt, and the difference is entropy
      -- rather than effort: scrypt exists to make guessing a human-chosen
      -- password expensive, and these tokens are 256 random bits, which no
      -- amount of hashing speed brings within reach. Hashing at all is so a
      -- leaked database backup does not contain usable keys.
      key_hash     TEXT PRIMARY KEY,
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      -- What the person would call this phone. Optional, and never required:
      -- under PDPA the least personal data is the safest amount.
      label        TEXT,
      created_at   TEXT NOT NULL,
      last_seen_at TEXT,
      -- Revoked rather than deleted, so "this phone was removed on the 3rd"
      -- stays answerable. A revoked row still refuses the key.
      revoked_at   TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_device_keys_user ON device_keys(user_id);

    -- A short-lived code that moves an account onto a second phone.
    --
    -- No password and no email anywhere in this design. The safest credential
    -- is the one that is never collected: a tourist gets their progress onto a
    -- new phone by reading eight characters off the old one.
    CREATE TABLE IF NOT EXISTS link_codes (
      code_hash  TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      -- Single use. Set on claim, and checked before the expiry is, so a
      -- replayed code reads as "already used" rather than "expired".
      claimed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_link_codes_user ON link_codes(user_id);
  `);
  applied.push('device_keys');
  applied.push('link_codes');

  // -- Parties --------------------------------------------------------------
  //
  // Who somebody is travelling with. There is no points table here and there
  // never will be: a party aggregates what its members separately earned, so
  // the only rows needed are who is in it.
  db.exec(`
    CREATE TABLE IF NOT EXISTS parties (
      id           TEXT PRIMARY KEY,
      name         TEXT NOT NULL,
      -- The join code, hashed like every other credential in this schema. It
      -- is long-lived rather than single-use, which is the trade for letting a
      -- group of ten join over a weekend without re-reading it each time.
      code_hash    TEXT NOT NULL UNIQUE,
      created_by   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at   TEXT NOT NULL,
      -- Disbanded rather than deleted, so a member's history of "who was I
      -- travelling with in September" survives the group breaking up.
      disbanded_at TEXT
    );

    CREATE TABLE IF NOT EXISTS party_members (
      party_id  TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
      user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joined_at TEXT NOT NULL,
      -- Left rather than removed, for the same reason. A row that vanishes
      -- takes the answer to "were they there when we did that" with it.
      left_at   TEXT,
      PRIMARY KEY (party_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_party_members_user ON party_members(user_id, left_at);
  `);
  applied.push('parties');
  applied.push('party_members');

  // Party live collaboration. Location is deliberately isolated from the
  // public member/invitation views: only authenticated members can query it.
  if (addColumn(db, 'parties', 'photo_mime', 'TEXT')) applied.push('parties.photo_mime');
  if (addColumn(db, 'parties', 'photo_bytes', 'BLOB')) applied.push('parties.photo_bytes');
  if (addColumn(db, 'party_members', 'sharing_enabled', 'INTEGER NOT NULL DEFAULT 0')) applied.push('party_members.sharing_enabled');
  if (addColumn(db, 'party_members', 'last_seen_at', 'TEXT')) applied.push('party_members.last_seen_at');
  if (addColumn(db, 'party_members', 'distance_travelled_m', 'REAL NOT NULL DEFAULT 0')) applied.push('party_members.distance_travelled_m');
  db.exec(`
    CREATE TABLE IF NOT EXISTS party_locations (
      party_id   TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      latitude   REAL NOT NULL CHECK(latitude BETWEEN -90 AND 90),
      longitude  REAL NOT NULL CHECK(longitude BETWEEN -180 AND 180),
      accuracy   REAL,
      heading    REAL,
      speed      REAL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (party_id, user_id),
      FOREIGN KEY (party_id, user_id) REFERENCES party_members(party_id, user_id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_party_locations_updated ON party_locations(party_id, updated_at);

    CREATE TABLE IF NOT EXISTS party_meeting_points (
      party_id   TEXT PRIMARY KEY REFERENCES parties(id) ON DELETE CASCADE,
      set_by     TEXT NOT NULL REFERENCES users(id),
      latitude   REAL NOT NULL CHECK(latitude BETWEEN -90 AND 90),
      longitude  REAL NOT NULL CHECK(longitude BETWEEN -180 AND 180),
      label      TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS party_messages (
      id         TEXT PRIMARY KEY,
      party_id   TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
      user_id    TEXT NOT NULL REFERENCES users(id),
      kind       TEXT NOT NULL CHECK(kind IN ('chat','ping')),
      body       TEXT NOT NULL,
      ping_kind  TEXT,
      place_id   TEXT REFERENCES places(id),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_party_messages_feed ON party_messages(party_id, created_at, id);

    CREATE TABLE IF NOT EXISTS party_itinerary (
      id         TEXT PRIMARY KEY,
      party_id   TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
      place_id   TEXT NOT NULL REFERENCES places(id),
      position   INTEGER NOT NULL CHECK(position >= 0),
      added_by   TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      UNIQUE(party_id, place_id)
    );
    CREATE INDEX IF NOT EXISTS idx_party_itinerary_order ON party_itinerary(party_id, position);

    CREATE TABLE IF NOT EXISTS party_trip_summaries (
      party_id             TEXT PRIMARY KEY REFERENCES parties(id) ON DELETE CASCADE,
      party_name           TEXT NOT NULL,
      started_at           TEXT NOT NULL,
      ended_at             TEXT NOT NULL,
      member_count         INTEGER NOT NULL,
      message_count        INTEGER NOT NULL,
      itinerary_json       TEXT NOT NULL,
      distance_travelled_m REAL NOT NULL DEFAULT 0
    );
  `);
  applied.push('party_live_collaboration');

  // Party Quest foundation. Legacy quest_progress remains untouched: a
  // Party Quest has its own lifecycle and an immutable start-time roster.
  db.exec(`
    CREATE TABLE IF NOT EXISTS party_quest_instances (
      id               TEXT PRIMARY KEY,
      party_id         TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
      quest_id         TEXT NOT NULL REFERENCES quests(id),
      quest_type       TEXT NOT NULL CHECK(quest_type IN ('exploration','eco','local','boss')),
      quest_mode       TEXT NOT NULL CHECK(quest_mode IN ('individual','collective','all_members','cooperative')),
      state            TEXT NOT NULL CHECK(state IN ('selected','in_progress','verifying','completed','rewarded','failed','expired','cancelled')),
      rules_version    TEXT NOT NULL,
      quest_snapshot   TEXT NOT NULL,
      selected_by      TEXT NOT NULL REFERENCES users(id),
      selected_at      TEXT NOT NULL,
      started_at       TEXT,
      roster_locked_at TEXT,
      cancelled_at     TEXT,
      completed_at     TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_party_quest_party_state
      ON party_quest_instances(party_id, state, selected_at DESC);
    CREATE INDEX IF NOT EXISTS idx_party_quest_quest
      ON party_quest_instances(quest_id, selected_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_party_quest_one_active
      ON party_quest_instances(party_id)
      WHERE state IN ('selected','in_progress','verifying');

    CREATE TABLE IF NOT EXISTS party_quest_participants (
      party_quest_id          TEXT NOT NULL REFERENCES party_quest_instances(id) ON DELETE CASCADE,
      user_id                 TEXT NOT NULL REFERENCES users(id),
      display_name_snapshot   TEXT NOT NULL,
      owner_at_start          INTEGER NOT NULL DEFAULT 0 CHECK(owner_at_start IN (0,1)),
      membership_status      TEXT NOT NULL DEFAULT 'active' CHECK(membership_status IN ('active','left')),
      rostered_at             TEXT NOT NULL,
      left_party_at           TEXT,
      rejoined_at             TEXT,
      completed_at            TEXT,
      PRIMARY KEY (party_quest_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_party_quest_participant_user
      ON party_quest_participants(user_id, party_quest_id);
    CREATE INDEX IF NOT EXISTS idx_party_quest_participant_status
      ON party_quest_participants(party_quest_id, membership_status);
  `);
  applied.push('party_quest_foundation');
  if (addColumn(db, 'party_quest_instances', 'deadline_at', 'TEXT')) applied.push('party_quest_instances.deadline_at');
  if (addColumn(db, 'party_quest_instances', 'rewarded_at', 'TEXT')) applied.push('party_quest_instances.rewarded_at');
  if (addColumn(db, 'party_quest_instances', 'reward_policy_json', "TEXT NOT NULL DEFAULT '{}'")) applied.push('party_quest_instances.reward_policy_json');
  db.exec(`
    CREATE TABLE IF NOT EXISTS party_quest_assignments (
      party_quest_id TEXT NOT NULL REFERENCES party_quest_instances(id) ON DELETE CASCADE,
      user_id        TEXT NOT NULL REFERENCES users(id),
      assignment     TEXT NOT NULL,
      assigned_by    TEXT NOT NULL REFERENCES users(id),
      assigned_at    TEXT NOT NULL,
      PRIMARY KEY(party_quest_id,user_id),
      FOREIGN KEY(party_quest_id,user_id) REFERENCES party_quest_participants(party_quest_id,user_id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_party_quest_assignments_instance ON party_quest_assignments(party_quest_id);
  `);
  applied.push('party_quest_cooperation');

  /*
    Adventure narrative content.

    These tables deliberately point at the existing Places and Quest engines.
    A node is content and ordering; it is not another location record and it
    is not another Quest progress table. Verified check-ins continue to live
    in the ledger, while non-check-in unlock methods can write one auditable,
    idempotent row to adventure_unlocks.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS adventure_arcs (
      id             TEXT PRIMARY KEY,
      area_key       TEXT NOT NULL,
      status         TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
      title_en       TEXT NOT NULL,
      title_th       TEXT NOT NULL,
      title_zh       TEXT NOT NULL,
      summary_en     TEXT NOT NULL,
      summary_th     TEXT NOT NULL,
      summary_zh     TEXT NOT NULL,
      cover_place_id TEXT REFERENCES places(id),
      created_at     TEXT NOT NULL,
      published_at   TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_adventure_arcs_area_status
      ON adventure_arcs(area_key, status, published_at DESC);

    CREATE TABLE IF NOT EXISTS adventure_chapters (
      id          TEXT PRIMARY KEY,
      arc_id      TEXT NOT NULL REFERENCES adventure_arcs(id) ON DELETE CASCADE,
      position    INTEGER NOT NULL CHECK(position >= 0),
      title_en    TEXT NOT NULL,
      title_th    TEXT NOT NULL,
      title_zh    TEXT NOT NULL,
      summary_en  TEXT NOT NULL,
      summary_th  TEXT NOT NULL,
      summary_zh  TEXT NOT NULL,
      created_at  TEXT NOT NULL,
      UNIQUE(arc_id, position)
    );
    CREATE INDEX IF NOT EXISTS idx_adventure_chapters_arc
      ON adventure_chapters(arc_id, position);

    CREATE TABLE IF NOT EXISTS adventure_nodes (
      id                TEXT PRIMARY KEY,
      chapter_id        TEXT NOT NULL REFERENCES adventure_chapters(id) ON DELETE CASCADE,
      position          INTEGER NOT NULL CHECK(position >= 0),
      place_id           TEXT NOT NULL REFERENCES places(id),
      title_en           TEXT NOT NULL,
      title_th           TEXT NOT NULL,
      title_zh           TEXT NOT NULL,
      story_en           TEXT NOT NULL,
      story_th           TEXT NOT NULL,
      story_zh           TEXT NOT NULL,
      instruction_en     TEXT NOT NULL,
      instruction_th     TEXT NOT NULL,
      instruction_zh     TEXT NOT NULL,
      verification_kind  TEXT NOT NULL CHECK(verification_kind IN ('checkin','quest','qr','host')),
      quest_id            TEXT REFERENCES quests(id),
      optional            INTEGER NOT NULL DEFAULT 0 CHECK(optional IN (0,1)),
      created_at          TEXT NOT NULL,
      UNIQUE(chapter_id, position)
    );
    CREATE INDEX IF NOT EXISTS idx_adventure_nodes_chapter
      ON adventure_nodes(chapter_id, position);
    CREATE INDEX IF NOT EXISTS idx_adventure_nodes_place
      ON adventure_nodes(place_id);

    CREATE TABLE IF NOT EXISTS adventure_unlocks (
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      node_id      TEXT NOT NULL REFERENCES adventure_nodes(id) ON DELETE CASCADE,
      source_kind  TEXT NOT NULL,
      source_ref   TEXT NOT NULL,
      unlocked_at TEXT NOT NULL,
      PRIMARY KEY(user_id, node_id),
      UNIQUE(user_id, source_kind, source_ref)
    );
    CREATE INDEX IF NOT EXISTS idx_adventure_unlocks_user_at
      ON adventure_unlocks(user_id, unlocked_at DESC);
  `);
  applied.push('adventure_narrative_foundation');
  if (addColumn(db, 'adventure_unlocks', 'invalidated_at', 'TEXT')) {
    applied.push('adventure_unlocks.invalidated_at');
  }
  if (addColumn(db, 'adventure_arcs', 'content_version', 'INTEGER NOT NULL DEFAULT 1')) applied.push('adventure_arcs.content_version');
  if (addColumn(db, 'adventure_arcs', 'updated_at', 'TEXT')) applied.push('adventure_arcs.updated_at');
  db.exec(`
    UPDATE adventure_arcs SET updated_at=COALESCE(updated_at,created_at);
    CREATE TABLE IF NOT EXISTS adventure_content_versions (
      id              TEXT PRIMARY KEY,
      arc_id          TEXT NOT NULL REFERENCES adventure_arcs(id) ON DELETE CASCADE,
      content_version INTEGER NOT NULL,
      status          TEXT NOT NULL CHECK(status IN ('draft','published','archived')),
      snapshot_json   TEXT NOT NULL,
      changed_by      TEXT NOT NULL REFERENCES hosts(id),
      change_reason   TEXT NOT NULL,
      created_at      TEXT NOT NULL,
      UNIQUE(arc_id,content_version)
    );
    CREATE INDEX IF NOT EXISTS idx_adventure_versions_arc ON adventure_content_versions(arc_id,content_version DESC);
  `);
  applied.push('adventure_content_versioning');

  db.exec(`
    CREATE TABLE IF NOT EXISTS seasonal_events (
      id TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','scheduled','active','ended','archived')),
      theme TEXT NOT NULL,
      name_en TEXT NOT NULL, name_th TEXT NOT NULL, name_zh TEXT NOT NULL,
      description_en TEXT NOT NULL, description_th TEXT NOT NULL, description_zh TEXT NOT NULL,
      starts_at TEXT NOT NULL, ends_at TEXT NOT NULL,
      created_by TEXT NOT NULL REFERENCES hosts(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      CHECK(ends_at > starts_at)
    );
    CREATE INDEX IF NOT EXISTS idx_seasons_status_dates ON seasonal_events(status,starts_at,ends_at);
    CREATE TABLE IF NOT EXISTS seasonal_quest_bindings (
      season_id TEXT NOT NULL REFERENCES seasonal_events(id) ON DELETE CASCADE,
      quest_id TEXT NOT NULL REFERENCES quests(id),
      memory_coin_reward INTEGER NOT NULL DEFAULT 0 CHECK(memory_coin_reward BETWEEN 0 AND 100000),
      PRIMARY KEY(season_id,quest_id)
    );
    CREATE TABLE IF NOT EXISTS seasonal_items (
      id TEXT PRIMARY KEY,
      season_id TEXT NOT NULL REFERENCES seasonal_events(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK(kind IN ('stamp','pet_costume','mascot_costume','memory','achievement','limited_item')),
      name_en TEXT NOT NULL, name_th TEXT NOT NULL, name_zh TEXT NOT NULL,
      description_en TEXT NOT NULL, description_th TEXT NOT NULL, description_zh TEXT NOT NULL,
      coin_cost INTEGER NOT NULL DEFAULT 0 CHECK(coin_cost BETWEEN 0 AND 100000),
      required_progress INTEGER NOT NULL DEFAULT 1 CHECK(required_progress >= 1),
      catch_up_allowed INTEGER NOT NULL DEFAULT 0 CHECK(catch_up_allowed IN (0,1)),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_season_items_season ON seasonal_items(season_id,coin_cost,id);
    CREATE TABLE IF NOT EXISTS seasonal_progress_events (
      season_id TEXT NOT NULL REFERENCES seasonal_events(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      travel_event_id TEXT NOT NULL REFERENCES travel_events(id) ON DELETE CASCADE,
      quest_id TEXT REFERENCES quests(id),
      memory_coins INTEGER NOT NULL CHECK(memory_coins >= 0),
      earned_at TEXT NOT NULL,
      invalidated_at TEXT,
      PRIMARY KEY(season_id,user_id,travel_event_id)
    );
    CREATE INDEX IF NOT EXISTS idx_season_progress_user ON seasonal_progress_events(user_id,season_id,earned_at DESC);
    CREATE TABLE IF NOT EXISTS seasonal_item_ownership (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_id TEXT NOT NULL REFERENCES seasonal_items(id),
      source_kind TEXT NOT NULL CHECK(source_kind IN ('season_reward','catch_up_exchange')),
      source_ref TEXT NOT NULL,
      earned_at TEXT NOT NULL,
      PRIMARY KEY(user_id,item_id), UNIQUE(user_id,source_kind,source_ref)
    );
    CREATE TABLE IF NOT EXISTS seasonal_exchanges (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_id TEXT NOT NULL REFERENCES seasonal_items(id),
      coin_cost INTEGER NOT NULL CHECK(coin_cost >= 0),
      client_request_id TEXT NOT NULL,
      exchanged_at TEXT NOT NULL,
      UNIQUE(user_id,client_request_id), UNIQUE(user_id,item_id)
    );
    CREATE INDEX IF NOT EXISTS idx_season_exchange_user ON seasonal_exchanges(user_id,exchanged_at DESC);
  `);
  applied.push('seasonal_adventure_collection');

  /*
    Verified travel event spine.

    This does not replace ledger, quest_progress, Places or companions. It
    records the consequence of a verified action and points back to the
    existing idempotency key. Pet memories and journal entries cannot exist
    without such an event, so neither can be minted from client prose.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS travel_events (
      id           TEXT PRIMARY KEY,
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type         TEXT NOT NULL CHECK(type IN (
        'LOCATION_VISITED','CHECK_IN_VERIFIED','QUEST_STARTED','QUEST_COMPLETED',
        'CLUE_DISCOVERED','STORY_UNLOCKED','PARTY_QUEST_COMPLETED',
        'SHOP_ACTIVITY_VERIFIED','STAMP_EARNED','PET_MEMORY_CREATED',
        'SEASON_MILESTONE_REACHED'
      )),
      source_kind  TEXT NOT NULL,
      source_ref   TEXT NOT NULL,
      place_id     TEXT REFERENCES places(id),
      quest_id     TEXT REFERENCES quests(id),
      party_id     TEXT REFERENCES parties(id) ON DELETE SET NULL,
      occurred_at  TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      created_at   TEXT NOT NULL,
      invalidated_at TEXT,
      UNIQUE(user_id, type, source_kind, source_ref)
    );
    CREATE INDEX IF NOT EXISTS idx_travel_events_user_at
      ON travel_events(user_id, occurred_at DESC);
    CREATE INDEX IF NOT EXISTS idx_travel_events_place_at
      ON travel_events(place_id, occurred_at DESC);
    CREATE INDEX IF NOT EXISTS idx_travel_events_quest_at
      ON travel_events(quest_id, occurred_at DESC);

    CREATE TABLE IF NOT EXISTS pet_memories (
      id              TEXT PRIMARY KEY,
      user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      travel_event_id TEXT NOT NULL REFERENCES travel_events(id) ON DELETE CASCADE,
      companion_key   TEXT NOT NULL,
      memory_type     TEXT NOT NULL CHECK(memory_type IN ('verified_visit','story_unlock','verified_quest')),
      place_id        TEXT REFERENCES places(id),
      occurred_at     TEXT NOT NULL,
      created_at      TEXT NOT NULL,
      UNIQUE(user_id, travel_event_id, companion_key, memory_type)
    );
    CREATE INDEX IF NOT EXISTS idx_pet_memories_user_at
      ON pet_memories(user_id, occurred_at DESC);

    CREATE TABLE IF NOT EXISTS travel_journal_entries (
      id              TEXT PRIMARY KEY,
      user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      travel_event_id TEXT NOT NULL REFERENCES travel_events(id) ON DELETE CASCADE,
      place_id        TEXT REFERENCES places(id),
      kind            TEXT NOT NULL CHECK(kind IN ('verified_visit','story_unlock','verified_quest')),
      note            TEXT,
      visibility      TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('private','shared')),
      created_at      TEXT NOT NULL,
      updated_at      TEXT NOT NULL,
      UNIQUE(user_id, travel_event_id, kind)
    );
    CREATE INDEX IF NOT EXISTS idx_travel_journal_user_at
      ON travel_journal_entries(user_id, created_at DESC);
  `);
  applied.push('verified_travel_event_spine');
  if (addColumn(db, 'travel_events', 'invalidated_at', 'TEXT')) {
    applied.push('travel_events.invalidated_at');
  }

  /*
    Real-world Adventure activity verification.

    Policies attach to existing narrative nodes, QR codes attach to their
    existing Place/Host, and evidence files reuse the same blob-store key
    contract as Quest proof. Nothing here is a second Quest or wallet.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS adventure_verification_policies (
      node_id              TEXT PRIMARY KEY REFERENCES adventure_nodes(id) ON DELETE CASCADE,
      host_id              TEXT REFERENCES hosts(id),
      requires_gps         INTEGER NOT NULL DEFAULT 1 CHECK(requires_gps IN (0,1)),
      requires_qr          INTEGER NOT NULL DEFAULT 0 CHECK(requires_qr IN (0,1)),
      requires_evidence    INTEGER NOT NULL DEFAULT 0 CHECK(requires_evidence IN (0,1)),
      requires_host        INTEGER NOT NULL DEFAULT 0 CHECK(requires_host IN (0,1)),
      geofence_radius_m    INTEGER NOT NULL DEFAULT 150 CHECK(geofence_radius_m BETWEEN 20 AND 2000),
      reward_points        INTEGER NOT NULL DEFAULT 0 CHECK(reward_points >= 0),
      reward_exp           INTEGER NOT NULL DEFAULT 0 CHECK(reward_exp >= 0),
      reward_currency      TEXT NOT NULL DEFAULT 'trip' CHECK(reward_currency IN ('trip','green')),
      updated_at           TEXT NOT NULL,
      CHECK(requires_host = 0 OR host_id IS NOT NULL)
    );
    CREATE INDEX IF NOT EXISTS idx_adventure_policy_host
      ON adventure_verification_policies(host_id, node_id);

    CREATE TABLE IF NOT EXISTS activity_qr_codes (
      id                 TEXT PRIMARY KEY,
      token_id           TEXT NOT NULL UNIQUE,
      qr_type            TEXT NOT NULL CHECK(qr_type IN ('static','dynamic')),
      signature_version  INTEGER NOT NULL DEFAULT 1,
      host_id            TEXT NOT NULL REFERENCES hosts(id),
      node_id            TEXT NOT NULL REFERENCES adventure_nodes(id) ON DELETE CASCADE,
      place_id           TEXT NOT NULL REFERENCES places(id),
      issued_at          TEXT NOT NULL,
      expires_at         TEXT,
      revoked_at         TEXT,
      consumed_at        TEXT,
      consumed_by        TEXT REFERENCES users(id) ON DELETE SET NULL,
      superseded_by      TEXT REFERENCES activity_qr_codes(id),
      created_by         TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_activity_qr_host ON activity_qr_codes(host_id, issued_at DESC);
    CREATE INDEX IF NOT EXISTS idx_activity_qr_node ON activity_qr_codes(node_id, revoked_at);

    CREATE TABLE IF NOT EXISTS activity_qr_scans (
      id                 TEXT PRIMARY KEY,
      qr_id              TEXT REFERENCES activity_qr_codes(id),
      user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      node_id            TEXT REFERENCES adventure_nodes(id) ON DELETE SET NULL,
      place_id           TEXT REFERENCES places(id) ON DELETE SET NULL,
      client_request_id  TEXT NOT NULL,
      status             TEXT NOT NULL CHECK(status IN ('verified','rejected')),
      error_code         TEXT,
      scanned_at         TEXT NOT NULL,
      UNIQUE(user_id, client_request_id)
    );
    CREATE INDEX IF NOT EXISTS idx_activity_qr_scans_qr ON activity_qr_scans(qr_id, scanned_at DESC);
    CREATE INDEX IF NOT EXISTS idx_activity_qr_scans_user ON activity_qr_scans(user_id, scanned_at DESC);

    CREATE TABLE IF NOT EXISTS adventure_evidence (
      id                 TEXT PRIMARY KEY,
      user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      node_id            TEXT NOT NULL REFERENCES adventure_nodes(id) ON DELETE CASCADE,
      place_id           TEXT NOT NULL REFERENCES places(id),
      host_id            TEXT REFERENCES hosts(id),
      qr_scan_id         TEXT REFERENCES activity_qr_scans(id) ON DELETE SET NULL,
      client_request_id  TEXT NOT NULL,
      status             TEXT NOT NULL CHECK(status IN ('draft','submitted','pending_review','approved','rejected','cancelled')),
      lat                REAL,
      lng                REAL,
      accuracy_m         REAL,
      mocked             INTEGER NOT NULL DEFAULT 0 CHECK(mocked IN (0,1)),
      submitted_at       TEXT,
      reviewed_at        TEXT,
      reviewed_by        TEXT,
      rejection_reason   TEXT,
      created_at         TEXT NOT NULL,
      updated_at         TEXT NOT NULL,
      UNIQUE(user_id, client_request_id)
    );
    CREATE INDEX IF NOT EXISTS idx_adventure_evidence_owner ON adventure_evidence(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_adventure_evidence_host
      ON adventure_evidence(host_id, status, submitted_at);

    CREATE TABLE IF NOT EXISTS adventure_evidence_files (
      id            TEXT PRIMARY KEY,
      evidence_id   TEXT NOT NULL REFERENCES adventure_evidence(id) ON DELETE CASCADE,
      storage_path  TEXT NOT NULL,
      mime_type     TEXT NOT NULL,
      byte_size     INTEGER NOT NULL CHECK(byte_size > 0),
      uploaded_at   TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_adventure_evidence_files_evidence
      ON adventure_evidence_files(evidence_id);

    CREATE TABLE IF NOT EXISTS activity_verifications (
      id                 TEXT PRIMARY KEY,
      user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      node_id            TEXT NOT NULL REFERENCES adventure_nodes(id) ON DELETE CASCADE,
      place_id           TEXT NOT NULL REFERENCES places(id),
      qr_scan_id         TEXT REFERENCES activity_qr_scans(id) ON DELETE SET NULL,
      evidence_id        TEXT REFERENCES adventure_evidence(id) ON DELETE SET NULL,
      ledger_source_ref  TEXT NOT NULL UNIQUE,
      verified_at        TEXT NOT NULL,
      invalidated_at     TEXT,
      UNIQUE(user_id, node_id)
    );
    CREATE INDEX IF NOT EXISTS idx_activity_verifications_user
      ON activity_verifications(user_id, verified_at DESC);

    CREATE TABLE IF NOT EXISTS activity_verification_audit (
      id           TEXT PRIMARY KEY,
      actor_type   TEXT NOT NULL CHECK(actor_type IN ('traveller','host','system')),
      actor_id     TEXT NOT NULL,
      event_type   TEXT NOT NULL CHECK(event_type IN (
        'QR_SCANNED','QR_VERIFIED','QR_REJECTED','EVIDENCE_SUBMITTED',
        'EVIDENCE_APPROVED','EVIDENCE_REJECTED','EVIDENCE_CANCELLED',
        'HOST_VERIFIED','ACTIVITY_VERIFIED','QR_CREATED','QR_REVOKED'
      )),
      source_kind  TEXT NOT NULL,
      source_ref   TEXT NOT NULL,
      user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
      node_id      TEXT REFERENCES adventure_nodes(id) ON DELETE SET NULL,
      occurred_at  TEXT NOT NULL,
      detail_json  TEXT NOT NULL DEFAULT '{}',
      UNIQUE(event_type, source_kind, source_ref)
    );
    CREATE INDEX IF NOT EXISTS idx_activity_audit_node ON activity_verification_audit(node_id, occurred_at DESC);
    CREATE INDEX IF NOT EXISTS idx_activity_audit_user ON activity_verification_audit(user_id, occurred_at DESC);
  `);
  applied.push('adventure_activity_verification');

  // Pet progression is derived from verified pet_memories. Only the user's
  // harmless presentation preference is stored; EXP and Bond never live in a
  // client-writable balance that could drift from Travel Events.
  db.exec(`
    CREATE TABLE IF NOT EXISTS pet_preferences (
      user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      companion_key     TEXT NOT NULL,
      selected_gesture  TEXT NOT NULL,
      updated_at        TEXT NOT NULL,
      PRIMARY KEY(user_id, companion_key)
    );
    CREATE INDEX IF NOT EXISTS idx_pet_preferences_user
      ON pet_preferences(user_id, updated_at DESC);
  `);
  applied.push('pet_progression_preferences');

  /*
    A Trip is a user-owned organisation layer over verified journal entries.
    It never manufactures visits or rewards. Photos use the existing blob
    adapter and remain private unless the trip owner explicitly shares it.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS travel_trips (
      id              TEXT PRIMARY KEY,
      user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name            TEXT NOT NULL,
      visibility      TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('private','shared')),
      start_at        TEXT,
      end_at          TEXT,
      cover_photo_id  TEXT,
      created_at      TEXT NOT NULL,
      updated_at      TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_travel_trips_user_at
      ON travel_trips(user_id, start_at DESC, created_at DESC);

    CREATE TABLE IF NOT EXISTS travel_trip_entries (
      trip_id          TEXT NOT NULL REFERENCES travel_trips(id) ON DELETE CASCADE,
      journal_entry_id TEXT NOT NULL REFERENCES travel_journal_entries(id) ON DELETE CASCADE,
      added_at         TEXT NOT NULL,
      PRIMARY KEY(trip_id, journal_entry_id),
      UNIQUE(journal_entry_id)
    );
    CREATE INDEX IF NOT EXISTS idx_travel_trip_entries_trip
      ON travel_trip_entries(trip_id, added_at);

    CREATE TABLE IF NOT EXISTS travel_trip_photos (
      id           TEXT PRIMARY KEY,
      trip_id      TEXT NOT NULL REFERENCES travel_trips(id) ON DELETE CASCADE,
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      storage_path TEXT NOT NULL UNIQUE,
      mime_type    TEXT NOT NULL,
      byte_size    INTEGER NOT NULL CHECK(byte_size > 0),
      caption      TEXT,
      sort_order   INTEGER NOT NULL DEFAULT 0,
      created_at   TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_travel_trip_photos_trip
      ON travel_trip_photos(trip_id, sort_order, created_at);
  `);
  applied.push('travel_trip_organization');

  // Which ESG pillar a quest reports under.
  //
  // NULLABLE on purpose, and quests without one are EXCLUDED from an ESG
  // report rather than guessed at. Deriving a pillar from the place's habitat
  // layer would be defensible for a beach cleanup and wrong for half the
  // others, and the wrongness would land inside a document somebody signs.
  if (addColumn(db, 'quests', 'esg_pillar', 'TEXT')) {
    applied.push('quests.esg_pillar');
  }

  /*
    Let an alert exist without a position.
    ---------------------------------------
    `lat` and `lng` were NOT NULL, so `POST /sos` from a phone that could not
    get a fix - permission refused, GPS dead, a basement - substituted a fixed
    point at Bophut. The desk then drew a confident pin for somebody who could
    have been anywhere on the island, and nothing on it could tell that pin
    from a real one. In the one module whose rule is "never claim what did
    not happen", that was the largest claim of all.

    SQLite cannot drop NOT NULL with ALTER TABLE, so the table is rebuilt the
    same way mood_checkins was. Children (sos_dispatch, sos_positions,
    sos_escalations) reference sos_alerts by name; with constraint enforcement
    suspended for the swap, the drop-and-rename leaves those references
    pointing at the new table.
  */
  const sosCols = db
    .prepare("SELECT name, \"notnull\" AS nn FROM pragma_table_info('sos_alerts')")
    .all() as unknown as { name: string; nn: number }[];
  if (sosCols.find((c) => c.name === 'lat')?.nn === 1) {
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec(`
      BEGIN;
      CREATE TABLE sos_alerts_rebuilt (
        id                  TEXT PRIMARY KEY,
        user_id             TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status              TEXT NOT NULL,
        lat                 REAL,
        lng                 REAL,
        location_label      TEXT NOT NULL,
        fired_at            TEXT NOT NULL,
        resolved_at         TEXT,
        nearest_hospital    TEXT NOT NULL,
        contacts_notified   INTEGER NOT NULL DEFAULT 0,
        interpreter_joining INTEGER NOT NULL DEFAULT 0,
        share_token         TEXT,
        acknowledged_at     TEXT,
        acknowledged_by     TEXT,
        last_lat            REAL,
        last_lng            REAL,
        last_position_at    TEXT,
        note                TEXT
      );
      INSERT INTO sos_alerts_rebuilt
        (id, user_id, status, lat, lng, location_label, fired_at, resolved_at,
         nearest_hospital, contacts_notified, interpreter_joining, share_token,
         acknowledged_at, acknowledged_by, last_lat, last_lng, last_position_at, note)
        SELECT id, user_id, status, lat, lng, location_label, fired_at, resolved_at,
               nearest_hospital, contacts_notified, interpreter_joining, share_token,
               acknowledged_at, acknowledged_by, last_lat, last_lng, last_position_at, note
        FROM sos_alerts;
      DROP TABLE sos_alerts;
      ALTER TABLE sos_alerts_rebuilt RENAME TO sos_alerts;
      CREATE INDEX IF NOT EXISTS idx_sos_active ON sos_alerts(user_id, status);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_sos_share ON sos_alerts(share_token);
      COMMIT;
    `);
    db.exec('PRAGMA foreign_keys = ON');
    applied.push('sos_alerts.lat/lng nullable');
  }

  // -- A ledger row the reader's own language can compose ------------------
  // `label` is a finished English sentence: "Checked in · Lamai Beach". The
  // app now shows one language, so a Thai reader met English in their own
  // wallet. The SUBJECT - the quest, the place, the offer - is the only part
  // that is data; everything around it is a sentence the client can write in
  // whichever language is being read, from the `kind` it already receives.
  //
  // Additive on purpose. The ledger is append-only and rows written before
  // this have no subject; they keep rendering their stored English label,
  // which is what they actually said at the time.
  if (addColumn(db, 'ledger', 'subject', 'TEXT')) applied.push('ledger.subject');

  // -- A quest that says where and how long in the reader's language --------
  // `where_label` and `duration` were single English strings, written when the
  // app printed English with Thai captioned underneath. It shows one language
  // now, so a Thai reader met "Chaweng Beach · 45 min" on their own mission
  // card. Additive, and nullable: a row without the Thai falls back to the
  // English it already had, which is what it actually said.
  if (addColumn(db, 'quests', 'where_label_th', 'TEXT')) applied.push('quests.where_label_th');
  if (addColumn(db, 'quests', 'duration_th', 'TEXT')) applied.push('quests.duration_th');
  // A ground station within reach of the place, as JSON, or NULL for the
  // island (docs/43). Read by air.ts; written by the seed.
  if (addColumn(db, 'places', 'air_station', 'TEXT')) applied.push('places.air_station');
  // The place's own booking page, or NULL for a place you just walk into.
  // Written by the seed; read by repo.ts, which drops anything that is not a
  // plain https link (isBookingLink) before it reaches a phone.
  if (addColumn(db, 'places', 'booking_url', 'TEXT')) applied.push('places.booking_url');

  // -- Self-issued visits: recorded, not scored ----------------------------
  //
  // A visit the phone could not prove. Its own table, deliberately: nothing
  // here joins to the ledger, so nothing here can pay, hatch a companion or
  // unlock a review. UNIQUE (user, place) because the second claim on the
  // same beach is a duplicate. `year_key` is the ISLAND year the stamp
  // counts against - see packages/core/src/visits.ts.
  db.exec(`
    CREATE TABLE IF NOT EXISTS self_visits (
      id          TEXT PRIMARY KEY,
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      place_id    TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
      visited_at  TEXT NOT NULL,
      year_key    TEXT NOT NULL,
      created_at  TEXT NOT NULL,
      UNIQUE (user_id, place_id)
    );
    CREATE INDEX IF NOT EXISTS idx_self_visits_user_year
      ON self_visits(user_id, year_key);
  `);

  // -- The last fix the server accepted from each traveller ---------------
  //
  // So the next one can be judged against it: two fixes across the island
  // half a minute apart is teleporting. One row per user, overwritten - the
  // history is not the point, the speed is. See packages/core/src/presence.ts.
  db.exec(`
    CREATE TABLE IF NOT EXISTS last_fix (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      lat     REAL NOT NULL,
      lng     REAL NOT NULL,
      at      TEXT NOT NULL
    );
  `);

  // -- Statements of verified activity: the evidence layer -----------------
  //
  // Issued once and never edited. The trigger makes SQLite refuse an UPDATE,
  // so the only way to change what a hotel filed is to issue another one;
  // the digest is recomputed on read so a row replaced behind the trigger is
  // refused too. DELETE is allowed: a demo reset clears travellers and the
  // statements about them together. See packages/core/src/statement.ts.
  db.exec(`
    CREATE TABLE IF NOT EXISTS statements (
      id           TEXT PRIMARY KEY,
      host_id      TEXT NOT NULL REFERENCES hosts(id),
      period_from  TEXT NOT NULL,
      period_to    TEXT NOT NULL,
      issued_at    TEXT NOT NULL,
      issued_by    TEXT,
      body         TEXT NOT NULL,
      digest       TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_statements_host ON statements(host_id, issued_at);
    CREATE TRIGGER IF NOT EXISTS statements_are_append_only
      BEFORE UPDATE ON statements
      BEGIN SELECT RAISE(ABORT, 'statements are append-only: issue another'); END;
  `);

  // -- Stories: a clip or a photograph, pinned on a place by someone there --
  //
  // Pending until a host approves; expires seven days on, file and all.
  // See story-service.ts and docs/44.
  db.exec(`
    CREATE TABLE IF NOT EXISTS stories (
      id            TEXT PRIMARY KEY,
      place_id      TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
      user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind          TEXT NOT NULL CHECK (kind IN ('video','photo')),
      caption       TEXT NOT NULL DEFAULT '',
      media_path    TEXT NOT NULL,
      media_mime    TEXT NOT NULL,
      poster_path   TEXT,
      duration_s    REAL,
      status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','hidden')),
      created_at    TEXT NOT NULL,
      expires_at    TEXT NOT NULL,
      reviewed_at   TEXT,
      reviewed_by   TEXT,
      reviewer_host TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_stories_place ON stories(place_id, status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_stories_user ON stories(user_id, created_at);
  `);
  /*
    Story bytes, in the row rather than beside it.

    LiteFS replicates the database file and nothing else, so a clip whose
    bytes live in /data/uploads exists only on the machine that took it. On
    any replica `hasBytes` would find no file and drop the story from the
    feed and the board silently — the worst kind of failure, because the
    board would simply look emptier than it is.

    Nullable, so rows written before this keep working off their files: reads
    take the blob when there is one and fall back to the path when there is
    not.
  */
  if (addColumn(db, 'stories', 'media_blob', 'BLOB')) applied.push('stories.media_blob');
  if (addColumn(db, 'stories', 'poster_blob', 'BLOB')) applied.push('stories.poster_blob');

  // -- Settings: the few switches a moderator throws from the console -----
  //
  // The stories door lives here (docs/46), so it can be opened on the stage
  // and shut after the talk without a deploy. Who and when are kept.
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key         TEXT PRIMARY KEY,
      value       TEXT NOT NULL,
      updated_at  TEXT NOT NULL,
      updated_by  TEXT
    );
  `);

  /*
    Organisations that fund quests, and what they funded.

    The sponsor page said, in a comment, that there was no table here "because
    there are no contracts yet - so the funding is declared in one visible
    constant, rather than in a database that would imply an agreement nobody
    has signed", and that the constant would become a table when somebody
    signed. The table arrives now, and the worry that kept it out is answered
    by a column rather than by absence.

    `basis` is the answer. 'declared' means somebody typed this into the
    console and no contract exists; 'signed' means one does. Every page that
    shows money prints which, so the database states the thing the comment was
    afraid it would imply. A row is 'declared' unless a human says otherwise,
    because that is the safer default to get wrong.

    Only a moderator writes here. `created_by` keeps who, for the same reason
    the settings table does: a figure in a report somebody will file should
    name the person who entered it.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS organisations (
      id          TEXT PRIMARY KEY,
      name_en     TEXT NOT NULL,
      name_th     TEXT NOT NULL,
      kind        TEXT NOT NULL CHECK (kind IN ('brand','government','ngo','municipality','university','company')),
      created_at  TEXT NOT NULL,
      created_by  TEXT
    );
    CREATE TABLE IF NOT EXISTS org_sponsorships (
      org_id            TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
      quest_id          TEXT NOT NULL REFERENCES quests(id) ON DELETE CASCADE,
      funded_thb        INTEGER NOT NULL,
      per_verified_thb  INTEGER NOT NULL,
      basis             TEXT NOT NULL DEFAULT 'declared' CHECK (basis IN ('declared','signed')),
      started_at        TEXT NOT NULL,
      created_by        TEXT,
      PRIMARY KEY (org_id, quest_id)
    );
    CREATE INDEX IF NOT EXISTS idx_org_sponsorships_org ON org_sponsorships(org_id);
  `);
  applied.push('organisations');
  applied.push('org_sponsorships');

  /*
    Party invitations, and the requests to join them.

    The feature is "find somebody to go with", and the whole design is in the
    shape of the first table: an invitation is posted at a PLACE, for a WINDOW,
    with a number of SPACES. There is no column for where anybody is, and
    there must never be one. `party-invites.ts` in core carries the argument
    at length; the short version is that a check-in is consent to be counted,
    not consent to be found, and a map that resolves to a person standing
    somewhere is a stalking tool we would have built on purpose.

    `place_id` cascades from `places`, which is the right direction here: a
    place withdrawn from the island should take its invitations with it rather
    than leave a pin people can still ask to meet at.

    NO STATE COLUMN. Whether an invitation is open, full, closed or expired is
    derived on read from the clock, the accepted count and `closed_at` — the
    seventh time this schema has declined to keep a second record of a fact it
    already holds. The prize is that expiry needs no cleanup job to be true.

    Requests keep their outcome rather than being deleted, so "did they ever
    answer" survives the invitation ending, and a party cannot quietly make a
    refusal disappear.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS party_invites (
      id         TEXT PRIMARY KEY,
      party_id   TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
      place_id   TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
      from_at    TEXT NOT NULL,
      until_at   TEXT NOT NULL,
      spaces     INTEGER NOT NULL,
      note       TEXT,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      closed_at  TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_party_invites_place ON party_invites(place_id, until_at);
    CREATE INDEX IF NOT EXISTS idx_party_invites_party ON party_invites(party_id, closed_at);

    CREATE TABLE IF NOT EXISTS invite_requests (
      invite_id  TEXT NOT NULL REFERENCES party_invites(id) ON DELETE CASCADE,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      asked_at   TEXT NOT NULL,
      outcome    TEXT NOT NULL DEFAULT 'waiting'
                 CHECK (outcome IN ('waiting','accepted','declined','withdrawn')),
      decided_at TEXT,
      PRIMARY KEY (invite_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_invite_requests_user ON invite_requests(user_id, outcome);
  `);
  applied.push('party_invites');
  applied.push('invite_requests');

  /*
    Bus sightings.
    --------------
    Nobody publishes a timetable for the services that reach the campuses -
    not the university for its own shuttle, and not the operator in any form
    this app can fetch. So the app measures what it cannot be told: a rider
    taps when they see one, and the screen says how long ago, and how far
    apart today's sightings have been. See packages/core/src/transit.ts, and
    note that the wording there never lets an observation read as a schedule.

    ON DELETE CASCADE because a sighting is something a PERSON did, and
    `DELETE /profile` is a single delete on `users` that leans entirely on
    these keys. A table without one is a PDPA defect that looks like nothing:
    the row simply stays behind after the account is gone.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS transit_sightings (
      id       TEXT PRIMARY KEY,
      user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      route_id TEXT NOT NULL,
      stop_id  TEXT NOT NULL,
      at       TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_transit_route_at ON transit_sightings(route_id, at DESC);
  `);
  applied.push('transit_sightings');

  /*
    Money agreed and money ARRIVED are two different facts.

    `funded_thb` is what the agreement says, typed in by a moderator, and
    `basis` already separates somebody's entry from a signed contract. Neither
    of them means PAID - and `sponsorOutcome` was reporting the unspent
    remainder as "still held", which is a claim about cash. Nothing in this
    system had ever recorded cash arriving, so a signed pledge nobody had
    honoured read on the sponsor page as money in hand.

    It is the same defect the reversal sprint spent six pull requests clearing
    out of the points economy: a figure that goes on counting something that
    has not happened. Money is the one place it would be found by an
    accountant rather than by us.

    Defaults are 0 and NULL, so every existing row reads as "agreed, nothing
    received", which is the safe direction to be wrong in.
  */
  if (addColumn(db, 'org_sponsorships', 'received_thb', 'INTEGER NOT NULL DEFAULT 0')) {
    applied.push('org_sponsorships.received_thb');
  }
  if (addColumn(db, 'org_sponsorships', 'received_at', 'TEXT')) {
    applied.push('org_sponsorships.received_at');
  }

  /*
    A signed sponsor may promise a fixed number of trees per later approval.
    NULL means no tree promise; it is never silently inferred from funding.
    Physical plantings are separate rows with partner, date, position and a
    credited photograph. Attribution is user-owned and cascades on erasure,
    while the physical planting record survives without a user identifier.
  */
  if (addColumn(db, 'org_sponsorships', 'trees_per_verified', 'INTEGER')) {
    applied.push('org_sponsorships.trees_per_verified');
  }
  if (addColumn(db, 'org_sponsorships', 'trees_started_at', 'TEXT')) {
    applied.push('org_sponsorships.trees_started_at');
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS tree_plantings (
      id             TEXT PRIMARY KEY,
      org_id         TEXT NOT NULL REFERENCES organisations(id),
      quest_id       TEXT NOT NULL REFERENCES quests(id),
      trees          INTEGER NOT NULL CHECK (trees > 0),
      partner        TEXT NOT NULL,
      planted_at     TEXT NOT NULL,
      lat            REAL NOT NULL,
      lng            REAL NOT NULL,
      photo_url      TEXT NOT NULL,
      photo_credit   TEXT NOT NULL,
      photo_licence  TEXT NOT NULL,
      created_at     TEXT NOT NULL,
      created_by     TEXT
    );
    CREATE TABLE IF NOT EXISTS tree_attributions (
      planting_id TEXT NOT NULL REFERENCES tree_plantings(id) ON DELETE CASCADE,
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      trees       INTEGER NOT NULL CHECK (trees > 0),
      PRIMARY KEY (planting_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_tree_attributions_user ON tree_attributions(user_id);
  `);
  applied.push('tree_plantings');
  applied.push('tree_attributions');

  /*
    What an offer is worth, in baht.

    The market has run on points alone since it was written: `cost_points` is
    what a traveller spends, and nothing anywhere says what the coffee is
    worth. So the one indicator a partner most wants from the S pillar -
    money reaching local operators - could not be produced at all, and the
    merchant side had no base to compute a commission from either.

    NULLABLE, NOT ZERO, and that is the whole care in this migration. An offer
    nobody has priced is UNKNOWN, and a zero would be summed as "worth
    nothing" - turning a gap in the data into a claim about the world, which
    is the failure this codebase keeps finding in its own totals.

    `vouchers.value_thb` is a SNAPSHOT taken when the voucher is issued, not a
    join back to the offer. A merchant who reprices a coffee next year must
    not reprice every voucher already in somebody's phone, which is the same
    lesson `org_sponsorships.received_thb` learned a week ago.
  */
  if (hasTable(db, 'offers') && addColumn(db, 'offers', 'value_thb', 'INTEGER')) {
    applied.push('offers.value_thb');
  }
  if (hasTable(db, 'vouchers') && addColumn(db, 'vouchers', 'value_thb', 'INTEGER')) {
    applied.push('vouchers.value_thb');
  }
  if (hasTable(db, 'vouchers') && addColumn(db, 'vouchers', 'source_kind', "TEXT NOT NULL DEFAULT 'marketplace'")) {
    applied.push('vouchers.source_kind');
  }
  if (hasTable(db, 'vouchers') && addColumn(db, 'vouchers', 'source_ref', 'TEXT')) {
    applied.push('vouchers.source_ref');
  }
  if (hasTable(db, 'vouchers')) {
    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_vouchers_reward_source
        ON vouchers(user_id, source_kind, source_ref) WHERE source_ref IS NOT NULL;
      CREATE TABLE IF NOT EXISTS quest_coupon_rewards (
        quest_id TEXT PRIMARY KEY REFERENCES quests(id) ON DELETE CASCADE,
        offer_id TEXT NOT NULL REFERENCES offers(id),
        expires_days INTEGER NOT NULL DEFAULT 30 CHECK(expires_days BETWEEN 1 AND 365),
        active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
      );
      CREATE TABLE IF NOT EXISTS gacha_coupon_rewards (
        reward_key TEXT PRIMARY KEY,
        offer_id TEXT NOT NULL REFERENCES offers(id),
        expires_days INTEGER NOT NULL DEFAULT 30 CHECK(expires_days BETWEEN 1 AND 365),
        active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
      );
    `);
    applied.push('configured_reward_coupons');
  }

  /*
    The evidence level a quest AGREED to, and whether the fence was really up.

    The framework note of 26 September grades evidence one to four and says
    the rung is settled before the project starts, beside the KPI. So it is
    stored: it is somebody's decision, made once, and there is nothing to
    derive it from. NULL means no level was agreed, which is not the same as
    agreeing to the lowest one - `levelVerdict` answers `unagreed` for it
    rather than quietly passing everything.

    `fence_enforced` is the awkward half. Rung two is a digital trace, and an
    arrival inside a geofence is the best one this app has - EXCEPT that the
    fence can be opened for a whole deployment (`CHIVAGO_FENCE_OFF`, which
    production has set since the pitch), and nothing recorded whether it was
    up when any given traveller arrived. An arrival is therefore not evidence
    of being anywhere unless the row says the fence was checked.

    Recorded from now on, at the moment of arrival. Rows written before today
    are NULL - unknown - and unknown does not earn a rung.
  */
  if (hasTable(db, 'quests') && addColumn(db, 'quests', 'evidence_level', 'INTEGER')) {
    applied.push('quests.evidence_level');
  }
  if (hasTable(db, 'quest_progress') && addColumn(db, 'quest_progress', 'fence_enforced', 'INTEGER')) {
    applied.push('quest_progress.fence_enforced');
  }

  /*
    The indicator a quest was agreed against, before it ran.

    Section 3 of the framework note asks for six things per quest: a KPI, its
    unit, the formula, a baseline, a target and a period. THREE COLUMNS COVER
    FIVE OF THEM, and the sixth is refused on purpose.

    No formula column. A free-text formula is an invitation to write
    `attendees x 3.2 kg CO2e` into a contract, and this platform would then
    print the product of a number it measured and a coefficient it has never
    held. `kpi.ts` names a closed set of measures instead; a partner who needs
    something outside it gets a conversation and, if the answer is good, a
    commit that can be reviewed.

    No unit column either: the unit is fixed by the measure, so storing it
    separately would only create somewhere for the two to disagree. The period
    belongs to the report, not to the quest.

    `kpi_baseline` and `kpi_target` are REAL, because weight is not an
    integer. Both nullable: a quest with no target has not missed one.
  */
  if (hasTable(db, 'quests')) {
    if (addColumn(db, 'quests', 'kpi_measure', 'TEXT')) applied.push('quests.kpi_measure');
    if (addColumn(db, 'quests', 'kpi_baseline', 'REAL')) applied.push('quests.kpi_baseline');
    if (addColumn(db, 'quests', 'kpi_target', 'REAL')) applied.push('quests.kpi_target');
  }

  /*
    An assurance provider's conclusion on a statement we issued.

    Rung four of the ladder in `evidence-level.ts`, which until now could
    never be reached because nothing here could hold somebody else's opinion.
    `countersign.ts` in core carries the four refusals that make it safe to
    build; the schema enforces two of them.

    BOUND TO A DIGEST, not just to an id. A signature names the exact bytes it
    was given, so it cannot quietly transfer to a different record that
    happens to be displayed beside it.

    APPEND-ONLY, EXCEPT FOR THE WITHDRAWAL. The trigger names the columns it
    protects, which is every column except the two a withdrawal writes. An
    assurer can take a conclusion back; nobody can edit one into a different
    conclusion, and withdrawing is not deleting - the row stays and both facts
    are shown.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS statement_countersignatures (
      id               TEXT PRIMARY KEY,
      statement_id     TEXT NOT NULL REFERENCES statements(id),
      digest           TEXT NOT NULL,
      signer_name      TEXT NOT NULL,
      signer_firm      TEXT NOT NULL,
      standard         TEXT NOT NULL
        CHECK (standard IN ('isae3000_limited','isae3000_reasonable','other')),
      opinion          TEXT NOT NULL
        CHECK (opinion IN ('unmodified','modified','adverse','disclaimer')),
      scope_note       TEXT,
      channel          TEXT NOT NULL CHECK (channel IN ('entered_by_staff')),
      recorded_at      TEXT NOT NULL,
      recorded_by      TEXT,
      withdrawn_at     TEXT,
      withdrawn_reason TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_countersign_statement
      ON statement_countersignatures(statement_id, recorded_at);
    CREATE TRIGGER IF NOT EXISTS countersignatures_are_append_only
      BEFORE UPDATE OF statement_id, digest, signer_name, signer_firm, standard,
                       opinion, scope_note, channel, recorded_at, recorded_by
      ON statement_countersignatures
      BEGIN SELECT RAISE(ABORT, 'a conclusion is append-only: withdraw it and record another'); END;
  `);
  applied.push('statement_countersignatures');

  /*
    An organisation declaring it used one of our statements in a disclosure.

    A carbon registry closes this loop by RETIRING the unit, which it can do
    because it holds the unit. We hold a page and a digest. So this table does
    not prevent a second use; it makes one visible when somebody declares it.
    `statement-use.ts` in core carries that distinction and the refusals that
    go with it, including the one nobody would supply for themselves: an empty
    table is not evidence that a statement went unused.

    BOUND TO A DIGEST, like a countersignature. A declaration names the bytes
    it was about, so it cannot drift onto a record it was never about.

    ONE STANDING DECLARATION PER ORG, PER KIND, PER YEAR - a partial unique
    index, and the WHERE clause is the whole point. A company that files its
    2026 One Report twice has not used the statement twice, and the second
    attempt is the same fact arriving again. But a company that WITHDREW a
    declaration and later genuinely files that report must be able to declare
    again, and the withdrawn row must not swallow it. So the constraint binds
    only the declarations that stand, and both rows survive.

    APPEND-ONLY, EXCEPT FOR THE WITHDRAWAL, and the trigger names the columns
    it protects. A declaration can be taken back - the report was never filed,
    the section was cut - and taking it back leaves the original standing.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS statement_uses (
      id               TEXT PRIMARY KEY,
      statement_id     TEXT NOT NULL REFERENCES statements(id),
      digest           TEXT NOT NULL,
      org_id           TEXT NOT NULL REFERENCES organisations(id),
      kind             TEXT NOT NULL
        CHECK (kind IN ('one_report','sustainability_report','ifrs_s','internal','other')),
      reporting_year   INTEGER NOT NULL,
      place_note       TEXT,
      declared_at      TEXT NOT NULL,
      declared_by      TEXT,
      withdrawn_at     TEXT,
      withdrawn_reason TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_statement_uses_standing
      ON statement_uses(statement_id, org_id, kind, reporting_year)
      WHERE withdrawn_at IS NULL;
    CREATE INDEX IF NOT EXISTS idx_statement_uses_statement
      ON statement_uses(statement_id, declared_at);
    CREATE INDEX IF NOT EXISTS idx_statement_uses_org
      ON statement_uses(org_id, declared_at);
    CREATE TRIGGER IF NOT EXISTS statement_uses_are_append_only
      BEFORE UPDATE OF id, statement_id, digest, org_id, kind, reporting_year,
                       place_note, declared_at, declared_by
      ON statement_uses
      BEGIN SELECT RAISE(ABORT, 'a declaration is append-only: withdraw it and declare again'); END;
  `);
  applied.push('statement_uses');

  /*
    The plan a quest was fixed against, before anybody had seen a result.

    The standards separate VALIDATION - was the plan sound and settled up
    front - from VERIFICATION, which is all this platform had. `validation.ts`
    in core carries the distinction; this table carries the one fact that
    makes a record of it worth anything: `verified_at_lock`, how many of the
    quest's activities had already passed when the plan was fixed. A plan
    fixed after the numbers were in is a rationalisation, and the count is
    what tells the two apart.

    A LATE LOCK IS RECORDED, NOT REFUSED. Refusing would push the plan into an
    email and leave us holding nothing; `planStanding` simply never calls a
    late one early.

    APPEND-ONLY, EXCEPT FOR THE SUPERSESSION. A plan is not edited. To change
    one, supersede it - which is recorded, dated and kept - and lock another.

    THE TRIGGER ON `quests` IS THE HALF THAT MATTERS. Without it the lock
    would name a plan the host could then quietly rewrite, and the digest
    would be a seal on a door that still opens. While a lock stands, the four
    plan columns refuse to change.
  */
  if (hasTable(db, 'quests')) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS quest_plan_locks (
        id                TEXT PRIMARY KEY,
        quest_id          TEXT NOT NULL REFERENCES quests(id) ON DELETE CASCADE,
        digest            TEXT NOT NULL,
        verified_at_lock  INTEGER NOT NULL,
        locked_at         TEXT NOT NULL,
        locked_by         TEXT,
        superseded_at     TEXT,
        superseded_reason TEXT
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_plan_lock_standing
        ON quest_plan_locks(quest_id) WHERE superseded_at IS NULL;
      CREATE INDEX IF NOT EXISTS idx_plan_lock_quest
        ON quest_plan_locks(quest_id, locked_at);
      CREATE TRIGGER IF NOT EXISTS plan_locks_are_append_only
        BEFORE UPDATE OF id, quest_id, digest, verified_at_lock, locked_at, locked_by
        ON quest_plan_locks
        BEGIN SELECT RAISE(ABORT, 'a plan lock is append-only: supersede it and lock another'); END;
      CREATE TRIGGER IF NOT EXISTS locked_plans_do_not_change
        BEFORE UPDATE OF kpi_measure, kpi_baseline, kpi_target, evidence_level ON quests
        WHEN EXISTS (
          SELECT 1 FROM quest_plan_locks
           WHERE quest_id = OLD.id AND superseded_at IS NULL
        )
        BEGIN SELECT RAISE(ABORT, 'this quest has a locked measurement plan: supersede it first'); END;
    `);
    applied.push('quest_plan_locks');

    /*
      A partner standing down from a claim, so another partner can make it.

      `adjustment.ts` in core carries what this is and, more importantly, what
      it is not: the mechanism is borrowed from Article 6, where a GOVERNMENT
      adjusts a NATIONAL inventory under a treaty, and none of that is
      happening here. One company is telling us it will not count a cleanup.

      THE ROW NAMES THE PARTNER GIVING THE CLAIM UP, never the one who gains
      by it. That is the whole integrity of the record and it is why the
      column is called `org_id` and not something softer.

      TWO WAYS TO STOP APPLYING, AND THEY ARE NOT THE SAME.
      `resumed_at` is a partner claiming again from a date; it is NOT
      retroactive, because a filing was made on the window that has passed.
      `voided_at` is the record being wrong; it IS retroactive, because one
      mistyped organisation id must not strip a partner's claim forever. A
      schema with only one of these would force a wrong answer to the other.

      ONE STANDING ADJUSTMENT PER PARTNER, PER QUEST - a partial unique index,
      the same shape as `statement_uses`. Resumed or voided rows are out of
      the constraint, so a partner who resumed can stand down again later and
      both windows stay on the record.

      APPEND-ONLY EXCEPT FOR THOSE TWO ENDINGS. A stand-down is not edited.
    */
    db.exec(`
      CREATE TABLE IF NOT EXISTS claim_adjustments (
        id              TEXT PRIMARY KEY,
        org_id          TEXT NOT NULL REFERENCES organisations(id),
        quest_id        TEXT NOT NULL REFERENCES quests(id) ON DELETE CASCADE,
        effective_from  TEXT NOT NULL,
        reason          TEXT,
        channel         TEXT NOT NULL CHECK (channel IN ('entered_by_staff')),
        recorded_at     TEXT NOT NULL,
        recorded_by     TEXT,
        resumed_at      TEXT,
        resumed_reason  TEXT,
        voided_at       TEXT,
        voided_reason   TEXT
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_claim_adjust_standing
        ON claim_adjustments(org_id, quest_id)
        WHERE resumed_at IS NULL AND voided_at IS NULL;
      CREATE INDEX IF NOT EXISTS idx_claim_adjust_quest
        ON claim_adjustments(quest_id, effective_from);
      CREATE TRIGGER IF NOT EXISTS claim_adjustments_are_append_only
        BEFORE UPDATE OF id, org_id, quest_id, effective_from, reason, channel,
                         recorded_at, recorded_by
        ON claim_adjustments
        BEGIN SELECT RAISE(ABORT, 'a stand-down is append-only: resume it or void it'); END;
    `);
    applied.push('claim_adjustments');

    /*
      Where a partner intends to report a quest's figure, and the three facts
      about the activity that decide whether it can go there.

      Stage three of `docs/60`: the same rule that reviews a pasted file on
      side A, run on side B at the moment a measurement plan is fixed - so a
      wrong indicator is caught BEFORE anything is measured instead of at
      filing season.

      ON THE QUEST, NOT RE-ASKED. A pasted file is a one-off and its facts are
      answered on the page each time. A quest is durable, and whose material a
      beach cleanup collects does not change between page loads.

      NOT IN THE PLAN'S DIGEST, deliberately. `planBytes` covers what will be
      MEASURED. Where it will be REPORTED is a separate decision a partner can
      revise without the measurement changing, and folding it into the digest
      would make a filing decision look like a change to the evidence.

      THREE FACTS, NOT FOUR. `measuredBy` is not stored because it is not a
      fact about this quest - it is a fact about which side of the business
      the figure came from, and on this side every figure is verified by the
      host who ran the activity.

      All nullable, all meaning "not answered". `inside_boundary` is INTEGER
      because SQLite has no boolean, and NULL is the third value it needs.
    */
    if (addColumn(db, 'quests', 'indicator_framework', 'TEXT')) {
      applied.push('quests.indicator_framework');
    }
    if (addColumn(db, 'quests', 'indicator_line', 'TEXT')) applied.push('quests.indicator_line');
    if (addColumn(db, 'quests', 'material_origin', 'TEXT')) applied.push('quests.material_origin');
    if (addColumn(db, 'quests', 'organisation_role', 'TEXT')) {
      applied.push('quests.organisation_role');
    }
    if (addColumn(db, 'quests', 'inside_boundary', 'INTEGER')) {
      applied.push('quests.inside_boundary');
    }
  }

  /*
    Listings, and the inquiries travellers send about them.

    docs/61 is the decision: an inquiry, not a booking. Nothing here reserves
    anything or holds a price the platform set, and two of its rules are the
    kind only the database can hold.

    A TOUR CANNOT EXIST WITHOUT A STATED LICENCE NUMBER. A CHECK, not a
    service guard, so no path into this table - a console form, a script, a
    migration nobody reviewed - can put an unlicensed tour in front of a
    traveller. Shown as stated, never as verified.

    AN INQUIRY ONLY MOVES OUT OF 'sent', AND ONLY ONCE. Answered, declined and
    withdrawn are all terminal, enforced by a trigger. An operator cannot
    rewrite an answer after the traveller has read it, and a withdrawn
    question cannot be answered into looking like it was taken up.

    `expired` IS NOT A STATE HERE. It is derived on every read from the answer
    window and the day asked about, so there is no sweep to forget to run and
    no second copy of the clock to drift.

    `from_thb` and `quote_thb` are NULL when nobody said, never 0. Null and 0
    are different answers, as for `valueTHB` on an offer.

    Inquiries go with the traveller: ON DELETE CASCADE, because erasing an
    account that leaves its questions to operators behind has not erased it.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS listings (
      id           TEXT PRIMARY KEY,
      operator_id  TEXT NOT NULL REFERENCES hosts(id),
      kind         TEXT NOT NULL CHECK (kind IN ('stay','tour','experience','transfer')),
      title_en     TEXT NOT NULL,
      title_th     TEXT NOT NULL,
      where_label  TEXT NOT NULL,
      from_thb     INTEGER CHECK (from_thb IS NULL OR from_thb >= 0),
      licence_no   TEXT,
      active       INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
      created_at   TEXT NOT NULL,
      CHECK (kind <> 'tour' OR (licence_no IS NOT NULL AND trim(licence_no) <> ''))
    );
    CREATE INDEX IF NOT EXISTS idx_listings_operator ON listings(operator_id);

    CREATE TABLE IF NOT EXISTS inquiries (
      id           TEXT PRIMARY KEY,
      listing_id   TEXT NOT NULL REFERENCES listings(id),
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      for_date     TEXT NOT NULL,
      party_size   INTEGER NOT NULL CHECK (party_size BETWEEN 1 AND 20),
      message      TEXT NOT NULL,
      state        TEXT NOT NULL DEFAULT 'sent'
        CHECK (state IN ('sent','answered','declined','withdrawn')),
      sent_at      TEXT NOT NULL,
      answered_at  TEXT,
      answer       TEXT,
      quote_thb    INTEGER CHECK (quote_thb IS NULL OR quote_thb >= 0)
    );
    CREATE INDEX IF NOT EXISTS idx_inquiries_listing ON inquiries(listing_id, sent_at);
    CREATE INDEX IF NOT EXISTS idx_inquiries_user ON inquiries(user_id, sent_at);
    CREATE TRIGGER IF NOT EXISTS inquiries_leave_sent_once
      BEFORE UPDATE ON inquiries
      WHEN OLD.state <> 'sent'
      BEGIN SELECT RAISE(ABORT, 'an inquiry that has left sent does not change again'); END;
  `);
  applied.push('listings', 'inquiries');

  /*
    What the two of them agreed, after the fact.

    WHY A SECOND TABLE AND NOT A FIFTH STATE. `inquiries` leaves `sent` exactly
    once and never changes again, and the trigger above exists so an operator
    cannot rewrite an answer the traveller has already read. Adding `booked` to
    that column would have meant relaxing the one rule the table was built
    around. So the answer stays where it is and what happened next is written
    beside it - the same shape as a statement and its countersignature.

    STILL NOT A RESERVATION, which is the part of docs/61 that has not changed.
    No row here holds a date, reserves a room, or carries a price this platform
    set. It records an outcome: they agreed, and the stay happened. That is the
    only kind of fact a commission may be billed on, and it is why both of the
    rules below are in the database rather than in a service.

    ONLY AN ANSWERED INQUIRY BECOMES A BOOKING. A declined, withdrawn or
    unanswered question did not end in a stay, and a booking against one would
    be an invoice with nothing behind it.

    NOTHING HERE IS EDITED. The amount, who recorded it and when are written
    once. The traveller's confirmation and a cancellation are each set once and
    cannot be unset, so nobody can take back a confirmation after a fee has
    been computed from it, and a cancelled booking cannot be revived into a
    billable one.

    `guest_confirmed_at` IS THE FIELD A FEE HANGS ON. We do not hold the money,
    so without the traveller's side an operator could simply say nobody came -
    and at a ten per cent fee the incentive to say so is real. `billable()` in
    core answers it in one place for the invoice, the console and any report.

    Bookings go with the traveller: ON DELETE CASCADE through the inquiry,
    because erasing an account that leaves its stays behind has not erased it.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS bookings (
      inquiry_id         TEXT PRIMARY KEY REFERENCES inquiries(id) ON DELETE CASCADE,
      agreed_thb         INTEGER NOT NULL CHECK (agreed_thb >= 0),
      recorded_by        TEXT NOT NULL REFERENCES hosts(id),
      recorded_at        TEXT NOT NULL,
      guest_confirmed_at TEXT,
      cancelled_at       TEXT,
      cancelled_by       TEXT CHECK (cancelled_by IS NULL OR cancelled_by IN ('operator','traveller')),
      -- A cancellation has a time and a side, or neither.
      CHECK ((cancelled_at IS NULL) = (cancelled_by IS NULL)),
      -- A stay cannot have both happened and been cancelled.
      CHECK (cancelled_at IS NULL OR guest_confirmed_at IS NULL)
    );
    CREATE INDEX IF NOT EXISTS idx_bookings_operator ON bookings(recorded_by, recorded_at);

    CREATE TRIGGER IF NOT EXISTS bookings_only_from_an_answer
      BEFORE INSERT ON bookings
      WHEN (SELECT state FROM inquiries WHERE id = NEW.inquiry_id) <> 'answered'
      BEGIN SELECT RAISE(ABORT, 'only an answered inquiry becomes a booking'); END;

    CREATE TRIGGER IF NOT EXISTS bookings_record_is_written_once
      BEFORE UPDATE ON bookings
      WHEN OLD.agreed_thb IS NOT NEW.agreed_thb
        OR OLD.recorded_by IS NOT NEW.recorded_by
        OR OLD.recorded_at IS NOT NEW.recorded_at
        OR OLD.inquiry_id IS NOT NEW.inquiry_id
      BEGIN SELECT RAISE(ABORT, 'what was agreed is written once'); END;

    CREATE TRIGGER IF NOT EXISTS bookings_confirmation_is_set_once
      BEFORE UPDATE OF guest_confirmed_at ON bookings
      WHEN OLD.guest_confirmed_at IS NOT NULL AND OLD.guest_confirmed_at IS NOT NEW.guest_confirmed_at
      BEGIN SELECT RAISE(ABORT, 'a confirmation cannot be taken back'); END;

    CREATE TRIGGER IF NOT EXISTS bookings_cancellation_is_set_once
      BEFORE UPDATE OF cancelled_at ON bookings
      WHEN OLD.cancelled_at IS NOT NULL AND OLD.cancelled_at IS NOT NEW.cancelled_at
      BEGIN SELECT RAISE(ABORT, 'a cancellation cannot be taken back'); END;
  `);
  applied.push('bookings');

  // -- A second pair of eyes: the AI's opinion on a proof (docs/64) --------
  //
  // One row per proof. `result_json` only ever holds what survived
  // parseAssist; `error` is a short reason, never a header or a key. Nothing
  // here is read by anything that awards points.
  db.exec(`
    CREATE TABLE IF NOT EXISTS proof_assists (
      proof_id        TEXT PRIMARY KEY REFERENCES proofs(id) ON DELETE CASCADE,
      status          TEXT NOT NULL CHECK (status IN ('pending','done','failed','off','limit')),
      model_id        TEXT,
      prompt_version  TEXT,
      result_json     TEXT,
      error           TEXT,
      input_tokens    INTEGER,
      output_tokens   INTEGER,
      latency_ms      INTEGER,
      -- Model calls made for this proof, retries included. The daily cap
      -- counts these, not rows, because each one is billed.
      attempts        INTEGER NOT NULL DEFAULT 0,
      created_at      TEXT NOT NULL,
      completed_at    TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_proof_assists_status ON proof_assists(status, created_at);
  `);
  // What the AI check said when the host decided - for measuring agreement,
  // not for judging the host.
  if (addColumn(db, 'proofs', 'assist_at_decision', 'TEXT')) applied.push('proofs.assist_at_decision');

  /*
    An operator that is an EXAMPLE, not a business.

    docs/61 decision 5 said no operator is seeded, and meant it about real
    businesses: a listing is a claim made in somebody's name. A made-up
    operator, labelled as made-up everywhere it appears, is the other thing -
    the owner asked for one on 28 September so a judge could walk the flow,
    and the demo build has carried one since.

    On the live server it was carried by the operator's NAME beginning
    "DEMO · ", which is not a label, is English only, and reads as part of the
    business's name. Worse, the seeded questions behind it earned the listing
    "usually answers within 2.5 hours" - a trust signal about a business that
    does not exist, derived from answers nobody wrote.

    So it is a column: set once, read on every listing, and never guessed.
  */
  if (addColumn(db, 'hosts', 'example', 'INTEGER NOT NULL DEFAULT 0')) applied.push('hosts.example');

  // -- A sample offer is marked as one ------------------------------------
  // `example` marks a seeded offer naming a real business that has not
  // joined: the app labels it, and the verified-merchant count leaves it out.
  // The offers themselves arrive by seed-db.ts or, on a live database,
  // seed-offers.ts - never from here, because a migration runs on every
  // database the code opens.
  if (hasTable(db, 'offers') && addColumn(db, 'offers', 'example', 'INTEGER NOT NULL DEFAULT 0')) {
    applied.push('offers.example');
  }

  /*
    A business asking to list (docs/67).

    WHY A TABLE OF ITS OWN AND NOT A HOST ROW WITH A FLAG. A pending
    application must be unreachable by every query in the app, and a flag on
    `hosts` would make that a property of forty WHERE clauses. Nothing outside
    the moderator's queue joins this table, so there is no clause to forget.

    AN APPLICATION LEAVES 'pending' ONCE, enforced by a trigger, as an inquiry
    leaves 'sent' once. A second approval of the same row would mint a second
    console key for a business that already has one, and the applicant would
    have no way to know which of the two is live.

    A TOUR CANNOT APPLY WITHOUT A STATED LICENCE NUMBER. The same CHECK the
    `listings` table carries, for the same reason and in the same place: no
    path into this table - the public form, a script, a migration nobody read -
    can queue an unlicensed tour for approval. Stated, never verified.

    A REFUSAL CARRIES A REASON and an approval carries the account it created,
    both as CHECKs. A refused row with no reason is a business nobody can be
    told anything about; an approved row with no `host_id` is an approval that
    did not happen.

    THE KEY IS NOT HERE. Approving creates the host row and prints its key
    once, exactly as `add-host.ts` does. Only the scrypt hash is ever stored,
    on `hosts`, and no column here could hold the key without undoing that.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS operator_applications (
      id             TEXT PRIMARY KEY,
      business_name  TEXT NOT NULL,
      kind           TEXT NOT NULL CHECK (kind IN ('stay','tour','experience','transfer')),
      where_label    TEXT NOT NULL,
      contact_name   TEXT NOT NULL,
      contact_phone  TEXT NOT NULL,
      contact_email  TEXT,
      licence_no     TEXT,
      note           TEXT,
      state          TEXT NOT NULL DEFAULT 'pending'
        CHECK (state IN ('pending','approved','rejected')),
      submitted_at   TEXT NOT NULL,
      decided_at     TEXT,
      decided_by     TEXT,
      reason         TEXT,
      host_id        TEXT REFERENCES hosts(id),
      CHECK (kind <> 'tour' OR (licence_no IS NOT NULL AND trim(licence_no) <> '')),
      CHECK (state <> 'approved' OR host_id IS NOT NULL),
      CHECK (state <> 'rejected' OR (reason IS NOT NULL AND trim(reason) <> ''))
    );
    CREATE INDEX IF NOT EXISTS idx_operator_applications_state
      ON operator_applications(state, submitted_at);
    CREATE TRIGGER IF NOT EXISTS operator_applications_leave_pending_once
      BEFORE UPDATE ON operator_applications
      WHEN OLD.state <> 'pending'
      BEGIN SELECT RAISE(ABORT, 'an application that has been decided does not change again'); END;
  `);
  applied.push('operator_applications');

  /*
    -- The photographs moved off Metro's URL namespace --------------------

    `/assets/` is Metro's own prefix. In an export the repository's
    photographs are real files there and win, so this looked fine in
    production - but `expo start --web` answers `/assets/*` from the bundler
    registry and never falls through to `public/`, so every place photograph
    and every illustration was a 404 for the whole of development. The files
    now live at `apps/mobile/public/media/` and the seed says `/media/...`.

    A LIVE DATABASE ALREADY HOLDS THE OLD URL. `places.photo_url` and
    `places.photo_source` were written by a previous seed, and `seed-area.ts
    --photos` is the only thing that would otherwise correct them - which is
    a command somebody has to remember to run, on the morning, per area. So
    the rewrite happens here, on boot, where it cannot be forgotten.

    Prefix-anchored and narrow on purpose: only the two directories this
    repository owns. A licensed photograph with an absolute URL of its own
    is not touched, and neither is anything under any other `/assets/` path.
  */
  if (hasTable(db, 'places')) {
    const moved = db.prepare(
      `UPDATE places
          SET photo_url = '/media/' || substr(photo_url, length('/assets/') + 1)
        WHERE photo_url LIKE '/assets/places/%' OR photo_url LIKE '/assets/illustrations/%'`,
    ).run();
    // The credit's "where this came from" link names the directory too, and a
    // source link that 404s on GitHub is a licence trail that does not lead
    // anywhere.
    const sourced = db.prepare(
      `UPDATE places
          SET photo_source = replace(photo_source, 'public/assets/', 'public/media/')
        WHERE photo_source LIKE '%public/assets/%'`,
    ).run();
    const n = Number(moved.changes ?? 0) + Number(sourced.changes ?? 0);
    if (n > 0) applied.push(`places photographs → /media (${n} rows)`);
  }

  /*
    -- The Summoning (docs/68) -------------------------------------------

    Two tables and nothing else. There is no charm balance here and no dust
    balance here, for the same reason `monster-service.ts` keeps no HP: a
    stored counter is a second place the truth lives, and the first thing
    anybody does on a demo day is find the request that increments it.
    Charms are derived from the ledger, dust is the SUM of a column on the
    rows below, and a collection is the DISTINCT spirits in them.

    `summon_epochs` is the commit-reveal. A seed is generated, its hash is
    published, and every roll in that epoch is an HMAC of it - so the server
    cannot pick an outcome after seeing who asked, and anybody holding a
    receipt can recompute the whole epoch once the seed is revealed. The
    seed column is NULL until then, on purpose: a revealed seed cannot
    un-reveal, and an epoch with its seed out is closed to new summons.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS summon_epochs (
      id          TEXT PRIMARY KEY,
      commitment  TEXT NOT NULL,
      seed        TEXT,
      opened_at   TEXT NOT NULL,
      closed_at   TEXT
    );
    CREATE TABLE IF NOT EXISTS summons (
      id          TEXT PRIMARY KEY,
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      epoch_id    TEXT NOT NULL REFERENCES summon_epochs(id),
      -- 'summon' spent a charm and rolled; 'forge' spent dust and chose.
      source      TEXT NOT NULL CHECK (source IN ('summon','forge')),
      -- This user's nth roll in this epoch, from 1. NULL on a forge, which
      -- rolls nothing. The UNIQUE below is what makes a double-tap cost one
      -- charm rather than two.
      nonce       INTEGER,
      roll        INTEGER,
      pick        INTEGER,
      spirit_key  TEXT NOT NULL,
      rarity      TEXT NOT NULL CHECK (rarity IN ('common','uncommon','rare','mythic')),
      by_pity     TEXT CHECK (by_pity IN ('mythic','rare')),
      -- 1 when this spirit was already in the collection.
      duplicate   INTEGER NOT NULL DEFAULT 0,
      -- Signed: dust gained from a duplicate, or spent on a forge.
      dust        INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_summons_nonce ON summons(user_id, epoch_id, nonce)
      WHERE nonce IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_summons_user ON summons(user_id, created_at);
  `);
  applied.push('summon_epochs', 'summons');
  /*
    The box widened, so a row has to say WHICH box it was drawn from.

    `item_kind` names what came out, because the fashion went into the same
    draw as the spirits and `spirit_key` now holds either kind of key.
    `pool_version` is the one that matters: `GET /summon/verify/:id` recomputes
    an old roll and compares it to what was stored, and the pool a `pick` is
    taken modulo decides the answer. Every row written before this migration
    was drawn against the spirits alone, which is pool version 1 - so that is
    the default, and those receipts keep checking out.
  */
  if (addColumn(db, 'summons', 'item_kind', "TEXT NOT NULL DEFAULT 'spirit'")) {
    applied.push('summons.item_kind');
  }
  if (addColumn(db, 'summons', 'pool_version', 'INTEGER NOT NULL DEFAULT 1')) {
    applied.push('summons.pool_version');
  }
  /* What a pull cost, in Trip Points. 0 on every row that predates the price. */
  if (addColumn(db, 'summons', 'cost_points', 'INTEGER NOT NULL DEFAULT 0')) {
    applied.push('summons.cost_points');
  }
  /*
    Version 3 separates the box into two real banners. Old rows are classified
    from item_kind after the column arrives, so their history remains useful
    and each new banner can derive its own pity counter without a second
    mutable source of truth.
  */
  if (addColumn(db, 'summons', 'category', "TEXT NOT NULL DEFAULT 'mascot' CHECK(category IN ('mascot','fashion'))")) {
    applied.push('summons.category');
  }
  if (addColumn(db, 'summons', 'transaction_id', 'TEXT')) {
    applied.push('summons.transaction_id');
  }
  db.exec(`
    UPDATE summons SET category = 'fashion' WHERE item_kind = 'costume';
    CREATE INDEX IF NOT EXISTS idx_summons_user_category
      ON summons(user_id, category, created_at, nonce);

    CREATE TABLE IF NOT EXISTS gacha_reward_pool (
      reward_key TEXT PRIMARY KEY,
      category   TEXT NOT NULL CHECK(category IN ('mascot','fashion')),
      rarity     TEXT NOT NULL CHECK(rarity IN ('common','uncommon','rare','mythic')),
      weight     INTEGER NOT NULL DEFAULT 100 CHECK(weight > 0),
      active     INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_gacha_reward_pool_banner
      ON gacha_reward_pool(category, rarity, active);

    CREATE TABLE IF NOT EXISTS gacha_transactions (
      id              TEXT PRIMARY KEY,
      user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category        TEXT NOT NULL CHECK(category IN ('mascot','fashion')),
      quantity        INTEGER NOT NULL CHECK(quantity IN (1,10)),
      idempotency_key TEXT NOT NULL,
      cost_points     INTEGER NOT NULL CHECK(cost_points IN (100,900)),
      response_json   TEXT,
      created_at      TEXT NOT NULL,
      UNIQUE(user_id, idempotency_key)
    );
    CREATE INDEX IF NOT EXISTS idx_gacha_transactions_user
      ON gacha_transactions(user_id, created_at DESC);
  `);
  applied.push('gacha_reward_pool', 'gacha_transactions');

  // Real database accounts for user registration and authentication
  db.exec(`
    CREATE TABLE IF NOT EXISTS user_accounts (
      id            TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      email         TEXT UNIQUE,
      phone         TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      account_type  TEXT NOT NULL DEFAULT 'traveller',
      business_name TEXT,
      business_type TEXT,
      created_at    TEXT NOT NULL,
      updated_at    TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_user_accounts_email ON user_accounts(email);
    CREATE INDEX IF NOT EXISTS idx_user_accounts_phone ON user_accounts(phone);
  `);
  if (addColumn(db, 'user_accounts', 'account_type', "TEXT NOT NULL DEFAULT 'traveller'")) {
    applied.push('user_accounts.account_type');
  }
  if (addColumn(db, 'user_accounts', 'business_name', 'TEXT')) {
    applied.push('user_accounts.business_name');
  }
  if (addColumn(db, 'user_accounts', 'business_type', 'TEXT')) {
    applied.push('user_accounts.business_type');
  }
  /*
    A property belongs to a host, not to an app account: see the foreign key on
    accommodation_properties.operator_id. An operator who signed up in the app
    therefore owned nothing until somebody in the office made them a host row by
    hand, which is why the hotel desk lived on the web console alone.

    This column is the join. It is filled in lazily, the first time an operator
    opens the stay desk, so operators who registered before today get one too
    without a backfill. The host row it points at carries no console_username
    and no api_key_hash, so it is an owner and nothing more - it does not let
    its holder sign in to the staff console.
  */
  if (addColumn(db, 'user_accounts', 'host_id', 'TEXT REFERENCES hosts(id)')) {
    applied.push('user_accounts.host_id');
  }
  if (addColumn(db, 'profiles', 'bio', 'TEXT')) applied.push('profiles.bio');
  if (addColumn(db, 'profiles', 'profile_photo_url', 'TEXT')) applied.push('profiles.profile_photo_url');
  db.exec(`
    CREATE TABLE IF NOT EXISTS local_shops (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      area_key TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      lat REAL NOT NULL CHECK(lat BETWEEN -90 AND 90),
      lng REAL NOT NULL CHECK(lng BETWEEN -180 AND 180),
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      opening_hours TEXT NOT NULL DEFAULT '',
      amenities TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_local_shops_area ON local_shops(area_key, active, category);
    CREATE INDEX IF NOT EXISTS idx_local_shops_owner ON local_shops(owner_id);
    CREATE TABLE IF NOT EXISTS local_shop_reviews (
      id TEXT PRIMARY KEY,
      shop_id TEXT NOT NULL REFERENCES local_shops(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
      body TEXT NOT NULL DEFAULT '',
      owner_reply TEXT,
      replied_at TEXT,
      hidden_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(shop_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_local_shop_reviews_page ON local_shop_reviews(shop_id, created_at DESC, id DESC);
    CREATE TABLE IF NOT EXISTS local_shop_media (
      id TEXT PRIMARY KEY,
      shop_id TEXT NOT NULL REFERENCES local_shops(id) ON DELETE CASCADE,
      review_id TEXT REFERENCES local_shop_reviews(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK(kind IN ('cover','interior','review')),
      mime_type TEXT NOT NULL,
      bytes BLOB NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_local_shop_media_shop ON local_shop_media(shop_id, kind, created_at);
    CREATE TABLE IF NOT EXISTS local_shop_review_reports (
      id TEXT PRIMARY KEY,
      review_id TEXT NOT NULL REFERENCES local_shop_reviews(id) ON DELETE CASCADE,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','resolved','dismissed')),
      created_at TEXT NOT NULL,
      decided_at TEXT,
      decided_by TEXT,
      UNIQUE(review_id, reporter_id)
    );
    CREATE INDEX IF NOT EXISTS idx_local_shop_reports_status ON local_shop_review_reports(status, created_at);
  `);
  if (addColumn(db, 'local_shop_reviews', 'hidden_at', 'TEXT')) applied.push('local_shop_reviews.hidden_at');
  if (addColumn(db, 'local_shop_review_reports', 'decided_at', 'TEXT')) applied.push('local_shop_review_reports.decided_at');
  if (addColumn(db, 'local_shop_review_reports', 'decided_by', 'TEXT')) applied.push('local_shop_review_reports.decided_by');
  if (addColumn(db, 'local_shops', 'service_type', "TEXT NOT NULL DEFAULT 'business'")) applied.push('local_shops.service_type');
  if (addColumn(db, 'local_shops', 'guide_languages', "TEXT NOT NULL DEFAULT ''")) applied.push('local_shops.guide_languages');
  if (addColumn(db, 'local_shops', 'guide_skills', "TEXT NOT NULL DEFAULT '[]'")) applied.push('local_shops.guide_skills');
  if (addColumn(db, 'local_shops', 'guide_tour_styles', "TEXT NOT NULL DEFAULT '[]'")) applied.push('local_shops.guide_tour_styles');
  if (addColumn(db, 'local_shops', 'guide_line_id', "TEXT NOT NULL DEFAULT ''")) applied.push('local_shops.guide_line_id');
  if (addColumn(db, 'local_shops', 'guide_meeting_point', "TEXT NOT NULL DEFAULT ''")) applied.push('local_shops.guide_meeting_point');
  if (addColumn(db, 'local_shops', 'guide_status', "TEXT NOT NULL DEFAULT 'not_required'")) applied.push('local_shops.guide_status');
  if (addColumn(db, 'local_shops', 'guide_reviewed_at', 'TEXT')) applied.push('local_shops.guide_reviewed_at');
  if (addColumn(db, 'local_shops', 'guide_reviewed_by', 'TEXT')) applied.push('local_shops.guide_reviewed_by');
  db.exec(`
    CREATE TABLE IF NOT EXISTS local_guide_documents (
      id TEXT PRIMARY KEY,
      shop_id TEXT NOT NULL UNIQUE REFERENCES local_shops(id) ON DELETE CASCADE,
      mime_type TEXT NOT NULL CHECK(mime_type IN ('image/jpeg','image/png','image/webp')),
      bytes BLOB NOT NULL,
      uploaded_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS local_guide_profile_photos (
      id TEXT PRIMARY KEY,
      shop_id TEXT NOT NULL UNIQUE REFERENCES local_shops(id) ON DELETE CASCADE,
      mime_type TEXT NOT NULL CHECK(mime_type IN ('image/jpeg','image/png','image/webp')),
      bytes BLOB NOT NULL,
      uploaded_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_local_shops_guides ON local_shops(service_type, guide_status, active, area_key);
  `);
  const shopCoordinateColumns = db
    .prepare("SELECT name, \"notnull\" AS nn FROM pragma_table_info('local_shops')")
    .all() as unknown as { name: string; nn: number }[];
  if (shopCoordinateColumns.some((c) => ((c.name === 'lat' || c.name === 'lng') && c.nn === 1) || c.name === 'guide_license_number')) {
    // Guides are area-based profiles. They do not have a fixed point, and
    // giving them a fabricated pin would imply a meeting location they did
    // not provide. Rebuild this table to make coordinates genuinely nullable;
    // its reviews, images and private license documents keep their FKs by name.
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec(`
      BEGIN;
      CREATE TABLE local_shops_rebuilt (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        area_key TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        lat REAL CHECK(lat IS NULL OR lat BETWEEN -90 AND 90),
        lng REAL CHECK(lng IS NULL OR lng BETWEEN -180 AND 180),
        phone TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        opening_hours TEXT NOT NULL DEFAULT '',
        amenities TEXT NOT NULL DEFAULT '',
        active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        service_type TEXT NOT NULL DEFAULT 'business',
        guide_languages TEXT NOT NULL DEFAULT '',
        guide_skills TEXT NOT NULL DEFAULT '[]',
        guide_tour_styles TEXT NOT NULL DEFAULT '[]',
        guide_line_id TEXT NOT NULL DEFAULT '',
        guide_meeting_point TEXT NOT NULL DEFAULT '',
        guide_status TEXT NOT NULL DEFAULT 'not_required',
        guide_reviewed_at TEXT,
        guide_reviewed_by TEXT
      );
      INSERT INTO local_shops_rebuilt
        (id,owner_id,name,category,area_key,description,address,lat,lng,phone,email,opening_hours,amenities,active,created_at,updated_at,service_type,guide_languages,guide_skills,guide_tour_styles,guide_line_id,guide_meeting_point,guide_status,guide_reviewed_at,guide_reviewed_by)
      SELECT id,owner_id,name,category,area_key,description,address,lat,lng,phone,email,opening_hours,amenities,active,created_at,updated_at,service_type,guide_languages,guide_skills,guide_tour_styles,guide_line_id,guide_meeting_point,guide_status,guide_reviewed_at,guide_reviewed_by
      FROM local_shops;
      DROP TABLE local_shops;
      ALTER TABLE local_shops_rebuilt RENAME TO local_shops;
      CREATE INDEX idx_local_shops_area ON local_shops(area_key, active, category);
      CREATE INDEX idx_local_shops_owner ON local_shops(owner_id);
      CREATE INDEX idx_local_shops_guides ON local_shops(service_type, guide_status, active, area_key);
      COMMIT;
    `);
    db.exec('PRAGMA foreign_keys = ON');
    applied.push('local_shops.lat/lng nullable');
  }
  /*
    LINE, for every kind of business rather than only a guide. AFTER the
    rebuild above, which recreates `local_shops` from a fixed column list and
    would drop a column added before it.

    `guide_line_id` held the same thing and was written for guides alone, which
    is backwards on this island: a noodle shop or a bike-rental answers LINE
    far more reliably than it answers the phone, and a contact field only one
    category could fill left the rest nowhere to put the handle their customers
    actually use.

    The old column keeps its rows and is backfilled into the new one, so a
    guide who typed an ID last month still has it. Nothing writes
    `guide_line_id` after this; the console's guide page reads `line_id` under
    the old alias.
  */
  if (addColumn(db, 'local_shops', 'line_id', "TEXT NOT NULL DEFAULT ''")) {
    applied.push('local_shops.line_id');
    db.exec("UPDATE local_shops SET line_id = guide_line_id WHERE line_id = '' AND guide_line_id <> ''");
  }
  applied.push('local_guide_documents');
  applied.push('local_guide_profile_photos');
  applied.push('local_shops');
  applied.push('user_accounts');

  /*
    Signing in with LINE (line-auth.ts).

    A fourth credential pointing at the SAME `users.id` as a device key, an
    email and a link code, so a traveller who signs in with LINE on a new
    phone finds the points they already earned.

    One row per LINE account, and the row holds nothing but the opaque `sub`.
    No display name, no picture, no email - this server collects the least it
    can, and a login is no reason to start collecting more.

    `sub` is the primary key, so one LINE account cannot quietly end up on two
    travellers. The reverse is allowed: a traveller may have a device key, an
    email AND a LINE account, which is the whole point.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS line_identities (
      line_sub   TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_line_identities_user ON line_identities(user_id);
  `);
  applied.push('line_identities');

  /*
    -- What a place's picture IS (#169) ----------------------------------

    `places` carried four photograph columns - url, credit, licence, source -
    and the app had grown two more facts about a picture that none of them
    could hold: whether it is a photograph or a venue's own LOGO, and, for a
    logo, the colour its own field is.

    Neither is cosmetic. `creditWord()` reads `kind` to decide between
    "photographed by" and "logo of", and crediting a logo to a photographer
    is a false statement about a real business. `fitsWhole()` reads it to fit
    a logo inside the frame instead of cropping it to fill one, which on
    Badminton@Sinthani's mark cuts the venue's name off its own logo. Both
    live in `apps/mobile/src/api/photos.ts`.

    The seed has carried both since the venue was added; the DATABASE had
    nowhere to put them, so `repo.ts` could not send them and every logo came
    out of the API dressed as a photograph.

    Columns only. The values travel the way every other place photograph does
    - `seed-area.ts --area <key> --photos` - and writing a second UPDATE here
    would be a second source of truth for the same four-and-now-six fields.
  */
  if (hasTable(db, 'places')) {
    if (addColumn(db, 'places', 'photo_kind', 'TEXT')) applied.push('places.photo_kind');
    if (addColumn(db, 'places', 'photo_backdrop', 'TEXT')) applied.push('places.photo_backdrop');
  }

  /*
    -- Community feed -------------------------------------------------------

    A shared feed for travellers and operators. Posts, reactions, comments
    and share acknowledgements are server records rather than client-side
    counters, so every device sees the same conversation. Media bytes live
    with the post for the same deployment reason as story blobs: a rolling
    deploy must not keep a row whose file disappeared with the old machine.
  */
  if (!hasTable(db, 'community_posts')) {
    db.exec(`
      CREATE TABLE community_posts (
        id          TEXT PRIMARY KEY,
        author_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        body        TEXT NOT NULL DEFAULT '',
        media_mime  TEXT,
        media_bytes BLOB,
        share_count INTEGER NOT NULL DEFAULT 0 CHECK(share_count >= 0),
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL,
        hidden_at   TEXT,
        CHECK(length(trim(body)) > 0 OR media_bytes IS NOT NULL),
        CHECK((media_mime IS NULL) = (media_bytes IS NULL))
      );
      CREATE INDEX idx_community_posts_page ON community_posts(created_at DESC, id DESC)
        WHERE hidden_at IS NULL;

      CREATE TABLE community_likes (
        post_id    TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY(post_id, user_id)
      );
      CREATE INDEX idx_community_likes_user ON community_likes(user_id, created_at DESC);

      CREATE TABLE community_comments (
        id         TEXT PRIMARY KEY,
        post_id    TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
        author_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        body       TEXT NOT NULL CHECK(length(trim(body)) > 0),
        created_at TEXT NOT NULL,
        hidden_at  TEXT
      );
      CREATE INDEX idx_community_comments_post ON community_comments(post_id, created_at, id)
        WHERE hidden_at IS NULL;
    `);
    applied.push('community_posts', 'community_likes', 'community_comments');
  }

  /*
    Where the data came from.

    An import replays a whole database into this one through `/admin/import`
    (see `import-service.ts`). That has to be allowed to take MANY requests -
    63 tables, chunked - while still refusing to run against a live database,
    and "is `users` empty" cannot answer both: it is true before the first
    batch and false before the second.

    So an import says it has started, and the guard asks whether one is in
    progress rather than whether the database is untouched. `PRAGMA
    user_version` would have been the cheap place to keep that, and Durable
    Object SQLite refuses it - `not authorized: SQLITE_AUTH`, measured - so it
    is a row.

    It is worth having for its own sake either way: this database will one day
    be somewhere else, and a row saying when its contents arrived and from
    where is the kind of provenance this product asks of everything else.
  */
  if (!hasTable(db, 'import_runs')) {
    db.exec(`
      CREATE TABLE import_runs (
        id            TEXT PRIMARY KEY,
        started_at    TEXT NOT NULL,
        finished_at   TEXT,
        -- When a batch last landed, and how many have. An import that was
        -- abandoned halfway must not leave the door open for ever, so the
        -- guard refuses a run that has gone quiet; see importBlockers.
        last_batch_at TEXT,
        batches       INTEGER NOT NULL DEFAULT 0,
        note          TEXT
      );
    `);
    applied.push('import_runs');
  }

  /*
    -- Take back the prototype-only account scores --------------------------

    Older builds defaulted `grantOpeningBalance` to 1,240 Green and 320 Trip,
    so a newly registered person's profile claimed points and EXP they had
    never earned. The default is 0 now, and the grants those builds wrote have
    to come back off the accounts that got them.

    THIS TAKES THEM BACK AS A REVERSAL, NOT A DELETION, and takes back only
    what is still held.

    The first version subtracted the whole grant from the wallet under
    MAX(0, ...) and deleted the ledger rows. It broke on the one account shape
    that matters most here: somebody given 1,240 Green who SPENT 1,200 of it
    ended with a wallet of 0 against a ledger summing to -1,200 - a voucher
    purchase with nothing it was ever paid from, which is exactly the number a
    traveller cannot account for and exactly what the ledger exists to
    prevent. The clamp was load-bearing, because `wallets` declares
    CHECK (green_points >= 0) and the subtraction would otherwise abort the
    migration; what it actually did was hide the gap it had opened.

    A spent point cannot be un-given - the voucher was issued. So this takes
    back MIN(granted, still held), which is the same amount `applyMovement`
    would allow, since it refuses any debit that would put a balance below
    zero, and it records the take-back as a `reversal:` row the way
    `reverseMovement` does. The wallet still equals what its own ledger
    explains, afterwards as before, and the history reads truthfully: you were
    given 1,240, you spent 1,200, we withdrew the 40 that were left.

    EXP moves the same way and for the same reason. `wallets.exp` is
    documented MONOTONIC - "nothing in the codebase may subtract from it" -
    with a reversal as the one sanctioned exception, because a reversal row
    takes back the EXP it gave. Reducing EXP with no row at all, as the first
    version did, is the unsanctioned form of this very operation.

    `reversal:<source_ref>` is UNIQUE, so the reversal row is its own record
    of having run: a grant that already has one is skipped, and migrating
    twice takes nothing back twice. The grant row is left in place, because it
    happened.

    ORDER MATTERS, because there is no transaction to lean on. `migrate` is
    never called inside one, and it also runs against Durable Object storage,
    where explicit BEGIN/COMMIT is not available. So the reversal row is
    written BEFORE the wallet is debited: a crash in that window leaves a
    traveller holding points we meant to take back, which the UNIQUE key then
    makes permanent - whereas debiting first would let the next startup take
    the same points a second time. Of the two, erring toward the traveller is
    the one to pick.

    Only the exact source-ref shape `grantOpeningBalance` emits is matched, so
    an unrelated adjustment that merely contains the word "opening" is left
    alone.
  */
  const openingShowcaseConfigured = ['CHIVAGO_OPENING_TRIP', 'CHIVAGO_OPENING_GREEN']
    .some((name) => Number(process.env[name] ?? 0) > 0);

  /*
    A deployment that deliberately opted into a showcase balance is left
    alone. Reversing a grant the operator has just configured would zero their
    demo at the next restart with no error to explain it, and the environment
    variable exists to say "I want these points to be here". fly.toml sets
    both to 0, so the pilot takes the cleanup.
  */
  if (hasTable(db, 'ledger') && hasTable(db, 'wallets')
      && hasColumn(db, 'wallets', 'trip_points') && hasColumn(db, 'wallets', 'exp')
      && !openingShowcaseConfigured) {
    const grants = db.prepare(
      `SELECT user_id, label, host, amount, currency, exp, source_ref FROM ledger
        WHERE (source_ref LIKE 'opening:green:%' OR source_ref LIKE 'opening:trip:%')
          AND amount > 0
          AND NOT EXISTS (
            SELECT 1 FROM ledger undo WHERE undo.source_ref = 'reversal:' || ledger.source_ref
          )
        ORDER BY source_ref`,
    ).all() as unknown as {
      user_id: string; label: string; host: string;
      amount: number; currency: string; exp: number; source_ref: string;
    }[];

    // Re-read per grant rather than joining the wallet into the query above:
    // an account can hold both a Trip and a Green grant, and the second one
    // must see the EXP the first has already taken back or it can drive
    // `exp` below zero and abort the migration on the CHECK.
    const walletOf = db.prepare(
      'SELECT trip_points, green_points, exp FROM wallets WHERE user_id = ?',
    );
    const writeReversal = db.prepare(
      `INSERT INTO ledger (id, user_id, label, occurred_at, host, amount, currency, exp, kind, source_ref)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'adjustment', ?)`,
    );
    let reversals = 0;

    for (const grant of grants) {
      const wallet = walletOf.get(grant.user_id) as unknown as
        { trip_points: number; green_points: number; exp: number } | undefined;
      if (!wallet) continue;

      const column = grant.currency === 'trip' ? 'trip_points' : 'green_points';
      const held = grant.currency === 'trip' ? wallet.trip_points : wallet.green_points;
      const amount = Math.min(grant.amount, held);
      const exp = Math.min(grant.exp, wallet.exp);
      // Nothing left to take back: the grant was spent down to zero, and a
      // reversal of nothing is a row that says nothing.
      if (amount <= 0 && exp <= 0) continue;

      const sourceRef = `reversal:${grant.source_ref}`;
      writeReversal.run(sourceRef, grant.user_id, `${grant.label} — prototype balance removed`,
        new Date().toISOString(), grant.host, -amount, grant.currency, -exp, sourceRef);
      db.prepare(`UPDATE wallets SET ${column} = ${column} - ?, exp = exp - ? WHERE user_id = ?`)
        .run(amount, exp, grant.user_id);
      reversals += 1;
    }

    if (reversals > 0) applied.push('reverse prototype opening balances');
  }

  /* Global administration: credentials, reversible moderation and a complete audit trail. */
  if (addColumn(db, 'hosts', 'console_username', 'TEXT')) applied.push('hosts.console_username');
  if (addColumn(db, 'places', 'admin_hidden_at', 'TEXT')) applied.push('places.admin_hidden_at');
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_hosts_console_username
      ON hosts(lower(console_username)) WHERE console_username IS NOT NULL;
    CREATE TABLE IF NOT EXISTS admin_user_status (
      user_id       TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      disabled_at   TEXT,
      updated_by    TEXT NOT NULL REFERENCES hosts(id),
      updated_at    TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS admin_inventory_grants (
      id            TEXT PRIMARY KEY,
      user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_key      TEXT NOT NULL,
      item_kind     TEXT NOT NULL CHECK(item_kind IN ('spirit','costume')),
      rarity        TEXT NOT NULL CHECK(rarity IN ('common','uncommon','rare','mythic')),
      note          TEXT NOT NULL,
      granted_by    TEXT NOT NULL REFERENCES hosts(id),
      created_at    TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_admin_inventory_user ON admin_inventory_grants(user_id,created_at DESC);
    CREATE TABLE IF NOT EXISTS admin_audit_log (
      id            TEXT PRIMARY KEY,
      admin_host_id TEXT NOT NULL REFERENCES hosts(id),
      action        TEXT NOT NULL,
      target_type   TEXT NOT NULL,
      target_id     TEXT NOT NULL,
      details_json  TEXT NOT NULL,
      created_at    TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_admin_audit_at ON admin_audit_log(created_at DESC);
  `);

  /* Chivar Bot context: isolated by user and durable across devices. */
  if (!hasTable(db, 'concierge_conversations')) {
    db.exec(`
      CREATE TABLE concierge_conversations (
        id           TEXT PRIMARY KEY,
        user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        area_key     TEXT NOT NULL,
        context_json TEXT NOT NULL,
        created_at   TEXT NOT NULL,
        updated_at   TEXT NOT NULL
      );
      CREATE INDEX idx_concierge_user_recent
        ON concierge_conversations(user_id,area_key,updated_at DESC);
      CREATE TABLE concierge_messages (
        id              TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL REFERENCES concierge_conversations(id) ON DELETE CASCADE,
        role            TEXT NOT NULL CHECK(role IN ('user','assistant')),
        content         TEXT NOT NULL,
        created_at      TEXT NOT NULL
      );
      CREATE INDEX idx_concierge_messages
        ON concierge_messages(conversation_id,created_at,id);
    `);
    applied.push('concierge_conversations', 'concierge_messages');
  }

  /*
    What a shop is told about itself, stored as a daily rollup.

    Every paid tier sells "สถิติร้าน", and until now the platform produced a
    profile view every time a tourist opened a shop and discarded it.

    A ROW PER EVENT is the obvious shape and the wrong one here. Every table in
    this pilot lives inside ONE Durable Object, and a SQLite-backed object stops
    accepting writes - all writes, for the whole platform - at 10 GB. An event
    log grows without a ceiling inside a database that has one. This keeps at
    most three rows per shop per day however busy the day gets: 100 shops for a
    year is on the order of a hundred thousand rows, which is nothing.

    It also records no viewer. A shop needs to know how many, never who, and
    the column that would answer "who" is the one we would have to justify
    holding. There isn't one.
  */
  if (!hasTable(db, 'local_shop_daily_stats')) {
    db.exec(`
      CREATE TABLE local_shop_daily_stats (
        shop_id TEXT NOT NULL REFERENCES local_shops(id) ON DELETE CASCADE,
        day     TEXT NOT NULL,
        kind    TEXT NOT NULL CHECK(kind IN ('view','phone','route','line')),
        count   INTEGER NOT NULL DEFAULT 0 CHECK(count >= 0),
        PRIMARY KEY (shop_id, day, kind)
      );
    `);
    applied.push('local_shop_daily_stats');
  }
  /*
    Counting taps on LINE, the same as taps on the phone number.

    The CHECK above names the kinds, so adding one means rebuilding the table -
    there is no ALTER for a CHECK in SQLite. It is three columns and a counter,
    and every row survives the copy.

    Leaving it out was the alternative, and it is worse than it sounds: the
    owner's panel would show "Call taps 0" beside a LINE button that half their
    customers had pressed, which is not a missing number but a wrong one.
  */
  const statsKinds = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='local_shop_daily_stats'")
    .get() as { sql?: string } | undefined;
  if (statsKinds?.sql && !statsKinds.sql.includes("'line'")) {
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec(`
      BEGIN;
      CREATE TABLE local_shop_daily_stats_rebuilt (
        shop_id TEXT NOT NULL REFERENCES local_shops(id) ON DELETE CASCADE,
        day     TEXT NOT NULL,
        kind    TEXT NOT NULL CHECK(kind IN ('view','phone','route','line')),
        count   INTEGER NOT NULL DEFAULT 0 CHECK(count >= 0),
        PRIMARY KEY (shop_id, day, kind)
      );
      INSERT INTO local_shop_daily_stats_rebuilt (shop_id, day, kind, count)
        SELECT shop_id, day, kind, count FROM local_shop_daily_stats;
      DROP TABLE local_shop_daily_stats;
      ALTER TABLE local_shop_daily_stats_rebuilt RENAME TO local_shop_daily_stats;
      COMMIT;
    `);
    db.exec('PRAGMA foreign_keys = ON');
    applied.push('local_shop_daily_stats.line');
  }

  /* One fixed-size bucket protects the shared Groq credential across users. */
  if (!hasTable(db, 'concierge_provider_quota')) {
    db.exec(`
      CREATE TABLE concierge_provider_quota (
        provider          TEXT PRIMARY KEY,
        window_started_at INTEGER NOT NULL,
        used              INTEGER NOT NULL CHECK(used >= 0)
      );
    `);
    applied.push('concierge_provider_quota');
  }

  /*
    PHOTOGRAPHS LEAVE THE DATABASE.

    The whole platform is one Durable Object with a 10 GB ceiling, and when it
    fills, SQLITE_FULL stops every write on the island - check-ins, quests,
    SOS - not just the table that grew. A photograph is the one row that can
    be five megabytes, so these three tables were the fastest road there.

    `storage_key` names the object in R2 that holds the bytes. A row that has
    one keeps an EMPTY blob in `bytes`: the column is NOT NULL, and lifting
    that would mean rebuilding the table, which copies every photograph once
    more inside the very object this exists to relieve. ADD COLUMN copies
    nothing.

    A row with no key is from before the move and is still served from
    `bytes`. `media-store.ts` moves those a few megabytes at a time from the
    alarm, and the partial index below is how it finds them without reading
    every row on every pass - rows read are what Durable Objects bill.
  */
  for (const table of ['local_shop_media', 'local_guide_profile_photos', 'local_guide_documents']) {
    if (!hasColumn(db, table, 'storage_key')) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN storage_key TEXT`);
      applied.push(`${table}.storage_key`);
    }
  }

  /*
    WHAT HAS LEFT THE DATABASE MUST LEAVE THE OBJECT STORE.

    A review picture somebody deleted, a guide's licence that was replaced:
    under PDPA those have to go, and there are more ways to remove a row than
    there are routes - replacing a cover, deleting a shop, deleting an account,
    and every ON DELETE CASCADE behind them. Route code sees only its own
    deletes. A trigger sees all of them, and writes the key here in the same
    transaction as the delete, so a key cannot be lost between the two. The
    alarm then removes the object and the row.
  */
  if (!hasTable(db, 'media_deletions')) {
    db.exec(`
      CREATE TABLE media_deletions (
        key       TEXT PRIMARY KEY,
        queued_at TEXT NOT NULL
      );
    `);
    applied.push('media_deletions');
  }
  /*
    COMMUNITY POSTS AND PARTY PHOTOGRAPHS LEAVE THE DATABASE TOO, and they are
    the worse half of the problem the note above describes.

    A shop photograph is capped at 5 MB and the island has a fixed number of
    shops. `community_posts.media_bytes` is capped at 25 MB and is written by
    TRAVELLERS, of whom there is no fixed number - so at the worst case the
    whole 10 GB ceiling is 410 posts. Nothing else in this schema can fill the
    object that fast, and when it fills SQLITE_FULL stops every write on the
    island: check-ins, quests, points, reviews, and the SOS alert.
    `parties.photo_bytes` is the same shape, smaller.

    THE KEY COLUMN IS NAMED PER TABLE. The three shop tables were written
    together and say `storage_key`; these two keep their bytes beside a
    `media_mime` and a `photo_mime`, so their key columns match their own
    neighbours instead. The same names live in `MEDIA_TABLES` in
    media-store.ts, repeated here because a migration may not import a module
    that could change under it.
  */
  for (const [table, keyCol] of [
    ['local_shop_media', 'storage_key'],
    ['local_guide_profile_photos', 'storage_key'],
    ['local_guide_documents', 'storage_key'],
    ['community_posts', 'media_storage_key'],
    ['parties', 'photo_storage_key'],
  ] as const) {
    if (hasTable(db, table) && addColumn(db, table, keyCol, 'TEXT')) {
      applied.push(`${table}.${keyCol}`);
    }
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS ${table}_queues_deleted_media
        AFTER DELETE ON ${table} WHEN old.${keyCol} IS NOT NULL
        BEGIN INSERT OR IGNORE INTO media_deletions(key, queued_at) VALUES (old.${keyCol}, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')); END;
      CREATE TRIGGER IF NOT EXISTS ${table}_queues_replaced_media
        AFTER UPDATE OF ${keyCol} ON ${table} WHEN old.${keyCol} IS NOT NULL AND old.${keyCol} IS NOT new.${keyCol}
        BEGIN INSERT OR IGNORE INTO media_deletions(key, queued_at) VALUES (old.${keyCol}, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')); END;
      CREATE INDEX IF NOT EXISTS idx_${table}_unmoved ON ${table}(id) WHERE ${keyCol} IS NULL;
    `);
  }

  /*
    Proof photographs, which the loop above missed. Their key is
    `proof_files.storage_path`, and a proof row goes by CASCADE when its
    traveller deletes their account - so without this the account went and
    the photographs stayed in R2, which is the opposite of what the privacy
    policy says. Found 19 November 2026 (account-deletion.test.ts). Rows from
    before the blob store hold a filesystem path instead of a key; deleting a
    key that does not exist is a no-op, so those drain harmlessly.
  */
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS proof_files_queues_deleted_media
      AFTER DELETE ON proof_files
      BEGIN INSERT OR IGNORE INTO media_deletions(key, queued_at) VALUES (old.storage_path, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')); END;
  `);

  /*
    Signing in with Google: google-auth.ts and google-identity.ts. The same
    shape as line_identities - Google's subject id and the traveller it names,
    nothing else. No email and no name, because the sign-in asks Google for
    `openid` only and a column for something we never receive is a column
    somebody would one day fill.
  */
  if (!hasTable(db, 'google_identities')) {
    db.exec(`
      CREATE TABLE google_identities (
        google_sub TEXT PRIMARY KEY,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_google_identities_user ON google_identities(user_id);
    `);
    applied.push('google_identities');
  }

  /*
    One-time invitations for verifiers (host-invite-service.ts). Only the
    token's hash is kept; used_at and used_by say who accepted it and when.
  */
  if (!hasTable(db, 'host_invites')) {
    db.exec(`
      CREATE TABLE host_invites (
        token_hash  TEXT PRIMARY KEY,
        host_id     TEXT NOT NULL,
        host_name   TEXT NOT NULL,
        host_type   TEXT NOT NULL,
        quest_ids   TEXT NOT NULL,
        created_at  TEXT NOT NULL,
        expires_at  TEXT NOT NULL,
        used_at     TEXT,
        used_by     TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_host_invites_host ON host_invites(host_id);
    `);
    applied.push('host_invites');
  }

  /*
    The 2026 community targets, sized to the pilot instead of the design.

    The design's 3,000 kg, 1,620 hours, 1,000 people, 50 activities and 1,500
    trees were drawn for a full Samui season. The pilot reached 21 active
    people in its first ten weeks and has six weeks of 2026 left, so those
    bars would sit at 0% all year. COMMUNITY_TARGETS_2026 is what six weeks
    of Ko Sichang and the campuses can do; trees go, because no planting
    partner exists yet and a target nobody can work toward is not a plan.

    A data correction in a migration, like the opening-balance reversal above,
    and guarded the same way: a row is changed only while it still holds the
    design's own number. A target an operator has since set is theirs and is
    never overwritten, and a second run finds nothing to change.
  */
  if (hasTable(db, 'community_metrics')) {
    let changed = 0;
    for (const [key, placeholder, target] of COMMUNITY_TARGETS_2026) {
      changed += Number(db.prepare(
        'UPDATE community_metrics SET target = ? WHERE key = ? AND year = 2026 AND target = ?',
      ).run(target, key, placeholder).changes);
    }
    changed += Number(db.prepare(
      "DELETE FROM community_metrics WHERE key = 'treesPlanted' AND year = 2026 AND target = 1500",
    ).run().changes);
    if (changed > 0) applied.push('community targets sized to the pilot');
  }

  /*
    A reward belongs to a shop on the island (shop-reward-service.ts).

    Nullable, because every offer seeded before this - the partner offers and
    the examples - belongs to no shop in the app and is settled the old way.
    ON DELETE CASCADE is deliberately absent: a shop deleted after a traveller
    spent points on its reward must not take the voucher's offer row with it.
    The listing hides a reward whose shop is gone or offline instead.
  */
  if (hasTable(db, 'offers') && addColumn(db, 'offers', 'shop_id', 'TEXT')) {
    db.exec('CREATE INDEX IF NOT EXISTS idx_offers_shop ON offers(shop_id) WHERE shop_id IS NOT NULL');
    applied.push('offers.shop_id');
  }

  /*
    WHAT THE PHOTOGRAPH SAYS ABOUT ITSELF (photo-forensics.ts).

    `proof_files.lat`, `.lng` and `.taken_at` are what the CLIENT sent in the
    `meta` field beside the upload. That is the only way to get EXIF off a
    phone that re-encodes, and it is also a plain JSON field a tampered client
    fills in freely - and every check in `review-service.ts` was reading it.

    These columns hold what the server read out of the stored bytes instead.
    They are nullable because most honest photographs arrive stripped, and
    because nothing backfills the proofs already reviewed: a NULL means "not
    read", which the checks report as unknown rather than as a finding.
  */
  if (hasTable(db, 'proof_files') && addColumn(db, 'proof_files', 'sha256', 'TEXT')) {
    addColumn(db, 'proof_files', 'exif_moment', 'TEXT');
    addColumn(db, 'proof_files', 'exif_taken_at', 'TEXT');
    addColumn(db, 'proof_files', 'exif_lat', 'REAL');
    addColumn(db, 'proof_files', 'exif_lng', 'REAL');
    addColumn(db, 'proof_files', 'camera', 'TEXT');
    // The two ways one photograph is recognised again: the same bytes, or the
    // same camera recording the same moment after a re-save.
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_proof_files_sha ON proof_files(sha256) WHERE sha256 IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_proof_files_moment ON proof_files(camera, exif_moment) WHERE camera IS NOT NULL;
    `);
    applied.push('proof_files.fingerprint');
  }

  /*
    Activities a host writes (host-quest-service.ts). A draft lives here
    and nowhere else; the row in `quests` is made when a reviewer from another
    host approves it, with the same id.
  */
  if (!hasTable(db, 'host_quests')) {
    db.exec(`
      CREATE TABLE host_quests (
        id               TEXT PRIMARY KEY,
        host_id          TEXT NOT NULL REFERENCES hosts(id),
        area             TEXT NOT NULL,
        status           TEXT NOT NULL CHECK (status IN ('draft','submitted','returned','published','closed')),
        name_en          TEXT NOT NULL,
        name_th          TEXT NOT NULL,
        where_en         TEXT NOT NULL,
        where_th         TEXT NOT NULL,
        minutes          INTEGER NOT NULL,
        reward_points    INTEGER NOT NULL CHECK (reward_points >= 0),
        reward_currency  TEXT NOT NULL CHECK (reward_currency IN ('trip','green')),
        lat              REAL NOT NULL,
        lng              REAL NOT NULL,
        radius_m         INTEGER NOT NULL,
        seats            INTEGER NOT NULL CHECK (seats > 0),
        starts_at        TEXT NOT NULL,
        ends_at          TEXT NOT NULL,
        written_by       TEXT,
        submitted_at     TEXT,
        reviewed_by_host TEXT REFERENCES hosts(id),
        reviewed_by      TEXT,
        reviewed_at      TEXT,
        return_reason    TEXT,
        closed_at        TEXT,
        created_at       TEXT NOT NULL,
        updated_at       TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_host_quests_host ON host_quests(host_id);
      CREATE INDEX IF NOT EXISTS idx_host_quests_waiting ON host_quests(submitted_at) WHERE status = 'submitted';
    `);
    applied.push('host_quests');
  }

  /*
    Which area a host may write activities for. NULL, which is every host
    until the team says otherwise (the ADMIN page, or POST
    /internal/host-campus): a hotel is a host too, and it does not run a
    university's programme or an island's. Named when only a campus could be
    one; Ko Sichang is in it too now.
  */
  if (hasTable(db, 'hosts') && addColumn(db, 'hosts', 'campus', 'TEXT')) applied.push('hosts.campus');

  /*
    What happens at a host's activity and what to bring. A name and a meeting
    point were all a visitor could read. Nullable: it is the organiser's to
    say, and the ones already written said nothing.
  */
  if (addColumn(db, 'host_quests', 'about_en', 'TEXT')) {
    addColumn(db, 'host_quests', 'about_th', 'TEXT');
    applied.push('host_quests.about');
  }

  /*
    A self-declared faculty and year (student-service.ts). One row a person,
    gone with the account, and no student number: nothing here could check one.
  */
  if (!hasTable(db, 'student_profiles')) {
    db.exec(`
      CREATE TABLE student_profiles (
        user_id         TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        university      TEXT NOT NULL,
        faculty         TEXT NOT NULL,
        year            TEXT NOT NULL,
        consent_version TEXT NOT NULL,
        consented_at    TEXT NOT NULL
      );
    `);
    applied.push('student_profiles');
  }

  /*
    Food court queue reports.
    -------------------------
    The same answer as the bus sightings above, to the same shape of problem.
    docs/65 gets a wait in minutes from each stall's own kitchen queue in
    สั่งก่อน - but on 26 November 2026 สั่งก่อน lists one shop, its own example,
    so no stall in this court reports anything. The question "is it worth
    walking over yet" does not need a kitchen; it needs somebody already
    standing there.

    `level` is one of three words, never a number of minutes: a person cannot
    measure the minutes of a queue, and a number here would compete with the
    one the kitchen measures. See packages/core/src/canteen-queue.ts, where
    every sentence says who reported it and how long ago.

    ON DELETE CASCADE for the reason the sightings have it: a report is
    something a PERSON did, and `DELETE /profile` leans on these keys.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS canteen_queue_reports (
      id       TEXT PRIMARY KEY,
      user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      place_id TEXT NOT NULL,
      level    TEXT NOT NULL CHECK (level IN ('none','short','long')),
      at       TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_canteen_place_at ON canteen_queue_reports(place_id, at DESC);
    CREATE INDEX IF NOT EXISTS idx_canteen_user_at ON canteen_queue_reports(user_id, place_id, at DESC);
  `);
  applied.push('canteen_queue_reports');

  /*
    Every drift run we have ever seen.
    -----------------------------------
    WITHOUT THIS, `calibrated: false` CAN NEVER CHANGE, and not for want of
    cleanups. A run is published as one file,
    `apps/mobile/public/islands/koh-sichang.drift.json`, and the next run
    overwrites it: one file, one commit, no archive anywhere. So a cleanup on
    the 5th of December can never be compared with the prediction that was
    standing on the 5th of December, because by the 6th that prediction does
    not exist. Calibration is not blocked on evidence alone - it is blocked on
    having kept the thing the evidence was supposed to test.

    `issued` is the natural key with `model`, because that pair IS the run.
    Seeing the same file twice is the normal case - the console reads it on
    every page load - so the insert is OR IGNORE and costs nothing.

    `segments` is the whole per-segment answer as published JSON rather than a
    table of its own. It is forty-three numbers that are only ever read
    together, with the run, and a run is immutable once issued: there is
    nothing to query across and nothing to update.

    NO USER DATA IS IN HERE AT ALL. It is a weather statement about the sea.
    That matters for what may leave the building later: a run plus a
    per-segment weight is a calibration set, and it carries no photograph and
    nobody's identity.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS drift_runs (
      model      TEXT NOT NULL,
      issued     TEXT NOT NULL,
      window_h   REAL NOT NULL,
      seeding    TEXT,
      source     TEXT NOT NULL,
      segments   TEXT NOT NULL,
      first_seen TEXT NOT NULL,
      PRIMARY KEY (model, issued)
    );
    CREATE INDEX IF NOT EXISTS idx_drift_runs_issued ON drift_runs(issued DESC);
  `);
  applied.push('drift_runs');

  /*
    Debris reports and the cases they become.
    -----------------------------------------
    A traveller photographs rubbish that washed up and answers three questions;
    packages/core/src/debris-report.ts decides whether that is a new case, one
    more pair of eyes on an open case, or something to send back.

    TWO TABLES BECAUSE THEY ARE TWO THINGS. A report is something a PERSON did
    and goes with them (`ON DELETE CASCADE`, which `DELETE /profile` leans on).
    A case is the municipality's record of a pile - where, since when, what
    became of it - and carries nobody's identity, so it outlives the reports
    that opened it.

    `lat`/`lng` on the case are the FIRST report's, never an average: an
    officer walks to a point somebody stood on, not to the middle of four.

    `photo_path` is NULL exactly when the report was sent back. A photograph we
    refuse is a photograph we do not keep; the row stays so the triage board
    can count what it turned away, and so the sender can see why. A row that
    goes - with its account, usually - queues its photograph for the alarm
    that drains `media_deletions`, as `proof_files` does: the cascade removes
    rows, never bytes.

    `number` is UNIQUE so two cases racing for the same month's next number
    fail loudly rather than share one.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS debris_cases (
      id             TEXT PRIMARY KEY,
      number         TEXT NOT NULL UNIQUE,
      area           TEXT NOT NULL,
      lat            REAL NOT NULL,
      lng            REAL NOT NULL,
      status         TEXT NOT NULL DEFAULT 'open'
                     CHECK (status IN ('open','assigned','closed','dismissed')),
      opened_at      TEXT NOT NULL,
      last_report_at TEXT NOT NULL,
      -- A case opened for what a part-collection left behind: the case it came
      -- from, and the signal it carries over until somebody reports it afresh.
      follow_up_of      TEXT REFERENCES debris_cases(id),
      carried_amount    TEXT CHECK (carried_amount IN ('bag','pile','strand')),
      carried_access    TEXT CHECK (carried_access IN ('walk','climb','boat_only')),
      carried_reporters INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_debris_cases_open ON debris_cases(area, status, last_report_at DESC);

    CREATE TABLE IF NOT EXISTS debris_reports (
      id            TEXT PRIMARY KEY,
      user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      case_id       TEXT REFERENCES debris_cases(id),
      lat           REAL NOT NULL,
      lng           REAL NOT NULL,
      accuracy_m    REAL,
      taken_at      TEXT NOT NULL,
      submitted_at  TEXT NOT NULL,
      kinds         TEXT NOT NULL,
      amount        TEXT NOT NULL CHECK (amount IN ('bag','pile','strand')),
      access        TEXT NOT NULL CHECK (access IN ('walk','climb','boat_only')),
      verdict       TEXT NOT NULL CHECK (verdict IN ('opened','merged','rejected')),
      reject_reason TEXT CHECK (reject_reason IN ('mocked','outside_area','stale')),
      photo_path    TEXT,
      photo_mime    TEXT,
      CHECK ((verdict = 'rejected') = (case_id IS NULL)),
      CHECK ((verdict = 'rejected') = (photo_path IS NULL))
    );
    CREATE INDEX IF NOT EXISTS idx_debris_reports_case ON debris_reports(case_id);
    CREATE INDEX IF NOT EXISTS idx_debris_reports_user ON debris_reports(user_id, submitted_at DESC);

    CREATE TRIGGER IF NOT EXISTS debris_reports_queue_deleted_photo
      AFTER DELETE ON debris_reports
      WHEN old.photo_path IS NOT NULL
      BEGIN INSERT OR IGNORE INTO media_deletions(key, queued_at) VALUES (old.photo_path, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')); END;
  `);
  applied.push('debris_reports');

  /*
    What an officer decided about a debris case, and who.
    ---------------------------------------------------------
    The desk suggests an order and never gives one; the officer who knows the
    beach decides. So every decision is a row: which, by whom (the name the
    console session carries), when, and the words they gave. A dismissal must
    carry words - the reporter is shown that their case was closed, and "no
    reason" is not something to show them.

    Append-only. A decision is changed by a later decision, never by editing
    the earlier one, so the record of what was decided stays what was decided.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS debris_case_events (
      id       TEXT PRIMARY KEY,
      case_id  TEXT NOT NULL REFERENCES debris_cases(id) ON DELETE CASCADE,
      at       TEXT NOT NULL,
      actor    TEXT NOT NULL,
      action   TEXT NOT NULL CHECK (action IN ('assigned','dismissed','closed')),
      note     TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_debris_case_events_case ON debris_case_events(case_id, at);
  `);
  applied.push('debris_case_events');

  /*
    What came off the beach when a debris case was closed (board F7).
    -----------------------------------------------------------------
    One row a case, written once, by the officer who weighed it. `weight_kg`
    is the one number in this whole flow that came off a scale, so it is
    required and positive. `found_kinds` is what was really there, kept beside
    what the reporters said, so the island learns how well a traveller's
    report matches the beach.

    A part-collection closes THIS case with what was carried away and opens a
    new one for what is left (`follow_up_case_id`), rather than leaving a case
    "closed" with rubbish still on the sand: a case closed while the rubbish
    is still there makes every number after it a lie.

    The after photograph is the desk's, like the reporters', and queues itself
    for deletion with the row.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS debris_collections (
      case_id           TEXT PRIMARY KEY REFERENCES debris_cases(id) ON DELETE CASCADE,
      at                TEXT NOT NULL,
      actor             TEXT NOT NULL,
      weight_kg         REAL NOT NULL CHECK (weight_kg > 0),
      found_kinds       TEXT NOT NULL,
      outcome           TEXT NOT NULL CHECK (outcome IN ('all','partial')),
      follow_up_case_id TEXT REFERENCES debris_cases(id),
      after_photo_path  TEXT,
      after_photo_mime  TEXT,
      CHECK ((outcome = 'partial') = (follow_up_case_id IS NOT NULL))
    );
    CREATE TRIGGER IF NOT EXISTS debris_collections_queue_deleted_photo
      AFTER DELETE ON debris_collections
      WHEN old.after_photo_path IS NOT NULL
      BEGIN INSERT OR IGNORE INTO media_deletions(key, queued_at) VALUES (old.after_photo_path, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')); END;
  `);
  applied.push('debris_collections');

  /*
    Accommodation partner workspace.
    --------------------------------
    A public `listings` row is only the traveller-facing doorway. The property,
    room types, rate plans and dated availability are different facts with
    different lifetimes, so they live separately. A draft creates no listing;
    publishing validates the whole graph and then creates or updates one.
  */
  if (!hasTable(db, 'accommodation_properties')) {
    db.exec(`
      CREATE TABLE accommodation_properties (
        id TEXT PRIMARY KEY,
        operator_id TEXT NOT NULL REFERENCES hosts(id),
        listing_id TEXT UNIQUE REFERENCES listings(id),
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
        name_th TEXT NOT NULL,
        name_en TEXT NOT NULL,
        property_type TEXT NOT NULL CHECK (property_type IN ('hotel','resort','hostel','villa','apartment','guesthouse')),
        description_th TEXT NOT NULL DEFAULT '',
        description_en TEXT NOT NULL DEFAULT '',
        country TEXT NOT NULL DEFAULT 'Thailand',
        province TEXT NOT NULL DEFAULT '',
        district TEXT NOT NULL DEFAULT '',
        subdistrict TEXT NOT NULL DEFAULT '',
        address_line TEXT NOT NULL DEFAULT '',
        postal_code TEXT NOT NULL DEFAULT '',
        lat REAL,
        lng REAL,
        phone TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        website TEXT NOT NULL DEFAULT '',
        check_in_from TEXT NOT NULL DEFAULT '14:00',
        check_in_until TEXT NOT NULL DEFAULT '23:00',
        check_out_until TEXT NOT NULL DEFAULT '12:00',
        staff_languages TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        published_at TEXT,
        CHECK ((lat IS NULL AND lng IS NULL) OR (lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180))
      );
      CREATE INDEX idx_accommodation_properties_operator ON accommodation_properties(operator_id, updated_at DESC);

      CREATE TABLE accommodation_property_amenities (
        property_id TEXT NOT NULL REFERENCES accommodation_properties(id) ON DELETE CASCADE,
        amenity_key TEXT NOT NULL,
        PRIMARY KEY (property_id, amenity_key)
      );
      CREATE TABLE accommodation_property_photos (
        id TEXT PRIMARY KEY,
        property_id TEXT NOT NULL REFERENCES accommodation_properties(id) ON DELETE CASCADE,
        source_url TEXT NOT NULL,
        category TEXT NOT NULL CHECK (category IN ('exterior','lobby','pool','restaurant','other')),
        alt_text TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX idx_accommodation_property_photos ON accommodation_property_photos(property_id, sort_order);

      CREATE TABLE accommodation_room_types (
        id TEXT PRIMARY KEY,
        property_id TEXT NOT NULL REFERENCES accommodation_properties(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        internal_name TEXT NOT NULL DEFAULT '',
        external_code TEXT NOT NULL DEFAULT '',
        total_rooms INTEGER NOT NULL CHECK (total_rooms > 0),
        room_count_verified INTEGER NOT NULL DEFAULT 1 CHECK (room_count_verified IN (0,1)),
        min_rate_thb INTEGER CHECK (min_rate_thb IS NULL OR min_rate_thb >= 0),
        max_rate_thb INTEGER CHECK (max_rate_thb IS NULL OR max_rate_thb >= min_rate_thb),
        max_adults INTEGER NOT NULL CHECK (max_adults > 0),
        max_children INTEGER NOT NULL DEFAULT 0 CHECK (max_children >= 0),
        free_children INTEGER NOT NULL DEFAULT 0 CHECK (free_children BETWEEN 0 AND max_children),
        extra_bed_allowed INTEGER NOT NULL DEFAULT 0 CHECK (extra_bed_allowed IN (0,1)),
        max_extra_beds INTEGER NOT NULL DEFAULT 0 CHECK (max_extra_beds >= 0),
        baby_cot_allowed INTEGER NOT NULL DEFAULT 0 CHECK (baby_cot_allowed IN (0,1)),
        size_sqm REAL CHECK (size_sqm IS NULL OR size_sqm > 0),
        bathrooms INTEGER NOT NULL DEFAULT 1 CHECK (bathrooms > 0),
        bed_type TEXT NOT NULL,
        bed_count INTEGER NOT NULL DEFAULT 1 CHECK (bed_count > 0),
        view_name TEXT NOT NULL DEFAULT '',
        balcony INTEGER NOT NULL DEFAULT 0 CHECK (balcony IN (0,1)),
        living_room INTEGER NOT NULL DEFAULT 0 CHECK (living_room IN (0,1)),
        kitchen INTEGER NOT NULL DEFAULT 0 CHECK (kitchen IN (0,1)),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
        created_at TEXT NOT NULL
      );
      CREATE INDEX idx_accommodation_room_types_property ON accommodation_room_types(property_id);
      CREATE TABLE accommodation_room_amenities (
        room_type_id TEXT NOT NULL REFERENCES accommodation_room_types(id) ON DELETE CASCADE,
        amenity_key TEXT NOT NULL,
        PRIMARY KEY (room_type_id, amenity_key)
      );
      CREATE TABLE accommodation_room_photos (
        id TEXT PRIMARY KEY,
        room_type_id TEXT NOT NULL REFERENCES accommodation_room_types(id) ON DELETE CASCADE,
        source_url TEXT NOT NULL,
        category TEXT NOT NULL CHECK (category IN ('wide','bed','bathroom','view','amenity','other')),
        alt_text TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX idx_accommodation_room_photos ON accommodation_room_photos(room_type_id, sort_order);

      CREATE TABLE accommodation_rate_plans (
        id TEXT PRIMARY KEY,
        property_id TEXT NOT NULL REFERENCES accommodation_properties(id) ON DELETE CASCADE,
        room_type_id TEXT NOT NULL REFERENCES accommodation_room_types(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        breakfast_included INTEGER NOT NULL DEFAULT 0 CHECK (breakfast_included IN (0,1)),
        included_guests INTEGER NOT NULL CHECK (included_guests > 0),
        cancellation_policy TEXT NOT NULL,
        payment_policy TEXT NOT NULL,
        min_advance_days INTEGER NOT NULL DEFAULT 0 CHECK (min_advance_days >= 0),
        max_advance_days INTEGER CHECK (max_advance_days IS NULL OR max_advance_days >= min_advance_days),
        min_nights INTEGER NOT NULL DEFAULT 1 CHECK (min_nights > 0),
        max_nights INTEGER CHECK (max_nights IS NULL OR max_nights >= min_nights),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
        created_at TEXT NOT NULL
      );
      CREATE INDEX idx_accommodation_rate_plans_room ON accommodation_rate_plans(room_type_id);

      CREATE TABLE accommodation_inventory (
        room_type_id TEXT NOT NULL REFERENCES accommodation_room_types(id) ON DELETE CASCADE,
        stay_date TEXT NOT NULL,
        rooms_for_sale INTEGER NOT NULL CHECK (rooms_for_sale >= 0),
        rooms_booked INTEGER NOT NULL DEFAULT 0 CHECK (rooms_booked >= 0),
        rooms_closed INTEGER NOT NULL DEFAULT 0 CHECK (rooms_closed >= 0),
        stop_sell INTEGER NOT NULL DEFAULT 0 CHECK (stop_sell IN (0,1)),
        min_stay INTEGER NOT NULL DEFAULT 1 CHECK (min_stay > 0),
        max_stay INTEGER CHECK (max_stay IS NULL OR max_stay >= min_stay),
        closed_to_arrival INTEGER NOT NULL DEFAULT 0 CHECK (closed_to_arrival IN (0,1)),
        closed_to_departure INTEGER NOT NULL DEFAULT 0 CHECK (closed_to_departure IN (0,1)),
        PRIMARY KEY (room_type_id, stay_date)
      );
      CREATE INDEX idx_accommodation_inventory_date ON accommodation_inventory(stay_date, room_type_id);
      CREATE TABLE accommodation_room_rates (
        rate_plan_id TEXT NOT NULL REFERENCES accommodation_rate_plans(id) ON DELETE CASCADE,
        stay_date TEXT NOT NULL,
        price_thb INTEGER NOT NULL CHECK (price_thb >= 0),
        PRIMARY KEY (rate_plan_id, stay_date)
      );
      CREATE INDEX idx_accommodation_room_rates_date ON accommodation_room_rates(stay_date, rate_plan_id);

      CREATE TABLE accommodation_policies (
        property_id TEXT PRIMARY KEY REFERENCES accommodation_properties(id) ON DELETE CASCADE,
        cancellation TEXT NOT NULL,
        payment TEXT NOT NULL,
        children TEXT NOT NULL,
        extra_bed TEXT NOT NULL,
        pets TEXT NOT NULL,
        smoking TEXT NOT NULL,
        deposit TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    applied.push('accommodation_partner_workspace');
  }

  if (hasTable(db, 'accommodation_room_types') && addColumn(
    db,
    'accommodation_room_types',
    'room_count_verified',
    'INTEGER NOT NULL DEFAULT 1 CHECK (room_count_verified IN (0,1))',
  )) applied.push('accommodation_room_count_verification');

  /*
    A map business and its accommodation workspace used to be two unrelated
    public records.  The explicit link is what lets a tap on a hotel card open
    its room catalogue without guessing from a name.  `catalog_visible` is
    deliberately separate from `status='published'`: a sourced catalogue may
    show real room facts while rates and physical inventory remain unavailable.
  */
  if (hasTable(db, 'accommodation_properties') && hasTable(db, 'local_shops')
    && !hasTable(db, 'accommodation_catalog_links')) {
    db.exec(`
      CREATE TABLE accommodation_catalog_links (
        shop_id TEXT PRIMARY KEY REFERENCES local_shops(id) ON DELETE CASCADE,
        property_id TEXT NOT NULL UNIQUE REFERENCES accommodation_properties(id) ON DELETE CASCADE,
        catalog_visible INTEGER NOT NULL DEFAULT 0 CHECK (catalog_visible IN (0,1)),
        linked_at TEXT NOT NULL
      );
      CREATE INDEX idx_accommodation_catalog_property
        ON accommodation_catalog_links(property_id, catalog_visible);
    `);
    applied.push('accommodation_catalog_links');
  }

  /*
    Direct accommodation reservations and the occupancy calendar.
    -------------------------------------------------------------
    This is intentionally separate from `bookings`: that older table records
    a completed outcome after an inquiry, while this table allocates physical
    rooms for future dates. Cancellation is a state transition, never a row
    deletion, so the operator keeps an auditable history and availability can
    be recalculated without losing what happened.
  */
  if (hasTable(db, 'accommodation_properties') && !hasTable(db, 'accommodation_reservations')) {
    db.exec(`
      CREATE TABLE accommodation_reservations (
        id TEXT PRIMARY KEY,
        property_id TEXT NOT NULL REFERENCES accommodation_properties(id) ON DELETE CASCADE,
        room_type_id TEXT NOT NULL REFERENCES accommodation_room_types(id),
        guest_name TEXT NOT NULL,
        guest_phone TEXT NOT NULL DEFAULT '',
        room_number TEXT NOT NULL DEFAULT '',
        check_in_date TEXT NOT NULL,
        check_out_date TEXT NOT NULL,
        adults INTEGER NOT NULL CHECK (adults > 0),
        children INTEGER NOT NULL DEFAULT 0 CHECK (children >= 0),
        rooms INTEGER NOT NULL DEFAULT 1 CHECK (rooms > 0),
        status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','cancelled')),
        source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','inquiry')),
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        cancelled_at TEXT,
        cancelled_by TEXT REFERENCES hosts(id),
        CHECK (check_out_date > check_in_date),
        CHECK ((status = 'confirmed' AND cancelled_at IS NULL AND cancelled_by IS NULL)
          OR (status = 'cancelled' AND cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL))
      );
      CREATE INDEX idx_accommodation_reservations_property_dates
        ON accommodation_reservations(property_id, check_in_date, check_out_date, status);
      CREATE INDEX idx_accommodation_reservations_room_dates
        ON accommodation_reservations(room_type_id, check_in_date, check_out_date, status);
    `);
    applied.push('accommodation_reservations');
  }

  if (addColumn(db, 'accommodation_reservations', 'room_number', "TEXT NOT NULL DEFAULT ''")) {
    applied.push('accommodation_reservations.room_number');
  }

  /*
    What an operator says about a listing beyond its title and price (UX
    review item 4): one photograph, how long, when it leaves, what comes with
    it, and how many it takes. Every column is nullable because every fact is
    optional, and a null is "not said", never a default. listing-details.ts
    checks each value; these columns only hold what it let through.

    The photograph's key queues for deletion when it is replaced or its
    listing goes, exactly as the shop media above.
  */
  if (hasTable(db, 'listings')) {
    for (const [column, definition] of [
      ['photo_key', 'TEXT'],
      ['duration_minutes', 'INTEGER'],
      ['departs_at', 'TEXT'],
      ['includes_en', 'TEXT'],
      ['includes_th', 'TEXT'],
      ['max_party', 'INTEGER'],
    ] as const) {
      if (addColumn(db, 'listings', column, definition)) applied.push(`listings.${column}`);
    }
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS listings_queues_deleted_photo
        AFTER DELETE ON listings WHEN old.photo_key IS NOT NULL
        BEGIN INSERT OR IGNORE INTO media_deletions(key, queued_at) VALUES (old.photo_key, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')); END;
      CREATE TRIGGER IF NOT EXISTS listings_queues_replaced_photo
        AFTER UPDATE OF photo_key ON listings WHEN old.photo_key IS NOT NULL AND old.photo_key IS NOT new.photo_key
        BEGIN INSERT OR IGNORE INTO media_deletions(key, queued_at) VALUES (old.photo_key, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')); END;
      CREATE INDEX IF NOT EXISTS idx_listings_photo_key ON listings(photo_key) WHERE photo_key IS NOT NULL;
    `);
  }

  /*
    A seat held on something that leaves at a time. CHV-30, and CHV-28 later.
    ---------------------------------------------------------------------
    ONE TABLE, BECAUSE THE SPRINT PLAN COUNTED THREE BOOKING ENGINES IN THE
    BACKLOG (docs/85 §1: CHV-28 a guide, CHV-30 a boat, CHV-31 both at once)
    and they are the same engine with different cargo. Written as three they
    would be three tables that cancel in three different ways, and the first
    traveller to cancel half a package would find out which. `resource_kind`
    is the seam the guide plugs into without a fourth.

    This is NOT `accommodation_reservations`, which allocates a physical room
    across a RANGE of dates, and not `bookings`, which records a completed
    stay a commission may be billed on. This one holds capacity on a single
    departure. Three different facts, three tables - the comment above the
    accommodation table makes the same distinction for the same reason.

    `was_counted` IS THE HONEST COLUMN. Nobody has published how many people
    the Si Racha boats take (packages/core/src/boat.ts), so most of these
    rows are a request passed to an operator, not a seat anybody counted. It
    records what was true WHEN THE ROW WAS WRITTEN: the day an operator
    finally states a capacity, yesterday's requests must not quietly become
    reservations somebody is relying on.

    A CANCELLATION IS A STATE CHANGE AND CANNOT BE TAKEN BACK, which is the
    one rule all three tables share - `bookings` puts it in a trigger for the
    same reason it is in one here, because a service can be bypassed and a
    hand-edited row is exactly when this matters.

    ON DELETE CASCADE through `users`: a hold is something a person did, and
    `DELETE /profile` leans on these keys.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS seat_holds (
      id            TEXT PRIMARY KEY,
      resource_kind TEXT NOT NULL CHECK (resource_kind IN ('boat','guide')),
      resource_id   TEXT NOT NULL,
      user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      -- The island's date and the stated departure, not an instant: the
      -- sailing is "07:30 on the 19th" to everybody who sells or rides it.
      depart_date   TEXT NOT NULL,
      depart_time   TEXT NOT NULL,
      seats         INTEGER NOT NULL CHECK (seats > 0),
      was_counted   INTEGER NOT NULL CHECK (was_counted IN (0, 1)),
      status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'cancelled')),
      created_at    TEXT NOT NULL,
      cancelled_at  TEXT,
      cancelled_by  TEXT CHECK (cancelled_by IS NULL OR cancelled_by IN ('traveller', 'operator')),
      CHECK ((status = 'open' AND cancelled_at IS NULL AND cancelled_by IS NULL)
        OR (status = 'cancelled' AND cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL))
    );
    CREATE INDEX IF NOT EXISTS idx_seat_holds_departure
      ON seat_holds(resource_kind, resource_id, depart_date, depart_time, status);
    CREATE INDEX IF NOT EXISTS idx_seat_holds_traveller
      ON seat_holds(user_id, created_at DESC);

    CREATE TRIGGER IF NOT EXISTS seat_holds_cancellation_is_set_once
      BEFORE UPDATE OF cancelled_at ON seat_holds
      WHEN OLD.cancelled_at IS NOT NULL AND OLD.cancelled_at IS NOT NEW.cancelled_at
      BEGIN SELECT RAISE(ABORT, 'a cancellation cannot be taken back'); END;

    CREATE TRIGGER IF NOT EXISTS seat_holds_departure_is_written_once
      BEFORE UPDATE ON seat_holds
      WHEN OLD.resource_kind IS NOT NEW.resource_kind
        OR OLD.resource_id IS NOT NEW.resource_id
        OR OLD.depart_date IS NOT NEW.depart_date
        OR OLD.depart_time IS NOT NEW.depart_time
        OR OLD.seats IS NOT NEW.seats
        OR OLD.was_counted IS NOT NEW.was_counted
      BEGIN SELECT RAISE(ABORT, 'which sailing, how many seats and whether they were counted are written once'); END;
  `);
  applied.push('seat_holds');

  /*
    Boat runs for the cases nobody can walk to. CHV-36.
    ---------------------------------------------------------
    TWO TABLES, because a run and a case are not the same thing and the
    relationship between them changes: a case joins a run, may come off it
    again before the boat goes, and the run itself may never happen.

    A RUN IS A NOTE OF AN ARRANGEMENT, NOT AN ORDER THIS APP GAVE. So the
    columns that matter are the human ones - `boat_name` as the officer was
    given it, `arranged_by` as the person who made the call. `operator_id`
    is nullable and stays null until that boat is one somebody has surveyed
    into BOAT_OPERATORS; the app never fills it in by guessing from a name.

    `landing_pier_id` and `landing_name` are the same pair in the other
    direction: the pier when the place is one we have surveyed, the words
    otherwise, and neither when nobody has said yet. The CHECK keeps them
    from both being set, which would leave two answers to one question.

    CANCELLING IS NOT LANDING, and the difference is the whole point of
    keeping them apart. A landed run took the rubbish away, so its cases are
    closed. A cancelled run means the boat never came and the rubbish is
    still on that beach, so its cases go back on the waiting list - a
    cancellation that quietly closed them would erase a real pile from the
    island's record.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS debris_boat_runs (
      id              TEXT PRIMARY KEY,
      area            TEXT NOT NULL,
      planned_for     TEXT NOT NULL,
      boat_name       TEXT NOT NULL,
      operator_id     TEXT,
      said_by         TEXT NOT NULL CHECK (said_by IN ('officer','operator')),
      read_on         TEXT NOT NULL,
      landing_pier_id TEXT,
      landing_name    TEXT NOT NULL DEFAULT '',
      arranged_by     TEXT NOT NULL,
      status          TEXT NOT NULL DEFAULT 'planned'
                      CHECK (status IN ('planned','landed','cancelled')),
      opened_at       TEXT NOT NULL,
      -- Set together, and only when the boat actually landed.
      landed_at       TEXT,
      landed_by       TEXT,
      weight_kg       REAL,
      -- Set together, and only when the run was called off. Words required:
      -- the officer who reads this next needs to know why no boat came.
      cancelled_at    TEXT,
      cancelled_by    TEXT,
      cancel_reason   TEXT,
      CHECK (NOT (landing_pier_id IS NOT NULL AND landing_name <> '')),
      CHECK ((status = 'landed') = (landed_at IS NOT NULL)),
      CHECK ((status = 'landed') = (weight_kg IS NOT NULL)),
      CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL)),
      CHECK ((status = 'cancelled') = (cancel_reason IS NOT NULL))
    );
    CREATE INDEX IF NOT EXISTS idx_debris_runs_area ON debris_boat_runs(area, status, planned_for DESC);

    CREATE TABLE IF NOT EXISTS debris_run_cases (
      id         TEXT PRIMARY KEY,
      run_id     TEXT NOT NULL REFERENCES debris_boat_runs(id) ON DELETE CASCADE,
      case_id    TEXT NOT NULL REFERENCES debris_cases(id),
      added_at   TEXT NOT NULL,
      added_by   TEXT NOT NULL,
      -- A case taken off a run is MARKED OFF, NOT DELETED. The desk's rule is
      -- that every decision is written down with the name of whoever made it,
      -- and deciding a pile is not going on Thursday's boat after all is one
      -- of those decisions. The debris_case_events table cannot hold it:
      -- its CHECK allows assigned, dismissed and closed, and none of those
      -- is what happened, so the trail for the boat half lives here.
      removed_at TEXT,
      removed_by TEXT,
      CHECK ((removed_at IS NULL) = (removed_by IS NULL))
    );
    CREATE INDEX IF NOT EXISTS idx_debris_run_cases_run ON debris_run_cases(run_id);
    -- One run at a time per case - but only counting the ones still on. A pile
    -- cannot be on two boats, and a desk showing it on both would send two
    -- crews to the same rock; a pile taken off Thursday's boat, though, must
    -- be free to go on Friday's.
    CREATE UNIQUE INDEX IF NOT EXISTS idx_debris_run_cases_one
      ON debris_run_cases(case_id) WHERE removed_at IS NULL;

    -- Which boat and who arranged it are written once. A run edited after
    -- the fact is a record of what somebody wishes had been arranged.
    CREATE TRIGGER IF NOT EXISTS debris_runs_arrangement_is_written_once
      BEFORE UPDATE ON debris_boat_runs
      WHEN OLD.boat_name IS NOT NEW.boat_name
        OR OLD.arranged_by IS NOT NEW.arranged_by
        OR OLD.planned_for IS NOT NEW.planned_for
      BEGIN SELECT RAISE(ABORT, 'which boat, who arranged it and for when are written once'); END;
  `);
  applied.push('debris_boat_runs');

  /*
    A body's beach-reward money, and whose money each reward was. CHV-35.
    ---------------------------------------------------------
    The ticket's reason is that a municipality funding this out of tourism tax
    has to show its finance people what the money did. Two gaps stopped it.

    WHOSE MONEY. A voucher recorded the shop and the price and not who paid,
    so no body could total its own spending. `vouchers.funded_by` closes that,
    and `quest_coupon_rewards.funded_by_org` is where it comes from when the
    coupon is issued. Nullable, because almost every voucher in this database
    is a traveller spending their own points at a shop and no body funded it -
    and a default would make that a lie rather than an absence.

    THE REWARD IS NOT FOR REPORTING. It hangs off a QUEST, which is work
    somebody did and a reviewer approved, and never off a debris report. The
    reporting screen promises "reporting earns no points, and that is why the
    municipality can trust it", with tests holding it; money that paid for
    reports would buy the island a stream of reports it could not use.

    THE BUDGET. `debris_reward_funds` is per body per island, the shape
    `org_sponsorships` already uses for a quest, down to `basis` - declared
    money and signed money are not the same money and the report says which.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS debris_reward_funds (
      org_id     TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
      area       TEXT NOT NULL,
      funded_thb INTEGER NOT NULL CHECK (funded_thb >= 0),
      basis      TEXT NOT NULL DEFAULT 'declared' CHECK (basis IN ('declared','signed')),
      started_at TEXT NOT NULL,
      created_by TEXT,
      PRIMARY KEY (org_id, area)
    );
    CREATE INDEX IF NOT EXISTS idx_debris_reward_funds_area ON debris_reward_funds(area);
  `);
  applied.push('debris_reward_funds');

  if (hasTable(db, 'vouchers') && addColumn(db, 'vouchers', 'funded_by', 'TEXT')) {
    applied.push('vouchers.funded_by');
  }
  if (hasTable(db, 'quest_coupon_rewards') && addColumn(db, 'quest_coupon_rewards', 'funded_by_org', 'TEXT')) {
    applied.push('quest_coupon_rewards.funded_by_org');
  }

  /*
    A boat and a bed, asked for as one trip. CHV-31.
    -----------------------------------------------------------------
    THE TABLE HOLDS A TIE AND NOTHING ELSE - two ids and a time. No price, no
    status of its own, no copy of either half's state. Everything a reader
    wants about a package is read from the halves, because a half can end
    with nobody touching the package: an operator who never answers expires
    the stay half by silence, and a stored `state` column would have been
    wrong from that moment on. `packages/core/src/trip-bundle.ts` derives it,
    the way `inquiryState` derives `expired`.

    NEITHER HALF IS CONDITIONAL ON THE OTHER, which is the ticket's own
    question (docs/85 §7: can half be cancelled?). There is no cascade from
    one half's cancellation to the other, deliberately: a hotel that declines
    must not silently release a seat on what may be the island's only
    crossing that day. Both halves keep their own door - `seat_holds.status`
    and the `inquiries` state machine - and this table never stands in one.

    FOREIGN KEYS RATHER THAN COPIED COLUMNS, so there is exactly one answer
    to "which sailing" and "which question". ON DELETE CASCADE through all
    three: the tie is something one person did, and `DELETE /profile` leans
    on `users` the same way `seat_holds` does.

    UNTYING IS A STATE CHANGE, not a deleted row - the rule `seat_holds` and
    `bookings` already share for anything somebody acted on. The two UNIQUE
    indexes are PARTIAL (`WHERE untied_at IS NULL`) so one hold is in at most
    one LIVE package while the history of earlier ties survives; a plain
    UNIQUE would have made untying and re-tying the same two halves
    impossible, and the only way to offer that would have been deleting the
    first row.
  */
  if (hasTable(db, 'seat_holds') && hasTable(db, 'inquiries')) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS trip_bundles (
        id         TEXT PRIMARY KEY,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        hold_id    TEXT NOT NULL REFERENCES seat_holds(id) ON DELETE CASCADE,
        inquiry_id TEXT NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        untied_at  TEXT
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_bundles_live_hold
        ON trip_bundles(hold_id) WHERE untied_at IS NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_bundles_live_inquiry
        ON trip_bundles(inquiry_id) WHERE untied_at IS NULL;
      CREATE INDEX IF NOT EXISTS idx_trip_bundles_traveller
        ON trip_bundles(user_id, created_at DESC);

      CREATE TRIGGER IF NOT EXISTS trip_bundles_untying_is_set_once
        BEFORE UPDATE OF untied_at ON trip_bundles
        WHEN OLD.untied_at IS NOT NULL AND OLD.untied_at IS NOT NEW.untied_at
        BEGIN SELECT RAISE(ABORT, 'a package that was untied is not tied again'); END;

      CREATE TRIGGER IF NOT EXISTS trip_bundles_halves_are_written_once
        BEFORE UPDATE ON trip_bundles
        WHEN OLD.user_id IS NOT NEW.user_id
          OR OLD.hold_id IS NOT NEW.hold_id
          OR OLD.inquiry_id IS NOT NEW.inquiry_id
        BEGIN SELECT RAISE(ABORT, 'which two halves a package ties are written once'); END;
    `);
    applied.push('trip_bundles');
  }

  /*
    -- Who buys what the island clears (CHV-33) ----------------------------

    A BUYER IS NOT AN OPERATOR, AND APPROVING ONE MINTS NOTHING. The table
    beside this one, `operator_applications`, ends in a `hosts` row and a
    console key because an approved operator answers travellers. A glass
    merchant in Si Racha answers nobody in this app: there is no key column
    here, no `host_id`, and no path from an approval to an account. What an
    approval buys is a phone number the debris desk may ring.

    A BUYER IS NOT A LISTING EITHER. No `kind` column drawn from
    `ListingKind`, no foreign key to `listings`, nothing a traveller-facing
    query could reach. The materials are `DebrisKind`, which is the island's
    own sorting, not the marketplace's.

    ONE PRICE A MATERIAL, ENFORCED BY THE KEY. `PRIMARY KEY (buyer_id, kind)`
    rather than a surrogate id: two prices for one material is no price,
    because whichever row is read first wins silently and the merchant never
    finds out which of the two we quoted.

    THE PRICE IS NULLABLE AND THE DATE IS NOT. "I will not quote over the
    phone" is a real answer and is held as NULL; "I will take it for nothing"
    is a different real answer and is held as 0. A price with no date is not
    a price at all, so `stated_on` is NOT NULL - see `buyerQuoteStanding`,
    which reads that date and lets a quote go quiet by itself rather than
    sitting there looking current forever.

    A REFUSAL CARRIES A REASON, as it does next door: a business that filled
    in a form is owed a sentence either way.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS scrap_buyer_applications (
      id            TEXT PRIMARY KEY,
      business_name TEXT NOT NULL,
      where_label   TEXT NOT NULL,
      contact_name  TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      contact_email TEXT,
      note          TEXT,
      state         TEXT NOT NULL DEFAULT 'pending'
        CHECK (state IN ('pending','approved','rejected')),
      submitted_at  TEXT NOT NULL,
      decided_at    TEXT,
      decided_by    TEXT,
      reason        TEXT,
      CHECK (state <> 'rejected' OR (reason IS NOT NULL AND trim(reason) <> '')),
      CHECK (state = 'pending' OR (decided_at IS NOT NULL AND decided_by IS NOT NULL))
    );
    CREATE TABLE IF NOT EXISTS scrap_buyer_quotes (
      buyer_id    TEXT NOT NULL REFERENCES scrap_buyer_applications(id) ON DELETE CASCADE,
      kind        TEXT NOT NULL
        CHECK (kind IN ('foam','net_rope','plastic_bottle','glass','wood_plant','general')),
      baht_per_kg REAL,
      stated_on   TEXT NOT NULL,
      PRIMARY KEY (buyer_id, kind),
      CHECK (baht_per_kg IS NULL OR baht_per_kg >= 0)
    );
    CREATE INDEX IF NOT EXISTS idx_scrap_buyer_applications_state
      ON scrap_buyer_applications(state, submitted_at);
    CREATE INDEX IF NOT EXISTS idx_scrap_buyer_quotes_kind
      ON scrap_buyer_quotes(kind);
    CREATE TRIGGER IF NOT EXISTS scrap_buyer_applications_leave_pending_once
      BEFORE UPDATE ON scrap_buyer_applications
      WHEN OLD.state <> 'pending'
      BEGIN SELECT RAISE(ABORT, 'an application that has been decided does not change again'); END;
  `);
  applied.push('scrap_buyer_applications');

  /*
    -- Clips --------------------------------------------------------------

    A CLIP IS A COMMUNITY POST, not a table of its own. Both are somebody's
    words and file with likes and comments under them, and two tables would be
    two places to hide a post from, two delete paths and two places to forget
    the second one. So the post gains what a clip needs: a cover, and a place.

    `cover_storage_key` has the same two triggers as `media_storage_key`
    above, so a deleted account takes its covers out of the object store too.

    `place_id` HAS NO FOREIGN KEY on purpose. It is a label an author chose;
    a place leaving the map must not be blocked by a clip, nor take it along.
    Every read joins and drops the label when the place is gone or hidden.

    `sound_key` is the song of ours a clip was filmed to. The song is in the
    film already. This is so that its composer can be named beside it, which
    is what the licence asks for (packages/core/src/songs.ts).

    A REPORT IS ONE PERSON'S, ONCE: the key says so, so pressing it ten times
    does not make ten people. It hides nothing from anybody else. An admin does
    that, and the console puts reported posts first.
  */
  if (addColumn(db, 'community_posts', 'cover_storage_key', 'TEXT')) applied.push('community_posts.cover_storage_key');
  if (addColumn(db, 'community_posts', 'place_id', 'TEXT')) applied.push('community_posts.place_id');
  if (addColumn(db, 'community_posts', 'sound_key', 'TEXT')) applied.push('community_posts.sound_key');
  if (!hasTable(db, 'community_saves')) applied.push('community_saves', 'community_follows', 'community_reports');
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS community_posts_queues_deleted_cover
      AFTER DELETE ON community_posts WHEN old.cover_storage_key IS NOT NULL
      BEGIN INSERT OR IGNORE INTO media_deletions(key, queued_at) VALUES (old.cover_storage_key, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')); END;
    CREATE TRIGGER IF NOT EXISTS community_posts_queues_replaced_cover
      AFTER UPDATE OF cover_storage_key ON community_posts
      WHEN old.cover_storage_key IS NOT NULL AND old.cover_storage_key IS NOT new.cover_storage_key
      BEGIN INSERT OR IGNORE INTO media_deletions(key, queued_at) VALUES (old.cover_storage_key, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')); END;
    CREATE INDEX IF NOT EXISTS idx_community_posts_author ON community_posts(author_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS community_saves (
      post_id    TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (post_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_community_saves_user ON community_saves(user_id);

    CREATE TABLE IF NOT EXISTS community_follows (
      author_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at  TEXT NOT NULL,
      PRIMARY KEY (author_id, follower_id),
      CHECK (author_id <> follower_id)
    );
    CREATE INDEX IF NOT EXISTS idx_community_follows_follower ON community_follows(follower_id);

    CREATE TABLE IF NOT EXISTS community_reports (
      post_id    TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason     TEXT NOT NULL CHECK (reason IN ('danger','harassment','privacy','nudity','copyright','spam','other')),
      created_at TEXT NOT NULL,
      PRIMARY KEY (post_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_community_reports_user ON community_reports(user_id);
  `);

  /*
    An Instagram account a traveller connected, and the Sparks sent to its
    story: instagram-account.ts and instagram-story.ts. The token is encrypted
    with a key this database does not hold, because a backup of it would
    otherwise be able to post to somebody's Instagram.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS instagram_accounts (
      user_id      TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      ig_user_id   TEXT NOT NULL,
      username     TEXT NOT NULL,
      token_sealed TEXT NOT NULL,
      expires_at   TEXT,
      connected_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS instagram_stories (
      post_id          TEXT PRIMARY KEY REFERENCES community_posts(id) ON DELETE CASCADE,
      user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      state            TEXT NOT NULL CHECK (state IN ('creating','processing','publishing','published','failed')),
      container_id     TEXT,
      problem          TEXT,
      started_at       TEXT NOT NULL,
      checked_at       TEXT NOT NULL,
      publish_tried_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_instagram_stories_user ON instagram_stories(user_id);
    CREATE INDEX IF NOT EXISTS idx_instagram_stories_open ON instagram_stories(checked_at)
      WHERE state IN ('creating','processing','publishing');
  `);

  /*
    ONE RESERVATION ROW FOR EVERY WAY A ROOM IS TAKEN.
    ---------------------------------------------------
    Before this, a stay confirmed through an inquiry lived in `bookings` and
    never touched this table, while the public availability query counted only
    `accommodation_inventory.rooms_booked` and so never saw the rows an
    operator typed at the desk. Both halves of the same mistake: a room could
    be sold twice and nothing in the system could tell.

    The rebuild is for the CHECK constraints, which SQLite cannot alter:

      source  gains 'traveller' - a booking made in the app, which is the
              whole point of the change.
      status  gains 'checked_in' and 'checked_out', so the front desk has a
              queue rather than a list that only knows "confirmed".
      cancelled_by  STOPS REFERENCING hosts(id). A traveller cancelling their
              own booking is not a host, and that foreign key made the one
              cancellation a guest is entitled to impossible to record. Who
              cancelled is now carried in `cancelled_by_role` beside the id.

    `reference` is what a guest reads out at the desk. Existing rows get one
    derived from the id rather than a new random value, so a reference printed
    before this migration still resolves afterwards.
  */
  if (hasTable(db, 'accommodation_reservations') && !(
    (db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='accommodation_reservations'")
      .get() as { sql?: string } | undefined)?.sql ?? ''
  ).includes('traveller')) {
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec(`
      BEGIN;
      CREATE TABLE accommodation_reservations_rebuilt (
        id TEXT PRIMARY KEY,
        property_id TEXT NOT NULL REFERENCES accommodation_properties(id) ON DELETE CASCADE,
        room_type_id TEXT NOT NULL REFERENCES accommodation_room_types(id),
        rate_plan_id TEXT REFERENCES accommodation_rate_plans(id),
        user_id TEXT,
        inquiry_id TEXT,
        reference TEXT NOT NULL,
        guest_name TEXT NOT NULL,
        guest_phone TEXT NOT NULL DEFAULT '',
        guest_email TEXT NOT NULL DEFAULT '',
        room_number TEXT NOT NULL DEFAULT '',
        check_in_date TEXT NOT NULL,
        check_out_date TEXT NOT NULL,
        adults INTEGER NOT NULL CHECK (adults > 0),
        children INTEGER NOT NULL DEFAULT 0 CHECK (children >= 0),
        rooms INTEGER NOT NULL DEFAULT 1 CHECK (rooms > 0),
        total_thb INTEGER CHECK (total_thb IS NULL OR total_thb >= 0),
        status TEXT NOT NULL DEFAULT 'confirmed'
          CHECK (status IN ('confirmed','checked_in','checked_out','cancelled')),
        source TEXT NOT NULL DEFAULT 'manual'
          CHECK (source IN ('manual','inquiry','traveller')),
        note TEXT NOT NULL DEFAULT '',
        cancelled_reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        checked_in_at TEXT,
        checked_out_at TEXT,
        cancelled_at TEXT,
        cancelled_by TEXT,
        cancelled_by_role TEXT CHECK (cancelled_by_role IN ('operator','traveller','system')),
        CHECK (check_out_date > check_in_date),
        -- Cancelled and only cancelled carries a cancellation.
        CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL)),
        CHECK ((status = 'cancelled') = (cancelled_by_role IS NOT NULL)),
        -- A stay cannot be checked out without having been checked in, and
        -- neither timestamp may appear on a status that has not reached it.
        CHECK ((checked_in_at IS NOT NULL) OR status NOT IN ('checked_in','checked_out')),
        CHECK ((checked_out_at IS NOT NULL) = (status = 'checked_out'))
      );
      INSERT INTO accommodation_reservations_rebuilt
        (id, property_id, room_type_id, reference, guest_name, guest_phone, room_number,
         check_in_date, check_out_date, adults, children, rooms, status, source, note,
         created_at, updated_at, cancelled_at, cancelled_by, cancelled_by_role)
        SELECT id, property_id, room_type_id,
               'CHV-' || UPPER(SUBSTR(REPLACE(id, '-', ''), 1, 6)),
               guest_name, guest_phone, room_number,
               check_in_date, check_out_date, adults, children, rooms, status, source, note,
               created_at, updated_at, cancelled_at, cancelled_by,
               CASE WHEN status = 'cancelled' THEN 'operator' ELSE NULL END
        FROM accommodation_reservations;
      DROP TABLE accommodation_reservations;
      ALTER TABLE accommodation_reservations_rebuilt RENAME TO accommodation_reservations;
      CREATE INDEX IF NOT EXISTS idx_accommodation_reservations_property_dates
        ON accommodation_reservations(property_id, check_in_date, check_out_date, status);
      CREATE INDEX IF NOT EXISTS idx_accommodation_reservations_room_dates
        ON accommodation_reservations(room_type_id, check_in_date, check_out_date, status);
      CREATE INDEX IF NOT EXISTS idx_accommodation_reservations_user
        ON accommodation_reservations(user_id, created_at DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_accommodation_reservations_reference
        ON accommodation_reservations(reference);
      COMMIT;
    `);
    db.exec('PRAGMA foreign_keys = ON');
    applied.push('accommodation_reservations.traveller_bookings');
  }

  /*
    THE HOLD, AND WHY A BOOKING IS NOT WRITTEN THE MOMENT SOMEBODY ASKS FOR IT.

    Between choosing a room and finishing payment there is a window in which
    the room must not be sold to anybody else, and must not yet count as sold
    to this traveller either - they may never pay. A hold is that window. It
    expires on a timestamp rather than being swept by a job, so a database
    that nobody has touched for a week still answers correctly: every query
    that counts holds counts only those with `expires_at` in the future.

    `status` outlives the window on purpose. An expired hold is kept, not
    deleted, because "they tried to book and the payment never landed" is a
    thing an operator will ask about.
  */
  if (hasTable(db, 'accommodation_properties') && !hasTable(db, 'accommodation_booking_holds')) {
    db.exec(`
      CREATE TABLE accommodation_booking_holds (
        id TEXT PRIMARY KEY,
        property_id TEXT NOT NULL REFERENCES accommodation_properties(id) ON DELETE CASCADE,
        room_type_id TEXT NOT NULL REFERENCES accommodation_room_types(id),
        rate_plan_id TEXT NOT NULL REFERENCES accommodation_rate_plans(id),
        user_id TEXT NOT NULL,
        guest_name TEXT NOT NULL,
        guest_phone TEXT NOT NULL DEFAULT '',
        guest_email TEXT NOT NULL DEFAULT '',
        check_in_date TEXT NOT NULL,
        check_out_date TEXT NOT NULL,
        adults INTEGER NOT NULL CHECK (adults > 0),
        children INTEGER NOT NULL DEFAULT 0 CHECK (children >= 0),
        rooms INTEGER NOT NULL DEFAULT 1 CHECK (rooms > 0),
        total_thb INTEGER NOT NULL CHECK (total_thb >= 0),
        note TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending','paid','expired','abandoned')),
        reservation_id TEXT REFERENCES accommodation_reservations(id),
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (check_out_date > check_in_date),
        CHECK ((status = 'paid') = (reservation_id IS NOT NULL))
      );
      CREATE INDEX idx_accommodation_holds_room
        ON accommodation_booking_holds(room_type_id, status, expires_at);
      CREATE INDEX idx_accommodation_holds_user
        ON accommodation_booking_holds(user_id, created_at DESC);
    `);
    applied.push('accommodation_booking_holds');
  }

  /*
    PAYMENTS, AND THE COLUMN THAT SAYS THIS ONE WAS NOT REAL.

    `demo` defaults to 1 and every payment this build can create sets it. No
    card number, bank credential or provider token is accepted anywhere in
    this codebase, and `accommodation-payment.ts` holds the one function that
    settles a payment - so the whole pretend-money surface is one file and one
    column, and a real provider would have to be added deliberately rather
    than arrived at by accident.

    The amount is stored on the payment as well as on the hold. A refund has
    to say what was actually taken, and the hold's total can be recalculated
    from rates that have since changed.
  */
  if (hasTable(db, 'accommodation_booking_holds') && !hasTable(db, 'accommodation_payments')) {
    db.exec(`
      CREATE TABLE accommodation_payments (
        id TEXT PRIMARY KEY,
        hold_id TEXT NOT NULL REFERENCES accommodation_booking_holds(id) ON DELETE CASCADE,
        method TEXT NOT NULL CHECK (method IN ('promptpay','card','cash_on_arrival')),
        amount_thb INTEGER NOT NULL CHECK (amount_thb >= 0),
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending','paid','failed','refunded')),
        reference TEXT NOT NULL,
        demo INTEGER NOT NULL DEFAULT 1 CHECK (demo IN (0,1)),
        failure_reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        paid_at TEXT,
        refunded_at TEXT,
        CHECK ((status = 'paid') = (paid_at IS NOT NULL)),
        CHECK (refunded_at IS NULL OR status = 'refunded')
      );
      CREATE INDEX idx_accommodation_payments_hold ON accommodation_payments(hold_id, created_at);
      CREATE UNIQUE INDEX idx_accommodation_payments_reference ON accommodation_payments(reference);
    `);
    applied.push('accommodation_payments');
  }

  /* A confirmed inquiry now allocates a real room; this is the link back. */
  if (hasTable(db, 'bookings')) {
    if (addColumn(db, 'bookings', 'reservation_id', 'TEXT')) {
      applied.push('bookings.reservation_id');
    }
  }


  /*
    THE ROOMS THEMSELVES, NOT THE TYPE.

    Up to here a room type carried only `total_rooms`, a count. That is all
    availability needs - selling the fourth of ten Deluxe rooms does not care
    which four - but it is not what a front desk works with. A desk says "301",
    and until now the only place a room number existed was a free-text box
    typed at check-in, which meant a hotel could not answer "which rooms do I
    have" from its own console.

    A unit is therefore optional detail, not a new requirement: a property that
    never lists one keeps working exactly as before, and availability still
    counts against `total_rooms`. What listing them buys is a desk that can
    pick a real room, and a number that can be taken out of service for a
    week without pretending the room does not exist.
  */
  if (!hasTable(db, 'accommodation_room_units')) {
    db.exec(`
      CREATE TABLE accommodation_room_units (
        id TEXT PRIMARY KEY,
        property_id TEXT NOT NULL REFERENCES accommodation_properties(id) ON DELETE CASCADE,
        room_type_id TEXT NOT NULL REFERENCES accommodation_room_types(id) ON DELETE CASCADE,
        /* What the desk and the guest both call it: 301, A-12, Villa 4. */
        room_number TEXT NOT NULL,
        floor TEXT NOT NULL DEFAULT '',
        /*
          out_of_service is a room that exists and cannot be slept in. It is
          deliberately NOT a deletion: a number that comes back after the
          plumbing is fixed should come back with its history, and a number
          that was deleted and retyped is a different room to anything that
          referenced it.
        */
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','out_of_service')),
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      /* One 301 per property. Two room types cannot both claim it. */
      CREATE UNIQUE INDEX accommodation_room_units_number
        ON accommodation_room_units(property_id, room_number);
      CREATE INDEX accommodation_room_units_type
        ON accommodation_room_units(room_type_id, status);
    `);
    applied.push('accommodation_room_units');
  }

  /*
    THE ROOM A GUEST IS ACTUALLY IN.

    `room_number` on a reservation is free text somebody types at the desk. It
    was never checked against the rooms the property listed, so 301 could be
    handed to two guests on the same night and nothing objected; the calendar
    could only ever say "three Standards left", never which three.

    These rows are the assignment proper: a reservation holds real units for
    its nights, and the code that writes them refuses an overlap. A ROW PER
    ROOM rather than a column on the reservation, because a booking of three
    rooms is one reservation holding three units.

    Assignment stays optional. A property that never lists a room number books
    exactly as before, against the room-type count; what listing them buys is
    a desk that can say Khun A is in 101 and have the system agree.
  */
  if (!hasTable(db, 'accommodation_reservation_rooms')) {
    db.exec(`
      CREATE TABLE accommodation_reservation_rooms (
        id TEXT PRIMARY KEY,
        reservation_id TEXT NOT NULL REFERENCES accommodation_reservations(id) ON DELETE CASCADE,
        room_unit_id TEXT NOT NULL REFERENCES accommodation_room_units(id) ON DELETE CASCADE,
        assigned_at TEXT NOT NULL
      );
      /* The same room cannot be put on the same booking twice. */
      CREATE UNIQUE INDEX accommodation_reservation_rooms_pair
        ON accommodation_reservation_rooms(reservation_id, room_unit_id);
      CREATE INDEX accommodation_reservation_rooms_unit
        ON accommodation_reservation_rooms(room_unit_id);
    `);
    applied.push('accommodation_reservation_rooms');
  }

  /*
    CLEAN OR DIRTY IS NOT THE SAME QUESTION AS IN SERVICE OR NOT.

    A room under repair is out for a week by somebody's decision. A room
    waiting for housekeeping is dirty for an hour by arithmetic - a guest
    checked out of it this morning. Folding both into one status would mean a
    checkout overwriting a maintenance flag, and the plumbing being forgotten.

    Dirty does not stop a room being SOLD, only handed over: tonight's arrival
    will find it made up. That is why this is not counted in availability.
  */
  if (hasTable(db, 'accommodation_room_units')
    && !hasColumn(db, 'accommodation_room_units', 'housekeeping')) {
    db.exec(`ALTER TABLE accommodation_room_units ADD COLUMN housekeeping TEXT NOT NULL
      DEFAULT 'ready' CHECK (housekeeping IN ('ready','cleaning'))`);
    applied.push('accommodation_room_units.housekeeping');
  }

  /*
    TWO STATUSES A FRONT DESK HAS AND THIS TABLE DID NOT.

    `pending` is a booking taken but not yet confirmed - a phone call holding a
    room until a transfer lands. It was previously written as `confirmed`,
    which told the desk a room was sold when it was only promised.

    `no_show` is the guest who never came. It was previously `cancelled`, which
    is wrong in the way that matters: a cancellation usually refunds and a
    no-show usually does not, and a month later nobody could tell the two
    apart. It occupies its nights exactly like a stay, because the room was
    held empty and the hotel lost it.
  */
  if (hasTable(db, 'accommodation_reservations') && !(
    (db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='accommodation_reservations'")
      .get() as { sql?: string } | undefined)?.sql ?? ''
  ).includes('no_show')) {
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec(`
      BEGIN;
      CREATE TABLE accommodation_reservations_rebuilt (
        id TEXT PRIMARY KEY,
        property_id TEXT NOT NULL REFERENCES accommodation_properties(id) ON DELETE CASCADE,
        room_type_id TEXT NOT NULL REFERENCES accommodation_room_types(id),
        rate_plan_id TEXT REFERENCES accommodation_rate_plans(id),
        user_id TEXT,
        inquiry_id TEXT,
        reference TEXT NOT NULL,
        guest_name TEXT NOT NULL,
        guest_phone TEXT NOT NULL DEFAULT '',
        guest_email TEXT NOT NULL DEFAULT '',
        room_number TEXT NOT NULL DEFAULT '',
        check_in_date TEXT NOT NULL,
        check_out_date TEXT NOT NULL,
        adults INTEGER NOT NULL CHECK (adults > 0),
        children INTEGER NOT NULL DEFAULT 0 CHECK (children >= 0),
        rooms INTEGER NOT NULL DEFAULT 1 CHECK (rooms > 0),
        total_thb INTEGER CHECK (total_thb IS NULL OR total_thb >= 0),
        status TEXT NOT NULL DEFAULT 'confirmed'
          CHECK (status IN ('pending','confirmed','checked_in','checked_out','cancelled','no_show')),
        source TEXT NOT NULL DEFAULT 'manual'
          CHECK (source IN ('manual','inquiry','traveller')),
        note TEXT NOT NULL DEFAULT '',
        cancelled_reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        confirmed_at TEXT,
        checked_in_at TEXT,
        checked_out_at TEXT,
        no_show_at TEXT,
        cancelled_at TEXT,
        cancelled_by TEXT,
        cancelled_by_role TEXT CHECK (cancelled_by_role IN ('operator','traveller','system')),
        CHECK (check_out_date > check_in_date),
        -- Cancelled and only cancelled carries a cancellation.
        CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL)),
        CHECK ((status = 'cancelled') = (cancelled_by_role IS NOT NULL)),
        -- A stay cannot be checked out without having been checked in, and
        -- neither timestamp may appear on a status that has not reached it.
        CHECK ((checked_in_at IS NOT NULL) OR status NOT IN ('checked_in','checked_out')),
        CHECK ((checked_out_at IS NOT NULL) = (status = 'checked_out')),
        -- A no-show is marked once, and only a no-show carries the mark.
        CHECK ((status = 'no_show') = (no_show_at IS NOT NULL))
      );
      INSERT INTO accommodation_reservations_rebuilt
        (id, property_id, room_type_id, rate_plan_id, user_id, inquiry_id, reference,
         guest_name, guest_phone, guest_email, room_number, check_in_date, check_out_date,
         adults, children, rooms, total_thb, status, source, note, cancelled_reason,
         created_at, updated_at, confirmed_at, checked_in_at, checked_out_at,
         cancelled_at, cancelled_by, cancelled_by_role)
        SELECT id, property_id, room_type_id, rate_plan_id, user_id, inquiry_id, reference,
               guest_name, guest_phone, guest_email, room_number, check_in_date, check_out_date,
               adults, children, rooms, total_thb, status, source, note, cancelled_reason,
               created_at, updated_at,
               /* Everything already in the table was confirmed when it was written. */
               CASE WHEN status = 'cancelled' THEN NULL ELSE created_at END,
               checked_in_at, checked_out_at,
               cancelled_at, cancelled_by, cancelled_by_role
        FROM accommodation_reservations;
      DROP TABLE accommodation_reservations;
      ALTER TABLE accommodation_reservations_rebuilt RENAME TO accommodation_reservations;
      CREATE INDEX IF NOT EXISTS idx_accommodation_reservations_property_dates
        ON accommodation_reservations(property_id, check_in_date, check_out_date, status);
      CREATE INDEX IF NOT EXISTS idx_accommodation_reservations_room_dates
        ON accommodation_reservations(room_type_id, check_in_date, check_out_date, status);
      CREATE INDEX IF NOT EXISTS idx_accommodation_reservations_user
        ON accommodation_reservations(user_id, created_at DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_accommodation_reservations_reference
        ON accommodation_reservations(reference);
      COMMIT;
    `);
    db.exec('PRAGMA foreign_keys = ON');
    applied.push('accommodation_reservations.pending_and_no_show');
  }

  /*
    A PAYMENT THAT IS NOT PART OF CHECKING OUT ONLINE.

    Every payment row used to hang off a booking hold, which only exists for
    the fifteen minutes somebody is paying in the app. A deposit taken over
    the phone, a balance settled in cash at departure and a refund issued a
    week later have no hold and never will, so they could not be recorded at
    all - which is why "partially paid" did not exist as a state.

    It is still derived rather than stored: what is paid is the sum of the
    paid rows, and comparing that to the total is the whole of it. A stored
    flag would be a second answer to a question the rows already answer, and
    the two would drift the first time a refund was recorded.
  */
  if (hasTable(db, 'accommodation_payments')
    && !hasColumn(db, 'accommodation_payments', 'reservation_id')) {
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec(`
      BEGIN;
      CREATE TABLE accommodation_payments_rebuilt (
        id TEXT PRIMARY KEY,
        /* Null for anything taken at the desk: there was no online checkout. */
        hold_id TEXT REFERENCES accommodation_booking_holds(id) ON DELETE CASCADE,
        /* Null only while an online payment is still in flight. */
        reservation_id TEXT REFERENCES accommodation_reservations(id) ON DELETE CASCADE,
        method TEXT NOT NULL
          CHECK (method IN ('promptpay','card','cash_on_arrival','bank_transfer')),
        amount_thb INTEGER NOT NULL CHECK (amount_thb >= 0),
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending','paid','failed','refunded')),
        reference TEXT NOT NULL,
        demo INTEGER NOT NULL DEFAULT 1 CHECK (demo IN (0,1)),
        /* A deposit is part of the price; a refund is money going back out. */
        kind TEXT NOT NULL DEFAULT 'balance'
          CHECK (kind IN ('deposit','balance','refund')),
        failure_reason TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        paid_at TEXT,
        refunded_at TEXT,
        /* A payment belongs to something. */
        CHECK (hold_id IS NOT NULL OR reservation_id IS NOT NULL),
        CHECK ((status = 'paid') = (paid_at IS NOT NULL)),
        CHECK (refunded_at IS NULL OR status = 'refunded')
      );
      INSERT INTO accommodation_payments_rebuilt
        (id, hold_id, reservation_id, method, amount_thb, status, reference, demo,
         failure_reason, created_at, paid_at, refunded_at)
        SELECT p.id, p.hold_id, h.reservation_id, p.method, p.amount_thb, p.status,
               p.reference, p.demo, p.failure_reason, p.created_at, p.paid_at, p.refunded_at
        FROM accommodation_payments p
        LEFT JOIN accommodation_booking_holds h ON h.id = p.hold_id;
      DROP TABLE accommodation_payments;
      ALTER TABLE accommodation_payments_rebuilt RENAME TO accommodation_payments;
      CREATE INDEX IF NOT EXISTS idx_accommodation_payments_hold
        ON accommodation_payments(hold_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_accommodation_payments_reservation
        ON accommodation_payments(reservation_id, created_at);
      COMMIT;
    `);
    db.exec('PRAGMA foreign_keys = ON');
    applied.push('accommodation_payments.desk_payments');
  }

  /*
    When the property last said it had seen what travellers booked and
    cancelled. The index holds only those rows, so an open console page can ask
    every minute without reading the hotel's whole history. Its condition is
    repeated word for word in accommodation-news.ts, or SQLite will not use it.
  */
  if (hasTable(db, 'accommodation_properties')) {
    if (addColumn(db, 'accommodation_properties', 'booking_news_seen_at', 'TEXT')) {
      applied.push('accommodation_properties.booking_news_seen_at');
    }
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_accommodation_reservations_news
        ON accommodation_reservations(property_id, updated_at)
        WHERE source='traveller' OR cancelled_by_role='traveller';
    `);
    /*
      When the property said it takes bookings made in the app. Null for every
      property there already is: none of them has been asked.
    */
    if (addColumn(db, 'accommodation_properties', 'takes_bookings_since', 'TEXT')) {
      applied.push('accommodation_properties.takes_bookings_since');
    }
  }

  /*
    WHEN THE PROPERTY TURNED BOOKINGS OFF, which is now the only thing worth
    recording, because taking them is what publishing means.

    `takes_bookings_since` above was an opt-IN: a property finished its
    listing, went out to travellers, and then sat there not taking bookings
    until somebody made three promises on a second screen. In practice that
    second screen was where every property stopped, and an operator who had
    just filled in rooms, rates, nights, photos and policies had no idea they
    were not open. So the rule is inverted: published and not closed means
    open, and this column is how a property that wants to stay listed while
    it stops selling says so.

    Null for everything that exists, which is what the inversion intends:
    anything already published starts open.
  */
  if (addColumn(db, 'accommodation_properties', 'bookings_closed_at', 'TEXT')) {
    applied.push('accommodation_properties.bookings_closed_at');
  }

  /*
    A CLIP CAN BE REPORTED FOR SOMEBODY ELSE'S SONG OR FILM IN IT.

    Since clips can be filmed to other clips' sounds, a song somebody played
    off their phone travels from clip to clip. Thailand's Copyright Act (No. 5)
    B.E. 2565 asks a service that holds what its users post to give the owner
    of a work a way to say so and to take it down (docs/106). The reasons are a
    CHECK, which SQLite cannot alter, so the table is rebuilt once; a database
    made since has the new reason from the CREATE above and skips this.
  */
  if (hasTable(db, 'community_reports') && !(
    (db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='community_reports'")
      .get() as { sql?: string } | undefined)?.sql ?? ''
  ).includes('copyright')) {
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec(`
      BEGIN;
      CREATE TABLE community_reports_rebuilt (
        post_id    TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        reason     TEXT NOT NULL CHECK (reason IN ('danger','harassment','privacy','nudity','copyright','spam','other')),
        created_at TEXT NOT NULL,
        PRIMARY KEY (post_id, user_id)
      );
      INSERT INTO community_reports_rebuilt (post_id, user_id, reason, created_at)
        SELECT post_id, user_id, reason, created_at FROM community_reports;
      DROP TABLE community_reports;
      ALTER TABLE community_reports_rebuilt RENAME TO community_reports;
      CREATE INDEX IF NOT EXISTS idx_community_reports_user ON community_reports(user_id);
      COMMIT;
    `);
    db.exec('PRAGMA foreign_keys = ON');
    applied.push('community_reports.copyright');
  }

  /*
    Music from Epidemic Sound (community-music.ts, docs/106): every track
    somebody chose to film to, with what it is called, so that a clip filmed to
    it can say so, and the signed address its last download gave while that
    lasts. `downloaded_at` is when it was last paid for.

    `music_downloads` is one row per download asked for, written BEFORE it is
    asked for: counting those in the last day is what keeps the credits spent
    within the owner's limit, two presses at once included. It names no person.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS music_tracks (
      id               TEXT PRIMARY KEY,
      title            TEXT NOT NULL,
      artist           TEXT NOT NULL,
      cover            TEXT,
      seconds          REAL NOT NULL,
      audio_url        TEXT,
      audio_expires_at TEXT,
      downloaded_at    TEXT
    );
    CREATE TABLE IF NOT EXISTS music_downloads (
      track_id TEXT NOT NULL,
      at       TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_music_downloads_at ON music_downloads(at);
  `);

  /*
    A boat that registered itself, and its seller confirming who paid
    (boat-desk-service.ts, packages/core/src/boat-desk.ts).

    ONE BOAT PER ACCOUNT. The owner's account is the boat's front door; a
    second boat is a second account, which keeps "whose seller confirmed
    this" one join long. The row goes with the account (ON DELETE CASCADE)
    and with the demo reset, so a boat is never left behind with nobody who
    can answer for it.

    `status` starts 'pending': a traveller sees nothing of a boat until the
    team has checked it, because a registered boat shows a PromptPay id that
    strangers pay.

    On `seat_holds`, a registered boat's booking adds how the traveller said
    they would pay, what that came to when they booked, a short ticket code
    the seller scans or types, and when the seller confirmed it and who that
    was. The surveyed catalogue's holds leave all five null: they are paid at
    the pier and never confirmed in the app.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS boats (
      id              TEXT PRIMARY KEY,
      owner_user_id   TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      name            TEXT NOT NULL,
      from_pier_id    TEXT NOT NULL,
      to_pier_id      TEXT NOT NULL,
      times_out       TEXT NOT NULL,
      times_back      TEXT NOT NULL,
      seats           INTEGER NOT NULL CHECK (seats > 0),
      fare_thb        INTEGER NOT NULL CHECK (fare_thb >= 0),
      promptpay       TEXT,
      contact         TEXT,
      status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'refused')),
      refused_because TEXT,
      created_at      TEXT NOT NULL,
      updated_at      TEXT NOT NULL,
      verified_at     TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_boats_status ON boats(status);
  `);
  if (addColumn(db, 'seat_holds', 'pay_method', "TEXT CHECK (pay_method IS NULL OR pay_method IN ('cash', 'promptpay'))")) {
    applied.push('seat_holds.pay_method');
  }
  if (addColumn(db, 'seat_holds', 'amount_thb', 'INTEGER')) applied.push('seat_holds.amount_thb');
  if (addColumn(db, 'seat_holds', 'ticket', 'TEXT')) applied.push('seat_holds.ticket');
  if (addColumn(db, 'seat_holds', 'confirmed_at', 'TEXT')) applied.push('seat_holds.confirmed_at');
  if (addColumn(db, 'seat_holds', 'confirmed_by', 'TEXT')) applied.push('seat_holds.confirmed_by');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_seat_holds_ticket ON seat_holds(ticket) WHERE ticket IS NOT NULL');
  /*
    A PREMISES' SEPARATED FOOD WASTE, WEIGHED DAILY, GRADED BY SOMEBODY ELSE.
    -------------------------------------------------------------------------
    Nothing in this database had a premises and a date in the same row with a
    weight. `proofs` holds a person and a quest; `debris_collections` holds a
    case. Neither can answer the question a fee office and an investor both
    ask: how many kilograms did THIS kitchen separate yesterday, and would a
    composter have taken them.

    Ko Sichang already digests food waste with black soldier fly larvae, so the
    destination exists and the gap is the number. What closes a composting
    scheme is never volume, it is contamination - which is why `grade` is not
    optional decoration but the column the credited total is computed from, in
    `creditedKg`.

    THE TWO CHECKS AT THE BOTTOM ARE THE WHOLE POINT.

      A grade arrives with its attestation and never before it. A kitchen may
      say what its bin weighed; only somebody who looked inside may say what
      was in it. Before that the row is a claim, and `grade IS NULL` is how a
      claim is told from evidence - in SQL, so no query can forget.

      A refusal carries a reason. 'C' with an empty note tells a kitchen it
      failed and not how, which is the one outcome guaranteed to stop it
      trying.

    UNIQUE (shop_id, handed_on) because a bin is a day. A second row for the
    same day is a correction, and a correction that silently doubles a month's
    total is worse than the mistake it was meant to fix.

    Grade C rows are KEPT. Deleting them would let a premises retry until
    something passed, and would hide the figure a kitchen most needs: how often
    its own separation fails.
  */
  if (hasTable(db, 'local_shops')) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS organic_handovers (
        id               TEXT PRIMARY KEY,
        shop_id          TEXT NOT NULL REFERENCES local_shops(id) ON DELETE CASCADE,
        handed_on        TEXT NOT NULL,
        weight_kg        REAL NOT NULL CHECK (weight_kg > 0),
        weighed_by       TEXT NOT NULL,
        scale_photo_path TEXT,
        bin_photo_path   TEXT,
        recorded_at      TEXT NOT NULL,
        grade            TEXT CHECK (grade IN ('A','B','C')),
        attested_by      TEXT,
        attested_host_id TEXT REFERENCES hosts(id),
        attested_at      TEXT,
        reject_note      TEXT,
        destination      TEXT,
        UNIQUE (shop_id, handed_on),
        CHECK ((grade IS NULL) = (attested_at IS NULL)),
        CHECK (grade <> 'C' OR (reject_note IS NOT NULL AND trim(reject_note) <> ''))
      );
      CREATE INDEX IF NOT EXISTS idx_organic_handovers_shop
        ON organic_handovers(shop_id, handed_on);
      CREATE INDEX IF NOT EXISTS idx_organic_handovers_pending
        ON organic_handovers(recorded_at) WHERE attested_at IS NULL;
    `);
    applied.push('organic_handovers');
  }

  /*
    47: a traveller talking to a boat (packages/core/src/boat-chat.ts).

    ONE THREAD IS A BOAT AND A TRAVELLER, so there is no thread table: the
    pair is the thread, and a row says which of the two wrote it. Both ends
    cascade - a traveller who deletes their account takes their words with
    them, and so does a boat whose owner does.

    NOTHING WRITTEN IS REWRITTEN. The trigger lets exactly one thing change
    after a message is stored: `read_at`, once, from empty to a time. So
    "you said there was room for six" means the same thing to both of them
    later, whoever holds the database.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS boat_messages (
      id           TEXT PRIMARY KEY,
      boat_id      TEXT NOT NULL REFERENCES boats(id) ON DELETE CASCADE,
      traveller_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      from_side    TEXT NOT NULL CHECK (from_side IN ('traveller', 'boat')),
      body         TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
      sent_at      TEXT NOT NULL,
      read_at      TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_boat_messages_thread ON boat_messages(boat_id, traveller_id, sent_at);
    CREATE INDEX IF NOT EXISTS idx_boat_messages_traveller ON boat_messages(traveller_id, sent_at);
    CREATE TRIGGER IF NOT EXISTS boat_messages_are_written_once
      BEFORE UPDATE ON boat_messages
      WHEN NEW.id IS NOT OLD.id OR NEW.boat_id IS NOT OLD.boat_id OR NEW.traveller_id IS NOT OLD.traveller_id
        OR NEW.from_side IS NOT OLD.from_side OR NEW.body IS NOT OLD.body OR NEW.sent_at IS NOT OLD.sent_at
        OR (OLD.read_at IS NOT NULL AND NEW.read_at IS NOT OLD.read_at)
      BEGIN SELECT RAISE(ABORT, 'a boat message is written once; only its first reading is recorded'); END;
  `);
  applied.push('boat_messages');

  /*
    49: the seats a traveller would like (packages/core/src/boat-seats.ts), as
    a JSON list of seat ids. Null is nobody picked, which is every hold made
    before this and most made after.
  */
  if (hasTable(db, 'seat_holds') && addColumn(db, 'seat_holds', 'seat_ids', 'TEXT')) applied.push('seat_holds.seat_ids');

  /*
    A BUSINESS PAGE NOBODY ASKED US TO MAKE, WAITING TO BE CLAIMED.
    ---------------------------------------------------------------
    `local_shops` holds a business whose owner signed up. This holds one we
    built from public facts before the owner had heard of us, which is how
    every directory that filled up fast actually filled up.

    THE COLUMNS ARE THE LEGAL POSITION, not a note about it.

      source_kind, source_licence, source_attribution and lawful_basis are
      NOT NULL together, so a row cannot exist without saying where its facts
      came from, under what licence, and on what basis we are holding them.
      Thailand's PDPA covers natural persons, and a small island business is
      usually a natural person, so the phone in here may well be personal
      data. A row with nowhere to point when asked is the problem; these four
      columns are the answer to the question before anybody asks it.

      claim_state DEFAULTS TO 'unclaimed'. Not 'verified', not null. The page
      says the owner has not confirmed it, in the reader's own language, and
      that is both what is true and the reason an owner has anything to gain
      by claiming it.

      removed_at and removal_reason, because the right to have the page gone
      is only real if there is a place to write that it went. A removed row is
      KEPT, so the same facts are not seeded back next week from the same map.

    WHAT IS NOT HERE, on purpose: no photo, no description, no menu, no
    rating. Those are the owner's work or somebody's opinion, and a page that
    carries them from a source is a page that took them.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS unclaimed_listings (
      id                 TEXT PRIMARY KEY,
      area_key           TEXT NOT NULL,
      name               TEXT NOT NULL,
      name_th            TEXT,
      category           TEXT NOT NULL,
      lat                REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
      lng                REAL NOT NULL CHECK (lng BETWEEN -180 AND 180),
      address_line       TEXT,
      phone              TEXT,
      opening_hours      TEXT,
      website            TEXT,
      source_kind        TEXT NOT NULL
        CHECK (source_kind IN ('osm','register','owner','field_survey')),
      source_licence     TEXT NOT NULL,
      source_attribution TEXT NOT NULL,
      source_ref         TEXT,
      source_read_on     TEXT NOT NULL,
      lawful_basis       TEXT NOT NULL,
      claim_state        TEXT NOT NULL DEFAULT 'unclaimed'
        CHECK (claim_state IN ('unclaimed','claim_pending','claimed','removed')),
      -- No foreign key on purpose. local_shops is cleared by the demo reset
      -- (reset-demo.ts), and this table is KEPT so that a removal an owner
      -- asked for survives it. A reference would make the reset choose between
      -- failing and dropping that record.
      claimed_shop_id    TEXT,
      claimant_note      TEXT,
      claimant_contact   TEXT,
      claim_asked_at     TEXT,
      claim_settled_at   TEXT,
      removed_at         TEXT,
      removal_reason     TEXT,
      created_at         TEXT NOT NULL,
      UNIQUE (source_kind, source_ref),
      CHECK ((claim_state = 'removed') = (removed_at IS NOT NULL)),
      CHECK (claim_state <> 'claim_pending' OR trim(coalesce(claimant_contact,'')) <> '')
    );
    CREATE INDEX IF NOT EXISTS idx_unclaimed_listings_area
      ON unclaimed_listings(area_key, claim_state);
    CREATE INDEX IF NOT EXISTS idx_unclaimed_listings_pending
      ON unclaimed_listings(claim_asked_at) WHERE claim_state = 'claim_pending';
  `);
  applied.push('unclaimed_listings');

  /*
    Taps on a Local Picks card, per business per day.

    Shaped exactly like `local_shop_daily_stats` and for the same two reasons:
    a row per tap has no ceiling in a database that has one, and a shop needs
    to know how many, never who. It is a separate table because a pick is not
    a shop - it comes from the team's survey and has no owner to reference.

    `local_pick_shops` is the bridge, written by the team and nobody else: this
    pick is that owner's shop. One pick, one shop, both ways round, so a number
    is never shown to two people. The tie goes with the shop; the counts stay,
    because they are about the card and not about the account.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS local_pick_daily_stats (
      pick_id TEXT NOT NULL,
      day     TEXT NOT NULL,
      kind    TEXT NOT NULL CHECK (kind IN ('phone','route','page')),
      count   INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
      PRIMARY KEY (pick_id, day, kind)
    );
    CREATE TABLE IF NOT EXISTS local_pick_shops (
      pick_id   TEXT PRIMARY KEY,
      shop_id   TEXT NOT NULL UNIQUE REFERENCES local_shops(id) ON DELETE CASCADE,
      linked_at TEXT NOT NULL
    );
  `);
  applied.push('local_pick_daily_stats');

  /*
    A quest that gives a shop's reward, set by the team on a page.

    The table was there and only a test had ever written to it. What a page
    needs beside it is the ceiling the shop agreed to, because a coupon that
    comes free with a quest is limited by nothing else, the price it agreed
    at, and who said the shop had agreed and when. Nullable: a row from before
    has no answer to any of them, and inventing one would put words in a shop's
    mouth. `given_count` is the tally the ceiling is held against, because a
    voucher goes when its holder deletes their account and a coffee does not
    come back.
  */
  if (hasTable(db, 'quest_coupon_rewards')) {
    if (addColumn(db, 'quest_coupon_rewards', 'max_coupons', 'INTEGER')) applied.push('quest_coupon_rewards.max_coupons');
    if (addColumn(db, 'quest_coupon_rewards', 'agreed_value_thb', 'INTEGER')) applied.push('quest_coupon_rewards.agreed_value_thb');
    if (addColumn(db, 'quest_coupon_rewards', 'given_count', 'INTEGER NOT NULL DEFAULT 0')) applied.push('quest_coupon_rewards.given_count');
    if (addColumn(db, 'quest_coupon_rewards', 'set_by', 'TEXT')) applied.push('quest_coupon_rewards.set_by');
    if (addColumn(db, 'quest_coupon_rewards', 'set_at', 'TEXT')) applied.push('quest_coupon_rewards.set_at');
    db.exec("CREATE INDEX IF NOT EXISTS idx_vouchers_quest ON vouchers(source_ref) WHERE source_kind = 'quest'");
  }

  /*
    WHAT SORT OF BOAT, HOW LONG IT TAKES, AND WHAT THE WHOLE BOAT COSTS.
    ------------------------------------------------------------------
    A traveller choosing between 45 minutes at 60 baht and 15 minutes at
    several hundred is choosing between two different things, and one list of
    sailing times hid that. `kind` splits the list; `minutes_each` is the
    crossing time in the owner's own voice; `whole_boat_thb` is what they will
    honour for the whole boat, or NULL for the many boats not hired out whole.

    `kind` defaults to 'ferry' because every boat registered before today is a
    scheduled crossing. Reading them as anything else would move them in the
    traveller's list without their owner touching the form.
  */
  if (hasTable(db, 'boats')) {
    if (addColumn(db, 'boats', 'kind', "TEXT NOT NULL DEFAULT 'ferry' CHECK (kind IN ('ferry','speedboat'))")) {
      applied.push('boats.kind');
    }
    if (addColumn(db, 'boats', 'minutes_each', 'INTEGER CHECK (minutes_each IS NULL OR (minutes_each >= 1 AND minutes_each <= 240))')) {
      applied.push('boats.minutes_each');
    }
    if (addColumn(db, 'boats', 'whole_boat_thb', 'INTEGER CHECK (whole_boat_thb IS NULL OR whole_boat_thb >= 1)')) {
      applied.push('boats.whole_boat_thb');
    }
  }

  /*
    ASKING FOR THE WHOLE BOAT.
    -------------------------
    A seat hold is a claim on one place aboard. Hiring the whole boat is a
    different act: the traveller ASKS, naming a day, a departure and how many
    are coming, and the owner answers. It gets its own table rather than a
    third `resource_kind` on `seat_holds` because its life is not a hold's -
    a hold is open or cancelled, and this one waits for an answer that may be
    no, with the reason the owner gave.

    `quoted_thb` is copied from the boat when the request is made, so the sum
    cannot move between the asking and the answering. If the owner reprices
    the boat afterwards, outstanding requests still say what was asked for.

    `direction` is which way the boat goes. A boat may leave both piers at the
    same hour, and "ten o'clock" alone does not say which pier to stand on.

    A yes that is called off is `cancelled`, never `declined`: somebody had
    already planned a day around it, and `cancelled_by` says who undid it.

    TWO INDEXES CARRY RULES THE CODE MUST NOT BE TRUSTED WITH:

    - `idx_charter_one_open` - one live request per traveller, boat and
      sailing. This is what makes a double-tapped button one request.
    - `idx_charter_one_accepted` - a boat can be hired out once for a given
      sailing. Two owners' taps racing each other end with one accepted and
      the other refused by the database, not by whoever ran last.

    The first shape of this table (version 55) had no direction and could not
    call a hire off. It is set aside, the table is made again, and its rows are
    carried over below. Each step leaves something the next run can pick up.
  */
  if (hasTable(db, 'charter_requests') && !hasColumn(db, 'charter_requests', 'direction')) {
    db.exec(`
      DROP INDEX IF EXISTS idx_charter_one_open;
      DROP INDEX IF EXISTS idx_charter_one_accepted;
      DROP INDEX IF EXISTS idx_charter_boat;
      DROP INDEX IF EXISTS idx_charter_user;
      ALTER TABLE charter_requests RENAME TO charter_requests_undirected;
    `);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS charter_requests (
      id              TEXT PRIMARY KEY,
      boat_id         TEXT NOT NULL REFERENCES boats(id) ON DELETE CASCADE,
      user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      direction       TEXT NOT NULL CHECK (direction IN ('out', 'back')),
      -- The island's date and the stated departure, as everywhere else here.
      depart_date     TEXT NOT NULL,
      depart_time     TEXT NOT NULL,
      people          INTEGER NOT NULL CHECK (people > 0),
      quoted_thb      INTEGER NOT NULL CHECK (quoted_thb >= 0),
      note            TEXT,
      status          TEXT NOT NULL DEFAULT 'asked'
                        CHECK (status IN ('asked', 'accepted', 'declined', 'withdrawn', 'cancelled')),
      asked_at        TEXT NOT NULL,
      decided_at      TEXT,
      decided_because TEXT,
      cancelled_by    TEXT CHECK (cancelled_by IN ('traveller', 'owner')),
      CHECK ((status = 'asked' AND decided_at IS NULL)
          OR (status <> 'asked' AND decided_at IS NOT NULL)),
      CHECK ((status = 'cancelled') = (cancelled_by IS NOT NULL))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_charter_one_open
      ON charter_requests(boat_id, user_id, direction, depart_date, depart_time) WHERE status = 'asked';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_charter_one_accepted
      ON charter_requests(boat_id, direction, depart_date, depart_time) WHERE status = 'accepted';
    CREATE INDEX IF NOT EXISTS idx_charter_boat ON charter_requests(boat_id, status);
    CREATE INDEX IF NOT EXISTS idx_charter_user ON charter_requests(user_id, asked_at);
  `);
  if (hasTable(db, 'charter_requests_undirected')) {
    /* A time the boat only sails back on was an ask for the way back. */
    db.exec(`
      INSERT OR IGNORE INTO charter_requests
        (id, boat_id, user_id, direction, depart_date, depart_time, people, quoted_thb, note,
         status, asked_at, decided_at, decided_because)
        SELECT c.id, c.boat_id, c.user_id,
               CASE WHEN b.times_out NOT LIKE '%"' || c.depart_time || '"%'
                     AND b.times_back LIKE '%"' || c.depart_time || '"%' THEN 'back' ELSE 'out' END,
               c.depart_date, c.depart_time, c.people, c.quoted_thb, c.note,
               c.status, c.asked_at, c.decided_at, c.decided_because
        FROM charter_requests_undirected c JOIN boats b ON b.id = c.boat_id;
      DROP TABLE charter_requests_undirected;
    `);
    applied.push('charter_requests.direction');
  }

  /* Wrong sign-ins and wrong party codes, until their window is over. */
  if (!hasTable(db, 'wrong_attempts')) {
    db.exec(`
      CREATE TABLE wrong_attempts (
        kind    TEXT NOT NULL,
        who     TEXT NOT NULL,
        ends_at INTEGER NOT NULL,
        used    INTEGER NOT NULL CHECK (used > 0),
        PRIMARY KEY (kind, who)
      );
      CREATE INDEX idx_wrong_attempts_ends ON wrong_attempts(ends_at);
    `);
    applied.push('wrong_attempts');
  }

  /*
    The app was renamed in the seed and never in a database already seeded, so
    a host of ours and the credit on our photographs kept the old name. Not the
    ledger (`product-name.ts`), and not a statement already issued: those stay
    as they were written.
  */
  let renamed = 0;
  for (const [table, column] of [['hosts', 'name'], ['places', 'photo_credit']] as const) {
    renamed += Number(db.prepare(
      `UPDATE ${table} SET ${column} = replace(${column}, ?, ?) WHERE instr(${column}, ?) > 0`,
    ).run(OLD_NAME, NAME, OLD_NAME).changes ?? 0);
  }
  if (renamed > 0) applied.push(`app name (${renamed} rows)`);

  /*
    Which organisation decided, kept when it decides. A quest moves to another
    host the day somebody accepts an invitation, so `quests.host_id` cannot
    answer this later. On the proof for both answers; and on the progress of
    everybody who was paid, since a group shares one proof and only one of
    them owns it. Decisions made before this stay NULL: nobody wrote down who.
  */
  if (addColumn(db, 'proofs', 'reviewed_by_host', 'TEXT REFERENCES hosts(id)')) applied.push('proofs.reviewed_by_host');
  if (addColumn(db, 'quest_progress', 'verified_by_host', 'TEXT REFERENCES hosts(id)')) {
    applied.push('quest_progress.verified_by_host');
  }

  return applied;
}

/** [key, the design's placeholder target, the pilot's target] for 2026. */
export const COMMUNITY_TARGETS_2026: readonly (readonly [string, number, number])[] = [
  ['wasteCollected', 3000, 30],
  ['volunteerHours', 1620, 15],
  ['participants', 1000, 15],
  ['activities', 50, 20],
];
