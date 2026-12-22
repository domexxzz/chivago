/**
 * EVERY ICON THIS APP ASKS FOR MUST EXIST IN BOTH BUILDS OF LUCIDE.
 *
 * This caught three real breakages in one afternoon - `Navigation2`,
 * `PanelLeftClose`, `ArrowDown` - and each one looked identical: the icon
 * is in lucide's documentation, it is in the ESM bundle, the browser draws
 * it, and then every screen test in the package fails at once with
 * "does not provide an export named X".
 *
 * WHY. The package ships CJS and ESM. Metro takes the ESM build; node,
 * importing a CJS file from an ES module, has to GUESS the named exports
 * with `cjs-module-lexer`, and on a bundle this size the guess is
 * incomplete. So an icon can be real, drawn, and still unimportable in the
 * test runner - which means the failure never appears where the icon was
 * added, only in the next twelve unrelated test files.
 *
 * The check is one import of the real module and a scan of the source for
 * what is asked of it, so it cannot go out of date: a name added to any
 * screen is checked the moment it is added, and the message names the file
 * that asked for it.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as lucide from 'lucide-react-native';

const SRC = fileURLToPath(new URL('../src', import.meta.url));

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.tsx?$/.test(name) && !name.endsWith('.test.ts') && !name.endsWith('.test.tsx') ? [full] : [];
  });
}

/**
 * `import { A, B as C } from 'lucide-react-native'` -> ['A', 'B'].
 *
 * TYPES ARE NOT CHECKED, and must not be: `LucideIcon` is a type, it is
 * erased before node ever sees the import, and it is imported in eight
 * files here. Checking it would fail every one of them for a problem that
 * cannot exist.
 */
function asked(text: string): string[] {
  const names: string[] = [];
  const pattern = /import\s+(type\s+)?\{([^}]*)\}\s*from\s*'lucide-react-native'/g;
  for (const match of text.matchAll(pattern)) {
    if (match[1]) continue;
    for (const piece of match[2]!.split(',')) {
      const raw = piece.trim();
      if (!raw || /^type\s/.test(raw)) continue;
      const name = raw.split(/\s+as\s+/)[0]!.trim();
      if (name) names.push(name);
    }
  }
  return names;
}

describe('the icons this app imports', () => {
  const files = sources(SRC);

  test('there are some, so an empty scan cannot pass silently', () => {
    const total = files.reduce((count, file) => count + asked(readFileSync(file, 'utf8')).length, 0);
    assert.ok(total > 20, `only ${total} icon imports found; the scan is not reading the source`);
  });

  test('EVERY ONE OF THEM RESOLVES WHERE THE TESTS RUN', () => {
    const missing: string[] = [];
    for (const file of files) {
      for (const name of asked(readFileSync(file, 'utf8'))) {
        if (!(name in lucide)) missing.push(`${name} (${file.slice(SRC.length + 1)})`);
      }
    }
    assert.deepEqual(
      missing, [],
      'these icons exist in lucide but node cannot import them from its CJS build; '
      + 'pick another name that does - the file header says why',
    );
  });
});
