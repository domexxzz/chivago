import { strict as assert } from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const root = process.cwd();
const apiRoot = join(root, 'apps/api/src');
const registry = readFileSync(join(root, 'apps/mobile/src/i18n/api-errors.ts'), 'utf8');

const sourceFiles = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) sourceFiles.push(path);
  }
};
walk(apiRoot);

test('every static backend error code has an exact mobile translation entry', () => {
  const codes = new Set();
  const patterns = [
    /\bfail\([^\n]*?'([A-Z][A-Z0-9_]+)'/g,
    /new\s+\w*Error\(\s*'([A-Z][A-Z0-9_]+)'/g,
    // Classes that take the sentence first and the code second, and the
    // helpers around them. A room booking has two dozen, and this scan read
    // past all of them but the one that was written inline.
    /new\s+Invalid\w+\((?:(?!;\n)[\s\S])*?,\s*'([A-Z][A-Z0-9_]+)',?\s*\)/g,
    // `new CharterRefused('CODE', ...)` and its like: the code first, then the
    // sentence. A route passes it on as `err.code`, which nothing above sees.
    /new\s+(?:Boat\w*|Charter)Refused\(\s*'([A-Z][A-Z0-9_]+)'/g,
    /\brefuse\((?:(?!;\n)[\s\S])*?,\s*'([A-Z][A-Z0-9_]+)',?\s*\)/g,
    /\bcode\s*=\s*'([A-Z][A-Z0-9_]+)'/g,
    // A `fail(` that spans lines.
    /\bfail\(\s*\n\s*c,\s*'([A-Z][A-Z0-9_]+)'/g,
  ];
  for (const file of sourceFiles) {
    const source = readFileSync(file, 'utf8');
    for (const pattern of patterns) for (const match of source.matchAll(pattern)) codes.add(match[1]);
  }
  assert.ok(codes.size > 0, 'contract scan found no backend error codes');
  for (const written of ['SOLD_OUT', 'HOLD_EXPIRED', 'BOOKING_CLOSED', 'INVALID_BOOKING', 'CHARTER_TAKEN']) {
    assert.ok(codes.has(written), `contract scan no longer sees ${written}`);
  }
  const missing = [...codes].filter((code) => !new RegExp(`^\\s{2}${code}:`, 'm').test(registry));
  assert.deepEqual(missing, [], `mobile API error registry is missing: ${missing.join(', ')}`);
});
