/**
 * Campus buildings must cross the native map's WebView boundary.
 *
 * MapLibre cannot mount in this Node harness, so this holds the wiring that
 * used to stop at the browser map: props into the WebView document, an
 * accessible marker, and the selected id back to the typed building callback.
 */

import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const COMPONENTS = join(import.meta.dirname, '..', 'src', 'components');
const samuiMap = readFileSync(join(COMPONENTS, 'SamuiMap.tsx'), 'utf8');
const webMap = readFileSync(join(COMPONENTS, 'WebTerrainMap.tsx'), 'utf8');

describe('campus buildings on the native map', () => {
  test('SamuiMap hands the building collection, focus and selection callback to the WebView map', () => {
    assert.match(samuiMap, /buildings=\{props\.buildings\}/);
    assert.match(samuiMap, /buildingFocus=\{props\.buildingFocus\}/);
    assert.match(samuiMap, /onSelectBuilding=\{props\.onSelectBuilding\}/);
  });

  test('the document draws an accessible marker and sends its id back', () => {
    assert.match(webMap, /D\.buildingPins\|\|\[\]/);
    assert.match(webMap, /el\.setAttribute\('aria-label',p\.label\)/);
    assert.match(webMap, /post\(\{type:'selectBuilding',id:p\.id\}\)/);
    assert.match(webMap, /buildingsById\.get\(message\.id\)/);
    assert.match(webMap, /onSelectBuilding\?\.\(building\)/);
  });

  test('an explicit directory focus becomes the native map centre', () => {
    assert.match(webMap, /const centre:[\s\S]*?buildingFocus[\s\S]*?buildingFocus\.lng, buildingFocus\.lat/);
  });
});
