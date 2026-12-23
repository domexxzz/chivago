/**
 * The practice server on a local port, for the tests of the commands in
 * scripts/ that talk to one. The routes and the database are the real ones.
 * Only the two things that exist on Cloudflare alone are stood in for: the
 * app's own page, and the reset.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import { serve } from '@hono/node-server';

const uploads = mkdtempSync(join(tmpdir(), 'chivago-practice-'));
delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_FENCE_OFF = '1';
process.env.CHIVAGO_DB = ':memory:';
process.env.CHIVAGO_UPLOADS = uploads;
process.env.CHIVAGO_REGISTRATIONS_PER_HOUR = '0';
const { app } = await import('./server-node.ts');
const routes = await import('./server.ts');
const { openDurableDatabase } = await import('./db.ts');
const { standInStorage } = await import('./do-storage-stand-in.ts');
const { resetAnswer, restoreSignIns, seedPractice, signIns } = await import('./practice.ts');

export { app, routes };
export const PASSWORD = 'practice-password-1';
export const KEY = 'k'.repeat(24);

/** What one request is answered with in place of the truth, or null to let it through. */
export type Fault = (request: Request, path: string) => Promise<Response | null> | Response | null;
/** What a test may change, and what it may read back. */
export const practice = { fault: (() => null) as Fault, resets: 0 };

export const no = (status: number, error = 'broken on purpose') =>
  Response.json({ ok: false, code: 'BROKEN', error }, { status });
export const count = (sql: string): number => (routes.db.prepare(sql).get() as { n: number }).n;

/** What the Durable Object does with `deleteAll()`: an empty database, filled again. */
export async function reset(): Promise<object> {
  practice.resets += 1;
  const kept = signIns(routes.db, PASSWORD);
  const photos = count('SELECT COUNT(*) AS n FROM proof_files');
  routes.useDatabase(openDurableDatabase(standInStorage(new DatabaseSync(':memory:'))));
  const { shopName } = seedPractice(routes.db, PASSWORD);
  return { shopName, ...restoreSignIns(routes.db, kept), photos };
}

async function answer(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname;
  const broken = await practice.fault(request, path);
  if (broken) return broken;
  if (path === '/practice/reset') return resetAnswer(request, KEY, reset);
  if (path === '/') return new Response('<div id="root"></div><script src="/_expo/static/js/web/index-1.js" defer></script>', { headers: { 'content-type': 'text/html' } });
  if (path === '/_expo/static/js/web/index-1.js') return new Response('0', { headers: { 'content-type': 'text/javascript' } });
  return app.fetch(request);
}

let server: ReturnType<typeof serve>;
let address = '';

export async function openPractice(): Promise<void> {
  seedPractice(routes.db, PASSWORD);
  await new Promise<void>((ready) => {
    server = serve({ fetch: answer, port: 0, hostname: '127.0.0.1' }, (info: AddressInfo) => {
      address = `http://127.0.0.1:${info.port}`;
      ready();
    });
  });
}

export function closePractice(): void {
  server.close();
  rmSync(uploads, { recursive: true, force: true });
}

/** Runs one of the commands in scripts/ against it, the way a person does. */
export const runCommand = (
  script: string, args: string[] = [], env: Record<string, string> = {},
): Promise<{ code: number | null; out: string }> => new Promise((done) => {
  const child = spawn(process.execPath, [fileURLToPath(new URL(`../../../scripts/${script}`, import.meta.url)), ...args], {
    env: { ...process.env, CHIVAGO_PRACTICE_URL: address, CHIVAGO_PRACTICE_PASSWORD: PASSWORD, CHIVAGO_PRACTICE_KEY: KEY, ...env },
  });
  let out = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { out += chunk; });
  child.on('close', (code) => done({ code, out }));
});
