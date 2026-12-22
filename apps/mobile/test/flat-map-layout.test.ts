/**
 * Where the flat map puts the things it draws over the island.
 *
 * MapLibre pins its controls and its credit to the CORNERS OF ITS OWN
 * RECTANGLE, and that rectangle runs underneath the app's header, the expand
 * button, the sheet and the companion. Every rule below exists because
 * something landed on top of something else and had to be moved:
 *
 *   - the control group sat under the header buttons until the insets were
 *     read, and then under the expand button until the clearance was added.
 *     The zoom-IN button was the casualty both times: rendered, technically
 *     pressable, and invisible.
 *   - the credit opened itself across the bottom of the island on first load,
 *     as MapLibre's compact attribution does.
 *   - and expanded, the folded (i) came to rest on the lower edge of the
 *     basemap button in the bottom-left corner.
 *
 * These are read out of the source rather than rendered, because the
 * component imports `maplibre-gl`, which wants a browser. That makes them
 * weaker than a render test and still worth having: they fail if a rule is
 * deleted, which is the way layout fixes are usually lost.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const source = readFileSync(
  fileURLToPath(new URL('../src/components/FlatSatelliteMap.tsx', import.meta.url)), 'utf8',
);
/*
  Comments come off before a rule is checked for an ABSENCE: this file says in
  prose which signal it stopped using, and that sentence is not a use of it.
*/
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');

const screen = readFileSync(
  fileURLToPath(new URL('../src/screens/MapScreen.tsx', import.meta.url)), 'utf8',
);

describe('nothing the map draws lands on something the screen drew', () => {
  test('the controls are pushed inside the screen\'s own chrome', () => {
    assert.match(source, /--cg-inset-top/, 'the header inset is not read');
    assert.match(source, /--cg-inset-bottom/, 'the sheet inset is not read');
    assert.match(
      source, /\.maplibregl-ctrl-top-right\{top:calc\(var\(--cg-inset-top/,
      'the control corner must start below the header, not at the top of the canvas',
    );
  });

  test('AND BELOW THE EXPAND BUTTON, which the header inset does not cover', () => {
    /*
      The inset measures the header. MapScreen hangs the expand button in the
      row beneath it, in the same corner, so clearing the header alone leaves
      the zoom-in button underneath a button that was there first.
    */
    const shared = readFileSync(
      fileURLToPath(new URL('../src/components/terrain-style.ts', import.meta.url)), 'utf8',
    );
    const island = readFileSync(
      fileURLToPath(new URL('../src/components/TerrainMap.tsx', import.meta.url)), 'utf8',
    );
    assert.match(shared, /EXPAND_BUTTON_CLEAR_PX = 44 \+ \d+/, 'the clearance must be stated in the button\'s own size');
    /*
      The button moved out of the screen file and into `map-controls.tsx`
      with the rest of the map's buttons; the size it is measured at did
      not move, so that is where this now reads it.
    */
    const controls = readFileSync(
      fileURLToPath(new URL('../src/screens/map/map-controls.tsx', import.meta.url)), 'utf8',
    );
    assert.match(
      controls, /width: 44, height: 44/,
      'the expand button is no longer 44px; EXPAND_BUTTON_CLEAR_PX is now wrong',
    );
    assert.match(screen, /<ExpandMapButton/, 'the screen no longer draws it at all');
    /* BOTH maps sit under that button, and both had the same collision. */
    for (const [name, text] of [['the flat map', source], ['the island map', island]] as const) {
      assert.match(text, /--cg-corner-clear/, `${name} does not clear the expand button`);
    }
    /*
      MapScreen passes `fullScreenControls` to BOTH views, so on the island
      map the `.cg-fullscreen` rule is the one that actually applies - clearing
      only the base rule would have changed nothing on the tab.
    */
    assert.match(
      island, /cg-fullscreen .maplibregl-ctrl-top-right\{top:calc\(var\(--cg-inset-top,0px\) \+ var\(--cg-corner-clear/,
      'the island map clears the button only in the rule that does not win',
    );
  });

  test('the small map draws no zoom buttons, because the screen already does', () => {
    assert.match(
      source,
      /if \(!latest\.current\.compact && !latest\.current\.flatMapRef\) \{\s*m\.addControl\(new NavigationControl/,
      'a second set of zoom buttons in an occupied corner is how this went wrong the first time',
    );
  });

  test('NOR WHERE THE SCREEN HAS A CONTROL STACK OF ITS OWN', () => {
    /*
      A `flatMapRef` is the screen saying its own buttons are wired to this
      map (`map-controls.tsx`). A MapLibre group on top of that is the same
      fault one corner along: a second plus, minus and compass doing the
      same four things.
    */
    assert.match(source, /!latest\.current\.flatMapRef/);
    const controls = readFileSync(
      fileURLToPath(new URL('../src/screens/map/map-controls.tsx', import.meta.url)), 'utf8',
    );
    for (const job of ['onZoomIn', 'onZoomOut', 'onRecentre']) {
      assert.match(controls, new RegExp(job), `the stack does not offer ${job}`);
    }
  });
});

describe('the credit is readable, which is the point of requiring it', () => {
  test('it is folded on load rather than left open across the island', () => {
    assert.match(source, /maplibregl-compact-show .maplibregl-ctrl-attrib-button/,
      'the credit opens itself and nothing folds it');
    assert.match(source, /AttributionControl\(\{ compact: true \}\), 'bottom-left'\)/,
      'bottom-right is the companion\'s corner; a credit under a mascot cannot be read');
  });

  test('and it changes corners full screen, where the left one is taken', () => {
    assert.match(source, /cg-flat-expanded .maplibregl-ctrl-bottom-left\{left:auto;right:10px\}/);
    assert.match(source, /props\.expanded \? 'cg-flat-expanded'/, 'the class is never applied');
    /*
      AND IT IS KEYED ON THE RIGHT SIGNAL. This moved on `fullScreenControls`
      once, which MapScreen passes to the tab as well - so the credit went to
      the bottom right on the tab, which is where the companion sits.
    */
    assert.doesNotMatch(
      code(source), /fullScreenControls/,
      'fullScreenControls is true on BOTH views and cannot tell them apart',
    );
  });
});

describe('two places at one jetty are still two places', () => {
  test('crowded pins are nudged apart by the island map\'s own helper', () => {
    assert.match(source, /crowdOffsets\(/, 'pins at one point hide each other entirely');
    assert.match(source, /offset: nudge\.get\(place\.id\)/, 'the offsets are computed and then not used');
  });

  test('AND THE FRAME IS SPENT ON THE ISLAND, not on the Gulf around it', () => {
    /*
      The cheapest thing that separates crowded pins is drawing the ground
      they sit on larger. A fixed zoom left half the window as open sea and
      squeezed the whole town into a few hundred pixels.
    */
    assert.match(source, /bounds: boundsOf\(area\.bbox\)/, 'the map must fit the area, not a zoom somebody picked');
    assert.doesNotMatch(source, /\n\s*zoom: \d+,/, 'a fixed opening zoom cannot suit areas of different sizes');
  });
});
