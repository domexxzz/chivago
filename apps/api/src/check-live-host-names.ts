/**
 * Read the host names out of the LIVE database and say whether any of them
 * disagree with the others. Reads. Writes nothing.
 *
 *   CHIVAGO_EXPORT_TOKEN=... node --experimental-strip-types \
 *     src/check-live-host-names.ts --api https://chivargo.com
 *
 * WHY THIS EXISTS, AND WHY IT IS NOT THE FIX. #406 corrected
 * `SEED_HOSTS.kuBangkhen`, which had spelled itself "ChivarGo Team · KU
 * Bangkhen" while the other three campus hosts used a lower-case "team". That
 * landed in the code and in the seed. It did NOT land in the pilot.
 *
 * `seed-db.ts` writes the `hosts` rows, and it is for an empty database -
 * `seed-area.ts` refuses it against a production one that already has places,
 * because re-seeding re-asserts every other seeded row along with the one you
 * wanted. So a deploy changes what a FUTURE seed would write and leaves the
 * row that is already there exactly as it was.
 *
 * Whether that row is actually wrong is a question about the pilot, not about
 * the repository, and nothing in the repository can answer it. This asks the
 * pilot. Run it before deciding whether anything needs changing at all: the
 * answer may well be that the Bangkhen host was never seeded there.
 *
 * THE TOKEN COMES FROM THE ENVIRONMENT, never from an argument - `ps` shows
 * another user's command line and a shell keeps its history. Nothing here
 * prints it, only its length. Same rule as `snapshot-live.ts`.
 *
 * WHAT IT PRINTS is host ids and names: the party vouching for a quest, which
 * is public on the host board. It is not personal data, unlike a snapshot.
 */

import { parseArgs } from 'node:util';

/*
  The rule lives beside the hosts in core, not here: a copy would drift from
  the seed the day somebody changed one and not the other, and this script
  exists precisely to compare the pilot against the seed.
*/
import { isTeamHostName } from '@chivago/core';

type HostRow = { id?: unknown; name?: unknown; type?: unknown };

const { values } = parseArgs({
  options: {
    api: { type: 'string' },
    rows: { type: 'string' },
  },
});

const api = (values.api ?? '').replace(/\/+$/, '');
if (api === '') {
  console.error('Pass --api https://chivargo.com (the deployment to read).');
  process.exit(2);
}

const token = process.env.CHIVAGO_EXPORT_TOKEN ?? '';
if (token === '') {
  console.error('CHIVAGO_EXPORT_TOKEN is not set. It comes from the environment, not an argument.');
  process.exit(2);
}
console.log(`[check] token present, ${token.length} characters`);

const rows = values.rows === undefined ? 200 : Number(values.rows);
if (!Number.isFinite(rows) || rows <= 0) {
  console.error(`--rows must be a positive number; got ${JSON.stringify(values.rows)}`);
  process.exit(2);
}

const url = `${api}/admin/export/batch?table=hosts&rows=${rows}`;
const res = await fetch(url, { headers: { 'x-export-token': token } });

if (!res.ok) {
  /*
    404 here is the armed-or-not answer, not a missing deployment: the route
    falls through to a plain not-found when CHIVAGO_EXPORT_TOKEN is unset on
    the Worker, deliberately, so that the 404 does not announce the route.
  */
  const hint = res.status === 404
    ? ' - either this deployment has no CHIVAGO_EXPORT_TOKEN set, or the path is wrong'
    : '';
  console.error(`[check] ${res.status} ${res.statusText}${hint}`);
  console.error(await res.text().catch(() => ''));
  process.exit(1);
}

/*
  The body of this route is the raw ImportBatch, not the `{ ok, data }` envelope
  the rest of the API uses: `/admin/export/batch` writes it with `c.body()` so
  that what comes out is exactly what `/admin/import` takes back. Row-major,
  so the columns have to be matched to the values by position.
*/
const batch = (await res.json()) as { columns?: unknown; values?: unknown };
const columns = Array.isArray(batch.columns) ? batch.columns.map(String) : [];
const rowsOut = Array.isArray(batch.values) ? (batch.values as unknown[][]) : [];

const at = (row: unknown[], column: string): unknown => {
  const i = columns.indexOf(column);
  return i === -1 ? undefined : row[i];
};

for (const needed of ['id', 'name']) {
  if (!columns.includes(needed)) {
    console.error(`[check] the hosts table has no "${needed}" column; it returned: ${columns.join(', ')}`);
    process.exit(1);
  }
}

const hosts: HostRow[] = rowsOut.map((row) => ({ id: at(row, 'id'), name: at(row, 'name'), type: at(row, 'type') }));

if (hosts.length === 0) {
  console.log('[check] the live hosts table is empty - nothing was ever seeded here.');
  process.exit(0);
}

console.log(`[check] ${hosts.length} host row(s) in the live database\n`);

const wrong: string[] = [];
for (const h of hosts) {
  const id = String(h.id ?? '?');
  const name = String(h.name ?? '');
  const ok = isTeamHostName(name);
  if (!ok) wrong.push(`${id}  ${JSON.stringify(name)}`);
  console.log(`  ${ok ? ' ' : '!'} ${id.padEnd(28)} ${JSON.stringify(name)}`);
}

console.log('');
if (wrong.length === 0) {
  console.log('[check] every team host in the pilot already reads "ChivarGo team · <where>".');
  console.log('[check] nothing to change. #406 reached the code; the pilot never held the old spelling.');
  process.exit(0);
}

console.log(`[check] ${wrong.length} row(s) disagree with the others:`);
for (const w of wrong) console.log(`          ${w}`);
console.log('');
console.log('[check] This script does not fix them, on purpose. There is no route that updates one');
console.log('        row on a live Durable Object: /admin/import refuses a database that is not');
console.log('        empty. Changing these means either adding a write route - new attack surface');
console.log('        on a public deployment, for a spelling - or renaming through the console.');
console.log('        Decide which, knowing it is cosmetic and that the host board is where it shows.');
process.exit(1);
