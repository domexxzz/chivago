import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import {
  JUDGE_JS, SCENE_H, SCENE_W, TRUE_FRAME_ROUNDS,
  type Box, type Subject, type TrueFrameRound,
} from './true-frame-rounds.ts';
import { TRUE_FRAME_HTML } from './true-frame.ts';

/** The page's own rule, run from the page's own source. */
const judge = new Function(`${JUDGE_JS};return judge`)() as (
  round: TrueFrameRound, frame: Box,
) => { ok: boolean; missing: Subject[]; caught: Subject[] };

/** Every place the viewfinder can stand, in steps of ten. */
function* stands({ frame }: TrueFrameRound): Generator<Box> {
  for (let x = 0; x <= SCENE_W - frame.w; x += 10) {
    for (let y = 0; y <= SCENE_H - frame.h; y += 10) yield { ...frame, x, y };
  }
}

describe('every round can be played', () => {
  for (const round of TRUE_FRAME_ROUNDS) {
    test(`${round.title}: a passing frame exists, and is not one lucky pixel`, () => {
      const passing = [...stands(round)].filter((f) => judge(round, f).ok);
      assert.ok(passing.length >= 6, `only ${passing.length} places pass`);
    });

    test(`${round.title}: where it starts does not pass`, () => {
      assert.ok(!judge(round, round.frame).ok);
    });

    test(`${round.title}: the thing to keep out is really in the way`, () => {
      // Otherwise the lesson never happens: every frame with the subjects in
      // it would pass, and nobody learns there was a child in the picture.
      assert.ok([...stands(round)].some((f) => {
        const said = judge(round, f);
        return said.missing.length === 0 && said.caught.length > 0;
      }));
    });

    test(`${round.title}: one true caption, and a reason for all three`, () => {
      assert.equal(round.captions.length, 3);
      assert.equal(round.captions.filter((c) => c.ok).length, 1);
      for (const c of round.captions) assert.ok(c.why, c.text);
    });
  }

  test('the true caption is not always in the same place', () => {
    const at = TRUE_FRAME_ROUNDS.map((r) => r.captions.findIndex((c) => c.ok));
    assert.equal(new Set(at).size, 3);
  });
});

describe('the page', () => {
  test('its script parses', () => {
    const script = /<script>([\s\S]*)<\/script>/.exec(TRUE_FRAME_HTML)?.[1];
    assert.ok(script);
    assert.doesNotThrow(() => new Function(script));
  });

  test('a photograph shows what was framed and nothing beside it', () => {
    // Found by playing to the end: the contact sheet gave the photographs a
    // shape of its own, and the child came back at the edge of a passing frame.
    const line = /^const crop=.*$/m.exec(TRUE_FRAME_HTML)?.[0];
    assert.ok(line);
    const crop = new Function(`${line};return crop`)() as (r: TrueFrameRound, f: Box) => string;
    const photo = crop(TRUE_FRAME_ROUNDS[0]!, { x: 180, y: 150, w: 240, h: 320 });
    assert.match(photo, /^<svg [^>]*viewBox="0 0 240 320"[^>]*><svg width="240" height="320" viewBox="180 150 240 320">/);
  });

  test('says the score goes nowhere', () => {
    assert.match(TRUE_FRAME_HTML, /คะแนนเป็นของเกมนี้เท่านั้น/);
  });

  test('can be played without a pointer', () => {
    assert.match(TRUE_FRAME_HTML, /ArrowLeft/);
  });
});
