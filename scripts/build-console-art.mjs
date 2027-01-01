/**
 * Turn the console's pictures into a module.
 *
 *   node scripts/build-console-art.mjs          # write it
 *   node scripts/build-console-art.mjs --check  # fail if it is stale
 *
 * The same reason as `build-console-css.mjs`: on Cloudflare the console is a
 * bundle with no disk. The pictures in `apps/api/public/console-art` are small
 * copies of the app's own art, so the console and the app show one world;
 * `console-art.test.ts` fails if the module and the folder disagree, or if the
 * folder grows past what a phone on the island's signal should be asked for.
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ART_FOLDER = join(root, 'apps', 'api', 'public', 'console-art');
const ART_MODULE = join(root, 'apps', 'api', 'src', 'console', 'console-art.ts');

const lines = readdirSync(ART_FOLDER)
  .filter((file) => file.endsWith('.webp'))
  .sort()
  .map((file) => `  '${file.slice(0, -'.webp'.length)}':\n    '${readFileSync(join(ART_FOLDER, file)).toString('base64')}',`);

const wanted = `/**
 * The console's pictures, as base64 WebP.
 *
 * GENERATED. Do not edit: change \`apps/api/public/console-art\` and run
 *
 *     node scripts/build-console-art.mjs
 */

export const CONSOLE_ART = {
${lines.join('\n')}
} as const satisfies Record<string, string>;

export type ConsoleArt = keyof typeof CONSOLE_ART;
`;

if (process.argv.includes('--check')) {
  if (readFileSync(ART_MODULE, 'utf8') !== wanted) {
    console.error('[chivago] apps/api/src/console/console-art.ts is stale.');
    console.error('          Run: node scripts/build-console-art.mjs');
    process.exit(1);
  }
  console.log('[chivago] the console art module is up to date.');
} else {
  writeFileSync(ART_MODULE, wanted, 'utf8');
  console.log(`[chivago] wrote ${ART_MODULE} (${lines.length} pictures)`);
}
