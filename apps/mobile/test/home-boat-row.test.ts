import { strict as assert } from 'node:assert';
import { test, describe } from 'node:test';
import { readFileSync } from 'node:fs';

import { crossingsIn, piersIn, statedSailings } from '@chivago/core';

const SECTIONS = readFileSync(
  new URL('../src/screens/home/sections.tsx', import.meta.url), 'utf8',
);

/**
 * THE BOAT ROW ON HOME MUST ASK THE DATA, NOT ASSERT ABOUT IT.
 *
 * On 12 Dec 2026 the real Ko Loy timetable landed in `BOAT_CROSSINGS` and
 * this row went on telling readers "Sailing times are not written down yet"
 * because that sentence was a fixed string rather than something derived.
 * It was live and wrong on chivargo.com before anybody noticed.
 *
 * These tests do not check the wording. They check that the row cannot say
 * "not written down" while sailings exist, and that it still does not put a
 * time on Home - the times this app holds were read off a page dated 2022
 * (docs/85 §18) and a glanceable row carries no room for that caveat.
 */
describe('the boat row on Home describes the seed instead of asserting about it', () => {
  test('the pilot island has sailings, so the "not written down" line must not be reachable', () => {
    const rounds = crossingsIn('koh-sichang').reduce((n, c) => n + statedSailings(c).length, 0);
    assert.ok(rounds > 0, 'the seed lost its sailings; the rest of this file assumes they exist');
    assert.match(SECTIONS, /rounds === 0/,
      'the row no longer branches on how many sailings are known, so one of its two sentences is a lie');
  });

  test('the count it shows is read from core, not typed into the row', () => {
    assert.match(SECTIONS, /crossingsIn\(areaKey\)/,
      'the row stopped reading the crossings it describes');
    assert.match(SECTIONS, /statedSailings\(c\)/,
      'the row counts something other than stated sailings - a report could reach Home');
  });

  /*
    The screen behind the row names the time and its age; the row must not.
    A bare HH:MM here would be read as today's boat.
  */
  test('no sailing time is hard-coded into the row', () => {
    const boatRow = SECTIONS.slice(SECTIONS.indexOf('export function Boat'));
    const upToNext = boatRow.slice(0, boatRow.indexOf('export function SectionHead'));
    const stripped = upToNext
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    const times = stripped.match(/\b(?:[01]\d|2[0-3]):[0-5]\d\b/g) ?? [];
    assert.deepEqual(times, [],
      `the row hard-codes ${times.join(', ')}; Home must not name a sailing time`);
  });

  test('it still only appears where a pier is known', () => {
    assert.match(SECTIONS, /piers\.length === 0 \|\| !onOpen/,
      'the row lost the guard that keeps it off areas with no pier');
    assert.equal(piersIn('samui').length, 0, 'this assumed Samui has no pier');
  });
});

const BOAT_SCREEN = readFileSync(
  new URL('../src/screens/BoatScreen.tsx', import.meta.url), 'utf8',
);

/**
 * EVERY CROSSING CARD SAYS WHICH WAY IT GOES.
 *
 * On 12 Dec 2026 both directions were seeded and the card had no direction on
 * it, so the two cards were identical on screen - both "next stated sailing
 * 15:00" - and nothing told a reader which boat left the mainland. Deployed
 * that way before anybody looked.
 */
describe('the crossing card names its direction', () => {
  test('the card renders a direction from the piers the server sent', () => {
    assert.match(BOAT_SCREEN, /<Direction/, 'the crossing card lost its direction line');
    assert.match(BOAT_SCREEN, /piers\.find\(\(p\) => p\.id === today\.crossing\.fromPierId\)/,
      'the direction no longer resolves the departure pier from the served list');
    assert.match(BOAT_SCREEN, /piers\.find\(\(p\) => p\.id === today\.crossing\.toPierId\)/,
      'the direction no longer resolves the arrival pier from the served list');
  });

  test('a half-known direction is left out rather than guessed', () => {
    assert.match(BOAT_SCREEN, /if \(!from \|\| !to\) return null;/,
      'the direction renders with a pier missing, so it would show a dangling arrow');
  });

  test('pier names go through the core helper, not a hand-written fallback', () => {
    assert.match(BOAT_SCREEN, /pierName\(/, 'the screen stopped using the shared pier-name helper');
    assert.ok(!/name\.en \?\? /.test(BOAT_SCREEN),
      'a hand-written `name.en ??` fallback came back; use pierName() so every screen falls back the same way');
  });

  test('the two seeded directions are not the same pair of piers', () => {
    const legs = crossingsIn('koh-sichang').map((c) => `${c.fromPierId}->${c.toPierId}`);
    assert.equal(new Set(legs).size, legs.length, 'two crossings share a direction, so one card is a duplicate');
  });
});
