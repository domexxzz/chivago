/**
 * Compare the LIVE `hosts` rows against `SEED_HOSTS`. Reads. Writes nothing.
 *
 *   CHIVAGO_EXPORT_TOKEN=... node --experimental-strip-types \
 *     src/check-live-host-names.ts --api https://chivargo.com
 *
 * WHY THIS EXISTS. #406 corrected `SEED_HOSTS.kuBangkhen` and was deployed,
 * and that was reported as though the name were now fixed on the live site. A
 * host name is a row in the `hosts` table, not something recomputed per
 * request, and `seed-db.ts` - which writes those rows - is for an empty
 * database: `seed-area.ts` refuses it against a production one that already
 * has places, because re-seeding re-asserts every other seeded row along with
 * the one you wanted. So a deploy changes what a FUTURE seed would write and
 * leaves the row that is already there exactly as it was.
 *
 * WHY IT COMPARES BY ID AND NOT BY SHAPE. The first version of this script
 * asked whether each live name LOOKED like a team host - brand, separator,
 * place - and reported that the pilot was already correct. It was not: every
 * live team host still read "ChivaGo team . <where>", the brand from before
 * the rename, so none of them started with "ChivarGo", so none of them
 * matched the filter, so all of them were skipped and the run came back
 * green. It passed by not looking. Any rule derived from the name can be
 * stepped around by the name, which is the whole class of bug.
 *
 * So there is no pattern here. Every seeded host is looked up by its id and
 * its name compared to the seed's, character for character. The question was
 * always "does the pilot still match the seed", and that question needs no
 * guess about what a name ought to look like.
 *
 * WHAT IT IS NOT. It does not fix anything, deliberately. There is no route
 * that updates one row on a live Durable Object - /admin/import refuses a
 * database that is not empty - so correcting a row means either adding a
 * write route, which is new attack surface on a public deployment, or
 * renaming through the console. Take that decision with the answer in hand.
 *
 * THE TOKEN COMES FROM THE ENVIRONMENT, never from an argument - `ps` shows
 * another user's command line and a shell keeps its history. Nothing here
 * prints it, only its length. Same rule as `snapshot-live.ts`.
 *
 * WHAT IT PRINTS is host ids and names: the party vouching for a quest, which
 * is public on the host board. Not personal data, unlike a snapshot.
 */

import { parseArgs } from 'node:util';

import { SEED_HOSTS } from '@chivago/core';

const { values } = parseArgs({
  options: {
    api: { type: 'string' },
    rows: { type: 'string' },
  },
});

/*
  `process.exitCode` and a return, never `process.exit`. Killing the process
  while the fetch is still tearing its socket down aborted libuv on Windows
  with "Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)" - printed
  AFTER the verdict, which makes a clean run look like a crashed one.
*/
class Stop extends Error {}

const stop = (code: number): never => {
  process.exitCode = code;
  throw new Stop();
};

async function main(): Promise<void> {
  const api = (values.api ?? '').replace(/\/+$/, '');
  if (api === '') {
    console.error('Pass --api https://chivargo.com (the deployment to read).');
    stop(2);
  }

  const token = process.env.CHIVAGO_EXPORT_TOKEN ?? '';
  if (token === '') {
    console.error('CHIVAGO_EXPORT_TOKEN is not set. It comes from the environment, not an argument.');
    stop(2);
  }
  console.log(`[check] token present, ${token.length} characters`);

  const rows = values.rows === undefined ? 200 : Number(values.rows);
  if (!Number.isFinite(rows) || rows <= 0) {
    console.error(`--rows must be a positive number; got ${JSON.stringify(values.rows)}`);
    stop(2);
  }

  const res = await fetch(`${api}/admin/export/batch?table=hosts&rows=${rows}`, {
    headers: { 'x-export-token': token },
  });

  if (!res.ok) {
    /*
      404 here is the armed-or-not answer, not a missing deployment: the route
      falls through to a plain not-found when CHIVAGO_EXPORT_TOKEN is unset on
      the Worker, deliberately, so the 404 does not announce the route.
    */
    const hint = res.status === 404
      ? ' - either this deployment has no CHIVAGO_EXPORT_TOKEN set, or the path is wrong'
      : '';
    console.error(`[check] ${res.status} ${res.statusText}${hint}`);
    console.error(await res.text().catch(() => ''));
    stop(1);
  }

  /*
    The body is the raw ImportBatch, not the `{ ok, data }` envelope the rest
    of the API uses: `/admin/export/batch` writes it with `c.body()` so that
    what comes out is exactly what `/admin/import` takes back. Row-major, so
    columns are matched to values by position.
  */
  const batch = (await res.json()) as { columns?: unknown; values?: unknown };
  const columns = Array.isArray(batch.columns) ? batch.columns.map(String) : [];
  const rowsOut = Array.isArray(batch.values) ? (batch.values as unknown[][]) : [];

  for (const needed of ['id', 'name']) {
    if (!columns.includes(needed)) {
      console.error(`[check] the hosts table has no "${needed}" column; it returned: ${columns.join(', ')}`);
      stop(1);
    }
  }
  const idAt = columns.indexOf('id');
  const nameAt = columns.indexOf('name');

  const live = new Map<string, string>();
  for (const row of rowsOut) live.set(String(row[idAt] ?? ''), String(row[nameAt] ?? ''));

  if (live.size === 0) {
    console.log('[check] the live hosts table is empty - nothing was ever seeded here.');
    return;
  }

  console.log(`[check] ${live.size} host row(s) live, ${Object.keys(SEED_HOSTS).length} in the seed\n`);

  const differs: string[] = [];
  const missing: string[] = [];

  for (const [key, seeded] of Object.entries(SEED_HOSTS)) {
    const got = live.get(seeded.id);
    if (got === undefined) {
      missing.push(`${seeded.id} (SEED_HOSTS.${key})`);
      console.log(`  ? ${seeded.id.padEnd(28)} not in the live database`);
      continue;
    }
    const same = got === seeded.name;
    if (!same) differs.push(`${seeded.id}\n      live: ${JSON.stringify(got)}\n      seed: ${JSON.stringify(seeded.name)}`);
    console.log(`  ${same ? ' ' : '!'} ${seeded.id.padEnd(28)} ${JSON.stringify(got)}`);
  }

  // Hosts the seed does not know: added by `host:add` after the pilot opened,
  // which is the supported way a real operator joins. Listed, never judged.
  const seededIds = new Set(Object.values(SEED_HOSTS).map((h) => h.id));
  const extra = [...live.entries()].filter(([id]) => !seededIds.has(id));
  if (extra.length > 0) {
    console.log('\n[check] live hosts the seed does not define (added after opening, not a fault):');
    for (const [id, name] of extra) console.log(`    ${id.padEnd(28)} ${JSON.stringify(name)}`);
  }

  console.log('');
  if (differs.length === 0 && missing.length === 0) {
    console.log('[check] every seeded host in the pilot matches the seed, name for name.');
    return;
  }

  if (missing.length > 0) {
    console.log(`[check] ${missing.length} seeded host(s) are not in the live database:`);
    for (const m of missing) console.log(`    ${m}`);
  }
  if (differs.length > 0) {
    console.log(`[check] ${differs.length} host(s) read differently in the pilot than in the seed:`);
    for (const d of differs) console.log(`    ${d}`);
    console.log('');
    console.log('[check] This script does not change them, on purpose. /admin/import refuses a');
    console.log('        database that is not empty, so there is no route that writes one row to a');
    console.log('        live Durable Object. Adding one is new attack surface on a public');
    console.log('        deployment; the console is the other way. That is a decision, not a script.');
  }
  process.exitCode = 1;
}

try {
  await main();
} catch (err) {
  if (!(err instanceof Stop)) throw err;
}
