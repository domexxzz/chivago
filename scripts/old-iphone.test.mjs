/**
 * The page has to open on an iPhone that stopped at iOS 15.
 *
 * Safari before 16.4 does not know look-behind in a regular expression. One
 * written as `/.../` is refused while the file is being READ, so nothing in
 * the file runs: a single line that splits a sentence for the camera page
 * left the whole app a blank page on an iPhone 7. Built with `new RegExp` it
 * waits, and breaks the screen that needs it instead. Our own browsers have
 * known look-behind for years, so nobody here would ever see either.
 *
 * Two guards. The first reads our source and names the line. The second is
 * in check-export.mjs and reads the scripts the page loads, because a
 * dependency can bring the same thing in without a line of ours changing.
 */

import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { TOO_NEW_FOR_IOS_15, checkExport } from '../apps/mobile/scripts/check-export.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SHIPPED = ['apps/mobile/App.tsx', 'apps/mobile/src', 'apps/mobile/public', 'packages/core/src', 'packages/tokens/src'];
const LOOK_BEHIND = /\(\?<[=!]/;
/** A line that is only a comment may spell the thing it warns about. */
const COMMENT = /^\s*(?:\*|\/\/|\/\*)/;

const filesUnder = (path) => {
  if (statSync(path).isFile()) return [path];
  return readdirSync(path, { withFileTypes: true })
    .filter((entry) => entry.name !== 'node_modules')
    .flatMap((entry) => filesUnder(join(path, entry.name)));
};
const shipped = () => SHIPPED.flatMap((path) => filesUnder(join(ROOT, path)))
  .filter((path) => /\.(?:tsx?|m?js|html)$/.test(path) && !/\.test\.tsx?$/.test(path));

const work = mkdtempSync(join(tmpdir(), 'old-iphone-'));
after(() => rmSync(work, { recursive: true, force: true }));

/** A small web build whose page loads one script, holding `script`; `later` is a file it only fetches afterwards. */
const builtWith = (name, script, later = '') => {
  const out = join(work, name);
  const js = join(out, '_expo', 'static', 'js', 'web');
  mkdirSync(js, { recursive: true });
  writeFileSync(join(js, 'index-abc.js'), script);
  writeFileSync(join(js, 'Later-abc.js'), later);
  writeFileSync(join(out, 'index.html'), '<html><script src="/_expo/static/js/web/index-abc.js" defer></script></html>');
  writeFileSync(join(out, '_headers'), '/*\n  X-Content-Type-Options: nosniff\n');
  return checkExport(out, { expect: 1 });
};

describe('an iPhone that stopped at iOS 15 can open the page', () => {
  test('it reads the files it is meant to guard', () => {
    const files = shipped().map((path) => relative(ROOT, path));
    assert.ok(files.length > 300, `only ${files.length} files were read`);
    for (const name of ['text-card', 'concierge-hybrid', 'App.tsx']) {
      assert.ok(files.some((path) => path.includes(name)), `${name} was not read`);
    }
  });

  test('no look-behind in what we ship: match the character in front instead', () => {
    const found = shipped().flatMap((path) => readFileSync(path, 'utf8').split('\n')
      .flatMap((line, i) => (LOOK_BEHIND.test(line) && !COMMENT.test(line) ? [`${relative(ROOT, path)}:${i + 1}`] : [])));
    assert.deepEqual(found, []);
  });

  test('a file served as it is holds nothing iOS 15 cannot read', () => {
    // Nothing rewrites `public/` on the way out, so a library kept there has to be readable already.
    const served = filesUnder(join(ROOT, 'apps/mobile/public')).filter((path) => /\.m?js$/.test(path));
    assert.ok(served.some((path) => path.includes('maplibre')), 'the map worker was not read');
    assert.deepEqual(served.filter((path) => TOO_NEW_FOR_IOS_15.test(readFileSync(path, 'utf8'))).map((path) => relative(ROOT, path)), []);
  });

  test('a build whose page loads something iOS 15 cannot read is refused', () => {
    assert.match(builtWith('look-behind', 'x.split(/(?<=\\s)/)').join(), /iOS 15/);
    assert.match(builtWith('static-block', 'class A{static{this.b=1}}').join(), /iOS 15/);
  });

  test('named groups are fine, and so is a file the page can open without', () => {
    assert.deepEqual(builtWith('named', '/(?<year>\\d{4})/.exec(x)'), []);
    assert.deepEqual(builtWith('later', 'const a = 1;', 'x.split(/(?<=\\s)/)'), []);
  });
});
