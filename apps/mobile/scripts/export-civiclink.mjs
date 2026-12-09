/** Export the self-contained CivicLink demo with the mode flag baked in. */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const env = { ...process.env, EXPO_PUBLIC_CIVICLINK: '1' };
const out = process.argv[2] ?? 'dist-civiclink';
const result = spawnSync('node', [join(here, 'export-demo.mjs'), out], {
  cwd: join(here, '..'),
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

process.exit(result.status ?? 1);
