/**
 * Every component that builds a MapLibre map must import the worker.
 *
 * THIS TEST EXISTS BECAUSE THE BUG IS INVISIBLE. `maplibre-worker.ts` tells
 * MapLibre 6 where its worker lives, because under Metro it cannot work that
 * out for itself; the file's own header says it "must run before the first
 * one" builds a map. A component that forgets it does not crash and does not
 * log anything a reader would connect to the cause:
 *
 *   - raster sources still draw, because raster tiles are decoded on the main
 *     thread. So a satellite map comes up looking almost finished.
 *   - every VECTOR source silently never loads - no roads, no labels.
 *   - and the map's own `load` event never fires, so any work hung off it
 *     (pins, routes, the "you are here" dot) never happens either.
 *
 * The symptom is "the pins are missing". The cause is one absent import,
 * three files away. That is exactly the kind of thing a reader cannot be
 * expected to remember, so it is checked instead of documented.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DIR = fileURLToPath(new URL('../src/components/', import.meta.url));
const read = (name: string) => readFileSync(`${DIR}${name}`, 'utf8');

/** Source files in `components/`, tests excluded - a test may mention anything. */
const sources = readdirSync(DIR)
  .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name));

/**
 * A file that builds a map OUT OF THE INSTALLED PACKAGE.
 *
 * Both halves matter. `NavigationMapView` writes `new maplibregl.Map(...)`
 * too, but inside an HTML string it hands to a WebView, where MapLibre comes
 * from a CDN and brings its own worker - telling THAT file to import a
 * module it never runs would be cargo cult. And importing the library merely
 * to read a type off it needs no worker either. It is the pair - a real
 * import, and a map actually constructed in this process - that does.
 */
const importsThePackage = (source: string) => /^import .*from 'maplibre-gl';$/m.test(source)
  || /^import \{[\s\S]*?\} from 'maplibre-gl';$/m.test(source);
const constructsAMap = (source: string) => /new\s+MapLibreMap\s*\(/.test(source);
const needsTheWorker = (source: string) => importsThePackage(source) && constructsAMap(source);

describe('a map that is built here can find its worker', () => {
  test('EVERY COMPONENT THAT BUILDS ONE IMPORTS THE WORKER', () => {
    const builders = sources.filter((name) => needsTheWorker(read(name)));
    /*
      If this drops to zero the test has stopped testing anything - a rename
      of the import alias would do it - and would pass forever after.
    */
    assert.ok(builders.length >= 2, `only ${builders.length} map builders found; the pattern has gone stale`);
    for (const name of builders) {
      assert.match(
        read(name), /import '\.\/maplibre-worker\.ts';/,
        `${name} builds a MapLibre map without importing ./maplibre-worker.ts - `
        + 'its vector tiles will never load and its load event will never fire',
      );
    }
  });

  test('and the worker module still does the one thing it is imported for', () => {
    const worker = read('maplibre-worker.ts');
    assert.match(worker, /setWorkerUrl\(/, 'the side effect the import exists for is gone');
  });
});
