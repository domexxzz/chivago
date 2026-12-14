/**
 * Where the Safety screen's colours come from.
 *
 * The SOS screen had 22 distinct hard-coded colours in 32 places, issue #165
 * counted them, and two of them carried real problems. The header had gone
 * from the `mist` token to a hand-typed '#097097' and a sea photograph, which
 * took away the one thing that told a traveller they had changed mode (#164).
 * The SOS button was a salmon of its own under a white label at 2.64:1,
 * below even the large-text bar.
 *
 * These assertions are only about where colours come from. What the screen
 * says and does is covered in `screens-detail.test.ts`, and the palette's
 * rules about the SOS control in `palette.test.ts`.
 */

import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');

describe('SafetyScreen and the design system', () => {
  /* Comments come off: this measures colours in code, not in prose. */
  const SOURCE = strip(read('../src/screens/SafetyScreen.tsx'));

  /**
   * NONE LEFT, and it stays that way. Every colour on this screen has a
   * token for the job it does: the counter-accent for the SOS control and
   * for a medical emergency, the brand for the tourist police, the ink for
   * the header. Unlike Home there is no flag or category palette here that
   * somebody else specifies.
   */
  it('NO HARD-CODED COLOURS', () => {
    const found = [...new Set(SOURCE.match(/#(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})\b/g) ?? [])];
    assert.deepEqual(found, [], `SafetyScreen types these colours by hand: ${found.join(' ')}`);
  });

  it('#164: THE HEADER IS THE INK FILL, NOT ANOTHER SEA PHOTOGRAPH', () => {
    // Every other screen's header is the island; this one is ink, so that
    // opening it reads as a change of mode before a word of it is read.
    assert.match(SOURCE, /backgroundColor: color\.mist\b/, 'the header sits on color.mist');
    assert.ok(!/\bTravelHeroBackdrop\b/.test(SOURCE), 'the header carries the sea photograph again');
  });

  it('THE SOS BUTTON IS THE COUNTER-ACCENT, WITH ITS OWN LABEL COLOUR', () => {
    const button = SOURCE.slice(SOURCE.indexOf('onPress={startDemo}'), SOURCE.indexOf('DispatchPanel alert'));
    assert.match(button, /backgroundColor: color\.accent2\b/, 'the SOS fill is color.accent2');
    assert.match(button, /colour=\{onFill\.accent2\}/, 'its words are onFill.accent2');
  });
});
