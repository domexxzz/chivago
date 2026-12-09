/** Start the RMUTT CivicLink variant consistently on every operating system. */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, '..');
const env = { ...process.env, EXPO_PUBLIC_CIVICLINK: '1' };
const args = ['expo', 'start', '--clear', ...process.argv.slice(2)];
const result = spawnSync('npx', args, {
  cwd: app,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

process.exit(result.status ?? 1);
