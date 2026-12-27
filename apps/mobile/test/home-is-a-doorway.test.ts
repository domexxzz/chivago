import { strict as assert } from 'node:assert';
import { test, describe } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * What Home is, enforced.
 *
 * docs/86 §9 asked the question and warned what happens if it goes
 * unanswered: "ถ้าไม่ตอบ หน้าจะค่อย ๆ กลับไปรกเหมือนเดิม" - if nobody answers,
 * the page drifts back to clutter. The redesign had already answered it by
 * what it deleted. It took out the 48/100 card, the card explaining who the
 * mascot is, and the two-column layout, and it moved the weather from a
 * permanent card to an icon. Every one of those reported a state. Everything
 * that kept its place - search, the doors, the places, how to get here - takes
 * the reader somewhere.
 *
 * SO: HOME IS A DOORWAY, NOT A DASHBOARD. A block earns permanent space on it
 * by leading somewhere. A block that only reports a state does not get space;
 * it goes behind an icon, like the weather, or behind the door it belongs to.
 *
 * THE ONE EXCEPTION, AND WHY IT IS NOT A HOLE IN THE RULE. A condition that
 * changes what the reader does next is not a readout, it is an interruption,
 * and `WeatherNotice` draws itself unasked for exactly the three cases that
 * qualify: a warning is out, the warnings could not be checked, or the weather
 * could not be read. On a calm day it draws nothing. `home-answers-now.test.ts`
 * pins that behaviour; this file only records that the exception is deliberate
 * and bounded, and that even the notice opens the sheet when pressed.
 *
 * A rule in a comment lasts until somebody is in a hurry. This test is the
 * rule: a new block on Home must be listed here with the door it opens, and a
 * block with no door has to argue for itself in a code review rather than
 * arrive quietly.
 */

const HOME = readFileSync(fileURLToPath(new URL('../src/screens/HomeScreen.tsx', import.meta.url)), 'utf8');

/** Everything Home renders, and where each one takes the reader. */
const DOORWAYS: Record<string, string> = {
  ScrollView: 'the page itself',
  View: 'a spacer, which shows nothing and claims nothing',
  RiseRows: 'how the rows inside it arrive; it draws nothing of its own',
  TopBar: 'the area switcher, the language, the profile - and the weather icon',
  WeatherPill: 'opens the full sea-and-sky card in a sheet',
  WeatherNotice: 'the one interruption: a warning, or the fact it could not be read. Also opens the sheet',
  Hero: 'the search box, the concierge, and the room of your own ChangChang',
  TopCards: 'order-ahead, the fair, the campus, the building directory',
  Doors: 'Map, Quests, Wallet, Impact, Safety, Party, Stays, Boats, Summon, Community, Market',
  Community: 'an activity with the people of the place, the quests page, or the tourism club\'s own page',
  Shore: 'reporting debris on the beach',
  Places: 'a place - the one longest without a check-in first - or the map',
  Bus: 'how to get here by road',
  WeatherSheet: 'the sheet the icon and the notice open',
};

/** The tags in Home's returned markup, which is everything after `return (`. */
const rendered = (): string[] => {
  const markup = HOME.slice(HOME.indexOf('return ('));
  const stripped = markup
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  return [...new Set([...stripped.matchAll(/<([A-Z][A-Za-z0-9]*)/g)].map((m) => m[1]!))];
};

describe('Home is a doorway, not a dashboard', () => {
  test('every block it renders is listed with the door it opens', () => {
    const undeclared = rendered().filter((tag) => !(tag in DOORWAYS));
    assert.deepEqual(undeclared, [],
      'a new block appeared on Home with no door declared for it. If it leads '
      + 'somewhere, add it to DOORWAYS with where. If it only reports a state, '
      + 'it does not belong on Home - put it behind an icon or behind its door, '
      + 'the way the weather went (docs/86 §11)');
  });

  test('nothing is listed that Home no longer renders', () => {
    const drawn = new Set(rendered());
    assert.deepEqual(Object.keys(DOORWAYS).filter((tag) => !drawn.has(tag)), [],
      'these are declared but gone from Home; drop them so the list stays the page');
  });

  /*
    The two cards the redesign deleted, by name. Either one coming back is the
    exact drift docs/86 warned about, and a test that names them fails with the
    reason instead of with a tag list.
  */
  test('the cards that only reported a state have not come back', () => {
    const drawn = new Set(rendered());
    assert.equal(drawn.has('GreeterCard'), false,
      'the card explaining who the mascot is was removed from Home: it is about '
      + 'the app, not about the reader\'s trip. ChangChang stays in the hero as GreeterMark');
    for (const gone of ['Conditions', 'ConditionsCard', 'ScoreCard', 'HealthScore']) {
      assert.equal(drawn.has(gone), false,
        `${gone} is a score readout; the area average lives at the head of the `
        + 'Map tab\'s list now, beside the places it averages (docs/86 §11)');
    }
  });
});
